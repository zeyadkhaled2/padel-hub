-- pgTAP verification for Raketna Community & Rewards V1 (Checkpoint A).
-- Covers privacy/RLS, 3-state idea moderation, voting, Cairo Saturday 00:00 + DST boundaries,
-- welcome grant gating, share allowance, 150-pt idea rewards, admin adjustments, 500-pt custom
-- avatar unlock/moderation, 1,000-pt 72h Personal boost, 3:1 paid:reward rotation, and history.
begin;
create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(119);
grant usage on schema extensions to anon, authenticated, service_role;

-- Fixtures: Personal A (private), Personal B (public), Business C (public), Admin D (MFA).
insert into auth.users(id, email_confirmed_at) values
  ('aaaaaaaa-1111-4111-8111-111111111111', now()),
  ('bbbbbbbb-2222-4222-8222-222222222222', now()),
  ('cccccccc-3333-4333-8333-333333333333', now()),
  ('dddddddd-4444-4444-8444-444444444444', now());
insert into private.admin_roles(user_id, role) values
  ('dddddddd-4444-4444-8444-444444444444', 'admin');
update public.platform_settings set individual_active_pending_limit = 50, business_active_pending_limit = 50;

-- Personal A: private profile
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-1111-4111-8111-111111111111","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000}]}';
select public.create_seller_profile('player_alpha', 'Player Alpha', 'cairo', 'individual');
select public.update_my_contact(1, 1, '+201000000001', false);

-- Personal B: public profile with contact consent
set local request.jwt.claims = '{"sub":"bbbbbbbb-2222-4222-8222-222222222222","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":1795000000}]}';
select public.create_seller_profile('player_beta', 'Player Beta', 'cairo', 'individual');
select public.update_seller_profile(1, '{"is_public":true}');
select public.update_my_contact(2, 1, '+201000000002', true);

-- Business C: public business profile with contact consent
set local request.jwt.claims = '{"sub":"cccccccc-3333-4333-8333-333333333333","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000c","amr":[{"method":"password","timestamp":1795000000}]}';
select public.create_seller_profile('shop_gamma', 'Shop Gamma', 'cairo', 'business');
select public.update_seller_profile(1, '{"is_public":true}');
select public.update_my_contact(2, 1, '+201000000003', true);

-- Seed 8 pending listings (1..4 Business C, 5..8 Personal B) and approve via admin_approve_listing.
reset role;
-- Existing ad screening must publish only clear submissions, without a second approval path.
savepoint auto_ads;
create temp table auto_ads (id uuid);
do $$
declare
  category_name text;
  suspicious boolean;
  ad uuid;
  response jsonb;
begin
  foreach category_name in array array['rackets','balls','shoes','accessories'] loop
    foreach suspicious in array array[false,true] loop
      ad := test_fixtures.listing(auth.uid());
      update public.listings set category = category_name, title = 'Synthetic ' || category_name,
        price_egp = 1800, shoe_size_eu = case when category_name = 'shoes' then 42 end,
        balls_quantity_packaging = case when category_name = 'balls' then '3 balls' end,
        description = case when suspicious then 'See https://example.com for details' else 'Excellent condition' end
      where id = ad;
      response := public.submit_listing(ad, 1);
      if response->>'status' is distinct from (case when suspicious then 'pending' else 'active' end)
        or not exists (
          select from public.listings l join private.listing_screening_results r on r.listing_id = l.id
          where l.id = ad and l.status = response->>'status'
            and (case when suspicious then r.outcome = 'flagged' and 'external_link' = any(r.flags)
                      else r.outcome = 'clear' end)
        )
      then raise exception 'Unexpected screening for %, suspicious %, status %', category_name, suspicious, response->>'status'; end if;
      if not suspicious then insert into auto_ads values (ad); end if;
    end loop;
  end loop;
end $$;

grant select on auto_ads to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
do $$
declare ad uuid; snapshot jsonb;
begin
  for ad in select id from auto_ads loop
    snapshot := public.admin_get_listing_review(ad);
    perform public.admin_remove_listing(ad,
      (snapshot->'listing'->>'version')::integer,
      (snapshot->'listing'->>'content_version')::integer,
      (snapshot->'profile'->>'version')::integer,
      snapshot->'media_manifest', 'Synthetic removal');
  end loop;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.listings join auto_ads using(id) where status = 'removed') <> 4
  then raise exception 'Admin removal of auto-published ads failed'; end if;
end $$;
rollback to savepoint auto_ads;
create temp table _listings(seq integer primary key, owner_id uuid, id uuid);
insert into _listings(seq, owner_id, id)
select
  g,
  case when g <= 4 then 'cccccccc-3333-4333-8333-333333333333'::uuid else 'bbbbbbbb-2222-4222-8222-222222222222'::uuid end,
  test_fixtures.listing(
    case when g <= 4 then 'cccccccc-3333-4333-8333-333333333333'::uuid else 'bbbbbbbb-2222-4222-8222-222222222222'::uuid end,
    'pending'
  )
