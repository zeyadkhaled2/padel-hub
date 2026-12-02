-- Seller listing deletion (soft-delete preserving attached media & abuse reports):
-- 1. Adds nullable `seller_deleted_at` column + partial owner index on `public.listings`.
-- 2. Adds `public.delete_listing(p_listing_id uuid, p_expected_version integer)` owned by
--    `padelhub_listing_writer` so owners can delete drafts, pending submissions, rejected
--    listings, or active/completed/archived listings without deleting attached `listing_media`
--    / `media_assets` / Storage objects or cascading away `private.abuse_reports`.
-- 3. Filters `seller_deleted_at is null` across owner read/mutation RPCs (`get_my_listing`,
--    `get_my_listings`, `get_my_photo_drafts`, `update_listing_draft`, `submit_listing`,
--    `withdraw_listing`, `change_listing_status`, `detach_listing_photo`, `save_listing_photo`).

begin;

grant padelhub_listing_writer, padelhub_photo_writer to postgres;

alter table public.listings
  add column if not exists seller_deleted_at timestamptz;

create index if not exists listings_seller_active_idx
  on public.listings (seller_id, updated_at desc, id desc)
  where seller_deleted_at is null;

grant update (seller_deleted_at) on public.listings to padelhub_listing_writer;

create or replace function public.get_my_listing(p_listing_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
  result jsonb;
begin
  select jsonb_build_object(
    'id', l.id,
    'seller_id', l.seller_id,
    'status', l.status,
    'category', l.category,
    'title', l.title,
    'brand_slug', l.brand_slug,
    'brand_custom', l.brand_custom,
    'model', l.model,
    'description', l.description,
    'governorate_slug', l.governorate_slug,
    'district_text', l.district_text,
    'condition', l.condition,
    'condition_disclosure', l.condition_disclosure,
    'offer_type', l.offer_type,
    'price_egp', l.price_egp,
    'is_negotiable', l.is_negotiable,
    'swap_preference', l.swap_preference,
    'racket_damage_repair_disclosure', l.racket_damage_repair_disclosure,
    'racket_year', l.racket_year,
    'racket_shape', l.racket_shape,
    'racket_weight_grams', l.racket_weight_grams,
    'racket_purchase_date', l.racket_purchase_date,
    'shoe_size_eu', l.shoe_size_eu,
    'balls_quantity_packaging', l.balls_quantity_packaging,
    'balls_availability_note', l.balls_availability_note,
    'version', l.version,
    'content_version', l.content_version,
    'last_approved_content_version', l.last_approved_content_version,
    'submitted_at', l.submitted_at,
    'created_at', l.created_at,
    'updated_at', l.updated_at,
    'media_ids', coalesce(
      (select jsonb_agg(m.media_id order by m.sort_order) from public.listing_media m where m.listing_id = l.id),
      '[]'::jsonb
    )
  )
  into result
  from public.listings l
  where l.id = p_listing_id
    and l.seller_id = caller
    and l.seller_deleted_at is null;

  return result;
end $$;

create or replace function public.get_my_listings()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
begin
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', l.id,
        'category', l.category,
        'title', l.title,
        'status', l.status,
        'offer_type', l.offer_type,
        'price_egp', l.price_egp,
        'is_negotiable', l.is_negotiable,
        'condition', l.condition,
        'version', l.version,
        'updated_at', l.updated_at,
        'cover_media_id', (
          select m.media_id
          from public.listing_media m
          where m.listing_id = l.id
          order by m.sort_order
          limit 1
        ),
        'photo_count', (
          select count(*)::integer
          from public.listing_media m
          where m.listing_id = l.id
        ),
        'rejection_reason', (
          select r.decision_reason
          from private.listing_moderation_state r
          where r.listing_id = l.id
            and l.status = 'rejected'
            and r.last_decision = 'rejected'
        )
      )
      order by l.updated_at desc, l.id desc
    )
    from public.listings l
    where l.seller_id = caller
      and l.seller_deleted_at is null
  ), '[]'::jsonb);
