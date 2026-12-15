-- Raketna Featured Ads Agent A Hardening (A02-A10).
-- Forward migration on top of 20261215130000_featured_pilot.sql and 20261215180000_featured_credits_and_transfers.sql.
--
-- CANONICAL LOCK ORDERING (Agent B handoff contract — never invert):
--   1. auth.users                     (via private.require_mutable_account, owner RPCs only)
--   2. public.platform_settings       (FOR SHARE, approval/quota paths only)
--   3. public.seller_profiles         (ordered by user_id)
--   4. public.listings                (ordered by id)
--   5. private.featured_credits       (ordered by id)
--   6. private.featured_inventory_state (id = true FOR UPDATE — serializes 5 <-> 6 threshold & runtime switch)
--   7. private.featured_runtime_state (id = true FOR UPDATE — only under step 6)
--   8. private.featured_campaigns     (ordered by listing_id, id)
--
-- No cron jobs, no background writes from reads, no deletion of campaign history or media.
begin;
set local lock_timeout = '3s';

-- 1. Authoritative database-enforced operating switch (A06) and outage window history (A09).
-- Rollout starts disabled by default; enable explicitly via public.admin_featured_set_enabled(true, reason).
create table private.featured_outage_windows (
  id bigint generated always as identity primary key,
  started_at timestamptz not null,
  ended_at timestamptz,
  started_by uuid not null,
  ended_by uuid,
  start_reason text not null check (length(btrim(start_reason)) between 3 and 500),
  end_reason text check (end_reason is null or length(btrim(end_reason)) between 3 and 500),
  affected_campaigns integer not null default 0 check (affected_campaigns >= 0),
  affected_transfers integer not null default 0 check (affected_transfers >= 0)
);

create table private.featured_runtime_state (
  id boolean primary key default true check (id),
  is_enabled boolean not null default false,
  revision bigint not null default 0,
  active_outage_id bigint references private.featured_outage_windows(id) on delete set null,
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  reason text
);
insert into private.featured_runtime_state(id, is_enabled, reason)
values (true, false, 'Rollout on hold pending verification');

alter table private.featured_outage_windows enable row level security;
alter table private.featured_outage_windows force row level security;
alter table private.featured_runtime_state enable row level security;
alter table private.featured_runtime_state force row level security;

revoke all on private.featured_outage_windows, private.featured_runtime_state
  from public, anon, authenticated, service_role;
grant select on private.featured_outage_windows, private.featured_runtime_state
  to padelhub_feature_reader;

create policy featured_outage_read on private.featured_outage_windows
  for select to padelhub_feature_reader using (true);
create policy featured_outage_manage on private.featured_outage_windows
  to postgres using (true) with check (true);
create policy featured_runtime_read on private.featured_runtime_state
  for select to padelhub_feature_reader using (true);
create policy featured_runtime_manage on private.featured_runtime_state
  to postgres using (true) with check (true);

-- 2. Extend private.featured_campaigns with platform_disabled pause reason, outage transfer protection,
--    and snapshotted identity_media_ids for B06 photo comparison (no media duplication).
alter table private.featured_campaigns
  add column outage_paused_at timestamptz,
  add column outage_extended_ms bigint not null default 0 check (outage_extended_ms >= 0),
  add column identity_media_ids uuid[] not null default array[]::uuid[];

do $$
declare
  con_name text;
begin
  select c.conname into con_name
  from pg_constraint c
  where c.conrelid = 'private.featured_campaigns'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%pause_reason%'
    and pg_get_constraintdef(c.oid) like '%pending_review%'
  limit 1;
  if con_name is not null then
    execute format('alter table private.featured_campaigns drop constraint %I', con_name);
  end if;
end $$;

alter table private.featured_campaigns
  add constraint featured_campaigns_pause_reason_check
    check (pause_reason in (
      'pending_review',
      'rejected',
      'draft',
      'archived',
      'reserved',
      'profile_private',
      'contact_disabled',
      'contact_unavailable',
      'insufficient_inventory',
      'identity_change_unconfirmed',
      'platform_disabled'
    ));

-- Helper to capture current attached listing photo IDs in display order.
create function private.featured_listing_media_ids(p_listing_id uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.media_id order by m.sort_order, m.media_id), array[]::uuid[])
  from public.listing_media m
  where m.listing_id = p_listing_id
$$;
revoke all on function private.featured_listing_media_ids(uuid)
  from public, anon, authenticated, service_role;

-- Helper to check authoritative DB operating switch.
grant create on schema private to padelhub_feature_reader;
create function private.featured_is_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select is_enabled from private.featured_runtime_state where id), false)
$$;
revoke all on function private.featured_is_enabled()
  from public, anon, authenticated, service_role;
alter function private.featured_is_enabled() owner to padelhub_feature_reader;
set local role padelhub_feature_reader;
grant execute on function private.featured_is_enabled() to postgres;
reset role;
revoke create on schema private from padelhub_feature_reader;

-- Helper to invalidate pending transfer offers on a listing whenever a disqualifying event occurs (A05).
create function private.invalidate_featured_transfers_for_listing(p_listing_id uuid) returns void
language sql security definer set search_path = '' as $$
  update private.featured_campaigns
    set transferable = false,
        transfer_deadline = null,
        preserved_remaining_ms = null,
        outage_paused_at = null
  where listing_id = p_listing_id
    and transferable = true
$$;
revoke all on function private.invalidate_featured_transfers_for_listing(uuid)
  from public, anon, authenticated, service_role;

