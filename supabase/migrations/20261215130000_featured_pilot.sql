-- Manual Featured pilot (Phase 1 hardened lifecycle).
-- No writes from browsing, no scheduled jobs, no changes to organic listing dates or media.
begin;
set local lock_timeout = '3s';

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'padelhub_feature_reader') then
    create role padelhub_feature_reader nologin noinherit nobypassrls;
  end if;
end $$;
grant padelhub_market_reader to padelhub_feature_reader with inherit true, set false;
grant padelhub_feature_reader to postgres with set true, inherit false;
grant create on schema private, public to padelhub_feature_reader;

create table private.featured_campaigns (
  id uuid primary key,
  listing_id uuid not null references public.listings(id) on delete cascade,
  approved_version bigint not null,
  -- Product identity snapshot at campaign start (or last admin-confirmed identity).
  identity_category text not null,
  identity_brand_slug text,
  identity_brand_custom text,
  identity_model text,
  identity_confirmed_at timestamptz not null,
  identity_confirmed_by uuid not null,

  started_by uuid not null,
  starts_at timestamptz not null,
  duration_hours integer not null check (duration_hours in (72, 168)),
  -- Remaining active promotion time (ms) as of state_changed_at.
  remaining_ms bigint not null check (remaining_ms between 0 and duration_hours::bigint * 3600000),
  -- Cumulative seller-controlled pause protection allowance (168h = 604,800,000 ms).
  seller_pause_remaining_ms bigint not null default 604800000
    check (seller_pause_remaining_ms between 0 and 604800000),

  state text not null default 'running'
    check (state in ('running', 'paused_seller', 'paused_platform', 'closed')),
  pause_reason text check (pause_reason in (
    'pending_review',
    'rejected',
    'draft',
    'archived',
    'reserved',
    'profile_private',
    'contact_disabled',
    'contact_unavailable',
    'insufficient_inventory',
    'identity_change_unconfirmed'
  )),
  state_changed_at timestamptz not null,
  -- For running: ends_at = state_changed_at + remaining_ms, pause_until = null.
  -- For paused_seller: pause_until = when seller allowance runs out (null if exhausted);
  --   ends_at = state_changed_at + seller_pause_remaining_ms + remaining_ms.
  -- For paused_platform: both pause_until and ends_at are null (both timers frozen).
  pause_until timestamptz,
  ends_at timestamptz,
  original_ends_at timestamptz not null,

  closed_at timestamptz,
  closed_by uuid,
  close_reason text check (close_reason in (
    'sold',
    'traded',
    'deleted',
    'removed',
    'suspended',
    'revoked',
    'expired',
    'identity_replaced'
  )),
  -- Preserved for Phase 2 one-time transfer on sold/traded listings only.
  transferable boolean not null default false,
  preserved_remaining_ms bigint check (preserved_remaining_ms is null or preserved_remaining_ms >= 0),

  check ((state = 'closed') = (closed_at is not null) and (state = 'closed') = (close_reason is not null)),
  check ((state in ('paused_seller', 'paused_platform')) = (pause_reason is not null)),
  check (state <> 'running' or (ends_at is not null and pause_until is null)),
  check (state <> 'paused_platform' or (ends_at is null and pause_until is null)),
  check (not transferable or (close_reason in ('sold', 'traded') and preserved_remaining_ms > 0))
);

create index featured_listing_history on private.featured_campaigns(listing_id, starts_at desc, id desc);
create index featured_live on private.featured_campaigns(ends_at, listing_id) where state <> 'closed';
-- Guarantee at most one open campaign per listing even under concurrent requests.
create unique index featured_one_open_per_listing on private.featured_campaigns(listing_id) where state <> 'closed';

-- Append-only settings history. No row means ten minutes.
create table private.featured_intervals (
  id bigint generated always as identity primary key,
  minutes integer not null check (minutes in (5, 10, 15, 30, 60)),
  actor uuid not null,
  changed_at timestamptz not null default clock_timestamp()
);

-- Lightweight single-row boundary tracker so inventory pauses only trigger on 5 <-> 6 flips.
create table private.featured_inventory_state (
  id boolean primary key default true check (id),
  is_eligible boolean not null default true,
  changed_at timestamptz not null default clock_timestamp()
);
insert into private.featured_inventory_state(id, is_eligible) values (true, true);

alter table private.featured_campaigns enable row level security;
alter table private.featured_campaigns force row level security;
alter table private.featured_intervals enable row level security;
alter table private.featured_intervals force row level security;
alter table private.featured_inventory_state enable row level security;
alter table private.featured_inventory_state force row level security;

revoke all on private.featured_campaigns, private.featured_intervals, private.featured_inventory_state
  from public, anon, authenticated, service_role;
grant select on private.featured_campaigns, private.featured_intervals, private.featured_inventory_state
  to padelhub_feature_reader;

create policy featured_read on private.featured_campaigns for select to padelhub_feature_reader using (true);
create policy interval_read on private.featured_intervals for select to padelhub_feature_reader using (true);
create policy inventory_read on private.featured_inventory_state for select to padelhub_feature_reader using (true);
create policy featured_manage on private.featured_campaigns to postgres using (true) with check (true);
create policy interval_manage on private.featured_intervals to postgres using (true) with check (true);
create policy inventory_manage on private.featured_inventory_state to postgres using (true) with check (true);

