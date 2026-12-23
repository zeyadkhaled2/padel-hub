-- Purpose scoped admin reads regression, privilege and payload evidence.
begin;
create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
set search_path=public,extensions;
select plan(46);
grant usage on schema extensions to anon,authenticated,service_role;

insert into auth.users(id,email_confirmed_at) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',now()),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',now()),
 ('11111111-1111-4111-8111-111111111111',now()),
 ('22222222-2222-4222-8222-222222222222',now()),
 ('33333333-3333-4333-8333-333333333333',now());

insert into private.admin_roles(user_id,role) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','admin'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','moderator');

-- 1. Privilege hygiene: review writer cannot read sensitive audit_logs columns (4 assertions)
select ok(has_column_privilege('padelhub_review_writer','private.audit_logs','action','SELECT'),'review writer can read audit action');
select ok(not has_column_privilege('padelhub_review_writer','private.audit_logs','actor_user_id','SELECT'),'review writer cannot read actor_user_id');
select ok(not has_column_privilege('padelhub_review_writer','private.audit_logs','before_state','SELECT'),'review writer cannot read before_state');
select ok(not has_column_privilege('padelhub_review_writer','private.audit_logs','after_state','SELECT'),'review writer cannot read after_state');
select ok(not has_table_privilege('authenticated','private.audit_logs','SELECT'),'authenticated has no direct table read on private.audit_logs');

-- 2. Prepare synthetic sellers, listings across statuses, reports, metrics, and audit logs
set local role authenticated;
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';
select public.create_seller_profile('ov_active','Overview Active','cairo');
select public.update_seller_profile(1,'{"is_public":true}');
select public.update_my_contact(2,1,'+201000000011',true);

set local request.jwt.claims='{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal1","session_id":"00000000-0000-4000-8000-000000000002","amr":[{"method":"password","timestamp":1795000000}]}';
select public.create_seller_profile('ov_suspended','Overview Suspended','giza');
select public.update_seller_profile(1,'{"is_public":true}');

set local request.jwt.claims='{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal1","session_id":"00000000-0000-4000-8000-000000000003","amr":[{"method":"password","timestamp":1795000000}]}';
select public.create_seller_profile('ov_reporter','Overview Reporter','alexandria');

reset role;
-- Make ov_suspended created 15 days ago and suspended; keep ov_active & ov_reporter within 7d
update public.seller_profiles
 set account_status='suspended', created_at=now()-interval '15 days'
 where user_id='22222222-2222-4222-8222-222222222222';

create temp table ov_listings(tag text primary key, id uuid);
insert into ov_listings(tag,id) values
 ('active',   test_fixtures.listing('11111111-1111-4111-8111-111111111111','active')),
 ('pending',  test_fixtures.listing('11111111-1111-4111-8111-111111111111','pending')),
 ('rejected', test_fixtures.listing('11111111-1111-4111-8111-111111111111','rejected')),
 ('draft',    test_fixtures.listing('11111111-1111-4111-8111-111111111111','draft')),
 ('sold',     test_fixtures.listing('11111111-1111-4111-8111-111111111111','sold')),
 ('archived', test_fixtures.listing('11111111-1111-4111-8111-111111111111','archived')),
 ('removed',  test_fixtures.listing('11111111-1111-4111-8111-111111111111','removed'));

-- Also create one traded racket listing
insert into ov_listings(tag,id) values ('traded', test_fixtures.listing('11111111-1111-4111-8111-111111111111','active'));
update public.listings
 set category='rackets', status='traded', offer_type='swap', price_egp=null,
     balls_quantity_packaging=null, swap_preference='Control racket', racket_damage_repair_disclosure='None',
     title='Traded Racket Fixture'
 where id=(select id from ov_listings where tag='traded');

-- Set explicit pending submission timestamp for oldest_pending_submitted_at check
update public.listings
 set submitted_at=now()-interval '2 hours', title='Pending Overview Listing'
 where id=(select id from ov_listings where tag='pending');

-- Add 1 open report and 1 dismissed report
insert into private.abuse_reports(reporter_user_id,target_type,target_listing_id,reason_code,details,status,created_at) values
 ('33333333-3333-4333-8333-333333333333','listing',(select id from ov_listings where tag='active'),'spam','Open synthetic report','open',now()-interval '1 hour'),
 ('33333333-3333-4333-8333-333333333333','listing',(select id from ov_listings where tag='active'),'other','Dismissed synthetic report','dismissed',now()-interval '10 days');