-- 3. Hardened reconcile_featured_listing (respects runtime switch, inventory floor, identity hold, terminal events).
create or replace function private.reconcile_featured_listing(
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
  runtime_ok boolean;
begin
  -- Visibility writers serialize with the first uncommitted grant and the switch.
  perform 1 from private.featured_inventory_state where id for update;
  select * into c from private.featured_campaigns
    where listing_id = p_listing_id and state <> 'closed'
    for update;
  if not found then
    return;
  end if;

  p_now := clock_timestamp();
  select * into l from public.listings where id = p_listing_id;
  if not found then
    return;
  end if;
  select * into p from public.seller_profiles where user_id = l.seller_id;
  select whatsapp_e164 into ct_whatsapp from private.seller_contacts where user_id = l.seller_id;

  -- 1. Terminal events always execute even while platform switch is disabled.
  if l.seller_deleted_at is not null then
    perform private.apply_featured_transition(c.id, p_now, 'closed', 'deleted');
    return;
  elsif l.status = 'sold' then
    perform private.apply_featured_transition(c.id, p_now, 'closed', 'sold');
    -- If platform is currently disabled, immediately freeze the new transfer deadline as well (A09).
    if not private.featured_is_enabled() then
      update private.featured_campaigns
        set outage_paused_at = p_now
      where id = c.id and transferable = true and outage_paused_at is null;
    end if;
    return;
  elsif l.status = 'traded' then
    perform private.apply_featured_transition(c.id, p_now, 'closed', 'traded');
    if not private.featured_is_enabled() then
      update private.featured_campaigns
        set outage_paused_at = p_now
      where id = c.id and transferable = true and outage_paused_at is null;
    end if;
    return;
  elsif l.status = 'removed' then
    perform private.apply_featured_transition(c.id, p_now, 'closed', 'removed');
    return;
  elsif p.account_status = 'suspended' then
    perform private.apply_featured_transition(c.id, p_now, 'closed', 'suspended');
    return;
  end if;

  -- 2. Pending admin review takes priority while genuinely pending.
  if l.status = 'pending' then
    perform private.apply_featured_transition(c.id, p_now, 'paused_platform', 'pending_review');
    return;
  end if;

  -- 3. Platform emergency shutdown protects remaining time & seller pause allowance (A06/A09).
  runtime_ok := private.featured_is_enabled();
  if not runtime_ok then
    perform private.apply_featured_transition(c.id, p_now, 'paused_platform', 'platform_disabled');
    return;
  end if;

  -- 4. Seller-controlled pauses (single cumulative 168h allowance).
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

  -- 5. Active listing checks: full market visibility (including moderation & ready media), identity, inventory floor.
  if l.status = 'active'
    and l.last_approved_content_version = l.content_version
    and private.featured_visible(l.id) then
    if private.featured_identity_changed(c, l) then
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

-- 4. Serialized inventory-floor synchronization (A02, A03, A04).
-- Always acquires featured_inventory_state FOR UPDATE before counting so concurrent 7 -> 6 -> 5
-- or 4 -> 5 -> 6 transitions cannot miss a threshold crossing.
drop function if exists private.sync_featured_inventory(timestamptz);
create function private.sync_featured_inventory(p_now timestamptz default null) returns boolean
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  prev_ok boolean;
  now_ok boolean;
  eff_now timestamptz;
  rec record;
begin
  -- Serialize threshold evaluation across all concurrent visibility mutations.
  select is_eligible into prev_ok from private.featured_inventory_state where id for update;
  eff_now := clock_timestamp();
  now_ok := private.featured_marketplace_has_inventory();

  if now_ok is distinct from prev_ok then
    update private.featured_inventory_state set is_eligible = now_ok, changed_at = eff_now where id;
  end if;

  if not private.featured_is_enabled() then
    return now_ok;
  end if;

  if not now_ok then
    for rec in
      select id from private.featured_campaigns
      where state = 'running'
      order by listing_id, id
    loop
      perform private.apply_featured_transition(rec.id, eff_now, 'paused_platform', 'insufficient_inventory');
    end loop;
  else
    for rec in
      select listing_id from private.featured_campaigns
      where state = 'paused_platform' and pause_reason = 'insufficient_inventory'
      order by listing_id, id
    loop
      perform private.reconcile_featured_listing(rec.listing_id, eff_now, true);
    end loop;
  end if;

  return now_ok;
end $$;
revoke all on function private.sync_featured_inventory(timestamptz)
  from public, anon, authenticated, service_role;

-- 5. Hardened triggers across listings, moderation state, media assets, profiles, and contacts (A02-A05).
create or replace function private.sync_featured() returns trigger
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

  if old.status is not distinct from new.status
    and old.seller_deleted_at is not distinct from new.seller_deleted_at
    and old.last_approved_content_version is not distinct from new.last_approved_content_version
    and old.content_version is not distinct from new.content_version then
    return new;
  end if;
  perform 1 from private.featured_inventory_state where id for update;
  -- A05: Any deletion, removal, or return away from sold/traded (e.g. relist/reopen) invalidates pending transfer rights.
  if new.seller_deleted_at is not null
    or (old.status in ('sold', 'traded') and new.status is distinct from old.status)
    or new.status = 'removed' then
    perform private.invalidate_featured_transfers_for_listing(new.id);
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

-- A03: Reconcile AFTER final moderation record write (normal approval, edited-content reapproval, bulk approval).
create function private.sync_moderation_featured() returns trigger
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  changed timestamptz := clock_timestamp();
begin
  perform private.reconcile_featured_listing(new.listing_id, changed);
  perform private.sync_featured_inventory(changed);
  return new;
end $$;
revoke all on function private.sync_moderation_featured() from public, anon, authenticated, service_role;
create trigger sync_moderation_featured after insert or update on private.listing_moderation_state
  for each row execute function private.sync_moderation_featured();

-- A04: Reconcile when attached media transitions to/from 'ready'.
create function private.sync_media_featured() returns trigger
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  changed timestamptz := clock_timestamp();
  rec record;
begin
  for rec in
    select distinct m.listing_id from public.listing_media m
    where m.media_id = new.id
    order by m.listing_id
  loop
    perform private.reconcile_featured_listing(rec.listing_id, changed);
  end loop;
  perform private.sync_featured_inventory(changed);
  return new;
end $$;
revoke all on function private.sync_media_featured() from public, anon, authenticated, service_role;
create trigger sync_media_featured after update on public.media_assets for each row
  when ((old.status = 'ready') is distinct from (new.status = 'ready'))
  execute function private.sync_media_featured();

-- 6. Database-enforced operating switch RPC (A06 & A09).
create function public.admin_featured_set_enabled(p_enabled boolean, p_reason text, p_expected_revision bigint default null) returns jsonb
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  v_reason text := btrim(coalesce(p_reason, ''));
  rt private.featured_runtime_state;
  now_ts timestamptz;
  v_outage_id bigint;
  v_camp_count integer := 0;
  v_xfer_count integer := 0;
  inv_ok boolean;
  rec record;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Featured runtime switch requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  if p_enabled is null or length(v_reason) < 3 or length(v_reason) > 500 then
    raise exception 'Administrative reason required' using errcode = '22023';
  end if;

  -- Lock order: featured_inventory_state -> featured_runtime_state -> featured_campaigns (ordered by listing_id, id).
  perform 1 from private.featured_inventory_state where id for update;
  select * into rt from private.featured_runtime_state where id for update;
  now_ts := clock_timestamp();

  -- Idempotent no-op on repeat toggle (prevents duplicate compensation or resurrection).
  if rt.is_enabled = p_enabled then
    return jsonb_build_object(
      'is_enabled', rt.is_enabled,
      'active_outage_id', rt.active_outage_id,
      'changed', false,
      'affected_campaigns', 0,
      'affected_transfers', 0
    );
  end if;

  -- Reject stale settings pages after a complete off/on cycle.
  if p_expected_revision is not null and rt.revision <> p_expected_revision then
    raise exception 'Featured settings changed' using errcode = 'PT409';
  end if;

  -- Settle the outage boundary after waiting for in-flight extensions.
  perform 1 from private.featured_campaigns
    where state <> 'closed' or transferable order by listing_id, id for update;
  now_ts := clock_timestamp();
  if not p_enabled then
    insert into private.featured_outage_windows(started_at, started_by, start_reason)
    values (now_ts, actor, v_reason)
    returning id into v_outage_id;

    update private.featured_runtime_state
      set is_enabled = false,
          revision = revision + 1,
          active_outage_id = v_outage_id,
          updated_at = now_ts,
          updated_by = actor,
          reason = v_reason
      where id;

    -- Freeze running and seller-paused campaigns (preserving any existing platform pause reason).
    for rec in
      select id from private.featured_campaigns
      where state in ('running', 'paused_seller')
      order by listing_id, id
    loop
      perform private.apply_featured_transition(rec.id, now_ts, 'paused_platform', 'platform_disabled');
      v_camp_count := v_camp_count + 1;
    end loop;

    -- Freeze pending transfer deadlines cleanly.
    with frozen as (
      update private.featured_campaigns
        set outage_paused_at = now_ts
      where state = 'closed'
        and transferable = true
        and not transfer_used
        and transfer_deadline is not null
        and transfer_deadline > now_ts
        and outage_paused_at is null
      returning id
    )
    select count(*) into v_xfer_count from frozen;

    update private.featured_outage_windows
      set affected_campaigns = v_camp_count,
          affected_transfers = v_xfer_count
      where id = v_outage_id;

    insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, before_state, after_state, reason)
    values (
      actor, 'admin', 'featured.runtime_disabled', 'settings', 'featured_runtime',
      jsonb_build_object('is_enabled', true),
      jsonb_build_object('is_enabled', false, 'outage_id', v_outage_id, 'affected_campaigns', v_camp_count, 'affected_transfers', v_xfer_count),
      v_reason
    );

    return jsonb_build_object(
      'is_enabled', false,
      'active_outage_id', v_outage_id,
      'changed', true,
      'affected_campaigns', v_camp_count,
      'affected_transfers', v_xfer_count
    );
  else
    v_outage_id := rt.active_outage_id;

    if v_outage_id is not null then
      update private.featured_outage_windows
        set ended_at = now_ts,
            ended_by = actor,
            end_reason = v_reason
        where id = v_outage_id and ended_at is null;
    end if;

    update private.featured_runtime_state
      set is_enabled = true,
          revision = revision + 1,
          active_outage_id = null,
          updated_at = now_ts,
          updated_by = actor,
          reason = v_reason
      where id;

    -- Extend pending transfer deadlines by the exact outage duration once (never resurrect expired transfers).
    with restored as (
      update private.featured_campaigns
        set transfer_deadline = transfer_deadline + (greatest(0, trunc(extract(epoch from (now_ts - outage_paused_at)) * 1000)::bigint) * interval '1 millisecond'),
            outage_extended_ms = outage_extended_ms + greatest(0, trunc(extract(epoch from (now_ts - outage_paused_at)) * 1000)::bigint),
            outage_paused_at = null
      where state = 'closed'
        and transferable = true
        and not transfer_used
        and outage_paused_at is not null
      returning id
    )
    select count(*) into v_xfer_count from restored;

    inv_ok := private.sync_featured_inventory(now_ts);

    for rec in
      select listing_id from private.featured_campaigns
      where state = 'paused_platform' and pause_reason = 'platform_disabled'
      order by listing_id, id
    loop
      perform private.reconcile_featured_listing(rec.listing_id, now_ts, inv_ok);
      v_camp_count := v_camp_count + 1;
    end loop;

    insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, before_state, after_state, reason)
    values (
      actor, 'admin', 'featured.runtime_enabled', 'settings', 'featured_runtime',
      jsonb_build_object('is_enabled', false, 'outage_id', v_outage_id),
      jsonb_build_object('is_enabled', true, 'resumed_campaigns', v_camp_count, 'restored_transfers', v_xfer_count),
      v_reason
    );

    return jsonb_build_object(
      'is_enabled', true,
      'active_outage_id', null,
      'changed', true,
      'affected_campaigns', v_camp_count,
      'affected_transfers', v_xfer_count
    );
  end if;