create function private.featured_visible(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.market_visible(p_id)
$$;
revoke all on function private.featured_visible(uuid) from public, anon, authenticated, service_role;
alter function private.featured_visible(uuid) owner to padelhub_feature_reader;

-- Bounded check for marketplace-wide homepage inventory eligibility (>= 6 visible active ads).
-- Because category_count <= homepage_count always, homepage < 6 means no qualifying surface exists.
create function private.featured_marketplace_has_inventory() returns boolean
language sql stable security definer set search_path = '' as $$
  select (
    select count(*) from (
      select 1 from public.listings l
      where l.status = 'active' and private.market_visible(l.id)
      limit 6
    ) s
  ) >= 6
$$;
revoke all on function private.featured_marketplace_has_inventory() from public, anon, authenticated, service_role;
alter function private.featured_marketplace_has_inventory() owner to padelhub_feature_reader;

set local role padelhub_feature_reader;
grant execute on function private.featured_visible(uuid), private.featured_marketplace_has_inventory() to postgres;
reset role;

create function private.featured_identity_changed(c private.featured_campaigns, l public.listings) returns boolean
language sql immutable set search_path = '' as $$
  select
    c.identity_category is distinct from l.category
    or coalesce(lower(btrim(c.identity_brand_slug)), '') is distinct from coalesce(lower(btrim(l.brand_slug)), '')
    or coalesce(lower(btrim(c.identity_brand_custom)), '') is distinct from coalesce(lower(btrim(l.brand_custom)), '')
    or coalesce(lower(btrim(c.identity_model)), '') is distinct from coalesce(lower(btrim(l.model)), '')
$$;
revoke all on function private.featured_identity_changed(private.featured_campaigns, public.listings)
  from public, anon, authenticated, service_role;

-- Pure read-only time settlement at a given database timestamp.
-- Shared by read RPCs and write transitions so displayed balances and stored balances always match.
create function private.featured_live_snapshot(c private.featured_campaigns, observed timestamptz)
returns table (
  effective_state text,
  live_remaining_ms bigint,
  live_pause_remaining_ms bigint,
  pause_exhausted boolean,
  effective_ends_at timestamptz,
  effective_pause_until timestamptz,
  effective_close_reason text,
  effective_closed_at timestamptz
)
language plpgsql immutable set search_path = '' as $$
declare
  elapsed_ms bigint;
  pause_used bigint;
  pause_rem bigint;
  overflow_ms bigint;
  rem bigint;
begin
  if c.state = 'closed' then
    return query select
      'closed'::text, c.remaining_ms, c.seller_pause_remaining_ms, false,
      c.ends_at, null::timestamptz, c.close_reason, c.closed_at;
    return;
  end if;

  elapsed_ms := greatest(0, trunc(extract(epoch from (observed - c.state_changed_at)) * 1000)::bigint);

  if c.state = 'running' then
    rem := greatest(0, c.remaining_ms - elapsed_ms);
    if rem = 0 then
      return query select
        'closed'::text, 0::bigint, c.seller_pause_remaining_ms, false,
        c.ends_at, null::timestamptz, 'expired'::text, coalesce(c.ends_at, observed);
    else
      return query select
        'running'::text, rem, c.seller_pause_remaining_ms, false,
        c.ends_at, null::timestamptz, null::text, null::timestamptz;
    end if;
    return;
  end if;

  if c.state = 'paused_platform' then
    return query select
      'paused_platform'::text, c.remaining_ms, c.seller_pause_remaining_ms, false,
      null::timestamptz, null::timestamptz, null::text, null::timestamptz;
    return;
  end if;

  -- paused_seller: consume seller pause allowance first, then promotion time.
  pause_used := least(elapsed_ms, c.seller_pause_remaining_ms);
  pause_rem := c.seller_pause_remaining_ms - pause_used;
  overflow_ms := elapsed_ms - pause_used;
  rem := greatest(0, c.remaining_ms - overflow_ms);

  if rem = 0 then
    return query select
      'closed'::text, 0::bigint, 0::bigint, true,
      c.ends_at, null::timestamptz, 'expired'::text, coalesce(c.ends_at, observed);
  else
    return query select
      'paused_seller'::text, rem, pause_rem, (pause_rem = 0),
      c.ends_at,
      case when pause_rem > 0 then c.pause_until else null::timestamptz end,
      null::text, null::timestamptz;
  end if;
end $$;
revoke all on function private.featured_live_snapshot(private.featured_campaigns, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function private.featured_live_snapshot(private.featured_campaigns, timestamptz)
  to padelhub_feature_reader;

create function private.apply_featured_transition(
  p_campaign_id uuid,
  p_now timestamptz,
  p_target_state text,
  p_target_reason text,
  p_actor uuid default null,
  p_new_approved_version bigint default null
) returns void
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  c private.featured_campaigns;
  snap record;
  is_transferable boolean;
begin
  select * into c from private.featured_campaigns where id = p_campaign_id for update;
  if not found or c.state = 'closed' then
    return;
  end if;

  select * into snap from private.featured_live_snapshot(c, p_now);

  -- Natural expiration is terminal and never revives or becomes transferable.
  if snap.effective_state = 'closed' then
    update private.featured_campaigns
      set state = 'closed',
          close_reason = 'expired',
          closed_at = coalesce(c.ends_at, p_now),
          closed_by = null,
          remaining_ms = 0,
          seller_pause_remaining_ms = snap.live_pause_remaining_ms,
          pause_reason = null,
          pause_until = null,
          state_changed_at = coalesce(c.ends_at, p_now),
          transferable = false,
          preserved_remaining_ms = null
      where id = c.id;
    return;
  end if;

  if p_target_state = 'closed' then
    is_transferable := (p_target_reason in ('sold', 'traded') and snap.live_remaining_ms > 0);
    update private.featured_campaigns
      set state = 'closed',
          close_reason = p_target_reason,
          closed_at = p_now,
          closed_by = p_actor,
          remaining_ms = snap.live_remaining_ms,
          seller_pause_remaining_ms = snap.live_pause_remaining_ms,
          pause_reason = null,
          pause_until = null,
          ends_at = p_now,
          state_changed_at = p_now,
          transferable = is_transferable,
          preserved_remaining_ms = case when is_transferable then snap.live_remaining_ms else null end
      where id = c.id;
    return;
  end if;

  -- Idempotent no-op when state, reason, and approved_version are unchanged.
  if c.state = p_target_state
    and c.pause_reason is not distinct from p_target_reason
    and (p_new_approved_version is null or c.approved_version = p_new_approved_version) then
    return;
  end if;

  if p_target_state = 'running' then
    update private.featured_campaigns
      set state = 'running',
          pause_reason = null,
          state_changed_at = p_now,
          remaining_ms = snap.live_remaining_ms,
          seller_pause_remaining_ms = snap.live_pause_remaining_ms,
          pause_until = null,
          ends_at = p_now + (snap.live_remaining_ms * interval '1 millisecond'),
          approved_version = coalesce(p_new_approved_version, c.approved_version)
      where id = c.id;
  elsif p_target_state = 'paused_platform' then
    update private.featured_campaigns
      set state = 'paused_platform',
          pause_reason = p_target_reason,
          state_changed_at = p_now,
          remaining_ms = snap.live_remaining_ms,
          seller_pause_remaining_ms = snap.live_pause_remaining_ms,
          pause_until = null,
          ends_at = null
      where id = c.id;
  elsif p_target_state = 'paused_seller' then
    update private.featured_campaigns
      set state = 'paused_seller',
          pause_reason = p_target_reason,
          state_changed_at = p_now,
          remaining_ms = snap.live_remaining_ms,
          seller_pause_remaining_ms = snap.live_pause_remaining_ms,
          pause_until = case when snap.live_pause_remaining_ms > 0
            then p_now + (snap.live_pause_remaining_ms * interval '1 millisecond')
            else null end,
          ends_at = p_now + ((snap.live_pause_remaining_ms + snap.live_remaining_ms) * interval '1 millisecond')
      where id = c.id;
  end if;
end $$;
revoke all on function private.apply_featured_transition(uuid, timestamptz, text, text, uuid, bigint)
  from public, anon, authenticated, service_role;

-- Authoritative priority evaluation for a listing's open Featured campaign.
create function private.reconcile_featured_listing(
  p_listing_id uuid,
  p_now timestamptz default clock_timestamp(),
  p_inventory_eligible boolean default null
) returns void
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  c private.featured_campaigns;
  l public.listings;
  p public.seller_profiles;
  ct_whatsapp text;
  inv_ok boolean;
begin
  select * into c from private.featured_campaigns
    where listing_id = p_listing_id and state <> 'closed'
    for update;
  if not found then
    return;
  end if;

  select * into l from public.listings where id = p_listing_id;
  if not found then
    return;
  end if;
  select * into p from public.seller_profiles where user_id = l.seller_id;
  select whatsapp_e164 into ct_whatsapp from private.seller_contacts where user_id = l.seller_id;

  -- 1. Terminal events.
  if l.seller_deleted_at is not null then
    perform private.apply_featured_transition(c.id, p_now, 'closed', 'deleted');
    return;
  elsif l.status = 'sold' then
    perform private.apply_featured_transition(c.id, p_now, 'closed', 'sold');
    return;
  elsif l.status = 'traded' then
    perform private.apply_featured_transition(c.id, p_now, 'closed', 'traded');
    return;
  elsif l.status = 'removed' then
    perform private.apply_featured_transition(c.id, p_now, 'closed', 'removed');
    return;
  elsif p.account_status = 'suspended' then
    perform private.apply_featured_transition(c.id, p_now, 'closed', 'suspended');
    return;
  end if;

  -- 2. Platform-controlled pause takes priority while genuinely pending review.
  if l.status = 'pending' then
    perform private.apply_featured_transition(c.id, p_now, 'paused_platform', 'pending_review');
    return;
  end if;

  -- 3. Seller-controlled pauses (single cumulative 168h allowance, never double-counted).
  if l.status = 'rejected' then
    perform private.apply_featured_transition(c.id, p_now, 'paused_seller', 'rejected');
    return;
  elsif l.status = 'draft' then
    perform private.apply_featured_transition(c.id, p_now, 'paused_seller', 'draft');
    return;
  elsif l.status = 'archived' then
    perform private.apply_featured_transition(c.id, p_now, 'paused_seller', 'archived');
    return;
  elsif l.status = 'reserved' then
    perform private.apply_featured_transition(c.id, p_now, 'paused_seller', 'reserved');
    return;
  elsif not p.is_public or p.account_status = 'hidden' then
    perform private.apply_featured_transition(c.id, p_now, 'paused_seller', 'profile_private');
    return;
  elsif not p.public_contact_consent then
    perform private.apply_featured_transition(c.id, p_now, 'paused_seller', 'contact_disabled');
    return;
  elsif ct_whatsapp is null or btrim(ct_whatsapp) = '' then
    perform private.apply_featured_transition(c.id, p_now, 'paused_seller', 'contact_unavailable');
    return;
  end if;

  -- 4. Active listing checks: approval version, product identity, and inventory floor.
  if l.status = 'active' and l.last_approved_content_version = l.content_version then
    if private.featured_identity_changed(c, l) then
      -- Never auto-resume after an unconfirmed substantial product identity replacement.
      perform private.apply_featured_transition(c.id, p_now, 'paused_seller', 'identity_change_unconfirmed');
      return;
    end if;

    inv_ok := coalesce(p_inventory_eligible, private.featured_marketplace_has_inventory());
    if not inv_ok then
      perform private.apply_featured_transition(c.id, p_now, 'paused_platform', 'insufficient_inventory');
      return;
    end if;

    perform private.apply_featured_transition(c.id, p_now, 'running', null, null, l.content_version);
    return;
  end if;

  perform private.apply_featured_transition(c.id, p_now, 'paused_seller', 'draft');
end $$;
revoke all on function private.reconcile_featured_listing(uuid, timestamptz, boolean)
  from public, anon, authenticated, service_role;

-- Lightweight inventory-floor synchronization: exits immediately unless live campaigns exist
-- AND the marketplace-wide visibility count crosses the 5 <-> 6 boundary.
create function private.sync_featured_inventory(p_now timestamptz default clock_timestamp()) returns void
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  prev_ok boolean;
  now_ok boolean;
  rec record;
begin
  if not exists (
    select 1 from private.featured_campaigns where state in ('running', 'paused_platform')
  ) then
    return;
  end if;

  select is_eligible into prev_ok from private.featured_inventory_state where id;
  now_ok := private.featured_marketplace_has_inventory();
  if now_ok = prev_ok then
    return;
  end if;

  select is_eligible into prev_ok from private.featured_inventory_state where id for update;
  now_ok := private.featured_marketplace_has_inventory();
  if now_ok = prev_ok then
    return;
  end if;

  update private.featured_inventory_state set is_eligible = now_ok, changed_at = p_now where id;

  if not now_ok then
    for rec in
      select id from private.featured_campaigns
      where state = 'running'
      order by listing_id
    loop
      perform private.apply_featured_transition(rec.id, p_now, 'paused_platform', 'insufficient_inventory');
    end loop;
  else
    for rec in
      select listing_id from private.featured_campaigns
      where state = 'paused_platform' and pause_reason = 'insufficient_inventory'
      order by listing_id
    loop
      perform private.reconcile_featured_listing(rec.listing_id, p_now, true);
    end loop;
  end if;
end $$;
revoke all on function private.sync_featured_inventory(timestamptz)
  from public, anon, authenticated, service_role;

-- Trigger on listings changes.
create function private.sync_featured() returns trigger
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  changed timestamptz := clock_timestamp();
begin
  if tg_op = 'INSERT' then
    if new.status = 'active' and new.seller_deleted_at is null then
      perform private.sync_featured_inventory(changed);
    end if;
    return new;
  end if;

  if old.status is distinct from new.status
    or old.seller_deleted_at is distinct from new.seller_deleted_at
    or old.last_approved_content_version is distinct from new.last_approved_content_version
    or old.content_version is distinct from new.content_version then
    perform private.reconcile_featured_listing(new.id, changed);
  end if;

  if (old.status = 'active') is distinct from (new.status = 'active')
    or (new.status = 'active' and old.seller_deleted_at is distinct from new.seller_deleted_at) then
    perform private.sync_featured_inventory(changed);
  end if;

  return new;
end $$;
revoke all on function private.sync_featured() from public, anon, authenticated, service_role;
create trigger sync_featured after insert or update on public.listings for each row
  execute function private.sync_featured();

-- Trigger on seller profile visibility, consent, and suspension changes.
create function private.sync_profile_featured() returns trigger
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  changed timestamptz := clock_timestamp();
  rec record;
begin
  for rec in
    select c.listing_id from private.featured_campaigns c
    join public.listings l on l.id = c.listing_id
    where l.seller_id = new.user_id and c.state <> 'closed'
    order by c.listing_id
  loop
    perform private.reconcile_featured_listing(rec.listing_id, changed);
  end loop;

  perform private.sync_featured_inventory(changed);
  return new;
end $$;
revoke all on function private.sync_profile_featured() from public, anon, authenticated, service_role;
create trigger sync_profile_featured after update on public.seller_profiles for each row
  when (
    old.account_status is distinct from new.account_status
    or old.is_public is distinct from new.is_public
    or old.public_contact_consent is distinct from new.public_contact_consent
  )
  execute function private.sync_profile_featured();

-- Trigger on WhatsApp contact availability changes.
create function private.sync_contact_featured() returns trigger
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  changed timestamptz := clock_timestamp();
  target_user uuid := coalesce(new.user_id, old.user_id);
  rec record;
begin
  for rec in
    select c.listing_id from private.featured_campaigns c
    join public.listings l on l.id = c.listing_id
    where l.seller_id = target_user and c.state <> 'closed'
    order by c.listing_id
  loop
    perform private.reconcile_featured_listing(rec.listing_id, changed);
  end loop;

  perform private.sync_featured_inventory(changed);
  return coalesce(new, old);
end $$;
revoke all on function private.sync_contact_featured() from public, anon, authenticated, service_role;
create trigger sync_contact_featured after insert or update or delete on private.seller_contacts for each row
  execute function private.sync_contact_featured();

-- Owner-only Featured status projection for My Ads (returns latest campaign per non-deleted listing).
create function public.my_featured_boosts() returns jsonb
language sql stable security definer set search_path = '' as $$
  with latest as (
    select distinct on (c.listing_id) c
    from private.featured_campaigns c
    join public.listings l on l.id = c.listing_id
    where l.seller_id = (select private.active_viewer_uid())
      and l.seller_deleted_at is null
    order by c.listing_id, c.starts_at desc, c.id desc
  ), settled as (
    select (l.c).listing_id as owned_listing_id, (l.c).pause_reason as stored_pause_reason, s.*
    from latest l
    cross join lateral private.featured_live_snapshot(l.c, statement_timestamp()) s
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', owned_listing_id,
    'state', effective_state,
    'pause_reason', case when effective_state in ('paused_seller', 'paused_platform') then stored_pause_reason else null end,
    'close_reason', effective_close_reason,
    'ends_at', effective_ends_at,
    'pause_until', effective_pause_until,
    'closed_at', effective_closed_at,
    'protected', (effective_state = 'paused_platform') or (effective_state = 'paused_seller' and not pause_exhausted),
    'pause_exhausted', pause_exhausted,
    'minutes', ceil(live_remaining_ms / 60000.0)::integer,
    'remaining_minutes', ceil(live_remaining_ms / 60000.0)::integer,
    'pause_remaining_minutes', ceil(live_pause_remaining_ms / 60000.0)::integer
  )), '[]'::jsonb)
  from settled