-- Insert daily metrics across exact UTC boundaries: today, today-6 (in 7d), today-29 (in 30d only), today-30 (excluded)
insert into private.listing_daily_metrics(listing_id,day,views,contacts) values
 ((select id from ov_listings where tag='active'), (now() at time zone 'UTC')::date,      10, 2),
 ((select id from ov_listings where tag='active'), (now() at time zone 'UTC')::date - 6,  5, 1),
 ((select id from ov_listings where tag='active'), (now() at time zone 'UTC')::date - 29, 7, 3),
 ((select id from ov_listings where tag='active'), (now() at time zone 'UTC')::date - 30, 99, 99);

-- Seed 14 listing/moderation audit entries plus 1 owner profile entry to verify bound (12) and privacy filter
insert into private.audit_logs(actor_user_id,actor_role,action,target_type,target_id,reason,created_at)
select
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
 'admin',
 'listing.approved',
 'listing',
 (select id::text from ov_listings where tag='active'),
 'Synthetic moderation entry ' || g,
 now() - make_interval(mins => 30 - g)
from generate_series(1,13) g;

insert into private.audit_logs(actor_user_id,actor_role,action,target_type,target_id,reason,created_at) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','admin','report.suspend','profile',
  (select public_id::text from public.seller_profiles where user_id='22222222-2222-4222-8222-222222222222'),
  'Synthetic suspension note', now() + interval '1 second');

-- Newest matching profile is deliberately older than 12 listing events; owner
-- profile rows and settings events remain excluded exactly as the overview.
update private.listing_daily_metrics set whatsapp_button_clicks=views/2;
insert into private.listing_daily_metrics(listing_id,day,views,contacts,whatsapp_button_clicks)
 values ((select id from ov_listings where tag='active'),(now() at time zone 'UTC')::date+1,999,999,999);
insert into private.audit_logs(actor_user_id,actor_role,action,target_type,target_id,reason,created_at)
 values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','admin','profile.suspended','profile',
 (select public_id::text from public.seller_profiles where user_id='22222222-2222-4222-8222-222222222222'),
 'Older matching profile',now()-interval '2 days'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','admin','listing.approved','listing','not-a-uuid',
 'Malformed target still renders safely',now()-interval '3 days');
-- Create timestamp ties to exercise the cursor id tiebreaker.
insert into private.audit_logs(actor_user_id,actor_role,action,target_type,target_id,reason,created_at)
 select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','admin','listing.approved','listing',
 (select id::text from ov_listings where tag='active'),'Tied audit ' || g,now()+interval '2 seconds'
 from generate_series(1,15) g;

set local role anon;
select throws_ok($$select public.admin_analytics_summary()$$,'42501',null,'anon denied: admin_analytics_summary()');
select throws_ok($$select public.admin_operations_summary()$$,'42501',null,'anon denied: admin_operations_summary()');
select throws_ok($$select public.admin_audit_page()$$,'42501',null,'anon denied: admin_audit_page()');
set local role authenticated;
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}],"user_metadata":{"role":"admin"}}';
select throws_ok($$select public.admin_analytics_summary()$$,'42501',null,'ordinary user spoofed admin denied: admin_analytics_summary()');
select throws_ok($$select public.admin_operations_summary()$$,'42501',null,'ordinary user spoofed admin denied: admin_operations_summary()');
select throws_ok($$select public.admin_audit_page()$$,'42501',null,'ordinary user spoofed admin denied: admin_audit_page()');
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal1","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000}]}';
select throws_ok($$select public.admin_analytics_summary()$$,'42501',null,'without MFA denied: admin_analytics_summary()');
select throws_ok($$select public.admin_operations_summary()$$,'42501',null,'without MFA denied: admin_operations_summary()');
select throws_ok($$select public.admin_audit_page()$$,'42501',null,'without MFA denied: admin_audit_page()');
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000099","amr":[{"method":"otp","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select throws_ok($$select public.admin_analytics_summary()$$,'42501',null,'MFA elevated recovery denied: admin_analytics_summary()');
select throws_ok($$select public.admin_operations_summary()$$,'42501',null,'MFA elevated recovery denied: admin_operations_summary()');
select throws_ok($$select public.admin_audit_page()$$,'42501',null,'MFA elevated recovery denied: admin_audit_page()');
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2"}';
select throws_ok($$select public.admin_analytics_summary()$$,'42501',null,'missing session and amr denied: admin_analytics_summary()');
select throws_ok($$select public.admin_operations_summary()$$,'42501',null,'missing session and amr denied: admin_operations_summary()');
select throws_ok($$select public.admin_audit_page()$$,'42501',null,'missing session and amr denied: admin_audit_page()');