end $$;
revoke all on function public.admin_featured_set_enabled(boolean, text, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_featured_set_enabled(boolean, text, bigint) to authenticated;

-- 7. Harden browse_featured_listings: suppress Featured ranking when DB switch is disabled (A06).
grant create on schema public to padelhub_feature_reader;
set local role padelhub_feature_reader;
create or replace function public.browse_featured_listings(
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
  runtime_enabled boolean := private.featured_is_enabled();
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
    where runtime_enabled
      and c.state = 'running'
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

-- 8. Harden my_featured_boosts() so invalid/deleted/relisted transfer sources are never surfaced (A05/A09).
create or replace function public.my_featured_boosts() returns jsonb
language sql stable security definer set search_path = '' as $$
  with latest as (
    select distinct on (c.listing_id) c, l.status as listing_status, l.seller_deleted_at,
      p.account_status as seller_account_status, p.account_type as seller_account_type
    from private.featured_campaigns c
    join public.listings l on l.id = c.listing_id
    join public.seller_profiles p on p.user_id = l.seller_id
    where l.seller_id = (select private.active_viewer_uid())
      and l.seller_deleted_at is null
    order by c.listing_id, c.starts_at desc, c.id desc
  ), settled as (
    select
      (l.c).id as campaign_id,
      (l.c).listing_id as owned_listing_id,
      (l.c).pause_reason as stored_pause_reason,
      (l.c).source as campaign_source,
      (l.c).transferable as stored_transferable,
      (l.c).transfer_deadline as stored_transfer_deadline,
      (l.c).outage_paused_at as stored_outage_paused_at,
      (l.c).transfer_used as stored_transfer_used,
      (l.c).transferred_from_campaign_id as stored_from_id,
      (l.c).transferred_to_campaign_id as stored_to_id,
      (l.c).close_reason as stored_close_reason,
      l.listing_status,
      l.seller_deleted_at,
      l.seller_account_status,
      l.seller_account_type,
      s.*
    from latest l
    cross join lateral private.featured_live_snapshot(l.c, statement_timestamp()) s
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', owned_listing_id,
    'campaign_id', campaign_id,
    'source', campaign_source,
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
    'pause_remaining_minutes', ceil(live_pause_remaining_ms / 60000.0)::integer,
    'transferable', (
      stored_transferable
      and not stored_transfer_used
      and seller_deleted_at is null
      and listing_status in ('sold', 'traded')
      and listing_status = stored_close_reason
      and seller_account_status = 'active'
      and seller_account_type = 'business'
      and stored_transfer_deadline is not null
      and (stored_outage_paused_at is not null or stored_transfer_deadline > statement_timestamp())
    ),
    'transfer_deadline', case
      when stored_transferable and not stored_transfer_used and seller_deleted_at is null
        and listing_status in ('sold', 'traded') and listing_status = stored_close_reason
        and seller_account_status = 'active' and seller_account_type = 'business'
        and stored_transfer_deadline is not null
        and (stored_outage_paused_at is not null or stored_transfer_deadline > statement_timestamp())
      then stored_transfer_deadline else null end,
    'transfer_remaining_minutes', case
      when stored_transferable and not stored_transfer_used and seller_deleted_at is null
        and listing_status in ('sold', 'traded') and listing_status = stored_close_reason
        and seller_account_status = 'active' and seller_account_type = 'business'
        and stored_transfer_deadline is not null
        and (stored_outage_paused_at is not null or stored_transfer_deadline > statement_timestamp())
      then ceil(extract(epoch from (stored_transfer_deadline - coalesce(stored_outage_paused_at, statement_timestamp()))) / 60.0)::integer
      else 0 end,
    'transfer_used', stored_transfer_used,
    'transferred_from_campaign_id', stored_from_id,
    'transferred_to_campaign_id', stored_to_id
  )), '[]'::jsonb)
  from settled
$$;
reset role;
revoke create on schema public from padelhub_feature_reader;
revoke all on function public.browse_featured_listings(text, text, text, text, text, text, integer, integer, numeric, integer, bigint)
  from public, service_role;
grant execute on function public.browse_featured_listings(text, text, text, text, text, text, integer, integer, numeric, integer, bigint)
  to anon, authenticated;
revoke all on function public.my_featured_boosts() from public, anon, service_role;
grant execute on function public.my_featured_boosts() to authenticated;

-- 9. Harden my_featured_dashboard() to exclude invalid/deleted/relisted transfer sources, expose runtime_enabled & conversion hold.
create or replace function public.my_featured_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' set timezone = 'UTC' as $$
declare
  viewer uuid := private.active_viewer_uid();
  observed timestamptz := statement_timestamp();
  runtime_enabled boolean := private.featured_is_enabled();
  prof public.seller_profiles;
  has_pending_del boolean := false;
  has_whatsapp boolean := false;
  hp_count integer := 0;
  cat_counts jsonb := '{}'::jsonb;
  credits_json jsonb := '[]'::jsonb;
  avail_3d integer := 0;
  avail_7d integer := 0;
  running_count integer := 0;
  paused_count integer := 0;
  transfers_json jsonb := '[]'::jsonb;
  campaigns_json jsonb := '[]'::jsonb;
  conversion_hold_transfers integer := 0;
begin
  if viewer is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into prof from public.seller_profiles where user_id = viewer;
  if not found then
    return jsonb_build_object(
      'runtime_enabled', runtime_enabled,
      'eligible_business', false,
      'profile_ready', false,
      'account_conversion_hold', false,
      'available_3d', 0,
      'available_7d', 0,
      'running_count', 0,
      'paused_count', 0,
      'credits', '[]'::jsonb,
      'transfers', '[]'::jsonb,
      'campaigns', '[]'::jsonb,
      'inventory', jsonb_build_object('homepage_count', 0, 'homepage_eligible', false, 'category_counts', '{}'::jsonb)
    );
  end if;

  select exists(
    select 1 from private.account_deletion_requests
    where user_id = viewer and status = 'pending'
  ) into has_pending_del;

  select exists(
    select 1 from private.seller_contacts
    where user_id = viewer and whatsapp_e164 is not null and btrim(whatsapp_e164) <> ''
  ) into has_whatsapp;

  select count(*) into hp_count from (
    select 1 from public.listings l
    where l.status = 'active' and private.featured_visible(l.id)
    limit 18
  ) h;

  select coalesce(jsonb_object_agg(cat, cnt), '{}'::jsonb) into cat_counts
  from (
    select cats.cat, (
      select count(*) from (
        select 1 from public.listings l
        where l.status = 'active' and l.category = cats.cat and private.featured_visible(l.id)
        limit 18
      ) c
    ) as cnt
    from unnest(array['rackets', 'balls', 'shoes', 'accessories']) as cats(cat)
  ) t;

  with cr as (
    select
      fc.id,
      fc.source,
      fc.duration_hours,
      fc.entitlement_period,
      fc.issued_at,
      fc.expires_at,
      fc.redeemed_at,
      fc.redeemed_campaign_id,
      case
        when fc.status = 'available' and fc.expires_at is not null and fc.expires_at <= observed then 'expired'
        else fc.status
      end as effective_status
    from private.featured_credits fc
    where fc.owner_user_id = viewer
    order by
      case when fc.status = 'available' and (fc.expires_at is null or fc.expires_at > observed) then 0 else 1 end,
      fc.expires_at asc nulls last,
      fc.issued_at asc
    limit 60
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', id,
      'source', source,
      'duration_hours', duration_hours,
      'status', effective_status,
      'entitlement_period', entitlement_period,
      'issued_at', issued_at,
      'expires_at', expires_at,
      'redeemed_at', redeemed_at,
      'redeemed_campaign_id', redeemed_campaign_id
    )), '[]'::jsonb),
    count(*) filter (where effective_status = 'available' and duration_hours = 72),
    count(*) filter (where effective_status = 'available' and duration_hours = 168)
  into credits_json, avail_3d, avail_7d
  from cr;

  with owned as (
    select
      c.id as campaign_id,
      c.listing_id,
      l.title as listing_title,
      l.category as listing_category,
      l.status as listing_status,
      l.seller_deleted_at,
      c.source,
      c.duration_hours,
      c.pause_reason,
      c.close_reason as stored_close_reason,
      c.transferable,
      c.transfer_deadline,
      c.outage_paused_at,
      c.transfer_used,
      c.transferred_from_campaign_id,
      c.transferred_to_campaign_id,
      c.starts_at,
      s.*
    from private.featured_campaigns c
    join public.listings l on l.id = c.listing_id
    cross join lateral private.featured_live_snapshot(c, observed) s
    where l.seller_id = viewer
      and (
        c.state <> 'closed'
        or (
          c.transferable and not c.transfer_used
          and l.seller_deleted_at is null
          and l.status in ('sold', 'traded')
          and l.status = c.close_reason
          and c.transfer_deadline is not null
          and (c.outage_paused_at is not null or c.transfer_deadline > observed)
        )
      )
    order by c.starts_at desc, c.id desc
    limit 60
  )
  select
    count(*) filter (where effective_state = 'running'),
    count(*) filter (where effective_state in ('paused_seller', 'paused_platform')),
    count(*) filter (
      where transferable and not transfer_used and seller_deleted_at is null
        and listing_status in ('sold', 'traded') and listing_status = stored_close_reason
        and transfer_deadline is not null
        and (outage_paused_at is not null or transfer_deadline > observed)
        and prof.account_status = 'active' and not has_pending_del
        and prof.account_type <> 'business'
    ),
    coalesce(jsonb_agg(jsonb_build_object(
      'campaign_id', campaign_id,
      'listing_id', listing_id,
      'listing_title', listing_title,
      'listing_category', listing_category,
      'source', source,
      'duration_hours', duration_hours,
      'close_reason', effective_close_reason,
      'transfer_deadline', transfer_deadline,
      'outage_paused', (outage_paused_at is not null),
      'remaining_minutes', ceil(extract(epoch from (transfer_deadline - coalesce(outage_paused_at, observed))) / 60.0)::integer,
      'pause_remaining_minutes', ceil(live_pause_remaining_ms / 60000.0)::integer
    ) order by transfer_deadline asc) filter (
      where transferable and not transfer_used and seller_deleted_at is null
        and listing_status in ('sold', 'traded') and listing_status = stored_close_reason
        and transfer_deadline is not null
        and (outage_paused_at is not null or transfer_deadline > observed)
        and prof.account_status = 'active' and not has_pending_del
        and prof.account_type = 'business'
    ), '[]'::jsonb),
    coalesce(jsonb_agg(jsonb_build_object(
      'campaign_id', campaign_id,
      'listing_id', listing_id,
      'listing_title', listing_title,
      'listing_category', listing_category,
      'source', source,
      'duration_hours', duration_hours,
      'state', effective_state,
      'pause_reason', case when effective_state in ('paused_seller', 'paused_platform') then pause_reason else null end,
      'ends_at', effective_ends_at,
      'pause_until', effective_pause_until,
      'remaining_minutes', ceil(live_remaining_ms / 60000.0)::integer,
      'pause_remaining_minutes', ceil(live_pause_remaining_ms / 60000.0)::integer,
      'transfer_used', transfer_used
    )) filter (where effective_state <> 'closed'), '[]'::jsonb)
  into running_count, paused_count, conversion_hold_transfers, transfers_json, campaigns_json
  from owned;

  return jsonb_build_object(
    'runtime_enabled', runtime_enabled,
    'eligible_business', (prof.account_type = 'business' and prof.account_status = 'active' and not has_pending_del),
    'profile_ready', (prof.account_status = 'active' and prof.is_public and prof.public_contact_consent and has_whatsapp and not has_pending_del),
    'account_conversion_hold', (conversion_hold_transfers > 0),
    'available_3d', avail_3d,
    'available_7d', avail_7d,
    'running_count', running_count,
    'paused_count', paused_count,
    'credits', credits_json,
    'transfers', transfers_json,
    'campaigns', campaigns_json,
    'inventory', jsonb_build_object(
      'homepage_count', hp_count,
      'homepage_eligible', hp_count >= 6,
      'category_counts', cat_counts
    )
  );
