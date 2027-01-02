begin;
create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
set search_path=public,extensions;
grant usage on schema extensions to authenticated,anon;
select plan(12);

insert into auth.users(id, email, email_confirmed_at)
values
  ('a1111111-1111-4111-8111-111111111111', 'delete_seller@example.test', now()),
  ('a2222222-2222-4222-8222-222222222222', 'delete_other@example.test', now()),
  ('a3333333-3333-4333-8333-333333333333', 'delete_admin@example.test', now());

insert into auth.sessions(id, user_id)
values
  ('a0000000-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111'),
  ('a0000000-0000-4000-8000-000000000002', 'a2222222-2222-4222-8222-222222222222'),
  ('a0000000-0000-4000-8000-000000000003', 'a3333333-3333-4333-8333-333333333333');

insert into private.admin_roles(user_id, role)
values ('a3333333-3333-4333-8333-333333333333', 'admin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","session_id":"a0000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';

select public.create_seller_profile('delete_seller', 'Delete Seller', 'cairo');
select public.update_seller_profile(1, '{"is_public":true}');
select public.update_my_contact(2, 1, '+201088888888', true);
reset role;
create temp table dl_fx (name text primary key, id uuid);

insert into dl_fx values
  ('p1', test_fixtures.asset('a1111111-1111-4111-8111-111111111111')),
  ('p2', test_fixtures.asset('a1111111-1111-4111-8111-111111111111')),
  ('p3', test_fixtures.asset('a1111111-1111-4111-8111-111111111111'));
grant select,insert on dl_fx to authenticated;
grant select on dl_fx to anon;
set local role authenticated;

-- 1. Empty draft can be deleted by owner and disappears from get_my_listings / get_my_listing / get_my_photo_drafts.
insert into dl_fx values ('draft_item', (public.create_listing_draft('rackets')->>'id')::uuid);

select throws_ok(
  $$select public.delete_listing((select id from dl_fx where name = 'draft_item'), 99)$$,
  'PT409',
  null,
  'delete_listing rejects stale expected version'
);

select is(
  (public.delete_listing((select id from dl_fx where name = 'draft_item'), 1)->>'deleted')::boolean,
  true,
  'owner deletes empty draft cleanly'
);

select is(
  public.get_my_listing((select id from dl_fx where name = 'draft_item')),
  null,
  'deleted draft returns null from get_my_listing'
);

select is(
  jsonb_array_length(public.get_my_listings()),
  0,
  'deleted draft omitted from get_my_listings'
);

select is(
  jsonb_array_length(public.get_my_photo_drafts()),
  0,
  'deleted draft omitted from get_my_photo_drafts'
);

select throws_ok(
  $$select public.update_listing_draft((select id from dl_fx where name = 'draft_item'), 2, '{"title":"Ghost"}')$$,
  '42501',
  null,
  'deleted draft cannot be edited afterwards'
);

-- 2. Pending listing with 3 attached photos deletes cleanly while preserving listing_media & media_assets.
insert into dl_fx values ('pending_item', (public.create_listing_draft('rackets')->>'id')::uuid);

select public.update_listing_draft(
  (select id from dl_fx where name = 'pending_item'),
  1,
  '{"title":"Head Extreme Pro","brand_slug":"head","model":"Extreme Pro","governorate_slug":"cairo","condition":"new","price_egp":9500,"description":"See https://example.com"}',
  array[
    (select id from dl_fx where name = 'p1'),
    (select id from dl_fx where name = 'p2'),
    (select id from dl_fx where name = 'p3')
  ]
);

select is(
  public.submit_listing((select id from dl_fx where name = 'pending_item'), 2)->>'status',
  'pending',
  'second listing reaches pending status'
);

-- Another user cannot delete someone else's listing.
set local request.jwt.claims = '{"sub":"a2222222-2222-4222-8222-222222222222","role":"authenticated","session_id":"a0000000-0000-4000-8000-000000000002","amr":[{"method":"password","timestamp":1795000000}]}';
select public.create_seller_profile('delete_other', 'Delete Other', 'giza');

select throws_ok(
  $$select public.delete_listing((select id from dl_fx where name = 'pending_item'), 3)$$,
  '42501',
  null,
  'non-owner cannot delete listing'
);

-- Owner deletes pending listing; attached media rows remain preserved.
set local request.jwt.claims = '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","session_id":"a0000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';

select is(
  (public.delete_listing((select id from dl_fx where name = 'pending_item'), 3)->>'deleted')::boolean,
  true,
  'owner deletes pending listing cleanly'
);

select is(
  jsonb_array_length(public.get_my_listings()),
  0,
  'deleted pending listing omitted from get_my_listings'
);

reset role;

select is(
  (select count(*)::integer from public.listing_media where listing_id = (select id from dl_fx where name = 'pending_item')),
  3,
  'attached listing_media rows are preserved after seller deletion'
);

select is(
  (select status from public.listings where id = (select id from dl_fx where name = 'pending_item')),
  'archived',
  'deleted pending listing transitions internal status to archived so it never counts toward active/pending cap'
);

select * from finish();
rollback;
