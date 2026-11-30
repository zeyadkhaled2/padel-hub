-- Replace the narrow 'bags' category with open-ended 'accessories' (covering bags,
-- grips, wristbands, frame protectors, pressurizers, and any padel gear outside
-- rackets, balls, and shoes). Sale-only, 3-4 photos, optional model, and backwards-
-- compatible normalization of legacy 'bags' RPC inputs during rollout.

begin;

grant padelhub_listing_writer, padelhub_review_writer, padelhub_market_reader to postgres;

alter table public.listings drop constraint listings_category_check;
alter table public.listings drop constraint listing_accessories_sale;
alter table public.listings drop constraint listing_accessories_fields;
alter table public.listings drop constraint listing_complete;

update public.listings
set category = 'accessories'
where category = 'bags';

alter table public.listings
  add constraint listings_category_check
  check (category in ('rackets', 'balls', 'shoes', 'accessories'));

alter table public.listings
  add constraint listing_accessories_sale
  check (category not in ('shoes', 'accessories') or offer_type is null or offer_type = 'sale');

alter table public.listings
  add constraint listing_accessories_fields
  check (
    category not in ('shoes', 'accessories')
    or (
      racket_damage_repair_disclosure is null
      and racket_year is null
      and racket_shape is null
      and racket_weight_grams is null
      and racket_purchase_date is null
      and balls_quantity_packaging is null
      and balls_availability_note is null
    )
  );

alter table public.listings
  add constraint listing_complete
  check (
    status in ('draft', 'rejected', 'archived', 'removed')
    or (
      char_length(btrim(coalesce(title, ''))) >= 3
      and (category = 'accessories' or char_length(btrim(coalesce(model, ''))) >= 1)
      and char_length(btrim(coalesce(description, ''))) >= 10
      and char_length(btrim(coalesce(condition_disclosure, ''))) >= 3
      and governorate_slug is not null
      and brand_slug is not null
      and condition is not null
      and offer_type is not null
      and (brand_slug <> 'other' or brand_custom is not null)
      and (offer_type not in ('sale', 'both') or price_egp is not null)
      and (offer_type not in ('swap', 'both') or char_length(btrim(coalesce(swap_preference, ''))) >= 3)
      and (category <> 'rackets' or char_length(btrim(coalesce(racket_damage_repair_disclosure, ''))) >= 3)
      and (category <> 'balls' or char_length(btrim(coalesce(balls_quantity_packaging, ''))) >= 2)
    )
  );

insert into public.username_registry (username_lower, kind)
values
  ('accessory', 'reserved'),
  ('accessories', 'reserved'),
  ('bag', 'reserved'),
  ('bags', 'reserved'),
  ('shoe', 'reserved'),
  ('shoes', 'reserved')
on conflict (username_lower) do nothing;