end $$;

-- 10. Harden admin_featured_change: READ COMMITTED, runtime switch check, serialized inventory sync,
--     post-lock timestamp (A07), and identity_media_ids snapshot (A10).
create or replace function public.admin_featured_change(p_listing uuid, p_version bigint, p_campaign uuid, p_days integer)
returns void language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  ad public.listings;
  existing private.featured_campaigns;
  started timestamptz;
  duration_ms bigint;
  inv_ok boolean;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Featured changes require READ COMMITTED isolation' using errcode = '25001';
  end if;
  if p_days is null or p_days not in (0, 3, 7) or p_campaign is null then
    raise exception 'Invalid campaign' using errcode = '22023';
  end if;

  -- Lock order: seller_profiles -> listings -> featured_inventory_state -> featured_campaigns.
  if p_days > 0 then
    perform 1 from public.seller_profiles s join public.listings l on l.seller_id = s.user_id
      where l.id = p_listing for share of s;
  end if;
  select * into ad from public.listings where id = p_listing for update;
  if not found or ad.version is distinct from p_version then
    raise exception 'Listing changed' using errcode = 'PT409';
  end if;

  if p_days = 0 then
    -- Revocation is ALWAYS allowed even when the DB operating switch is disabled (A06).
    select * into existing from private.featured_campaigns
      where id = p_campaign and listing_id = p_listing and state <> 'closed'
      for update;
    if not found then
      raise exception 'Campaign changed' using errcode = 'PT409';
    end if;
    started := clock_timestamp();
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

  -- Lock inventory state + check authoritative operating switch & live inventory floor (A04/A06).
  inv_ok := private.sync_featured_inventory(null);
  if not private.featured_is_enabled() then
    raise exception 'Featured Ads are currently disabled' using errcode = 'PT503';
  end if;

  select * into existing from private.featured_campaigns
    where listing_id = p_listing and state <> 'closed'
    for update;

  -- A07: Sample authoritative time AFTER all locks are acquired.
  started := clock_timestamp();

  if ad.status <> 'active' or ad.seller_deleted_at is not null
    or ad.last_approved_content_version is distinct from ad.content_version
    or not private.featured_visible(p_listing) then
    raise exception 'Not eligible' using errcode = 'PT409';
  end if;

  if existing.id is not null then
    if existing.state <> 'paused_platform' and existing.ends_at <= started then
      perform private.apply_featured_transition(existing.id, started, 'closed', 'expired');
    elsif existing.id = p_campaign and existing.started_by = actor and existing.duration_hours = p_days * 24 then
      return;
    else
      raise exception 'Already featured' using errcode = 'PT409';
    end if;
  end if;

  if not inv_ok then
    raise exception 'Insufficient inventory' using errcode = 'PT409';
  end if;

  duration_ms := p_days::bigint * 86400000;
  insert into private.featured_campaigns(
    id, listing_id, approved_version,
    identity_category, identity_brand_slug, identity_brand_custom, identity_model,
    identity_media_ids, identity_confirmed_at, identity_confirmed_by,
    started_by, starts_at, duration_hours, remaining_ms,
    state, state_changed_at, ends_at, original_ends_at
  ) values (
    p_campaign, p_listing, ad.content_version,
    ad.category, ad.brand_slug, ad.brand_custom, ad.model,
    private.featured_listing_media_ids(p_listing), started, actor,
    actor, started, p_days * 24, duration_ms,
    'running', started, started + p_days * interval '24 hours', started + p_days * interval '24 hours'
  );

  insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, after_state)
  values (
    actor, 'admin', 'featured.start', 'listing', p_listing::text,
    jsonb_build_object('campaign_id', p_campaign, 'days', p_days, 'category', ad.category)
  );
end $$;

-- 11. Harden redeem_featured_credit: READ COMMITTED, runtime switch, serialized inventory sync, post-lock time (A04/A06/A07/A08).
create or replace function public.redeem_featured_credit(
  p_listing_id uuid,
  p_credit_id uuid,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  caller uuid := private.verified_auth_caller();
  v_key text := btrim(coalesce(p_idempotency_key, ''));
  prof public.seller_profiles;
  ct_whatsapp text;
  ad public.listings;
  cred private.featured_credits;
  existing private.featured_campaigns;
  idem private.featured_campaigns;
  started timestamptz;
  duration_ms bigint;
  inv_ok boolean;
  new_id uuid := gen_random_uuid();
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Credit redemption requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  if p_listing_id is null or p_credit_id is null or length(v_key) < 8 or length(v_key) > 128 then
    raise exception 'Invalid redemption request' using errcode = '22023';
  end if;

  -- Lock order: auth.users -> seller_profiles -> listings -> featured_credits -> featured_inventory_state -> featured_campaigns.
  perform private.require_mutable_account(caller);

  select * into prof from public.seller_profiles where user_id = caller for share;
  if not found or prof.account_status <> 'active' then
    raise exception 'Account unavailable' using errcode = '42501';
  end if;
  if prof.account_type <> 'business' then
    raise exception 'Business account required' using errcode = '42501';
  end if;
  if not prof.is_public or not prof.public_contact_consent then
    raise exception 'Public profile and contact consent required' using errcode = 'PT409';
  end if;

  select whatsapp_e164 into ct_whatsapp from private.seller_contacts where user_id = caller;
  if ct_whatsapp is null or btrim(ct_whatsapp) = '' then
    raise exception 'WhatsApp contact required' using errcode = 'PT409';
  end if;

  select * into ad from public.listings where id = p_listing_id for update;
  if not found or ad.seller_id <> caller then
    raise exception 'Listing not found' using errcode = '42501';
  end if;

  -- Preserve idempotent replay of already-committed operations even if operating switch later toggled off (A07).
  select * into idem from private.featured_campaigns
    where started_by = caller and idempotency_key = v_key;
  if found then
    if idem.listing_id = p_listing_id and idem.credit_id = p_credit_id then
      return jsonb_build_object(
        'campaign_id', idem.id,
        'listing_id', idem.listing_id,
        'credit_id', idem.credit_id,
        'duration_hours', idem.duration_hours,
        'ends_at', idem.ends_at,
        'idempotent_replay', true
      );
    end if;
    raise exception 'Idempotency key conflict' using errcode = 'PT409';
  end if;

  select * into cred from private.featured_credits where id = p_credit_id for update;
  if not found or cred.owner_user_id <> caller then
    raise exception 'Credit not found' using errcode = '42501';
  end if;

  inv_ok := private.sync_featured_inventory(null);
  if not private.featured_is_enabled() then
    raise exception 'Featured Ads are currently disabled' using errcode = 'PT503';
  end if;

  select * into existing from private.featured_campaigns
    where listing_id = p_listing_id and state <> 'closed'
    for update;

  -- A07: Sample authoritative time AFTER all locks are acquired.
  started := clock_timestamp();

  if cred.status <> 'available' or cred.redeemed_campaign_id is not null then
    raise exception 'Credit unavailable' using errcode = 'PT409';
  end if;
  if cred.expires_at is not null and cred.expires_at <= started then
    raise exception 'Credit expired' using errcode = 'PT409';
  end if;
  if cred.duration_hours not in (72, 168) then
    raise exception 'Invalid credit duration' using errcode = '22023';
  end if;

  if ad.status <> 'active'
    or ad.seller_deleted_at is not null
    or ad.last_approved_content_version is distinct from ad.content_version
    or not private.featured_visible(p_listing_id) then
    raise exception 'Listing not eligible' using errcode = 'PT409';
  end if;

  if existing.id is not null then
    if existing.state <> 'paused_platform' and existing.ends_at <= started then
      perform private.apply_featured_transition(existing.id, started, 'closed', 'expired');
    else
      raise exception 'Already featured' using errcode = 'PT409';
    end if;
  end if;

  if not inv_ok then
    raise exception 'Insufficient inventory' using errcode = 'PT409';
  end if;

  duration_ms := cred.duration_hours::bigint * 3600000;

  insert into private.featured_campaigns(
    id, listing_id, approved_version,
    identity_category, identity_brand_slug, identity_brand_custom, identity_model,
    identity_media_ids, identity_confirmed_at, identity_confirmed_by,
    started_by, starts_at, duration_hours, remaining_ms,
    state, state_changed_at, ends_at, original_ends_at,
    credit_id, source, idempotency_key
  ) values (
    new_id, p_listing_id, ad.content_version,
    ad.category, ad.brand_slug, ad.brand_custom, ad.model,
    private.featured_listing_media_ids(p_listing_id), started, caller,
    caller, started, cred.duration_hours, duration_ms,
    'running', started,
    started + (cred.duration_hours * interval '1 hour'),
    started + (cred.duration_hours * interval '1 hour'),
    cred.id, cred.source, v_key
  );

  update private.featured_credits
    set status = 'redeemed',
        redeemed_at = started,
        redeemed_campaign_id = new_id
    where id = cred.id;

  insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, after_state)
  values (
    caller, 'owner', 'featured.redeem', 'listing', p_listing_id::text,
    jsonb_build_object(
      'campaign_id', new_id,
      'credit_id', cred.id,
      'source', cred.source,
      'duration_hours', cred.duration_hours,
      'category', ad.category
    )
  );

  return jsonb_build_object(
    'campaign_id', new_id,
    'listing_id', p_listing_id,
    'credit_id', cred.id,
    'duration_hours', cred.duration_hours,
    'ends_at', started + (cred.duration_hours * interval '1 hour'),
    'idempotent_replay', false
  );
