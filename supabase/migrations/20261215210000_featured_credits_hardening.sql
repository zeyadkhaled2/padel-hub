-- Agent B · Featured Ads Credits Hardening (B01, B02, B03, B04, B05).
-- Forward migration layered cleanly on top of 20261215180000_featured_credits_and_transfers.sql.
-- Does not alter Phase 1 rotation, pause protection, or Agent A's lock/switch scope.
begin;
set local lock_timeout = '3s';

-- 1. Calendar-month bounds helper in Africa/Cairo (B01).
-- Validates real YYYY-MM calendar months (handles leap years, year rollover, and Egypt DST).
-- Returns [period_start, period_end) as absolute UTC timestamptz instants.
create function private.featured_period_bounds(p_period text)
returns table (period_start timestamptz, period_end timestamptz)
language plpgsql immutable set search_path = '' as $$
declare
  v_year integer;
  v_month integer;
  v_start_date date;
  v_end_date date;
begin
  if p_period is null or p_period !~ '^[0-9]{4}-[0-9]{2}$' then
    raise exception 'Invalid entitlement period' using errcode = '22023';
  end if;
  v_year := substring(p_period from 1 for 4)::integer;
  v_month := substring(p_period from 6 for 2)::integer;
  if v_year < 2025 or v_year > 2100 or v_month < 1 or v_month > 12 then
    raise exception 'Invalid entitlement period' using errcode = '22023';
  end if;

  v_start_date := make_date(v_year, v_month, 1);
  v_end_date := (v_start_date + interval '1 month')::date;

  return query select
    (v_start_date::timestamp at time zone 'Africa/Cairo'),
    (v_end_date::timestamp at time zone 'Africa/Cairo');
end $$;
revoke all on function private.featured_period_bounds(text)
  from public, anon, authenticated, service_role;

-- 2. Add valid_from to private.featured_credits, enforce monthly expiry, and unify cross-plan slots (B01, B02).
alter table private.featured_credits
  add column valid_from timestamptz;

update private.featured_credits
  set valid_from = issued_at
  where valid_from is null;

alter table private.featured_credits
  alter column valid_from set not null,
  alter column valid_from set default clock_timestamp();

-- Replace old expires_at > issued_at constraint with valid_from-based window check + mandatory monthly expiry.
do $$
declare
  con_name text;
begin
  select c.conname into con_name
  from pg_constraint c
  where c.conrelid = 'private.featured_credits'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%expires_at%'
    and pg_get_constraintdef(c.oid) like '%issued_at%'
  limit 1;
  if con_name is not null then
    execute format('alter table private.featured_credits drop constraint %I', con_name);
  end if;
end $$;

-- Normalize any pre-existing pilot monthly slot names to canonical cross-plan slots if non-conflicting.
update private.featured_credits
  set period_slot = case period_slot
    when 'starter_3d_1' then 'monthly_3d_1'
    when 'pro_3d_1' then 'monthly_3d_1'
    when 'pro_7d_1' then 'monthly_7d_1'
    when 'pro_7d_2' then 'monthly_7d_2'
    else period_slot
  end
  where period_slot in ('starter_3d_1', 'pro_3d_1', 'pro_7d_1', 'pro_7d_2');

-- Enforce ONE monthly allowance per business across ALL plan sources (Starter + Pro share monthly_3d_1).
drop index if exists private.featured_credits_monthly_unique;
create unique index featured_credits_monthly_unique
  on private.featured_credits(owner_user_id, entitlement_period, period_slot)
  where entitlement_period is not null;

alter table private.featured_credits
  add constraint featured_credits_window_valid
    check (expires_at is null or expires_at > valid_from),
  add constraint featured_credits_monthly_requires_expiry
    check (
      source not in ('subscription_starter', 'subscription_pro')
      or (entitlement_period is not null and period_slot is not null and expires_at is not null)
    );

create index featured_credits_owner_active_lookup
  on private.featured_credits(owner_user_id, status, valid_from, expires_at, duration_hours);

-- 3. Admin idempotency ledger with normalized payload matching (B04).
create table private.featured_admin_idempotency (
  action text not null check (action in ('grant_credit', 'extend_campaign')),
  target_id text not null,
  idempotency_key text not null check (length(btrim(idempotency_key)) between 8 and 128),
  actor uuid not null,
  request_payload jsonb not null,
  response jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (action, target_id, idempotency_key)
);

