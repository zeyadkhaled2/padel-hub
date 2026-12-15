begin;
create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(8);

grant usage on schema extensions to authenticated;

-- 1. `other` remains enabled across all 4 categories.
select is(
  (select count(*)::integer from public.curated_brands
   where slug = 'other' and is_other
     and supports_rackets and supports_balls and supports_shoes and supports_accessories),
  1,
  'Other brand is preserved and enabled across all four equipment categories'
);

-- 2. Shoe brands (`asics`, `joma`, `mizuno`, `nike`) support shoes and exclude rackets/balls.
select is(
  (select count(*)::integer from public.curated_brands
   where slug in ('asics', 'joma', 'mizuno', 'nike')
     and supports_shoes and not supports_rackets and not supports_balls),
  4,
  'Shoe-focused brands support shoes while staying out of rackets and balls'
);

insert into auth.users(id, email, email_confirmed_at)
values ('c1111111-1111-4111-8111-111111111111', 'brand_cat@example.test', now());
insert into auth.sessions(id, user_id)
values ('c0000000-0000-4000-8000-000000000001', 'c1111111-1111-4111-8111-111111111111');

set local role authenticated;
set local request.jwt.claims = '{"sub":"c1111111-1111-4111-8111-111111111111","role":"authenticated","session_id":"c0000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';

select public.create_seller_profile('brand_cat_seller', 'Brand Seller', 'cairo');
select public.update_seller_profile(1, '{"is_public":true}');
select public.update_my_contact(2, 1, '+201055555555', true);
reset role;
create temp table bc_fx (name text primary key, id uuid);
grant select,insert,update on bc_fx to authenticated;
insert into bc_fx values
  ('p1', test_fixtures.asset('c1111111-1111-4111-8111-111111111111')),
  ('p2', test_fixtures.asset('c1111111-1111-4111-8111-111111111111')),
  ('p3', test_fixtures.asset('c1111111-1111-4111-8111-111111111111')),
  ('p4', test_fixtures.asset('c1111111-1111-4111-8111-111111111111')),
  ('p5', test_fixtures.asset('c1111111-1111-4111-8111-111111111111')),
  ('p6', test_fixtures.asset('c1111111-1111-4111-8111-111111111111'));

set local role authenticated;

-- 3. Shoe listing with `asics` submits cleanly.
insert into bc_fx values ('shoe_item', (public.create_listing_draft('shoes')->>'id')::uuid);
select public.update_listing_draft(
  (select id from bc_fx where name = 'shoe_item'),
  (select (public.get_my_listing(id)->>'version')::integer from bc_fx where name = 'shoe_item'),
  '{"title":"ASICS Gel Resolution 9","brand_slug":"asics","model":"Gel Resolution 9","shoe_size_eu":42.5,"governorate_slug":"cairo","condition":"new","price_egp":6800}',
  array[(select id from bc_fx where name = 'p1'), (select id from bc_fx where name = 'p2'), (select id from bc_fx where name = 'p3')]
);
select is(
  public.submit_listing((select id from bc_fx where name = 'shoe_item'), 2)->>'status',
  'pending',
  'asics shoe listing submits cleanly'
);

-- 4. Racket listing with shoe-only brand (`mizuno`) can stay in draft if ever patched directly, but is blocked from submitting (`23514`).
insert into bc_fx values ('mismatched_racket', (public.create_listing_draft('rackets')->>'id')::uuid);
select public.update_listing_draft(
  (select id from bc_fx where name = 'mismatched_racket'),
  (select (public.get_my_listing(id)->>'version')::integer from bc_fx where name = 'mismatched_racket'),
  '{"title":"Invalid Racket Brand","brand_slug":"mizuno","model":"Test","governorate_slug":"cairo","condition":"new","price_egp":5000}',
  array[(select id from bc_fx where name = 'p4'), (select id from bc_fx where name = 'p5'), (select id from bc_fx where name = 'p6')]
);
set constraints listing_brand_category immediate;
select throws_ok(
  $$select public.submit_listing((select id from bc_fx where name = 'mismatched_racket'), 2)$$,
  '23514',
  null,
  'submitting a racket with a shoe-only brand is rejected by check_brand_category'
);

-- 5. Switching that racket to `other` + `brand_custom` submits cleanly across any category!
select is(
  public.update_listing_draft(
    (select id from bc_fx where name = 'mismatched_racket'),
    (select (public.get_my_listing(id)->>'version')::integer from bc_fx where name = 'mismatched_racket'),
    '{"brand_slug":"other","brand_custom":"Cork Padel"}'
  )->>'brand_slug',
  'other',
  'draft switches cleanly to Other brand'
);
select is(
  public.submit_listing((select id from bc_fx where name = 'mismatched_racket'), 3)->>'status',
  'pending',
  'Other + custom brand submits cleanly'
);

-- 6. Balls listing rejects racket-only brand (`starvie`) on submission, accepts `head`.
reset role;
select is(
  (select supports_balls from public.curated_brands where slug = 'starvie'),
  false,
  'starvie does not support balls'
);
select is(
  (select supports_balls from public.curated_brands where slug = 'head'),
  true,
  'head supports balls'
);

select * from finish();
rollback;