end $$;

-- 12. Harden transfer_featured_campaign (A04, A05, A06, A07, A08):
--     READ COMMITTED, business check, deterministic lock ordering, source status/deletion recheck under lock,
--     runtime switch check, serialized inventory sync, post-lock time sampling AFTER destination campaign lock.
create or replace function public.transfer_featured_campaign(
  p_source_campaign_id uuid,
  p_destination_listing_id uuid,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  caller uuid := private.verified_auth_caller();
  v_key text := btrim(coalesce(p_idempotency_key, ''));
  prof public.seller_profiles;
  ct_whatsapp text;
  src_camp private.featured_campaigns;
  src_listing public.listings;
  dst_listing public.listings;
  existing_dst private.featured_campaigns;
  idem private.featured_campaigns;
  now_ts timestamptz;
  rem_ms bigint;
  inv_ok boolean;
  new_id uuid := gen_random_uuid();
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Campaign transfer requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  if p_source_campaign_id is null or p_destination_listing_id is null or length(v_key) < 8 or length(v_key) > 128 then
    raise exception 'Invalid transfer request' using errcode = '22023';
  end if;

  -- Lock order: auth.users -> seller_profiles -> listings (ordered by id) -> featured_inventory_state -> featured_campaigns (ordered by listing_id, id).
  perform private.require_mutable_account(caller);

  select * into prof from public.seller_profiles where user_id = caller for share;
  if not found or prof.account_status <> 'active' then
    raise exception 'Account unavailable' using errcode = '42501';
  end if;
  if prof.account_type <> 'business' then
    raise exception 'Business account required' using errcode = '42501';
  end if;
  if not prof.is_public or not prof.public_contact_consent then
    raise exception 'Public profile and contact consent required' using errcode = 'PT409';
  end if;

  select whatsapp_e164 into ct_whatsapp from private.seller_contacts where user_id = caller;
  if ct_whatsapp is null or btrim(ct_whatsapp) = '' then
    raise exception 'WhatsApp contact required' using errcode = 'PT409';
  end if;

  select * into src_camp from private.featured_campaigns where id = p_source_campaign_id;
  if not found then
    raise exception 'Campaign not found' using errcode = '42501';
  end if;
  if src_camp.listing_id = p_destination_listing_id then
    raise exception 'Cannot transfer to the same listing' using errcode = '22023';
  end if;

  -- Lock both listings in deterministic UUID order.
  perform 1 from public.listings
    where id in (src_camp.listing_id, p_destination_listing_id)
    order by id
    for update;

  select * into src_listing from public.listings where id = src_camp.listing_id;
  select * into dst_listing from public.listings where id = p_destination_listing_id;

  if src_listing.id is null or src_listing.seller_id <> caller then
    raise exception 'Campaign not found' using errcode = '42501';
  end if;
  if dst_listing.id is null or dst_listing.seller_id <> caller then
    raise exception 'Destination listing not found' using errcode = '42501';
  end if;

  -- Preserve idempotent replay of already-committed transfers before runtime-switch block (A07).
  select * into idem from private.featured_campaigns
    where started_by = caller and transfer_idempotency_key = v_key;
  if found then
    if idem.transferred_from_campaign_id = p_source_campaign_id and idem.listing_id = p_destination_listing_id then
      return jsonb_build_object(
        'campaign_id', idem.id,
        'source_campaign_id', p_source_campaign_id,
        'destination_listing_id', p_destination_listing_id,
        'ends_at', idem.ends_at,
        'remaining_ms', idem.remaining_ms,
        'seller_pause_remaining_ms', idem.seller_pause_remaining_ms,
        'idempotent_replay', true
      );
    end if;
    raise exception 'Idempotency key conflict' using errcode = 'PT409';
  end if;

  inv_ok := private.sync_featured_inventory(null);
  if not private.featured_is_enabled() then
    raise exception 'Featured Ads are currently disabled' using errcode = 'PT503';
  end if;

  -- Lock source campaign and any open destination campaign in deterministic (listing_id, id) order.
  perform 1 from private.featured_campaigns
    where id = p_source_campaign_id
       or (listing_id = p_destination_listing_id and state <> 'closed')
    order by listing_id, id
    for update;

  select * into src_camp from private.featured_campaigns where id = p_source_campaign_id;
  select * into existing_dst from private.featured_campaigns
    where listing_id = p_destination_listing_id and state <> 'closed'
    limit 1;

  -- A07: Sample authoritative time AFTER all locks (including destination campaign lock) are acquired.
  now_ts := clock_timestamp();

  -- A05: Recheck current source listing state under lock (must NOT be deleted, removed, relisted, or altered).
  if src_listing.seller_deleted_at is not null
    or src_listing.status not in ('sold', 'traded')
    or src_listing.status is distinct from src_camp.close_reason then
    perform private.invalidate_featured_transfers_for_listing(src_listing.id);
    raise exception 'Source listing is no longer eligible for transfer' using errcode = 'PT409';
  end if;

  if src_camp.state <> 'closed'
    or src_camp.close_reason not in ('sold', 'traded')
    or not src_camp.transferable
    or src_camp.transfer_used
    or src_camp.transferred_from_campaign_id is not null
    or src_camp.transferred_to_campaign_id is not null
    or src_camp.transfer_deadline is null then
    raise exception 'Campaign is not transferable' using errcode = 'PT409';
  end if;

  if now_ts >= src_camp.transfer_deadline then
    update private.featured_campaigns set transferable = false where id = src_camp.id;
    raise exception 'Transfer deadline expired' using errcode = 'PT409';
  end if;

  rem_ms := trunc(extract(epoch from (src_camp.transfer_deadline - now_ts)) * 1000)::bigint;
  if rem_ms <= 0 then
    update private.featured_campaigns set transferable = false where id = src_camp.id;
    raise exception 'Transfer deadline expired' using errcode = 'PT409';
  end if;
  rem_ms := least(rem_ms, src_camp.duration_hours::bigint * 3600000 + src_camp.downtime_extended_ms);

  if dst_listing.status <> 'active'
    or dst_listing.seller_deleted_at is not null
    or dst_listing.last_approved_content_version is distinct from dst_listing.content_version
    or not private.featured_visible(p_destination_listing_id) then
    raise exception 'Destination listing not eligible' using errcode = 'PT409';
  end if;

  if existing_dst.id is not null then
    if existing_dst.state <> 'paused_platform' and existing_dst.ends_at <= now_ts then
      perform private.apply_featured_transition(existing_dst.id, now_ts, 'closed', 'expired');
    else
      raise exception 'Destination already featured' using errcode = 'PT409';
    end if;
  end if;

  if not inv_ok then
    raise exception 'Insufficient inventory' using errcode = 'PT409';
  end if;

  insert into private.featured_campaigns(
    id, listing_id, approved_version,
    identity_category, identity_brand_slug, identity_brand_custom, identity_model,
    identity_media_ids, identity_confirmed_at, identity_confirmed_by,
    started_by, starts_at, duration_hours, remaining_ms,
    seller_pause_remaining_ms,
    state, state_changed_at, ends_at, original_ends_at,
    credit_id, source,
    transfer_used, transferable,
    transferred_from_campaign_id, transfer_idempotency_key,
    downtime_extended_ms
  ) values (
    new_id, p_destination_listing_id, dst_listing.content_version,
    dst_listing.category, dst_listing.brand_slug, dst_listing.brand_custom, dst_listing.model,
    private.featured_listing_media_ids(p_destination_listing_id), now_ts, caller,
    caller, now_ts, src_camp.duration_hours, rem_ms,
    src_camp.seller_pause_remaining_ms,
    'running', now_ts, src_camp.transfer_deadline, src_camp.transfer_deadline,
    src_camp.credit_id, src_camp.source,
    true, false,
    src_camp.id, v_key,
    src_camp.downtime_extended_ms
  );

  update private.featured_campaigns
    set transferable = false,
        transfer_used = true,
        transferred_to_campaign_id = new_id,
        transferred_at = now_ts,
        outage_paused_at = null
    where id = src_camp.id;

  insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, before_state, after_state)
  values (
    caller, 'owner', 'featured.transfer', 'listing', p_destination_listing_id::text,
    jsonb_build_object(
      'source_campaign_id', src_camp.id,
      'source_listing_id', src_camp.listing_id,
      'close_reason', src_camp.close_reason
    ),
    jsonb_build_object(
      'campaign_id', new_id,
      'destination_listing_id', p_destination_listing_id,
      'ends_at', src_camp.transfer_deadline,
      'remaining_ms', rem_ms,
      'seller_pause_remaining_ms', src_camp.seller_pause_remaining_ms
    )
  );

  return jsonb_build_object(
    'campaign_id', new_id,
    'source_campaign_id', src_camp.id,
    'destination_listing_id', p_destination_listing_id,
    'ends_at', src_camp.transfer_deadline,
    'remaining_ms', rem_ms,
    'seller_pause_remaining_ms', src_camp.seller_pause_remaining_ms,
    'idempotent_replay', false
  );