create or replace function public.create_listing_draft(p_category text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
  normalized_category text := case when p_category = 'bags' then 'accessories' else p_category end;
  listing uuid;
begin
  perform private.require_mutable_account(caller);
  perform 1 from public.seller_profiles where user_id = caller and account_status = 'active' for update;
  if not found then
    raise exception 'Profile unavailable' using errcode = '42501';
  end if;
  insert into public.listings (seller_id, category)
  values (caller, normalized_category)
  returning id into listing;
  perform private.record_listing_action(caller, listing, 'listing.create', 1);
  return public.get_my_listing(listing);
end $$;

alter function public.create_listing_draft(text) owner to padelhub_listing_writer;
revoke all on function public.create_listing_draft(text) from public;
grant execute on function public.create_listing_draft(text) to authenticated, service_role;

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
  p_shoe_size numeric default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  normalized_category text := case when p_category = 'bags' then 'accessories' else p_category end;
  result jsonb;
begin
  if p_shoe_size is not null and (p_shoe_size < 20 or p_shoe_size > 55 or mod(p_shoe_size, 0.5) <> 0) then
    raise exception 'Invalid shoe size' using errcode = '22023';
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
    or p_sort not in ('', 'low', 'high') then
    raise exception 'Invalid search' using errcode = '22023';
  end if;

  with matches as materialized (
    select l.*
    from public.listings l
    where l.status = 'active'
      and private.market_visible(l.id)
      and (p_shoe_size is null or (l.category = 'shoes' and l.shoe_size_eu = p_shoe_size))
      and (normalized_category = '' or l.category = normalized_category)
      and (p_governorate = '' or l.governorate_slug = p_governorate)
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
  ), ordered as (
    select
      id,
      row_number() over (
        order by
          case when p_sort = 'low' then price_egp end asc nulls last,
          case when p_sort = 'high' then price_egp end desc nulls last,
          published_at desc nulls last,
          id
      ) pos
    from matches
  ), paged as (
    select * from ordered order by pos limit 24 offset ((p_page - 1) * 24)
  )
  select jsonb_build_object(
    'total', (select count(*) from matches),
    'items', coalesce((select jsonb_agg(private.market_item(id) order by pos) from paged), '[]'::jsonb)
  )
  into result;

  return result;
end $$;

alter function public.search_public_listings(text, text, text, text, text, text, integer, integer, text, integer, numeric) owner to padelhub_market_reader;
revoke all on function public.search_public_listings(text, text, text, text, text, text, integer, integer, text, integer, numeric) from public;
grant execute on function public.search_public_listings(text, text, text, text, text, text, integer, integer, text, integer, numeric) to anon, authenticated, service_role;

create or replace function public.admin_listing_inventory(
  p_query text default '',
  p_status text default '',
  p_category text default '',
  p_account_type text default '',
  p_governorate text default '',
  p_sort text default 'created',
  p_page integer default 1,
  p_seller_public_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_reviewer();
  normalized_category text := case when p_category = 'bags' then 'accessories' else p_category end;
  result jsonb;
begin
  if p_query is null
    or char_length(p_query) > 120
    or p_status is null
    or p_status not in ('', 'draft', 'pending', 'rejected', 'active', 'reserved', 'sold', 'traded', 'archived', 'removed')
    or normalized_category is null
    or normalized_category not in ('', 'rackets', 'balls', 'shoes', 'accessories')
    or p_account_type is null
    or p_account_type not in ('', 'individual', 'business')
    or p_governorate is null
    or (
      p_governorate <> ''
      and p_governorate not in (
        'cairo', 'giza', 'alexandria', 'dakahlia', 'red_sea', 'beheira', 'fayoum', 'gharbia',
        'ismailia', 'menoufia', 'minya', 'qalyubia', 'new_valley', 'suez', 'aswan', 'assiut',
        'beni_suef', 'port_said', 'damietta', 'sharqia', 'south_sinai', 'kafr_el_sheikh',
        'matrouh', 'luxor', 'qena', 'north_sinai', 'sohag'
      )
    )
    or p_sort is null
    or p_sort not in ('created', 'updated', 'pending')
    or p_page is null
    or p_page not between 1 and 10000 then
    raise exception 'Invalid inventory query' using errcode = '22023';
  end if;

  with matches as materialized (
    select
      l.id, l.title, l.category, l.status, l.offer_type, l.price_egp, l.swap_preference,
      l.created_at, l.updated_at, l.submitted_at,
      p.display_name, p.username, p.public_id as seller_public_id
    from public.listings l
    left join public.seller_profiles p on p.user_id = l.seller_id
    where (p_status = '' or l.status = p_status)
      and (normalized_category = '' or l.category = normalized_category)
      and (p_account_type = '' or p.account_type = p_account_type)
      and (p_governorate = '' or l.governorate_slug = p_governorate)
      and (p_seller_public_id is null or p.public_id = p_seller_public_id)
      and (
        btrim(p_query) = ''
        or lower(l.id::text) = lower(btrim(p_query))
        or strpos(
          lower(concat_ws(' ', l.title, l.brand_slug, l.brand_custom, l.model, p.display_name, p.username)),
          lower(btrim(p_query))
        ) > 0
      )
  ), ordered as (
    select *, row_number() over (
      order by
        case when p_sort = 'pending' then case when status = 'pending' then 0 else 1 end end,
        case when p_sort = 'pending' and status = 'pending' then submitted_at end asc nulls last,
        case when p_sort = 'updated' then updated_at end desc,
        case when p_sort in ('created', 'pending') then created_at end desc,
        id
    ) pos
    from matches
  ), paged as (
    select * from ordered order by pos limit 24 offset (p_page - 1) * 24
  )
  select jsonb_build_object(
    'total', (select count(*) from matches),
    'counts', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.listings group by status) c),
    'filtered_seller', case
      when p_seller_public_id is not null then (
        select jsonb_build_object('public_id', sp.public_id, 'display_name', sp.display_name, 'username', sp.username)
        from public.seller_profiles sp
        where sp.public_id = p_seller_public_id
      )
      else null
    end,
    'items', coalesce((
      select jsonb_agg(
        (to_jsonb(q) - 'pos') || jsonb_build_object(
          'public_visible', private.market_visible(q.id),
          'cover_media_id', (
            select m.media_id
            from public.listing_media m
            join public.media_assets a on a.id = m.media_id
            join public.listings l on l.id = m.listing_id
            where m.listing_id = q.id
              and a.status = 'ready'
              and a.purpose = 'listing_photo'
              and a.owner_id = l.seller_id
              and m.owner_id = l.seller_id
            order by m.sort_order, m.media_id
            limit 1
          )
        )
        order by q.pos
      )
      from paged q
    ), '[]'::jsonb)
  )
  into result;

  return result;
end $$;

alter function public.admin_listing_inventory(text, text, text, text, text, text, integer, uuid) owner to padelhub_review_writer;
revoke all on function public.admin_listing_inventory(text, text, text, text, text, text, integer, uuid) from public;
grant execute on function public.admin_listing_inventory(text, text, text, text, text, text, integer, uuid) to authenticated, service_role;

revoke padelhub_listing_writer, padelhub_review_writer, padelhub_market_reader from postgres;
notify pgrst, 'reload schema';

commit;
