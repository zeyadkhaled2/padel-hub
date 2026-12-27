begin;
create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(29);
grant usage on schema extensions to anon, authenticated, service_role;

insert into auth.users(id, email_confirmed_at) values
  ('11111111-1111-4111-8111-111111111111', now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', now());
insert into private.admin_roles(user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'admin');
update public.platform_settings set individual_active_pending_limit = 100, business_active_pending_limit = 100;
update private.featured_runtime_state set is_enabled = true where id = true;

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';
select public.create_seller_profile('shuffle_seller', 'Shuffle Seller', 'giza', 'business');
select public.update_seller_profile(1, '{"is_public":true}');
select public.update_my_contact(2, 1, '+201000000011', true);

reset role;
create temp table shuffle_fixture(seq integer, id uuid);
insert into shuffle_fixture(seq, id)
select g, test_fixtures.listing('11111111-1111-4111-8111-111111111111', 'pending')
from generate_series(1, 28) g;
grant select on shuffle_fixture to authenticated, anon, service_role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
do $$
declare
  item record;
  snapshot jsonb;
begin
  for item in select id from shuffle_fixture order by seq loop
    snapshot := public.admin_get_listing_review(item.id);
    perform public.admin_approve_listing(item.id, 1, 1, 3, snapshot->'media_manifest');
  end loop;
end $$;

-- =========================================================================
-- Scenario A: 5 listings published today, 23 from prior days
-- =========================================================================
reset role;
do $$
declare
  today_cairo timestamptz := date_trunc('day', statement_timestamp() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
begin
  update public.listings l
  set published_at = case
    when f.seq <= 5 then today_cairo + ((6 - f.seq) * interval '1 second')
    else today_cairo - ((f.seq - 5) * interval '1 hour')
  end
  from shuffle_fixture f
  where l.id = f.id;
end $$;

set local role anon;

-- 1-3: Unfiltered default homepage pins the 3 most recently published listings in order.
select is(
  public.search_public_listings()->'items'->0->>'id',
  (select id::text from shuffle_fixture where seq = 1),
  'homepage pins newest listing first'
);
select is(
  public.search_public_listings()->'items'->1->>'id',
  (select id::text from shuffle_fixture where seq = 2),
  'homepage pins second newest listing second'
);
select is(
  public.search_public_listings()->'items'->2->>'id',
  (select id::text from shuffle_fixture where seq = 3),
  'homepage pins third newest listing third'
);

-- 4-7: Snapshot, today_pinned_count (page 1 vs page 2), and latest_published_at.
select ok(
  (public.search_public_listings()->>'snapshot') ~ '^\d{13}$',
  'unfiltered homepage returns 13-digit snapshot'
);
select is(
  (public.search_public_listings()->>'today_pinned_count')::int,
  3,
  'homepage page 1 reports today_pinned_count = 3'
);
select is(
  (public.search_public_listings(p_page => 2)->>'today_pinned_count')::int,
  0,
  'homepage page 2 reports today_pinned_count = 0'
);
select is(
  (public.search_public_listings()->>'latest_published_at')::timestamptz,
  (public.search_public_listings(p_sort => 'newest')->'items'->0->>'published_at')::timestamptz,
  'search_public_listings reports exact max published_at across all matches'
);

-- 8: Remaining items after top 3 are deterministically shuffled by hourly md5 bucket.
select is(
  (
    select array_agg(item->>'id' order by ord)
    from jsonb_array_elements(public.search_public_listings()->'items') with ordinality as e(item, ord)
    where ord > 3
  ),
  (
    with anchor as (
      select floor(extract(epoch from to_timestamp(((public.search_public_listings()->>'snapshot')::bigint) / 1000.0)) / 3600)::bigint as hr
    )
    select array_agg(id::text order by md5((select hr from anchor)::text || ':' || id::text), id)
    from (
      select id from shuffle_fixture where seq > 3
      order by md5((select hr from anchor)::text || ':' || id::text), id
      limit 21
    ) s
  ),
  'posts after top 3 follow deterministic hourly md5 shuffle'
);

-- 9: Pagination with snapshot returns all 28 unique listings across pages 1 and 2 with zero overlap.
select is(
  (
    with p1 as (select public.search_public_listings() as res),
         p2 as (select public.search_public_listings(p_page => 2, p_snapshot => ((select res->>'snapshot' from p1)::bigint)) as res),
         all_ids as (
           select elem->>'id' as id from p1, jsonb_array_elements(p1.res->'items') elem
           union
           select elem->>'id' as id from p2, jsonb_array_elements(p2.res->'items') elem
         )
    select count(*) from all_ids
  ),
  28::bigint,
  'paginated homepage with snapshot covers all 28 listings without duplicates or skips'
);

-- 10-12: Explicit sort=newest and category browse omit snapshot and stay strict newest-first.
select is(
  (
    select array_agg(item->>'id' order by ord)
    from jsonb_array_elements(public.search_public_listings(p_sort => 'newest')->'items') with ordinality as e(item, ord)
    where ord <= 5
  ),
  (select array_agg(id::text order by seq) from shuffle_fixture where seq <= 5),
  'explicit sort=newest keeps strict chronological order'
);
select ok(
  not (public.search_public_listings(p_sort => 'newest') ? 'snapshot'),
  'explicit sort=newest omits homepage snapshot'
);
select is(
  (
    select array_agg(item->>'id' order by ord)
    from jsonb_array_elements(public.search_public_listings(p_category => 'balls')->'items') with ordinality as e(item, ord)
    where ord <= 5
  ),
  (select array_agg(id::text order by seq) from shuffle_fixture where seq <= 5),
  'category browse remains strict newest-first'
);

-- 13-15: browse_featured_listings parity + search_swappable_listings explicit sort.
select is(
  (
    select array_agg(item->>'id' order by ord)
    from jsonb_array_elements(public.browse_featured_listings()->'items') with ordinality as e(item, ord)
    where ord <= 3
  ),
  (select array_agg(id::text order by seq) from shuffle_fixture where seq <= 3),
  'browse_featured_listings pins 3 most recent when unfiltered'
);
select is(
  (public.browse_featured_listings()->>'today_pinned_count')::int,
  3,
  'browse_featured_listings reports today_pinned_count = 3 when unfiltered'
);
select lives_ok(
  $$select public.search_swappable_listings(p_sort => 'newest')$$,
  'search_swappable_listings accepts p_sort = newest'
);

-- =========================================================================
-- Scenario B: Zero listings published today (all from prior days / midnight rollover)
-- =========================================================================
reset role;
do $$
declare
  today_cairo timestamptz := date_trunc('day', statement_timestamp() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
begin
  update public.listings l
  set published_at = today_cairo - (f.seq * interval '3 hours')
  from shuffle_fixture f
  where l.id = f.id;
end $$;

set local role anon;
select is(
  (
    select array_agg(item->>'id' order by ord)
    from jsonb_array_elements(public.search_public_listings()->'items') with ordinality as e(item, ord)
    where ord <= 3
  ),
  (select array_agg(id::text order by seq) from shuffle_fixture where seq <= 3),
  'with zero listings published today, search_public_listings still pins the 3 most recent overall'
);
select is(
  (public.search_public_listings()->>'today_pinned_count')::int,
  3,
  'with zero listings published today, today_pinned_count remains 3'
);
select is(
  (
    select array_agg(item->>'id' order by ord)
    from jsonb_array_elements(public.browse_featured_listings()->'items') with ordinality as e(item, ord)
    where ord <= 3
  ),
  (select array_agg(id::text order by seq) from shuffle_fixture where seq <= 3),
  'with zero listings published today (midnight rollover), browse_featured_listings still pins the 3 most recent'
);

-- =========================================================================
-- Scenario C: Only 1 listing published today, remaining from different prior days
-- =========================================================================
reset role;
do $$
declare
  today_cairo timestamptz := date_trunc('day', statement_timestamp() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
begin
  update public.listings l
  set published_at = case
    when f.seq = 1 then today_cairo + interval '5 minutes'
    when f.seq = 2 then today_cairo - interval '1 day'
    when f.seq = 3 then today_cairo - interval '3 days'
    else today_cairo - ((f.seq + 2) * interval '1 day')
  end
  from shuffle_fixture f
  where l.id = f.id;
end $$;

set local role anon;
select is(
  (
    select array_agg(item->>'id' order by ord)
    from jsonb_array_elements(public.search_public_listings()->'items') with ordinality as e(item, ord)
    where ord <= 3
  ),
  (select array_agg(id::text order by seq) from shuffle_fixture where seq <= 3),
  'when only 1 listing was published today, pins span today + prior days in published_at desc order'
);
select is(
  (public.search_public_listings()->>'today_pinned_count')::int,
  3,
  'when only 1 listing was published today, today_pinned_count is still 3'
);

-- =========================================================================
-- Scenario D: Only 2 listings published today + deterministic tie-breaker on equal published_at
-- =========================================================================
reset role;
do $$
declare
  today_cairo timestamptz := date_trunc('day', statement_timestamp() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
  tied_ts timestamptz := today_cairo + interval '10 minutes';
begin
  update public.listings l
  set published_at = case
    when f.seq in (1, 2) then tied_ts
    when f.seq = 3 then today_cairo - interval '2 days'
    else today_cairo - ((f.seq + 2) * interval '1 day')
  end
  from shuffle_fixture f
  where l.id = f.id;
end $$;

set local role anon;
select is(
  (
    select array_agg(item->>'id' order by ord)
    from jsonb_array_elements(public.search_public_listings()->'items') with ordinality as e(item, ord)
    where ord <= 3
  ),
  (
    select array_agg(id::text order by (case when seq in (1, 2) then 0 else 1 end), id)
    from shuffle_fixture where seq <= 3
  ),
  'when 2 listings published today share published_at, deterministic id tie-breaker orders them ahead of 3rd from prior day'
);
select is(
  (public.browse_featured_listings()->>'today_pinned_count')::int,
  3,
  'browse_featured_listings keeps 3 pins across 2 today + 1 prior day'
);

-- =========================================================================
-- Scenario E: New publication naturally displaces the 3rd pinned listing into shuffled pool
-- =========================================================================
reset role;
do $$
declare
  today_cairo timestamptz := date_trunc('day', statement_timestamp() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
begin
  -- Make seq 1 > seq 2 > seq 3 distinct, then publish seq 28 as the brand-new newest listing.
  update public.listings l
  set published_at = case
    when f.seq = 28 then today_cairo + interval '20 minutes'
    when f.seq = 1 then today_cairo + interval '10 minutes'
    when f.seq = 2 then today_cairo - interval '1 day'
    when f.seq = 3 then today_cairo - interval '2 days'
    else today_cairo - ((f.seq + 2) * interval '1 day')
  end
  from shuffle_fixture f
  where l.id = f.id;
end $$;

set local role anon;
select is(
  (
    select array_agg(item->>'id' order by ord)
    from jsonb_array_elements(public.search_public_listings()->'items') with ordinality as e(item, ord)
    where ord <= 3
  ),
  array[
    (select id::text from shuffle_fixture where seq = 28),
    (select id::text from shuffle_fixture where seq = 1),
    (select id::text from shuffle_fixture where seq = 2)
  ],
  'new publication displaces old 3rd pin so top 3 becomes [new, old1, old2]'
);
select ok(
  (
    with p1 as (select public.search_public_listings() as res),
         p2 as (select public.search_public_listings(p_page => 2, p_snapshot => ((select res->>'snapshot' from p1)::bigint)) as res),
         all_ids as (
           select elem->>'id' as id from p1, jsonb_array_elements(p1.res->'items') elem
           union all
           select elem->>'id' as id from p2, jsonb_array_elements(p2.res->'items') elem
         )
    select count(*) = 28 and count(distinct id) = 28
       and exists (select 1 from all_ids where id = (select id::text from shuffle_fixture where seq = 3))
    from all_ids
  ),
  'displaced 3rd pin moves cleanly into shuffled pagination with zero duplicates across pages 1 and 2'
);

-- =========================================================================
-- Scenario F: Featured winner excluded from organic pins (no duplicates across Featured, pins, pagination)
-- =========================================================================
reset role;
do $$
declare
  seller_pub_id uuid;
  grant_res jsonb;
  target_id uuid;
begin
  select public_id into strict seller_pub_id
  from public.seller_profiles
  where user_id = '11111111-1111-4111-8111-111111111111';
  select id into strict target_id from shuffle_fixture where seq = 28;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}', true);
  grant_res := public.admin_featured_grant_credit(
    seller_pub_id, 'standalone', 72, 'Homepage pin test boost', null, null, 'hp-pin-test-grant-1'
  );

  perform set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}', true);
  perform public.redeem_featured_credit(target_id, (grant_res->>'credit_id')::uuid, 'hp-pin-test-redeem-1');
end $$;

set local role anon;
select is(
  (public.browse_featured_listings()->>'featured_count')::int,
  1,
  'browse_featured_listings places running Featured winner in slot 0'
);
select is(
  (public.browse_featured_listings()->>'today_pinned_count')::int,
  3,
  'browse_featured_listings still pins 3 organic listings after Featured winner'
);
select is(
  (
    select array_agg(item->>'id' order by ord)
    from jsonb_array_elements(public.browse_featured_listings()->'items') with ordinality as e(item, ord)
    where ord <= 4
  ),
  array[
    (select id::text from shuffle_fixture where seq = 28),
    (select id::text from shuffle_fixture where seq = 1),
    (select id::text from shuffle_fixture where seq = 2),
    (select id::text from shuffle_fixture where seq = 3)
  ],
  'Featured winner (newest listing seq 28) is excluded from organic pins; slots 1-3 promote next 3 newest [1, 2, 3]'
);
select is(
  (
    with p1 as (select public.browse_featured_listings() as res),
         p2 as (select public.browse_featured_listings(p_page => 2, p_snapshot => ((select res->>'snapshot' from p1)::bigint)) as res),
         all_ids as (
           select elem->>'id' as id from p1, jsonb_array_elements(p1.res->'items') elem
           union all
           select elem->>'id' as id from p2, jsonb_array_elements(p2.res->'items') elem
         )
    select count(distinct id) * 100 + count(*) from all_ids
  ),
  2828::bigint,
  'browse_featured_listings pages 1 and 2 cover all 28 listings with zero duplicates across Featured, pins, and shuffle'
);
select is(
  (public.browse_featured_listings(p_page => 2)->>'today_pinned_count')::int,
  0,
  'browse_featured_listings page 2 reports today_pinned_count = 0'
);

select * from finish();
rollback;
