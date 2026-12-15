-- Match public marketplace pagination and approval checks without changing exact offer searches.
set local lock_timeout = '2s';
create role padelhub_swap_reader nologin noinherit nobypassrls;
grant padelhub_market_reader to padelhub_swap_reader with inherit true, set false;
grant padelhub_swap_reader to postgres with set true, inherit false;
grant create on schema public to padelhub_swap_reader;

create function public.search_swappable_listings(p_query text DEFAULT ''::text, p_category text DEFAULT ''::text, p_governorate text DEFAULT ''::text, p_brand text DEFAULT ''::text, p_condition text DEFAULT ''::text, p_min integer DEFAULT NULL::integer, p_max integer DEFAULT NULL::integer, p_sort text DEFAULT ''::text, p_page integer DEFAULT 1, p_shoe_size numeric DEFAULT NULL::numeric, p_zone text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  normalized_category text := case when p_category = 'bags' then 'accessories' else p_category end;
  normalized_zone text := coalesce(p_zone, '');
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
    or p_sort not in ('', 'low', 'high') then
    raise exception 'Invalid search' using errcode = '22023';
  end if;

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
      and l.offer_type in ('swap', 'both')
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
end $function$;

revoke all on function public.search_swappable_listings(text,text,text,text,text,integer,integer,text,integer,numeric,text) from public, service_role;
grant execute on function public.search_swappable_listings(text,text,text,text,text,integer,integer,text,integer,numeric,text) to anon, authenticated;
alter function public.search_swappable_listings(text,text,text,text,text,integer,integer,text,integer,numeric,text) owner to padelhub_swap_reader;
revoke create on schema public from padelhub_swap_reader;
