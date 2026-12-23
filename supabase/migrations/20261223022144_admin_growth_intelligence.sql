-- Read-only marketplace intelligence. Existing reviewer capability, existing data,
-- no new tracking, table grants, background work, or privileged client.
begin;
grant padelhub_review_writer to postgres;

create function public.admin_growth_intelligence(p_category text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 caller uuid := private.verified_reviewer();
 today_utc date := (now() at time zone 'UTC')::date;
 from_utc date := today_utc - 7;
 through_utc date := today_utc - 1;
 stale_cutoff timestamptz := now() - interval '336 hours';
 result jsonb;
begin
 if p_category is null or p_category not in ('','rackets','balls','shoes','accessories') then
  raise exception 'Invalid category' using errcode='22023';
 end if;

 -- Use the same visibility predicate as the public marketplace, plus active
 -- status (terminal/reserved ads are not offered as actionable supply).
 -- Materialize once: visibility/media predicates are not re-evaluated per section.
 with active_visible as materialized (
  select l.id,l.title,l.category,p.public_id as seller_public_id,p.username as seller_username,
   l.published_at,greatest(l.published_at,l.updated_at,l.last_confirmed_available_at) as last_activity_at
  from public.listings l join public.seller_profiles p on p.user_id=l.seller_id
  where l.status='active' and private.market_visible(l.id)
 ), traffic as (
  -- Existing date index bounds the time window; existing PK supports listing joins.
  -- Include only complete UTC days and recorded button clicks (not redirect requests).
  select v.id,v.title,v.category,v.seller_public_id,v.seller_username,
   sum(m.views) as views,sum(m.whatsapp_button_clicks) as clicks
  from active_visible v join private.listing_daily_metrics m on m.listing_id=v.id
  where m.day between from_utc and through_utc
    and (p_category='' or v.category=p_category)
  group by v.id,v.title,v.category,v.seller_public_id,v.seller_username
  having sum(m.views)>=20 and sum(m.whatsapp_button_clicks)*20<=sum(m.views)
  order by sum(m.views) desc,sum(m.whatsapp_button_clicks),v.id
  limit 8
 ), stale as (
  select id,title,category,seller_public_id,seller_username,last_activity_at
  from active_visible
  where published_at is not null and last_activity_at<=stale_cutoff
    and (p_category='' or category=p_category)
  order by last_activity_at,id
  limit 8
 ), categories(category) as (
  values ('rackets'::text),('balls'),('shoes'),('accessories')
 ), supply as (
  select c.category,count(v.id) as active_count
  from categories c left join active_visible v on v.category=c.category
  group by c.category
 )
 select jsonb_build_object(
  'generated_at',now(),'window_start_utc',from_utc,'window_end_utc',through_utc,
  'category',p_category,
  'high_views',coalesce((select jsonb_agg(to_jsonb(t) order by t.views desc,t.clicks,t.id) from traffic t),'[]'::jsonb),
  'stale',coalesce((select jsonb_agg(to_jsonb(s) order by s.last_activity_at,s.id) from stale s),'[]'::jsonb),
  'supply',coalesce((select jsonb_agg(to_jsonb(s) order by s.active_count,s.category) from supply s),'[]'::jsonb)
 ) into result;
 return result;
end $$;

grant create on schema public to padelhub_review_writer;
alter function public.admin_growth_intelligence(text) owner to padelhub_review_writer;
revoke all on function public.admin_growth_intelligence(text) from public,anon,authenticated;
grant execute on function public.admin_growth_intelligence(text) to authenticated;
revoke create on schema public from padelhub_review_writer;
revoke padelhub_review_writer from postgres;
notify pgrst,'reload schema';
commit;
