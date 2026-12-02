begin;
create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(24);

grant usage on schema extensions to anon, authenticated;

insert into auth.users(id, email, email_confirmed_at)
values
  ('b1111111-1111-4111-8111-111111111111', 'likes_owner@example.test', now()),
  ('b2222222-2222-4222-8222-222222222222', 'likes_viewer@example.test', now()),
  ('b3333333-3333-4333-8333-333333333333', 'likes_third@example.test', now());

insert into auth.sessions(id, user_id)
values
  ('b0000000-0000-4000-8000-000000000001', 'b1111111-1111-4111-8111-111111111111'),
  ('b0000000-0000-4000-8000-000000000002', 'b2222222-2222-4222-8222-222222222222'),
  ('b0000000-0000-4000-8000-000000000003', 'b3333333-3333-4333-8333-333333333333');

-- Capability safety invariants.
select ok(
  not (select rolcanlogin or rolinherit or rolbypassrls or rolsuper from pg_roles where rolname = 'padelhub_like_writer'),
  'padelhub_like_writer is NOLOGIN NOINHERIT NOBYPASSRLS'
);
select ok(
  not (select rolcanlogin or rolinherit or rolbypassrls or rolsuper from pg_roles where rolname = 'padelhub_like_counter'),
  'padelhub_like_counter is NOLOGIN NOINHERIT NOBYPASSRLS'
);
select ok(
  not has_schema_privilege('padelhub_like_writer', 'auth', 'USAGE'),
  'padelhub_like_writer requires zero auth schema USAGE'
);
select ok(
  not has_schema_privilege('padelhub_like_counter', 'auth', 'USAGE'),
  'padelhub_like_counter requires zero auth schema USAGE'
);
select ok(
  not has_column_privilege('padelhub_like_counter', 'public.seller_profiles', 'version', 'UPDATE'),
  'padelhub_like_counter cannot bump seller_profiles.version'
);
select ok(
  not has_column_privilege('padelhub_like_counter', 'public.seller_profiles', 'account_status', 'UPDATE'),
  'padelhub_like_counter cannot update seller_profiles.account_status'
);

-- Owner creates a public profile.
set local role authenticated;
set local request.jwt.claims = '{"sub":"b1111111-1111-4111-8111-111111111111","role":"authenticated","session_id":"b0000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';

select public.create_seller_profile('liked_seller', 'Liked Seller', 'cairo');
select public.update_seller_profile(1, '{"is_public":true}');

reset role;
create temp table pl_fx as
  select public_id, version from public.seller_profiles where username = 'liked_seller';
grant select on pl_fx to anon, authenticated;

-- Anonymous cannot call toggle_profile_like, and sees likes_count = 0, viewer_has_liked = false.
set local role anon;
set local request.jwt.claims = '{}';

select throws_ok(
  $$select public.toggle_profile_like((select public_id from pl_fx))$$,
  '42501',
  null,
  'anonymous cannot toggle profile like'
);
select is(
  (public.get_public_profile('liked_seller')->>'likes_count')::integer,
  0,
  'anonymous reads initial likes_count = 0'
);
select is(
  (public.get_public_profile('liked_seller')->>'viewer_has_liked')::boolean,
  false,
  'anonymous viewer_has_liked is false'
);
select is(
  (public.get_public_profile('liked_seller')->>'is_own_profile')::boolean,
  false,
  'anonymous is_own_profile is false'
);

-- Owner sees is_own_profile = true and cannot like their own profile.
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"b1111111-1111-4111-8111-111111111111","role":"authenticated","session_id":"b0000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';

select is(
  (public.get_public_profile('liked_seller')->>'is_own_profile')::boolean,
  true,
  'owner sees is_own_profile = true'
);
select throws_ok(
  $$select public.toggle_profile_like((select public_id from pl_fx))$$,
  '22023',
  null,
  'owner cannot like their own profile'
);

-- Viewer (even without a seller profile of their own) can like and unlike the public profile.
set local request.jwt.claims = '{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","session_id":"b0000000-0000-4000-8000-000000000002","amr":[{"method":"password","timestamp":1795000000}]}';

select is(
  public.toggle_profile_like((select public_id from pl_fx)),
  jsonb_build_object('public_id', (select public_id from pl_fx), 'liked', true, 'likes_count', 1),
  'viewer likes public profile -> liked=true, likes_count=1'
);
select is(
  (public.get_public_profile('liked_seller')->>'viewer_has_liked')::boolean,
  true,
  'viewer sees viewer_has_liked = true after liking'
);
select is(
  (public.get_public_profile('liked_seller')->>'likes_count')::integer,
  1,
  'public profile reflects likes_count = 1'
);

-- Third user also likes -> likes_count = 2, while third user sees viewer_has_liked = true.
set local request.jwt.claims = '{"sub":"b3333333-3333-4333-8333-333333333333","role":"authenticated","session_id":"b0000000-0000-4000-8000-000000000003","amr":[{"method":"password","timestamp":1795000000}]}';

select is(
  (public.toggle_profile_like((select public_id from pl_fx))->>'likes_count')::integer,
  2,
  'second liker increments likes_count to 2'
);

-- Owner's seller_profiles.version was NOT bumped by external likes, so owner edits succeed on version 2!
set local request.jwt.claims = '{"sub":"b1111111-1111-4111-8111-111111111111","role":"authenticated","session_id":"b0000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';

select is(
  (public.get_my_profile_bundle()->>'likes_count')::integer,
  2,
  'owner bundle exposes likes_count = 2'
);
select is(
  (public.update_seller_profile(2, '{"bio":"Updated without conflict"}')->>'version')::integer,
  3,
  'external likes do not cause PT409 version conflict on owner profile edit'
);

-- Viewer unlikes -> likes_count = 1, viewer_has_liked = false.
set local request.jwt.claims = '{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","session_id":"b0000000-0000-4000-8000-000000000002","amr":[{"method":"password","timestamp":1795000000}]}';

select is(
  public.toggle_profile_like((select public_id from pl_fx)),
  jsonb_build_object('public_id', (select public_id from pl_fx), 'liked', false, 'likes_count', 1),
  'viewer unlikes profile -> liked=false, likes_count=1'
);
select is(
  (public.get_public_profile('liked_seller')->>'viewer_has_liked')::boolean,
  false,
  'viewer sees viewer_has_liked = false after unliking'
);

-- Private profiles cannot be liked.
set local request.jwt.claims = '{"sub":"b1111111-1111-4111-8111-111111111111","role":"authenticated","session_id":"b0000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';
select public.update_seller_profile(3, '{"is_public":false}');

set local request.jwt.claims = '{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","session_id":"b0000000-0000-4000-8000-000000000002","amr":[{"method":"password","timestamp":1795000000}]}';
select throws_ok(
  $$select public.toggle_profile_like((select public_id from pl_fx))$$,
  '42501',
  null,
  'private profile rejects toggle_profile_like'
);

-- Direct table access denied and auth.users deletion cascades likes_count cleanly.
select throws_ok(
  $$select * from public.profile_likes$$,
  '42501',
  null,
  'authenticated user cannot query public.profile_likes directly'
);

reset role;
select throws_ok(
  $$update public.profile_likes set created_at = now()$$,
  '23514',
  null,
  'profile_likes rows are immutable'
);

delete from auth.users where id = 'b3333333-3333-4333-8333-333333333333';

select is(
  (select likes_count from public.seller_profiles where username = 'liked_seller'),
  0,
  'deleting liker auth.users row cascades and decrements likes_count to 0'
);

select * from finish();
rollback;
