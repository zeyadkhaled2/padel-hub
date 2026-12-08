-- Static Style B avatar preset key on seller_profiles (zero extra DB joins/queries).
begin;
grant padelhub_profile_writer, padelhub_market_reader, padelhub_review_writer to postgres;

alter table public.seller_profiles
  add column if not exists avatar_preset text;

grant update(avatar_preset) on public.seller_profiles to padelhub_profile_writer;

alter table public.seller_profiles
  drop constraint if exists seller_profiles_avatar_preset_check;

alter table public.seller_profiles
  add constraint seller_profiles_avatar_preset_check check (
    avatar_preset is null or avatar_preset in (
      'tariq',
      'youssef',
      'karim',
      'omar',
      'hany',
      'nour',
      'salma',
      'amira',
      'mariam',
      'farah',
      'kimo',
      'boody',
      'tota',
      'zizo',
      'mekhallil'
    )
  );

comment on column public.seller_profiles.avatar_preset is
  'Static preset avatar key served from /public/avatars/v1/{avatar_preset}.svg. NULL renders initials.';

create or replace function public.update_seller_profile(p_expected_version integer, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
  p public.seller_profiles;
  k text;
  v jsonb;
  individual_limit integer;
  business_limit integer;
  target_type text;
  counted integer;
begin
  perform private.require_mutable_account(caller);
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}' then
    raise exception 'Profile patch required' using errcode = '22023';
  end if;
  for k, v in select * from jsonb_each(p_patch) loop
    if k not in ('display_name', 'governorate_slug', 'account_type', 'bio', 'district_text', 'favorite_racket', 'is_public', 'avatar_preset') then
      raise exception 'Field not editable' using errcode = '22023';
    end if;
    if k = 'is_public' then
      if jsonb_typeof(v) <> 'boolean' then
        raise exception 'Boolean required' using errcode = '22023';
      end if;
    elsif jsonb_typeof(v) <> 'string' and not (k in ('bio', 'district_text', 'favorite_racket', 'avatar_preset') and v = 'null'::jsonb) then
      raise exception 'Text required' using errcode = '22023';
    end if;
    if k = 'avatar_preset' and jsonb_typeof(v) = 'string' and (p_patch->>'avatar_preset') not in (
      'tariq', 'youssef', 'karim', 'omar', 'hany',
      'nour', 'salma', 'amira', 'mariam', 'farah',
      'kimo', 'boody', 'tota', 'zizo', 'mekhallil'
    ) then
      raise exception 'Invalid avatar preset' using errcode = '22023';
    end if;
  end loop;
  select individual_active_pending_limit, business_active_pending_limit
    into individual_limit, business_limit
  from public.platform_settings where id for share;
  if not found then
    raise exception 'Settings unavailable' using errcode = '55000';
  end if;
  select * into p from public.seller_profiles where user_id = caller for update;
  if not found then
    raise exception 'Profile unavailable' using errcode = '42501';
  end if;
  if p_expected_version is distinct from p.version then
    raise exception 'Stale profile version' using errcode = 'PT409';
  end if;
  if p.account_status <> 'active' and p_patch <> '{"is_public":false}'::jsonb then
    raise exception 'Profile suspended' using errcode = '42501';
  end if;
  target_type := coalesce(p_patch->>'account_type', p.account_type);
  if p.account_type = 'business' and target_type = 'individual' then
    select count(*) into counted from public.listings where seller_id = caller and status in ('active', 'pending');
    if counted > coalesce(p.listing_limit_override, individual_limit) then
      raise exception 'Listing limit exceeded' using errcode = 'PT409';
    end if;
  end if;
  update public.seller_profiles set
    display_name = case when p_patch ? 'display_name' then p_patch->>'display_name' else display_name end,
    governorate_slug = case when p_patch ? 'governorate_slug' then p_patch->>'governorate_slug' else governorate_slug end,
    account_type = target_type,
    bio = case when p_patch ? 'bio' then p_patch->>'bio' else bio end,
    district_text = case when p_patch ? 'district_text' then p_patch->>'district_text' else district_text end,
    favorite_racket = case when p_patch ? 'favorite_racket' then p_patch->>'favorite_racket' else favorite_racket end,
    avatar_preset = case when p_patch ? 'avatar_preset' then p_patch->>'avatar_preset' else avatar_preset end,
    is_public = case when p_patch ? 'is_public' then (p_patch->>'is_public')::boolean else is_public end,
    version = version + 1,
    updated_at = now()
  where user_id = caller;
  perform private.record_profile_action(caller, 'profile.update', p.version + 1);
  return public.get_my_profile_bundle();
end $$;