$$;
revoke all on function public.my_featured_boosts() from public, anon, service_role;
grant execute on function public.my_featured_boosts() to authenticated;
alter function public.my_featured_boosts() owner to padelhub_feature_reader;

-- Reuse the verified, non-recovery, non-revoked admin-only AAL2 guard from bulk imports.
create function public.admin_featured_state(p_listing uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  campaign private.featured_campaigns;
  latest_campaign private.featured_campaigns;
  snap record;
  config private.featured_intervals;
  ad public.listings;
  observed timestamptz := statement_timestamp();
  hp_count integer := 0;
  cat_count integer := 0;
  other_live integer := 0;
  id_change jsonb := null;
  active_campaign_id uuid := null;
  eff_state text := null;
  eff_pause_reason text := null;
  eff_close_reason text := null;
  eff_ends_at timestamptz := null;
  eff_pause_until timestamptz := null;
  eff_closed_at timestamptz := null;
  eff_protected boolean := null;
  eff_exhausted boolean := false;
  eff_rem_min integer := null;
  eff_pause_rem_min integer := null;
begin
  perform private.admin_bulk_require_caller();
  select * into config from private.featured_intervals order by id desc limit 1;

  if p_listing is not null then
    select * into ad from public.listings where id = p_listing;

    select count(*) into hp_count from (
      select 1 from public.listings l
      where l.status = 'active' and private.featured_visible(l.id)
      limit 18
    ) h;

    if ad.id is not null then
      select count(*) into cat_count from (
        select 1 from public.listings l
        where l.status = 'active' and l.category = ad.category and private.featured_visible(l.id)
        limit 18
      ) ct;

      select count(*) into other_live
      from private.featured_campaigns c
      join public.listings l on l.id = c.listing_id
      where l.seller_id = ad.seller_id
        and c.listing_id <> p_listing
        and c.state <> 'closed'
        and (c.state = 'paused_platform' or c.ends_at > observed);
    end if;

    select * into campaign from private.featured_campaigns
      where listing_id = p_listing and state <> 'closed'
      order by starts_at desc, id desc limit 1;

    if found then
      select * into snap from private.featured_live_snapshot(campaign, observed);
      if snap.effective_state <> 'closed' then
        active_campaign_id := campaign.id;
        eff_state := snap.effective_state;
        eff_pause_reason := campaign.pause_reason;
        eff_ends_at := snap.effective_ends_at;
        eff_pause_until := snap.effective_pause_until;
        eff_protected := (snap.effective_state = 'paused_platform')
          or (snap.effective_state = 'paused_seller' and not snap.pause_exhausted);
        eff_exhausted := snap.pause_exhausted;
        eff_rem_min := ceil(snap.live_remaining_ms / 60000.0)::integer;
        eff_pause_rem_min := ceil(snap.live_pause_remaining_ms / 60000.0)::integer;

        if ad.id is not null and private.featured_identity_changed(campaign, ad) then
          id_change := jsonb_build_object(
            'changed', true,
            'previous', jsonb_build_object(
              'category', campaign.identity_category,
              'brand_slug', campaign.identity_brand_slug,
              'brand_custom', campaign.identity_brand_custom,
              'model', campaign.identity_model
            ),
            'proposed', jsonb_build_object(
              'category', ad.category,
              'brand_slug', ad.brand_slug,
              'brand_custom', ad.brand_custom,
              'model', ad.model
            )
          );
        end if;
      else
        eff_state := 'closed';
        eff_close_reason := 'expired';
        eff_closed_at := snap.effective_closed_at;
        eff_rem_min := 0;
        eff_pause_rem_min := ceil(snap.live_pause_remaining_ms / 60000.0)::integer;
      end if;
    else
      select * into latest_campaign from private.featured_campaigns
        where listing_id = p_listing
        order by starts_at desc, id desc limit 1;
      if found then
        eff_state := 'closed';
        eff_close_reason := latest_campaign.close_reason;
        eff_closed_at := latest_campaign.closed_at;
        eff_rem_min := ceil(latest_campaign.remaining_ms / 60000.0)::integer;
        eff_pause_rem_min := ceil(latest_campaign.seller_pause_remaining_ms / 60000.0)::integer;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'interval', coalesce(config.minutes, 10),
    'revision', coalesce(config.id, 0),
    'campaign', active_campaign_id,
    'state', eff_state,
    'pause_reason', eff_pause_reason,
    'close_reason', eff_close_reason,
    'ends_at', eff_ends_at,
    'pause_until', eff_pause_until,
    'closed_at', eff_closed_at,
    'protected', eff_protected,
    'pause_exhausted', eff_exhausted,
    'remaining_minutes', eff_rem_min,
    'pause_remaining_minutes', eff_pause_rem_min,
    'shared', (other_live > 0),
    'other_running_count', other_live,
    'inventory', case when p_listing is not null then jsonb_build_object(
      'homepage_count', hp_count,
      'category_count', cat_count,
      'homepage_eligible', hp_count >= 6,
      'category_eligible', cat_count >= 6,
      'homepage_only', hp_count >= 6 and cat_count < 6,
      'eligible', hp_count >= 6
    ) else null end,
    'identity_change', id_change
  );
