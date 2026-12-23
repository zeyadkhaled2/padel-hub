-- Synthetic test data only; rolls back all fixture rows.
begin;
create extension if not exists pgtap with schema extensions;
set search_path=public,extensions;
select no_plan();
grant usage on schema extensions to anon,authenticated,service_role;
insert into auth.users(id,email_confirmed_at) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',now()),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',now()),
 ('11111111-1111-4111-8111-111111111111',now()),
 ('22222222-2222-4222-8222-222222222222',now());
insert into private.admin_roles(user_id,role) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','admin'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','moderator');

set local role authenticated;
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';
select public.create_seller_profile('growth_owner','Growth test owner','giza');
select public.update_seller_profile(1,'{"is_public":true}');
select public.update_my_contact(2,1,'+201000000001',true);
set local request.jwt.claims='{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal1","session_id":"00000000-0000-4000-8000-000000000002","amr":[{"method":"password","timestamp":1795000000}]}';
select public.create_seller_profile('growth_private','Growth private owner','giza');

reset role;
create temp table growth_rows(tag text primary key,id uuid);
insert into growth_rows values
 ('qualified',test_fixtures.listing('11111111-1111-4111-8111-111111111111','active')),
 ('small',test_fixtures.listing('11111111-1111-4111-8111-111111111111','active')),
 ('above_ratio',test_fixtures.listing('11111111-1111-4111-8111-111111111111','active')),
 ('stale_boundary',test_fixtures.listing('11111111-1111-4111-8111-111111111111','active')),
 ('fresh_confirmed',test_fixtures.listing('11111111-1111-4111-8111-111111111111','active')),
 ('not_visible',test_fixtures.listing('22222222-2222-4222-8222-222222222222','active')),
 ('sold',test_fixtures.listing('11111111-1111-4111-8111-111111111111','sold')),
 ('reserved',test_fixtures.listing('11111111-1111-4111-8111-111111111111','reserved')),
 ('pending',test_fixtures.listing('11111111-1111-4111-8111-111111111111','pending'));
grant select on growth_rows to authenticated;
update public.listings l set
 title='Growth '||f.tag,published_at=now()-interval '1 day',
 updated_at=now()-interval '1 day',last_confirmed_available_at=null
 from growth_rows f where l.id=f.id;
update public.listings l set
 published_at=now()-interval '336 hours',updated_at=now()-interval '336 hours'
 from growth_rows f where l.id=f.id and f.tag in ('stale_boundary','fresh_confirmed','sold','reserved','not_visible');
update public.listings set last_confirmed_available_at=now()-interval '1 day'
 where id=(select id from growth_rows where tag='fresh_confirmed');

-- Match the authoritative review manifest so active rows are actually public.
insert into private.listing_moderation_state(listing_id,last_decision,reviewed_content_version,reviewed_media_manifest)
 select l.id,'approved',l.content_version,(select coalesce(jsonb_agg(jsonb_build_object('media_id',a.id,'sort_order',m.sort_order,'ready_attempt_id',a.ready_attempt_id,'content_sha256',a.content_sha256,'variants',a.ready_manifest) order by m.sort_order),'[]'::jsonb) from public.listing_media m join public.media_assets a on a.id=m.media_id where m.listing_id=l.id)
 from public.listings l join growth_rows f on l.id=f.id where l.status in ('active','sold','reserved');

insert into private.listing_daily_metrics(listing_id,day,views,contacts,whatsapp_button_clicks)
select f.id,(now() at time zone 'UTC')::date-v.days_ago,v.views,v.redirects,v.clicks
from growth_rows f join (values
 ('qualified',7,10,100,0),('qualified',1,10,150,1),
 ('qualified',8,50,500,20),('qualified',0,100,1000,20),
 ('small',1,19,30,0),('above_ratio',1,20,0,2),
 ('sold',1,100,0,0),('reserved',1,100,0,0),
 ('not_visible',1,100,0,0),('pending',1,100,0,0)
) v(tag,days_ago,views,redirects,clicks) on v.tag=f.tag;

set local role anon;
select throws_ok($$select public.admin_growth_intelligence()$$,'42501',null,'guest denied');
set local role authenticated;
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}],"user_metadata":{"role":"admin"}}';
select throws_ok($$select public.admin_growth_intelligence()$$,'42501',null,'ordinary seller denied even with spoofed role');
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal1","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000}]}';
select throws_ok($$select public.admin_growth_intelligence()$$,'42501',null,'admin without MFA denied');
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000099","amr":[{"method":"otp","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select throws_ok($$select public.admin_growth_intelligence()$$,'42501',null,'MFA recovery session denied');
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select throws_ok($$select public.admin_growth_intelligence('not-a-category')$$,'22023',null,'invalid category rejected');
select throws_ok($$select public.admin_growth_intelligence(null)$$,'22023',null,'null category rejected');

