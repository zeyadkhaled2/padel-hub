-- Add protected, purpose-scoped admin reads without changing the existing overview.
-- The existing restricted reviewer role retains its existing RLS/column grants.
-- One analytics scan of listing_daily_metrics provides both period totals and daily chart.
begin;
grant padelhub_review_writer to postgres with inherit true;

create function public.admin_analytics_summary() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 caller uuid := private.verified_reviewer();
 today_utc date := (now() at time zone 'UTC')::date;
 start_7d_date date := today_utc - 6;
 start_30d_date date := today_utc - 29;
 start_7d_ts timestamptz := (start_7d_date::timestamp at time zone 'UTC');
 start_30d_ts timestamptz := (start_30d_date::timestamp at time zone 'UTC');
 sellers_total bigint;
 sellers_active bigint;
 sellers_suspended bigint;
 sellers_hidden bigint;
 sellers_new_7d bigint;
 sellers_new_30d bigint;
 listings_total bigint;
 listings_active bigint;
 listings_pending bigint;
 listings_rejected bigint;
 listings_draft bigint;
 listings_sold bigint;
 listings_traded bigint;
 listings_archived bigint;
 listings_removed bigint;
 listings_new_7d bigint;
 listings_new_30d bigint;
 listings_submitted_7d bigint;
 listings_submitted_30d bigint;
 open_reports bigint;
 reports_new_7d bigint;
 reports_new_30d bigint;
 views_7d bigint;
 contacts_7d bigint;
 views_30d bigint;
 contacts_30d bigint;
 whatsapp_clicks_7d bigint;
 whatsapp_clicks_30d bigint;
 daily_engagement jsonb;
begin
 select count(*),
  count(*) filter (where account_status = 'active'),
  count(*) filter (where account_status = 'suspended'),
  count(*) filter (where account_status = 'hidden'),
  count(*) filter (where created_at >= start_7d_ts),
  count(*) filter (where created_at >= start_30d_ts)
 into sellers_total, sellers_active, sellers_suspended, sellers_hidden, sellers_new_7d, sellers_new_30d
 from public.seller_profiles;
 select count(*),
  count(*) filter (where status = 'active'),
  count(*) filter (where status = 'pending'),
  count(*) filter (where status = 'rejected'),
  count(*) filter (where status = 'draft'),
  count(*) filter (where status = 'sold'),
  count(*) filter (where status = 'traded'),
  count(*) filter (where status = 'archived'),
  count(*) filter (where status = 'removed'),
  count(*) filter (where created_at >= start_7d_ts),
  count(*) filter (where created_at >= start_30d_ts),
  count(*) filter (where submitted_at >= start_7d_ts),
  count(*) filter (where submitted_at >= start_30d_ts)
 into listings_total, listings_active, listings_pending, listings_rejected, listings_draft,
  listings_sold, listings_traded, listings_archived, listings_removed, listings_new_7d,
  listings_new_30d, listings_submitted_7d, listings_submitted_30d
 from public.listings;
 select count(*) filter (where status = 'open'),
  count(*) filter (where created_at >= start_7d_ts),
  count(*) filter (where created_at >= start_30d_ts)
 into open_reports, reports_new_7d, reports_new_30d
 from private.abuse_reports;
 -- Aggregate once per UTC day, then sum <= 30 rows and build the existing chart payload.
 select coalesce(sum(d.views) filter (where d.day >= start_7d_date), 0),
  coalesce(sum(d.contacts) filter (where d.day >= start_7d_date), 0),
  coalesce(sum(d.views), 0), coalesce(sum(d.contacts), 0),
  coalesce(sum(d.whatsapp_clicks) filter (where d.day >= start_7d_date), 0),
  coalesce(sum(d.whatsapp_clicks), 0),
  coalesce(jsonb_agg(jsonb_build_object('day',d.day,'views',d.views,'contacts',d.contacts,
    'whatsapp_clicks',d.whatsapp_clicks) order by d.day asc),'[]'::jsonb)
 into views_7d, contacts_7d, views_30d, contacts_30d, whatsapp_clicks_7d, whatsapp_clicks_30d, daily_engagement
 from (
  select m.day, coalesce(sum(m.views),0) as views, coalesce(sum(m.contacts),0) as contacts,
   coalesce(sum(m.whatsapp_button_clicks),0) as whatsapp_clicks
  from private.listing_daily_metrics m
  where m.day >= start_30d_date and m.day <= today_utc
  group by m.day
 ) d;
 return jsonb_build_object(
  'window_end_utc', today_utc,
  'kpis', jsonb_build_object(
   'sellers_total', sellers_total,'sellers_active', sellers_active,'sellers_suspended', sellers_suspended,
   'sellers_hidden', sellers_hidden,'listings_total', listings_total,'listings_active', listings_active,
   'listings_pending', listings_pending,'listings_rejected', listings_rejected,'listings_draft', listings_draft,
   'listings_sold', listings_sold,'listings_traded', listings_traded,'listings_archived', listings_archived,
   'listings_removed', listings_removed,'open_reports', open_reports,'views_30d', views_30d,
   'contacts_30d', contacts_30d,'views_7d', views_7d,'contacts_7d', contacts_7d),
  'trends', jsonb_build_object(
   'period_7d', jsonb_build_object('views',views_7d,'contacts',contacts_7d,'whatsapp_clicks',whatsapp_clicks_7d,
    'new_sellers',sellers_new_7d,'new_listings',listings_new_7d,'submitted_listings',listings_submitted_7d,'new_reports',reports_new_7d),
   'period_30d', jsonb_build_object('views',views_30d,'contacts',contacts_30d,'whatsapp_clicks',whatsapp_clicks_30d,
    'new_sellers',sellers_new_30d,'new_listings',listings_new_30d,'submitted_listings',listings_submitted_30d,'new_reports',reports_new_30d),
   'daily_engagement', daily_engagement)
 );