end $$;

create function public.admin_featured_interval(p_minutes integer, p_revision bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  prev_minutes integer;
begin
  lock table private.featured_intervals in share row exclusive mode;
  if p_revision is distinct from coalesce((select max(id) from private.featured_intervals), 0) then
    raise exception 'Interval changed' using errcode = 'PT409';
  end if;
  select coalesce((select minutes from private.featured_intervals order by id desc limit 1), 10) into prev_minutes;
  insert into private.featured_intervals(minutes, actor) values (p_minutes, actor);
  insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, before_state, after_state)
  values (
    actor, 'admin', 'featured.interval', 'settings', 'featured_interval',
    jsonb_build_object('minutes', prev_minutes),
    jsonb_build_object('minutes', p_minutes)
  );
end $$;

-- Zero days revokes only the specified campaign, never a replacement.
create function public.admin_featured_change(p_listing uuid, p_version bigint, p_campaign uuid, p_days integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  ad public.listings;
  existing private.featured_campaigns;
  started timestamptz;
  duration_ms bigint;
begin
  if p_days is null or p_days not in (0, 3, 7) or p_campaign is null then
    raise exception 'Invalid campaign' using errcode = '22023';
  end if;
  -- Serialize grants against suspension, in seller then listing lock order.
  if p_days > 0 then
    perform 1 from public.seller_profiles s join public.listings l on l.seller_id = s.user_id
      where l.id = p_listing for share of s;
  end if;
  select * into ad from public.listings where id = p_listing for update;
  if not found or ad.version is distinct from p_version then
    raise exception 'Listing changed' using errcode = 'PT409';
  end if;
  started := clock_timestamp();

  if p_days = 0 then
    select * into existing from private.featured_campaigns
      where id = p_campaign and listing_id = p_listing and state <> 'closed'
      for update;
    if not found then
      raise exception 'Campaign changed' using errcode = 'PT409';
    end if;
    -- Settle first so an already-expired campaign records natural expiration instead of revocation.
    perform private.apply_featured_transition(existing.id, started, 'closed', 'revoked', actor);
    select * into existing from private.featured_campaigns where id = p_campaign;
    if existing.close_reason <> 'revoked' then
      raise exception 'Campaign changed' using errcode = 'PT409';
    end if;
    insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, before_state, after_state)
    values (
      actor, 'admin', 'featured.revoke', 'listing', p_listing::text,
      jsonb_build_object('campaign_id', existing.id),
      jsonb_build_object('close_reason', 'revoked', 'remaining_ms', existing.remaining_ms)
    );
    return;
  end if;

  if ad.status <> 'active' or ad.seller_deleted_at is not null
    or ad.last_approved_content_version is distinct from ad.content_version
    or not private.featured_visible(p_listing) then
    raise exception 'Not eligible' using errcode = 'PT409';
  end if;

  -- Close any naturally expired open campaign on this listing before idempotency/overlap checks.
  select * into existing from private.featured_campaigns
    where listing_id = p_listing and state <> 'closed'
    for update;
  if found then
    if existing.state <> 'paused_platform' and existing.ends_at <= started then
      perform private.apply_featured_transition(existing.id, started, 'closed', 'expired');
    elsif existing.id = p_campaign and existing.started_by = actor and existing.duration_hours = p_days * 24 then
      return;
    else
      raise exception 'Already featured' using errcode = 'PT409';
    end if;
  end if;

  -- Require at least one qualifying placement surface (homepage >= 6 visible active ads).
  if not private.featured_marketplace_has_inventory() then
    raise exception 'Insufficient inventory' using errcode = 'PT409';
  end if;

  duration_ms := p_days::bigint * 86400000;
  insert into private.featured_campaigns(
    id, listing_id, approved_version,
    identity_category, identity_brand_slug, identity_brand_custom, identity_model,
    identity_confirmed_at, identity_confirmed_by,
    started_by, starts_at, duration_hours, remaining_ms,
    state, state_changed_at, ends_at, original_ends_at
  ) values (
    p_campaign, p_listing, ad.content_version,
    ad.category, ad.brand_slug, ad.brand_custom, ad.model,
    started, actor,
    actor, started, p_days * 24, duration_ms,
    'running', started, started + p_days * interval '24 hours', started + p_days * interval '24 hours'
  );

  update private.featured_inventory_state set is_eligible = true, changed_at = started
    where id and not is_eligible;

  insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, after_state)
  values (
    actor, 'admin', 'featured.start', 'listing', p_listing::text,
    jsonb_build_object('campaign_id', p_campaign, 'days', p_days, 'category', ad.category)
  );
