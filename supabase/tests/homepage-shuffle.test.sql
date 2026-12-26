begin;
create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(17);
grant usage on schema extensions to anon, authenticated, service_role;

insert into auth.users(id, email_confirmed_at) values
  ('11111111-1111-4111-8111-111111111111', now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', now());
insert into private.admin_roles(user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'admin');
update public.platform_settings set individual_active_pending_limit = 100, business_active_pending_limit = 100;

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

-- Assign deterministic published_at timestamps:
-- seq 1..5 are published today (Africa/Cairo), seq 1 newest .. seq 5 oldest of today.
-- seq 6..28 are published yesterday and earlier.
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

-- 1-3: Unfiltered default homepage pins exactly the 3 newest posts from today in order.
select is(
  public.search_public_listings()->'items'->0->>'id',
  (select id::text from shuffle_fixture where seq = 1),
  'homepage pins newest post from today first'
);
select is(
  public.search_public_listings()->'items'->1->>'id',
  (select id::text from shuffle_fixture where seq = 2),
  'homepage pins second newest post from today second'
);
select is(
  public.search_public_listings()->'items'->2->>'id',
  (select id::text from shuffle_fixture where seq = 3),
  'homepage pins third newest post from today third'
);

-- 4: Unfiltered default homepage returns snapshot, today_pinned_count=3, and true latest_published_at.
select ok(
  (public.search_public_listings()->>'snapshot') ~ '^\d{13}$',
  'unfiltered homepage returns 13-digit snapshot'
);
select is(
  (public.search_public_listings()->>'today_pinned_count')::int,
  3,
  'homepage page 1 reports today_pinned_count = 3 when 5 listings were published today'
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

-- 5: Remaining items after top 3 are deterministically shuffled by hourly md5 bucket.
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
  'posts after top 3 of today follow deterministic hourly md5 shuffle'
);

-- 6: Pagination with snapshot returns all 28 unique listings across pages 1 and 2 with zero overlap.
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

-- 7: Explicit sort=newest returns strict chronological order (seq 1..5 in order) and omits snapshot.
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

-- 8: Category-filtered browse stays strict newest-first and omits snapshot.
select is(
  (
    select array_agg(item->>'id' order by ord)
    from jsonb_array_elements(public.search_public_listings(p_category => 'balls')->'items') with ordinality as e(item, ord)
    where ord <= 5
  ),
  (select array_agg(id::text order by seq) from shuffle_fixture where seq <= 5),
  'category browse remains strict newest-first'
);

-- 9: browse_featured_listings matches the same top-3-today + hourly shuffle when unfiltered.
select is(
  (
    select array_agg(item->>'id' order by ord)
    from jsonb_array_elements(public.browse_featured_listings()->'items') with ordinality as e(item, ord)
    where ord <= 3
  ),
  (select array_agg(id::text order by seq) from shuffle_fixture where seq <= 3),
  'browse_featured_listings pins today top 3 when unfiltered'
);

select is(
  (public.browse_featured_listings()->>'today_pinned_count')::int,
  3,
  'browse_featured_listings reports today_pinned_count = 3 when unfiltered'
);

-- 10: search_swappable_listings accepts explicit sort=newest.
select lives_ok(
  $$select public.search_swappable_listings(p_sort => 'newest')$$,
  'search_swappable_listings accepts p_sort = newest'
);

-- 11: When fewer than 3 listings were published today (e.g. only 1), only that 1 is pinned and the rest shuffle.
reset role;
do $$
declare
  today_cairo timestamptz := date_trunc('day', statement_timestamp() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
begin
  update public.listings l
  set published_at = today_cairo - (f.seq * interval '2 hours')
  from shuffle_fixture f
  where l.id = f.id and f.seq in (2, 3, 4, 5);
end $$;

set local role anon;
select is(
  (
    select array_agg(item->>'id' order by ord)
    from jsonb_array_elements(public.search_public_listings()->'items') with ordinality as e(item, ord)
    where ord <= 2
  ),
  array[
    (select id::text from shuffle_fixture where seq = 1),
    (
      with anchor as (
        select floor(extract(epoch from to_timestamp(((public.search_public_listings()->>'snapshot')::bigint) / 1000.0)) / 3600)::bigint as hr
      )
      select id::text from shuffle_fixture where seq > 1
      order by md5((select hr from anchor)::text || ':' || id::text), id
      limit 1
    )
  ],
  'when only 1 listing was published today, only that 1 is pinned and slot 2 starts the hourly shuffle'
);
select is(
  (public.search_public_listings()->>'today_pinned_count')::int,
  1,
  'when only 1 listing was published today, today_pinned_count = 1'
);

select * from finish();
rollback;
