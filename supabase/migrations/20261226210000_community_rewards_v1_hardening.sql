-- Raketna Community & Rewards V1 — P3 Hardening Migration (forward-only).
-- Addresses:
--   H1: Narrow MFA-admin read RPC for rewards welcome-grant setting (never broadens platform_settings grants).
--   H4+M1: Non-destructive custom avatar replacement (pending_avatar_media_id + 'superseded' status),
--          preserving currently approved public avatar while replacement awaits review, preventing
--          late/out-of-order approvals from undoing newer uploads or preset choices.
--   M3: Atomic conflicting-reuse protection on admin_adjust_reward_points idempotency keys.
--   #10: Service-only confirmed-unreferenced media check for safe failed-attempt orphan cleanup.
begin;
set local lock_timeout = '3s';

-- 1. H1: Pure STABLE MFA-admin reader helper (no FOR SHARE inside STABLE RPCs) +
--    narrow MFA-admin read RPC for rewards settings (no direct table grant on platform_settings).
create or replace function private.require_mfa_admin_reader()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := private.verified_auth_caller();
begin
  if private.auth_jwt()->>'aal' is distinct from 'aal2' then
    raise exception 'Admin MFA required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from private.admin_roles
    where user_id = actor and role = 'admin' and revoked_at is null
  ) then
    raise exception 'Active admin role required' using errcode = '42501';
  end if;
  return actor;
end $$;
revoke all on function private.require_mfa_admin_reader() from public, anon, authenticated, service_role;

create or replace function public.admin_get_rewards_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := private.require_mfa_admin_reader();
  s public.platform_settings;
begin
  select * into s from public.platform_settings where id = true;
  if not found then
    raise exception 'Settings unavailable' using errcode = '55000';
  end if;
  return jsonb_build_object(
    'rewards_welcome_grant_enabled', s.rewards_welcome_grant_enabled,
    'rewards_welcome_grant_points', s.rewards_welcome_grant_points
  );
end $$;
revoke all on function public.admin_get_rewards_settings() from public, anon, service_role;
grant execute on function public.admin_get_rewards_settings() to authenticated;

create or replace function public.admin_get_avatar_delivery(p_asset uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := private.require_mfa_admin_reader();
  a public.media_assets;
begin
  select * into a
  from public.media_assets
  where id = p_asset and status = 'ready' and purpose = 'profile_avatar';
  if not found then
    return null;
  end if;
  return a.ready_manifest;
end $$;
revoke all on function public.admin_get_avatar_delivery(uuid) from public, anon, service_role;
grant execute on function public.admin_get_avatar_delivery(uuid) to authenticated;

create or replace function public.admin_list_community_ideas(
  p_status text default 'under_review',
  p_page integer default 1
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  actor uuid := private.require_mfa_admin_reader();
  safe_status text := coalesce(nullif(btrim(p_status), ''), 'under_review');
  safe_page integer := coalesce(p_page, 1);
  v_total integer := 0;
  c_under_review integer := 0;
  c_public integer := 0;
  c_declined integer := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if safe_status not in ('under_review', 'public', 'declined', 'all') then
    raise exception 'Invalid status filter' using errcode = '22023';
  end if;
  if safe_page < 1 or safe_page > 10000 then
    raise exception 'Invalid page' using errcode = '22023';
  end if;

  select
    count(*) filter (where status = 'under_review')::integer,
    count(*) filter (where status = 'public')::integer,
    count(*) filter (where status = 'declined')::integer
  into c_under_review, c_public, c_declined
  from private.community_ideas;

  v_total := case safe_status
    when 'under_review' then c_under_review
    when 'public' then c_public
    when 'declined' then c_declined
    else c_under_review + c_public + c_declined
  end;

  with paged as (
    select
      i.id,
      i.body,
      i.status,
      i.consent_whatsapp_contact,
      i.consent_social_credit,
      i.consent_recorded_at,
      i.upvotes_count,
      i.downvotes_count,
      i.published_at,
      i.moderated_at,
      i.moderation_note,
      i.removed_at,
      i.created_at,
      p.public_id as author_public_id,
      p.username as author_username,
      p.display_name as author_display_name,
      p.account_type as author_account_type,
      p.account_status as author_account_status,
      case when i.consent_whatsapp_contact then sc.whatsapp_e164 else null end as author_whatsapp_e164,
      (rl.id is not null) as rewarded,
      coalesce(rl.points_delta, 0)::integer as rewarded_points,
      rl.created_at as rewarded_at
    from private.community_ideas i
    left join public.seller_profiles p on p.user_id = i.author_user_id
    left join private.seller_contacts sc on sc.user_id = i.author_user_id
    left join private.reward_ledger rl on rl.idea_id = i.id and rl.entry_type = 'idea_reward'
    where safe_status = 'all' or i.status = safe_status
    order by
      case when safe_status = 'under_review' then i.created_at end asc nulls last,
      i.created_at desc,
      i.id desc
    limit 20 offset ((safe_page - 1) * 20)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'body', body,
    'status', status,
    'consent_whatsapp_contact', consent_whatsapp_contact,
    'consent_social_credit', consent_social_credit,
    'consent_recorded_at', consent_recorded_at,
    'upvotes_count', upvotes_count,
    'downvotes_count', downvotes_count,
    'published_at', published_at,
    'moderated_at', moderated_at,
    'moderation_note', moderation_note,
    'removed_at', removed_at,
    'created_at', created_at,
    'author_public_id', author_public_id,
    'author_username', author_username,
    'author_display_name', author_display_name,
    'author_account_type', author_account_type,
    'author_account_status', author_account_status,
    'author_whatsapp_e164', author_whatsapp_e164,
    'rewarded', rewarded,
    'rewarded_points', rewarded_points,
    'rewarded_at', rewarded_at
  )), '[]'::jsonb)
  into v_items
  from paged;

  return jsonb_build_object(
    'total', v_total,
    'page', safe_page,
    'counts', jsonb_build_object(
      'under_review', c_under_review,
      'public', c_public,
      'declined', c_declined
    ),
    'items', v_items
  );