from generate_series(1, 8) g;
grant select on _listings to authenticated, anon, service_role;

create temp table _ctx (
  idea1 uuid,
  idea2 uuid,
  avatar_asset uuid,
  boost_campaign uuid
);
insert into _ctx values (null, null, null, null);
grant select, update on _ctx to authenticated, anon, service_role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
do $$
declare
  item record;
  snapshot jsonb;
begin
  for item in select id from _listings order by seq loop
    snapshot := public.admin_get_listing_review(item.id);
    perform public.admin_approve_listing(
      item.id,
      (snapshot->'listing'->>'version')::integer,
      (snapshot->'listing'->>'content_version')::integer,
      (snapshot->'profile'->>'version')::integer,
      snapshot->'media_manifest'
    );
  end loop;
  perform public.admin_featured_set_enabled(true, 'Enable Featured for pgTAP test');
end $$;
reset role;

-- 1. Direct DB table access is denied for anon and authenticated.
set local role anon;
select throws_ok($$select * from private.community_ideas$$, '42501', null, 'anon cannot directly read private.community_ideas');
select throws_ok($$select * from private.reward_ledger$$, '42501', null, 'anon cannot directly read private.reward_ledger');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-1111-4111-8111-111111111111","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000}]}';
select throws_ok($$select * from private.community_ideas$$, '42501', null, 'authenticated cannot directly read private.community_ideas');
select throws_ok($$select * from private.reward_accounts$$, '42501', null, 'authenticated cannot directly read private.reward_accounts');
reset role;

-- 2. Welcome grant default is FALSE (never silently activates unconfirmed bonus grants).
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-2222-4222-8222-222222222222","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":1795000000}]}';
select is((public.get_my_rewards_dashboard()->>'spendable_balance')::integer, 0, 'welcome grant disabled by default does not silently grant points');
select is((public.get_my_rewards_dashboard()->>'welcome_grant_enabled')::boolean, false, 'dashboard accurately reports welcome_grant_enabled = false');

-- 3. Community Ideas: submit starts under_review, private to author, weekly limit of 3.
-- Exercise publication, moderation and rewards independently of the weekly cap.
savepoint auto_ideas;
update _ctx set idea1 = (public.submit_community_idea('Add a filter for racket weight')->>'id')::uuid;
select is(public.submit_community_idea('ممكن تضيفوا فلتر حسب السعر')->>'status', 'public', 'Arabic product request publishes');
select is(public.submit_community_idea('ADD a filter for racket weight!')->>'status', 'under_review', 'normalized duplicate held');
select is((public.get_my_rewards_dashboard()->>'spendable_balance')::integer, 0, 'automatic publication gives no points');
set local role anon;
select is((public.list_public_community_ideas(1,20)->>'total')::integer, 2, 'both clean ideas visible without login');
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is(public.admin_moderate_community_idea((select idea1 from _ctx), 'remove', 'Off topic')->>'status', 'declined', 'admin removes auto-published idea');
set local role anon;
select is((public.list_public_community_ideas(1,20)->>'total')::integer, 1, 'removed idea disappears from public board');
rollback to savepoint auto_ideas;

select is(public.submit_community_idea('Please add a filter for shoes by size')->>'status', 'public', 'shoe request publishes');
select is(public.submit_community_idea('أضف خيار مقارنة الأسعار')->>'status', 'public', 'standard Arabic request publishes');
select is(public.submit_community_idea('اضف خيار مقارنة الاسعار؟')->>'status', 'under_review', 'Arabic duplicate held');
rollback to savepoint auto_ideas;

select is(public.submit_community_idea('Show rackets and DM me to win prizes')->>'status', 'under_review', 'English spam held');
select is(public.submit_community_idea('ضيفوا فلتر السعر واربح جائزة')->>'status', 'under_review', 'Arabic spam held');
select is(public.submit_community_idea('ضيفوا فلتر السعر ٠١٠١٢٣٤٥٦٧٨')->>'status', 'under_review', 'Arabic phone number held');
rollback to savepoint auto_ideas;
do $$
declare r jsonb;
begin
  r := public.submit_community_idea('Add a racket balance guide for beginners in Egypt https://example.com', true, false);
  update _ctx set idea1 = (r->>'id')::uuid;
  r := public.submit_community_idea('Show court pickup meeting spots by Cairo district 01012345678', false, true);
  update _ctx set idea2 = (r->>'id')::uuid;
  perform public.submit_community_idea('Add a quick filter for lightweight control rackets @someone', false, false);
end $$;

select throws_ok(
  $$select public.submit_community_idea('Fourth submission in same week should be blocked', false, false)$$,
  '54000', null,
  'fourth community idea submission in the same Cairo week is rejected'
);
select is((public.get_my_community_ideas()->>'submissions_this_week')::integer, 3, 'author sees 3 submissions this week');
select is((public.get_my_community_ideas()->'items'->0->>'status'), 'under_review', 'flagged submissions stay under review');
reset role;

