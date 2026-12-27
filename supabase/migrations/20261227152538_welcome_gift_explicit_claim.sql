-- Raketna Welcome Gift | 250 Points — Explicit Claim Migration (forward-only).
-- Removes automatic welcome-point granting on Rewards dashboard reads and introduces:
--   1. public.get_my_rewards_dashboard() (read-only; adds welcome_claimed & welcome_eligible)
--   2. public.get_welcome_gift_state() (narrow anon/authenticated eligibility read)
--   3. public.claim_welcome_gift() (explicit, atomic, idempotent server-authorized claim)
begin;
set local lock_timeout = '3s';

-- 1. Replace get_my_rewards_dashboard() so reading the dashboard or My Profile
--    NEVER automatically grants welcome points.
create or replace function public.get_my_rewards_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  caller uuid := private.verified_auth_caller();
  now_ts timestamptz := statement_timestamp();
  win record;
  settings public.platform_settings;
  prof public.seller_profiles;
  acct private.reward_accounts;
  has_pending_del boolean := false;
  has_whatsapp boolean := false;
  has_active_ad boolean := false;
  is_eligible_personal boolean := false;
  v_welcome_enabled boolean := false;
  v_welcome_points integer := 250;
  v_welcome_claimed boolean := false;
  v_welcome_eligible boolean := false;
  v_spendable integer := 0;
  v_lifetime integer := 0;
  v_collected_action text := null;
  v_share_eligible boolean := false;
  v_share_reason text := null;
  v_boost_listings jsonb := '[]'::jsonb;
  v_redemptions jsonb := '[]'::jsonb;
  v_activity jsonb := '[]'::jsonb;
  v_featured_enabled boolean := private.featured_is_enabled();
  v_inventory_ok boolean := private.featured_marketplace_has_inventory();