end $$;

-- Atomic listing approval paired with explicit admin decision on a substantial product identity change.
create function public.admin_approve_listing_featured(
  p_listing_id uuid,
  p_expected_listing_version integer,
  p_expected_content_version integer,
  p_expected_profile_version integer,
  p_reviewed_manifest jsonb,
  p_boost_decision text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  approved jsonb;
  c private.featured_campaigns;
  ad public.listings;
  changed timestamptz;
begin
  if p_boost_decision is null or p_boost_decision not in ('keep', 'revoke') then
    raise exception 'Invalid boost decision' using errcode = '22023';
  end if;

  approved := public.admin_approve_listing(
    p_listing_id,
    p_expected_listing_version,
    p_expected_content_version,
    p_expected_profile_version,
    p_reviewed_manifest
  );

  select * into ad from public.listings where id = p_listing_id;
  select * into c from private.featured_campaigns
    where listing_id = p_listing_id and state <> 'closed'
    for update;

  if found then
    changed := clock_timestamp();
    if p_boost_decision = 'keep' then
      update private.featured_campaigns
        set identity_category = ad.category,
            identity_brand_slug = ad.brand_slug,
            identity_brand_custom = ad.brand_custom,
            identity_model = ad.model,
            identity_confirmed_at = changed,
            identity_confirmed_by = actor
        where id = c.id;
      perform private.reconcile_featured_listing(p_listing_id, changed);
      insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, before_state, after_state)
      values (
        actor, 'admin', 'featured.identity_confirmed', 'listing', p_listing_id::text,
        jsonb_build_object('category', c.identity_category, 'brand_slug', c.identity_brand_slug, 'brand_custom', c.identity_brand_custom, 'model', c.identity_model),
        jsonb_build_object('category', ad.category, 'brand_slug', ad.brand_slug, 'brand_custom', ad.brand_custom, 'model', ad.model, 'campaign_id', c.id)
      );
    else
      perform private.apply_featured_transition(c.id, changed, 'closed', 'identity_replaced', actor);
      insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, before_state, after_state)
      values (
        actor, 'admin', 'featured.identity_revoked', 'listing', p_listing_id::text,
        jsonb_build_object('category', c.identity_category, 'brand_slug', c.identity_brand_slug, 'brand_custom', c.identity_brand_custom, 'model', c.identity_model),
        jsonb_build_object('category', ad.category, 'brand_slug', ad.brand_slug, 'brand_custom', ad.brand_custom, 'model', ad.model, 'campaign_id', c.id, 'close_reason', 'identity_replaced')
      );
    end if;
  end if;

  return approved;