alter table private.featured_admin_idempotency enable row level security;
alter table private.featured_admin_idempotency force row level security;
revoke all on private.featured_admin_idempotency
  from public, anon, authenticated, service_role;
create policy featured_admin_idempotency_manage on private.featured_admin_idempotency
  to postgres using (true) with check (true);

-- 4. Update private.issue_subscription_credits for Africa/Cairo calendar-month bounds (B01)
--    and cross-plan single monthly allowance with Starter -> Pro delta upgrade (B02).
create or replace function private.issue_subscription_credits(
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
  v_bounds record;
  v_ids uuid[] := array[]::uuid[];
  v_id uuid;
  v_clean_reason text := btrim(coalesce(p_reason, ''));
  v_has_3d boolean;
  v_has_7d_1 boolean;
  v_has_7d_2 boolean;
  v_is_upgrade boolean := false;
begin
  if p_plan not in ('starter', 'pro') then
    raise exception 'Plan has no included Featured credits' using errcode = '22023';
  end if;
  if length(v_clean_reason) < 3 or length(v_clean_reason) > 500 then
    raise exception 'Administrative reason required' using errcode = '22023';
  end if;

  -- Authoritatively derive [valid_from, expires_at) from real calendar month in Africa/Cairo.
  select * into v_bounds from private.featured_period_bounds(p_entitlement_period);

  -- Reject mismatched manual expiry on monthly credits; null lets the DB set the exact calendar end.
  if p_expires_at is not null and p_expires_at <> v_bounds.period_end then
    raise exception 'Monthly credit expiry must match Africa/Cairo calendar month end' using errcode = '22023';
  end if;

  -- Reject issuing an already-ended past calendar month.
  if v_bounds.period_end <= v_issued then
    raise exception 'Entitlement period has already ended' using errcode = '22023';
  end if;

  -- Serialize same-seller monthly grants/upgrades against concurrent sessions.
  perform 1 from public.seller_profiles where user_id = p_seller_user_id for update;
  if not found then
    raise exception 'Seller not found' using errcode = 'PT404';
  end if;

  -- Inspect all existing slots for this business & month (including redeemed, revoked, or expired).
  select
    exists(select 1 from private.featured_credits where owner_user_id = p_seller_user_id and entitlement_period = p_entitlement_period and period_slot = 'monthly_3d_1'),
    exists(select 1 from private.featured_credits where owner_user_id = p_seller_user_id and entitlement_period = p_entitlement_period and period_slot = 'monthly_7d_1'),
    exists(select 1 from private.featured_credits where owner_user_id = p_seller_user_id and entitlement_period = p_entitlement_period and period_slot = 'monthly_7d_2')
  into v_has_3d, v_has_7d_1, v_has_7d_2;

  if p_plan = 'starter' then
    if v_has_3d then
      raise exception 'Monthly allowance already granted for this period' using errcode = '23505';
    end if;

    insert into private.featured_credits(
      owner_user_id, source, duration_hours, entitlement_period, period_slot,
      issued_at, valid_from, issued_by, issue_reason, expires_at
    ) values (
      p_seller_user_id, 'subscription_starter', 72, p_entitlement_period, 'monthly_3d_1',
      v_issued, v_bounds.period_start, p_actor, v_clean_reason, v_bounds.period_end
    ) returning id into v_id;
    v_ids := array_append(v_ids, v_id);
  else
    -- Pro: grant only missing slots. If Starter already granted monthly_3d_1 (even if spent or revoked),
    -- only the two missing 168h credits are added. Never silently reissue a revoked slot.
    if v_has_7d_1 and v_has_7d_2 then
      raise exception 'Monthly Pro allowance already granted for this period' using errcode = '23505';
    end if;

    v_is_upgrade := v_has_3d;

    if not v_has_3d then
      insert into private.featured_credits(
        owner_user_id, source, duration_hours, entitlement_period, period_slot,
        issued_at, valid_from, issued_by, issue_reason, expires_at
      ) values (
        p_seller_user_id, 'subscription_pro', 72, p_entitlement_period, 'monthly_3d_1',
        v_issued, v_bounds.period_start, p_actor, v_clean_reason, v_bounds.period_end
      ) returning id into v_id;
      v_ids := array_append(v_ids, v_id);
    end if;

    if not v_has_7d_1 then
      insert into private.featured_credits(
        owner_user_id, source, duration_hours, entitlement_period, period_slot,
        issued_at, valid_from, issued_by, issue_reason, expires_at
      ) values (
        p_seller_user_id, 'subscription_pro', 168, p_entitlement_period, 'monthly_7d_1',
        v_issued, v_bounds.period_start, p_actor, v_clean_reason, v_bounds.period_end
      ) returning id into v_id;
      v_ids := array_append(v_ids, v_id);
    end if;

    if not v_has_7d_2 then
      insert into private.featured_credits(
        owner_user_id, source, duration_hours, entitlement_period, period_slot,
        issued_at, valid_from, issued_by, issue_reason, expires_at
      ) values (
        p_seller_user_id, 'subscription_pro', 168, p_entitlement_period, 'monthly_7d_2',
        v_issued, v_bounds.period_start, p_actor, v_clean_reason, v_bounds.period_end
      ) returning id into v_id;
      v_ids := array_append(v_ids, v_id);
    end if;
  end if;

  return jsonb_build_object(
    'plan', p_plan,
    'entitlement_period', p_entitlement_period,
    'valid_from', v_bounds.period_start,
    'expires_at', v_bounds.period_end,
    'upgrade_delta', v_is_upgrade,
    'credit_ids', to_jsonb(v_ids),
    'count', coalesce(array_length(v_ids, 1), 0)
  );
end $$;
revoke all on function private.issue_subscription_credits(uuid, text, text, timestamptz, uuid, text)
  from public, anon, authenticated, service_role;

-- 5. Update public.redeem_featured_credit to enforce valid_from <= now < expires_at after lock acquisition (B01).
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

  -- Lock credit row, inventory state, runtime switch, and open campaign in canonical order (A04/A06/A07).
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

  -- Sample authoritative time AFTER all locks are acquired (A07).
  started := clock_timestamp();

  if cred.status <> 'available' or cred.redeemed_campaign_id is not null then
    raise exception 'Credit unavailable' using errcode = 'PT409';
  end if;
  if cred.valid_from > started then
    raise exception 'Credit not yet active' using errcode = 'PT409';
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
revoke all on function public.redeem_featured_credit(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.redeem_featured_credit(uuid, uuid, text) to authenticated;

-- 6. Update public.my_featured_dashboard() to aggregate across ALL rows BEFORE bounding history (B03, B05).
--    All available + future credits and all valid transfers are always reachable, even beyond 60 rows.
create or replace function public.my_featured_dashboard() returns jsonb
language plpgsql volatile security definer set search_path = '' set timezone = 'UTC' as $$
declare
  viewer uuid := private.active_viewer_uid();
  observed timestamptz := clock_timestamp();
  prof public.seller_profiles;
  has_pending_del boolean := false;
  has_whatsapp boolean := false;
  hp_count integer := 0;
  cat_counts jsonb := '{}'::jsonb;
  credits_json jsonb := '[]'::jsonb;
  avail_3d integer := 0;
  avail_7d integer := 0;
  future_3d integer := 0;
  future_7d integer := 0;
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
      'future_3d', 0,
      'future_7d', 0,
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

  -- Exact totals across ALL credits for this owner (no LIMIT before aggregation).
  with all_cr as (
    select
      fc.id,
      fc.source,
      fc.duration_hours,
      fc.entitlement_period,
      fc.issued_at,
      fc.valid_from,
      fc.expires_at,
      fc.redeemed_at,
      fc.redeemed_campaign_id,
      case
        when fc.status = 'available' and fc.expires_at is not null and fc.expires_at <= observed then 'expired'
        when fc.status = 'available' and fc.valid_from > observed then 'future'
        else fc.status
      end as effective_status
    from private.featured_credits fc
    where fc.owner_user_id = viewer
  ),
  -- Keep ALL available & future credits reachable, plus up to 60 most recent historical rows.
  visible_cr as (
    (
      select * from all_cr
      where effective_status in ('available', 'future')
    )
    union all
    (
      select * from all_cr
      where effective_status not in ('available', 'future')
      order by issued_at desc, id desc
      limit 60
    )
  )
  select
    (select count(*) from all_cr where effective_status = 'available' and duration_hours = 72),
    (select count(*) from all_cr where effective_status = 'available' and duration_hours = 168),
    (select count(*) from all_cr where effective_status = 'future' and duration_hours = 72),
    (select count(*) from all_cr where effective_status = 'future' and duration_hours = 168),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id,
        'source', source,
        'duration_hours', duration_hours,
        'status', effective_status,
        'entitlement_period', entitlement_period,
        'issued_at', issued_at,
        'valid_from', valid_from,
        'expires_at', expires_at,
        'redeemed_at', redeemed_at,
        'redeemed_campaign_id', redeemed_campaign_id
      ) order by
        case effective_status when 'available' then 0 when 'future' then 1 else 2 end,
        expires_at asc nulls last,
        valid_from asc,
        issued_at asc,
        id asc
      )
      from visible_cr
    ), '[]'::jsonb)
  into avail_3d, avail_7d, future_3d, future_7d, credits_json;

  -- Exact counts & full reachability for ALL open campaigns and ALL valid transfers (no LIMIT).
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
    ) order by starts_at desc, campaign_id desc) filter (where effective_state <> 'closed'), '[]'::jsonb)
  into running_count, paused_count, transfers_json, campaigns_json
  from owned;

  return jsonb_build_object(
    'runtime_enabled', private.featured_is_enabled(),
    'eligible_business', (prof.account_type = 'business' and prof.account_status = 'active' and not has_pending_del),
    'profile_ready', (prof.account_status = 'active' and prof.is_public and prof.public_contact_consent and has_whatsapp and not has_pending_del),
    'account_conversion_hold', (
      prof.account_type <> 'business' and prof.account_status = 'active' and not has_pending_del
      and exists (
        select 1 from private.featured_campaigns c join public.listings l on l.id = c.listing_id
        where l.seller_id = viewer and c.transferable and not c.transfer_used
          and l.seller_deleted_at is null and l.status in ('sold', 'traded') and l.status = c.close_reason
          and c.transfer_deadline is not null and (c.outage_paused_at is not null or c.transfer_deadline > observed)
      )
    ),
    'available_3d', avail_3d,
    'available_7d', avail_7d,
    'future_3d', future_3d,
    'future_7d', future_7d,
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

-- 7. Update public.admin_featured_seller_summary to aggregate across ALL rows BEFORE limiting history (B03, B05).
create or replace function public.admin_featured_seller_summary(p_seller_public_id uuid) returns jsonb
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  prof public.seller_profiles;
  observed timestamptz := clock_timestamp();
  avail_3d integer := 0;
  avail_7d integer := 0;
  future_3d integer := 0;
  future_7d integer := 0;
  running_count integer := 0;
  paused_count integer := 0;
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

  with all_cr as (
    select
      fc.*,
      case
        when fc.status = 'available' and fc.expires_at is not null and fc.expires_at <= observed then 'expired'
        when fc.status = 'available' and fc.valid_from > observed then 'future'
        else fc.status
      end as effective_status
    from private.featured_credits fc
    where fc.owner_user_id = prof.user_id
  ),
  bounded_cr as (
    (
      select * from all_cr where effective_status in ('available', 'future')
    )
    union all
    (
      select * from all_cr where effective_status not in ('available', 'future')
      order by issued_at desc, id desc
      limit 100
    )
  )
  select
    (select count(*) from all_cr where effective_status = 'available' and duration_hours = 72),
    (select count(*) from all_cr where effective_status = 'available' and duration_hours = 168),
    (select count(*) from all_cr where effective_status = 'future' and duration_hours = 72),
    (select count(*) from all_cr where effective_status = 'future' and duration_hours = 168),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id,
        'source', source,
        'duration_hours', duration_hours,
        'status', effective_status,
        'entitlement_period', entitlement_period,
        'period_slot', period_slot,
        'issued_at', issued_at,
        'valid_from', valid_from,
        'issued_by', issued_by,
        'issue_reason', issue_reason,
        'expires_at', expires_at,
        'redeemed_at', redeemed_at,
        'redeemed_campaign_id', redeemed_campaign_id,
        'revoked_at', revoked_at,
        'revoke_reason', revoke_reason
      ) order by
        case effective_status when 'available' then 0 when 'future' then 1 else 2 end,
        issued_at desc, id desc
      )
      from bounded_cr
    ), '[]'::jsonb)
  into avail_3d, avail_7d, future_3d, future_7d, credits_json;

  with all_cp as (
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
      c.transferable and l.seller_deleted_at is null and l.status in ('sold','traded')
        and l.status=c.close_reason as transferable,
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
  ),
  bounded_cp as (
    (
      select * from all_cp
      where effective_state <> 'closed'
         or (transferable and not transfer_used and transfer_deadline is not null and (outage_paused_at is not null or transfer_deadline > observed))
    )
    union all
    (
      select * from all_cp
      where effective_state = 'closed'
        and not (transferable and not transfer_used and transfer_deadline is not null and (outage_paused_at is not null or transfer_deadline > observed))
      order by starts_at desc, id desc
      limit 100
    )
  )
  select
    (select count(*) from all_cp where effective_state = 'running'),
    (select count(*) from all_cp where effective_state in ('paused_seller', 'paused_platform')),
    coalesce((
      select jsonb_agg(jsonb_build_object(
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
        'transferable', (transferable and not transfer_used and transfer_deadline is not null and (outage_paused_at is not null or transfer_deadline > observed)),
        'outage_paused', outage_paused_at is not null,
        'transfer_remaining_minutes', greatest(0,ceil(extract(epoch from (transfer_deadline - coalesce(outage_paused_at, observed))) / 60.0)::integer),
        'transfer_deadline', transfer_deadline,
        'transfer_used', transfer_used,
        'transferred_from_campaign_id', transferred_from_campaign_id,
        'transferred_to_campaign_id', transferred_to_campaign_id,
        'transferred_at', transferred_at,
        'downtime_extended_hours', round(downtime_extended_ms / 3600000.0)::integer
      ) order by starts_at desc, id desc)
      from bounded_cp
    ), '[]'::jsonb)
  into running_count, paused_count, campaigns_json;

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
    'future_3d', future_3d,
    'future_7d', future_7d,
    'running_count', running_count,
    'paused_count', paused_count,
    'credits', credits_json,
    'campaigns', campaigns_json,
    'transfers', transfers_json,
    'extensions', extensions_json
  );
