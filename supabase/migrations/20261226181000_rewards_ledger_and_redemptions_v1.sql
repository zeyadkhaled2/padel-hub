-- Raketna Rewards V1: server-controlled points ledger, welcome grant (disabled by default
-- until owner confirmation), weekly Cairo Saturday 00:00 Share & Earn, 150-pt idea rewards,
-- audited admin corrections, 500-pt permanent custom avatar unlock + manual moderation,
-- and 1,000-pt 72h Personal Featured boost with 3:1 paid:reward weighted rotation.
begin;
set local lock_timeout = '3s';

-- 1. Platform settings: reversible welcome-grant config (default FALSE so unconfirmed
--    bonus grants are never silently activated in production).
alter table public.platform_settings
  add column if not exists rewards_welcome_grant_enabled boolean not null default false,
  add column if not exists rewards_welcome_grant_points integer not null default 250
    check (rewards_welcome_grant_points between 0 and 1000);

-- 2. Private Rewards tables (forced RLS, zero direct client grants).
create table private.reward_accounts (
  user_id uuid primary key references public.seller_profiles(user_id) on delete cascade,
  spendable_balance integer not null default 0 check (spendable_balance >= 0),
  lifetime_earned integer not null default 0 check (lifetime_earned >= 0),
  custom_avatar_unlocked boolean not null default false,
  custom_avatar_unlocked_at timestamptz,
  welcome_notice_dismissed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create table private.reward_redemptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.seller_profiles(user_id) on delete cascade,
  reward_type text not null check (reward_type in ('custom_avatar', 'boost_72h')),
  points_spent integer not null check (points_spent > 0),
  status text not null default 'completed'
    check (status in ('completed', 'active', 'paused', 'expired', 'closed')),
  listing_id uuid references public.listings(id) on delete set null,
  listing_title_snapshot text,
  campaign_id uuid references private.featured_campaigns(id) on delete set null,
  duration_hours integer check (duration_hours is null or duration_hours = 72),
  idempotency_key text not null check (char_length(btrim(idempotency_key)) between 8 and 128),
  created_at timestamptz not null default clock_timestamp(),
  unique (user_id, reward_type, idempotency_key),
  check ((reward_type = 'boost_72h') = (duration_hours = 72))
);

create index reward_redemptions_user_created
  on private.reward_redemptions(user_id, created_at desc, id desc);

create table private.reward_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.seller_profiles(user_id) on delete cascade,
  entry_type text not null check (entry_type in (
    'welcome_grant',
    'weekly_share',
    'idea_reward',
    'redeem_custom_avatar',
    'redeem_boost_72h',
    'admin_adjustment'
  )),
  points_delta integer not null check (points_delta <> 0),
  counts_toward_lifetime boolean not null,
  unique_grant_key text,
  idea_id uuid references private.community_ideas(id) on delete set null,
  redemption_id uuid references private.reward_redemptions(id) on delete set null,
  share_action text check (share_action is null or share_action in ('share_profile', 'copy_link', 'copy_qr')),
  week_key text check (week_key is null or week_key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  actor_user_id uuid,
  reason text check (reason is null or char_length(btrim(reason)) between 3 and 500),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp(),
  check (
    (entry_type in ('welcome_grant', 'weekly_share', 'idea_reward') and points_delta > 0 and counts_toward_lifetime = true)
    or (entry_type in ('redeem_custom_avatar', 'redeem_boost_72h') and points_delta < 0 and counts_toward_lifetime = false)
    or (entry_type = 'admin_adjustment' and counts_toward_lifetime = (points_delta > 0))
  )
);

create unique index reward_ledger_unique_grant_key
  on private.reward_ledger(unique_grant_key)
  where unique_grant_key is not null;
create index reward_ledger_user_created
  on private.reward_ledger(user_id, created_at desc, id desc);
create index reward_ledger_idea_reward
  on private.reward_ledger(idea_id)
  where entry_type = 'idea_reward' and idea_id is not null;