end $$;
revoke all on function public.admin_list_community_ideas(text, integer) from public, anon, service_role;
grant execute on function public.admin_list_community_ideas(text, integer) to authenticated;

create or replace function public.admin_lookup_reward_account(p_query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  actor uuid := private.require_mfa_admin_reader();
  raw_q text := ltrim(btrim(coalesce(p_query, '')), '@');
  prof public.seller_profiles;
  acct private.reward_accounts;
  v_spendable integer := 0;
  v_lifetime integer := 0;
  v_activity jsonb := '[]'::jsonb;
  v_redemptions jsonb := '[]'::jsonb;
  now_ts timestamptz := statement_timestamp();
begin
  if raw_q = '' or char_length(raw_q) > 64 then
    raise exception 'Lookup query required' using errcode = '22023';
  end if;

  if raw_q ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    select * into prof from public.seller_profiles where public_id = raw_q::uuid;
  else
    select * into prof from public.seller_profiles where lower(username) = lower(raw_q);
  end if;

  if not found then
    return null;
  end if;

  select * into acct from private.reward_accounts where user_id = prof.user_id;

  select
    coalesce(sum(points_delta), 0)::integer,
    coalesce(sum(points_delta) filter (where counts_toward_lifetime), 0)::integer
  into v_spendable, v_lifetime
  from private.reward_ledger
  where user_id = prof.user_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', rl.id,
    'entry_type', rl.entry_type,
    'points_delta', rl.points_delta,
    'counts_toward_lifetime', rl.counts_toward_lifetime,
    'share_action', rl.share_action,
    'week_key', rl.week_key,
    'idea_id', rl.idea_id,
    'reason', rl.reason,
    'created_at', rl.created_at
  ) order by rl.created_at desc, rl.id desc), '[]'::jsonb)
  into v_activity
  from (
    select * from private.reward_ledger
    where user_id = prof.user_id
    order by created_at desc, id desc
    limit 40
  ) rl;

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
    'listing_id', r.listing_id,
    'listing_title', coalesce(l.title, r.listing_title_snapshot),
    'duration_hours', r.duration_hours,
    'ends_at', snap.effective_ends_at,
    'created_at', r.created_at
  ) order by r.created_at desc, r.id desc), '[]'::jsonb)
  into v_redemptions
  from (
    select * from private.reward_redemptions
    where user_id = prof.user_id
    order by created_at desc, id desc
    limit 40
  ) r
  left join public.listings l on l.id = r.listing_id
  left join private.featured_campaigns fc on fc.id = r.campaign_id
  left join lateral private.featured_live_snapshot(fc, now_ts) snap on fc.id is not null;

  return jsonb_build_object(
    'profile', jsonb_build_object(
      'public_id', prof.public_id,
      'username', prof.username,
      'display_name', prof.display_name,
      'account_type', prof.account_type,
      'account_status', prof.account_status,
      'is_public', prof.is_public
    ),
    'spendable_balance', greatest(v_spendable, 0),
    'lifetime_earned', greatest(v_lifetime, 0),
    'custom_avatar_unlocked', coalesce(acct.custom_avatar_unlocked, false),
    'activity', v_activity,
    'redemptions', v_redemptions
  );
end $$;
revoke all on function public.admin_lookup_reward_account(text) from public, anon, service_role;
grant execute on function public.admin_lookup_reward_account(text) to authenticated;

-- 2. H4+M1: Separate pending custom avatar slot so approved public avatars stay live during replacement review.
alter table public.seller_profiles
  add column if not exists pending_avatar_media_id uuid unique;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.seller_profiles'::regclass
      and conname = 'seller_profiles_pending_avatar_fkey'
  ) then
    alter table public.seller_profiles
      add constraint seller_profiles_pending_avatar_fkey
      foreign key (pending_avatar_media_id, user_id, avatar_purpose)
      references public.media_assets(id, owner_id, purpose) on delete restrict;
  end if;
end $$;

-- Update private.guard_attachment() so both avatar_media_id and pending_avatar_media_id require status = 'ready'.
create or replace function private.guard_attachment() returns trigger
language plpgsql set search_path = '' as $$
declare
  asset_id uuid;
  a public.media_assets;
