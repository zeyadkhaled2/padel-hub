begin;
create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
grant usage on schema extensions to authenticated, anon, service_role;

insert into auth.users(id,email_confirmed_at) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',now()), -- admin
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',now()), -- moderator
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc',now()), -- shop
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd',now()), -- second shop
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',now()), -- personal
  ('ffffffff-ffff-4fff-8fff-ffffffffffff',now()); -- second admin
insert into private.admin_roles(user_id,role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','admin'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','moderator'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff','admin');

insert into public.seller_profiles(user_id,public_id,username,display_name,account_type,governorate_slug,district_text,is_public,public_contact_consent)
values
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','bulk_shop_a','Bulk Shop A','business','giza','Sheikh Zayed',true,true),
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','22222222-2222-4222-8222-222222222222','bulk_shop_b','Bulk Shop B','business','cairo',null,true,true),
 ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','33333333-3333-4333-8333-333333333333','bulk_personal','Bulk Personal','individual','giza',null,true,true);
insert into private.seller_contacts(user_id,whatsapp_e164)
values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','+201000000011'),('dddddddd-dddd-4ddd-8ddd-dddddddddddd','+201000000012');

create temp table bulk_fixture(key text primary key, data jsonb);
insert into bulk_fixture values ('row','{"sku":" Shop-A.03 ","category":"balls","title":"Synthetic test balls","brand":"Head","model":"Synthetic tube","condition":"new","price_egp":350,"description":"A synthetic production-like sale draft","condition_disclosure":"Unused","balls_quantity_packaging":"1 tube"}');
grant select,insert on bulk_fixture to authenticated,service_role;

set local role anon;
select throws_ok($$select public.admin_bulk_import_access()$$,'42501',null,'anonymous denied the access probe');
reset role;
select ok(not has_table_privilege('authenticated','private.admin_bulk_import_receipts','SELECT'),'receipt registry is not exposed');
select ok(not has_function_privilege('service_role','public.admin_bulk_create_draft(uuid,uuid,jsonb)','EXECUTE'),'service client cannot bypass the admin JWT');

set local role authenticated;
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","aal":"aal1","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';
select is(public.admin_bulk_import_access()::text,'false','AAL1 admin denied');
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"recovery","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is(public.admin_bulk_import_access()::text,'false','AAL2 recovery session denied');
set local request.jwt.claims='{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is(public.admin_bulk_import_access()::text,'false','MFA moderator denied');
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is(public.admin_bulk_import_access()::text,'true','MFA exact admin allowed');
select throws_ok($$select public.admin_bulk_create_draft('33333333-3333-4333-8333-333333333333','12121212-1212-4212-8212-121212121212',(select data from bulk_fixture where key='row'))$$,'42501',null,'personal seller denied');
select throws_ok($$select public.admin_bulk_create_draft('11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',(select data from bulk_fixture where key='row') || '{"status":"active"}')$$,'22023',null,'caller cannot set status');
select throws_ok($$select public.admin_bulk_create_draft('11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',(select data from bulk_fixture where key='row') || '{"price_egp":"42"}')$$,'22023',null,'numeric string price denied');
select throws_ok($$select public.admin_bulk_create_draft('11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',(select data from bulk_fixture where key='row') || '{"price_egp":42.50}')$$,'22023',null,'fractional price denied');
insert into bulk_fixture values ('draft',public.admin_bulk_create_draft('11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',(select data from bulk_fixture where key='row')));
select is((select data->>'status' from bulk_fixture where key='draft'),'created','draft created');
select is(public.admin_bulk_create_draft('11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',(select data from bulk_fixture where key='row') || '{"sku":"shop-a.03","title":"Do not change stored title"}')->>'status','created','same attempt resumes the original draft without writes');
select is(public.admin_bulk_create_draft('11111111-1111-4111-8111-111111111111','91919191-9191-4191-8191-919191919191',(select data from bulk_fixture where key='row'))->>'status','duplicate','different attempt correctly recognizes normalized SKU');
select is(public.admin_bulk_create_draft('22222222-2222-4222-8222-222222222222','23232323-2323-4232-8232-232323232323',(select data from bulk_fixture where key='row') || '{"brand":"Synthetic Custom Brand"}')->>'status','created','same SKU in a different shop is independent');
select throws_ok($$select public.admin_bulk_create_draft('22222222-2222-4222-8222-222222222222','12121212-1212-4212-8212-121212121212',(select data from bulk_fixture where key='row'))$$,'42501',null,'one attempt cannot be reused by another shop');
select is(public.admin_bulk_draft_context('11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',(select (data->>'listingId')::uuid from bulk_fixture where key='draft'))->>'ownerId','cccccccc-cccc-4ccc-8ccc-cccccccccccc','context is derived from owner, not actor');
select throws_ok($$select public.admin_bulk_submit_draft('11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',(select (data->>'listingId')::uuid from bulk_fixture where key='draft'))$$,'22023',null,'photo is required for pending transition');
select ok(not has_function_privilege('authenticated','public.admin_bulk_save_photo(uuid,uuid,uuid,uuid,integer,uuid,uuid,text,integer,integer,integer,text,jsonb,uuid)','EXECUTE'),'browser cannot pass arbitrary photo metadata');

set local request.jwt.claims='{"sub":"ffffffff-ffff-4fff-8fff-ffffffffffff","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select throws_ok($$select public.admin_bulk_draft_context('11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',(select (data->>'listingId')::uuid from bulk_fixture where key='draft'))$$,'42501',null,'one admin cannot resume another admin’s attempt');
reset role;
select is((select title from public.listings where id=(select (data->>'listingId')::uuid from bulk_fixture where key='draft')),'Synthetic test balls','duplicate did not change title');
select is((select zone_slug from public.listings where id=(select (data->>'listingId')::uuid from bulk_fixture where key='draft')),'sheikh_zayed','location came from the seller profile');
select is((select brand_slug from public.listings where id=(select (data->>'listingId')::uuid from bulk_fixture where key='draft')),'head','curated brand mapped by name');
select is((select brand_custom from public.listings where seller_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd'),'Synthetic Custom Brand','unknown brand used safe custom fallback');

insert into bulk_fixture select 'manifest',jsonb_object_agg(v,jsonb_build_object(
  'key','processed/34343434-3434-4343-8343-343434343434/45454545-4545-4454-8454-454545454545/'||v||'.webp',
  'sha256',repeat('a',64),'bytes',1000)) from unnest(array['thumb','card','full']) as t(v);
set local role service_role;
select throws_ok($$select public.admin_bulk_save_photo(
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',
  (select (data->>'listingId')::uuid from bulk_fixture where key='draft'),1,'34343434-3434-4343-8343-343434343434',
  '45454545-4545-4454-8454-454545454545','image/jpeg',1000,400,400,repeat('a',64),
  (select data from bulk_fixture where key='manifest'),'56565656-5656-4565-8565-565656565656')$$,'42501',null,'service cannot attach as moderator');

select is(public.admin_bulk_save_photo(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',
  (select (data->>'listingId')::uuid from bulk_fixture where key='draft'),1,'34343434-3434-4343-8343-343434343434',
  '45454545-4545-4454-8454-454545454545','image/jpeg',1000,400,400,repeat('a',64),
  (select data from bulk_fixture where key='manifest'),'56565656-5656-4565-8565-565656565656')->>'version','2','existing photo pipeline records ready attachment');
select is(public.admin_bulk_save_photo(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',
  (select (data->>'listingId')::uuid from bulk_fixture where key='draft'),1,'34343434-3434-4343-8343-343434343434',
  '45454545-4545-4454-8454-454545454545','image/jpeg',1000,400,400,repeat('a',64),
  (select data from bulk_fixture where key='manifest'),'56565656-5656-4565-8565-565656565656')->>'idempotent','true','photo receipt retries are safe');
reset role;

set local role authenticated;
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is(public.admin_bulk_submit_draft('11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',(select (data->>'listingId')::uuid from bulk_fixture where key='draft'))->>'status','created','complete imported sale draft enters moderation');
select throws_ok($$select public.admin_bulk_draft_context('11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',(select (data->>'listingId')::uuid from bulk_fixture where key='draft'))$$,'PT409',null,'pending cannot be resumed for photo attachment');
reset role;
select is((select status from public.listings where id=(select (data->>'listingId')::uuid from bulk_fixture where key='draft')),'pending','never published directly');
select is((select actor_role from private.audit_logs where action='listing.bulk_submit'),'admin','submit audit retains actual role');
select is((select actor_user_id::text from private.audit_logs where action='listing.bulk_submit'),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','submit audit is attributed to the admin, not the business');
select is((select count(*)::text from private.audit_logs where action='listing.bulk_import'),'2','exactly one immutable creation audit per draft');

set local role authenticated;
select is((select count(*)::text from generate_series(1,9) as n
  where public.admin_bulk_create_draft('11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',
    (select data from bulk_fixture where key='row') || jsonb_build_object('sku','extra-'||n))->>'status'='created'),
  '9','attempt can create up to ten rows');
select throws_ok($$select public.admin_bulk_create_draft('11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',
  (select data from bulk_fixture where key='row') || '{"sku":"eleventh"}')$$,'54000',null,'eleventh creation blocked');
select is(public.admin_bulk_create_draft('11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',
  (select data from bulk_fixture where key='row'))->>'status','duplicate','duplicate recognized after cap');
reset role;

-- A receipt remains authoritative after hard deletion of an unsubmitted draft.
delete from public.listings where seller_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
set local role authenticated;
select is(public.admin_bulk_create_draft('22222222-2222-4222-8222-222222222222','23232323-2323-4232-8232-232323232323',(select data from bulk_fixture where key='row'))->>'status','duplicate','deleted imported draft is never recreated');
reset role;
update private.admin_roles set revoked_at=now() where user_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role service_role;
select throws_ok($$select public.admin_bulk_save_photo(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','12121212-1212-4212-8212-121212121212',
  (select (data->>'listingId')::uuid from bulk_fixture where key='draft'),2,'34343434-3434-4343-8343-343434343434',
  '45454545-4545-4454-8454-454545454545','image/jpeg',1000,400,400,repeat('a',64),
  (select data from bulk_fixture where key='manifest'),'56565656-5656-4565-8565-565656565656')$$,'42501','Active admin role required','revocation checked again at service write');
reset role;
delete from auth.users where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select ok((select actor_user_id is null from private.admin_bulk_import_attempts where id='23232323-2323-4232-8232-232323232323'),'deleted admin unbound from frozen receipt');
delete from public.seller_profiles where public_id='22222222-2222-4222-8222-222222222222';
select ok(not exists(select 1 from private.admin_bulk_import_receipts where seller_public_id='22222222-2222-4222-8222-222222222222'),'shop account deletion removes tombstones');
select * from finish();
rollback;