-- 3. Custom Profile Avatar moderation state (reuses manual moderation & media_assets).
create table private.profile_avatar_reviews (
  media_id uuid primary key references public.media_assets(id) on delete cascade,
  user_id uuid not null references public.seller_profiles(user_id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'removed')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  reason text check (reason is null or char_length(btrim(reason)) <= 500),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create index profile_avatar_reviews_status
  on private.profile_avatar_reviews(status, created_at asc, media_id asc);
create index profile_avatar_reviews_user
  on private.profile_avatar_reviews(user_id, created_at desc);

-- Forced RLS and strict grants.
alter table private.reward_accounts enable row level security;
alter table private.reward_accounts force row level security;
alter table private.reward_redemptions enable row level security;
alter table private.reward_redemptions force row level security;
alter table private.reward_ledger enable row level security;
alter table private.reward_ledger force row level security;
alter table private.profile_avatar_reviews enable row level security;
alter table private.profile_avatar_reviews force row level security;

revoke all on private.reward_accounts, private.reward_redemptions,
  private.reward_ledger, private.profile_avatar_reviews
  from public, anon, authenticated, service_role;

create policy reward_accounts_manage on private.reward_accounts to postgres using (true) with check (true);
create policy reward_redemptions_manage on private.reward_redemptions to postgres using (true) with check (true);
create policy reward_ledger_manage on private.reward_ledger to postgres using (true) with check (true);
create policy avatar_reviews_manage on private.profile_avatar_reviews to postgres using (true) with check (true);

-- Narrow read grants for existing capability roles used by profile & public projections.
grant select (media_id, status) on private.profile_avatar_reviews to padelhub_market_reader;
create policy avatar_reviews_public_approved on private.profile_avatar_reviews
  for select to padelhub_market_reader using (status = 'approved');

grant select (user_id, custom_avatar_unlocked) on private.reward_accounts to padelhub_profile_writer;
create policy reward_accounts_owner_read on private.reward_accounts
  for select to padelhub_profile_writer using (user_id = (select private.auth_uid()));

grant select (media_id, user_id, status, reason) on private.profile_avatar_reviews to padelhub_profile_writer;
create policy avatar_reviews_owner_read on private.profile_avatar_reviews
  for select to padelhub_profile_writer using (user_id = (select private.auth_uid()));

-- Allow profile_writer to clear avatar_media_id when switching back to a preset or default initials.
grant update (avatar_media_id) on public.seller_profiles to padelhub_profile_writer;

-- 4. Extend Featured campaigns source to support narrow Personal 'reward_boost' path
--    while preventing transfers and paid credit conversion.
do $$
declare
  con_name text;
begin
  select c.conname into con_name
  from pg_constraint c
  where c.conrelid = 'private.featured_campaigns'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%admin_pilot%'
    and pg_get_constraintdef(c.oid) like '%subscription_starter%'
  limit 1;
  if con_name is not null then
    execute format('alter table private.featured_campaigns drop constraint %I', con_name);
  end if;
end $$;

alter table private.featured_campaigns
  add constraint featured_campaigns_source_check check (source in (
    'admin_pilot',
    'subscription_starter',
    'subscription_pro',
    'standalone',
    'complimentary',
    'replacement',
    'reward_boost'
  ));

-- Update private.apply_featured_transition so 'reward_boost' is NEVER transferable on sold/traded.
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

  p_now := greatest(p_now, clock_timestamp());
  select * into snap from private.featured_live_snapshot(c, p_now);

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
    -- Personal reward boosts are never transferable and never convertible to paid credits.
    is_transferable := (
      c.source <> 'reward_boost'
      and p_target_reason in ('sold', 'traded')
      and not c.transfer_used
      and c.transferred_from_campaign_id is null
      and snap.live_remaining_ms > 0
    );
    if is_transferable then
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

-- Prevent service-recovery replacement from ever converting a reward_boost into a paid credit.
create or replace function public.admin_featured_recover(
  p_campaign_id uuid, p_start timestamp, p_hours integer, p_incident text,
  p_reason text, p_key text, p_replace boolean default false
) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  actor_id uuid := private.admin_bulk_require_caller();
  ref text := lower(btrim(p_incident));
  why text := btrim(p_reason);
  loss_start timestamptz := p_start at time zone 'Africa/Cairo';
  span tstzrange;
  prof public.seller_profiles;
  c private.featured_campaigns;
  prior private.featured_recovery;
  observed timestamptz;
  response jsonb;
  replacement_id uuid;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Requires read committed' using errcode='25001';
  end if;
  if p_start is null or not isfinite(p_start) or p_hours is null or p_hours not between 1 and 168
    or p_replace is null or coalesce(length(ref),0) not between 3 and 80
    or coalesce(length(why),0) not between 3 and 500 or coalesce(length(btrim(p_key)),0) not between 8 and 128 then
    raise exception 'Invalid incident' using errcode='22023';
  end if;
  p_key := btrim(p_key);
  span := tstzrange(loss_start,loss_start+p_hours*interval '1 hour','[)');
  select s.* into prof from public.seller_profiles s join public.listings l on l.seller_id=s.user_id
    join private.featured_campaigns f on f.listing_id=l.id where f.id=p_campaign_id for share of s;
  if not found then raise exception 'Missing owner' using errcode='PT404'; end if;
  perform 1 from private.featured_inventory_state where id for update;
  select * into strict c from private.featured_campaigns where id=p_campaign_id for update;
  observed := clock_timestamp();
  select * into prior from private.featured_recovery where campaign_id=c.id and request_key=p_key;
  if found then
    if prior.loss=span and prior.incident=ref and prior.reason=why and prior.replacement=p_replace then
      return prior.result || jsonb_build_object('idempotent_replay',true);
    end if;
    raise exception 'Conflicting retry' using errcode='PT409';
  end if;
  if prof.account_status<>'active' or exists(select from private.account_deletion_requests where user_id=prof.user_id and status='pending')
     or (c.state in ('paused_seller','paused_platform') and upper(span)>c.state_changed_at)
     or lower(span)<c.starts_at or upper(span)>least(observed,c.ends_at)
     or exists(select from private.featured_outage_windows where tstzrange(started_at,ended_at,'[)') && span)
     or exists(select from private.featured_recovery where campaign_id=c.id
         and (incident=ref or loss && span or replacement))
     or exists(select from private.featured_protected_intervals where campaign_id=c.id and protected_time && span) then
    raise exception 'Ineligible or already protected incident' using errcode='PT409';
  end if;
  if p_replace then
    if c.source = 'reward_boost' or prof.account_type<>'business' or not exists(select from private.featured_live_snapshot(c,observed)
      where effective_close_reason='expired') then
      raise exception 'Only expired business campaigns qualify' using errcode='PT409';
    end if;
    insert into private.featured_credits(owner_user_id,source,duration_hours,issued_by,issue_reason)
      values(prof.user_id,'replacement',72,actor_id,why) returning id into replacement_id;
    response := jsonb_build_object('credit_id',replacement_id,'duration_hours',72);
  else
    response := public.admin_featured_extend_campaign(c.id,p_hours,why,p_key);
  end if;
  insert into private.featured_recovery(campaign_id,incident,loss,actor,reason,request_key,replacement,result)
    values(c.id,ref,span,actor_id,why,p_key,p_replace,response);
  insert into private.audit_logs(actor_user_id,actor_role,action,target_type,target_id,after_state,reason)
    values(actor_id,'admin','featured.recovery','listing',c.listing_id::text,
      response || jsonb_build_object('campaign_id',c.id,'incident',ref,'from',lower(span),'until',upper(span)),why);
  return response;
end $$;
revoke all on function public.admin_featured_recover(uuid,timestamp,integer,text,text,text,boolean) from public,anon,service_role;
grant execute on function public.admin_featured_recover(uuid,timestamp,integer,text,text,text,boolean) to authenticated;

-- 5. Update public.browse_featured_listings with Paid weight 3 vs Reward weight 1 under contention.
--    Preserves identical seller-fair round-robin when only paid campaigns compete; eliminates duplicate placements.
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
    -- Smooth deterministic ring: paid ads receive 3 evenly spaced tickets, reward boosts 1 ticket.
    select
      c.id,
      row_number() over (
        order by ((gs.k::numeric + (c.ad_ord::numeric + 0.5) / greatest(c.total_ads, 1)::numeric) / c.weight::numeric), c.id, gs.k
      ) - 1 as ring_pos,
      sum(c.weight) over () as ring_size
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

reset role;
revoke create on schema public from padelhub_feature_reader;
revoke all on function public.browse_featured_listings(
  text, text, text, text, text, text, integer, integer, numeric, integer, bigint
) from public, service_role;
grant execute on function public.browse_featured_listings(
  text, text, text, text, text, text, integer, integer, numeric, integer, bigint
) to anon, authenticated;

-- 6. Internal helper to ensure and lock a user's reward account row.
create or replace function private.ensure_reward_account_for_update(p_user_id uuid)
returns private.reward_accounts
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  acct private.reward_accounts;
begin
  insert into private.reward_accounts(user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  select * into strict acct
  from private.reward_accounts
  where user_id = p_user_id
  for update;

  return acct;
end $$;
revoke all on function private.ensure_reward_account_for_update(uuid)
  from public, anon, authenticated, service_role;

-- Internal helper for Cairo weekly share claims (used by public RPC with clock_timestamp()
-- and directly testable in pgTAP for Friday/Saturday DST boundaries).
create or replace function private.claim_weekly_share_at(
  p_user_id uuid,
  p_action text,
  p_now timestamptz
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
  win record;
  has_active_ad boolean := false;
  v_grant_key text;
  inserted_id uuid;
  new_spendable integer;
  new_lifetime integer;
begin
  if p_action is null or p_action not in ('share_profile', 'copy_link', 'copy_qr') then
    raise exception 'Invalid share action' using errcode = '22023';
  end if;

  select * into prof from public.seller_profiles where user_id = p_user_id for share;
  if not found or prof.account_status <> 'active' then
    raise exception 'Account unavailable' using errcode = '42501';
  end if;
  if prof.account_type <> 'individual' then
    raise exception 'Personal account required for rewards' using errcode = '42501';
  end if;

  select * into win from private.cairo_week_window(p_now);
  acct := private.ensure_reward_account_for_update(p_user_id);

  -- Never make a private profile public automatically.
  if not prof.is_public then
    return jsonb_build_object(
      'awarded', false,
      'points_awarded', 0,
      'already_collected', false,
      'eligible', false,
      'ineligible_reason', 'profile_private',
      'week_key', win.week_key,
      'next_reset_at', win.next_reset_at,
      'spendable_balance', acct.spendable_balance,
      'lifetime_earned', acct.lifetime_earned
    );
  end if;

  select exists (
    select 1 from public.listings l
    where l.seller_id = p_user_id
      and l.status = 'active'
      and l.seller_deleted_at is null
      and private.featured_visible(l.id)
  ) into has_active_ad;

  if not has_active_ad then
    return jsonb_build_object(
      'awarded', false,
      'points_awarded', 0,
      'already_collected', false,
      'eligible', false,
      'ineligible_reason', 'active_ad_required',
      'week_key', win.week_key,
      'next_reset_at', win.next_reset_at,
      'spendable_balance', acct.spendable_balance,
      'lifetime_earned', acct.lifetime_earned
    );
  end if;

  v_grant_key := 'share:' || p_user_id::text || ':' || win.week_key;

  insert into private.reward_ledger (
    user_id, entry_type, points_delta, counts_toward_lifetime,
    unique_grant_key, share_action, week_key, actor_user_id, created_at
  ) values (
    p_user_id, 'weekly_share', 50, true,
    v_grant_key, p_action, win.week_key, p_user_id, p_now
  )
  on conflict (unique_grant_key) where unique_grant_key is not null do nothing
  returning id into inserted_id;

  if inserted_id is null then
    return jsonb_build_object(
      'awarded', false,
      'points_awarded', 0,
      'already_collected', true,
      'eligible', true,
      'ineligible_reason', null,
      'week_key', win.week_key,
      'next_reset_at', win.next_reset_at,
      'spendable_balance', acct.spendable_balance,
      'lifetime_earned', acct.lifetime_earned
    );
  end if;

  update private.reward_accounts
  set spendable_balance = spendable_balance + 50,
      lifetime_earned = lifetime_earned + 50,
      updated_at = p_now
  where user_id = p_user_id
  returning spendable_balance, lifetime_earned into new_spendable, new_lifetime;

  return jsonb_build_object(
    'awarded', true,
    'points_awarded', 50,
    'already_collected', false,
    'eligible', true,
    'ineligible_reason', null,
    'week_key', win.week_key,
    'next_reset_at', win.next_reset_at,
    'spendable_balance', new_spendable,
    'lifetime_earned', new_lifetime
  );
end $$;
revoke all on function private.claim_weekly_share_at(uuid, text, timestamptz)
  from public, anon, authenticated, service_role;

-- 7. Public authenticated Rewards RPCs.
create or replace function public.claim_weekly_share_reward(p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  caller uuid := private.verified_auth_caller();
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Weekly share claim requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  perform private.require_mutable_account(caller);
  return private.claim_weekly_share_at(caller, p_action, clock_timestamp());
end $$;
revoke all on function public.claim_weekly_share_reward(text) from public, anon, service_role;
grant execute on function public.claim_weekly_share_reward(text) to authenticated;

create or replace function public.dismiss_rewards_welcome_notice()
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  caller uuid := private.verified_auth_caller();
  now_ts timestamptz := clock_timestamp();
begin
  perform private.require_mutable_account(caller);
  perform 1 from public.seller_profiles where user_id = caller for share;
  if not found then
    return jsonb_build_object('dismissed', false);
  end if;

  insert into private.reward_accounts (user_id, welcome_notice_dismissed_at, updated_at)
  values (caller, now_ts, now_ts)
  on conflict (user_id) do update
  set welcome_notice_dismissed_at = coalesce(private.reward_accounts.welcome_notice_dismissed_at, now_ts),
      updated_at = now_ts;

  return jsonb_build_object('dismissed', true, 'dismissed_at', now_ts);
end $$;
revoke all on function public.dismiss_rewards_welcome_notice() from public, anon, service_role;
grant execute on function public.dismiss_rewards_welcome_notice() to authenticated;

create or replace function public.get_my_rewards_dashboard()
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  caller uuid := private.verified_auth_caller();
  now_ts timestamptz := clock_timestamp();
  win record;
  settings public.platform_settings;
  prof public.seller_profiles;
  acct private.reward_accounts;
  has_pending_del boolean := false;
  has_whatsapp boolean := false;
  has_active_ad boolean := false;
  is_eligible_personal boolean := false;
  welcome_granted_now boolean := false;
  welcome_inserted_id uuid;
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
      'welcome_grant_enabled', coalesce(settings.rewards_welcome_grant_enabled, false),
      'welcome_grant_points', coalesce(settings.rewards_welcome_grant_points, 250),
      'welcome_granted_now', false,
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

  -- Optional welcome grant on first authenticated rewards access ONLY when explicitly enabled.
  if is_eligible_personal
    and coalesce(settings.rewards_welcome_grant_enabled, false)
    and coalesce(settings.rewards_welcome_grant_points, 0) > 0 then
    acct := private.ensure_reward_account_for_update(caller);
    insert into private.reward_ledger (
      user_id, entry_type, points_delta, counts_toward_lifetime,
      unique_grant_key, actor_user_id, reason, created_at
    ) values (
      caller, 'welcome_grant', settings.rewards_welcome_grant_points, true,
      'welcome:' || caller::text, caller, 'Welcome rewards grant', now_ts
    )
    on conflict (unique_grant_key) where unique_grant_key is not null do nothing
    returning id into welcome_inserted_id;

    if welcome_inserted_id is not null then
      update private.reward_accounts
      set spendable_balance = spendable_balance + settings.rewards_welcome_grant_points,
          lifetime_earned = lifetime_earned + settings.rewards_welcome_grant_points,
          updated_at = now_ts
      where user_id = caller
      returning * into acct;
      welcome_granted_now := true;
    end if;
  else
    select * into acct from private.reward_accounts where user_id = caller;
  end if;

  -- Derive lifetime earned strictly from valid earning ledger entries; spendable balance from full ledger.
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

  -- Redemption history with live boost status (stays permanently visible after expiry).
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
    'welcome_grant_enabled', coalesce(settings.rewards_welcome_grant_enabled, false),
    'welcome_grant_points', coalesce(settings.rewards_welcome_grant_points, 250),
    'welcome_granted_now', welcome_granted_now,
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

-- 8. Spend 500 points once for permanent custom profile picture access (free for Business).
create or replace function public.unlock_custom_avatar(p_idempotency_key text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  caller uuid := private.verified_auth_caller();
  v_key text := coalesce(nullif(btrim(p_idempotency_key), ''), 'avatar_unlock:' || caller::text);
  prof public.seller_profiles;
  acct private.reward_accounts;
  now_ts timestamptz;
  v_redemption_id uuid := gen_random_uuid();
  v_new_balance integer;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Avatar unlock requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  if char_length(v_key) < 8 or char_length(v_key) > 128 then
    raise exception 'Invalid idempotency key' using errcode = '22023';
  end if;

  perform private.require_mutable_account(caller);

  select * into prof from public.seller_profiles where user_id = caller for share;
  if not found or prof.account_status <> 'active' then
    raise exception 'Account unavailable' using errcode = '42501';
  end if;

  if prof.account_type = 'business' then
    return jsonb_build_object(
      'unlocked', true,
      'already_unlocked', true,
      'business_included', true,
      'points_spent', 0
    );
  end if;

  if prof.account_type <> 'individual' then
    raise exception 'Personal account required' using errcode = '42501';
  end if;

  acct := private.ensure_reward_account_for_update(caller);

  -- Idempotent permanent unlock: never double-charge on retries or failed uploads.
  if acct.custom_avatar_unlocked then
    return jsonb_build_object(
      'unlocked', true,
      'already_unlocked', true,
      'business_included', false,
      'points_spent', 0,
      'spendable_balance', acct.spendable_balance,
      'lifetime_earned', acct.lifetime_earned
    );
  end if;

  if acct.spendable_balance < 500 then
    raise exception 'Insufficient points' using errcode = 'PT409';
  end if;

  now_ts := clock_timestamp();

  insert into private.reward_redemptions (
    id, user_id, reward_type, points_spent, status, idempotency_key, created_at
  ) values (
    v_redemption_id, caller, 'custom_avatar', 500, 'completed', v_key, now_ts
  );

  insert into private.reward_ledger (
    user_id, entry_type, points_delta, counts_toward_lifetime,
    unique_grant_key, redemption_id, actor_user_id, created_at
  ) values (
    caller, 'redeem_custom_avatar', -500, false,
    'redeem_avatar:' || caller::text, v_redemption_id, caller, now_ts
  );

  update private.reward_accounts
  set spendable_balance = spendable_balance - 500,
      custom_avatar_unlocked = true,
      custom_avatar_unlocked_at = now_ts,
      updated_at = now_ts
  where user_id = caller
  returning spendable_balance into v_new_balance;

  insert into private.audit_logs (
    actor_user_id, actor_role, action, target_type, target_id, after_state
  ) values (
    caller, 'owner', 'rewards.unlock_custom_avatar', 'profile', prof.public_id::text,
    jsonb_build_object('redemption_id', v_redemption_id, 'points_spent', 500)
  );

  return jsonb_build_object(
    'unlocked', true,
    'already_unlocked', false,
    'business_included', false,
    'redemption_id', v_redemption_id,
    'points_spent', 500,
    'spendable_balance', v_new_balance,
    'lifetime_earned', acct.lifetime_earned
  );
end $$;
revoke all on function public.unlock_custom_avatar(text) from public, anon, service_role;
grant execute on function public.unlock_custom_avatar(text) to authenticated;

-- 9. Spend 1,000 points for a 72-hour promotional boost on an eligible owned ad (active Personal only).
create or replace function public.redeem_reward_boost(
  p_listing_id uuid,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  caller uuid := private.verified_auth_caller();
  v_key text := btrim(coalesce(p_idempotency_key, ''));
  prof public.seller_profiles;
  ct_whatsapp text;
  acct private.reward_accounts;
  ad public.listings;
  prior private.reward_redemptions;
  existing private.featured_campaigns;
  started timestamptz;
  v_campaign_id uuid := gen_random_uuid();
  v_redemption_id uuid := gen_random_uuid();
  v_new_balance integer;
  duration_ms bigint := 72::bigint * 3600000;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Reward boost redemption requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  if p_listing_id is null or char_length(v_key) < 8 or char_length(v_key) > 128 then
    raise exception 'Invalid redemption request' using errcode = '22023';
  end if;

  if not private.featured_is_enabled() then
    raise exception 'Featured promotions are currently paused' using errcode = 'PT409';
  end if;

  -- Deterministic lock order: auth.users -> seller_profiles -> reward_accounts -> listings -> featured_inventory_state -> featured_campaigns.
  perform private.require_mutable_account(caller);

  select * into prof from public.seller_profiles where user_id = caller for share;
  if not found or prof.account_status <> 'active' then
    raise exception 'Account unavailable' using errcode = '42501';
  end if;
  if prof.account_type <> 'individual' then
    raise exception 'Personal account required for reward boost' using errcode = '42501';
  end if;

  acct := private.ensure_reward_account_for_update(caller);

  -- Idempotency check under account lock.
  select * into prior
  from private.reward_redemptions
  where user_id = caller and reward_type = 'boost_72h' and idempotency_key = v_key;
  if found then
    if prior.listing_id = p_listing_id then
      return jsonb_build_object(
        'redemption_id', prior.id,
        'campaign_id', prior.campaign_id,
        'listing_id', prior.listing_id,
        'duration_hours', prior.duration_hours,
        'points_spent', prior.points_spent,
        'spendable_balance', acct.spendable_balance,
        'lifetime_earned', acct.lifetime_earned,
        'idempotent_replay', true
      );
    end if;
    raise exception 'Idempotency key conflict' using errcode = 'PT409';
  end if;

  if not prof.is_public or not prof.public_contact_consent then
    raise exception 'Public profile and contact consent required' using errcode = 'PT409';
  end if;

  select whatsapp_e164 into ct_whatsapp from private.seller_contacts where user_id = caller;
  if ct_whatsapp is null or btrim(ct_whatsapp) = '' then
    raise exception 'WhatsApp contact required' using errcode = 'PT409';
  end if;

  -- Validate listing ownership and eligibility BEFORE charging points.
  select * into ad from public.listings where id = p_listing_id for update;
  if not found or ad.seller_id <> caller or ad.seller_deleted_at is not null then
    raise exception 'Listing not found' using errcode = '42501';
  end if;

  if ad.status <> 'active'
    or ad.last_approved_content_version is distinct from ad.content_version
    or not private.featured_visible(p_listing_id) then
    raise exception 'Listing not eligible' using errcode = 'PT409';
  end if;

  -- Serialize inventory floor evaluation.
  perform 1 from private.featured_inventory_state where id for update;
  started := clock_timestamp();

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

  if not private.featured_marketplace_has_inventory() then
    raise exception 'Insufficient inventory' using errcode = 'PT409';
  end if;

  -- Check balance AFTER all eligibility validations pass.
  if acct.spendable_balance < 1000 then
    raise exception 'Insufficient points' using errcode = 'PT409';
  end if;

  insert into private.featured_campaigns (
    id, listing_id, approved_version,
    identity_category, identity_brand_slug, identity_brand_custom, identity_model,
    identity_confirmed_at, identity_confirmed_by,
    started_by, starts_at, duration_hours, remaining_ms,
    state, state_changed_at, ends_at, original_ends_at,
    credit_id, source, idempotency_key, transferable
  ) values (
    v_campaign_id, p_listing_id, ad.content_version,
    ad.category, ad.brand_slug, ad.brand_custom, ad.model,
    started, caller,
    caller, started, 72, duration_ms,
    'running', started,
    started + interval '72 hours',
    started + interval '72 hours',
    null, 'reward_boost', 'reward:' || v_key, false
  );

  insert into private.reward_redemptions (
    id, user_id, reward_type, points_spent, status,
    listing_id, listing_title_snapshot, campaign_id, duration_hours, idempotency_key, created_at
  ) values (
    v_redemption_id, caller, 'boost_72h', 1000, 'active',
    p_listing_id, ad.title, v_campaign_id, 72, v_key, started
  );

  insert into private.reward_ledger (
    user_id, entry_type, points_delta, counts_toward_lifetime,
    unique_grant_key, redemption_id, actor_user_id, created_at
  ) values (
    caller, 'redeem_boost_72h', -1000, false,
    'redeem_boost:' || caller::text || ':' || v_key, v_redemption_id, caller, started
  );

  update private.reward_accounts
  set spendable_balance = spendable_balance - 1000,
      updated_at = started
  where user_id = caller
  returning spendable_balance into v_new_balance;

  update private.featured_inventory_state set is_eligible = true, changed_at = started
    where id and not is_eligible;

  insert into private.audit_logs (
    actor_user_id, actor_role, action, target_type, target_id, after_state
  ) values (
    caller, 'owner', 'rewards.redeem_boost', 'listing', p_listing_id::text,
    jsonb_build_object(
      'redemption_id', v_redemption_id,
      'campaign_id', v_campaign_id,
      'source', 'reward_boost',
      'duration_hours', 72,
      'points_spent', 1000
    )
  );

  return jsonb_build_object(
    'redemption_id', v_redemption_id,
    'campaign_id', v_campaign_id,
    'listing_id', p_listing_id,
    'duration_hours', 72,
    'ends_at', started + interval '72 hours',
    'points_spent', 1000,
    'spendable_balance', v_new_balance,
    'lifetime_earned', acct.lifetime_earned,
    'idempotent_replay', false
  );
end $$;
revoke all on function public.redeem_reward_boost(uuid, text) from public, anon, service_role;
grant execute on function public.redeem_reward_boost(uuid, text) to authenticated;

-- 10. Custom Profile Avatar server-only upload save & delivery + manual moderation.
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

  -- Attach custom avatar; never delete prior media_assets. Keep avatar_preset intact as fallback while pending.
  update public.seller_profiles
  set avatar_media_id = p_asset,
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

create or replace function public.get_avatar_delivery(
  p_asset uuid,
  p_viewer uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a public.media_assets;
  rev private.profile_avatar_reviews;
  prof public.seller_profiles;
begin
  select * into a
  from public.media_assets
  where id = p_asset and status = 'ready' and purpose = 'profile_avatar';
  if not found then
    return null;
  end if;

  -- Owner can always preview their own uploaded avatar (pending, approved, or rejected).
  if p_viewer is not null and a.owner_id = p_viewer then
    return jsonb_build_object('manifest', a.ready_manifest, 'is_public', false);
  end if;

  select * into prof
  from public.seller_profiles
  where user_id = a.owner_id
    and avatar_media_id = a.id
    and is_public
    and account_status = 'active';
  if not found then
    return null;
  end if;

  select * into rev
  from private.profile_avatar_reviews
  where media_id = a.id and status = 'approved';
  if not found then
    return null;
  end if;

  return jsonb_build_object('manifest', a.ready_manifest, 'is_public', true);
end $$;
revoke all on function public.get_avatar_delivery(uuid, uuid) from public, anon, authenticated;
grant execute on function public.get_avatar_delivery(uuid, uuid) to service_role;

create or replace function public.admin_get_avatar_delivery(p_asset uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := private.admin_bulk_require_caller();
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

-- 11. Update profile & public projections to expose approved avatar_media_id and clear custom avatar on preset change.
grant padelhub_profile_writer, padelhub_market_reader to postgres;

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
  update public.seller_profiles set
    display_name = case when p_patch ? 'display_name' then p_patch->>'display_name' else display_name end,
    governorate_slug = case when p_patch ? 'governorate_slug' then p_patch->>'governorate_slug' else governorate_slug end,
    account_type = target_type,
    bio = case when p_patch ? 'bio' then p_patch->>'bio' else bio end,
    district_text = case when p_patch ? 'district_text' then p_patch->>'district_text' else district_text end,
    favorite_racket = case when p_patch ? 'favorite_racket' then p_patch->>'favorite_racket' else favorite_racket end,
    avatar_preset = case when p_patch ? 'avatar_preset' then p_patch->>'avatar_preset' else avatar_preset end,
    -- Explicitly choosing a preset or initials clears active custom avatar reference without deleting media_assets.
    avatar_media_id = case when p_patch ? 'avatar_preset' then null else avatar_media_id end,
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
    'avatar_moderation_status', case when p.avatar_media_id is null then null else ar.status end,
    'avatar_rejection_reason', case when p.avatar_media_id is not null and ar.status in ('rejected', 'removed') then ar.reason else null end,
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
  left join private.profile_avatar_reviews ar on ar.media_id = p.avatar_media_id
  where p.user_id = caller;

  return result;
end $$;

create or replace function private.market_item(p_listing uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', l.id,
    'title', l.title,
    'category', l.category,
    'status', l.status,
    'brand_slug', l.brand_slug,
    'brand_custom', l.brand_custom,
    'model', l.model,
    'description', l.description,
    'governorate_slug', l.governorate_slug,
    'zone_slug', l.zone_slug,
    'district_text', l.district_text,
    'condition', l.condition,
    'condition_disclosure', l.condition_disclosure,
    'offer_type', l.offer_type,
    'price_egp', l.price_egp,
    'is_negotiable', l.is_negotiable,
    'has_original_receipt', l.has_original_receipt,
    'has_original_cover', l.has_original_cover,
    'meetup_inspect_ok', l.meetup_inspect_ok,
    'swap_preference', l.swap_preference,
    'racket_damage_repair_disclosure', l.racket_damage_repair_disclosure,
    'racket_year', l.racket_year,
    'racket_shape', l.racket_shape,
    'racket_weight_grams', l.racket_weight_grams,
    'racket_purchase_date', l.racket_purchase_date,
    'shoe_size_eu', l.shoe_size_eu,
    'balls_quantity_packaging', l.balls_quantity_packaging,
    'balls_availability_note', l.balls_availability_note,
    'last_confirmed_available_at', l.last_confirmed_available_at,
    'published_at', l.published_at,
    'seller', jsonb_build_object(
      'display_name', p.display_name,
      'username', p.username,
      'account_type', p.account_type,
      'avatar_preset', p.avatar_preset,
      'avatar_media_id', case when ar.status = 'approved' then p.avatar_media_id else null end
    ),
    'media_ids', (select jsonb_agg(m.media_id order by m.sort_order) from public.listing_media m where m.listing_id = l.id)
  )
  from public.listings l
  join public.seller_profiles p on p.user_id = l.seller_id
  left join private.profile_avatar_reviews ar on ar.media_id = p.avatar_media_id and ar.status = 'approved'
  where l.id = p_listing;
$$;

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
  approved_avatar uuid := null;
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

  if p.avatar_media_id is not null then
    select ar.media_id into approved_avatar
    from private.profile_avatar_reviews ar
    where ar.media_id = p.avatar_media_id and ar.status = 'approved';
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
    'avatar_preset', p.avatar_preset,
    'avatar_media_id', approved_avatar,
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

revoke padelhub_profile_writer, padelhub_market_reader from postgres;

-- 12. Update Community idea queries to surface preserved idea reward records.
create or replace function public.get_my_community_ideas()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  caller uuid := private.verified_auth_caller();
  win record;
  week_count integer := 0;
  v_items jsonb := '[]'::jsonb;
begin
  select * into win from private.cairo_week_window(statement_timestamp());

  select count(*)::integer into week_count
  from private.community_ideas
  where author_user_id = caller
    and submission_week_key = win.week_key;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id,
    'body', i.body,
    'status', i.status,
    'consent_whatsapp_contact', i.consent_whatsapp_contact,
    'consent_social_credit', i.consent_social_credit,
    'upvotes_count', i.upvotes_count,
    'downvotes_count', i.downvotes_count,
    'published_at', i.published_at,
    'created_at', i.created_at,
    'rewarded', (rl.id is not null),
    'rewarded_points', coalesce(rl.points_delta, 0),
    'rewarded_at', rl.created_at
  ) order by i.created_at desc, i.id desc), '[]'::jsonb)
  into v_items
  from (
    select * from private.community_ideas
    where author_user_id = caller
    order by created_at desc, id desc
    limit 50
  ) i
  left join private.reward_ledger rl
    on rl.idea_id = i.id and rl.entry_type = 'idea_reward';

  return jsonb_build_object(
    'submissions_this_week', week_count,
    'weekly_submission_limit', 3,
    'next_submission_reset_at', win.next_reset_at,
    'items', v_items
  );
end $$;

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
  actor uuid := private.admin_bulk_require_caller();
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

-- 13. Admin Rewards RPCs: 150-pt idea reward (separate from publish), lookup, audited manual adjustment,
--     welcome-grant switch, and custom avatar moderation.
create or replace function public.admin_award_idea_reward(
  p_idea_id uuid,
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
  clean_reason text := coalesce(nullif(btrim(p_reason), ''), 'Selected original community idea');
  idea private.community_ideas;
  prof public.seller_profiles;
  has_pending_del boolean := false;
  acct private.reward_accounts;
  now_ts timestamptz;
  inserted_id uuid;
  v_new_balance integer;
  v_new_lifetime integer;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Idea reward requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  if p_idea_id is null or char_length(clean_reason) < 3 or char_length(clean_reason) > 500 then
    raise exception 'Invalid idea reward request' using errcode = '22023';
  end if;

  select * into idea from private.community_ideas where id = p_idea_id for update;
  if not found then
    raise exception 'Idea not found' using errcode = 'PT404';
  end if;
  if idea.removed_at is not null or idea.status = 'declined' then
    raise exception 'Declined or removed ideas cannot be newly rewarded' using errcode = 'PT409';
  end if;

  select * into prof from public.seller_profiles where user_id = idea.author_user_id for share;
  if not found or prof.account_status <> 'active' or prof.account_type <> 'individual' then
    raise exception 'Author not eligible for rewards' using errcode = 'PT409';
  end if;

  select exists (
    select 1 from private.account_deletion_requests
    where user_id = idea.author_user_id and status = 'pending'
  ) into has_pending_del;
  if has_pending_del then
    raise exception 'Author not eligible for rewards' using errcode = 'PT409';
  end if;

  acct := private.ensure_reward_account_for_update(idea.author_user_id);
  now_ts := clock_timestamp();

  -- Strictly once per idea (unique_grant_key = 'idea_reward:<idea_id>'), preserved on status changes or removal.
  insert into private.reward_ledger (
    user_id, entry_type, points_delta, counts_toward_lifetime,
    unique_grant_key, idea_id, actor_user_id, reason, created_at
  ) values (
    idea.author_user_id, 'idea_reward', 150, true,
    'idea_reward:' || p_idea_id::text, p_idea_id, actor, clean_reason, now_ts
  )
  on conflict (unique_grant_key) where unique_grant_key is not null do nothing
  returning id into inserted_id;

  if inserted_id is null then
    raise exception 'Idea already rewarded' using errcode = 'PT409';
  end if;

  update private.reward_accounts
  set spendable_balance = spendable_balance + 150,
      lifetime_earned = lifetime_earned + 150,
      updated_at = now_ts
  where user_id = idea.author_user_id
  returning spendable_balance, lifetime_earned into v_new_balance, v_new_lifetime;

  insert into private.audit_logs (
    actor_user_id, actor_role, action, target_type, target_id, after_state, reason
  ) values (
    actor, 'admin', 'rewards.idea_award', 'community_idea', p_idea_id::text,
    jsonb_build_object(
      'ledger_id', inserted_id,
      'author_public_id', prof.public_id,
      'points', 150,
      'spendable_balance', v_new_balance,
      'lifetime_earned', v_new_lifetime
    ),
    clean_reason
  );

  return jsonb_build_object(
    'idea_id', p_idea_id,
    'ledger_id', inserted_id,
    'points_awarded', 150,
    'spendable_balance', v_new_balance,
    'lifetime_earned', v_new_lifetime,
    'rewarded_at', now_ts
  );
end $$;
revoke all on function public.admin_award_idea_reward(uuid, text) from public, anon, service_role;
grant execute on function public.admin_award_idea_reward(uuid, text) to authenticated;

create or replace function public.admin_lookup_reward_account(p_query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  actor uuid := private.admin_bulk_require_caller();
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

  select * into prof from public.seller_profiles where public_id = p_seller_public_id for share;
  if not found then
    raise exception 'Profile not found' using errcode = 'PT404';
  end if;

  acct := private.ensure_reward_account_for_update(prof.user_id);
  now_ts := clock_timestamp();
  v_grant_key := case when v_key is not null then 'admin_adj:' || actor::text || ':' || v_key else null end;

  if v_grant_key is not null and exists (
    select 1 from private.reward_ledger where unique_grant_key = v_grant_key
  ) then
    return jsonb_build_object(
      'public_id', prof.public_id,
      'spendable_balance', acct.spendable_balance,
      'lifetime_earned', acct.lifetime_earned,
      'idempotent_replay', true
    );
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

create or replace function public.admin_set_rewards_welcome_grant(
  p_enabled boolean,
  p_reason text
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
  prev boolean;
begin
  if p_enabled is null or char_length(clean_reason) < 3 or char_length(clean_reason) > 500 then
    raise exception 'Reason required' using errcode = '22023';
  end if;

  select rewards_welcome_grant_enabled into prev from public.platform_settings where id for update;
  update public.platform_settings
  set rewards_welcome_grant_enabled = p_enabled
  where id;

  insert into private.audit_logs (
    actor_user_id, actor_role, action, target_type, target_id, before_state, after_state, reason
  ) values (
    actor, 'admin', 'rewards.welcome_grant_toggle', 'settings', 'platform_settings',
    jsonb_build_object('rewards_welcome_grant_enabled', prev),
    jsonb_build_object('rewards_welcome_grant_enabled', p_enabled),
    clean_reason
  );

  return jsonb_build_object('rewards_welcome_grant_enabled', p_enabled);
end $$;
revoke all on function public.admin_set_rewards_welcome_grant(boolean, text) from public, anon, service_role;
grant execute on function public.admin_set_rewards_welcome_grant(boolean, text) to authenticated;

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
  actor uuid := private.admin_bulk_require_caller();
  safe_status text := coalesce(nullif(btrim(p_status), ''), 'pending');
  safe_page integer := coalesce(p_page, 1);
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if safe_status not in ('pending', 'approved', 'rejected', 'removed') then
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
      (p.avatar_media_id = ar.media_id) as is_current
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

  next_status := case p_decision
    when 'approve' then 'approved'
    when 'reject' then 'rejected'
    else 'removed'
  end;

  update private.profile_avatar_reviews
  set status = next_status,
      reviewed_by = actor,
      reviewed_at = now_ts,
      reason = clean_reason,
      updated_at = now_ts
  where media_id = p_media_id;

  if next_status = 'removed' and prof.avatar_media_id = p_media_id then
    update public.seller_profiles
    set avatar_media_id = null,
        avatar_generation = avatar_generation + 1,
        version = version + 1,
        updated_at = now_ts
    where user_id = rev.user_id;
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

notify pgrst, 'reload schema';
commit;