end $$;

-- 8. Update public.admin_featured_grant_credit with normalized payload idempotency (B04)
--    and Africa/Cairo calendar-month bounds + Starter->Pro upgrade delta (B01, B02).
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
  v_period text := nullif(btrim(coalesce(p_entitlement_period, '')), '');
  v_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_issued timestamptz;
  v_payload jsonb;
  v_idem private.featured_admin_idempotency;
  v_new_id uuid;
  v_response jsonb;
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
  if p_source not in ('subscription_starter', 'subscription_pro', 'standalone', 'complimentary') then
    raise exception 'Invalid credit source' using errcode = '22023';
  end if;
  if v_key is not null and (length(v_key) < 8 or length(v_key) > 128) then
    raise exception 'Invalid idempotency key' using errcode = '22023';
  end if;

  -- Lock seller row first so concurrent grants/retries serialize cleanly.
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

  v_payload := jsonb_build_object(
    'seller_public_id', p_seller_public_id,
    'source', p_source,
    'duration_hours', case when p_source in ('subscription_starter', 'subscription_pro') then null else p_duration_hours end,
    'entitlement_period', v_period,
    'expires_at', p_expires_at,
    'reason', v_reason
  );

  if v_key is not null then
    select * into v_idem from private.featured_admin_idempotency
      where action = 'grant_credit'
        and target_id = prof.user_id::text
        and idempotency_key = v_key;
    if found then
      if v_idem.request_payload = v_payload then
        return v_idem.response || jsonb_build_object('idempotent_replay', true);
      end if;
      raise exception 'Idempotency key conflict' using errcode = 'PT409';
    end if;
  end if;

  v_issued := clock_timestamp();

  -- Monthly subscription entitlement issuance (Starter: 1x3d, Pro: 1x3d + 2x7d, upgrade adds only missing 7d).
  if p_source in ('subscription_starter', 'subscription_pro') then
    v_response := private.issue_subscription_credits(
      prof.user_id,
      case when p_source = 'subscription_starter' then 'starter' else 'pro' end,
      v_period,
      p_expires_at,
      actor,
      v_reason
    );

    insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, after_state, reason)
    values (
      actor, 'admin', 'featured.credit_grant', 'profile', prof.user_id::text,
      v_response || jsonb_build_object('source', p_source),
      v_reason
    );

    if v_key is not null then
      insert into private.featured_admin_idempotency(action, target_id, idempotency_key, actor, request_payload, response)
      values ('grant_credit', prof.user_id::text, v_key, actor, v_payload, v_response);
    end if;

    return v_response || jsonb_build_object('idempotent_replay', false);
  end if;

  -- Single credit grant (standalone, complimentary). Standalone expiry remains optional.
  if p_duration_hours not in (72, 168) then
    raise exception 'Invalid duration' using errcode = '22023';
  end if;
  if p_expires_at is not null and p_expires_at <= v_issued then
    raise exception 'Expiration must be in the future' using errcode = '22023';
  end if;

  insert into private.featured_credits(
    owner_user_id, source, duration_hours, issued_at, valid_from, issued_by, issue_reason, expires_at, idempotency_key
  ) values (
    prof.user_id, p_source, p_duration_hours, v_issued, v_issued, actor, v_reason, p_expires_at, v_key
  ) returning id into v_new_id;

  v_response := jsonb_build_object(
    'credit_id', v_new_id,
    'source', p_source,
    'duration_hours', p_duration_hours,
    'valid_from', v_issued,
    'expires_at', p_expires_at
  );

  insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, after_state, reason)
  values (
    actor, 'admin', 'featured.credit_grant', 'profile', prof.user_id::text,
    v_response,
    v_reason
  );

  if v_key is not null then
    insert into private.featured_admin_idempotency(action, target_id, idempotency_key, actor, request_payload, response)
    values ('grant_credit', prof.user_id::text, v_key, actor, v_payload, v_response);
  end if;

  return v_response || jsonb_build_object('idempotent_replay', false);
