begin;
create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(10);

grant usage on schema extensions to anon, authenticated;

insert into auth.users(id, email, email_confirmed_at)
values ('c1111111-1111-4111-8111-111111111111', 'avatar_owner@example.test', now());

insert into auth.sessions(id, user_id)
values ('c0000000-0000-4000-8000-000000000001', 'c1111111-1111-4111-8111-111111111111');

set local role authenticated;
set local request.jwt.claims = '{"sub":"c1111111-1111-4111-8111-111111111111","role":"authenticated","session_id":"c0000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';

select is(
  public.create_seller_profile('avatar_seller', 'Avatar Seller', 'cairo')->>'avatar_preset',
  null,
  'new seller profile starts with null avatar_preset'
);

select is(
  public.update_seller_profile(1, '{"is_public":true,"avatar_preset":"tariq"}'::jsonb)->>'avatar_preset',
  'tariq',
  'update_seller_profile saves valid avatar_preset'
);

select is(
  public.get_my_profile_bundle()->>'avatar_preset',
  'tariq',
  'get_my_profile_bundle returns saved avatar_preset'
);

select is(
  public.update_seller_profile(2, '{"bio":"Keeps avatar"}'::jsonb)->>'avatar_preset',
  'tariq',
  'omitting avatar_preset preserves existing value'
);

select throws_ok(
  $$select public.update_seller_profile(3, '{"avatar_preset":"not_a_real_avatar"}'::jsonb)$$,
  '22023',
  null,
  'unknown avatar_preset key is rejected'
);

select throws_ok(
  $$select public.update_seller_profile(3, '{"avatar_preset":123}'::jsonb)$$,
  '22023',
  null,
  'non-string avatar_preset is rejected'
);

select throws_ok(
  $$select public.update_seller_profile(2, '{"avatar_preset":"mekhallil"}'::jsonb)$$,
  'PT409',
  null,
  'stale profile version rejects avatar_preset update'
);

reset role;
set local role anon;
set local request.jwt.claims = '{}';

select is(
  public.get_public_profile('avatar_seller')->>'avatar_preset',
  'tariq',
  'get_public_profile exposes avatar_preset for public storefronts'
);

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"c1111111-1111-4111-8111-111111111111","role":"authenticated","session_id":"c0000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';

select is(
  public.update_seller_profile(3, '{"avatar_preset":null}'::jsonb)->>'avatar_preset',
  null,
  'update_seller_profile clears avatar_preset back to null'
);

select is(
  public.update_seller_profile(4, '{"avatar_preset":"mekhallil"}'::jsonb)->>'avatar_preset',
  'mekhallil',
  'update_seller_profile accepts mekhallil mascot preset'
);

rollback;
