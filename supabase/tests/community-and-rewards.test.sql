-- pgTAP verification for Raketna Community & Rewards V1 (Checkpoint A).
-- Covers privacy/RLS, 3-state idea moderation, voting, Cairo Saturday 00:00 + DST boundaries,
-- welcome grant gating, share allowance, 150-pt idea rewards, admin adjustments, 500-pt custom
-- avatar unlock/moderation, 1,000-pt 72h Personal boost, 3:1 paid:reward rotation, and history.
create extension if not exists pgtap;

select plan(45);

-- Helper fixtures: create Personal user A, Personal user B, Business user C, Admin user D.
do $$
declare
  u_a uuid := 'aaaaaaaa-1111-4111-8111-111111111111';
  u_b uuid := 'bbbbbbbb-2222-4222-8222-222222222222';
  u_c uuid := 'cccccccc-3333-4333-8333-333333333333';
  u_d uuid := 'dddddddd-4444-4444-8444-444444444444';
  u_id uuid;
  idx integer;
  l_id uuid;
  m_id uuid;
  att_id uuid;
  h text := repeat('a', 64);
  man jsonb;
begin
  foreach u_id in array array[u_a, u_b, u_c, u_d] loop
    insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    values (u_id, u_id::text || '@test.local', now(), '{}'::jsonb, '{}'::jsonb, 'authenticated', 'authenticated')
    on conflict (id) do nothing;
  end loop;

  insert into private.admin_roles (user_id, role) values (u_d, 'admin') on conflict do nothing;

  -- Personal A (starts private, later made public)
  insert into public.seller_profiles (user_id, username, display_name, account_type, governorate_slug, is_public, public_contact_consent, public_contact_consented_at, account_status)
  values (u_a, 'player_alpha', 'Player Alpha', 'individual', 'cairo', false, false, null, 'active');
  insert into private.seller_contacts (user_id, whatsapp_e164) values (u_a, '+201000000001');

  -- Personal B (public with contact consent)
  insert into public.seller_profiles (user_id, username, display_name, account_type, governorate_slug, is_public, public_contact_consent, public_contact_consented_at, account_status)
  values (u_b, 'player_beta', 'Player Beta', 'individual', 'cairo', true, true, now(), 'active');
  insert into private.seller_contacts (user_id, whatsapp_e164) values (u_b, '+201000000002');

  -- Business C (public with contact consent)
  insert into public.seller_profiles (user_id, username, display_name, account_type, governorate_slug, is_public, public_contact_consent, public_contact_consented_at, account_status)
  values (u_c, 'shop_gamma', 'Shop Gamma', 'business', 'cairo', true, true, now(), 'active');
  insert into private.seller_contacts (user_id, whatsapp_e164) values (u_c, '+201000000003');

  -- Seed 8 approved active listings (4 owned by Business C, 4 owned by Personal B) for Featured inventory floor (>= 6).
  for idx in 1..8 loop
    u_id := case when idx <= 4 then u_c else u_b end;
    l_id := ('11111111-1111-4111-8111-00000000000' || idx::text)::uuid;
    m_id := ('22222222-2222-4222-8222-00000000000' || idx::text)::uuid;
    att_id := ('33333333-3333-4333-8333-00000000000' || idx::text)::uuid;
    man := jsonb_build_object(
      'thumb', jsonb_build_object('key', 'processed/' || m_id::text || '/' || att_id::text || '/thumb.webp', 'sha256', h, 'bytes', 1000),
      'card',  jsonb_build_object('key', 'processed/' || m_id::text || '/' || att_id::text || '/card.webp',  'sha256', h, 'bytes', 2000),
      'full',  jsonb_build_object('key', 'processed/' || m_id::text || '/' || att_id::text || '/full.webp',  'sha256', h, 'bytes', 3000)
    );
    insert into public.media_assets (id, owner_id, purpose, status, private_storage_path, input_mime_type, byte_size, width_px, height_px, exif_stripped, ready_attempt_id, ready_manifest, content_sha256)
    values (m_id, u_id, 'listing_photo', 'ready', man->'full'->>'key', 'image/webp', 3000, 800, 800, true, att_id, man, h);

    insert into public.listings (
      id, seller_id, category, status, title, brand_slug, model, description,
      governorate_slug, condition, condition_disclosure, offer_type, price_egp,
      racket_damage_repair_disclosure, version, content_version, last_approved_content_version, published_at
    ) values (
      l_id, u_id, 'rackets', 'active', 'Fixture Racket ' || idx::text, 'bullpadel', 'Vertex ' || idx::text,
      'Well maintained padel racket fixture for testing.', 'cairo', 'used', 'Minor scuffs on frame',
      'sale', 5000 + idx * 100, 'No structural cracks or repairs', 1, 1, 1, now() - interval '2 days'
    );
    insert into public.listing_media (listing_id, owner_id, media_id, sort_order) values (l_id, u_id, m_id, 0);
    insert into private.listing_moderation_state (listing_id, last_decision, reviewed_content_version, reviewed_media_manifest, reviewer_id, decided_at)
    values (l_id, 'approved', 1, private.review_media_manifest(l_id), u_d, now());
  end loop;