-- 4. Public projection excludes under_review ideas and contains zero author/contact/consent fields.
set local role anon;
select is((public.list_public_community_ideas(1, 20)->>'total')::integer, 0, 'anon sees 0 public ideas while submissions are under_review');
reset role;

-- Other authenticated user cannot vote on under_review idea or moderate.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-1111-4111-8111-111111111111","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000}]}';
select throws_ok($$select public.vote_community_idea((select idea1 from _ctx), 1)$$, 'PT404', null, 'cannot vote on under_review idea');
select throws_ok($$select public.admin_moderate_community_idea((select idea1 from _ctx), 'publish', null)$$, '42501', null, 'non-admin cannot moderate community ideas');
reset role;

-- 5. MFA Admin publishes idea1 (does NOT auto-award points) and declines idea2.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is((public.admin_moderate_community_idea((select idea1 from _ctx), 'publish', 'Great original idea')->>'status'), 'public', 'admin publishes idea1 to public');
select is((public.admin_moderate_community_idea((select idea2 from _ctx), 'decline', 'Duplicate topic')->>'status'), 'declined', 'admin declines idea2');
reset role;

-- Verify public projection shape has ZERO author identity, contact, or consent keys.
set local role anon;
select is((public.list_public_community_ideas(1, 20)->>'total')::integer, 1, 'anon sees exactly 1 public idea after publish');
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
set local request.jwt.claims = '{"sub":"aaaaaaaa-1111-4111-8111-111111111111","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000}]}';
select is((public.vote_community_idea((select idea1 from _ctx), 1)->>'upvotes_count')::integer, 1, 'upvote increments upvotes_count to 1');
select is((public.vote_community_idea((select idea1 from _ctx), -1)->>'downvotes_count')::integer, 1, 'changing vote from up to down sets downvotes_count to 1');
select is((public.vote_community_idea((select idea1 from _ctx), 0)->>'downvotes_count')::integer, 0, 'removing vote resets downvotes_count to 0');
select is((public.get_my_rewards_dashboard()->>'spendable_balance')::integer, 0, 'voting awards zero points');
reset role;

-- 7. Publishing did not auto-award points; admin manually awards 150 pts once, preserved on removal.
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-2222-4222-8222-222222222222","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":1795000000}]}';
select is((public.get_my_rewards_dashboard()->>'spendable_balance')::integer, 0, 'publishing an idea does not automatically award points');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is((public.admin_award_idea_reward((select idea1 from _ctx), 'Original helpful idea')->>'points_awarded')::integer, 150, 'admin awards 150 points to eligible Personal author');
select throws_ok($$select public.admin_award_idea_reward((select idea1 from _ctx), 'Duplicate attempt')$$, 'PT409', null, 'cannot award the same idea twice');
select is((public.admin_moderate_community_idea((select idea1 from _ctx), 'remove', 'Removed after off-topic edit review')->>'status'), 'declined', 'admin can remove a previously published idea off the board into declined state');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-2222-4222-8222-222222222222","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":1795000000}]}';
select is((public.get_my_rewards_dashboard()->>'spendable_balance')::integer, 150, '150-point idea reward grant record and balance are preserved after idea removal');
reset role;

-- 8. Welcome Gift (explicit claim ONLY: never auto-granted on dashboard read, once per user).
-- 8a. While disabled: anon sees enabled=false; Personal B claim returns status='disabled'.
set local role anon;
select is((public.get_welcome_gift_state()->>'enabled')::boolean, false, 'anon sees welcome gift disabled while toggle is off');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-2222-4222-8222-222222222222","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":1795000000}]}';
select is((public.claim_welcome_gift()->>'status'), 'disabled', 'explicit welcome claim is rejected cleanly while campaign is disabled');
reset role;

-- 8b. Admin enables welcome grant.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is((public.admin_set_rewards_welcome_grant(true, 'Owner approved welcome bonus for testing')->>'rewards_welcome_grant_enabled')::boolean, true, 'admin can explicitly enable welcome grant');
reset role;

-- 8c. Guest sees only public campaign info and cannot execute claim_welcome_gift().
set local role anon;
set local request.jwt.claims = '';
select is((public.get_welcome_gift_state()->>'audience'), 'guest', 'anon sees guest audience when welcome gift is enabled');
select is((public.get_welcome_gift_state()->>'points')::integer, 250, 'anon sees server-configured welcome points amount');
select throws_ok($$select public.claim_welcome_gift()$$, '42501', null, 'anon cannot invoke claim_welcome_gift');
reset role;

