-- Only save relationships are affected. Retain removed rows across status changes.
set local lock_timeout = '2s';
set local statement_timeout = '15s';

-- Inherit public projection and visibility permissions without changing existing roles.
create role padelhub_save_reader nologin noinherit nobypassrls;
grant padelhub_market_reader to padelhub_save_reader with inherit true, set false;
create role padelhub_save_writer nologin noinherit nobypassrls;
create role padelhub_save_retire nologin noinherit nobypassrls;
grant padelhub_save_reader, padelhub_save_writer, padelhub_save_retire to postgres with set true, inherit false;

create table private.saved_listings (
  user_id uuid not null references auth.users(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  removed_at timestamptz,
  primary key (user_id, listing_id)
);
create index saved_by_listing on private.saved_listings (listing_id);
create index saved_recent on private.saved_listings (user_id, created_at desc, listing_id)
  where removed_at is null;
alter table private.saved_listings enable row level security;
alter table private.saved_listings force row level security;
revoke all on private.saved_listings from public, anon, authenticated, service_role;

grant usage on schema private to padelhub_save_writer, padelhub_save_retire;
grant usage on schema public to padelhub_save_writer;
grant execute on function private.verified_auth_caller(), private.auth_uid(),
  private.require_mutable_account(uuid) to padelhub_save_writer;
grant select on private.saved_listings to padelhub_save_reader, padelhub_save_writer;
grant insert (user_id, listing_id), update (created_at, removed_at)
  on private.saved_listings to padelhub_save_writer;
create policy own_saves on private.saved_listings for select
  to padelhub_save_reader, padelhub_save_writer
  using (user_id = (select private.auth_uid()));
create policy add_save on private.saved_listings for insert to padelhub_save_writer
  with check (user_id = (select private.auth_uid()));
create policy change_save on private.saved_listings for update to padelhub_save_writer
  using (user_id = (select private.auth_uid()))
  with check (user_id = (select private.auth_uid()));

-- FOR SHARE serializes saves with status updates. No listing edits are permitted.
grant select (id, status, seller_deleted_at), update (id) on public.listings to padelhub_save_writer;
create policy save_read on public.listings for select to padelhub_save_writer using (true);
create policy save_lock on public.listings for update to padelhub_save_writer
  using (true) with check (false);

grant create on schema private to padelhub_save_reader, padelhub_save_retire;
grant create on schema public to padelhub_save_reader, padelhub_save_writer;

create function private.save_visible(p_listing uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.market_visible(p_listing)
$$;
revoke all on function private.save_visible(uuid) from public, anon, authenticated, service_role;
grant execute on function private.save_visible(uuid) to padelhub_save_writer;
alter function private.save_visible(uuid) owner to padelhub_save_reader;

-- Explicit desired state makes retries safe. No client-supplied user IDs.
create function public.set_listing_saved(p_listing uuid, p_saved boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := private.verified_auth_caller();
begin
  if p_listing is null or p_saved is null then
    raise exception 'Listing and save state required' using errcode = '22004';
  end if;
  perform private.require_mutable_account(caller);
  if not p_saved then
    update private.saved_listings set removed_at = clock_timestamp()
      where user_id = caller and listing_id = p_listing and removed_at is null;
    return false;
  end if;
  perform 1 from public.listings
    where id = p_listing and status = 'active' and seller_deleted_at is null for share;
  if not found or not private.save_visible(p_listing) then
    raise exception 'Listing unavailable' using errcode = 'PT404';
  end if;
  insert into private.saved_listings as s (user_id, listing_id) values (caller, p_listing)
    on conflict (user_id, listing_id) do update
    set removed_at = null, created_at = clock_timestamp() where s.removed_at is not null;
  return true;
end $$;

-- For feed hearts, provide the current page IDs. Omit IDs to page through saved gear.
create function public.get_saved_listings(
  p_ids uuid[] default null, p_limit integer default 50, p_offset integer default 0
) returns table(listing_id uuid, created_at timestamptz, item jsonb)
language sql stable security definer set search_path = '' as $$
  select s.listing_id, s.created_at,
    case when p_ids is null then private.market_item(s.listing_id) end
  from private.saved_listings s join public.listings l on l.id = s.listing_id
  where s.user_id = (select private.active_viewer_uid())
    and s.removed_at is null and l.status = 'active' and l.seller_deleted_at is null
    and (p_ids is null or s.listing_id = any(p_ids))
    and private.market_visible(s.listing_id)
  order by s.created_at desc, s.listing_id
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(p_offset, 0)
$$;
revoke all on function public.set_listing_saved(uuid, boolean),
  public.get_saved_listings(uuid[], integer, integer) from public, anon, service_role;
grant execute on function public.set_listing_saved(uuid, boolean),
  public.get_saved_listings(uuid[], integer, integer) to authenticated;
alter function public.set_listing_saved(uuid, boolean) owner to padelhub_save_writer;
alter function public.get_saved_listings(uuid[], integer, integer) owner to padelhub_save_reader;

grant select (listing_id, removed_at), update (removed_at)
  on private.saved_listings to padelhub_save_retire;
create policy retire_read on private.saved_listings for select to padelhub_save_retire using (true);
create policy retire_update on private.saved_listings for update to padelhub_save_retire
  using (removed_at is null) with check (removed_at is not null);
create function private.retire_listing_saves() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.saved_listings set removed_at = clock_timestamp()
    where listing_id = new.id and removed_at is null;
  return new;
end $$;
revoke all on function private.retire_listing_saves() from public, anon, authenticated, service_role;
revoke create on schema private from padelhub_save_reader;
revoke create on schema public from padelhub_save_reader, padelhub_save_writer;

create trigger retire_listing_saves after update on public.listings
  for each row when (old.status = 'active' and old.seller_deleted_at is null
    and (new.status is distinct from old.status or new.seller_deleted_at is not null))
  execute function private.retire_listing_saves();
alter function private.retire_listing_saves() owner to padelhub_save_retire;
revoke create on schema private from padelhub_save_retire;
