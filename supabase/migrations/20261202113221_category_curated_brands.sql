-- Category-matched curated brands:
-- 1. Adds `supports_shoes` and `supports_accessories` flags to `public.curated_brands`.
-- 2. Seeds major padel shoe/court brands (`asics`, `joma`, `mizuno`, `nike`) and keeps
--    `other` (`is_other = true`) enabled across ALL equipment categories (`sort_order = 99`).
-- 3. Enforces category-brand compatibility on published/submitted listings via a
--    `pg_restore`-safe deferred constraint trigger owned by `padelhub_listing_guard`
--    (while keeping `draft` / `rejected` / `archived` / `removed` flexible).

begin;

grant padelhub_listing_guard to postgres;

alter table public.curated_brands
  add column if not exists supports_shoes boolean not null default false,
  add column if not exists supports_accessories boolean not null default true;

insert into public.curated_brands (
  slug, display_name, supports_rackets, supports_balls, supports_shoes, supports_accessories, is_other, sort_order
) values
  ('asics', 'ASICS', false, false, true, true, false, 14),
  ('joma', 'Joma', false, false, true, true, false, 15),
  ('mizuno', 'Mizuno', false, false, true, false, false, 16),
  ('nike', 'Nike', false, false, true, true, false, 17)
on conflict (slug) do update set
  display_name = excluded.display_name,
  supports_rackets = excluded.supports_rackets,
  supports_balls = excluded.supports_balls,
  supports_shoes = excluded.supports_shoes,
  supports_accessories = excluded.supports_accessories;

update public.curated_brands set
  supports_rackets = true,
  supports_balls = true,
  supports_shoes = true,
  supports_accessories = true
where slug in ('adidas', 'babolat', 'bullpadel', 'head', 'nox', 'wilson', 'kuikma');

update public.curated_brands set
  supports_rackets = true,
  supports_balls = true,
  supports_shoes = false,
  supports_accessories = true
where slug = 'siux';

update public.curated_brands set
  supports_rackets = true,
  supports_balls = false,
  supports_shoes = true,
  supports_accessories = true
where slug = 'drop_shot';

update public.curated_brands set
  supports_rackets = true,
  supports_balls = false,
  supports_shoes = false,
  supports_accessories = true
where slug in ('starvie', 'varlion');

update public.curated_brands set
  supports_rackets = true,
  supports_balls = false,
  supports_shoes = false,
  supports_accessories = false
where slug in ('royal_padel', 'technical');

update public.curated_brands set
  supports_rackets = true,
  supports_balls = true,
  supports_shoes = true,
  supports_accessories = true,
  sort_order = 99
where slug = 'other';

grant select on public.curated_brands to padelhub_listing_guard;
create policy brand_guard_read on public.curated_brands
  for select to padelhub_listing_guard
  using (true);

grant create on schema private to padelhub_listing_guard;

create or replace function private.check_brand_category()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.listings;
  supported boolean;
begin
  select * into l
  from public.listings
  where id = coalesce(new.id, old.id);

  if found
     and l.status not in ('draft', 'rejected', 'archived', 'removed')
     and l.brand_slug is not null then
    select exists (
      select 1
      from public.curated_brands b
      where b.slug = l.brand_slug
        and (
          b.is_other
          or (l.category = 'rackets' and b.supports_rackets)
          or (l.category = 'balls' and b.supports_balls)
          or (l.category = 'shoes' and b.supports_shoes)
          or (l.category = 'accessories' and b.supports_accessories)
        )
    ) into supported;

    if not supported then
      raise exception 'Brand does not match equipment category' using errcode = '23514';
    end if;
  end if;

  return null;
end $$;

alter function private.check_brand_category() owner to padelhub_listing_guard;
revoke all on function private.check_brand_category() from public, anon, authenticated, service_role;
grant execute on function private.check_brand_category() to padelhub_listing_writer, padelhub_review_writer;
revoke create on schema private from padelhub_listing_guard;

create constraint trigger listing_brand_category
  after insert or update of category, brand_slug, status on public.listings
  deferrable initially deferred
  for each row execute function private.check_brand_category();

revoke padelhub_listing_guard from postgres;

notify pgrst, 'reload schema';

commit;