-- 8d. Reading Rewards dashboard MUST NOT automatically grant welcome points.
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-2222-4222-8222-222222222222","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":1795000000}]}';
select is((public.get_my_rewards_dashboard()->>'spendable_balance')::integer, 150, 'reading rewards dashboard never auto-grants welcome points');
select is((public.get_my_rewards_dashboard()->>'welcome_eligible')::boolean, true, 'dashboard marks eligible Personal user as welcome_eligible before claim');
select is((public.get_my_rewards_dashboard()->>'welcome_claimed')::boolean, false, 'dashboard marks welcome_claimed = false before explicit claim');
select is((public.get_welcome_gift_state()->>'audience'), 'member', 'eligible Personal user sees member audience on welcome gift state');
select is((public.get_welcome_gift_state()->>'eligible')::boolean, true, 'eligible Personal user sees eligible = true before claim');

-- 8e. Explicit claim awards exactly 250 points once (150 + 250 = 400).
do $$
declare r jsonb;
begin
  r := public.claim_welcome_gift();
  if coalesce((r->>'awarded')::boolean, false) is not true then
    raise exception 'Expected awarded=true, got %', r;
  end if;
end $$;
select is((public.get_my_rewards_dashboard()->>'spendable_balance')::integer, 400, 'explicit claim_welcome_gift credits 250 points (150 + 250 = 400)');
select is((public.get_my_rewards_dashboard()->>'lifetime_earned')::integer, 400, 'explicit claim_welcome_gift updates lifetime_earned atomically');
select is((public.get_my_rewards_dashboard()->>'welcome_claimed')::boolean, true, 'dashboard marks welcome_claimed = true after claim');
select is((public.get_welcome_gift_state()->>'eligible')::boolean, false, 'welcome gift state becomes ineligible immediately after claim');
select is((public.claim_welcome_gift()->>'already_claimed')::boolean, true, 'second explicit claim returns already_claimed = true');
select is((public.get_my_rewards_dashboard()->>'spendable_balance')::integer, 400, 'second explicit claim does not duplicate welcome grant');
reset role;

-- 8f. Switch Personal B -> Business -> Personal AND toggle campaign OFF -> ON: never resets eligibility.
update public.seller_profiles set account_type = 'business' where user_id = 'bbbbbbbb-2222-4222-8222-222222222222';
update public.seller_profiles set account_type = 'individual' where user_id = 'bbbbbbbb-2222-4222-8222-222222222222';

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select public.admin_set_rewards_welcome_grant(false, 'Pause welcome gift');
select public.admin_set_rewards_welcome_grant(true, 'Resume welcome gift');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-2222-4222-8222-222222222222","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":1795000000}]}';
select is((public.claim_welcome_gift()->>'already_claimed')::boolean, true, 'account switch and campaign toggle never reset welcome gift eligibility');
reset role;

-- 8g. Business accounts cannot see or claim the Personal welcome gift.
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-3333-4333-8333-333333333333","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000c","amr":[{"method":"password","timestamp":1795000000}]}';
select is((public.get_welcome_gift_state()->>'eligible')::boolean, false, 'business accounts are ineligible for welcome gift');
select is((public.claim_welcome_gift()->>'status'), 'personal_only', 'business accounts cannot claim welcome gift');
reset role;

-- 8h. Accounts with pending deletion cannot see or claim the welcome gift.
insert into private.account_deletion_requests(user_id, status, reason)
values ('aaaaaaaa-1111-4111-8111-111111111111', 'pending', 'Testing deletion gate');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-1111-4111-8111-111111111111","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000}]}';
select is((public.get_welcome_gift_state()->>'eligible')::boolean, false, 'pending deletion account is ineligible for welcome gift');
select throws_ok($$select public.claim_welcome_gift()$$, '42501', null, 'pending deletion account cannot claim welcome gift');
reset role;
delete from private.account_deletion_requests where user_id = 'aaaaaaaa-1111-4111-8111-111111111111';

-- 9. Weekly Share & Earn (50 pts combined allowance, Cairo Saturday 00:00 + DST transitions, private profile untouched).
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-1111-4111-8111-111111111111","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000}]}';
select is((public.claim_weekly_share_reward('copy_link')->>'ineligible_reason'), 'profile_private', 'private profile is ineligible for weekly share reward');
reset role;

select is((select is_public from public.seller_profiles where user_id = 'aaaaaaaa-1111-4111-8111-111111111111'), false, 'attempting share reward never auto-makes a private profile public');

update public.seller_profiles set is_public = true where user_id = 'aaaaaaaa-1111-4111-8111-111111111111';
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-1111-4111-8111-111111111111","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000}]}';
select is((public.claim_weekly_share_reward('copy_link')->>'ineligible_reason'), 'active_ad_required', 'public profile with no active ad is ineligible for weekly share reward');
reset role;