end $$;

-- Explicit admin resolution for a boost held in identity_change_unconfirmed after approval.
create function public.admin_featured_identity_decide(
  p_listing uuid,
  p_version bigint,
  p_campaign uuid,
  p_decision text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  ad public.listings;
  c private.featured_campaigns;
  changed timestamptz;
begin
  if p_decision is null or p_decision not in ('keep', 'revoke') or p_campaign is null then
    raise exception 'Invalid boost decision' using errcode = '22023';
  end if;

  perform 1 from public.seller_profiles s join public.listings l on l.seller_id = s.user_id
    where l.id = p_listing for share of s;
  select * into ad from public.listings where id = p_listing for update;
  if not found or ad.version is distinct from p_version then
    raise exception 'Listing changed' using errcode = 'PT409';
  end if;

  select * into c from private.featured_campaigns
    where id = p_campaign and listing_id = p_listing and state <> 'closed'
    for update;
  if not found then
    raise exception 'Campaign changed' using errcode = 'PT409';
  end if;

  changed := clock_timestamp();
  if p_decision = 'keep' then
    update private.featured_campaigns
      set identity_category = ad.category,
          identity_brand_slug = ad.brand_slug,
          identity_brand_custom = ad.brand_custom,
          identity_model = ad.model,
          identity_confirmed_at = changed,
          identity_confirmed_by = actor
      where id = c.id;
    perform private.reconcile_featured_listing(p_listing, changed);
    insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, before_state, after_state)
    values (
      actor, 'admin', 'featured.identity_confirmed', 'listing', p_listing::text,
      jsonb_build_object('category', c.identity_category, 'brand_slug', c.identity_brand_slug, 'brand_custom', c.identity_brand_custom, 'model', c.identity_model),
      jsonb_build_object('category', ad.category, 'brand_slug', ad.brand_slug, 'brand_custom', ad.brand_custom, 'model', ad.model, 'campaign_id', c.id)
    );
  else
    perform private.apply_featured_transition(c.id, changed, 'closed', 'identity_replaced', actor);
    insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, before_state, after_state)
    values (
      actor, 'admin', 'featured.identity_revoked', 'listing', p_listing::text,
      jsonb_build_object('category', c.identity_category, 'brand_slug', c.identity_brand_slug, 'brand_custom', c.identity_brand_custom, 'model', c.identity_model),
      jsonb_build_object('category', ad.category, 'brand_slug', ad.brand_slug, 'brand_custom', ad.brand_custom, 'model', ad.model, 'campaign_id', c.id, 'close_reason', 'identity_replaced')
    );
  end if;