begin
  if tg_table_name = 'listing_media' and tg_op = 'UPDATE' then
    if (new.id, new.listing_id, new.owner_id) is distinct from (old.id, old.listing_id, old.owner_id) then
      raise exception 'attachment identity immutable' using errcode = '23514';
    end if;
  end if;

  if tg_table_name = 'listing_media' then
    asset_id := new.media_id;
    if asset_id is null then return new; end if;
    select * into a from public.media_assets where id = asset_id for update;
    if not found or a.status <> 'ready' then
      raise exception 'attachment must be ready' using errcode = '23514';
    end if;
    return new;
  end if;

  -- seller_profiles: validate whichever avatar pointer is non-null and changed/inserted.
  if new.avatar_media_id is not null and (tg_op = 'INSERT' or new.avatar_media_id is distinct from old.avatar_media_id) then
    select * into a from public.media_assets where id = new.avatar_media_id for update;
    if not found or a.status <> 'ready' then
      raise exception 'attachment must be ready' using errcode = '23514';
    end if;
  end if;

  if new.pending_avatar_media_id is not null and (tg_op = 'INSERT' or new.pending_avatar_media_id is distinct from old.pending_avatar_media_id) then
    select * into a from public.media_assets where id = new.pending_avatar_media_id for update;
    if not found or a.status <> 'ready' then
      raise exception 'attachment must be ready' using errcode = '23514';
    end if;
  end if;

  return new;
end $$;

drop trigger if exists pending_avatar_attachment_ready on public.seller_profiles;
create trigger pending_avatar_attachment_ready
  before insert or update of pending_avatar_media_id on public.seller_profiles
  for each row execute function private.guard_attachment();

-- Extend profile_avatar_reviews.status to support 'superseded' (when a newer upload or preset choice replaces a pending upload).
do $$
declare
  con_name text;
begin
  select c.conname into con_name
  from pg_constraint c
  where c.conrelid = 'private.profile_avatar_reviews'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%pending%'
    and pg_get_constraintdef(c.oid) like '%approved%'
  limit 1;
  if con_name is not null then
    execute format('alter table private.profile_avatar_reviews drop constraint %I', con_name);
  end if;
end $$;

alter table private.profile_avatar_reviews
  add constraint profile_avatar_reviews_status_check
  check (status in ('pending', 'approved', 'rejected', 'removed', 'superseded'));

-- Narrow grants for padelhub_profile_writer so choosing a preset/initials can clear pending_avatar_media_id
-- and supersede only the caller's own pending avatar reviews.
grant update (pending_avatar_media_id, avatar_generation) on public.seller_profiles to padelhub_profile_writer;
grant select (media_id, user_id, status, reason, created_at) on private.profile_avatar_reviews to padelhub_profile_writer;
grant update (status, updated_at) on private.profile_avatar_reviews to padelhub_profile_writer;

drop policy if exists avatar_reviews_owner_supersede on private.profile_avatar_reviews;
create policy avatar_reviews_owner_supersede on private.profile_avatar_reviews
  for update to padelhub_profile_writer
  using (user_id = (select private.auth_uid()) and status = 'pending')
  with check (user_id = (select private.auth_uid()) and status = 'superseded');