select is((private.claim_weekly_share_at('bbbbbbbb-2222-4222-8222-222222222222', 'copy_link', timestamptz '2026-04-24 23:59:59+03')->>'awarded')::boolean, true, 'copy_link awards 50 pts on Friday 23:59:59 Africa/Cairo (spring DST week)');
select is((private.claim_weekly_share_at('bbbbbbbb-2222-4222-8222-222222222222', 'share_profile', timestamptz '2026-04-24 23:59:59+03')->>'already_collected')::boolean, true, 'share_profile in same Cairo week shares the combined 50-pt allowance');
select is((private.claim_weekly_share_at('bbbbbbbb-2222-4222-8222-222222222222', 'copy_qr', timestamptz '2026-04-25 00:00:00+03')->>'awarded')::boolean, true, 'Saturday 00:00:00 Africa/Cairo resets weekly share allowance cleanly across spring DST');
select is((select week_key from private.cairo_week_window(timestamptz '2026-10-30 23:59:59+02')), '2026-10-24', 'Friday 23:59:59 Africa/Cairo after autumn DST end stays in previous Saturday week');
select is((select week_key from private.cairo_week_window(timestamptz '2026-10-31 00:00:00+02')), '2026-10-31', 'Saturday 00:00:00 Africa/Cairo after autumn DST end starts new Saturday week');

-- 10. Custom Profile Picture (500 pts once, permanent, lifetime unchanged, Business free, moderation).
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-2222-4222-8222-222222222222","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":1795000000}]}';
select is((public.unlock_custom_avatar('unlock-key-0001')->>'points_spent')::integer, 500, 'Personal user spends 500 points once to unlock custom profile picture');
select is((public.unlock_custom_avatar('unlock-key-0002')->>'points_spent')::integer, 0, 'second unlock attempt is idempotent and never double-charges');
select is((public.get_my_rewards_dashboard()->>'spendable_balance')::integer, 0, 'spendable balance drops from 500 to 0 after custom avatar unlock');
select is((public.get_my_rewards_dashboard()->>'lifetime_earned')::integer, 500, 'spending never lowers lifetime_earned (remains 500)');
reset role;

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

select is(public.get_avatar_delivery((select avatar_asset from _ctx), null), null, 'pending custom avatar is NOT publicly delivered before admin approval');
select is(public.get_avatar_delivery((select avatar_asset from _ctx), 'bbbbbbbb-2222-4222-8222-222222222222') is not null, true, 'owner can preview their own pending custom avatar');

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
select is((select pending_avatar_media_id from public.seller_profiles where user_id = 'cccccccc-3333-4333-8333-333333333333'), '99999999-3333-4333-8333-333333333333'::uuid, 'Business account uploads custom avatar free without spending points');

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is((public.admin_moderate_avatar((select avatar_asset from _ctx), 'approve', null)->>'status'), 'approved', 'admin approves custom avatar');
reset role;

select is((public.get_avatar_delivery((select avatar_asset from _ctx), null)->>'is_public')::boolean, true, 'approved custom avatar is publicly delivered');

