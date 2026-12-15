-- Raketna Featured Ads Phase 2: Credits, Self-Service Redemption, One-Time Transfers & Admin Controls.
-- Preserves Phase 1 rotation, eligibility, pause protection, and read-only browse behavior.
-- No payment processing, no automatic billing/renewals, no cron jobs, no impression tracking.
begin;
set local lock_timeout = '3s';

-- Ensure postgres (non-superuser owner of admin/seller Featured RPCs in Supabase) has explicit
-- execute privilege on padelhub_feature_reader-owned visibility helpers.
set local role padelhub_feature_reader;
grant execute on function private.featured_visible(uuid), private.featured_marketplace_has_inventory() to postgres;
reset role;

-- 1. Featured Credits table (private, forced RLS, no direct client access).
create table private.featured_credits (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.seller_profiles(user_id) on delete cascade,
  source text not null check (source in (
    'subscription_starter',
    'subscription_pro',
    'standalone',
    'complimentary',
    'replacement'
  )),
  duration_hours integer not null check (duration_hours in (72, 168)),
  status text not null default 'available' check (status in (
    'available',
    'redeemed',
    'revoked',
    'expired'
  )),
  -- Monthly entitlement period (e.g. '2026-12') and deterministic slot for duplicate prevention.
  entitlement_period text check (entitlement_period is null or entitlement_period ~ '^[0-9]{4}-[0-9]{2}$'),
  period_slot text check (period_slot is null or length(btrim(period_slot)) between 1 and 40),
  issued_at timestamptz not null default clock_timestamp(),
  issued_by uuid not null,
  issue_reason text not null check (length(btrim(issue_reason)) between 3 and 500),
  -- Standalone credits do not auto-expire unless an explicit expiration policy timestamp is set.
  expires_at timestamptz check (expires_at is null or expires_at > issued_at),
  redeemed_at timestamptz,
  redeemed_campaign_id uuid references private.featured_campaigns(id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid,
  revoke_reason text check (revoke_reason is null or length(btrim(revoke_reason)) between 3 and 500),
  idempotency_key text check (idempotency_key is null or length(btrim(idempotency_key)) between 8 and 128),

  check ((source in ('subscription_starter', 'subscription_pro')) = (entitlement_period is not null and period_slot is not null)),
  check ((status = 'redeemed') = (redeemed_at is not null and redeemed_campaign_id is not null)),
  check ((status = 'revoked') = (revoked_at is not null and revoked_by is not null and revoke_reason is not null))
);

create index featured_credits_owner_status
  on private.featured_credits(owner_user_id, status, duration_hours, expires_at, issued_at);
create index featured_credits_owner_issued
  on private.featured_credits(owner_user_id, issued_at desc, id desc);
-- Prevent duplicate monthly grants for the same seller, plan source, entitlement period, and slot.
create unique index featured_credits_monthly_unique
  on private.featured_credits(owner_user_id, source, entitlement_period, period_slot)
  where entitlement_period is not null;
create unique index featured_credits_grant_idempotency
  on private.featured_credits(owner_user_id, idempotency_key)
  where idempotency_key is not null;

-- 2. Extend private.featured_campaigns with credit linkage, idempotency, transfer history, and downtime extensions.
alter table private.featured_campaigns
  add column credit_id uuid references private.featured_credits(id) on delete set null,
  add column source text not null default 'admin_pilot' check (source in (
    'admin_pilot',
    'subscription_starter',
    'subscription_pro',
    'standalone',
    'complimentary',
    'replacement'
  )),
  add column idempotency_key text check (idempotency_key is null or length(btrim(idempotency_key)) between 8 and 128),
  add column transfer_deadline timestamptz,
  add column transfer_used boolean not null default false,
  add column transferred_from_campaign_id uuid references private.featured_campaigns(id) on delete set null,
  add column transferred_to_campaign_id uuid references private.featured_campaigns(id) on delete set null,
  add column transferred_at timestamptz,
  add column transfer_idempotency_key text check (transfer_idempotency_key is null or length(btrim(transfer_idempotency_key)) between 8 and 128),
  add column downtime_extended_ms bigint not null default 0 check (downtime_extended_ms >= 0);

-- Replace the Phase 1 remaining_ms upper bound so verified admin downtime extensions are permitted.
do $$
declare
  con_name text;
begin
  select c.conname into con_name
  from pg_constraint c
  where c.conrelid = 'private.featured_campaigns'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%remaining_ms%'
    and pg_get_constraintdef(c.oid) like '%duration_hours%'
  limit 1;
  if con_name is not null then
    execute format('alter table private.featured_campaigns drop constraint %I', con_name);
  end if;
end $$;

alter table private.featured_campaigns
  add constraint featured_campaigns_remaining_bound
    check (remaining_ms between 0 and duration_hours::bigint * 3600000 + downtime_extended_ms),
  add constraint featured_campaigns_transfer_consistency
    check (not transferable or (not transfer_used and transfer_deadline is not null and transferred_from_campaign_id is null)),
  add constraint featured_campaigns_no_self_transfer
    check (transferred_from_campaign_id is distinct from id and transferred_to_campaign_id is distinct from id);

create unique index featured_campaigns_redeem_idempotency
  on private.featured_campaigns(started_by, idempotency_key)
  where idempotency_key is not null;
create unique index featured_campaigns_transfer_idempotency
  on private.featured_campaigns(started_by, transfer_idempotency_key)
  where transfer_idempotency_key is not null;
create unique index featured_campaigns_one_transfer_per_source
  on private.featured_campaigns(transferred_from_campaign_id)
  where transferred_from_campaign_id is not null;
create index featured_campaigns_transferable
  on private.featured_campaigns(transfer_deadline, listing_id)
  where transferable = true and state = 'closed';

-- 3. Auditable history of admin downtime compensation extensions.
create table private.featured_campaign_extensions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references private.featured_campaigns(id) on delete cascade,
  added_hours integer not null check (added_hours between 1 and 168),
  reason text not null check (length(btrim(reason)) between 3 and 500),
  actor uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  idempotency_key text check (idempotency_key is null or length(btrim(idempotency_key)) between 8 and 128)
);