end $$;

create function public.admin_operations_summary() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 caller uuid := private.verified_reviewer();
 pending_count bigint;
 oldest_pending_at timestamptz;
 reports_count bigint;
 oldest_report_at timestamptz;
 suspended_count bigint;
begin
 select count(*), min(submitted_at) into pending_count, oldest_pending_at
 from public.listings where status = 'pending';
 select count(*), min(created_at) into reports_count, oldest_report_at
 from private.abuse_reports where status = 'open';
 select count(*) into suspended_count from public.seller_profiles where account_status = 'suspended';
 return jsonb_build_object('pending_listings',pending_count,'oldest_pending_submitted_at',oldest_pending_at,
  'open_reports',reports_count,'oldest_open_report_at',oldest_report_at,'suspended_sellers',suspended_count);
end $$;

-- Keyset pagination: 12 rendered rows + one lookahead. Same existing listing/profile
-- visibility rule; no settings/private before/after states or owner profile actions.
-- The existing audit_logs_recent index supports descending timestamp/id traversal.
create function public.admin_audit_page(
 p_target text default 'all', p_before_at timestamptz default null, p_before_id bigint default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 caller uuid := private.verified_reviewer();
 result jsonb;
begin
 if p_target is null or p_target not in ('all','listing','profile')
  or ((p_before_at is null) <> (p_before_id is null))
  or (p_before_at is not null and not isfinite(p_before_at))
  or (p_before_id is not null and p_before_id <= 0) then
   raise exception using errcode='22023', message='Invalid audit cursor or target';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',a.id,'actor_role',a.actor_role,'action',a.action,'target_type',a.target_type,'target_id',a.target_id,
  'target_label',case when a.target_type='listing' then l.title
     when a.target_type='profile' and p.username is not null then '@' || p.username else null end,
  'target_status',case when a.target_type='listing' then l.status
     when a.target_type='profile' then p.account_status else null end,
  'reason',a.reason,'created_at',a.created_at
 ) order by a.created_at desc,a.id desc),'[]'::jsonb)
 into result
 from (
  select id,actor_role,action,target_type,target_id,reason,created_at
  from private.audit_logs
  where target_type in ('listing','profile')
   and (target_type='listing' or actor_role in ('admin','moderator'))
   and (p_target='all' or target_type=p_target)
   and (p_before_at is null or (created_at,id)<(p_before_at,p_before_id))
  order by created_at desc,id desc limit 13
 ) a
 left join public.listings l on l.id=case when a.target_type='listing'
  and a.target_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then a.target_id::uuid end
 left join public.seller_profiles p on p.public_id=case when a.target_type='profile'
  and a.actor_role in ('admin','moderator')
  and a.target_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then a.target_id::uuid end;
 return result;
end $$;

grant create on schema public to padelhub_review_writer;
alter function public.admin_analytics_summary() owner to padelhub_review_writer;
alter function public.admin_operations_summary() owner to padelhub_review_writer;
alter function public.admin_audit_page(text,timestamptz,bigint) owner to padelhub_review_writer;
revoke all on function public.admin_analytics_summary() from public, anon;
revoke all on function public.admin_operations_summary() from public, anon;
revoke all on function public.admin_audit_page(text,timestamptz,bigint) from public, anon;
grant execute on function public.admin_analytics_summary(), public.admin_operations_summary(),
 public.admin_audit_page(text,timestamptz,bigint) to authenticated;
revoke create on schema public from padelhub_review_writer;
revoke padelhub_review_writer from postgres;
notify pgrst, 'reload schema';
commit;