end $$;

-- 13. Harden admin_featured_grant_credit (A07 post-lock time, A08 active business check),
--     admin_featured_revoke_credit (A07), admin_featured_extend_campaign (A07 + READ COMMITTED),
--     and admin_approve_listing_featured / admin_featured_identity_decide (A10 identity_media_ids refresh).
create or replace function public.admin_featured_grant_credit(
  p_seller_public_id uuid,
  p_source text,
  p_duration_hours integer,
  p_reason text,
  p_entitlement_period text default null,
  p_expires_at timestamptz default null,
  p_idempotency_key text default null
) returns jsonb
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  prof public.seller_profiles;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_issued timestamptz;
  v_existing private.featured_credits;
  v_new_id uuid;
  v_sub_result jsonb;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Credit grants require READ COMMITTED isolation' using errcode = '25001';
  end if;
  if p_seller_public_id is null then
    raise exception 'Seller required' using errcode = '22023';
  end if;
  if length(v_reason) < 3 or length(v_reason) > 500 then
    raise exception 'Administrative reason required' using errcode = '22023';
  end if;
  if p_source not in ('subscription_starter', 'subscription_pro', 'standalone', 'complimentary', 'replacement') then
    raise exception 'Invalid credit source' using errcode = '22023';
  end if;
  if v_key is not null and (length(v_key) < 8 or length(v_key) > 128) then
    raise exception 'Invalid idempotency key' using errcode = '22023';
  end if;

  select * into prof from public.seller_profiles where public_id = p_seller_public_id for update;
  if not found then
    raise exception 'Seller not found' using errcode = 'PT404';
  end if;

  -- A08: Enforce verified active business ownership consistently for credit grants.
  if prof.account_status <> 'active' or prof.account_type <> 'business' then
    raise exception 'Active business account required' using errcode = 'PT409';
  end if;
  if exists (select 1 from private.account_deletion_requests where user_id = prof.user_id and status = 'pending') then
    raise exception 'Account pending deletion' using errcode = 'PT409';
  end if;

  -- A07: Sample authoritative time AFTER acquiring seller_profiles lock.
  v_issued := clock_timestamp();

  if p_source in ('subscription_starter', 'subscription_pro') then
    v_sub_result := private.issue_subscription_credits(
      prof.user_id,
      case when p_source = 'subscription_starter' then 'starter' else 'pro' end,
      p_entitlement_period,
      p_expires_at,
      actor,
      v_reason
    );

    insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, after_state, reason)
    values (
      actor, 'admin', 'featured.credit_grant', 'profile', prof.user_id::text,
      v_sub_result || jsonb_build_object('source', p_source, 'expires_at', p_expires_at),
      v_reason
    );

    return v_sub_result;
  end if;

  if p_duration_hours not in (72, 168) then
    raise exception 'Invalid duration' using errcode = '22023';
  end if;
  if p_expires_at is not null and p_expires_at <= v_issued then
    raise exception 'Expiration must be in the future' using errcode = '22023';
  end if;

  if v_key is not null then
    select * into v_existing from private.featured_credits
      where owner_user_id = prof.user_id and idempotency_key = v_key;
    if found then
      return jsonb_build_object('credit_id', v_existing.id, 'idempotent_replay', true);
    end if;
  end if;

  insert into private.featured_credits(
    owner_user_id, source, duration_hours, issued_at, issued_by, issue_reason, expires_at, idempotency_key
  ) values (
    prof.user_id, p_source, p_duration_hours, v_issued, actor, v_reason, p_expires_at, v_key
  ) returning id into v_new_id;

  insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, after_state, reason)
  values (
    actor, 'admin', 'featured.credit_grant', 'profile', prof.user_id::text,
    jsonb_build_object(
      'credit_id', v_new_id,
      'source', p_source,
      'duration_hours', p_duration_hours,
      'expires_at', p_expires_at
    ),
    v_reason
  );

  return jsonb_build_object('credit_id', v_new_id, 'idempotent_replay', false);
end $$;

create or replace function public.admin_featured_revoke_credit(
  p_credit_id uuid,
  p_reason text
) returns void
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  v_reason text := btrim(coalesce(p_reason, ''));
  cred private.featured_credits;
  now_ts timestamptz;
begin
  if p_credit_id is null or length(v_reason) < 3 or length(v_reason) > 500 then
    raise exception 'Administrative reason required' using errcode = '22023';
  end if;

  select * into cred from private.featured_credits where id = p_credit_id for update;
  if not found then
    raise exception 'Credit not found' using errcode = 'PT404';
  end if;

  -- A07: Sample authoritative time AFTER acquiring credit lock.
  now_ts := clock_timestamp();

  if cred.status <> 'available' then
    raise exception 'Only unused credits can be revoked' using errcode = 'PT409';
  end if;
  if cred.expires_at is not null and cred.expires_at <= now_ts then
    raise exception 'Credit already expired' using errcode = 'PT409';
  end if;

  update private.featured_credits
    set status = 'revoked',
        revoked_at = now_ts,
        revoked_by = actor,
        revoke_reason = v_reason
    where id = cred.id;

  insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, before_state, after_state, reason)
  values (
    actor, 'admin', 'featured.credit_revoke', 'profile', cred.owner_user_id::text,
    jsonb_build_object('credit_id', cred.id, 'source', cred.source, 'duration_hours', cred.duration_hours),
    jsonb_build_object('credit_id', cred.id, 'status', 'revoked'),
    v_reason
  );
end $$;