create or replace function public.get_my_profile_bundle()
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
    'user_id', p.user_id,
    'public_id', p.public_id,
    'username', p.username,
    'display_name', p.display_name,
    'account_type', p.account_type,
    'bio', p.bio,
    'governorate_slug', p.governorate_slug,
    'district_text', p.district_text,
    'favorite_racket', p.favorite_racket,
    'avatar_preset', p.avatar_preset,
    'likes_count', p.likes_count,
    'is_public', p.is_public,
    'account_status', p.account_status,
    'version', p.version,
    'public_contact_consent', p.public_contact_consent,
    'whatsapp_e164', c.whatsapp_e164,
    'contact_version', c.version
  )
  into result
  from public.seller_profiles p
  join private.seller_contacts c on c.user_id = p.user_id
  where p.user_id = caller;

  return result;
end $$;

create or replace function private.market_item(p_listing uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', l.id,
    'title', l.title,
    'category', l.category,
    'status', l.status,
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
    'last_confirmed_available_at', l.last_confirmed_available_at,
    'published_at', l.published_at,
    'seller', jsonb_build_object(
      'display_name', p.display_name,
      'username', p.username,
      'account_type', p.account_type,
      'avatar_preset', p.avatar_preset
    ),
    'media_ids', (select jsonb_agg(m.media_id order by m.sort_order) from public.listing_media m where m.listing_id = l.id)
  )
  from public.listings l
  join public.seller_profiles p on p.user_id = l.seller_id
  where l.id = p_listing;
$$;

create or replace function public.get_public_profile(p_username text, p_page integer default 1)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.seller_profiles;
  viewer_id uuid;
  items jsonb;
  total integer;
begin
  if p_username is null or p_username !~ '^[A-Za-z0-9_]{3,24}$' or p_page is null or p_page < 1 or p_page > 10000 then
    raise exception 'Invalid profile request' using errcode = '22023';
  end if;

  select * into p
  from public.seller_profiles
  where lower(username) = lower(p_username)
    and is_public
    and account_status = 'active';
  if not found then
    return null;
  end if;

  viewer_id := private.active_viewer_uid();

  select count(*) into total
  from public.listings l
  where l.seller_id = p.user_id
    and l.status = 'active'
    and private.market_visible(l.id);

  select coalesce(jsonb_agg(private.market_item(x.id) order by x.published_at desc, x.id), '[]'::jsonb)
  into items
  from (
    select l.id, l.published_at
    from public.listings l
    where l.seller_id = p.user_id
      and l.status = 'active'
      and private.market_visible(l.id)
    order by l.published_at desc, l.id
    limit 24 offset (p_page - 1) * 24
  ) x;

  return jsonb_build_object(
    'public_id', p.public_id,
    'username', p.username,
    'display_name', p.display_name,
    'account_type', p.account_type,
    'bio', p.bio,
    'governorate_slug', p.governorate_slug,
    'district_text', p.district_text,
    'favorite_racket', p.favorite_racket,
    'avatar_preset', p.avatar_preset,
    'likes_count', p.likes_count,
    'viewer_has_liked', (
      viewer_id is not null
      and viewer_id <> p.user_id
      and exists (
        select 1
        from public.profile_likes pl
        where pl.profile_user_id = p.user_id
          and pl.liker_user_id = viewer_id
      )
    ),
    'is_own_profile', (viewer_id is not null and viewer_id = p.user_id),
    'items', items,
    'total', total
  );
end $$;