begin
  select * into win from private.cairo_week_window(now_ts);
  select * into settings from public.platform_settings where id;
  v_welcome_enabled := coalesce(settings.rewards_welcome_grant_enabled, false);
  v_welcome_points := coalesce(settings.rewards_welcome_grant_points, 250);

  select * into prof from public.seller_profiles where user_id = caller;
  if not found then
    return jsonb_build_object(
      'has_profile', false,
      'eligible_personal', false,
      'account_type', null,
      'account_status', null,
      'is_public', false,
      'spendable_balance', 0,
      'lifetime_earned', 0,
      'custom_avatar_unlocked', false,
      'can_upload_custom_avatar', false,
      'welcome_grant_enabled', v_welcome_enabled,
      'welcome_grant_points', v_welcome_points,
      'welcome_granted_now', false,
      'welcome_claimed', false,
      'welcome_eligible', false,
      'welcome_notice_dismissed', false,
      'featured_enabled', v_featured_enabled,
      'featured_inventory_eligible', v_inventory_ok,
      'weekly_share', jsonb_build_object(
        'collected_this_week', false,
        'collected_action', null,
        'eligible', false,
        'ineligible_reason', 'profile_required',
        'week_key', win.week_key,
        'next_reset_at', win.next_reset_at,
        'allowance_points', 50,
        'has_active_ad', false
      ),
      'eligible_boost_listings', '[]'::jsonb,
      'redemptions', '[]'::jsonb,
      'recent_activity', '[]'::jsonb
    );
  end if;

  select exists (
    select 1 from private.account_deletion_requests
    where user_id = caller and status = 'pending'
  ) into has_pending_del;

  select exists (
    select 1 from private.seller_contacts
    where user_id = caller and whatsapp_e164 is not null and btrim(whatsapp_e164) <> ''
  ) into has_whatsapp;

  is_eligible_personal := (
    prof.account_type = 'individual'
    and prof.account_status = 'active'
    and not has_pending_del
  );

  -- Read-only: never grant welcome points on dashboard or profile loads.
  select * into acct from private.reward_accounts where user_id = caller;

  select exists (
    select 1 from private.reward_ledger
    where user_id = caller
      and unique_grant_key = 'welcome:' || caller::text
  ) into v_welcome_claimed;

  v_welcome_eligible := (
    is_eligible_personal
    and v_welcome_enabled
    and v_welcome_points > 0
    and not v_welcome_claimed
  );

  select
    coalesce(sum(points_delta), 0)::integer,
    coalesce(sum(points_delta) filter (where counts_toward_lifetime), 0)::integer
  into v_spendable, v_lifetime
  from private.reward_ledger
  where user_id = caller;

  select share_action into v_collected_action
  from private.reward_ledger
  where user_id = caller
    and unique_grant_key = 'share:' || caller::text || ':' || win.week_key
  limit 1;

  select exists (
    select 1 from public.listings l
    where l.seller_id = caller
      and l.status = 'active'
      and l.seller_deleted_at is null
      and private.featured_visible(l.id)
  ) into has_active_ad;

  if not is_eligible_personal then
    v_share_eligible := false;
    v_share_reason := case
      when prof.account_type = 'business' then 'business_account'
      else 'account_unavailable'
    end;
  elsif not prof.is_public then
    v_share_eligible := false;
    v_share_reason := 'profile_private';
  elsif not has_active_ad then
    v_share_eligible := false;
    v_share_reason := 'active_ad_required';
  else
    v_share_eligible := true;
    v_share_reason := null;
  end if;

  if is_eligible_personal and prof.is_public and prof.public_contact_consent and has_whatsapp then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', l.id,
      'title', l.title,
      'category', l.category,
      'offer_type', l.offer_type,
      'price_egp', l.price_egp
    ) order by l.published_at desc nulls last, l.id desc), '[]'::jsonb)
    into v_boost_listings
    from public.listings l
    where l.seller_id = caller
      and l.status = 'active'
      and l.seller_deleted_at is null
      and l.last_approved_content_version = l.content_version
      and private.featured_visible(l.id)
      and not exists (
        select 1 from private.featured_campaigns c
        where c.listing_id = l.id
          and c.state <> 'closed'
          and (c.state = 'paused_platform' or c.ends_at > now_ts)
      );
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'reward_type', r.reward_type,
    'points_spent', r.points_spent,
    'status', case
      when r.reward_type = 'custom_avatar' then 'completed'
      when r.campaign_id is null then r.status
      when snap.effective_state = 'running' then 'active'
      when snap.effective_state in ('paused_seller', 'paused_platform') then 'paused'
      when snap.effective_close_reason = 'expired' then 'expired'
      else 'closed'
    end,
    'close_reason', snap.effective_close_reason,
    'listing_id', r.listing_id,
    'listing_title', coalesce(l.title, r.listing_title_snapshot),
    'campaign_id', r.campaign_id,
    'duration_hours', r.duration_hours,
    'ends_at', snap.effective_ends_at,
    'created_at', r.created_at
  ) order by r.created_at desc, r.id desc), '[]'::jsonb)
  into v_redemptions
  from (
    select * from private.reward_redemptions
    where user_id = caller
    order by created_at desc, id desc
    limit 50
  ) r
  left join public.listings l on l.id = r.listing_id
  left join private.featured_campaigns fc on fc.id = r.campaign_id
  left join lateral private.featured_live_snapshot(fc, now_ts) snap on fc.id is not null;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', rl.id,
    'entry_type', rl.entry_type,
    'points_delta', rl.points_delta,
    'counts_toward_lifetime', rl.counts_toward_lifetime,
    'share_action', rl.share_action,
    'week_key', rl.week_key,
    'reason', rl.reason,
    'created_at', rl.created_at
  ) order by rl.created_at desc, rl.id desc), '[]'::jsonb)
  into v_activity
  from (
    select * from private.reward_ledger
    where user_id = caller
    order by created_at desc, id desc
    limit 30
  ) rl;

  return jsonb_build_object(
    'has_profile', true,
    'username', prof.username,
    'public_id', prof.public_id,
    'eligible_personal', is_eligible_personal,
    'account_type', prof.account_type,
    'account_status', prof.account_status,
    'is_public', prof.is_public,
    'public_contact_consent', prof.public_contact_consent,
    'has_whatsapp', has_whatsapp,
    'spendable_balance', greatest(v_spendable, 0),
    'lifetime_earned', greatest(v_lifetime, 0),
    'custom_avatar_unlocked', coalesce(acct.custom_avatar_unlocked, false),
    'can_upload_custom_avatar', (
      prof.account_status = 'active'
      and not has_pending_del
      and (prof.account_type = 'business' or coalesce(acct.custom_avatar_unlocked, false))
    ),
    'welcome_grant_enabled', v_welcome_enabled,
    'welcome_grant_points', v_welcome_points,
    'welcome_granted_now', false,
    'welcome_claimed', v_welcome_claimed,
    'welcome_eligible', v_welcome_eligible,
    'welcome_notice_dismissed', (acct.welcome_notice_dismissed_at is not null),
    'featured_enabled', v_featured_enabled,
    'featured_inventory_eligible', v_inventory_ok,
    'weekly_share', jsonb_build_object(
      'collected_this_week', (v_collected_action is not null),
      'collected_action', v_collected_action,
      'eligible', v_share_eligible,
      'ineligible_reason', v_share_reason,
      'week_key', win.week_key,
      'next_reset_at', win.next_reset_at,
      'allowance_points', 50,
      'has_active_ad', has_active_ad
    ),
    'eligible_boost_listings', v_boost_listings,
    'redemptions', v_redemptions,
    'recent_activity', v_activity
  );