-- 11. Admin lookup & audited manual adjustment (+1100 pts to Personal B, then reject negative overdraft).
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is((public.admin_lookup_reward_account('@player_beta')->'profile'->>'username'), 'player_beta', 'admin can look up reward account by @username');
select is(
  (public.admin_adjust_reward_points(
    (public.admin_lookup_reward_account('@player_beta')->'profile'->>'public_id')::uuid,
    1100,
    'Pilot test balance adjustment',
    'adj-key-0001'
  )->>'spendable_balance')::integer,
  1100,
  'audited manual adjustment credits 1100 points'
);
select throws_ok(
  $$select public.admin_adjust_reward_points(
    (public.admin_lookup_reward_account('@player_beta')->'profile'->>'public_id')::uuid,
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
set local request.jwt.claims = '{"sub":"bbbbbbbb-2222-4222-8222-222222222222","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":1795000000}]}';
select throws_ok(
  $$select public.redeem_reward_boost((select id from _listings where seq = 1), 'boost-invalid-owner')$$,
  '42501', null,
  'cannot redeem reward boost on another users listing'
);

do $$
declare r jsonb;
begin
  r := public.redeem_reward_boost((select id from _listings where seq = 5), 'boost-idem-0001');
  update _ctx set boost_campaign = (r->>'campaign_id')::uuid;
end $$;

select is((public.redeem_reward_boost((select id from _listings where seq = 5), 'boost-idem-0001')->>'idempotent_replay')::boolean, true, 'idempotent boost retry does not double-charge');
select is((public.get_my_rewards_dashboard()->>'spendable_balance')::integer, 100, 'balance drops by 1000 (1100 -> 100) after boost redemption');
select is((public.get_my_rewards_dashboard()->>'lifetime_earned')::integer, 1600, 'lifetime_earned stays 1600 after 1000-pt boost redemption');
select throws_ok(
  $$select public.redeem_reward_boost((select id from _listings where seq = 6), 'boost-insufficient')$$,
  'PT409', null,
  'insufficient balance (100 < 1000) is rejected'
);
reset role;

-- Verify Paid weight 3 vs Reward weight 1 under contention (1 paid ad + 3 reward ads, 1-slot surface: 8 ads -> slot_cap=1).
do $$
declare
  u_c uuid := 'cccccccc-3333-4333-8333-333333333333';
  u_b uuid := 'bbbbbbbb-2222-4222-8222-222222222222';
  t0 timestamptz := now() - interval '2 hours';
  l1 uuid := (select id from _listings where seq = 1);
  l6 uuid := (select id from _listings where seq = 6);
  l7 uuid := (select id from _listings where seq = 7);
begin
  insert into private.featured_campaigns (
    id, listing_id, approved_version, identity_category, identity_brand_slug, identity_model,
    identity_confirmed_at, identity_confirmed_by, started_by, starts_at, duration_hours, remaining_ms,
    state, state_changed_at, ends_at, original_ends_at, source, transferable
  )
  select gen_random_uuid(), l.id, l.content_version, l.category, l.brand_slug, l.model,
    t0, l.seller_id, l.seller_id, t0, 72, 72::bigint*3600000, 'running', t0,
    now() + interval '70 hours', now() + interval '70 hours',
    case when l.id = l1 then 'standalone' else 'reward_boost' end,
    false
  from public.listings l
  where l.id in (l1, l6, l7);

  update private.featured_campaigns set starts_at = t0, state_changed_at = t0 where id = (select boost_campaign from _ctx);
end $$;

insert into private.featured_intervals (minutes, actor, changed_at)
values (5, 'dddddddd-4444-4444-8444-444444444444', now() - interval '3 hours');

select is(
  (
    with turns as (
      select (floor(extract(epoch from statement_timestamp()) / 300)::bigint - g) * 300000 as snap_ms
      from generate_series(0, 5) as g
    ), results as (
      select (public.browse_featured_listings(p_snapshot => snap_ms)->'items'->0->>'id') as winner_id
      from turns
    )
    select count(*) filter (where winner_id = (select id::text from _listings where seq = 1))::integer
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
set local request.jwt.claims = '{"sub":"bbbbbbbb-2222-4222-8222-222222222222","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":1795000000}]}';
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

select is((select transferable from private.featured_campaigns where id = (select boost_campaign from _ctx)), false, 'reward_boost campaign is never transferable');

-- ============================================================================
-- P3 Hardening Regressions (H1, H4+M1, M3, #9 Pagination, #10 Storage Helper)
-- ============================================================================

-- H1: admin_get_rewards_settings() MFA-admin read RPC + zero direct platform_settings access for authenticated.
select is(
  has_table_privilege('authenticated', 'public.platform_settings', 'SELECT'),
  false,
  'H1: authenticated has no direct SELECT on public.platform_settings'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-2222-4222-8222-222222222222","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":1795000000}]}';
select throws_ok(
  $$select public.admin_get_rewards_settings()$$,
  '42501', null,
  'H1: non-admin denied admin_get_rewards_settings()'
);

set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal1","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000}]}';
select throws_ok(
  $$select public.admin_get_rewards_settings()$$,
  '42501', null,
  'H1: non-MFA admin denied admin_get_rewards_settings()'
);

set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is((public.admin_get_rewards_settings()->>'rewards_welcome_grant_enabled')::boolean, true, 'H1: MFA admin reads welcome grant ON from earlier test');
select is((public.admin_set_rewards_welcome_grant(false, 'P3 test disable')->>'rewards_welcome_grant_enabled')::boolean, false, 'H1: MFA admin toggles welcome grant OFF');
select is((public.admin_get_rewards_settings()->>'rewards_welcome_grant_enabled')::boolean, false, 'H1: admin_get_rewards_settings reflects OFF');
select is((public.admin_set_rewards_welcome_grant(true, 'P3 test re-enable')->>'rewards_welcome_grant_enabled')::boolean, true, 'H1: MFA admin toggles welcome grant ON');
select is((public.admin_get_rewards_settings()->>'rewards_welcome_grant_enabled')::boolean, true, 'H1: admin_get_rewards_settings reflects ON');
select is((public.admin_set_rewards_welcome_grant(false, 'P3 test restore OFF')->>'rewards_welcome_grant_enabled')::boolean, false, 'H1: MFA admin restores welcome grant OFF');
reset role;

-- H4+M1: Avatar replacement preserves approved A publicly; rejection preserves A; newer upload C supersedes B;
-- late approval of superseded B fails PT409; explicit preset choice clears C and supersedes pending D; permanent unlock stays intact.
do $$
declare
  u_b uuid := 'bbbbbbbb-2222-4222-8222-222222222222';
  av_b uuid := 'bbbb1111-1111-4111-8111-111111111111';
  att uuid := 'bbbb1111-0000-4111-8111-111111111111';
  v integer;
  m jsonb := jsonb_build_object(
    'thumb', jsonb_build_object('key','processed/' || av_b::text || '/' || att::text || '/thumb.webp','bytes',1024,'sha256',repeat('b',64)),
    'card',  jsonb_build_object('key','processed/' || av_b::text || '/' || att::text || '/card.webp','bytes',2048,'sha256',repeat('b',64)),
    'full',  jsonb_build_object('key','processed/' || av_b::text || '/' || att::text || '/full.webp','bytes',4096,'sha256',repeat('b',64))
  );
begin
  -- Upload pending replacement B while approved A is active.
  select version into v from public.seller_profiles where user_id = u_b;
  perform public.save_profile_avatar(u_b, v, av_b, att, 'image/webp', 7168, 400, 400, repeat('b',64), m);
end $$;

select is(
  (select avatar_media_id from public.seller_profiles where user_id = 'bbbbbbbb-2222-4222-8222-222222222222'),
  (select avatar_asset from _ctx),
  'H4+M1: uploading pending replacement B keeps approved A as avatar_media_id'
);
select is(
  (select pending_avatar_media_id from public.seller_profiles where user_id = 'bbbbbbbb-2222-4222-8222-222222222222'),
  'bbbb1111-1111-4111-8111-111111111111'::uuid,
  'H4+M1: pending replacement B stored in pending_avatar_media_id'
);
select is(
  public.get_avatar_delivery((select avatar_asset from _ctx), null) is not null,
  true,
  'H4+M1: approved A remains publicly delivered while B awaits review'
);
select is(
  public.get_avatar_delivery('bbbb1111-1111-4111-8111-111111111111'::uuid, null),
  null,
  'H4+M1: pending replacement B is never publicly delivered'
);

-- Admin rejects B -> approved A stays public!
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is((public.admin_moderate_avatar('bbbb1111-1111-4111-8111-111111111111'::uuid, 'reject', 'Blurry photo')->>'status'), 'rejected', 'H4+M1: admin rejects replacement B');
reset role;

select is(
  public.get_avatar_delivery((select avatar_asset from _ctx), null) is not null,
  true,
  'H4+M1: rejecting B preserves approved A public delivery'
);
select is(
  (select pending_avatar_media_id from public.seller_profiles where user_id = 'bbbbbbbb-2222-4222-8222-222222222222'),
  null,
  'H4+M1: rejecting B clears pending_avatar_media_id'
);

-- Upload B2 then newer C -> B2 becomes superseded; late approval of B2 fails PT409; approval of C switches public to C.
do $$
declare
  u_b uuid := 'bbbbbbbb-2222-4222-8222-222222222222';
  av_b2 uuid := 'bbbb2222-2222-4222-8222-222222222222';
  att_b2 uuid := 'bbbb2222-0000-4222-8222-222222222222';
  av_c uuid := 'bbbb3333-3333-4333-8333-333333333333';
  att_c uuid := 'bbbb3333-0000-4333-8333-333333333333';
  v integer;
  m_b2 jsonb := jsonb_build_object(
    'thumb', jsonb_build_object('key','processed/' || av_b2::text || '/' || att_b2::text || '/thumb.webp','bytes',1024,'sha256',repeat('c',64)),
    'card',  jsonb_build_object('key','processed/' || av_b2::text || '/' || att_b2::text || '/card.webp','bytes',2048,'sha256',repeat('c',64)),
    'full',  jsonb_build_object('key','processed/' || av_b2::text || '/' || att_b2::text || '/full.webp','bytes',4096,'sha256',repeat('c',64))
  );
  m_c jsonb := jsonb_build_object(
    'thumb', jsonb_build_object('key','processed/' || av_c::text || '/' || att_c::text || '/thumb.webp','bytes',1024,'sha256',repeat('d',64)),
    'card',  jsonb_build_object('key','processed/' || av_c::text || '/' || att_c::text || '/card.webp','bytes',2048,'sha256',repeat('d',64)),
    'full',  jsonb_build_object('key','processed/' || av_c::text || '/' || att_c::text || '/full.webp','bytes',4096,'sha256',repeat('d',64))
  );
begin
  select version into v from public.seller_profiles where user_id = u_b;
  perform public.save_profile_avatar(u_b, v, av_b2, att_b2, 'image/webp', 7168, 400, 400, repeat('c',64), m_b2);
  select version into v from public.seller_profiles where user_id = u_b;
  perform public.save_profile_avatar(u_b, v, av_c, att_c, 'image/webp', 7168, 400, 400, repeat('d',64), m_c);
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select throws_ok(
  $$select public.admin_moderate_avatar('bbbb2222-2222-4222-8222-222222222222'::uuid, 'approve', null)$$,
  'PT409', null,
  'H4+M1: out-of-order late approval of superseded B2 fails PT409'
);
select is((public.admin_moderate_avatar('bbbb3333-3333-4333-8333-333333333333'::uuid, 'approve', null)->>'status'), 'approved', 'H4+M1: approving latest pending C succeeds');
reset role;

select is(
  public.get_avatar_delivery('bbbb3333-3333-4333-8333-333333333333'::uuid, null) is not null,
  true,
  'H4+M1: approved C is now publicly delivered'
);

-- Upload pending D, then user picks preset -> clears C & D, supersedes D, late approval of D fails PT409, permanent unlock preserved!
do $$
declare
  u_b uuid := 'bbbbbbbb-2222-4222-8222-222222222222';
  av_d uuid := 'bbbb4444-4444-4444-8444-444444444444';
  att_d uuid := 'bbbb4444-0000-4444-8444-444444444444';
  v integer;
  m jsonb := jsonb_build_object(
    'thumb', jsonb_build_object('key','processed/' || av_d::text || '/' || att_d::text || '/thumb.webp','bytes',1024,'sha256',repeat('e',64)),
    'card',  jsonb_build_object('key','processed/' || av_d::text || '/' || att_d::text || '/card.webp','bytes',2048,'sha256',repeat('e',64)),
    'full',  jsonb_build_object('key','processed/' || av_d::text || '/' || att_d::text || '/full.webp','bytes',4096,'sha256',repeat('e',64))
  );
begin
  select version into v from public.seller_profiles where user_id = u_b;
  perform public.save_profile_avatar(u_b, v, av_d, att_d, 'image/webp', 7168, 400, 400, repeat('e',64), m);
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-2222-4222-8222-222222222222","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":1795000000}]}';
select is(
  (public.update_seller_profile((public.get_my_profile_bundle()->>'version')::integer, '{"avatar_preset":"tariq"}'::jsonb)->>'avatar_media_id'),
  null,
  'H4+M1: explicit preset choice clears active custom avatar_media_id'
);
select is(
  (public.get_my_profile_bundle()->>'pending_avatar_media_id'),
  null,
  'H4+M1: explicit preset choice clears pending_avatar_media_id'
);
select is(
  (public.get_my_profile_bundle()->>'can_upload_custom_avatar')::boolean,
  true,
  'H4+M1: choosing a preset preserves permanent custom avatar unlock'
);

set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select throws_ok(
  $$select public.admin_moderate_avatar('bbbb4444-4444-4444-8444-444444444444'::uuid, 'approve', null)$$,
  'PT409', null,
  'H4+M1: late approval of D cannot undo user preset choice'
);
reset role;

-- M3: admin_adjust_reward_points idempotency replay, conflicting reuse PT409, positive & negative fresh adjustments.
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is(
  (public.admin_adjust_reward_points((public.admin_lookup_reward_account('@player_beta')->'profile'->>'public_id')::uuid, 75, 'P3 positive audit', 'p3-adj-key-001')->>'idempotent_replay')::boolean,
  false,
  'M3: first positive adjustment applies cleanly'
);
select is(
  (public.admin_adjust_reward_points((public.admin_lookup_reward_account('@player_beta')->'profile'->>'public_id')::uuid, 75, 'P3 positive audit', 'p3-adj-key-001')->>'idempotent_replay')::boolean,
  true,
  'M3: exact retry with same idempotency_key replays without double-crediting'
);
select throws_ok(
  $$select public.admin_adjust_reward_points((public.admin_lookup_reward_account('@player_beta')->'profile'->>'public_id')::uuid, 99, 'P3 positive audit', 'p3-adj-key-001')$$,
  'PT409', null,
  'M3: reusing idempotency_key with changed delta fails PT409'
);
select throws_ok(
  $$select public.admin_adjust_reward_points((public.admin_lookup_reward_account('@player_beta')->'profile'->>'public_id')::uuid, 75, 'Different audit reason', 'p3-adj-key-001')$$,
  'PT409', null,
  'M3: reusing idempotency_key with changed reason fails PT409'
);
select is(
  (public.admin_adjust_reward_points((public.admin_lookup_reward_account('@player_beta')->'profile'->>'public_id')::uuid, -25, 'P3 negative audit', 'p3-adj-key-002')->>'spendable_balance')::integer,
  150,
  'M3: intentional negative adjustment with fresh key updates balance (100 + 75 - 25 = 150)'
);
reset role;

-- #10: is_media_asset_unreferenced helper
select is(public.is_media_asset_unreferenced('bbbb3333-3333-4333-8333-333333333333'::uuid), false, '#10: referenced media asset returns false');
select is(public.is_media_asset_unreferenced('99999999-9999-4999-8999-999999999999'::uuid), true, '#10: unreferenced asset UUID returns true');

-- #9: Pagination with 21+ public/admin ideas verifies page 2 returns item 21 stably.
do $$
declare
  u_b uuid := 'bbbbbbbb-2222-4222-8222-222222222222';
  i integer;
begin
  for i in 1..21 loop
    insert into private.community_ideas (author_user_id, body, status, submission_week_key, published_at, created_at)
    values (u_b, format('P3 pagination idea #%s for page 2 check', i), 'public', '2026-12-26', now() - (i || ' minutes')::interval, now() - (i || ' minutes')::interval);
  end loop;
end $$;

select is(
  jsonb_array_length(public.list_public_community_ideas(2, 20)->'items') >= 1,
  true,
  '#9: list_public_community_ideas page 2 reaches item 21+'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000d","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
select is(
  jsonb_array_length(public.admin_list_community_ideas('public', 2)->'items') >= 1,
  true,
  '#9: admin_list_community_ideas page 2 reaches item 21+'
);
reset role;

select * from finish();
rollback;