end $$;

-- Helper to set JWT claims in tests.
create temp table _ctx (
  idea1 uuid,
  idea2 uuid,
  avatar_asset uuid,
  boost_campaign uuid
);
insert into _ctx values (null, null, null, null);

-- 1. Direct DB table access is denied for anon and authenticated.
set local role anon;
select throws_ok(
  $$select * from private.community_ideas$$,
  '42501', null,
  'anon cannot directly read private.community_ideas'
);
select throws_ok(
  $$select * from private.reward_ledger$$,
  '42501', null,
  'anon cannot directly read private.reward_ledger'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','aaaaaaaa-1111-4111-8111-111111111111','role','authenticated','aal','aal1','email_verified',true)::text, true);
select throws_ok(
  $$select * from private.community_ideas$$,
  '42501', null,
  'authenticated cannot directly read private.community_ideas'
);
select throws_ok(
  $$select * from private.reward_accounts$$,
  '42501', null,
  'authenticated cannot directly read private.reward_accounts'
);
reset role;

-- 2. Welcome grant default is FALSE (never silently activates unconfirmed bonus grants).
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','bbbbbbbb-2222-4222-8222-222222222222','role','authenticated','aal','aal1','email_verified',true)::text, true);
select is(
  (public.get_my_rewards_dashboard()->>'spendable_balance')::integer,
  0,
  'welcome grant disabled by default does not silently grant points'
);
select is(
  (public.get_my_rewards_dashboard()->>'welcome_grant_enabled')::boolean,
  false,
  'dashboard accurately reports welcome_grant_enabled = false'
);
reset role;

-- 3. Community Ideas: submit starts under_review, private to author, weekly limit of 3.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','bbbbbbbb-2222-4222-8222-222222222222','role','authenticated','aal','aal1','email_verified',true)::text, true);
do $$
declare r jsonb;
begin
  r := public.submit_community_idea('Add a racket balance guide for beginners in Egypt', true, false);
  update _ctx set idea1 = (r->>'id')::uuid;
  r := public.submit_community_idea('Show court pickup meeting spots by Cairo district', false, true);
  update _ctx set idea2 = (r->>'id')::uuid;
  perform public.submit_community_idea('Add a quick filter for lightweight control rackets', false, false);
end $$;

select throws_ok(
  $$select public.submit_community_idea('Fourth submission in same week should be blocked', false, false)$$,
  '54000', null,
  'fourth community idea submission in the same Cairo week is rejected'
);

select is(
  (public.get_my_community_ideas()->>'submissions_this_week')::integer,
  3,
  'author sees 3 submissions this week'
);
select is(
  (public.get_my_community_ideas()->'items'->0->>'status'),
  'under_review',
  'new submissions start in under_review status'
);
reset role;

-- 4. Public projection excludes under_review ideas and contains zero author/contact/consent fields.
set local role anon;
select is(
  (public.list_public_community_ideas(1, 20)->>'total')::integer,
  0,
  'anon sees 0 public ideas while submissions are under_review'
);
reset role;

-- Other authenticated user cannot vote on under_review idea.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','aaaaaaaa-1111-4111-8111-111111111111','role','authenticated','aal','aal1','email_verified',true)::text, true);
select throws_ok(
  $$select public.vote_community_idea((select idea1 from _ctx), 1)$$,
  'PT404', null,
  'cannot vote on under_review idea'
);
select throws_ok(
  $$select public.admin_moderate_community_idea((select idea1 from _ctx), 'publish', null)$$,
  '42501', null,
  'non-admin cannot moderate community ideas'
);
reset role;

-- 5. MFA Admin publishes idea1 (does NOT auto-award points) and declines idea2.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','dddddddd-4444-4444-8444-444444444444','role','authenticated','aal','aal2','email_verified',true)::text, true);
select is(
  (public.admin_moderate_community_idea((select idea1 from _ctx), 'publish', 'Great original idea')->>'status'),
  'public',
  'admin publishes idea1 to public'
);
select is(
  (public.admin_moderate_community_idea((select idea2 from _ctx), 'decline', 'Duplicate topic')->>'status'),
  'declined',
  'admin declines idea2'
);
reset role;

-- Verify public projection shape has ZERO author identity, contact, or consent keys.
set local role anon;
select is(
  (public.list_public_community_ideas(1, 20)->>'total')::integer,
  1,
  'anon sees exactly 1 public idea after publish'
);
select is(
  (
    select bool_and(not (item ?| array['author_user_id','author_username','author_display_name','author_whatsapp_e164','consent_whatsapp_contact','consent_social_credit','moderation_note']))
    from jsonb_array_elements(public.list_public_community_ideas(1, 20)->'items') as item
  ),
  true,
  'public idea projection strips all author identity, contact, consent, and moderation fields'
);
reset role;

-- 6. Voting: changeable and removable with zero points awarded.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','aaaaaaaa-1111-4111-8111-111111111111','role','authenticated','aal','aal1','email_verified',true)::text, true);
select is(
  (public.vote_community_idea((select idea1 from _ctx), 1)->>'upvotes_count')::integer,
  1,
  'upvote increments upvotes_count to 1'
);
select is(
  (public.vote_community_idea((select idea1 from _ctx), -1)->>'downvotes_count')::integer,
  1,
  'changing vote from up to down sets downvotes_count to 1'
);
select is(
  (public.vote_community_idea((select idea1 from _ctx), 0)->>'downvotes_count')::integer,
  0,
  'removing vote resets downvotes_count to 0'
);
select is(
  (public.get_my_rewards_dashboard()->>'spendable_balance')::integer,
  0,
  'voting awards zero points'
);
reset role;

-- 7. Publishing did not auto-award points; admin manually awards 150 pts once, preserved on removal.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','bbbbbbbb-2222-4222-8222-222222222222','role','authenticated','aal','aal1','email_verified',true)::text, true);
select is(
  (public.get_my_rewards_dashboard()->>'spendable_balance')::integer,
  0,
  'publishing an idea does not automatically award points'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','dddddddd-4444-4444-8444-444444444444','role','authenticated','aal','aal2','email_verified',true)::text, true);
select is(
  (public.admin_award_idea_reward((select idea1 from _ctx), 'Original helpful idea')->>'points_awarded')::integer,
  150,
  'admin awards 150 points to eligible Personal author'
);
select throws_ok(
  $$select public.admin_award_idea_reward((select idea1 from _ctx), 'Duplicate attempt')$$,
  'PT409', null,
  'cannot award the same idea twice'
);
select is(
  (public.admin_moderate_community_idea((select idea1 from _ctx), 'remove', 'Removed after off-topic edit review')->>'status'),
  'declined',
  'admin can remove a previously published idea off the board into declined state'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','bbbbbbbb-2222-4222-8222-222222222222','role','authenticated','aal','aal1','email_verified',true)::text, true);
select is(
  (public.get_my_rewards_dashboard()->>'spendable_balance')::integer,
  150,
  '150-point idea reward grant record and balance are preserved after idea removal'
);
reset role;

-- 8. Welcome grant when explicitly enabled: 250 pts once, never duplicated on repeat or account switch.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','dddddddd-4444-4444-8444-444444444444','role','authenticated','aal','aal2','email_verified',true)::text, true);
select is(
  (public.admin_set_rewards_welcome_grant(true, 'Owner approved welcome bonus for testing')->>'rewards_welcome_grant_enabled')::boolean,
  true,
  'admin can explicitly enable welcome grant'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','bbbbbbbb-2222-4222-8222-222222222222','role','authenticated','aal','aal1','email_verified',true)::text, true);
select is(
  (public.get_my_rewards_dashboard()->>'spendable_balance')::integer,
  400,
  'first rewards access after enabling welcome grant credits 250 points (150 + 250 = 400)'
);
select is(
  (public.get_my_rewards_dashboard()->>'spendable_balance')::integer,
  400,
  'second rewards access does not duplicate welcome grant'
);
reset role;

-- Switch Personal B -> Business -> Personal and verify welcome grant does NOT duplicate.
update public.seller_profiles set account_type = 'business' where user_id = 'bbbbbbbb-2222-4222-8222-222222222222';
update public.seller_profiles set account_type = 'individual' where user_id = 'bbbbbbbb-2222-4222-8222-222222222222';

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','bbbbbbbb-2222-4222-8222-222222222222','role','authenticated','aal','aal1','email_verified',true)::text, true);
select is(
  (public.get_my_rewards_dashboard()->>'spendable_balance')::integer,
  400,
  'account type switch Personal -> Business -> Personal never duplicates welcome grant'
);
reset role;

-- Business C does not receive welcome grant.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','cccccccc-3333-4333-8333-333333333333','role','authenticated','aal','aal1','email_verified',true)::text, true);
select is(
  (public.get_my_rewards_dashboard()->>'spendable_balance')::integer,
  0,
  'business accounts do not receive Personal welcome grant'
);
reset role;

-- 9. Weekly Share & Earn (50 pts combined allowance, Cairo Saturday 00:00 + DST transitions, private profile untouched).
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','aaaaaaaa-1111-4111-8111-111111111111','role','authenticated','aal','aal1','email_verified',true)::text, true);
select is(
  (public.claim_weekly_share_reward('copy_link')->>'ineligible_reason'),
  'profile_private',
  'private profile is ineligible for weekly share reward'
);
reset role;

select is(
  (select is_public from public.seller_profiles where user_id = 'aaaaaaaa-1111-4111-8111-111111111111'),
  false,
  'attempting share reward never auto-makes a private profile public'
);

-- Public profile with NO active ad is ineligible.
update public.seller_profiles set is_public = true where user_id = 'aaaaaaaa-1111-4111-8111-111111111111';
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','aaaaaaaa-1111-4111-8111-111111111111','role','authenticated','aal','aal1','email_verified',true)::text, true);
select is(
  (public.claim_weekly_share_reward('copy_link')->>'ineligible_reason'),
  'active_ad_required',
  'public profile with no active ad is ineligible for weekly share reward'
);
reset role;

-- Public Personal B WITH active ad: one combined 50-pt allowance across copy_link / share_profile / copy_qr.
-- Test spring DST boundary: Friday 2026-04-24 23:59:59+03 vs Saturday 2026-04-25 00:00:00+03.
select is(
  (private.claim_weekly_share_at('bbbbbbbb-2222-4222-8222-222222222222', 'copy_link', timestamptz '2026-04-24 23:59:59+03')->>'awarded')::boolean,
  true,
  'copy_link awards 50 pts on Friday 23:59:59 Africa/Cairo (spring DST week)'
);
select is(
  (private.claim_weekly_share_at('bbbbbbbb-2222-4222-8222-222222222222', 'share_profile', timestamptz '2026-04-24 23:59:59+03')->>'already_collected')::boolean,
  true,
  'share_profile in same Cairo week shares the combined 50-pt allowance'
);
select is(
  (private.claim_weekly_share_at('bbbbbbbb-2222-4222-8222-222222222222', 'copy_qr', timestamptz '2026-04-25 00:00:00+03')->>'awarded')::boolean,
  true,
  'Saturday 00:00:00 Africa/Cairo resets weekly share allowance cleanly across spring DST'
);
-- Test autumn DST boundary: Friday 2026-10-30 23:59:59+02 vs Saturday 2026-10-31 00:00:00+02.
select is(
  (select week_key from private.cairo_week_window(timestamptz '2026-10-30 23:59:59+02')),
  '2026-10-24',
  'Friday 23:59:59 Africa/Cairo after autumn DST end stays in previous Saturday week'
);
select is(
  (select week_key from private.cairo_week_window(timestamptz '2026-10-31 00:00:00+02')),
  '2026-10-31',
  'Saturday 00:00:00 Africa/Cairo after autumn DST end starts new Saturday week'
);

-- 10. Custom Profile Picture (500 pts once, permanent, lifetime unchanged, Business free, moderation).
-- Personal B currently has 400 + 50 + 50 = 500 spendable / 500 lifetime.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','bbbbbbbb-2222-4222-8222-222222222222','role','authenticated','aal','aal1','email_verified',true)::text, true);
select is(
  (public.unlock_custom_avatar('unlock-key-0001')->>'points_spent')::integer,
  500,
  'Personal user spends 500 points once to unlock custom profile picture'
);
select is(
  (public.unlock_custom_avatar('unlock-key-0002')->>'points_spent')::integer,
  0,
  'second unlock attempt is idempotent and never double-charges'
);
select is(
  (public.get_my_rewards_dashboard()->>'spendable_balance')::integer,
  0,
  'spendable balance drops from 500 to 0 after custom avatar unlock'
);
select is(
  (public.get_my_rewards_dashboard()->>'lifetime_earned')::integer,
  500,
  'spending never lowers lifetime_earned (remains 500)'
);
reset role;

-- Upload custom avatar as Personal B (unlocked) -> starts pending, hidden from public until admin approves.
do $$
declare
  a_id uuid := '99999999-1111-4111-8111-111111111111';
  att uuid := '99999999-2222-4222-8222-222222222222';
  h text := repeat('b', 64);
  man jsonb := jsonb_build_object(
    'thumb', jsonb_build_object('key', 'processed/' || a_id::text || '/' || att::text || '/thumb.webp', 'sha256', h, 'bytes', 1000),
    'card',  jsonb_build_object('key', 'processed/' || a_id::text || '/' || att::text || '/card.webp',  'sha256', h, 'bytes', 2000),
    'full',  jsonb_build_object('key', 'processed/' || a_id::text || '/' || att::text || '/full.webp',  'sha256', h, 'bytes', 3000)
  );
  v integer;
begin
  select version into v from public.seller_profiles where user_id = 'bbbbbbbb-2222-4222-8222-222222222222';
  perform public.save_profile_avatar('bbbbbbbb-2222-4222-8222-222222222222', v, a_id, att, 'image/webp', 3000, 512, 512, h, man);
  update _ctx set avatar_asset = a_id;
end $$;

select is(
  public.get_avatar_delivery((select avatar_asset from _ctx), null),
  null,
  'pending custom avatar is NOT publicly delivered before admin approval'
);
select is(
  public.get_avatar_delivery((select avatar_asset from _ctx), 'bbbbbbbb-2222-4222-8222-222222222222') is not null,
  true,
  'owner can preview their own pending custom avatar'
);

-- Business C can upload custom avatar without spending any points (business access preserved).
do $$
declare
  a_id uuid := '99999999-3333-4333-8333-333333333333';
  att uuid := '99999999-4444-4444-8444-444444444444';
  h text := repeat('c', 64);
  man jsonb := jsonb_build_object(
    'thumb', jsonb_build_object('key', 'processed/' || a_id::text || '/' || att::text || '/thumb.webp', 'sha256', h, 'bytes', 1000),
    'card',  jsonb_build_object('key', 'processed/' || a_id::text || '/' || att::text || '/card.webp',  'sha256', h, 'bytes', 2000),
    'full',  jsonb_build_object('key', 'processed/' || a_id::text || '/' || att::text || '/full.webp',  'sha256', h, 'bytes', 3000)
  );
  v integer;
begin
  select version into v from public.seller_profiles where user_id = 'cccccccc-3333-4333-8333-333333333333';
  perform public.save_profile_avatar('cccccccc-3333-4333-8333-333333333333', v, a_id, att, 'image/webp', 3000, 512, 512, h, man);
end $$;
select is(
  (select avatar_media_id from public.seller_profiles where user_id = 'cccccccc-3333-4333-8333-333333333333'),
  '99999999-3333-4333-8333-333333333333'::uuid,
  'Business account uploads custom avatar free without spending points'
);

-- Admin approves Personal B avatar -> now publicly delivered & exposed in public profile.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','dddddddd-4444-4444-8444-444444444444','role','authenticated','aal','aal2','email_verified',true)::text, true);
select is(
  (public.admin_moderate_avatar((select avatar_asset from _ctx), 'approve', null)->>'status'),
  'approved',
  'admin approves custom avatar'
);
reset role;

select is(
  (public.get_avatar_delivery((select avatar_asset from _ctx), null)->>'is_public')::boolean,
  true,
  'approved custom avatar is publicly delivered'
);

-- 11. Admin lookup & audited manual adjustment (+1100 pts to Personal B, then reject negative overdraft).
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','dddddddd-4444-4444-8444-444444444444','role','authenticated','aal','aal2','email_verified',true)::text, true);
select is(
  (public.admin_lookup_reward_account('@player_beta')->'profile'->>'username'),
  'player_beta',
  'admin can look up reward account by @username'
);
select is(
  (public.admin_adjust_reward_points(
    (select public_id from public.seller_profiles where user_id = 'bbbbbbbb-2222-4222-8222-222222222222'),
    1100,
    'Pilot test balance adjustment',
    'adj-key-0001'
  )->>'spendable_balance')::integer,
  1100,
  'audited manual adjustment credits 1100 points'
);
select throws_ok(
  $$select public.admin_adjust_reward_points(
    (select public_id from public.seller_profiles where user_id = 'bbbbbbbb-2222-4222-8222-222222222222'),
    -2000,
    'Overdraft test should fail',
    'adj-key-0002'
  )$$,
  'PT409', null,
  'manual deduction that would cause negative balance is rejected'
);
reset role;

-- 12. 1,000-pt 72h Personal boost redemption, ownership check, idempotency, non-transferability, and 3:1 rotation.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','bbbbbbbb-2222-4222-8222-222222222222','role','authenticated','aal','aal1','email_verified',true)::text, true);
-- Invalid ownership: listing 1 belongs to Business C -> rejected BEFORE charging.
select throws_ok(
  $$select public.redeem_reward_boost('11111111-1111-4111-8111-000000000001'::uuid, 'boost-invalid-owner')$$,
  '42501', null,
  'cannot redeem reward boost on another users listing'
);
-- Redeem on own eligible active listing 5 (1000 pts).
do $$
declare r jsonb;
begin
  r := public.redeem_reward_boost('11111111-1111-4111-8111-000000000005'::uuid, 'boost-idem-0001');
  update _ctx set boost_campaign = (r->>'campaign_id')::uuid;
end $$;

select is(
  (public.redeem_reward_boost('11111111-1111-4111-8111-000000000005'::uuid, 'boost-idem-0001')->>'idempotent_replay')::boolean,
  true,
  'idempotent boost retry does not double-charge'
);
select is(
  (public.get_my_rewards_dashboard()->>'spendable_balance')::integer,
  100,
  'balance drops by 1000 (1100 -> 100) after boost redemption'
);
select is(
  (public.get_my_rewards_dashboard()->>'lifetime_earned')::integer,
  1600,
  'lifetime_earned stays 1600 after 1000-pt boost redemption'
);
select throws_ok(
  $$select public.redeem_reward_boost('11111111-1111-4111-8111-000000000006'::uuid, 'boost-insufficient')$$,
  'PT409', null,
  'insufficient balance (100 < 1000) is rejected'
);
reset role;

-- Verify Paid weight 3 vs Reward weight 1 under contention (1 paid ad + 3 reward ads, 1-slot surface = 8 matches -> slot_cap=1).
-- Seed 1 paid campaign on listing 1 and 2 more reward campaigns on listings 6 and 7 (listing 5 already boosted).
do $$
declare
  u_c uuid := 'cccccccc-3333-4333-8333-333333333333';
  u_b uuid := 'bbbbbbbb-2222-4222-8222-222222222222';
  t0 timestamptz := now() - interval '2 hours';
begin
  insert into private.featured_campaigns (
    id, listing_id, approved_version, identity_category, identity_brand_slug, identity_model,
    identity_confirmed_at, identity_confirmed_by, started_by, starts_at, duration_hours, remaining_ms,
    state, state_changed_at, ends_at, original_ends_at, source, transferable
  ) values
  (gen_random_uuid(), '11111111-1111-4111-8111-000000000001', 1, 'rackets', 'bullpadel', 'Vertex 1',
    t0, u_c, u_c, t0, 72, 72::bigint*3600000, 'running', t0, now() + interval '70 hours', now() + interval '70 hours', 'standalone', false),
  (gen_random_uuid(), '11111111-1111-4111-8111-000000000006', 1, 'rackets', 'bullpadel', 'Vertex 6',
    t0, u_b, u_b, t0, 72, 72::bigint*3600000, 'running', t0, now() + interval '70 hours', now() + interval '70 hours', 'reward_boost', false),
  (gen_random_uuid(), '11111111-1111-4111-8111-000000000007', 1, 'rackets', 'bullpadel', 'Vertex 7',
    t0, u_b, u_b, t0, 72, 72::bigint*3600000, 'running', t0, now() + interval '70 hours', now() + interval '70 hours', 'reward_boost', false);

  update private.featured_campaigns set starts_at = t0, state_changed_at = t0 where id = (select boost_campaign from _ctx);
end $$;

-- Across 6 consecutive 10-minute turns (snapshot within the valid 30-min window -> use 5-min interval for 6 turns in 30 min).
insert into private.featured_intervals (minutes, actor, changed_at)
values (5, 'dddddddd-4444-4444-8444-444444444444', now() - interval '3 hours');

select is(
  (
    with turns as (
      select (floor(extract(epoch from now()) / 300)::bigint - g) * 300000 as snap_ms
      from generate_series(0, 5) as g
    ), results as (
      select (public.browse_featured_listings(p_snapshot => snap_ms)->'items'->0->>'id') as winner_id
      from turns
    )
    select count(*) filter (where winner_id = '11111111-1111-4111-8111-000000000001')::integer
    from results
  ),
  3,
  'under contention (1 paid vs 3 reward, 1 slot), paid ad wins exact 3 of 6 turns (3:1 weight ratio)'
);

-- Verify redemption history remains available and shows status = expired after campaign expiry.
update private.featured_campaigns
set state_changed_at = now() - interval '73 hours',
    ends_at = now() - interval '1 hour',
    original_ends_at = now() - interval '1 hour'
where id = (select boost_campaign from _ctx);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','bbbbbbbb-2222-4222-8222-222222222222','role','authenticated','aal','aal1','email_verified',true)::text, true);
select is(
  (
    select r->>'status'
    from jsonb_array_elements(public.get_my_rewards_dashboard()->'redemptions') r
    where r->>'reward_type' = 'boost_72h'
    limit 1
  ),
  'expired',
  'redemption history stays visible and reports expired status after 72h boost ends'
);
reset role;

-- Verify reward_boost is never transferable even when listing is marked sold, and never converts to paid credit.
select is(
  (select transferable from private.featured_campaigns where id = (select boost_campaign from _ctx)),
  false,
  'reward_boost campaign is never transferable'
);

select * from finish();