end $$;
revoke all on function public.get_my_rewards_dashboard() from public, anon, service_role;
grant execute on function public.get_my_rewards_dashboard() to authenticated;

-- 2. Narrow Welcome Gift eligibility read for homepage (anon + authenticated).
--    Exposes only minimum public campaign state for guests and never exposes private user_id.
create or replace function public.get_welcome_gift_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  settings public.platform_settings;
  v_enabled boolean := false;
  v_points integer := 0;
  v_uid uuid;
  prof public.seller_profiles;
  has_pending_del boolean := false;
  v_claimed boolean := false;
  v_eligible boolean := false;
begin
  select * into settings from public.platform_settings where id;
  v_enabled := coalesce(settings.rewards_welcome_grant_enabled, false);
  v_points := coalesce(settings.rewards_welcome_grant_points, 0);

  if not v_enabled or v_points <= 0 then
    return jsonb_build_object(
      'enabled', false,
      'points', 0,
      'audience', 'none',
      'eligible', false,
      'claimed', false,
      'account_key', null
    );
  end if;

  if current_user = 'anon' or coalesce(private.auth_jwt()->>'role', '') = 'anon' then
    return jsonb_build_object(
      'enabled', true,
      'points', v_points,
      'audience', 'guest',
      'eligible', true,
      'claimed', false,
      'account_key', null
    );
  end if;

  v_uid := private.auth_uid();
  if v_uid is null then
    return jsonb_build_object(
      'enabled', true,
      'points', v_points,
      'audience', 'guest',
      'eligible', true,
      'claimed', false,
      'account_key', null
    );
  end if;

  if not public.is_my_account_session_active() then
    return jsonb_build_object(
      'enabled', true,
      'points', v_points,
      'audience', 'ineligible',
      'eligible', false,
      'claimed', false,
      'account_key', null
    );
  end if;

  select * into prof from public.seller_profiles where user_id = v_uid;
  if not found then
    return jsonb_build_object(
      'enabled', true,
      'points', v_points,
      'audience', 'needs_profile',
      'eligible', false,
      'claimed', false,
      'account_key', null
    );
  end if;

  select exists (
    select 1 from private.account_deletion_requests
    where user_id = v_uid and status = 'pending'
  ) into has_pending_del;

  select exists (
    select 1 from private.reward_ledger
    where user_id = v_uid
      and unique_grant_key = 'welcome:' || v_uid::text
  ) into v_claimed;

  v_eligible := (
    prof.account_type = 'individual'
    and prof.account_status = 'active'
    and not has_pending_del
    and not v_claimed
  );

  return jsonb_build_object(
    'enabled', true,
    'points', v_points,
    'audience', case when v_eligible then 'member' else 'ineligible' end,
    'eligible', v_eligible,
    'claimed', v_claimed,
    'account_key', prof.public_id
  );
end $$;
revoke all on function public.get_welcome_gift_state() from public, service_role;
grant execute on function public.get_welcome_gift_state() to anon, authenticated;