create index featured_extensions_campaign
  on private.featured_campaign_extensions(campaign_id, created_at desc);
create unique index featured_extensions_idempotency
  on private.featured_campaign_extensions(campaign_id, idempotency_key)
  where idempotency_key is not null;

-- RLS & privileges for new private tables.
alter table private.featured_credits enable row level security;
alter table private.featured_credits force row level security;
alter table private.featured_campaign_extensions enable row level security;
alter table private.featured_campaign_extensions force row level security;

revoke all on private.featured_credits, private.featured_campaign_extensions
  from public, anon, authenticated, service_role;
grant select on private.featured_credits, private.featured_campaign_extensions
  to padelhub_feature_reader;

create policy featured_credits_read on private.featured_credits
  for select to padelhub_feature_reader using (true);
create policy featured_credits_manage on private.featured_credits
  to postgres using (true) with check (true);
create policy featured_extensions_read on private.featured_campaign_extensions
  for select to padelhub_feature_reader using (true);
create policy featured_extensions_manage on private.featured_campaign_extensions
  to postgres using (true) with check (true);

-- 4. Update private.apply_featured_transition to preserve exact transfer_deadline on sold/traded
--    and permanently block a second transfer when transfer_used is already true.
create or replace function private.apply_featured_transition(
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
  v_transfer_deadline timestamptz;
begin
  select * into c from private.featured_campaigns where id = p_campaign_id for update;
  if not found or c.state = 'closed' then
    return;
  end if;

  -- A lock wait may have crossed natural expiry.
  p_now := greatest(p_now, clock_timestamp());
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
          preserved_remaining_ms = null,
          transfer_deadline = null
      where id = c.id;
    return;
  end if;

  if p_target_state = 'closed' then
    -- Only sold/traded listings with remaining time and an unused one-time transfer right are transferable.
    is_transferable := (
      p_target_reason in ('sold', 'traded')
      and not c.transfer_used
      and c.transferred_from_campaign_id is null
      and snap.live_remaining_ms > 0
    );
    if is_transferable then
      -- Preserve the exact expiry deadline so the countdown continues live during the transfer decision period.
      v_transfer_deadline := case
        when c.state = 'running' and c.ends_at is not null then c.ends_at
        else p_now + (snap.live_remaining_ms * interval '1 millisecond')
      end;
    else
      v_transfer_deadline := null;
    end if;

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
          preserved_remaining_ms = case when is_transferable then snap.live_remaining_ms else null end,
          transfer_deadline = v_transfer_deadline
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

-- 5. Update suspension trigger so suspending a seller also invalidates any pending transfer opportunities.
create or replace function private.sync_profile_featured() returns trigger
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

  if new.account_status = 'suspended' then
    update private.featured_campaigns c
      set transferable = false,
          transfer_deadline = null,
          preserved_remaining_ms = null
    from public.listings l
    where c.listing_id = l.id
      and l.seller_id = new.user_id
      and c.transferable = true;
  end if;

  perform private.sync_featured_inventory(changed);
  return new;
end $$;
revoke all on function private.sync_profile_featured() from public, anon, authenticated, service_role;

-- 6. Internal secure database interface for future verified subscription fulfillment (and manual pilot grants).
create function private.issue_subscription_credits(
  p_seller_user_id uuid,
  p_plan text,
  p_entitlement_period text,
  p_expires_at timestamptz,
  p_actor uuid,
  p_reason text
) returns jsonb
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  v_issued timestamptz := clock_timestamp();
  v_ids uuid[] := array[]::uuid[];
  v_id uuid;
  v_clean_reason text := btrim(coalesce(p_reason, ''));
begin
  if p_plan not in ('starter', 'pro') then
    raise exception 'Plan has no included Featured credits' using errcode = '22023';
  end if;
  if p_entitlement_period is null or p_entitlement_period !~ '^[0-9]{4}-[0-9]{2}$' then
    raise exception 'Invalid entitlement period' using errcode = '22023';
  end if;
  if length(v_clean_reason) < 3 or length(v_clean_reason) > 500 then
    raise exception 'Administrative reason required' using errcode = '22023';
  end if;
  if p_expires_at is not null and p_expires_at <= v_issued then
    raise exception 'Expiration must be in the future' using errcode = '22023';
  end if;

  if p_plan = 'starter' then
    insert into private.featured_credits(
      owner_user_id, source, duration_hours, entitlement_period, period_slot,
      issued_at, issued_by, issue_reason, expires_at
    ) values (
      p_seller_user_id, 'subscription_starter', 72, p_entitlement_period, 'starter_3d_1',
      v_issued, p_actor, v_clean_reason, p_expires_at
    ) returning id into v_id;
    v_ids := array_append(v_ids, v_id);
  else
    insert into private.featured_credits(
      owner_user_id, source, duration_hours, entitlement_period, period_slot,
      issued_at, issued_by, issue_reason, expires_at
    ) values (
      p_seller_user_id, 'subscription_pro', 168, p_entitlement_period, 'pro_7d_1',
      v_issued, p_actor, v_clean_reason, p_expires_at
    ) returning id into v_id;
    v_ids := array_append(v_ids, v_id);

    insert into private.featured_credits(
      owner_user_id, source, duration_hours, entitlement_period, period_slot,
      issued_at, issued_by, issue_reason, expires_at
    ) values (
      p_seller_user_id, 'subscription_pro', 168, p_entitlement_period, 'pro_7d_2',
      v_issued, p_actor, v_clean_reason, p_expires_at
    ) returning id into v_id;
    v_ids := array_append(v_ids, v_id);

    insert into private.featured_credits(
      owner_user_id, source, duration_hours, entitlement_period, period_slot,
      issued_at, issued_by, issue_reason, expires_at
    ) values (
      p_seller_user_id, 'subscription_pro', 72, p_entitlement_period, 'pro_3d_1',
      v_issued, p_actor, v_clean_reason, p_expires_at
    ) returning id into v_id;
    v_ids := array_append(v_ids, v_id);
  end if;

  return jsonb_build_object(
    'plan', p_plan,
    'entitlement_period', p_entitlement_period,
    'credit_ids', to_jsonb(v_ids),
    'count', array_length(v_ids, 1)
  );
end $$;
revoke all on function private.issue_subscription_credits(uuid, text, text, timestamptz, uuid, text)
  from public, anon, authenticated, service_role;

-- 7. Update public.my_featured_boosts() to include campaign_id, transferable, transfer_deadline, transfer_used, source.
-- Replace as padelhub_feature_reader (function owner) to preserve least-privilege ownership.
grant create on schema public to padelhub_feature_reader;
set local role padelhub_feature_reader;
create or replace function public.my_featured_boosts() returns jsonb
language sql stable security definer set search_path = '' as $$
  with latest as (
    select distinct on (c.listing_id) c
    from private.featured_campaigns c
    join public.listings l on l.id = c.listing_id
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
      (l.c).transfer_used as stored_transfer_used,
      (l.c).transferred_from_campaign_id as stored_from_id,
      (l.c).transferred_to_campaign_id as stored_to_id,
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
      and stored_transfer_deadline is not null
      and stored_transfer_deadline > statement_timestamp()
    ),
    'transfer_deadline', case
      when stored_transferable and not stored_transfer_used and stored_transfer_deadline > statement_timestamp()
      then stored_transfer_deadline else null end,
    'transfer_remaining_minutes', case
      when stored_transferable and not stored_transfer_used and stored_transfer_deadline > statement_timestamp()
      then ceil(extract(epoch from (stored_transfer_deadline - statement_timestamp())) / 60.0)::integer
      else 0 end,
    'transfer_used', stored_transfer_used,
    'transferred_from_campaign_id', stored_from_id,
    'transferred_to_campaign_id', stored_to_id
  )), '[]'::jsonb)
  from settled