-- Non-destructive save_profile_avatar: keeps current approved avatar_media_id live while pending replacement awaits review.
create or replace function public.save_profile_avatar(
  p_owner uuid,
  p_expected_version integer,
  p_asset uuid,
  p_attempt uuid,
  p_mime text,
  p_bytes integer,
  p_width integer,
  p_height integer,
  p_hash text,
  p_manifest jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  prof public.seller_profiles;
  acct private.reward_accounts;
  retained bigint;
  now_ts timestamptz := clock_timestamp();
begin
  if p_owner is null or p_expected_version is null or p_asset is null or p_attempt is null then
    raise exception 'Invalid avatar payload' using errcode = '22023';
  end if;

  perform private.require_mutable_account(p_owner);

  select * into prof from public.seller_profiles where user_id = p_owner for update;
  if not found or prof.account_status <> 'active' then
    raise exception 'Profile unavailable' using errcode = '42501';
  end if;
  if prof.version is distinct from p_expected_version then
    raise exception 'Reload profile before uploading' using errcode = 'PT409';
  end if;

  if prof.account_type <> 'business' then
    select * into acct from private.reward_accounts where user_id = p_owner for share;
    if not found or not acct.custom_avatar_unlocked then
      raise exception 'Custom profile picture not unlocked' using errcode = '42501';
    end if;
  end if;

  select coalesce(sum(byte_size), 0) into retained from public.media_assets where owner_id = p_owner;
  if retained + p_bytes > 268435456 then
    raise exception 'Account photo storage allowance reached' using errcode = 'PT409';
  end if;

  -- Supersede any earlier pending avatar uploads so out-of-order late approval can never win.
  update private.profile_avatar_reviews
  set status = 'superseded',
      updated_at = now_ts
  where user_id = p_owner
    and status = 'pending';

  insert into public.media_assets (
    id, owner_id, purpose, status, private_storage_path, input_mime_type,
    byte_size, width_px, height_px, exif_stripped, ready_attempt_id, ready_manifest, content_sha256
  ) values (
    p_asset, p_owner, 'profile_avatar', 'ready', p_manifest->'full'->>'key', p_mime,
    p_bytes, p_width, p_height, true, p_attempt, p_manifest, p_hash
  );

  insert into private.profile_avatar_reviews (
    media_id, user_id, status, created_at, updated_at
  ) values (
    p_asset, p_owner, 'pending', now_ts, now_ts
  );

  -- Attach to pending_avatar_media_id ONLY; preserve any already-approved public avatar_media_id.
  update public.seller_profiles
  set pending_avatar_media_id = p_asset,
      avatar_generation = avatar_generation + 1,
      version = version + 1,
      updated_at = now_ts
  where user_id = p_owner;

  insert into private.audit_logs (
    actor_user_id, actor_role, action, target_type, target_id, after_state
  ) values (
    p_owner, 'owner', 'profile.avatar_upload', 'profile', prof.public_id::text,
    jsonb_build_object('media_id', p_asset, 'moderation_status', 'pending')
  );

  return jsonb_build_object(
    'media_id', p_asset,
    'version', prof.version + 1,
    'moderation_status', 'pending'
  );
end $$;
revoke all on function public.save_profile_avatar(uuid, integer, uuid, uuid, text, integer, integer, integer, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.save_profile_avatar(uuid, integer, uuid, uuid, text, integer, integer, integer, text, jsonb)
  to service_role;

-- Admin avatar moderation: only latest pending replacement may be approved; rejection preserves current approved avatar.
create or replace function public.admin_moderate_avatar(
  p_media_id uuid,
  p_decision text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  clean_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  rev private.profile_avatar_reviews;
  prof public.seller_profiles;
  now_ts timestamptz := clock_timestamp();
  next_status text;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Avatar moderation requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  if p_media_id is null or p_decision not in ('approve', 'reject', 'remove') then
    raise exception 'Invalid avatar decision' using errcode = '22023';
  end if;
  if p_decision in ('reject', 'remove') and (clean_reason is null or char_length(clean_reason) < 3) then
    raise exception 'Reason required' using errcode = '22023';
  end if;

  select * into rev from private.profile_avatar_reviews where media_id = p_media_id for update;
  if not found then
    raise exception 'Avatar review not found' using errcode = 'PT404';
  end if;
  select * into prof from public.seller_profiles where user_id = rev.user_id for update;

  if p_decision = 'approve' then
    -- Late/out-of-order approval guard: only the active latest pending replacement may be approved.
    if rev.status <> 'pending' or prof.pending_avatar_media_id is distinct from p_media_id then
      raise exception 'Avatar upload superseded by a newer upload or preset choice' using errcode = 'PT409';
    end if;

    next_status := 'approved';
    update private.profile_avatar_reviews
    set status = next_status,
        reviewed_by = actor,
        reviewed_at = now_ts,
        reason = clean_reason,
        updated_at = now_ts
    where media_id = p_media_id;

    update public.seller_profiles
    set avatar_media_id = p_media_id,
        pending_avatar_media_id = null,
        avatar_generation = avatar_generation + 1,
        version = version + 1,
        updated_at = now_ts
    where user_id = rev.user_id;
  elsif p_decision = 'reject' then
    if rev.status not in ('pending') then
      raise exception 'Only pending avatar uploads can be rejected' using errcode = 'PT409';
    end if;

    next_status := 'rejected';
    update private.profile_avatar_reviews
    set status = next_status,
        reviewed_by = actor,
        reviewed_at = now_ts,
        reason = clean_reason,
        updated_at = now_ts
    where media_id = p_media_id;

    -- Clear pending pointer ONLY; preserve any previously approved avatar_media_id intact!
    if prof.pending_avatar_media_id = p_media_id then
      update public.seller_profiles
      set pending_avatar_media_id = null,
          avatar_generation = avatar_generation + 1,
          version = version + 1,
          updated_at = now_ts
      where user_id = rev.user_id;
    end if;
  else
    next_status := 'removed';
    update private.profile_avatar_reviews
    set status = next_status,
        reviewed_by = actor,
        reviewed_at = now_ts,
        reason = clean_reason,
        updated_at = now_ts
    where media_id = p_media_id;

    if prof.avatar_media_id = p_media_id or prof.pending_avatar_media_id = p_media_id then
      update public.seller_profiles
      set avatar_media_id = case when avatar_media_id = p_media_id then null else avatar_media_id end,
          pending_avatar_media_id = case when pending_avatar_media_id = p_media_id then null else pending_avatar_media_id end,
          avatar_generation = avatar_generation + 1,
          version = version + 1,
          updated_at = now_ts
      where user_id = rev.user_id;
    end if;
  end if;

  insert into private.audit_logs (
    actor_user_id, actor_role, action, target_type, target_id, before_state, after_state, reason
  ) values (
    actor, 'admin', 'profile.avatar_' || p_decision, 'profile', prof.public_id::text,
    jsonb_build_object('media_id', p_media_id, 'status', rev.status),
    jsonb_build_object('media_id', p_media_id, 'status', next_status),
    clean_reason
  );

  return jsonb_build_object(
    'media_id', p_media_id,
    'status', next_status,
    'reviewed_at', now_ts
  );
end $$;
revoke all on function public.admin_moderate_avatar(uuid, text, text) from public, anon, service_role;
grant execute on function public.admin_moderate_avatar(uuid, text, text) to authenticated;

create or replace function public.admin_list_pending_avatars(
  p_status text default 'pending',
  p_page integer default 1
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  actor uuid := private.require_mfa_admin_reader();
  safe_status text := coalesce(nullif(btrim(p_status), ''), 'pending');
  safe_page integer := coalesce(p_page, 1);
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if safe_status not in ('pending', 'approved', 'rejected', 'removed', 'superseded') then
    raise exception 'Invalid status filter' using errcode = '22023';
  end if;
  if safe_page < 1 or safe_page > 10000 then
    raise exception 'Invalid page' using errcode = '22023';
  end if;

  select count(*)::integer into v_total
  from private.profile_avatar_reviews
  where status = safe_status;

  select coalesce(jsonb_agg(jsonb_build_object(
    'media_id', x.media_id,
    'status', x.status,
    'reason', x.reason,
    'created_at', x.created_at,
    'reviewed_at', x.reviewed_at,
    'seller_public_id', x.public_id,
    'username', x.username,
    'display_name', x.display_name,
    'account_type', x.account_type,
    'is_current', x.is_current
  )), '[]'::jsonb)
  into v_items
  from (
    select
      ar.media_id, ar.status, ar.reason, ar.created_at, ar.reviewed_at,
      p.public_id, p.username, p.display_name, p.account_type,
      coalesce(p.pending_avatar_media_id = ar.media_id or p.avatar_media_id = ar.media_id, false) as is_current
    from private.profile_avatar_reviews ar
    join public.seller_profiles p on p.user_id = ar.user_id
    where ar.status = safe_status
    order by ar.created_at asc, ar.media_id asc
    limit 20 offset ((safe_page - 1) * 20)
  ) x;

  return jsonb_build_object('total', v_total, 'page', safe_page, 'items', v_items);
end $$;
revoke all on function public.admin_list_pending_avatars(text, integer) from public, anon, service_role;
grant execute on function public.admin_list_pending_avatars(text, integer) to authenticated;

-- Update profile RPCs (preserving padelhub_profile_writer owner):
-- Choosing a preset/initials clears avatar_media_id AND pending_avatar_media_id and supersedes pending reviews.
grant padelhub_profile_writer to postgres;

create or replace function public.update_seller_profile(p_expected_version integer, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
  p public.seller_profiles;
  k text;
  v jsonb;
  individual_limit integer;
  business_limit integer;
  target_type text;
  counted integer;
begin
  perform private.require_mutable_account(caller);
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}' then
    raise exception 'Profile patch required' using errcode = '22023';
  end if;
  for k, v in select * from jsonb_each(p_patch) loop
    if k not in ('display_name', 'governorate_slug', 'account_type', 'bio', 'district_text', 'favorite_racket', 'is_public', 'avatar_preset') then
      raise exception 'Field not editable' using errcode = '22023';
    end if;
    if k = 'is_public' then
      if jsonb_typeof(v) <> 'boolean' then
        raise exception 'Boolean required' using errcode = '22023';
      end if;
    elsif jsonb_typeof(v) <> 'string' and not (k in ('bio', 'district_text', 'favorite_racket', 'avatar_preset') and v = 'null'::jsonb) then
      raise exception 'Text required' using errcode = '22023';
    end if;
    if k = 'avatar_preset' and jsonb_typeof(v) = 'string' and (p_patch->>'avatar_preset') not in (
      'tariq', 'youssef', 'karim', 'omar', 'hany',
      'nour', 'salma', 'amira', 'mariam', 'farah',
      'kimo', 'boody', 'tota', 'zizo', 'mekhallil'
    ) then
      raise exception 'Invalid avatar preset' using errcode = '22023';
    end if;
  end loop;
  select individual_active_pending_limit, business_active_pending_limit
    into individual_limit, business_limit
  from public.platform_settings where id for share;
  if not found then
    raise exception 'Settings unavailable' using errcode = '55000';
  end if;
  select * into p from public.seller_profiles where user_id = caller for update;
  if not found then
    raise exception 'Profile unavailable' using errcode = '42501';
  end if;
  if p_expected_version is distinct from p.version then
    raise exception 'Stale profile version' using errcode = 'PT409';
  end if;
  if p.account_status <> 'active' and p_patch <> '{"is_public":false}'::jsonb then
    raise exception 'Profile suspended' using errcode = '42501';
  end if;
  target_type := coalesce(p_patch->>'account_type', p.account_type);
  if p.account_type = 'business' and target_type = 'individual' then
    select count(*) into counted from public.listings where seller_id = caller and status in ('active', 'pending');
    if counted > coalesce(p.listing_limit_override, individual_limit) then
      raise exception 'Listing limit exceeded' using errcode = 'PT409';
    end if;
  end if;

  if p_patch ? 'avatar_preset' then
    -- Explicit preset/initials selection supersedes pending custom uploads so late approval cannot undo it.
    update private.profile_avatar_reviews
    set status = 'superseded',
        updated_at = now()
    where user_id = caller
      and status = 'pending';
  end if;

  update public.seller_profiles set
    display_name = case when p_patch ? 'display_name' then p_patch->>'display_name' else display_name end,
    governorate_slug = case when p_patch ? 'governorate_slug' then p_patch->>'governorate_slug' else governorate_slug end,
    account_type = target_type,
    bio = case when p_patch ? 'bio' then p_patch->>'bio' else bio end,
    district_text = case when p_patch ? 'district_text' then p_patch->>'district_text' else district_text end,
    favorite_racket = case when p_patch ? 'favorite_racket' then p_patch->>'favorite_racket' else favorite_racket end,
    avatar_preset = case when p_patch ? 'avatar_preset' then p_patch->>'avatar_preset' else avatar_preset end,
    avatar_media_id = case when p_patch ? 'avatar_preset' then null else avatar_media_id end,
    pending_avatar_media_id = case when p_patch ? 'avatar_preset' then null else pending_avatar_media_id end,
    avatar_generation = case when p_patch ? 'avatar_preset' then avatar_generation + 1 else avatar_generation end,
    is_public = case when p_patch ? 'is_public' then (p_patch->>'is_public')::boolean else is_public end,
    version = version + 1,
    updated_at = now()
  where user_id = caller;
  perform private.record_profile_action(caller, 'profile.update', p.version + 1);
  return public.get_my_profile_bundle();
end $$;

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
    'avatar_preset', p.avatar_preset,
    'avatar_media_id', p.avatar_media_id,
    'pending_avatar_media_id', p.pending_avatar_media_id,
    'avatar_moderation_status', case
      when p.pending_avatar_media_id is not null then 'pending'
      when latest_rev.status in ('rejected', 'removed')
        and (approved_rev.created_at is null or latest_rev.created_at > approved_rev.created_at) then latest_rev.status
      when p.avatar_media_id is not null and approved_rev.status = 'approved' then 'approved'
      else null
    end,
    'avatar_rejection_reason', case
      when p.pending_avatar_media_id is null
        and latest_rev.status in ('rejected', 'removed')
        and (approved_rev.created_at is null or latest_rev.created_at > approved_rev.created_at) then latest_rev.reason
      else null
    end,
    'custom_avatar_unlocked', coalesce(ra.custom_avatar_unlocked, false),
    'can_upload_custom_avatar', (
      p.account_status = 'active'
      and (p.account_type = 'business' or coalesce(ra.custom_avatar_unlocked, false))
    ),
    'likes_count', p.likes_count,
    'is_public', p.is_public,
    'account_status', p.account_status,
    'version', p.version,
    'public_contact_consent', p.public_contact_consent,
    'whatsapp_e164', c.whatsapp_e164,
    'contact_version', c.version,
    'listing_limit', coalesce(
      p.listing_limit_override,
      case
        when p.account_type = 'business' then coalesce(s.business_active_pending_limit, 20)
        else coalesce(s.individual_active_pending_limit, 5)
      end
    )
  )
  into result
  from public.seller_profiles p
  join private.seller_contacts c on c.user_id = p.user_id
  left join public.platform_settings s on s.id = true
  left join private.reward_accounts ra on ra.user_id = p.user_id
  left join private.profile_avatar_reviews approved_rev on approved_rev.media_id = p.avatar_media_id
  left join lateral (
    select r.status, r.reason, r.created_at
    from private.profile_avatar_reviews r
    where r.user_id = p.user_id
      and r.status <> 'superseded'
    order by r.created_at desc, r.media_id desc
    limit 1
  ) latest_rev on true
  where p.user_id = caller;

  return result;
end $$;

revoke padelhub_profile_writer from postgres;

-- 3. M3: Atomic idempotency conflict check on admin_adjust_reward_points.
create or replace function public.admin_adjust_reward_points(
  p_seller_public_id uuid,
  p_delta integer,
  p_reason text,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  clean_reason text := btrim(coalesce(p_reason, ''));
  v_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  prof public.seller_profiles;
  acct private.reward_accounts;
  prior private.reward_ledger;
  now_ts timestamptz;
  v_grant_key text;
  inserted_id uuid;
  v_new_balance integer;
  v_new_lifetime integer;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Manual adjustment requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  if p_seller_public_id is null or p_delta is null or p_delta = 0 or p_delta < -50000 or p_delta > 50000 then
    raise exception 'Invalid points adjustment' using errcode = '22023';
  end if;
  if char_length(clean_reason) < 5 or char_length(clean_reason) > 500 then
    raise exception 'Reason required (5-500 characters)' using errcode = '22023';
  end if;
  if v_key is not null and (char_length(v_key) < 8 or char_length(v_key) > 128) then
    raise exception 'Invalid idempotency key' using errcode = '22023';
  end if;

  if v_key is not null then
    perform pg_advisory_xact_lock(hashtextextended('admin_adj:' || actor::text || ':' || v_key, 0));
  end if;

  select * into prof from public.seller_profiles where public_id = p_seller_public_id for share;
  if not found then
    raise exception 'Profile not found' using errcode = 'PT404';
  end if;

  acct := private.ensure_reward_account_for_update(prof.user_id);
  now_ts := clock_timestamp();
  v_grant_key := case when v_key is not null then 'admin_adj:' || actor::text || ':' || v_key else null end;

  if v_grant_key is not null then
    select * into prior from private.reward_ledger where unique_grant_key = v_grant_key;
    if found then
      if prior.user_id = prof.user_id
        and prior.points_delta = p_delta
        and prior.reason is not distinct from clean_reason then
        return jsonb_build_object(
          'ledger_id', prior.id,
          'public_id', prof.public_id,
          'points_delta', prior.points_delta,
          'spendable_balance', acct.spendable_balance,
          'lifetime_earned', acct.lifetime_earned,
          'idempotent_replay', true
        );
      end if;
      raise exception 'Idempotency key conflict' using errcode = 'PT409';
    end if;
  end if;

  if acct.spendable_balance + p_delta < 0 then
    raise exception 'Insufficient balance for deduction' using errcode = 'PT409';
  end if;

  insert into private.reward_ledger (
    user_id, entry_type, points_delta, counts_toward_lifetime,
    unique_grant_key, actor_user_id, reason, created_at
  ) values (
    prof.user_id, 'admin_adjustment', p_delta, (p_delta > 0),
    v_grant_key, actor, clean_reason, now_ts
  )
  returning id into inserted_id;

  update private.reward_accounts
  set spendable_balance = spendable_balance + p_delta,
      lifetime_earned = lifetime_earned + greatest(p_delta, 0),
      updated_at = now_ts
  where user_id = prof.user_id
  returning spendable_balance, lifetime_earned into v_new_balance, v_new_lifetime;

  insert into private.audit_logs (
    actor_user_id, actor_role, action, target_type, target_id, before_state, after_state, reason
  ) values (
    actor, 'admin', 'rewards.admin_adjust', 'profile', prof.public_id::text,
    jsonb_build_object('spendable_balance', acct.spendable_balance, 'lifetime_earned', acct.lifetime_earned),
    jsonb_build_object('ledger_id', inserted_id, 'delta', p_delta, 'spendable_balance', v_new_balance, 'lifetime_earned', v_new_lifetime),
    clean_reason
  );

  return jsonb_build_object(
    'ledger_id', inserted_id,
    'public_id', prof.public_id,
    'points_delta', p_delta,
    'spendable_balance', v_new_balance,
    'lifetime_earned', v_new_lifetime,
    'idempotent_replay', false
  );
end $$;
revoke all on function public.admin_adjust_reward_points(uuid, integer, text, text) from public, anon, service_role;
grant execute on function public.admin_adjust_reward_points(uuid, integer, text, text) to authenticated;

-- 4. #10: Service-only check confirming an asset ID is completely unreferenced before orphan storage cleanup.
create or replace function public.is_media_asset_unreferenced(p_asset uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_asset is not null
    and not exists (select 1 from public.media_assets where id = p_asset)
    and not exists (
      select 1 from public.seller_profiles
      where avatar_media_id = p_asset or pending_avatar_media_id = p_asset
    )
    and not exists (select 1 from public.listing_media where media_id = p_asset);
$$;
revoke all on function public.is_media_asset_unreferenced(uuid) from public, anon, authenticated;
grant execute on function public.is_media_asset_unreferenced(uuid) to service_role;

-- 5. Fix weighted Featured ring_size calculation (count(*) over () on expanded ticket rows,
--    not sum(c.weight) over () which over-counted weight-3 rows as 9 instead of 3).
grant create on schema public to padelhub_feature_reader;
set local role padelhub_feature_reader;

create or replace function public.browse_featured_listings(
  p_category text default '',
  p_governorate text default '',
  p_zone text default '',
  p_brand text default '',
  p_condition text default '',
  p_offer text default '',
  p_min integer default null,
  p_max integer default null,
  p_shoe_size numeric default null,
  p_page integer default 1,
  p_snapshot bigint default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  normalized_category text := case when p_category = 'bags' then 'accessories' else p_category end;
  normalized_zone text := coalesce(p_zone, '');
  observed timestamptz := statement_timestamp();
  stamp bigint := ceil(extract(epoch from observed) * 1000)::bigint;
  anchor timestamptz;
  today_start timestamptz;
  shuffle_hour bigint;
  is_homepage_default boolean;
  turn bigint;
  runtime_enabled boolean := private.featured_is_enabled();
  result jsonb;
begin
  if p_snapshot between stamp - 1800000 and stamp then
    stamp := p_snapshot;
  end if;
  anchor := to_timestamp(stamp / 1000.0);
  today_start := date_trunc('day', anchor at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
  shuffle_hour := floor(extract(epoch from anchor) / 3600)::bigint;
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
    or p_condition not in ('', 'new', 'used') then
    raise exception 'Invalid search' using errcode = '22023';
  end if;

  is_homepage_default :=
    normalized_category = ''
    and p_governorate = ''
    and normalized_zone = ''
    and p_brand = ''
    and p_condition = ''
    and p_offer = ''
    and p_min is null
    and p_max is null
    and p_shoe_size is null;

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
  ), candidates as materialized (
    select
      m.id,
      m.seller_id,
      c.source,
      case when c.source = 'reward_boost' then 1 else 3 end as weight,
      row_number() over (partition by m.seller_id order by c.starts_at, c.id) - 1 as ad_index,
      count(*) over (partition by m.seller_id) as ad_count,
      row_number() over (order by md5(m.id::text), m.id) - 1 as ad_ord,
      count(*) over () as total_ads
    from matches m join private.featured_campaigns c on c.listing_id = m.id
    where runtime_enabled
      and c.state = 'running'
      and c.starts_at <= anchor
      and observed < c.ends_at
      and c.approved_version = m.content_version
  ), pool_meta as (
    select
      least(3, (select count(*) from matches) / 6)::integer as slot_cap,
      coalesce(bool_or(source = 'reward_boost'), false) as has_reward_boost
    from candidates
  ), paid_only_sellers as (
    select seller_id, row_number() over (order by md5(seller_id::text), seller_id) - 1 as seller_index,
      count(*) over () as seller_count
    from (select distinct seller_id from candidates) pool
  ), paid_only_winners as (
    select
      c.id,
      mod(s.seller_index + s.seller_count - mod(turn, s.seller_count), s.seller_count)::bigint as slot
    from candidates c
    join paid_only_sellers s using (seller_id)
    cross join pool_meta pm
    where not pm.has_reward_boost
      and c.ad_index = mod(turn / s.seller_count, c.ad_count)
      and mod(s.seller_index + s.seller_count - mod(turn, s.seller_count), s.seller_count) < pm.slot_cap
  ), weighted_tickets as (
    select
      c.id,
      row_number() over (
        order by ((gs.k::numeric + (c.ad_ord::numeric + 0.5) / greatest(c.total_ads, 1)::numeric) / c.weight::numeric), c.id, gs.k
      ) - 1 as ring_pos,
      count(*) over () as ring_size
    from candidates c
    cross join pool_meta pm
    cross join lateral generate_series(0, c.weight - 1) as gs(k)
    where pm.has_reward_boost and pm.slot_cap > 0
  ), weighted_deduped as (
    select distinct on (id)
      id,
      mod(ring_pos - mod(turn, ring_size) + ring_size, ring_size) as dist
    from weighted_tickets
    order by id, mod(ring_pos - mod(turn, ring_size) + ring_size, ring_size) asc
  ), weighted_winners as (
    select
      wd.id,
      (row_number() over (order by wd.dist asc, wd.id asc) - 1)::bigint as slot
    from weighted_deduped wd
    cross join pool_meta pm
    where pm.has_reward_boost
    order by wd.dist asc, wd.id asc
    limit (select slot_cap from pool_meta)
  ), winners as (
    select id, slot from paid_only_winners
    union all
    select id, slot from weighted_winners
  ), today_pinned as (
    select
      m.id,
      row_number() over (order by m.published_at desc, m.id) as pin_rank
    from matches m
    left join winners w on w.id = m.id
    where is_homepage_default
      and w.id is null
      and m.published_at is not null
      and m.published_at >= today_start
    order by m.published_at desc, m.id
    limit 3
  ), ordered as (
    select
      m.id,
      w.slot,
      tp.pin_rank,
      row_number() over (
        order by
          w.slot nulls last,
          tp.pin_rank nulls last,
          case when is_homepage_default and w.slot is null and tp.pin_rank is null
            then md5(shuffle_hour::text || ':' || m.id::text)
          end asc nulls last,
          m.published_at desc nulls last,
          m.id
      ) as pos
    from matches m
    left join winners w on w.id = m.id
    left join today_pinned tp on tp.id = m.id
  ), paged as (
    select id, slot, pin_rank, pos
    from ordered
    order by pos
    limit 24 offset ((p_page - 1) * 24)
  )
  select
    jsonb_build_object(
      'total', (select count(*) from matches),
      'latest_published_at', (select max(published_at) from matches),
      'snapshot', stamp,
      'featured_count', count(slot),
      'items', coalesce(jsonb_agg(private.market_item(id) order by pos), '[]'::jsonb)
    ) || case
      when is_homepage_default then jsonb_build_object('today_pinned_count', count(pin_rank))
      else '{}'::jsonb
    end
  into result from paged;

  return result;
end $$;

revoke all on function public.browse_featured_listings(
  text, text, text, text, text, text, integer, integer, numeric, integer, bigint
) from public, service_role;
grant execute on function public.browse_featured_listings(
  text, text, text, text, text, text, integer, integer, numeric, integer, bigint
) to anon, authenticated;
reset role;
revoke create on schema public from padelhub_feature_reader;

notify pgrst, 'reload schema';
commit;
