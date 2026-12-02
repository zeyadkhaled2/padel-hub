-- Profile likes:
-- 1. Adds cached `likes_count` on `public.seller_profiles` (never bumps `version`, so
--    concurrent profile edits or admin reviews never hit spurious PT409 conflicts).
-- 2. Adds `public.profile_likes (profile_user_id, liker_user_id, created_at)` with
--    `ENABLE` + `FORCE ROW LEVEL SECURITY`, zero direct client grants, self-like check,
--    foreign-key index on `liker_user_id`, and an immutable row guard.
-- 3. Adds least-privilege capability roles `padelhub_like_writer` and `padelhub_like_counter`
--    (`NOLOGIN NOINHERIT NOBYPASSRLS`, zero `auth` schema `USAGE`) so `likes_count` stays
--    in exact sync on both `toggle_profile_like` and `auth.users` cascade deletions.
-- 4. Extends `get_my_profile_bundle()` with `likes_count` and `get_public_profile()` with
--    `likes_count`, `viewer_has_liked`, and `is_own_profile` (zero extra queries for
--    anonymous visitors; single PK lookup for active verified sessions).

begin;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'padelhub_like_writer') then
    create role padelhub_like_writer nologin noinherit nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'padelhub_like_counter') then
    create role padelhub_like_counter nologin noinherit nobypassrls;
  end if;
end $$;

grant padelhub_profile_writer, padelhub_market_reader, padelhub_like_writer, padelhub_like_counter to postgres;

alter table public.seller_profiles
  add column if not exists likes_count integer not null default 0 check (likes_count >= 0);

create table public.profile_likes (
  profile_user_id uuid not null references public.seller_profiles(user_id) on delete cascade,
  liker_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_user_id, liker_user_id),
  constraint profile_likes_no_self_like check (profile_user_id <> liker_user_id)
);

create index profile_likes_liker_idx on public.profile_likes (liker_user_id);

alter table public.profile_likes enable row level security;
alter table public.profile_likes force row level security;
revoke all on table public.profile_likes from public, anon, authenticated;

create or replace function private.deny_profile_like_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'profile likes are immutable' using errcode = '23514';
end $$;

revoke all on function private.deny_profile_like_update() from public, anon, authenticated, service_role;

create trigger profile_likes_immutable
  before update on public.profile_likes
  for each row execute function private.deny_profile_like_update();

-- Fail-closed non-throwing viewer resolver for public storefront reads:
-- returns NULL immediately for anonymous visitors (zero auth table reads) and for
-- unconfirmed, banned, deleted, or recovery sessions.
create or replace function private.active_viewer_uid()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then
    return null;
  end if;
  if not exists (
    select 1
    from auth.users
    where id = caller
      and email_confirmed_at is not null
      and deleted_at is null
      and (banned_until is null or banned_until <= now())
  ) then
    return null;
  end if;
  if not private.is_active_account_session(caller) then
    return null;
  end if;
  return caller;
end $$;

revoke all on function private.active_viewer_uid() from public, anon, authenticated, service_role;
grant execute on function private.auth_uid(), private.active_viewer_uid() to padelhub_market_reader;

-- Narrow counter capability: updates ONLY `seller_profiles.likes_count` when rows are
-- inserted or deleted in `public.profile_likes` (including `auth.users` cascade deletes).
grant usage on schema public, private to padelhub_like_counter;
grant select, update (likes_count) on public.seller_profiles to padelhub_like_counter;

create policy like_counter_profile_read on public.seller_profiles
  for select to padelhub_like_counter
  using (true);

create policy like_counter_profile_update on public.seller_profiles
  for update to padelhub_like_counter
  using (true)
  with check (true);

grant create on schema private to padelhub_like_counter;

create or replace function private.sync_profile_likes_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.seller_profiles
    set likes_count = likes_count + 1
    where user_id = new.profile_user_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.seller_profiles
    set likes_count = greatest(likes_count - 1, 0)
    where user_id = old.profile_user_id;
    return old;
  end if;
  return null;