$$;
reset role;
revoke create on schema public from padelhub_feature_reader;
revoke all on function public.my_featured_boosts() from public, anon, service_role;
grant execute on function public.my_featured_boosts() to authenticated;

-- 8. Owner-only Featured dashboard RPC: credits, campaigns, transfer opportunities, and inventory readiness.
create function public.my_featured_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' set timezone = 'UTC' as $$
declare
  viewer uuid := private.active_viewer_uid();
  observed timestamptz := statement_timestamp();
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
begin
  if viewer is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into prof from public.seller_profiles where user_id = viewer;
  if not found then
    return jsonb_build_object(
      'eligible_business', false,
      'profile_ready', false,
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

  -- Bounded category counts for the four equipment categories.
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

  -- Credits with live expiration evaluation (no cron needed).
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

  -- Open campaigns + active transfer opportunities.
  with owned as (
    select
      c.id as campaign_id,
      c.listing_id,
      l.title as listing_title,
      l.category as listing_category,
      l.status as listing_status,
      c.source,
      c.duration_hours,
      c.pause_reason,
      c.transferable,
      c.transfer_deadline,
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
        or (c.transferable and not c.transfer_used and c.transfer_deadline is not null and c.transfer_deadline > observed)
      )
    order by c.starts_at desc, c.id desc
    limit 60
  )
  select
    count(*) filter (where effective_state = 'running'),
    count(*) filter (where effective_state in ('paused_seller', 'paused_platform')),
    coalesce(jsonb_agg(jsonb_build_object(
      'campaign_id', campaign_id,
      'listing_id', listing_id,
      'listing_title', listing_title,
      'listing_category', listing_category,
      'source', source,
      'duration_hours', duration_hours,
      'close_reason', effective_close_reason,
      'transfer_deadline', transfer_deadline,
      'remaining_minutes', ceil(extract(epoch from (transfer_deadline - observed)) / 60.0)::integer,
      'pause_remaining_minutes', ceil(live_pause_remaining_ms / 60000.0)::integer
    ) order by transfer_deadline asc) filter (
      where transferable and not transfer_used and transfer_deadline is not null and transfer_deadline > observed
        and prof.account_status = 'active' and not has_pending_del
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
  into running_count, paused_count, transfers_json, campaigns_json
  from owned;

  return jsonb_build_object(
    'eligible_business', (prof.account_type = 'business' and prof.account_status = 'active' and not has_pending_del),
    'profile_ready', (prof.account_status = 'active' and prof.is_public and prof.public_contact_consent and has_whatsapp and not has_pending_del),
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
revoke all on function public.my_featured_dashboard() from public, anon, service_role;
grant execute on function public.my_featured_dashboard() to authenticated;

-- 9. Self-service Featured credit redemption (atomic, concurrency-safe, idempotent).
create function public.redeem_featured_credit(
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
  new_id uuid := gen_random_uuid();
begin
  if p_listing_id is null or p_credit_id is null or length(v_key) < 8 or length(v_key) > 128 then
    raise exception 'Invalid redemption request' using errcode = '22023';
  end if;

  -- Lock order: auth.users (via require_mutable_account) -> seller_profiles -> listings -> featured_credits.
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

  -- Lock target listing and verify ownership.
  select * into ad from public.listings where id = p_listing_id for update;
  if not found or ad.seller_id <> caller then
    raise exception 'Listing not found' using errcode = '42501';
  end if;

  -- Idempotency check under listing lock: replay returns the created campaign cleanly.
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

  -- Lock credit row and verify ownership, availability, duration, and expiration.
  select * into cred from private.featured_credits where id = p_credit_id for update;
  if not found or cred.owner_user_id <> caller then
    raise exception 'Credit not found' using errcode = '42501';
  end if;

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

  -- Verify listing eligibility.
  if ad.status <> 'active'
    or ad.seller_deleted_at is not null
    or ad.last_approved_content_version is distinct from ad.content_version
    or not private.featured_visible(p_listing_id) then
    raise exception 'Listing not eligible' using errcode = 'PT409';
  end if;

  -- Close any naturally expired open campaign on this listing before checking overlap.
  select * into existing from private.featured_campaigns
    where listing_id = p_listing_id and state <> 'closed'
    for update;
  if found then
    if existing.state <> 'paused_platform' and existing.ends_at <= started then
      perform private.apply_featured_transition(existing.id, started, 'closed', 'expired');
    else
      raise exception 'Already featured' using errcode = 'PT409';
    end if;
  end if;

  -- Require at least one eligible placement surface.
  if not private.featured_marketplace_has_inventory() then
    raise exception 'Insufficient inventory' using errcode = 'PT409';
  end if;

  duration_ms := cred.duration_hours::bigint * 3600000;

  insert into private.featured_campaigns(
    id, listing_id, approved_version,
    identity_category, identity_brand_slug, identity_brand_custom, identity_model,
    identity_confirmed_at, identity_confirmed_by,
    started_by, starts_at, duration_hours, remaining_ms,
    state, state_changed_at, ends_at, original_ends_at,
    credit_id, source, idempotency_key
  ) values (
    new_id, p_listing_id, ad.content_version,
    ad.category, ad.brand_slug, ad.brand_custom, ad.model,
    started, caller,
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

  update private.featured_inventory_state set is_eligible = true, changed_at = started
    where id and not is_eligible;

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
revoke all on function public.redeem_featured_credit(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.redeem_featured_credit(uuid, uuid, text) to authenticated;

-- 10. One-time Boost Transfer RPC (atomic, concurrency-safe, idempotent).
create function public.transfer_featured_campaign(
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
  new_id uuid := gen_random_uuid();
begin
  if p_source_campaign_id is null or p_destination_listing_id is null or length(v_key) < 8 or length(v_key) > 128 then
    raise exception 'Invalid transfer request' using errcode = '22023';
  end if;

  -- Lock order: auth.users -> seller_profiles -> listings (ordered by id) -> source campaign.
  perform private.require_mutable_account(caller);

  select * into prof from public.seller_profiles where user_id = caller for share;
  if not found or prof.account_status <> 'active' then
    raise exception 'Account unavailable' using errcode = '42501';
  end if;
  if not prof.is_public or not prof.public_contact_consent then
    raise exception 'Public profile and contact consent required' using errcode = 'PT409';
  end if;

  select whatsapp_e164 into ct_whatsapp from private.seller_contacts where user_id = caller;
  if ct_whatsapp is null or btrim(ct_whatsapp) = '' then
    raise exception 'WhatsApp contact required' using errcode = 'PT409';
  end if;

  -- Look up source campaign listing_id first (unsafely, then re-verify after deterministic locks).
  select * into src_camp from private.featured_campaigns where id = p_source_campaign_id;
  if not found then
    raise exception 'Campaign not found' using errcode = '42501';
  end if;
  if src_camp.listing_id = p_destination_listing_id then
    raise exception 'Cannot transfer to the same listing' using errcode = '22023';
  end if;

  -- Lock both listings in deterministic UUID order to prevent deadlocks.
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

  -- Lock the source campaign row for update.
  select * into src_camp from private.featured_campaigns where id = p_source_campaign_id for update;

  -- Idempotency check: replay returns the transferred campaign cleanly.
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

  now_ts := clock_timestamp();

  -- Verify source campaign transfer eligibility.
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
    -- Transfer deadline has elapsed; mark non-transferable cleanly.
    update private.featured_campaigns
      set transferable = false
      where id = src_camp.id;
    raise exception 'Transfer deadline expired' using errcode = 'PT409';
  end if;

  rem_ms := trunc(extract(epoch from (src_camp.transfer_deadline - now_ts)) * 1000)::bigint;
  if rem_ms <= 0 then
    raise exception 'Transfer deadline expired' using errcode = 'PT409';
  end if;
  -- Guard against exceeding the original campaign's bound.
  rem_ms := least(rem_ms, src_camp.duration_hours::bigint * 3600000 + src_camp.downtime_extended_ms);

  -- Verify destination listing eligibility.
  if dst_listing.status <> 'active'
    or dst_listing.seller_deleted_at is not null
    or dst_listing.last_approved_content_version is distinct from dst_listing.content_version
    or not private.featured_visible(p_destination_listing_id) then
    raise exception 'Destination listing not eligible' using errcode = 'PT409';
  end if;

  -- Close any naturally expired open campaign on destination before checking overlap.
  select * into existing_dst from private.featured_campaigns
    where listing_id = p_destination_listing_id and state <> 'closed'
    for update;
  if found then
    if existing_dst.state <> 'paused_platform' and existing_dst.ends_at <= now_ts then
      perform private.apply_featured_transition(existing_dst.id, now_ts, 'closed', 'expired');
    else
      raise exception 'Destination already featured' using errcode = 'PT409';
    end if;
  end if;

  -- Require at least one eligible placement surface.
  if not private.featured_marketplace_has_inventory() then
    raise exception 'Insufficient inventory' using errcode = 'PT409';
  end if;

  insert into private.featured_campaigns(
    id, listing_id, approved_version,
    identity_category, identity_brand_slug, identity_brand_custom, identity_model,
    identity_confirmed_at, identity_confirmed_by,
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
    now_ts, caller,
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
        transferred_at = now_ts
    where id = src_camp.id;

  update private.featured_inventory_state set is_eligible = true, changed_at = now_ts
    where id and not is_eligible;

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
revoke all on function public.transfer_featured_campaign(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.transfer_featured_campaign(uuid, uuid, text) to authenticated;

-- 11. Admin Featured Credit & Campaign Management RPCs (MFA-verified admin-only via admin_bulk_require_caller).

create function public.admin_featured_seller_summary(p_seller_public_id uuid) returns jsonb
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
      c.source,
      c.credit_id,
      c.duration_hours,
      c.starts_at,
      c.pause_reason,
      c.transferable,
      c.transfer_deadline,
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
    'transferable', (transferable and not transfer_used and transfer_deadline is not null and transfer_deadline > observed),
    'transfer_deadline', transfer_deadline,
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

create function public.admin_featured_grant_credit(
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
  v_issued timestamptz := clock_timestamp();
  v_existing private.featured_credits;
  v_new_id uuid;
  v_sub_result jsonb;
begin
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

  -- Monthly subscription entitlement issuance (Starter: 1x3d, Pro: 2x7d + 1x3d).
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

  -- Single credit grant (standalone, complimentary, replacement).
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

create function public.admin_featured_revoke_credit(
  p_credit_id uuid,
  p_reason text
) returns void
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  v_reason text := btrim(coalesce(p_reason, ''));
  cred private.featured_credits;
  now_ts timestamptz := clock_timestamp();
begin
  if p_credit_id is null or length(v_reason) < 3 or length(v_reason) > 500 then
    raise exception 'Administrative reason required' using errcode = '22023';
  end if;

  select * into cred from private.featured_credits where id = p_credit_id for update;
  if not found then
    raise exception 'Credit not found' using errcode = 'PT404';
  end if;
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

create function public.admin_featured_extend_campaign(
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
  now_ts timestamptz := clock_timestamp();
  add_ms bigint;
  new_rem_ms bigint;
  new_ends_at timestamptz;
  ext_id uuid;
begin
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

revoke all on function
  public.admin_featured_seller_summary(uuid),
  public.admin_featured_grant_credit(uuid, text, integer, text, text, timestamptz, text),
  public.admin_featured_revoke_credit(uuid, text),
  public.admin_featured_extend_campaign(uuid, integer, text, text)
  from public, anon, authenticated, service_role;
grant execute on function
  public.admin_featured_seller_summary(uuid),
  public.admin_featured_grant_credit(uuid, text, integer, text, text, timestamptz, text),
  public.admin_featured_revoke_credit(uuid, text),
  public.admin_featured_extend_campaign(uuid, integer, text, text)
  to authenticated;

notify pgrst, 'reload schema';
commit;