set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is(public.admin_analytics_summary(),public.admin_dashboard_overview()-'generated_at'-'needs_attention'-'recent_activity','analytics preserves every exact KPI and UTC trend excluding unrelated fields');
select is(public.admin_operations_summary(),public.admin_dashboard_overview()->'needs_attention','operations matches overview attention counts and timestamps exactly');
select is((public.admin_analytics_summary()->'trends'->'period_30d'->>'whatsapp_clicks')::integer,10,'actual clicks exact and exclude older and future rows');
select is(jsonb_array_length(public.admin_audit_page()),13,'12 rows plus bounded lookahead');
select is((public.admin_audit_page()-12),public.admin_dashboard_overview()->'recent_activity','first 12 visible audit rows match original order, labels and reasons');
select is(jsonb_array_length(public.admin_audit_page('profile')),2,'profile filter finds records past original 12-item slice');
select is(public.admin_audit_page('profile')->1->>'target_label','@ov_suspended','older profile label resolved correctly');
select ok(not exists(select 1 from jsonb_array_elements(public.admin_audit_page('profile')) e where e->>'actor_role'='owner' or e->>'target_type'<>'profile'),'owner profile rows not exposed');
select ok(not exists(select 1 from jsonb_array_elements(public.admin_audit_page('listing')) e where e->>'target_type'<>'listing'),'server applies listing filter');
select ok(not exists(select 1 from jsonb_array_elements(public.admin_audit_page()) e where e ? 'actor_user_id' or e ? 'before_state' or e ? 'after_state'),'audit still excludes private state and actor identity');
select ok(public.admin_analytics_summary()::text not like '%201000000011%' and public.admin_audit_page()::text not like '%201000000011%','no seller WhatsApp leakage');
select is((select public.admin_audit_page('all',(first->11->>'created_at')::timestamptz,(first->11->>'id')::bigint)->0 from (select public.admin_audit_page() as first) f),public.admin_audit_page()->12,'cursor advances exactly to lookahead even with equal timestamps');
select is(public.admin_audit_page('all','1900-01-01T00:00:00Z',1),'[]'::jsonb,'empty history is an empty array');
select throws_ok($$select public.admin_audit_page('settings')$$,'22023',null,'invalid filter denied');
select throws_ok($$select public.admin_audit_page('all',now(),null)$$,'22023',null,'partial cursor denied');
select throws_ok($$select public.admin_audit_page('all',now(),0)$$,'22023',null,'nonpositive cursor denied');
select throws_ok($$select public.admin_audit_page('all','infinity',1)$$,'22023',null,'infinite cursor denied');
select ok(octet_length(public.admin_analytics_summary()::text)<octet_length(public.admin_dashboard_overview()::text),'analytics transfers fewer bytes');
select ok(octet_length(public.admin_operations_summary()::text)<octet_length(public.admin_dashboard_overview()::text),'operations transfers fewer bytes');
select ok(octet_length(public.admin_audit_page()::text)<octet_length(public.admin_dashboard_overview()::text),'audit transfers fewer bytes');
select diag(format('JSON bytes overview=%s analytics=%s operations=%s audit=%s',
 octet_length(public.admin_dashboard_overview()::text),octet_length(public.admin_analytics_summary()::text),
 octet_length(public.admin_operations_summary()::text),octet_length(public.admin_audit_page()::text)));
-- Actual disposable DB timing and buffer usage for equivalent first-page operations.
explain (analyze,buffers) select public.admin_dashboard_overview() from generate_series(1,30);
explain (analyze,buffers) select public.admin_analytics_summary() from generate_series(1,30);
explain (analyze,buffers) select public.admin_operations_summary() from generate_series(1,30);
explain (analyze,buffers) select public.admin_audit_page() from generate_series(1,30);
set local request.jwt.claims='{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is(public.admin_analytics_summary()->'kpis', public.admin_dashboard_overview()->'kpis','moderator with aal2 allowed analytics');
select is(public.admin_operations_summary(),public.admin_dashboard_overview()->'needs_attention','moderator with aal2 allowed operations');
select ok(jsonb_array_length(public.admin_audit_page())>0,'moderator with aal2 allowed audit');
reset role;
update private.admin_roles set revoked_at=now() where user_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select throws_ok($$select public.admin_analytics_summary()$$,'42501',null,'revoked admin denied: admin_analytics_summary()');
select throws_ok($$select public.admin_operations_summary()$$,'42501',null,'revoked admin denied: admin_operations_summary()');
select throws_ok($$select public.admin_audit_page()$$,'42501',null,'revoked admin denied: admin_audit_page()');
reset role;
select * from finish();
rollback;
