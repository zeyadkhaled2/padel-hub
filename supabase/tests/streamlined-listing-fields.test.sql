begin;
create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
set search_path=public,extensions;
grant usage on schema extensions to authenticated,anon;
select plan(11);

insert into auth.users(id, email, email_confirmed_at)
values
  ('91111111-1111-4111-8111-111111111111', 'streamline_seller@example.test', now()),
  ('92222222-2222-4222-8222-222222222222', 'streamline_admin@example.test', now());

insert into auth.sessions(id, user_id)
values
  ('90000000-0000-4000-8000-000000000001', '91111111-1111-4111-8111-111111111111'),
  ('90000000-0000-4000-8000-000000000002', '92222222-2222-4222-8222-222222222222');

insert into private.admin_roles(user_id, role)
values ('92222222-2222-4222-8222-222222222222', 'admin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"91111111-1111-4111-8111-111111111111","role":"authenticated","session_id":"90000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';

select public.create_seller_profile('streamline_seller', 'Streamline Seller', 'cairo');
select public.update_seller_profile(1, '{"is_public":true}');
select public.update_my_contact(2, 1, '+201099999999', true);
reset role;
create temp table sl_fx (name text primary key, id uuid);

insert into sl_fx values
  ('p1', test_fixtures.asset('91111111-1111-4111-8111-111111111111')),
  ('p2', test_fixtures.asset('91111111-1111-4111-8111-111111111111')),
  ('p3', test_fixtures.asset('91111111-1111-4111-8111-111111111111')),
  ('p4', test_fixtures.asset('91111111-1111-4111-8111-111111111111')),
  ('p5', test_fixtures.asset('91111111-1111-4111-8111-111111111111')),
  ('p6', test_fixtures.asset('91111111-1111-4111-8111-111111111111'));
grant select,insert on sl_fx to authenticated;
grant select on sl_fx to anon;
set local role authenticated;

-- 1. Newly created racket draft defaults offer_type to 'sale' with zero extra grants.
with created as (
  select public.create_listing_draft('rackets') as doc
)
insert into sl_fx
select 'new_racket', (doc->>'id')::uuid from created;

select is(
  public.get_my_listing((select id from sl_fx where name = 'new_racket'))->>'offer_type',
  'sale',
  'new racket draft defaults offer_type to sale'
);

-- 2. Brand-new racket submits cleanly with null description, null condition_disclosure, and null racket_damage_repair_disclosure.
select is(
  public.update_listing_draft(
    (select id from sl_fx where name = 'new_racket'),
    1,
    '{"title":"Babolat Technical Viper","brand_slug":"babolat","model":"Technical Viper","description":null,"governorate_slug":"cairo","condition":"new","condition_disclosure":null,"racket_damage_repair_disclosure":null,"price_egp":100}',
    array[
      (select id from sl_fx where name = 'p1'),
      (select id from sl_fx where name = 'p2'),
      (select id from sl_fx where name = 'p3')
    ]
  )->>'version',
  '2',
  'new racket draft saves without description or disclosures'
);

select is(
  public.submit_listing((select id from sl_fx where name = 'new_racket'), 2)->>'status',
  'pending',
  'low-priced new racket enters review without description or disclosures'
);

-- 3. Used racket still requires condition_disclosure >= 3 chars, while racket_damage_repair_disclosure is optional.
insert into sl_fx values ('used_racket', (public.create_listing_draft('rackets')->>'id')::uuid);

select is(
  public.update_listing_draft(
    (select id from sl_fx where name = 'used_racket'),
    1,
    '{"title":"Used Bullpadel Vertex","brand_slug":"bullpadel","model":"Vertex 04","description":null,"governorate_slug":"giza","condition":"used","condition_disclosure":null,"racket_damage_repair_disclosure":null,"price_egp":7200}',
    array[
      (select id from sl_fx where name = 'p4'),
      (select id from sl_fx where name = 'p5'),
      (select id from sl_fx where name = 'p6')
    ]
  )->>'version',
  '2',
  'used racket draft saves with null condition_disclosure before submission'
);

select throws_ok(
  $$select public.submit_listing((select id from sl_fx where name = 'used_racket'), 2)$$,
  '23514',
  null,
  'used racket cannot submit without condition_disclosure'
);

select is(
  public.update_listing_draft(
    (select id from sl_fx where name = 'used_racket'),
    2,
    '{"condition_disclosure":"Minor bumper scuffs, zero cracks or repairs"}'
  )->>'version',
  '3',
  'used racket updates unified condition_disclosure'
);

select is(
  public.submit_listing((select id from sl_fx where name = 'used_racket'), 3)->>'status',
  'active',
  'used racket submits with unified condition_disclosure and null racket_damage_repair_disclosure'
);

-- 4. Admin approval & public projection work cleanly with null optional fields.
set local request.jwt.claims = '{"sub":"92222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal2","session_id":"90000000-0000-4000-8000-000000000002","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';

select is(
  public.admin_approve_listing(
    (select id from sl_fx where name = 'new_racket'),
    3,
    2,
    3,
    (public.admin_get_listing_review((select id from sl_fx where name = 'new_racket'))->>'media_manifest')::jsonb
  )->>'status',
  'active',
  'admin approves new racket with null description and null disclosures'
);

set local role anon;
reset request.jwt.claims;

select is(
  public.get_public_listing((select id from sl_fx where name = 'new_racket'))->>'condition',
  'new',
  'public detail returns approved new racket'
);

select ok(
  (public.get_public_listing((select id from sl_fx where name = 'new_racket'))->'description') = 'null'::jsonb
  and (public.get_public_listing((select id from sl_fx where name = 'new_racket'))->'condition_disclosure') = 'null'::jsonb,
  'public projection preserves null description and condition_disclosure'
);

select is(
  (public.search_public_listings('Technical Viper', 'rackets')->>'total')::integer,
  1,
  'search_public_listings matches title/model cleanly when description is null'
);

select * from finish();
rollback;