create or replace function public.admin_featured_extend_campaign(
  p_campaign_id uuid,
  p_add_hours integer,
  p_reason text,
  p_idempotency_key text default null
) returns jsonb
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  c private.featured_campaigns;
  snap record;
  now_ts timestamptz;
  add_ms bigint;
  new_rem_ms bigint;
  new_ends_at timestamptz;
  ext_id uuid;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Campaign extensions require READ COMMITTED isolation' using errcode = '25001';
  end if;
  if p_campaign_id is null or p_add_hours is null or p_add_hours < 1 or p_add_hours > 168 then
    raise exception 'Invalid extension duration' using errcode = '22023';
  end if;
  if length(v_reason) < 3 or length(v_reason) > 500 then
    raise exception 'Administrative reason required' using errcode = '22023';
  end if;
  if v_key is not null and (length(v_key) < 8 or length(v_key) > 128) then
    raise exception 'Invalid idempotency key' using errcode = '22023';
  end if;

  select * into c from private.featured_campaigns where id = p_campaign_id for update;
  if not found then
    raise exception 'Campaign not found' using errcode = 'PT404';
  end if;

  -- A07: Sample authoritative time AFTER acquiring campaign lock (handles waits crossing expiry).
  now_ts := clock_timestamp();

  if v_key is not null then
    select id into ext_id from private.featured_campaign_extensions
      where campaign_id = p_campaign_id and idempotency_key = v_key;
    if found then
      return jsonb_build_object('extension_id', ext_id, 'campaign_id', c.id, 'ends_at', c.ends_at, 'idempotent_replay', true);
    end if;
  end if;

  if c.state = 'closed' then
    raise exception 'Cannot extend a closed campaign' using errcode = 'PT409';
  end if;

  select * into snap from private.featured_live_snapshot(c, now_ts);
  if snap.effective_state = 'closed' then
    perform private.apply_featured_transition(c.id, now_ts, 'closed', 'expired');
    raise exception 'Campaign already expired' using errcode = 'PT409';
  end if;

  add_ms := p_add_hours::bigint * 3600000;
  new_rem_ms := snap.live_remaining_ms + add_ms;

  if c.state = 'running' then
    new_ends_at := now_ts + (new_rem_ms * interval '1 millisecond');
  elsif c.state = 'paused_seller' then
    new_ends_at := now_ts + ((snap.live_pause_remaining_ms + new_rem_ms) * interval '1 millisecond');
  else
    new_ends_at := null;
  end if;

  update private.featured_campaigns
    set downtime_extended_ms = downtime_extended_ms + add_ms,
        remaining_ms = new_rem_ms,
        seller_pause_remaining_ms = snap.live_pause_remaining_ms,
        state_changed_at = now_ts,
        ends_at = new_ends_at,
        pause_until = case
          when state = 'paused_seller' and snap.live_pause_remaining_ms > 0
          then now_ts + (snap.live_pause_remaining_ms * interval '1 millisecond')
          else null end,
        original_ends_at = original_ends_at + (p_add_hours * interval '1 hour')
    where id = c.id;

  insert into private.featured_campaign_extensions(campaign_id, added_hours, reason, actor, idempotency_key)
  values (c.id, p_add_hours, v_reason, actor, v_key)
  returning id into ext_id;

  insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, before_state, after_state, reason)
  values (
    actor, 'admin', 'featured.extend', 'listing', c.listing_id::text,
    jsonb_build_object('campaign_id', c.id, 'remaining_ms', snap.live_remaining_ms, 'ends_at', c.ends_at),
    jsonb_build_object('campaign_id', c.id, 'extension_id', ext_id, 'added_hours', p_add_hours, 'remaining_ms', new_rem_ms, 'ends_at', new_ends_at),
    v_reason
  );

  return jsonb_build_object(
    'extension_id', ext_id,
    'campaign_id', c.id,
    'added_hours', p_add_hours,
    'ends_at', new_ends_at,
    'idempotent_replay', false
  );
end $$;

-- Refresh identity_media_ids when admin confirms an identity change, and serialize inventory sync.
create or replace function public.admin_approve_listing_featured(
  p_listing_id uuid,
  p_expected_listing_version integer,
  p_expected_content_version integer,
  p_expected_profile_version integer,
  p_reviewed_manifest jsonb,
  p_boost_decision text
) returns jsonb
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  approved jsonb;
  c private.featured_campaigns;
  ad public.listings;
  changed timestamptz;
  inv_ok boolean;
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
  inv_ok := private.sync_featured_inventory(null);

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
            identity_media_ids = private.featured_listing_media_ids(p_listing_id),
            identity_confirmed_at = changed,
            identity_confirmed_by = actor
        where id = c.id;
      perform private.reconcile_featured_listing(p_listing_id, changed, inv_ok);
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

create or replace function public.admin_featured_identity_decide(
  p_listing uuid,
  p_version bigint,
  p_campaign uuid,
  p_decision text
) returns void
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  ad public.listings;
  c private.featured_campaigns;
  changed timestamptz;
  inv_ok boolean;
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

  inv_ok := private.sync_featured_inventory(null);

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
          identity_media_ids = private.featured_listing_media_ids(p_listing),
          identity_confirmed_at = changed,
          identity_confirmed_by = actor
      where id = c.id;
    perform private.reconcile_featured_listing(p_listing, changed, inv_ok);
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

-- 14. Extend admin_featured_state with runtime_enabled + active_outage metadata (backwards compatible).
create or replace function public.admin_featured_state(p_listing uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  campaign private.featured_campaigns;
  latest_campaign private.featured_campaigns;
  snap record;
  config private.featured_intervals;
  rt private.featured_runtime_state;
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
  select * into rt from private.featured_runtime_state where id;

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
              'model', campaign.identity_model,
              'media_ids', to_jsonb(campaign.identity_media_ids)
            ),
            'proposed', jsonb_build_object(
              'category', ad.category,
              'brand_slug', ad.brand_slug,
              'brand_custom', ad.brand_custom,
              'model', ad.model,
              'media_ids', to_jsonb(private.featured_listing_media_ids(ad.id))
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
    'runtime_enabled', coalesce(rt.is_enabled, false),
    'runtime_revision', rt.revision,
    'active_outage_id', rt.active_outage_id,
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

-- 15. A10: Minimal private review evidence RPC for B06-B09 (MFA-admin only, zero private media/PII exposure).
create function public.admin_featured_review_evidence(p_listing_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' set timezone = 'UTC' as $$
declare
  observed timestamptz := statement_timestamp();
  ad public.listings;
  camp private.featured_campaigns;
  mod_state private.listing_moderation_state;
  snap record;
  v_whatsapp text;
  v_related jsonb := '[]'::jsonb;
  v_transfers_90d integer := 0;
  v_quick_sale_transfers_90d integer := 0;
  v_relists_after_sale_90d integer := 0;
  v_listing_withdrawals_30d integer := 0;
  v_listing_submissions_30d integer := 0;
  v_seller_withdrawals_30d integer := 0;
  v_seller_submissions_30d integer := 0;
begin
  perform private.admin_bulk_require_caller();

  select * into ad from public.listings where id = p_listing_id;
  if not found then
    return null;
  end if;

  select * into camp from private.featured_campaigns
    where listing_id = p_listing_id
    order by starts_at desc, id desc limit 1;

  select * into mod_state from private.listing_moderation_state where listing_id = p_listing_id;

  select * into snap from private.featured_live_snapshot(camp, observed) where camp.id is not null;

  -- B07: Repeat sell / transfer / relist facts (90d).
  select
    count(*) filter (where c.transferred_from_campaign_id is not null and c.starts_at >= observed - interval '90 days'),
    count(*) filter (
      where c.transfer_used = true
        and c.close_reason in ('sold', 'traded')
        and c.closed_at is not null
        and c.closed_at - c.starts_at <= interval '24 hours'
        and c.closed_at >= observed - interval '90 days'
    )
  into v_transfers_90d, v_quick_sale_transfers_90d
  from private.featured_campaigns c
  join public.listings l on l.id = c.listing_id
  where l.seller_id = ad.seller_id;

  select count(*) into v_relists_after_sale_90d
  from private.audit_logs a
  join public.listings l on l.id::text = a.target_id
  where l.seller_id = ad.seller_id
    and a.target_type = 'listing'
    and a.action in ('listing.relist', 'listing.reopen')
    and a.created_at >= observed - interval '90 days'
    and exists (
      select 1 from private.audit_logs s
      where s.target_type = 'listing'
        and s.target_id = a.target_id
        and s.action in ('listing.sold', 'listing.traded')
        and s.created_at < a.created_at
        and s.created_at >= observed - interval '90 days'
    );

  -- B08: Withdrawal & resubmission counts (30d).
  select
    count(*) filter (where target_id = p_listing_id::text and action = 'listing.withdraw'),
    count(*) filter (where target_id = p_listing_id::text and action = 'listing.submit'),
    count(*) filter (where action = 'listing.withdraw'),
    count(*) filter (where action = 'listing.submit')
  into v_listing_withdrawals_30d, v_listing_submissions_30d, v_seller_withdrawals_30d, v_seller_submissions_30d
  from private.audit_logs
  where actor_user_id = ad.seller_id
    and target_type = 'listing'
    and action in ('listing.withdraw', 'listing.submit')
    and created_at >= observed - interval '30 days';

  -- B09: Potential related accounts sharing the same normalized WhatsApp contact (public handles only, no raw phone).
  select whatsapp_e164 into v_whatsapp from private.seller_contacts where user_id = ad.seller_id;
  if v_whatsapp is not null and btrim(v_whatsapp) <> '' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'seller_public_id', p.public_id,
      'username', p.username,
      'account_type', p.account_type,
      'account_status', p.account_status
    ) order by p.created_at asc), '[]'::jsonb)
    into v_related
    from private.seller_contacts c
    join public.seller_profiles p on p.user_id = c.user_id
    where c.user_id <> ad.seller_id
      and c.whatsapp_e164 = v_whatsapp;
  end if;

  return jsonb_build_object(
    'listing_id', p_listing_id,
    'previous_approved', case when camp.id is not null then jsonb_build_object(
      'campaign_id', camp.id,
      'category', camp.identity_category,
      'brand_slug', camp.identity_brand_slug,
      'brand_custom', camp.identity_brand_custom,
      'model', camp.identity_model,
      'confirmed_at', camp.identity_confirmed_at,
      'media_ids', to_jsonb(camp.identity_media_ids),
      'pause_exhausted', coalesce(snap.pause_exhausted, false)
    ) else null end,
    'last_moderation', case when mod_state.listing_id is not null then jsonb_build_object(
      'decision', mod_state.last_decision,
      'decided_at', mod_state.decided_at,
      'reviewed_content_version', mod_state.reviewed_content_version,
      'reviewed_media_ids', coalesce((
        select jsonb_agg(elem->>'media_id')
        from jsonb_array_elements(mod_state.reviewed_media_manifest) elem
      ), '[]'::jsonb)
    ) else null end,
    'proposed', jsonb_build_object(
      'category', ad.category,
      'brand_slug', ad.brand_slug,
      'brand_custom', ad.brand_custom,
      'model', ad.model,
      'media_ids', to_jsonb(private.featured_listing_media_ids(ad.id))
    ),
    'cycles_90d', jsonb_build_object(
      'transfers', v_transfers_90d,
      'quick_sale_transfers_24h', v_quick_sale_transfers_90d,
      'relists_after_sale', v_relists_after_sale_90d
    ),
    'resubmissions_30d', jsonb_build_object(
      'listing_withdrawals', v_listing_withdrawals_30d,
      'listing_submissions', v_listing_submissions_30d,
      'seller_withdrawals', v_seller_withdrawals_30d,
      'seller_submissions', v_seller_submissions_30d
    ),
    'related_accounts_by_contact', v_related,
    'unavailable_signals', jsonb_build_array('ip_address', 'device_fingerprint', 'payment_method')
  );