end $$;

alter function private.sync_profile_likes_count() owner to padelhub_like_counter;
revoke all on function private.sync_profile_likes_count() from public, anon, authenticated, service_role;
revoke create on schema private from padelhub_like_counter;

create trigger sync_profile_likes_count
  after insert or delete on public.profile_likes
  for each row execute function private.sync_profile_likes_count();

-- Least-privilege capability grants for `padelhub_like_writer` (hosted-safe: zero auth USAGE).
grant usage on schema public, private to padelhub_like_writer;
grant execute on function
  private.auth_uid(),
  private.verified_auth_caller(),
  private.verified_profile_caller(),
  private.require_mutable_account(uuid),
  private.sync_profile_likes_count()
  to padelhub_like_writer;

grant select, update (user_id) on public.seller_profiles to padelhub_like_writer;
create policy like_writer_profile_read on public.seller_profiles
  for select to padelhub_like_writer
  using (true);
create policy like_writer_profile_lock on public.seller_profiles
  for update to padelhub_like_writer
  using (true)
  with check (false);

grant select, insert (profile_user_id, liker_user_id), delete on public.profile_likes to padelhub_like_writer;
create policy like_writer_select on public.profile_likes
  for select to padelhub_like_writer
  using (liker_user_id = (select private.auth_uid()));
create policy like_writer_insert on public.profile_likes
  for insert to padelhub_like_writer
  with check (
    liker_user_id = (select private.auth_uid())
    and profile_user_id <> (select private.auth_uid())
  );
create policy like_writer_delete on public.profile_likes
  for delete to padelhub_like_writer
  using (liker_user_id = (select private.auth_uid()));

grant select, insert, update on private.rate_limit_windows to padelhub_like_writer;
create policy like_writer_rate on private.rate_limit_windows
  for all to padelhub_like_writer
  using (bucket_key = 'like:' || (select private.auth_uid())::text)
  with check (bucket_key = 'like:' || (select private.auth_uid())::text);

-- Allow `padelhub_market_reader` to check only the active viewer's own like row.
grant select on public.profile_likes to padelhub_market_reader;
create policy market_read_own_likes on public.profile_likes
  for select to padelhub_market_reader
  using (liker_user_id = (select private.auth_uid()));

-- Owner bundle includes `likes_count`.
create or replace function public.get_my_profile_bundle()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
  result jsonb;
begin
  select jsonb_build_object(
    'user_id', p.user_id,
    'public_id', p.public_id,
    'username', p.username,
    'display_name', p.display_name,
    'account_type', p.account_type,
    'bio', p.bio,
    'governorate_slug', p.governorate_slug,
    'district_text', p.district_text,
    'favorite_racket', p.favorite_racket,
    'likes_count', p.likes_count,
    'is_public', p.is_public,
    'account_status', p.account_status,
    'version', p.version,
    'public_contact_consent', p.public_contact_consent,
    'whatsapp_e164', c.whatsapp_e164,
    'contact_version', c.version
  )
  into result
  from public.seller_profiles p
  join private.seller_contacts c on c.user_id = p.user_id
  where p.user_id = caller;

  return result;
end $$;

-- Public storefront includes `likes_count`, `viewer_has_liked`, and `is_own_profile`.
create or replace function public.get_public_profile(p_username text, p_page integer default 1)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.seller_profiles;
  viewer_id uuid;
  items jsonb;
  total integer;
