begin;

-- No foreign key to listings: a deleted ad leaves a shop/SKU tombstone.
-- Deleting the entire shop removes its attempts and receipts; a deleted admin
-- is unbound from its attempts, which remain non-resumable.
create table private.admin_bulk_import_attempts (
  id uuid primary key,
  seller_public_id uuid not null references public.seller_profiles(public_id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id,seller_public_id)
);
create table private.admin_bulk_import_receipts (
  seller_public_id uuid not null,
  sku text not null check (sku ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  attempt_id uuid not null,
  listing_id uuid not null unique,
  created_at timestamptz not null default now(),
  primary key (seller_public_id, sku),
  foreign key (attempt_id,seller_public_id) references private.admin_bulk_import_attempts(id,seller_public_id) on delete cascade
);
create index admin_bulk_import_receipts_attempt_idx on private.admin_bulk_import_receipts(attempt_id);

alter table private.admin_bulk_import_attempts enable row level security;
alter table private.admin_bulk_import_attempts force row level security;
alter table private.admin_bulk_import_receipts enable row level security;
alter table private.admin_bulk_import_receipts force row level security;
revoke all on private.admin_bulk_import_attempts, private.admin_bulk_import_receipts
  from public, anon, authenticated, service_role;
-- Scoped to the postgres-owned SECURITY DEFINER entrypoints, not browser roles.
create policy bulk_attempt_postgres_read on private.admin_bulk_import_attempts for select to postgres using (true);
create policy bulk_attempt_postgres_append on private.admin_bulk_import_attempts for insert to postgres with check (true);
create policy bulk_receipt_postgres_read on private.admin_bulk_import_receipts for select to postgres using (true);
create policy bulk_receipt_postgres_append on private.admin_bulk_import_receipts for insert to postgres with check (true);

create function private.admin_bulk_require_actor(p_actor uuid)
returns void
language plpgsql set search_path = ''
as $$
begin
  perform 1 from auth.users
  where id = p_actor and email_confirmed_at is not null and deleted_at is null
    and (banned_until is null or banned_until <= now())
  for share;
  if not found then raise exception 'Verified account required' using errcode = '42501'; end if;

  perform 1 from private.admin_roles
  where user_id = p_actor and role = 'admin' and revoked_at is null
  for share;
  if not found then raise exception 'Active admin role required' using errcode = '42501'; end if;
end $$;

create function private.admin_bulk_require_caller()
returns uuid
language plpgsql set search_path = ''
as $$
declare actor uuid := private.verified_auth_caller();
begin
  if private.auth_jwt()->>'aal' is distinct from 'aal2' then
    raise exception 'Admin MFA required' using errcode = '42501';
  end if;
  perform private.admin_bulk_require_actor(actor);
  return actor;
end $$;

create function private.admin_bulk_shop(p_seller uuid)
returns public.seller_profiles
language plpgsql set search_path = ''
as $$
declare
  owner_id uuid;
  shop public.seller_profiles;
begin
  select user_id into owner_id from public.seller_profiles where public_id = p_seller;
  if not found then raise exception 'Business seller unavailable' using errcode = '42501'; end if;
  perform private.require_mutable_account(owner_id);
  select * into shop from public.seller_profiles
  where user_id = owner_id and public_id = p_seller and account_type = 'business' and account_status = 'active'
  for update;
  if not found then raise exception 'Business seller unavailable' using errcode = '42501'; end if;
  return shop;
end $$;

create function private.admin_bulk_lock_draft(p_actor uuid, p_seller uuid, p_attempt uuid, p_listing uuid, p_owner uuid)
returns public.listings
language plpgsql set search_path = ''
as $$
declare listing public.listings;
begin
  if not exists (
    select 1 from private.admin_bulk_import_receipts r
      join private.admin_bulk_import_attempts a on a.id = r.attempt_id
    where r.listing_id = p_listing
      and r.seller_public_id = p_seller
      and a.id = p_attempt and a.seller_public_id = p_seller and a.actor_user_id = p_actor
  ) then
    raise exception 'Imported listing unavailable' using errcode = '42501';
  end if;
  select * into listing from public.listings
  where id = p_listing and seller_id = p_owner and seller_deleted_at is null
  for update;
  if not found then raise exception 'Imported listing unavailable' using errcode = '42501'; end if;
  if listing.status <> 'draft' then
    raise exception 'Imported listing is not a draft' using errcode = 'PT409';
  end if;
  return listing;
end $$;

create function public.admin_bulk_import_access()
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.admin_bulk_require_caller();
  return true;
exception when insufficient_privilege then
  return false;
end $$;

create function public.admin_bulk_create_draft(p_seller uuid, p_attempt uuid, p_row jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  shop public.seller_profiles;
  attempt private.admin_bulk_import_attempts;
  prior private.admin_bulk_import_receipts;
  new_id uuid;
  item_sku text;
  item_category text;
  raw_brand text;
  item_brand text;
  item_brand_custom text;
  item_price numeric;
  item_shoe_size numeric;
  shop_zone text;
  k text;
  v jsonb;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Import requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  if p_seller is null or p_attempt is null or jsonb_typeof(p_row) is distinct from 'object'
     or octet_length(p_row::text) > 12000 then
    raise exception 'Invalid import row' using errcode = '22023';
  end if;

  -- Match the seller mutation lock order: auth account, then seller profile,
  -- then import receipt/listing. Caller-supplied ownership/status is disallowed.
  shop := private.admin_bulk_shop(p_seller);
  item_sku := lower(btrim(p_row->>'sku'));
  if jsonb_typeof(p_row->'sku') is distinct from 'string'
     or item_sku is null or item_sku !~ '^[a-z0-9][a-z0-9._-]{0,63}$' then
    raise exception 'Invalid SKU' using errcode = '22023';
  end if;
  for k, v in select * from jsonb_each(p_row) loop
    if k not in ('sku','category','title','brand','model','condition','price_egp',
                 'description','shoe_size_eu','balls_quantity_packaging',
                 'condition_disclosure','racket_damage_repair_disclosure') then
      raise exception 'Field not importable' using errcode = '22023';
    end if;
    if jsonb_typeof(v) <> 'null'
       and jsonb_typeof(v) <> (case when k in ('price_egp','shoe_size_eu') then 'number' else 'string' end) then
      raise exception 'Invalid import field type' using errcode = '22023';
    end if;
  end loop;

  select * into attempt from private.admin_bulk_import_attempts where id = p_attempt;
  if found and (attempt.actor_user_id is distinct from actor or attempt.seller_public_id <> p_seller) then
    raise exception 'Import attempt unavailable' using errcode = '42501';
  end if;
  select * into prior from private.admin_bulk_import_receipts
  where seller_public_id = p_seller and sku = item_sku;
  if found then
    if prior.attempt_id = p_attempt then
      perform 1 from public.listings where id = prior.listing_id and seller_id = shop.user_id
        and seller_deleted_at is null and status = 'draft' for update;
      if found then return jsonb_build_object('status','created','listingId',prior.listing_id); end if;
    end if;
    return jsonb_build_object('status','duplicate','listingId',prior.listing_id);
  end if;

  insert into private.admin_bulk_import_attempts(id,seller_public_id,actor_user_id)
  values (p_attempt,p_seller,actor) on conflict (id) do nothing;
  select * into strict attempt from private.admin_bulk_import_attempts where id = p_attempt;
  if attempt.seller_public_id <> p_seller or attempt.actor_user_id is distinct from actor then
    raise exception 'Import attempt unavailable' using errcode = '42501';
  end if;
  if (select count(*) from private.admin_bulk_import_receipts where attempt_id = p_attempt) >= 10 then
    raise exception 'Import attempt limited to ten listings' using errcode = '54000';
  end if;

  item_category := lower(btrim(p_row->>'category'));
  raw_brand := nullif(btrim(p_row->>'brand'),'');
  item_price := (p_row->>'price_egp')::numeric;
  item_shoe_size := (p_row->>'shoe_size_eu')::numeric;
  if item_category is null or item_category not in ('rackets','balls','shoes','accessories')
     or lower(btrim(coalesce(p_row->>'condition',''))) not in ('new','used')
     or char_length(btrim(coalesce(p_row->>'title',''))) not between 3 and 120
     or raw_brand is null or char_length(raw_brand) > 60
     or item_price is null or item_price <> trunc(item_price) or item_price not between 1 and 500000
     or coalesce(char_length(btrim(p_row->>'model')),0) > 120
     or coalesce(char_length(p_row->>'description'),0) > 3000
     or coalesce(char_length(p_row->>'condition_disclosure'),0) > 1000
     or coalesce(char_length(p_row->>'racket_damage_repair_disclosure'),0) > 1000
     or coalesce(char_length(btrim(p_row->>'balls_quantity_packaging')),0) > 120
     or (item_shoe_size is not null and (item_category <> 'shoes'
          or item_shoe_size not between 20 and 55 or mod(item_shoe_size * 2, 1) <> 0))
     or (item_category <> 'balls' and nullif(btrim(p_row->>'balls_quantity_packaging'),'') is not null)
     or (item_category <> 'rackets' and nullif(btrim(p_row->>'racket_damage_repair_disclosure'),'') is not null) then
    raise exception 'Invalid import field value' using errcode = '22023';
  end if;

  select b.slug into item_brand from public.curated_brands b
  where not b.is_other and (case item_category
      when 'rackets' then b.supports_rackets when 'balls' then b.supports_balls
      when 'shoes' then b.supports_shoes else b.supports_accessories end)
    and (lower(b.slug) = lower(raw_brand) or lower(b.display_name) = lower(raw_brand))
  order by (lower(b.slug) = lower(raw_brand)) desc, b.slug limit 1;
  if item_brand is null then item_brand := 'other'; item_brand_custom := raw_brand; end if;

  -- Profiles only persist governorate and free-form district today. Inherit a
  -- curated canonical zone when that district names one for this governorate.
  shop_zone := regexp_replace(lower(btrim(coalesce(shop.district_text,''))), '[ -]+', '_', 'g');
  if not (case shop.governorate_slug
      when 'cairo' then shop_zone in ('new_cairo','rehab','maadi','heliopolis','nasr_city','zamalek','mokattam','madinaty_shorouk','other')
      when 'giza' then shop_zone in ('sheikh_zayed','october','mohandessin_dokki','haram_faisal','other')
      when 'alexandria' then shop_zone in ('alexandria_center','smouha','other')
      else false end) then shop_zone := null;
  end if;

  insert into public.listings(
    seller_id, category, status, title, brand_slug, brand_custom, model, condition,
    offer_type, price_egp, description, shoe_size_eu, balls_quantity_packaging,
    condition_disclosure, racket_damage_repair_disclosure, governorate_slug, district_text, zone_slug
  ) values (
    shop.user_id, item_category, 'draft', btrim(p_row->>'title'), item_brand, item_brand_custom,
    nullif(btrim(p_row->>'model'),''), lower(btrim(p_row->>'condition')), 'sale', item_price::integer,
    nullif(btrim(p_row->>'description'),''), item_shoe_size, nullif(btrim(p_row->>'balls_quantity_packaging'),''),
    nullif(btrim(p_row->>'condition_disclosure'),''), nullif(btrim(p_row->>'racket_damage_repair_disclosure'),''),
    shop.governorate_slug, shop.district_text, shop_zone
  ) returning id into new_id;
  insert into private.admin_bulk_import_receipts(seller_public_id,sku,attempt_id,listing_id)
  values (p_seller,item_sku,p_attempt,new_id);
  insert into private.audit_logs(actor_user_id,actor_role,action,target_type,target_id,after_state)
  values (actor,'admin','listing.bulk_import','listing',new_id::text,
    jsonb_build_object('status','draft','seller_public_id',p_seller,'attempt_id',p_attempt,'sku',item_sku,'version',1));
  return jsonb_build_object('status','created','listingId',new_id);
end $$;

create function public.admin_bulk_draft_context(p_seller uuid, p_attempt uuid, p_listing uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  shop public.seller_profiles := private.admin_bulk_shop(p_seller);
  listing public.listings := private.admin_bulk_lock_draft(actor,p_seller,p_attempt,p_listing,shop.user_id);
begin
  return jsonb_build_object('ownerId',shop.user_id,'version',listing.version,
    'mediaCount',(select count(*) from public.listing_media where listing_id = listing.id));
end $$;

create function public.admin_bulk_submit_draft(p_seller uuid, p_attempt uuid, p_listing uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  shop public.seller_profiles;
  listing public.listings;
  settings public.platform_settings;
  cap integer;
  attached integer;
  ready integer;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Submission requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  select * into settings from public.platform_settings where id for share;
  if not found then raise exception 'Settings unavailable' using errcode = '55000'; end if;
  shop := private.admin_bulk_shop(p_seller);
  listing := private.admin_bulk_lock_draft(actor,p_seller,p_attempt,p_listing,shop.user_id);
  if listing.offer_type is distinct from 'sale' then
    raise exception 'Only sale drafts are importable' using errcode = '22023';
  end if;
  if not shop.is_public or not shop.public_contact_consent or not exists (
    select 1 from private.seller_contacts where user_id = shop.user_id and whatsapp_e164 is not null
  ) then
    raise exception 'Public profile and explicit contact consent required' using errcode = '23514';
  end if;
  cap := coalesce(shop.listing_limit_override,settings.business_active_pending_limit);
  if (select count(*) from public.listings where seller_id = shop.user_id
      and seller_deleted_at is null and status in ('active','pending')) >= cap then
    raise exception 'Listing limit reached' using errcode = '54000';
  end if;
  perform a.id from public.media_assets a join public.listing_media m on m.media_id = a.id
    where m.listing_id = listing.id order by a.id for update of a;
  select count(*), count(*) filter (where a.owner_id = shop.user_id
      and a.status = 'ready' and a.purpose = 'listing_photo')
  into attached,ready from public.listing_media m join public.media_assets a on a.id = m.media_id
  where m.listing_id = listing.id;
  if attached not between 1 and 4 or ready <> attached then
    raise exception 'Invalid listing photo count' using errcode = '22023';
  end if;
  -- Validate the same category support rule before the deferred guard can
  -- report a check violation at commit for edits made by the listing owner.
  if not exists (
    select 1 from public.curated_brands b where b.slug = listing.brand_slug
      and (b.is_other or case listing.category
        when 'rackets' then b.supports_rackets when 'balls' then b.supports_balls
        when 'shoes' then b.supports_shoes else b.supports_accessories end)
  ) then
    raise exception 'Brand does not match equipment category' using errcode = '22023';
  end if;
  begin
    update public.listings set status = 'pending', version = version + 1, submitted_at = now(), updated_at = now()
      where id = listing.id;
  exception when check_violation then
    raise exception 'Imported draft is incomplete' using errcode = '22023';
  end;
  insert into private.audit_logs(actor_user_id,actor_role,action,target_type,target_id,before_state,after_state)
  values (actor,'admin','listing.bulk_submit','listing',listing.id::text,
    jsonb_build_object('status','draft','version',listing.version),
    jsonb_build_object('status','pending','version',listing.version+1,'attempt_id',p_attempt,'seller_public_id',p_seller));
  return jsonb_build_object('status','created','listingId',listing.id);
end $$;

-- Only the server's service client can pass validated Storage metadata.
-- It gets p_actor from the authenticated request context, never the upload form.
-- Recheck role and receipt inside this transaction; the pre-upload gate is not
-- relied on for write authorization after an admin/seller has been revoked.
create function public.admin_bulk_save_photo(
  p_actor uuid, p_seller uuid, p_attempt uuid, p_listing uuid, p_version integer, p_asset uuid,
  p_storage_attempt uuid, p_mime text, p_bytes integer, p_width integer, p_height integer,
  p_hash text, p_manifest jsonb, p_upload_key uuid
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  shop public.seller_profiles;
  listing public.listings;
begin
  perform private.admin_bulk_require_actor(p_actor);
  shop := private.admin_bulk_shop(p_seller);
  listing := private.admin_bulk_lock_draft(p_actor,p_seller,p_attempt,p_listing,shop.user_id);
  if p_upload_key is null then raise exception 'Upload key required' using errcode = '22023'; end if;
  return public.save_listing_photo(shop.user_id,listing.id,p_version,p_asset,p_storage_attempt,
      p_mime,p_bytes,p_width,p_height,p_hash,p_manifest,null,p_upload_key);
end $$;

revoke all on function private.admin_bulk_require_actor(uuid), private.admin_bulk_require_caller(),
  private.admin_bulk_shop(uuid), private.admin_bulk_lock_draft(uuid,uuid,uuid,uuid,uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_bulk_import_access(), public.admin_bulk_create_draft(uuid,uuid,jsonb),
  public.admin_bulk_draft_context(uuid,uuid,uuid), public.admin_bulk_submit_draft(uuid,uuid,uuid),
  public.admin_bulk_save_photo(uuid,uuid,uuid,uuid,integer,uuid,uuid,text,integer,integer,integer,text,jsonb,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_bulk_import_access(), public.admin_bulk_create_draft(uuid,uuid,jsonb),
  public.admin_bulk_draft_context(uuid,uuid,uuid), public.admin_bulk_submit_draft(uuid,uuid,uuid)
  to authenticated;
grant execute on function public.admin_bulk_save_photo(uuid,uuid,uuid,uuid,integer,uuid,uuid,text,integer,integer,integer,text,jsonb,uuid)
  to service_role;

notify pgrst, 'reload schema';
commit;