end $$;

create or replace function public.get_my_photo_drafts()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
begin
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', l.id,
        'category', l.category,
        'title', l.title,
        'version', l.version,
        'status', l.status,
        'photo_count', (
          select count(*)::integer
          from public.listing_media m
          where m.listing_id = l.id
        )
      )
      order by l.updated_at desc, l.id desc
    )
    from public.listings l
    where l.seller_id = caller
      and l.seller_deleted_at is null
      and l.status in ('draft', 'rejected')
  ), '[]'::jsonb);
end $$;

create or replace function public.update_listing_draft(
  p_listing_id uuid,
  p_expected_version integer,
  p_patch jsonb,
  p_media_ids uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
  l public.listings;
  edited public.listings;
  k text;
  v jsonb;
  media_count integer;
begin
  perform private.require_mutable_account(caller);
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or (p_patch = '{}' and p_media_ids is null) then
    raise exception 'Draft patch required' using errcode = '22023';
  end if;
  for k, v in select * from jsonb_each(p_patch) loop
    if k not in (
      'shoe_size_eu', 'category', 'title', 'brand_slug', 'brand_custom', 'model', 'description',
      'governorate_slug', 'district_text', 'condition', 'condition_disclosure', 'offer_type',
      'price_egp', 'is_negotiable', 'swap_preference', 'racket_damage_repair_disclosure',
      'racket_year', 'racket_shape', 'racket_weight_grams', 'racket_purchase_date',
      'balls_quantity_packaging', 'balls_availability_note'
    ) then
      raise exception 'Field not editable' using errcode = '22023';
    end if;
    if k = 'shoe_size_eu' then
      if v <> 'null'::jsonb and jsonb_typeof(v) <> 'number' then
        raise exception 'Numeric shoe size required' using errcode = '22023';
      end if;
    elsif k = 'is_negotiable' then
      if jsonb_typeof(v) <> 'boolean' then
        raise exception 'Boolean required' using errcode = '22023';
      end if;
    elsif k in ('price_egp', 'racket_year', 'racket_weight_grams') then
      if v <> 'null'::jsonb and (jsonb_typeof(v) <> 'number' or v::text !~ '^[0-9]+$') then
        raise exception 'Integer required' using errcode = '22023';
      end if;
    elsif v <> 'null'::jsonb and jsonb_typeof(v) <> 'string' then
      raise exception 'Text required' using errcode = '22023';
    end if;
  end loop;

  perform 1 from public.seller_profiles where user_id = caller and account_status = 'active' for update;
  if not found then raise exception 'Profile unavailable' using errcode = '42501'; end if;

  select * into l
  from public.listings
  where id = p_listing_id and seller_id = caller and seller_deleted_at is null
  for update;
  if not found then raise exception 'Listing unavailable' using errcode = '42501'; end if;
  if p_expected_version is distinct from l.version then
    raise exception 'Stale listing version' using errcode = 'PT409';
  end if;
  if l.status not in ('draft', 'rejected') then
    raise exception 'Withdraw before editing' using errcode = 'PT409';
  end if;
  if l.status <> 'draft' and p_patch ? 'category' and p_patch->>'category' is distinct from l.category then
    raise exception 'Category editable only in draft' using errcode = '22023';
  end if;

  edited := jsonb_populate_record(l, p_patch);

  if p_media_ids is not null then
    if cardinality(p_media_ids) > 4
      or array_ndims(p_media_ids) > 1
      or array_position(p_media_ids, null) is not null
      or (select count(distinct x) from unnest(p_media_ids) x) <> cardinality(p_media_ids) then
      raise exception 'Invalid media list' using errcode = '22023';
    end if;
    perform id from public.media_assets where id = any(p_media_ids) and owner_id = caller order by id for update;
    select count(*) into media_count
    from public.media_assets
    where id = any(p_media_ids) and owner_id = caller and purpose = 'listing_photo' and status = 'ready';
    if media_count <> cardinality(p_media_ids) then
      raise exception 'Media unavailable or not ready' using errcode = '23514';
    end if;
    delete from public.listing_media where listing_id = l.id;
    insert into public.listing_media (listing_id, owner_id, media_id, sort_order)
    select l.id, caller, x, (ord - 1)::smallint
    from unnest(p_media_ids) with ordinality as a(x, ord);
  end if;

  update public.listings set
    shoe_size_eu = edited.shoe_size_eu,
    category = edited.category,
    title = edited.title,
    brand_slug = edited.brand_slug,
    brand_custom = edited.brand_custom,
    model = edited.model,
    description = edited.description,
    governorate_slug = edited.governorate_slug,
    district_text = edited.district_text,
    condition = edited.condition,
    condition_disclosure = edited.condition_disclosure,
    offer_type = edited.offer_type,
    price_egp = edited.price_egp,
    is_negotiable = edited.is_negotiable,
    swap_preference = edited.swap_preference,
    racket_damage_repair_disclosure = edited.racket_damage_repair_disclosure,
    racket_year = edited.racket_year,
    racket_shape = edited.racket_shape,
    racket_weight_grams = edited.racket_weight_grams,
    racket_purchase_date = edited.racket_purchase_date,
    balls_quantity_packaging = edited.balls_quantity_packaging,
    balls_availability_note = edited.balls_availability_note,
    version = version + 1,
    content_version = content_version + 1,
    updated_at = now()
  where id = l.id;

  perform private.record_listing_action(caller, l.id, 'listing.edit', l.version + 1);
  return public.get_my_listing(l.id);
end $$;

create or replace function public.submit_listing(p_listing_id uuid, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
  p public.seller_profiles;
  l public.listings;
  settings public.platform_settings;
  cap integer;
  counted integer;
  photos integer;
begin
  perform private.require_mutable_account(caller);
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Submission requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  select * into settings from public.platform_settings where id for share;
  if not found then raise exception 'Settings unavailable' using errcode = '55000'; end if;
  select * into p from public.seller_profiles where user_id = caller for update;
  if not found or p.account_status <> 'active' then raise exception 'Profile unavailable' using errcode = '42501'; end if;
  select * into l
  from public.listings
  where id = p_listing_id and seller_id = caller and seller_deleted_at is null
  for update;
  if not found then raise exception 'Listing unavailable' using errcode = '42501'; end if;
  if p_expected_version is distinct from l.version then raise exception 'Stale listing version' using errcode = 'PT409'; end if;
  if l.status not in ('draft', 'rejected') then raise exception 'Listing is not a draft or rejected' using errcode = 'PT409'; end if;
  if not p.is_public or not p.public_contact_consent or not exists (
    select 1 from private.seller_contacts where user_id = caller and whatsapp_e164 is not null
  ) then
    raise exception 'Public profile and explicit contact consent required' using errcode = '23514';
  end if;
  cap := coalesce(
    p.listing_limit_override,
    case when p.account_type = 'business' then settings.business_active_pending_limit else settings.individual_active_pending_limit end
  );
  select count(*) into counted
  from public.listings
  where seller_id = caller
    and seller_deleted_at is null
    and status in ('active', 'pending');
  if counted >= cap then raise exception 'Listing limit reached' using errcode = 'PT409'; end if;
  perform a.id from public.media_assets a join public.listing_media m on m.media_id = a.id where m.listing_id = l.id order by a.id for update of a;
  select count(*) into photos
  from public.listing_media m
  join public.media_assets a on a.id = m.media_id
  where m.listing_id = l.id and a.owner_id = caller and a.status = 'ready' and a.purpose = 'listing_photo';
  if photos < 3 or photos > 4 then
    raise exception 'Invalid listing photo count' using errcode = '23514';
  end if;
  update public.listings set status = 'pending', version = version + 1, submitted_at = now(), updated_at = now() where id = l.id;
  perform private.record_listing_action(caller, l.id, 'listing.submit', l.version + 1);
  return public.get_my_listing(l.id);
end $$;

create or replace function public.withdraw_listing(p_listing_id uuid, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
  l public.listings;
begin
  perform private.require_mutable_account(caller);
  perform 1 from public.platform_settings where id for share;
  if not found then raise exception 'Settings unavailable' using errcode = '55000'; end if;
  perform 1 from public.seller_profiles where user_id = caller for update;
  if not found then raise exception 'Profile unavailable' using errcode = '42501'; end if;
  select * into l
  from public.listings
  where id = p_listing_id and seller_id = caller and seller_deleted_at is null
  for update;
  if not found then raise exception 'Listing unavailable' using errcode = '42501'; end if;
  if p_expected_version is distinct from l.version then raise exception 'Stale listing version' using errcode = 'PT409'; end if;
  if l.status not in ('pending', 'active', 'reserved') then raise exception 'Listing cannot be withdrawn' using errcode = 'PT409'; end if;
  update public.listings set status = 'draft', version = version + 1, updated_at = now() where id = l.id;
  perform private.record_listing_action(caller, l.id, 'listing.withdraw', l.version + 1);
  return public.get_my_listing(l.id);
end $$;

create or replace function public.change_listing_status(
  p_listing_id uuid,
  p_expected_version integer,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
  l public.listings;
  next_status text;
begin
  perform private.require_mutable_account(caller);
  if p_action is null or p_action not in ('sold', 'traded', 'archive', 'relist', 'reopen') then
    raise exception 'Invalid listing action' using errcode = '22023';
  end if;

  perform 1 from public.platform_settings where id for share;
  if not found then
    raise exception 'Settings unavailable' using errcode = '55000';
  end if;
  perform 1 from public.seller_profiles where user_id = caller and account_status = 'active' for update;
  if not found then
    raise exception 'Profile unavailable' using errcode = '42501';
  end if;
  select * into l
  from public.listings
  where id = p_listing_id and seller_id = caller and seller_deleted_at is null
  for update;
  if not found then
    raise exception 'Listing unavailable' using errcode = '42501';
  end if;
  if l.version is distinct from p_expected_version then
    raise exception 'Stale listing version' using errcode = 'PT409';
  end if;

  if p_action in ('sold', 'traded') then
    if l.status <> 'active' then
      raise exception 'Listing is not active' using errcode = 'PT409';
    end if;
    if (p_action = 'sold' and l.offer_type not in ('sale', 'both')) or
       (p_action = 'traded' and (l.category <> 'rackets' or l.offer_type not in ('swap', 'both'))) then
      raise exception 'Action does not match offer' using errcode = '22023';
    end if;
    next_status := p_action;
  elsif p_action = 'archive' then
    if l.status not in ('pending', 'active') then
      raise exception 'Listing cannot be archived' using errcode = 'PT409';
    end if;
    next_status := 'archived';
  elsif p_action = 'reopen' then
    if l.status not in ('sold', 'traded', 'archived') then
      raise exception 'Listing cannot be reopened' using errcode = 'PT409';
    end if;
    next_status := 'draft';
  else
    if l.status not in ('sold', 'traded', 'archived') then
      raise exception 'Listing cannot be relisted' using errcode = 'PT409';
    end if;
    next_status := 'draft';
  end if;

  update public.listings
  set status = next_status, version = version + 1, updated_at = now()
  where id = l.id;
  perform private.record_listing_action(caller, l.id, 'listing.' || p_action, l.version + 1);

  if p_action = 'relist' then
    return public.submit_listing(l.id, l.version + 1);
  end if;
  return public.get_my_listing(l.id);
end $$;

create or replace function public.delete_listing(
  p_listing_id uuid,
  p_expected_version integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
  l public.listings;
  next_status text;
begin
  perform private.require_mutable_account(caller);
  if p_listing_id is null or p_expected_version is null then
    raise exception 'Invalid listing action' using errcode = '22023';
  end if;

  perform 1 from public.platform_settings where id for share;
  if not found then
    raise exception 'Settings unavailable' using errcode = '55000';
  end if;
  perform 1 from public.seller_profiles where user_id = caller and account_status = 'active' for update;
  if not found then
    raise exception 'Profile unavailable' using errcode = '42501';
  end if;
  select * into l
  from public.listings
  where id = p_listing_id and seller_id = caller and seller_deleted_at is null
  for update;
  if not found then
    raise exception 'Listing unavailable' using errcode = '42501';
  end if;
  if l.version is distinct from p_expected_version then
    raise exception 'Stale listing version' using errcode = 'PT409';
  end if;
  if l.status = 'removed' then
    raise exception 'Listing cannot be deleted' using errcode = 'PT409';
  end if;

  next_status := case
    when l.status in ('draft', 'rejected') then l.status
    else 'archived'
  end;

  update public.listings
  set status = next_status,
      seller_deleted_at = now(),
      version = version + 1,
      updated_at = now()
  where id = l.id;

  perform private.record_listing_action(caller, l.id, 'listing.delete', l.version + 1);

  return jsonb_build_object(
    'id', l.id,
    'deleted', true,
    'version', l.version + 1
  );
end $$;

grant create on schema public to padelhub_listing_writer;
alter function public.delete_listing(uuid, integer) owner to padelhub_listing_writer;
revoke all on function public.delete_listing(uuid, integer) from public, anon, authenticated;
grant execute on function public.delete_listing(uuid, integer) to authenticated;
revoke create on schema public from padelhub_listing_writer;

create or replace function public.detach_listing_photo(
  p_listing_id uuid,
  p_expected_version integer,
  p_media_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
  l public.listings;
  remaining uuid[];
begin
  perform private.require_mutable_account(caller);
  if p_listing_id is null or p_expected_version is null or p_media_id is null then
    raise exception 'Photo attachment required' using errcode = '22023';
  end if;

  perform 1 from public.seller_profiles where user_id = caller and account_status = 'active' for update;
  if not found then
    raise exception 'Profile unavailable' using errcode = '42501';
  end if;

  select * into l
  from public.listings
  where id = p_listing_id and seller_id = caller and seller_deleted_at is null
  for update;
  if not found then
    raise exception 'Listing unavailable' using errcode = '42501';
  end if;
  if l.version is distinct from p_expected_version then
    raise exception 'Stale listing version' using errcode = 'PT409';
  end if;
  if l.status not in ('draft', 'rejected') then
    raise exception 'Withdraw before editing' using errcode = 'PT409';
  end if;

  perform 1 from public.listing_media
  where listing_id = l.id and owner_id = caller and media_id = p_media_id;
  if not found then
    raise exception 'Photo attachment not found' using errcode = 'PT409';
  end if;

  select coalesce(array_agg(m.media_id order by m.sort_order), array[]::uuid[])
  into remaining
  from public.listing_media m
  where m.listing_id = l.id and m.owner_id = caller and m.media_id <> p_media_id;

  if cardinality(remaining) > 0 then
    perform a.id
    from public.media_assets a
    where a.id = any(remaining) and a.owner_id = caller
    order by a.id
    for update;
  end if;

  delete from public.listing_media where listing_id = l.id;

  if cardinality(remaining) > 0 then
    insert into public.listing_media (listing_id, owner_id, media_id, sort_order)
    select l.id, caller, x, (ord - 1)::smallint
    from unnest(remaining) with ordinality as a(x, ord);
  end if;

  update public.listings
  set version = version + 1, content_version = content_version + 1, updated_at = now()
  where id = l.id;

  perform private.record_listing_action(caller, l.id, 'listing.photo_detach', l.version + 1);
  return public.get_my_listing(l.id);
end $$;

create or replace function public.save_listing_photo(
  p_owner uuid,
  p_listing uuid,
  p_version integer,
  p_asset uuid,
  p_attempt uuid,
  p_mime text,
  p_bytes integer,
  p_width integer,
  p_height integer,
  p_hash text,
  p_manifest jsonb,
  p_replace uuid default null,
  p_upload_key uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.listings;
  slot integer;
  retained bigint;
  attached_count integer;
  existing_receipt private.photo_upload_idempotency;
begin
  perform private.require_mutable_account(p_owner);
  perform 1 from public.seller_profiles where user_id = p_owner and account_status = 'active' for update;
  if not found then raise exception 'Profile unavailable' using errcode = '42501'; end if;

  select * into l
  from public.listings
  where id = p_listing and seller_id = p_owner and seller_deleted_at is null
  for update;
  if not found then raise exception 'Listing unavailable' using errcode = '42501'; end if;

  if p_upload_key is not null then
    select * into existing_receipt
    from private.photo_upload_idempotency
    where owner_id = p_owner
      and listing_id = l.id
      and upload_key = p_upload_key;

    if found then
      if existing_receipt.expected_version is distinct from p_version
         or existing_receipt.replace_photo_id is distinct from p_replace then
        raise exception 'Conflicting upload idempotency key reuse' using errcode = 'PT409';
      end if;
      return jsonb_build_object(
        'id', existing_receipt.asset_id,
        'version', greatest(l.version, existing_receipt.resulting_version),
        'media_ids', coalesce(
          (select jsonb_agg(lm.media_id order by lm.sort_order)
           from public.listing_media lm
           where lm.listing_id = l.id),
          '[]'::jsonb
        ),
        'idempotent', true
      );
    end if;
  end if;

  if l.version is distinct from p_version or l.status not in ('draft', 'rejected') then
    raise exception 'Reload draft before uploading' using errcode = 'PT409';
  end if;

  select coalesce(sum(byte_size), 0) into retained from public.media_assets where owner_id = p_owner;
  if retained + p_bytes > 268435456 then
    raise exception 'Account photo storage allowance reached' using errcode = 'PT409';
  end if;

  if p_replace is not null then
    select sort_order into slot from public.listing_media where listing_id = l.id and media_id = p_replace;
    if not found then raise exception 'Replacement unavailable' using errcode = 'PT409'; end if;
  else
    select count(*) into attached_count from public.listing_media where listing_id = l.id;
    if attached_count >= 4 then
      raise exception 'Four photos maximum' using errcode = 'PT409';
    end if;
    select s into slot
    from generate_series(0, 3) s
    where not exists (select 1 from public.listing_media where listing_id = l.id and sort_order = s)
    order by s
    limit 1;
    if slot is null then raise exception 'Four photos maximum' using errcode = 'PT409'; end if;
  end if;

  insert into public.media_assets (
    id, owner_id, purpose, status, private_storage_path, input_mime_type,
    byte_size, width_px, height_px, exif_stripped, ready_attempt_id, ready_manifest, content_sha256
  ) values (
    p_asset, p_owner, 'listing_photo', 'ready', p_manifest->'full'->>'key', p_mime,
    p_bytes, p_width, p_height, true, p_attempt, p_manifest, p_hash
  );

  if p_replace is not null then
    delete from public.listing_media where listing_id = l.id and media_id = p_replace;
  end if;
  insert into public.listing_media (listing_id, owner_id, media_id, sort_order)
  values (l.id, p_owner, p_asset, slot);

  update public.listings
  set version = version + 1, content_version = content_version + 1, updated_at = now()
  where id = l.id;

  if p_upload_key is not null then
    delete from private.photo_upload_idempotency
    where owner_id = p_owner
      and created_at < now() - interval '24 hours';

    insert into private.photo_upload_idempotency (
      owner_id, listing_id, upload_key, expected_version, replace_photo_id, asset_id, resulting_version
    ) values (
      p_owner, l.id, p_upload_key, p_version, p_replace, p_asset, l.version + 1
    );
  end if;

  return jsonb_build_object('id', p_asset, 'version', l.version + 1);
end $$;

revoke padelhub_listing_writer, padelhub_photo_writer from postgres;

notify pgrst, 'reload schema';

commit;