create or replace function public.admin_seller_detail(p_seller_public_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_reviewer();
  settings public.platform_settings;
  p public.seller_profiles;
  today_utc date := (now() at time zone 'UTC')::date;
  start_30d_date date := today_utc - 29;
  default_cap integer;
  effective_cap integer;
  has_contact boolean := false;
  c_draft integer := 0;
  c_pending integer := 0;
  c_rejected integer := 0;
  c_active integer := 0;
  c_reserved integer := 0;
  c_sold integer := 0;
  c_traded integer := 0;
  c_archived integer := 0;
  c_removed integer := 0;
  c_total integer := 0;
  c_public_visible integer := 0;
  open_reports integer := 0;
  views_30d bigint := 0;
  contacts_30d bigint := 0;
  recent_activity jsonb;
begin
  if p_seller_public_id is null then
    raise exception 'Invalid seller identifier' using errcode = '22023';
  end if;

  select * into settings from public.platform_settings where id;
  if not found then
    raise exception 'Settings unavailable' using errcode = '55000';
  end if;

  select * into p from public.seller_profiles where public_id = p_seller_public_id;
  if not found then
    return null;
  end if;

  select exists(
    select 1 from private.seller_contacts c
    where c.user_id = p.user_id and c.whatsapp_e164 is not null
  ) into has_contact;

  default_cap := case
    when p.account_type = 'business' then settings.business_active_pending_limit
    else settings.individual_active_pending_limit
  end;
  effective_cap := coalesce(p.listing_limit_override, default_cap);

  select
    count(*)::integer,
    count(*) filter (where l.status = 'draft')::integer,
    count(*) filter (where l.status = 'pending')::integer,
    count(*) filter (where l.status = 'rejected')::integer,
    count(*) filter (where l.status = 'active')::integer,
    count(*) filter (where l.status = 'reserved')::integer,
    count(*) filter (where l.status = 'sold')::integer,
    count(*) filter (where l.status = 'traded')::integer,
    count(*) filter (where l.status = 'archived')::integer,
    count(*) filter (where l.status = 'removed')::integer,
    count(*) filter (where private.market_visible(l.id))::integer
  into
    c_total, c_draft, c_pending, c_rejected, c_active, c_reserved,
    c_sold, c_traded, c_archived, c_removed, c_public_visible
  from public.listings l
  where l.seller_id = p.user_id;

  select count(*)::integer into open_reports
  from private.abuse_reports r
  where r.status = 'open'
    and (
      r.target_profile_id = p.user_id
      or exists (
        select 1 from public.listings l
        where l.id = r.target_listing_id and l.seller_id = p.user_id
      )
    );

  select
    coalesce(sum(m.views), 0),
    coalesce(sum(m.contacts), 0)
  into views_30d, contacts_30d
  from private.listing_daily_metrics m
  join public.listings l on l.id = m.listing_id
  where l.seller_id = p.user_id
    and m.day >= start_30d_date
    and m.day <= today_utc;

  with seller_activity as (
    (
      select
        a.id,
        a.actor_role,
        a.action,
        a.target_type,
        a.target_id,
        '@' || p.username as target_label,
        p.account_status as target_status,
        a.reason,
        a.created_at
      from private.audit_logs a
      where a.target_type = 'profile'
        and a.target_id = p.public_id::text
        and a.actor_role in ('admin', 'moderator')
      order by a.created_at desc, a.id desc
      limit 12
    )
    union all
    (
      select
        a.id,
        a.actor_role,
        a.action,
        a.target_type,
        a.target_id,
        l.title as target_label,
        l.status as target_status,
        a.reason,
        a.created_at
      from public.listings l
      join private.audit_logs a
        on a.target_type = 'listing'
        and a.target_id = l.id::text
      where l.seller_id = p.user_id
        and a.actor_role in ('admin', 'moderator')
      order by a.created_at desc, a.id desc
      limit 12
    )
  ), bounded_activity as (
    select * from seller_activity
    order by created_at desc, id desc
    limit 12
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'actor_role', b.actor_role,
        'action', b.action,
        'target_type', b.target_type,
        'target_id', b.target_id,
        'target_label', b.target_label,
        'target_status', b.target_status,
        'reason', b.reason,
        'created_at', b.created_at
      )
      order by b.created_at desc, b.id desc
    ),
    '[]'::jsonb
  ) into recent_activity
  from bounded_activity b;

  return jsonb_build_object(
    'profile', jsonb_build_object(
      'public_id', p.public_id,
      'username', p.username,
      'display_name', p.display_name,
      'account_type', p.account_type,
      'account_status', p.account_status,
      'governorate_slug', p.governorate_slug,
      'district_text', p.district_text,
      'bio', p.bio,
      'favorite_racket', p.favorite_racket,
      'avatar_preset', p.avatar_preset,
      'is_public', p.is_public,
      'public_profile_visible', (p.is_public and p.account_status = 'active'),
      'public_contact_consent', p.public_contact_consent,
      'public_contact_consented_at', p.public_contact_consented_at,
      'has_contact', has_contact,
      'version', p.version,
      'created_at', p.created_at,
      'updated_at', p.updated_at
    ),
    'allowance', jsonb_build_object(
      'individual_default', settings.individual_active_pending_limit,
      'business_default', settings.business_active_pending_limit,
      'default_limit', default_cap,
      'override_limit', p.listing_limit_override,
      'effective_limit', effective_cap,
      'active_count', c_active,
      'pending_count', c_pending,
      'used_count', (c_active + c_pending),
      'remaining_count', greatest(effective_cap - (c_active + c_pending), 0),
      'over_limit', ((c_active + c_pending) > effective_cap),
      'override_min', 0,
      'override_max', 500
    ),
    'listing_counts', jsonb_build_object(
      'total', c_total,
      'public_visible', c_public_visible,
      'draft', c_draft,
      'pending', c_pending,
      'rejected', c_rejected,
      'active', c_active,
      'reserved', c_reserved,
      'sold', c_sold,
      'traded', c_traded,
      'archived', c_archived,
      'removed', c_removed
    ),
    'open_reports_count', open_reports,
    'engagement_30d', jsonb_build_object(
      'views', views_30d,
      'contacts', contacts_30d,
      'window_end_utc', today_utc
    ),
    'recent_activity', recent_activity
  );
end $$;

revoke padelhub_profile_writer, padelhub_market_reader, padelhub_review_writer from postgres;

notify pgrst, 'reload schema';

commit;