end $$;

revoke all on function public.admin_featured_review_evidence(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_featured_review_evidence(uuid) to authenticated;

-- 16. Defense-in-depth: also update sync_profile_featured (clear outage_paused_at on suspension)
--     and admin_featured_seller_summary (exclude invalid/deleted/relisted transfer sources & respect outage_paused_at).
create or replace function private.sync_profile_featured() returns trigger
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  changed timestamptz := clock_timestamp();
  rec record;
begin
  perform 1 from private.featured_inventory_state where id for update;
  for rec in
    select c.listing_id from private.featured_campaigns c
    join public.listings l on l.id = c.listing_id
    where l.seller_id = new.user_id and c.state <> 'closed'
    order by c.listing_id
  loop
    perform private.reconcile_featured_listing(rec.listing_id, changed);
  end loop;

  if new.account_status = 'suspended' then
    update private.featured_campaigns c
      set transferable = false,
          transfer_deadline = null,
          preserved_remaining_ms = null,
          outage_paused_at = null
    from public.listings l
    where c.listing_id = l.id
      and l.seller_id = new.user_id
      and c.transferable = true;
  end if;

  perform private.sync_featured_inventory(changed);
  return new;
end $$;
revoke all on function private.sync_profile_featured() from public, anon, authenticated, service_role;

create or replace function public.admin_featured_seller_summary(p_seller_public_id uuid) returns jsonb
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  prof public.seller_profiles;
  observed timestamptz := statement_timestamp();
  avail_3d integer := 0;
  avail_7d integer := 0;
  credits_json jsonb := '[]'::jsonb;
  campaigns_json jsonb := '[]'::jsonb;
  transfers_json jsonb := '[]'::jsonb;
  extensions_json jsonb := '[]'::jsonb;
begin
  perform private.admin_bulk_require_caller();

  select * into prof from public.seller_profiles where public_id = p_seller_public_id;
  if not found then
    return null;
  end if;

  with cr as (
    select
      fc.*,
      case
        when fc.status = 'available' and fc.expires_at is not null and fc.expires_at <= observed then 'expired'
        else fc.status
      end as effective_status
    from private.featured_credits fc
    where fc.owner_user_id = prof.user_id
    order by fc.issued_at desc, fc.id desc
    limit 100
  )
  select
    count(*) filter (where effective_status = 'available' and duration_hours = 72),
    count(*) filter (where effective_status = 'available' and duration_hours = 168),
    coalesce(jsonb_agg(jsonb_build_object(
      'id', id,
      'source', source,
      'duration_hours', duration_hours,
      'status', effective_status,
      'entitlement_period', entitlement_period,
      'period_slot', period_slot,
      'issued_at', issued_at,
      'issued_by', issued_by,
      'issue_reason', issue_reason,
      'expires_at', expires_at,
      'redeemed_at', redeemed_at,
      'redeemed_campaign_id', redeemed_campaign_id,
      'revoked_at', revoked_at,
      'revoke_reason', revoke_reason
    ) order by issued_at desc, id desc), '[]'::jsonb)
  into avail_3d, avail_7d, credits_json
  from cr;

  with cp as (
    select
      c.id,
      c.listing_id,
      l.title as listing_title,
      l.category as listing_category,
      l.status as listing_status,
      l.seller_deleted_at,
      c.source,
      c.credit_id,
      c.duration_hours,
      c.starts_at,
      c.pause_reason,
      c.close_reason as stored_close_reason,
      c.transferable,
      c.transfer_deadline,
      c.outage_paused_at,
      c.transfer_used,
      c.transferred_from_campaign_id,
      c.transferred_to_campaign_id,
      c.transferred_at,
      c.downtime_extended_ms,
      s.*
    from private.featured_campaigns c
    join public.listings l on l.id = c.listing_id
    cross join lateral private.featured_live_snapshot(c, observed) s
    where l.seller_id = prof.user_id
    order by c.starts_at desc, c.id desc
    limit 100
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'listing_id', listing_id,
    'listing_title', listing_title,
    'listing_category', listing_category,
    'source', source,
    'credit_id', credit_id,
    'duration_hours', duration_hours,
    'starts_at', starts_at,
    'state', effective_state,
    'pause_reason', case when effective_state in ('paused_seller', 'paused_platform') then pause_reason else null end,
    'close_reason', effective_close_reason,
    'ends_at', effective_ends_at,
    'pause_until', effective_pause_until,
    'closed_at', effective_closed_at,
    'remaining_minutes', ceil(live_remaining_ms / 60000.0)::integer,
    'pause_remaining_minutes', ceil(live_pause_remaining_ms / 60000.0)::integer,
    'transferable', (
      transferable and not transfer_used
      and seller_deleted_at is null
      and listing_status in ('sold', 'traded')
      and listing_status = stored_close_reason
      and prof.account_status = 'active'
      and transfer_deadline is not null
      and (outage_paused_at is not null or transfer_deadline > observed)
    ),
    'transfer_deadline', case
      when transferable and not transfer_used and seller_deleted_at is null
        and listing_status in ('sold', 'traded') and listing_status = stored_close_reason
        and prof.account_status = 'active' and transfer_deadline is not null
        and (outage_paused_at is not null or transfer_deadline > observed)
      then transfer_deadline else null end,
    'transfer_used', transfer_used,
    'transferred_from_campaign_id', transferred_from_campaign_id,
    'transferred_to_campaign_id', transferred_to_campaign_id,
    'transferred_at', transferred_at,
    'downtime_extended_hours', round(downtime_extended_ms / 3600000.0)::integer
  ) order by starts_at desc, id desc), '[]'::jsonb)
  into campaigns_json
  from cp;

  select coalesce(jsonb_agg(jsonb_build_object(
    'source_campaign_id', src.id,
    'destination_campaign_id', dst.id,
    'source_listing_id', src.listing_id,
    'source_listing_title', sl.title,
    'destination_listing_id', dst.listing_id,
    'destination_listing_title', dl.title,
    'transferred_at', src.transferred_at,
    'ends_at', dst.original_ends_at
  ) order by src.transferred_at desc), '[]'::jsonb)
  into transfers_json
  from private.featured_campaigns src
  join private.featured_campaigns dst on dst.id = src.transferred_to_campaign_id
  join public.listings sl on sl.id = src.listing_id
  join public.listings dl on dl.id = dst.listing_id
  where sl.seller_id = prof.user_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'campaign_id', e.campaign_id,
    'listing_id', c.listing_id,
    'added_hours', e.added_hours,
    'reason', e.reason,
    'actor', e.actor,
    'created_at', e.created_at
  ) order by e.created_at desc), '[]'::jsonb)
  into extensions_json
  from private.featured_campaign_extensions e
  join private.featured_campaigns c on c.id = e.campaign_id
  join public.listings l on l.id = c.listing_id
  where l.seller_id = prof.user_id;

  return jsonb_build_object(
    'runtime_enabled', private.featured_is_enabled(),
    'seller_public_id', prof.public_id,
    'account_type', prof.account_type,
    'account_status', prof.account_status,
    'available_3d', avail_3d,
    'available_7d', avail_7d,
    'credits', credits_json,
    'campaigns', campaigns_json,
    'transfers', transfers_json,
    'extensions', extensions_json
  );
end $$;

notify pgrst, 'reload schema';
commit;