begin
  if p_username is null or p_username !~ '^[A-Za-z0-9_]{3,24}$' or p_page is null or p_page < 1 or p_page > 10000 then
    raise exception 'Invalid profile request' using errcode = '22023';
  end if;

  select * into p
  from public.seller_profiles
  where lower(username) = lower(p_username)
    and is_public
    and account_status = 'active';
  if not found then
    return null;
  end if;

  viewer_id := private.active_viewer_uid();

  select count(*) into total
  from public.listings l
  where l.seller_id = p.user_id
    and l.status = 'active'
    and private.market_visible(l.id);

  select coalesce(jsonb_agg(private.market_item(x.id) order by x.published_at desc, x.id), '[]'::jsonb)
  into items
  from (
    select l.id, l.published_at
    from public.listings l
    where l.seller_id = p.user_id
      and l.status = 'active'
      and private.market_visible(l.id)
    order by l.published_at desc, l.id
    limit 24 offset (p_page - 1) * 24
  ) x;

  return jsonb_build_object(
    'public_id', p.public_id,
    'username', p.username,
    'display_name', p.display_name,
    'account_type', p.account_type,
    'bio', p.bio,
    'governorate_slug', p.governorate_slug,
    'district_text', p.district_text,
    'favorite_racket', p.favorite_racket,
    'likes_count', p.likes_count,
    'viewer_has_liked', (
      viewer_id is not null
      and viewer_id <> p.user_id
      and exists (
        select 1
        from public.profile_likes pl
        where pl.profile_user_id = p.user_id
          and pl.liker_user_id = viewer_id
      )
    ),
    'is_own_profile', (viewer_id is not null and viewer_id = p.user_id),
    'items', items,
    'total', total
  );
end $$;

-- Atomic profile like/unlike toggle for verified active accounts.
create or replace function public.toggle_profile_like(p_public_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid;
  target_p public.seller_profiles;
  hits integer;
  liked boolean;
  updated_count integer;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Like toggle requires READ COMMITTED' using errcode = '25001';
  end if;

  caller := private.verified_profile_caller();
  perform private.require_mutable_account(caller);

  if p_public_id is null then
    raise exception 'Invalid profile target' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('profile_like:' || caller::text, 0));

  insert into private.rate_limit_windows (bucket_key, hit_count)
  values ('like:' || caller::text, 1)
  on conflict (bucket_key) do update
  set hit_count = case
        when private.rate_limit_windows.window_started_at < now() - interval '1 minute' then 1
        else private.rate_limit_windows.hit_count + 1
      end,
      window_started_at = case
        when private.rate_limit_windows.window_started_at < now() - interval '1 minute' then now()
        else private.rate_limit_windows.window_started_at
      end
  returning hit_count into hits;

  if hits > 30 then
    raise exception 'Like rate limit exceeded' using errcode = 'PT429';
  end if;

  select * into target_p
  from public.seller_profiles
  where public_id = p_public_id
    and is_public
    and account_status = 'active'
  for update;

  if not found then
    raise exception 'Profile unavailable' using errcode = '42501';
  end if;

  if target_p.user_id = caller then
    raise exception 'Cannot like own profile' using errcode = '22023';
  end if;

  delete from public.profile_likes
  where profile_user_id = target_p.user_id
    and liker_user_id = caller;

  if found then
    liked := false;
  else
    insert into public.profile_likes (profile_user_id, liker_user_id)
    values (target_p.user_id, caller);
    liked := true;
  end if;

  select s.likes_count into updated_count
  from public.seller_profiles s
  where s.user_id = target_p.user_id;

  return jsonb_build_object(
    'public_id', target_p.public_id,
    'liked', liked,
    'likes_count', coalesce(updated_count, 0)
  );
end $$;

grant create on schema public to padelhub_like_writer;
alter function public.toggle_profile_like(uuid) owner to padelhub_like_writer;
revoke all on function public.toggle_profile_like(uuid) from public, anon;
grant execute on function public.toggle_profile_like(uuid) to authenticated;
revoke create on schema public from padelhub_like_writer;

revoke padelhub_profile_writer, padelhub_market_reader, padelhub_like_writer, padelhub_like_counter from postgres;

notify pgrst, 'reload schema';

commit;