create temp table growth_result as select public.admin_growth_intelligence() as result;
select is((select (result->>'window_start_utc')::date from growth_result),(now() at time zone 'UTC')::date-7,'seven complete UTC days start inclusive');
select is((select (result->>'window_end_utc')::date from growth_result),(now() at time zone 'UTC')::date-1,'yesterday UTC end inclusive');
select is((select jsonb_array_length(result->'high_views') from growth_result),1,'only qualified visible active listing appears');
select is((select (result->'high_views'->0->>'id')::uuid from growth_result),(select id from growth_rows where tag='qualified'),'listing identified by public listing ID');
select is((select (result->'high_views'->0->>'views')::integer from growth_result),20,'today and older day excluded');
select is((select (result->'high_views'->0->>'clicks')::integer from growth_result),1,'250 redirect requests are not button clicks');
select ok(not(select result->'high_views'->0 ?| array['contacts','seller_id','phone','whatsapp_e164'] from growth_result),'no raw seller/contact data exposed');
select is((select jsonb_array_length(result->'stale') from growth_result),1,'one stale visible active ad');
select is((select (result->'stale'->0->>'id')::uuid from growth_result),(select id from growth_rows where tag='stale_boundary'),'exact 14-day boundary included, recently confirmed excluded');
select is((select jsonb_array_length(result->'supply') from growth_result),4,'all categories including zero supply');
select is((select (s->>'active_count')::integer from growth_result cross join lateral jsonb_array_elements(result->'supply') s where s->>'category'='balls'),5,'only active visible supply counted');
select is((select (s->>'active_count')::integer from growth_result cross join lateral jsonb_array_elements(result->'supply') s where s->>'category'='rackets'),0,'empty category shown explicitly');
select is(jsonb_array_length(public.admin_growth_intelligence('rackets')->'high_views'),0,'category filter excludes other category');
select is(jsonb_array_length(public.admin_growth_intelligence('rackets')->'stale'),0,'category filter applies to stale list');
select is(jsonb_array_length(public.admin_growth_intelligence('rackets')->'supply'),4,'supply continues to show all categories');
set local request.jwt.claims='{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is(jsonb_array_length(public.admin_growth_intelligence()->'high_views'),1,'trusted moderator with MFA allowed');
reset role;
update private.admin_roles set revoked_at=now() where user_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
set local role authenticated;
select throws_ok($$select public.admin_growth_intelligence()$$,'42501',null,'revoked moderator denied');
reset role;

-- Bound both shortlists and test deterministic ranking and representative count.
insert into growth_rows
select 'additional-'||n,test_fixtures.listing('11111111-1111-4111-8111-111111111111','active')
from generate_series(1,10) n;
update public.listings l set published_at=now()-interval '20 days',updated_at=now()-interval '20 days'
from growth_rows f where f.id=l.id and f.tag like 'additional-%';
insert into private.listing_moderation_state(listing_id,last_decision,reviewed_content_version,reviewed_media_manifest)
select l.id,'approved',l.content_version,(select coalesce(jsonb_agg(jsonb_build_object('media_id',a.id,'sort_order',m.sort_order,'ready_attempt_id',a.ready_attempt_id,'content_sha256',a.content_sha256,'variants',a.ready_manifest) order by m.sort_order),'[]'::jsonb) from public.listing_media m join public.media_assets a on a.id=m.media_id where m.listing_id=l.id)
from public.listings l join growth_rows f on l.id=f.id where f.tag like 'additional-%';
insert into private.listing_daily_metrics(listing_id,day,views,contacts,whatsapp_button_clicks)
select id,(now() at time zone 'UTC')::date-1,30,0,0 from growth_rows where tag like 'additional-%';
set local role authenticated;
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is(jsonb_array_length(public.admin_growth_intelligence()->'high_views'),8,'traffic results bounded');
select is(jsonb_array_length(public.admin_growth_intelligence()->'stale'),8,'stale results bounded');
select is((public.admin_growth_intelligence()->'high_views'->0->>'views')::integer,30,'sort highest view count first');
reset role;
select * from finish();
rollback;
