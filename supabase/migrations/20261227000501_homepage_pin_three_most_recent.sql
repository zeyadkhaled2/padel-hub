-- Always pin the three most recently published eligible organic listings on the
-- default unfiltered homepage regardless of publication calendar date, while
-- preserving Featured placements (excluding Featured winners from organic pins),
-- 3:1 paid-to-reward Featured rotation, hourly deterministic shuffle for the
-- remaining organic pool, pagination/snapshot stability, filters, search,
-- explicit sorting, and the More Gear divider contract (today_pinned_count).
begin;
set local lock_timeout = '3s';

-- 1. Update public.search_public_listings (from 20261226025807 latest definition).
grant padelhub_market_reader to postgres;
grant create on schema public to padelhub_market_reader;

create or replace function public.search_public_listings(
  p_query text default '',
  p_category text default '',
  p_governorate text default '',
  p_brand text default '',
  p_condition text default '',
  p_offer text default '',
  p_min integer default null,
  p_max integer default null,
  p_sort text default '',
  p_page integer default 1,
  p_shoe_size numeric default null,
  p_zone text default '',
  p_snapshot bigint default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  normalized_category text := case when p_category = 'bags' then 'accessories' else p_category end;
  normalized_zone text := coalesce(p_zone, '');
  observed timestamptz := statement_timestamp();
  stamp bigint := ceil(extract(epoch from observed) * 1000)::bigint;
  anchor timestamptz;
  shuffle_hour bigint;
  is_homepage_default boolean;
  result jsonb;
begin
  if p_shoe_size is not null and (p_shoe_size < 20 or p_shoe_size > 55 or mod(p_shoe_size, 0.5) <> 0) then
    raise exception 'Invalid shoe size' using errcode = '22023';
  end if;
  if normalized_zone <> '' and normalized_zone not in (
    'new_cairo', 'rehab', 'maadi', 'heliopolis', 'nasr_city', 'zamalek', 'mokattam', 'madinaty_shorouk',
    'sheikh_zayed', 'october', 'mohandessin_dokki', 'haram_faisal', 'alexandria_center', 'smouha', 'other'
  ) then
    raise exception 'Invalid zone' using errcode = '22023';
  end if;
  if p_page is null
    or p_page < 1
    or p_page > 10000
    or char_length(p_query) > 120
    or p_min < 0
    or p_max > 500000
    or p_max < p_min
    or normalized_category is null
    or normalized_category not in ('', 'rackets', 'balls', 'shoes', 'accessories')
    or p_condition not in ('', 'new', 'used')
    or p_offer not in ('', 'sale', 'swap', 'both')
    or p_sort is null
    or p_sort not in ('', 'newest', 'low', 'high') then
    raise exception 'Invalid search' using errcode = '22023';
  end if;

  if p_snapshot between stamp - 1800000 and stamp then
    stamp := p_snapshot;
  end if;
  anchor := to_timestamp(stamp / 1000.0);
  shuffle_hour := floor(extract(epoch from anchor) / 3600)::bigint;

  is_homepage_default :=
    btrim(coalesce(p_query, '')) = ''
    and normalized_category = ''
    and p_governorate = ''
    and normalized_zone = ''
    and p_brand = ''
    and p_condition = ''
    and p_offer = ''
    and p_min is null
    and p_max is null
    and p_shoe_size is null
    and p_sort = '';

  with matches as materialized (
    select l.id, l.published_at, l.price_egp
    from public.listings l
    where l.status = 'active'
      and private.market_visible(l.id)
      and (p_shoe_size is null or (l.category = 'shoes' and l.shoe_size_eu = p_shoe_size))
      and (normalized_category = '' or l.category = normalized_category)
      and (p_governorate = '' or l.governorate_slug = p_governorate)
      and (normalized_zone = '' or l.zone_slug = normalized_zone)
      and (p_brand = '' or l.brand_slug = p_brand)
      and (p_condition = '' or l.condition = p_condition)
      and (p_offer = '' or l.offer_type = p_offer)
      and (p_min is null or l.price_egp >= p_min)
      and (p_max is null or l.price_egp <= p_max)
      and (
        p_query = ''
        or strpos(
          lower(concat_ws(' ', l.title, l.model, l.brand_slug, l.brand_custom, l.description)),
          lower(btrim(p_query))
        ) > 0
      )
  ), recent_pinned as (
    select
      m.id,
      row_number() over (order by m.published_at desc, m.id) as pin_rank
    from matches m
    where is_homepage_default
      and m.published_at is not null
    order by m.published_at desc, m.id
    limit 3
  ), ordered as (
    select
      m.id,
      rp.pin_rank,
      row_number() over (
        order by
          rp.pin_rank nulls last,
          case when is_homepage_default and rp.pin_rank is null
            then md5(shuffle_hour::text || ':' || m.id::text)
          end asc nulls last,
          case when p_sort = 'low' then m.price_egp end asc nulls last,
          case when p_sort = 'high' then m.price_egp end desc nulls last,
          m.published_at desc nulls last,
          m.id
      ) as pos
    from matches m
    left join recent_pinned rp on rp.id = m.id
  ), paged as (
    select id, pin_rank, pos
    from ordered
    order by pos
    limit 24 offset ((p_page - 1) * 24)
  )
  select
    jsonb_build_object(
      'total', (select count(*) from matches),
      'latest_published_at', (select max(published_at) from matches),
      'items', coalesce((select jsonb_agg(private.market_item(id) order by pos) from paged), '[]'::jsonb)
    ) || case
      when is_homepage_default then jsonb_build_object(
        'snapshot', stamp,
        'today_pinned_count', (select count(pin_rank) from paged)
      )
      else '{}'::jsonb
    end
  into result;

  return result;
end $$;

alter function public.search_public_listings(
  text, text, text, text, text, text, integer, integer, text, integer, numeric, text, bigint
) owner to padelhub_market_reader;
revoke all on function public.search_public_listings(
  text, text, text, text, text, text, integer, integer, text, integer, numeric, text, bigint
) from public;
grant execute on function public.search_public_listings(
  text, text, text, text, text, text, integer, integer, text, integer, numeric, text, bigint
) to anon, authenticated, service_role;

revoke create on schema public from padelhub_market_reader;
revoke padelhub_market_reader from postgres;

-- 2. Update public.browse_featured_listings (from 20261226210000 latest definition,
--    preserving exact 3:1 paid-to-reward rotation and excluding Featured winners from organic pins).
grant create on schema public to padelhub_feature_reader;
set local role padelhub_feature_reader;

create or replace function public.browse_featured_listings(
  p_category text default '',
  p_governorate text default '',
  p_zone text default '',
  p_brand text default '',
  p_condition text default '',
  p_offer text default '',
  p_min integer default null,
  p_max integer default null,
  p_shoe_size numeric default null,
  p_page integer default 1,
  p_snapshot bigint default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  normalized_category text := case when p_category = 'bags' then 'accessories' else p_category end;
  normalized_zone text := coalesce(p_zone, '');
  observed timestamptz := statement_timestamp();
  stamp bigint := ceil(extract(epoch from observed) * 1000)::bigint;
  anchor timestamptz;
  shuffle_hour bigint;
  is_homepage_default boolean;
  turn bigint;
  runtime_enabled boolean := private.featured_is_enabled();
  result jsonb;
begin
  if p_snapshot between stamp - 1800000 and stamp then
    stamp := p_snapshot;
  end if;
  anchor := to_timestamp(stamp / 1000.0);
  shuffle_hour := floor(extract(epoch from anchor) / 3600)::bigint;
  turn := floor(extract(epoch from anchor) / (60 * coalesce((
    select minutes from private.featured_intervals where changed_at <= anchor order by id desc limit 1
  ), 10)))::bigint;

  if p_shoe_size is not null and (p_shoe_size < 20 or p_shoe_size > 55 or mod(p_shoe_size, 0.5) <> 0) then
    raise exception 'Invalid shoe size' using errcode = '22023';
  end if;
  if normalized_zone <> '' and normalized_zone not in (
    'new_cairo', 'rehab', 'maadi', 'heliopolis', 'nasr_city', 'zamalek', 'mokattam', 'madinaty_shorouk',
    'sheikh_zayed', 'october', 'mohandessin_dokki', 'haram_faisal', 'alexandria_center', 'smouha', 'other'
  ) then
    raise exception 'Invalid zone' using errcode = '22023';
  end if;
  if p_page is null
    or p_page < 1
    or p_page > 10000
    or p_offer not in ('', 'sale', 'swap', 'both')
    or p_min < 0
    or p_max > 500000
    or p_max < p_min
    or normalized_category is null
    or normalized_category not in ('', 'rackets', 'balls', 'shoes', 'accessories')
    or p_condition not in ('', 'new', 'used') then
    raise exception 'Invalid search' using errcode = '22023';
  end if;

  is_homepage_default :=
    normalized_category = ''
    and p_governorate = ''
    and normalized_zone = ''
    and p_brand = ''
    and p_condition = ''
    and p_offer = ''
    and p_min is null
    and p_max is null
    and p_shoe_size is null;

  with matches as materialized (
    select l.id, l.seller_id, l.content_version, l.published_at
    from public.listings l
    where l.status = 'active'
      and private.market_visible(l.id)
      and (p_shoe_size is null or (l.category = 'shoes' and l.shoe_size_eu = p_shoe_size))
      and (normalized_category = '' or l.category = normalized_category)
      and (p_governorate = '' or l.governorate_slug = p_governorate)
      and (normalized_zone = '' or l.zone_slug = normalized_zone)
      and (p_brand = '' or l.brand_slug = p_brand)
      and (p_condition = '' or l.condition = p_condition)
      and (p_offer = '' or l.offer_type = p_offer or (p_offer = 'swap' and l.offer_type = 'both'))
      and (p_min is null or l.price_egp >= p_min)
      and (p_max is null or l.price_egp <= p_max)
  ), candidates as materialized (
    select
      m.id,
      m.seller_id,
      c.source,
      case when c.source = 'reward_boost' then 1 else 3 end as weight,
      row_number() over (partition by m.seller_id order by c.starts_at, c.id) - 1 as ad_index,
      count(*) over (partition by m.seller_id) as ad_count,
      row_number() over (order by md5(m.id::text), m.id) - 1 as ad_ord,
      count(*) over () as total_ads
    from matches m join private.featured_campaigns c on c.listing_id = m.id
    where runtime_enabled
      and c.state = 'running'
      and c.starts_at <= anchor
      and observed < c.ends_at
      and c.approved_version = m.content_version
  ), pool_meta as (
    select
      least(3, (select count(*) from matches) / 6)::integer as slot_cap,
      coalesce(bool_or(source = 'reward_boost'), false) as has_reward_boost
    from candidates
  ), paid_only_sellers as (
    select seller_id, row_number() over (order by md5(seller_id::text), seller_id) - 1 as seller_index,
      count(*) over () as seller_count
    from (select distinct seller_id from candidates) pool
  ), paid_only_winners as (
    select
      c.id,
      mod(s.seller_index + s.seller_count - mod(turn, s.seller_count), s.seller_count)::bigint as slot
    from candidates c
    join paid_only_sellers s using (seller_id)
    cross join pool_meta pm
    where not pm.has_reward_boost
      and c.ad_index = mod(turn / s.seller_count, c.ad_count)
      and mod(s.seller_index + s.seller_count - mod(turn, s.seller_count), s.seller_count) < pm.slot_cap
  ), weighted_tickets as (
    select
      c.id,
      row_number() over (
        order by ((gs.k::numeric + (c.ad_ord::numeric + 0.5) / greatest(c.total_ads, 1)::numeric) / c.weight::numeric), c.id, gs.k
      ) - 1 as ring_pos,
      count(*) over () as ring_size
    from candidates c
    cross join pool_meta pm
    cross join lateral generate_series(0, c.weight - 1) as gs(k)
    where pm.has_reward_boost and pm.slot_cap > 0
  ), weighted_deduped as (
    select distinct on (id)
      id,
      mod(ring_pos - mod(turn, ring_size) + ring_size, ring_size) as dist
    from weighted_tickets
    order by id, mod(ring_pos - mod(turn, ring_size) + ring_size, ring_size) asc
  ), weighted_winners as (
    select
      wd.id,
      (row_number() over (order by wd.dist asc, wd.id asc) - 1)::bigint as slot
    from weighted_deduped wd
    cross join pool_meta pm
    where pm.has_reward_boost
    order by wd.dist asc, wd.id asc
    limit (select slot_cap from pool_meta)
  ), winners as (
    select id, slot from paid_only_winners
    union all
    select id, slot from weighted_winners
  ), recent_pinned as (
    select
      m.id,
      row_number() over (order by m.published_at desc, m.id) as pin_rank
    from matches m
    left join winners w on w.id = m.id
    where is_homepage_default
      and w.id is null
      and m.published_at is not null
    order by m.published_at desc, m.id
    limit 3
  ), ordered as (
    select
      m.id,
      w.slot,
      rp.pin_rank,
      row_number() over (
        order by
          w.slot nulls last,
          rp.pin_rank nulls last,
          case when is_homepage_default and w.slot is null and rp.pin_rank is null
            then md5(shuffle_hour::text || ':' || m.id::text)
          end asc nulls last,
          m.published_at desc nulls last,
          m.id
      ) as pos
    from matches m
    left join winners w on w.id = m.id
    left join recent_pinned rp on rp.id = m.id
  ), paged as (
    select id, slot, pin_rank, pos
    from ordered
    order by pos
    limit 24 offset ((p_page - 1) * 24)
  )
  select
    jsonb_build_object(
      'total', (select count(*) from matches),
      'latest_published_at', (select max(published_at) from matches),
      'snapshot', stamp,
      'featured_count', count(slot),
      'items', coalesce(jsonb_agg(private.market_item(id) order by pos), '[]'::jsonb)
    ) || case
      when is_homepage_default then jsonb_build_object('today_pinned_count', count(pin_rank))
      else '{}'::jsonb
    end
  into result from paged;

  return result;
end $$;

revoke all on function public.browse_featured_listings(
  text, text, text, text, text, text, integer, integer, numeric, integer, bigint
) from public, service_role;
grant execute on function public.browse_featured_listings(
  text, text, text, text, text, text, integer, integer, numeric, integer, bigint
) to anon, authenticated;
reset role;
revoke create on schema public from padelhub_feature_reader;

notify pgrst, 'reload schema';
commit;