end $$;

revoke all on function
  public.admin_featured_state(uuid),
  public.admin_featured_interval(integer, bigint),
  public.admin_featured_change(uuid, bigint, uuid, integer),
  public.admin_approve_listing_featured(uuid, integer, integer, integer, jsonb, text),
  public.admin_featured_identity_decide(uuid, bigint, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function
  public.admin_featured_state(uuid),
  public.admin_featured_interval(integer, bigint),
  public.admin_featured_change(uuid, bigint, uuid, integer),
  public.admin_approve_listing_featured(uuid, integer, integer, integer, jsonb, text),
  public.admin_featured_identity_decide(uuid, bigint, uuid, text)
  to authenticated;

-- Only default browse uses this endpoint. Text/price searches retain their exact order.
create function public.browse_featured_listings(
  p_category text default '', p_governorate text default '', p_zone text default '',
  p_brand text default '', p_condition text default '', p_offer text default '',
  p_min integer default null, p_max integer default null, p_shoe_size numeric default null,
  p_page integer default 1, p_snapshot bigint default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  normalized_category text := case when p_category = 'bags' then 'accessories' else p_category end;
  normalized_zone text := coalesce(p_zone, '');
  observed timestamptz := statement_timestamp();
  stamp bigint := ceil(extract(epoch from observed) * 1000)::bigint;
  anchor timestamptz;
  turn bigint;
  result jsonb;
begin
  if p_snapshot between stamp - 1800000 and stamp then stamp := p_snapshot; end if;
  anchor := to_timestamp(stamp / 1000.0);
  turn := floor(extract(epoch from anchor) / (60 * coalesce((
    select minutes from private.featured_intervals where changed_at <= anchor order by id desc limit 1
  ), 10)))::bigint;
  if p_shoe_size is not null and (p_shoe_size < 20 or p_shoe_size > 55 or mod(p_shoe_size, 0.5) <> 0) then
    raise exception 'Invalid shoe size' using errcode = '22023';
  end if;
  if normalized_zone <> '' and normalized_zone not in (
    'new_cairo', 'rehab', 'maadi', 'heliopolis', 'nasr_city', 'zamalek', 'mokattam', 'madinaty_shorouk',
    'sheikh_zayed', 'october', 'mohandessin_dokki', 'haram_faisal', 'alexandria_center', 'smouha', 'other'
  ) then
    raise exception 'Invalid zone' using errcode = '22023';
  end if;
  if p_page is null
    or p_page < 1
    or p_page > 10000
    or p_offer not in ('', 'sale', 'swap', 'both')
    or p_min < 0
    or p_max > 500000
    or p_max < p_min
    or normalized_category is null
    or normalized_category not in ('', 'rackets', 'balls', 'shoes', 'accessories')
    or p_condition not in ('', 'new', 'used')
    then
    raise exception 'Invalid search' using errcode = '22023';
  end if;

  with matches as materialized (
    select l.id, l.seller_id, l.content_version, l.published_at
    from public.listings l
    where l.status = 'active'
      and private.market_visible(l.id)
      and (p_shoe_size is null or (l.category = 'shoes' and l.shoe_size_eu = p_shoe_size))
      and (normalized_category = '' or l.category = normalized_category)
      and (p_governorate = '' or l.governorate_slug = p_governorate)
      and (normalized_zone = '' or l.zone_slug = normalized_zone)
      and (p_brand = '' or l.brand_slug = p_brand)
      and (p_condition = '' or l.condition = p_condition)
      and (p_offer = '' or l.offer_type = p_offer or (p_offer = 'swap' and l.offer_type = 'both'))
      and (p_min is null or l.price_egp >= p_min)
      and (p_max is null or l.price_egp <= p_max)
  ), candidates as (
    select m.id, m.seller_id,
      row_number() over (partition by m.seller_id order by c.starts_at, c.id) - 1 as ad_index,
      count(*) over (partition by m.seller_id) as ad_count
    from matches m join private.featured_campaigns c on c.listing_id = m.id
    where c.state = 'running'
      and c.starts_at <= anchor
      and observed < c.ends_at
      and c.approved_version = m.content_version
  ), sellers as (
    select seller_id, row_number() over (order by md5(seller_id::text), seller_id) - 1 as seller_index,
      count(*) over () as seller_count
    from (select distinct seller_id from candidates) pool
  ), rotation as (
    select c.id, mod(s.seller_index + s.seller_count - mod(turn, s.seller_count), s.seller_count) as slot
    from candidates c join sellers s using (seller_id)
    where c.ad_index = mod(turn / s.seller_count, c.ad_count)
  ), winners as (
    select * from rotation where slot < least(3, (select count(*) from matches) / 6)
  ), paged as (
    select m.id, w.slot, m.published_at from matches m left join winners w using (id)
    order by w.slot nulls last, m.published_at desc nulls last, m.id
    limit 24 offset ((p_page - 1) * 24)
  )
  select jsonb_build_object(
    'total', (select count(*) from matches),
    'snapshot', stamp,
    'featured_count', count(slot),
    'items', coalesce(jsonb_agg(private.market_item(id) order by slot nulls last, published_at desc nulls last, id), '[]'::jsonb)
  )
  into result from paged;
  return result;
end $$;

revoke all on function public.browse_featured_listings(text, text, text, text, text, text, integer, integer, numeric, integer, bigint)
  from public, service_role;
grant execute on function public.browse_featured_listings(text, text, text, text, text, text, integer, integer, numeric, integer, bigint)
  to anon, authenticated;
alter function public.browse_featured_listings(text, text, text, text, text, text, integer, integer, numeric, integer, bigint)
  owner to padelhub_feature_reader;
revoke create on schema private, public from padelhub_feature_reader;

notify pgrst, 'reload schema';
commit;