-- 3. Explicit, server-authorized, atomic Welcome Gift claim RPC.
--    Takes zero client parameters (never accepts client amount or user ID).
create or replace function public.claim_welcome_gift()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  caller uuid := private.verified_auth_caller();
  now_ts timestamptz := clock_timestamp();
  settings public.platform_settings;
  v_points integer := 0;
  prof public.seller_profiles;
  acct private.reward_accounts;
  has_pending_del boolean := false;
  v_inserted_id uuid;
  v_spendable integer := 0;
  v_lifetime integer := 0;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Welcome gift claim requires READ COMMITTED isolation' using errcode = '25001';
  end if;

  perform private.require_mutable_account(caller);

  -- Lock campaign settings FOR SHARE so an admin toggle cannot race mid-claim.
  select * into settings from public.platform_settings where id for share;
  v_points := coalesce(settings.rewards_welcome_grant_points, 0);

  if not coalesce(settings.rewards_welcome_grant_enabled, false) or v_points <= 0 then
    select
      coalesce(sum(points_delta), 0)::integer,
      coalesce(sum(points_delta) filter (where counts_toward_lifetime), 0)::integer
    into v_spendable, v_lifetime
    from private.reward_ledger
    where user_id = caller;

    return jsonb_build_object(
      'ok', false,
      'status', 'disabled',
      'awarded', false,
      'already_claimed', false,
      'points_awarded', 0,
      'spendable_balance', greatest(v_spendable, 0),
      'lifetime_earned', greatest(v_lifetime, 0)
    );
  end if;

  select * into prof from public.seller_profiles where user_id = caller for share;
  if not found then
    return jsonb_build_object(
      'ok', false,
      'status', 'profile_required',
      'awarded', false,
      'already_claimed', false,
      'points_awarded', 0,
      'spendable_balance', 0,
      'lifetime_earned', 0
    );
  end if;

  select exists (
    select 1 from private.account_deletion_requests
    where user_id = caller and status = 'pending'
  ) into has_pending_del;

  if prof.account_status <> 'active' or has_pending_del then
    return jsonb_build_object(
      'ok', false,
      'status', 'ineligible',
      'awarded', false,
      'already_claimed', false,
      'points_awarded', 0,
      'spendable_balance', 0,
      'lifetime_earned', 0
    );
  end if;

  if prof.account_type <> 'individual' then
    return jsonb_build_object(
      'ok', false,
      'status', 'personal_only',
      'awarded', false,
      'already_claimed', false,
      'points_awarded', 0,
      'spendable_balance', 0,
      'lifetime_earned', 0
    );
  end if;

  -- Serialize simultaneous claim attempts across browser tabs via row lock.
  acct := private.ensure_reward_account_for_update(caller);

  insert into private.reward_ledger (
    user_id, entry_type, points_delta, counts_toward_lifetime,
    unique_grant_key, actor_user_id, reason, created_at
  ) values (
    caller, 'welcome_grant', v_points, true,
    'welcome:' || caller::text, caller, 'Welcome gift claimed', now_ts
  )
  on conflict (unique_grant_key) where unique_grant_key is not null do nothing
  returning id into v_inserted_id;

  if v_inserted_id is not null then
    update private.reward_accounts
    set spendable_balance = spendable_balance + v_points,
        lifetime_earned = lifetime_earned + v_points,
        updated_at = now_ts
    where user_id = caller;
  end if;

  select
    coalesce(sum(points_delta), 0)::integer,
    coalesce(sum(points_delta) filter (where counts_toward_lifetime), 0)::integer
  into v_spendable, v_lifetime
  from private.reward_ledger
  where user_id = caller;

  if v_inserted_id is null then
    return jsonb_build_object(
      'ok', true,
      'status', 'already_claimed',
      'awarded', false,
      'already_claimed', true,
      'points_awarded', 0,
      'spendable_balance', greatest(v_spendable, 0),
      'lifetime_earned', greatest(v_lifetime, 0)
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', 'claimed',
    'awarded', true,
    'already_claimed', false,
    'points_awarded', v_points,
    'spendable_balance', greatest(v_spendable, 0),
    'lifetime_earned', greatest(v_lifetime, 0),
    'ledger_entry', jsonb_build_object(
      'id', v_inserted_id,
      'entry_type', 'welcome_grant',
      'points_delta', v_points,
      'counts_toward_lifetime', true,
      'share_action', null,
      'week_key', null,
      'reason', 'Welcome gift claimed',
      'created_at', now_ts
    )
  );
end $$;
revoke all on function public.claim_welcome_gift() from public, anon, service_role;
grant execute on function public.claim_welcome_gift() to authenticated;

commit;
