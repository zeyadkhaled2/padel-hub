begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to service_role;
select plan(18);

insert into auth.users (id) values
  ('ff6509bb-c73f-4dad-9f37-94f31ddbada0'),
  ('ff6509bb-c73f-4dad-9f37-94f31ddbada1');

select ok(not exists (
  select 1
  from unnest(array['anon', 'authenticated']) as roles(role_name)
  cross join unnest(array[
    'public.claim_ios_interest_prompt(uuid)',
    'public.record_ios_interest_response(uuid,uuid,text)',
    'public.get_ios_interest_totals()'
  ]) as functions(signature)
  where has_function_privilege(roles.role_name, functions.signature, 'EXECUTE')
), 'all RPCs deny anon and authenticated');
select ok(not exists (
  select 1
  from unnest(array['anon', 'authenticated', 'service_role']) as roles(role_name)
  cross join unnest(array['private.ios_interest_accounts', 'private.ios_interest_browsers']) as tables(relation_name)
  where has_table_privilege(roles.role_name, tables.relation_name, 'SELECT, INSERT, UPDATE, DELETE')
), 'application roles have no direct table access');
select is((select count(*) from pg_class where oid in (
  'private.ios_interest_accounts'::regclass, 'private.ios_interest_browsers'::regclass
) and relrowsecurity), 2::bigint, 'both private tables have RLS');

set local role service_role;
select is(public.get_ios_interest_totals(), '{"yes":0,"web":0,"no_iphone":0,"account_responses":0,"browser_responses":0}'::jsonb, 'zero totals');
select throws_ok(
  $$select public.claim_ios_interest_prompt(null)$$,
  '22023', 'An account is required', 'null cannot claim'
);
select ok(not public.record_ios_interest_response('ff6509bb-c73f-4dad-9f37-94f31ddbada0', null, 'yes'), 'account must already be claimed');
select ok(public.claim_ios_interest_prompt('ff6509bb-c73f-4dad-9f37-94f31ddbada0'), 'first claim wins');
select ok(not public.claim_ios_interest_prompt('ff6509bb-c73f-4dad-9f37-94f31ddbada0'), 'second claim cannot win');
select ok(public.claim_ios_interest_prompt('ff6509bb-c73f-4dad-9f37-94f31ddbada1'), 'independent account can claim');
select ok(public.record_ios_interest_response('ff6509bb-c73f-4dad-9f37-94f31ddbada0', null, 'yes'), 'claimed account answers');
select ok(public.record_ios_interest_response('ff6509bb-c73f-4dad-9f37-94f31ddbada0', null, 'no_iphone'), 'changed duplicate account answer succeeds idempotently');
select ok(public.record_ios_interest_response(null, 'ff6509bb-c73f-4dad-9f37-94f31ddbada2', 'web'), 'browser answers without a prior claim');
select ok(public.record_ios_interest_response(null, 'ff6509bb-c73f-4dad-9f37-94f31ddbada2', 'yes'), 'changed duplicate browser answer succeeds idempotently');
select throws_ok(
  $$select public.record_ios_interest_response(null, null, 'yes')$$,
  '22023', 'One identity and a valid choice are required', 'missing identity rejected'
);
select throws_ok(
  $$select public.record_ios_interest_response('ff6509bb-c73f-4dad-9f37-94f31ddbada0', 'ff6509bb-c73f-4dad-9f37-94f31ddbada2', 'yes')$$,
  '22023', 'One identity and a valid choice are required', 'both identities rejected'
);
select throws_ok(
  $$select public.record_ios_interest_response(null, 'ff6509bb-c73f-4dad-9f37-94f31ddbada2', 'maybe')$$,
  '22023', 'One identity and a valid choice are required', 'free text rejected'
);
select is(public.get_ios_interest_totals(), '{"yes":1,"web":1,"no_iphone":0,"account_responses":1,"browser_responses":1}'::jsonb, 'only first responses count, no claimed-only or identifying data');

reset role;
delete from auth.users where id = 'ff6509bb-c73f-4dad-9f37-94f31ddbada0';
set local role service_role;
select is(public.get_ios_interest_totals(), '{"yes":0,"web":1,"no_iphone":0,"account_responses":0,"browser_responses":1}'::jsonb, 'account deletion removes account response, not anonymous answer');
reset role;
select * from finish();
rollback;