end $$;

-- 9. Update public.admin_featured_extend_campaign with normalized payload idempotency (B04)
--    and fresh post-lock timestamp sampling.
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
  v_payload jsonb;
  v_idem private.featured_admin_idempotency;
  c private.featured_campaigns;
  snap record;
  now_ts timestamptz;
  add_ms bigint;
  new_rem_ms bigint;
  new_ends_at timestamptz;
  ext_id uuid;
  v_response jsonb;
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

  -- Lock campaign row FIRST, then sample authoritative timestamp and check idempotency.
  select * into c from private.featured_campaigns where id = p_campaign_id for update;
  if not found then
    raise exception 'Campaign not found' using errcode = 'PT404';
  end if;

  v_payload := jsonb_build_object(
    'campaign_id', p_campaign_id,
    'add_hours', p_add_hours,
    'reason', v_reason
  );

  if v_key is not null then
    select * into v_idem from private.featured_admin_idempotency
      where action = 'extend_campaign'
        and target_id = p_campaign_id::text
        and idempotency_key = v_key;
    if found then
      if v_idem.request_payload = v_payload then
        return v_idem.response || jsonb_build_object('idempotent_replay', true);
      end if;
      raise exception 'Idempotency key conflict' using errcode = 'PT409';
    end if;
  end if;

  now_ts := clock_timestamp();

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

  v_response := jsonb_build_object(
    'extension_id', ext_id,
    'campaign_id', c.id,
    'added_hours', p_add_hours,
    'ends_at', new_ends_at
  );

  insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, before_state, after_state, reason)
  values (
    actor, 'admin', 'featured.extend', 'listing', c.listing_id::text,
    jsonb_build_object('campaign_id', c.id, 'remaining_ms', snap.live_remaining_ms, 'ends_at', c.ends_at),
    jsonb_build_object('campaign_id', c.id, 'extension_id', ext_id, 'added_hours', p_add_hours, 'remaining_ms', new_rem_ms, 'ends_at', new_ends_at),
    v_reason
  );

  if v_key is not null then
    insert into private.featured_admin_idempotency(action, target_id, idempotency_key, actor, request_payload, response)
    values ('extend_campaign', p_campaign_id::text, v_key, actor, v_payload, v_response);
  end if;

  return v_response || jsonb_build_object('idempotent_replay', false);
end $$;

notify pgrst, 'reload schema';
commit;
