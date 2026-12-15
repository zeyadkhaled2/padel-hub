begin;
create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
set search_path=public,extensions;
select no_plan();
grant usage on schema extensions to anon,authenticated,service_role;
insert into auth.users(id,email_confirmed_at) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',now()),('11111111-1111-4111-8111-111111111111',now());
insert into private.admin_roles(user_id,role) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','admin');
update public.platform_settings set individual_active_pending_limit=100;
set local role authenticated;
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';
select public.create_seller_profile('market_owner','Synthetic Market Owner','giza');
select public.update_seller_profile(1,'{"is_public":true}');
select public.update_my_contact(2,1,'+201000000001',true);
reset role;
create temp table market_fixture(id uuid);
insert into market_fixture select test_fixtures.listing('11111111-1111-4111-8111-111111111111','pending') from generate_series(1,25);
grant select on market_fixture to authenticated,anon,service_role;
set local role anon;
select is(public.search_public_listings()->>'total','0','pending listings excluded');
select ok(public.get_public_listing((select id from market_fixture limit 1)) is null,'pending detail denied');
select throws_ok($$select public.get_listing_contact((select id from market_fixture limit 1))$$,'42501',null,'anonymous cannot directly fetch private contacts');
select throws_ok($$select * from private.seller_contacts$$,'42501',null,'private contacts remain inaccessible');
set local role authenticated;
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
do $$ declare item record; snapshot jsonb; begin
 for item in select id from market_fixture loop
  snapshot:=public.admin_get_listing_review(item.id);
  perform public.admin_approve_listing(item.id,1,1,3,snapshot->'media_manifest');
 end loop;
end $$;
set local role anon;
select is(public.search_public_listings()->>'total','25','only approved active inventory counted');
select throws_ok($$select public.admin_featured_state()$$,'42501',null,'guest cannot manage Featured');
select is(public.browse_featured_listings()->>'featured_count','0','organic default');
reset role;
create temp table pilot as select id,version,gen_random_uuid() campaign from public.listings
  where id in (select id from market_fixture) order by id limit 2;
grant select on pilot to authenticated;
set local role authenticated;
select is(public.admin_featured_state()->>'runtime_enabled','false','database switch starts disabled by default');
select throws_ok($$select public.admin_featured_change(id,version,campaign,3) from pilot$$,'PT503',null,'activation blocked while database switch is off');
select public.admin_featured_set_enabled(true,'Enable Featured for marketplace pgTAP fixture');
select is(public.admin_featured_state()->>'interval','10','default rotation');
select public.admin_featured_interval(15,0);
select throws_ok($$select public.admin_featured_interval(30,0)$$,'PT409',null,'stale interval rejected');
select public.admin_featured_change(id,version,campaign,3) from pilot;
select public.admin_featured_change(id,version,campaign,3) from pilot;
select throws_ok($$select public.admin_featured_change(id,version,gen_random_uuid(),7) from pilot$$,'PT409',null,'overlap denied');
set local role anon;
select is(public.browse_featured_listings()->>'featured_count','1','one slot per seller');
select is(public.browse_featured_listings(p_page=>2)->>'featured_count','0','no second page placements');
select is(public.browse_featured_listings(p_category=>'shoes')->>'total','0','filters before promotion');
select ok(not (public.browse_featured_listings()->'items'->0 ?| array['seller_id','campaign','started_by']),'no campaign metadata');
-- Simulate elapsed time by moving only the synthetic campaign timestamps.
savepoint boost_cycle;
reset role;
do $$
declare
  target uuid := (select id from pilot order by id limit 1);
  grant_id uuid := (select campaign from pilot where id = target);
  second_id uuid := (select id from pilot order by id offset 1 limit 1);
  second_grant uuid := (select campaign from pilot where id = second_id);
  orig_pub timestamptz;
  c private.featured_campaigns;
  st jsonb;
begin
  select published_at into orig_pub from public.listings where id = target;

  -- 1. Seller-controlled pauses (archived -> draft) consume the 168h allowance.
  update public.listings set status = 'archived' where id = target;
  select * into strict c from private.featured_campaigns where id = grant_id;
  if c.state <> 'paused_seller' or c.pause_reason <> 'archived' or c.seller_pause_remaining_ms <> 604800000 then
    raise exception 'archive should start seller-controlled pause: %', c;
  end if;

  -- Advance 48h while archived, then switch to draft -> should have 120h pause allowance left.
  update private.featured_campaigns set state_changed_at = state_changed_at - interval '48 hours' where id = grant_id;
  update public.listings set status = 'draft', content_version = content_version + 1 where id = target;
  select * into strict c from private.featured_campaigns where id = grant_id;
  if c.state <> 'paused_seller' or c.pause_reason <> 'draft'
    or abs(c.seller_pause_remaining_ms - 120::bigint * 3600000) > 10000 then
    raise exception 'draft transition should consume 48h allowance: %', c;
  end if;

  -- 2. Platform-controlled pause (pending admin review) freezes BOTH promotion time AND seller allowance,
  --    even when pending review lasts longer than 7 days (240h).
  update public.listings set status = 'pending' where id = target;
  update private.featured_campaigns set state_changed_at = state_changed_at - interval '240 hours' where id = grant_id;
  -- Simultaneous private profile while pending: pending_review must retain priority.
  update public.seller_profiles set is_public = false where user_id = '11111111-1111-4111-8111-111111111111';
  select * into strict c from private.featured_campaigns where id = grant_id;
  if c.state <> 'paused_platform' or c.pause_reason <> 'pending_review'
    or abs(c.remaining_ms - 72::bigint * 3600000) > 10000
    or abs(c.seller_pause_remaining_ms - 120::bigint * 3600000) > 10000 then
    raise exception 'pending review must freeze both timers and take priority over private profile: %', c;
  end if;
  update public.seller_profiles set is_public = true where user_id = '11111111-1111-4111-8111-111111111111';

  -- 3. Rejection switches from platform-controlled pause to seller-controlled pause without losing time.
  update public.listings set status = 'rejected' where id = target;
  select * into strict c from private.featured_campaigns where id = grant_id;
  if c.state <> 'paused_seller' or c.pause_reason <> 'rejected'
    or abs(c.remaining_ms - 72::bigint * 3600000) > 10000
    or abs(c.seller_pause_remaining_ms - 120::bigint * 3600000) > 10000 then
    raise exception 'rejection should switch to seller pause with preserved allowance: %', c;
  end if;

  -- 4. Exhaust remaining 120h allowance + 24h of promotion time (144h elapsed in seller pause),
  --    then resubmit to pending -> 48h promotion time left, 0h pause allowance, STILL protected while pending!
  update private.featured_campaigns set state_changed_at = state_changed_at - interval '144 hours' where id = grant_id;
  update public.listings set status = 'pending' where id = target;
  select * into strict c from private.featured_campaigns where id = grant_id;
  if c.state <> 'paused_platform' or c.pause_reason <> 'pending_review'
    or c.seller_pause_remaining_ms <> 0
    or abs(c.remaining_ms - 48::bigint * 3600000) > 10000 then
    raise exception 'exhausted seller pause should consume overflow then freeze on pending: %', c;
  end if;

  -- Pending lasts 200h after seller allowance is exhausted -> remaining 48h must stay protected!
  update private.featured_campaigns set state_changed_at = state_changed_at - interval '200 hours' where id = grant_id;
  update public.listings set status = 'active', last_approved_content_version = content_version where id = target;
  update private.listing_moderation_state set reviewed_content_version = (select content_version from public.listings where id = target) where listing_id = target;
  select * into strict c from private.featured_campaigns where id = grant_id;
  if c.state <> 'running' or c.approved_version <> 2 or abs(c.remaining_ms - 48::bigint * 3600000) > 10000 then
    raise exception 'normal edit approval should auto-resume with 48h remaining: %', c;
  end if;

  -- 5. Product replacement abuse: changing model/brand/category must NOT auto-resume on plain approval.
  update public.listings set status = 'pending', model = 'Replaced Model X', content_version = content_version + 1 where id = target;
  update public.listings set status = 'active', last_approved_content_version = content_version where id = target;
  update private.listing_moderation_state set reviewed_content_version = (select content_version from public.listings where id = target) where listing_id = target;
  select * into strict c from private.featured_campaigns where id = grant_id;
  if c.state <> 'paused_seller' or c.pause_reason <> 'identity_change_unconfirmed' then
    raise exception 'unconfirmed product identity change must not auto-resume: %', c;
  end if;

  -- 6. Private profile & contact consent pause when active; expired campaigns never revive.
  update public.seller_profiles set public_contact_consent = false where user_id = '11111111-1111-4111-8111-111111111111';
  select * into strict c from private.featured_campaigns where id = second_grant;
  if c.state <> 'paused_seller' or c.pause_reason <> 'contact_disabled' then
    raise exception 'disabled contact consent must pause campaign: %', c;
  end if;
  update public.seller_profiles set public_contact_consent = true where user_id = '11111111-1111-4111-8111-111111111111';
  select * into strict c from private.featured_campaigns where id = second_grant;
  if c.state <> 'running' then
    raise exception 're-enabling contact consent should resume campaign: %', c;
  end if;

  -- 7. Natural expiration never revives.
  update private.featured_campaigns set state_changed_at = state_changed_at - interval '80 hours', ends_at = clock_timestamp() - interval '1 hour' where id = second_grant;
  update public.listings set status = 'reserved' where id = second_id;
  update public.listings set status = 'active' where id = second_id;
  select * into strict c from private.featured_campaigns where id = second_grant;
  if c.state <> 'closed' or c.close_reason <> 'expired' or c.transferable then
    raise exception 'expired campaign must stay closed and non-transferable: %', c;
  end if;

  -- 8. Sold preserves transferable entitlement and original_ends_at; published_at untouched.
  update public.listings set status = 'sold' where id = target;
  select * into strict c from private.featured_campaigns where id = grant_id;
  if c.state <> 'closed' or c.close_reason <> 'sold' or not c.transferable or c.preserved_remaining_ms <= 0 then
    raise exception 'sold campaign must preserve transferable entitlement: %', c;
  end if;
  if (select published_at from public.listings where id = target) is distinct from orig_pub then
    raise exception 'original published_at must never be modified';
  end if;
end $$;
rollback to boost_cycle;
savepoint boost_owner;
reset role;
update public.listings set status = 'archived' where id in (select id from pilot);
set local role authenticated;
do $$ begin
  if public.my_featured_boosts() <> '[]'::jsonb then raise exception 'another account can see grants'; end if;
end $$;
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';
do $$ declare grants jsonb := public.my_featured_boosts(); begin
  if jsonb_array_length(grants) <> 2 or grants->0->>'protected' is distinct from 'true'
    or grants->0->>'pause_reason' is distinct from 'archived'
    or grants->0->>'remaining_minutes' is distinct from '4320' then
    raise exception 'incorrect owner status %', grants;
  end if;
end $$;
reset role;
update public.seller_profiles set account_status = 'suspended' where user_id = '11111111-1111-4111-8111-111111111111';
do $$ begin
  if exists(select from private.featured_campaigns where id in (select campaign from pilot) and (state <> 'closed' or close_reason <> 'suspended' or transferable))
    then raise exception 'suspension must terminate paused grants as non-transferable'; end if;
end $$;
rollback to boost_owner;
savepoint boost_phase2;
-- Phase 2: Credits, Self-Service Redemption, One-Time Transfers, Subscription Expiry & Admin Controls.
reset role;
-- Ensure seller 1111... is a business account and save its public_id before switching to authenticated.
update public.seller_profiles set account_type = 'business' where user_id = '11111111-1111-4111-8111-111111111111';
select set_config('test.seller_pub', (select public_id::text from public.seller_profiles where user_id = '11111111-1111-4111-8111-111111111111'), true);
-- Revoke existing pilot campaigns so listings are clean for Phase 2 redemption tests.
update private.featured_campaigns set state = 'closed', close_reason = 'revoked', closed_at = clock_timestamp(), transferable = false, transfer_deadline = null where state <> 'closed';

-- 1. Unauthorized admin credit grant/revoke/extend must fail with 42501 for ordinary seller.
set local role authenticated;
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';
do $$
declare
  seller_pub uuid := current_setting('test.seller_pub')::uuid;
begin
  begin
    perform public.admin_featured_grant_credit(seller_pub, 'complimentary', 72, 'Unauthorized seller attempt');
    raise exception 'ordinary seller should not grant credits';
  exception when sqlstate '42501' then null;
  end;
end $$;

-- 2. Switch to MFA-verified admin to grant Starter (1x3d), Pro (2x7d+1x3d), standalone, and test duplicate monthly prevention.
reset role;
set local role authenticated;
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
do $$
declare
  seller_pub uuid := current_setting('test.seller_pub')::uuid;
  starter_res jsonb;
  pro_res jsonb;
  standalone_res jsonb;
  comp_res jsonb;
  rev_credit_id uuid;
  summary jsonb;
begin

  -- Grant Starter for current Cairo month (1 x 3d; DB derives Africa/Cairo calendar-month bounds).
  starter_res := public.admin_featured_grant_credit(
    seller_pub, 'subscription_starter', 72, 'Pilot Starter current month', to_char(clock_timestamp() at time zone 'Africa/Cairo', 'YYYY-MM'), null
  );
  if (starter_res->>'count')::integer <> 1 then
    raise exception 'starter grant must issue 1 credit: %', starter_res;
  end if;

  -- Duplicate Starter grant for same month must fail with 23505.
  begin
    perform public.admin_featured_grant_credit(
      seller_pub, 'subscription_starter', 72, 'Duplicate Starter current month', to_char(clock_timestamp() at time zone 'Africa/Cairo', 'YYYY-MM'), null
    );
    raise exception 'duplicate starter monthly grant should fail';
  exception when unique_violation then null;
  end;

  -- Upgrade Starter -> Pro in same month adds ONLY the 2 missing 7d credits (B02).
  pro_res := public.admin_featured_grant_credit(
    seller_pub, 'subscription_pro', 168, 'Pilot Pro upgrade current month', to_char(clock_timestamp() at time zone 'Africa/Cairo', 'YYYY-MM'), null
  );
  if (pro_res->>'count')::integer <> 2 then
    raise exception 'pro upgrade after starter must issue 2 missing 7d credits: %', pro_res;
  end if;

  -- Standalone 7d (no auto expiry) + complimentary 3d (then revoke complimentary).
  standalone_res := public.admin_featured_grant_credit(
    seller_pub, 'standalone', 168, 'Manual standalone 7d pilot', null, null, 'idem-standalone-1'
  );
  comp_res := public.admin_featured_grant_credit(
    seller_pub, 'complimentary', 72, 'Complimentary test grant', null, null, 'idem-comp-1'
  );
  rev_credit_id := (comp_res->>'credit_id')::uuid;
  perform public.admin_featured_revoke_credit(rev_credit_id, 'Revoked during test');

  summary := public.admin_featured_seller_summary(seller_pub);
  if (summary->>'available_3d')::integer <> 1 or (summary->>'available_7d')::integer <> 3 then
    raise exception 'unexpected admin credit balances: %', summary;
  end if;
end $$;

-- 3. Self-service redemption, idempotency, failure-without-consumption, cross-account protection, and one-time transfer.
reset role;
do $$
declare
  l1 uuid;
  l2 uuid;
  l3 uuid;
  c_3d uuid;
  c_7d uuid;
  c_expired uuid;
  res1 jsonb;
  res1_replay jsonb;
  res_7d jsonb;
  camp1 uuid;
  camp_7d uuid;
  tr_res jsonb;
  tr_camp uuid;
  c_row private.featured_campaigns;
  tr_row private.featured_campaigns;
  orig_deadline timestamptz;
begin
  select id into strict l1 from market_fixture order by id offset 0 limit 1;
  select id into strict l2 from market_fixture order by id offset 1 limit 1;
  select id into strict l3 from market_fixture order by id offset 2 limit 1;

  select id into strict c_3d from private.featured_credits
    where owner_user_id = '11111111-1111-4111-8111-111111111111' and status = 'available' and duration_hours = 72
    limit 1;
  select id into strict c_7d from private.featured_credits
    where owner_user_id = '11111111-1111-4111-8111-111111111111' and status = 'available' and duration_hours = 168 and source = 'subscription_pro'
    limit 1;

  -- Insert an already-expired monthly credit to verify expired credit rejection.
  insert into private.featured_credits(
    owner_user_id, source, duration_hours, entitlement_period, period_slot,
    issued_at, valid_from, issued_by, issue_reason, expires_at
  ) values (
    '11111111-1111-4111-8111-111111111111', 'subscription_starter', 72, '2026-10', 'monthly_3d_1',
    clock_timestamp() - interval '40 days', clock_timestamp() - interval '40 days', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Expired period test',
    clock_timestamp() - interval '10 days'
  ) returning id into c_expired;

  -- Act as seller 1111...
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}', true);

  -- Expired credit must fail without creating a campaign.
  begin
    perform public.redeem_featured_credit(l1, c_expired, 'idem-expired-01');
    raise exception 'expired credit must be rejected';
  exception when sqlstate 'PT409' then null;
  end;

  -- Valid 3-day redemption + idempotent replay.
  res1 := public.redeem_featured_credit(l1, c_3d, 'idem-redeem-l1');
  camp1 := (res1->>'campaign_id')::uuid;
  res1_replay := public.redeem_featured_credit(l1, c_3d, 'idem-redeem-l1');
  if (res1_replay->>'campaign_id')::uuid <> camp1 or (res1_replay->>'idempotent_replay')::boolean is not true then
    raise exception 'idempotent redemption replay failed: %', res1_replay;
  end if;

  -- Second attempt on same listing with different key must fail and NOT consume c_7d.
  begin
    perform public.redeem_featured_credit(l1, c_7d, 'idem-redeem-l1-dup');
    raise exception 'duplicate boost on already featured listing must fail';
  exception when sqlstate 'PT409' then null;
  end;

  -- Verify c_7d was NOT consumed by the failed activation!
  reset role;
  if (select status from private.featured_credits where id = c_7d) <> 'available' then
    raise exception 'failed activation must never consume credit';
  end if;

  -- Valid 7-day redemption on l3 (so l3 is already boosted for transfer-to-boosted-ad test).
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}', true);
  res_7d := public.redeem_featured_credit(l3, c_7d, 'idem-redeem-l3');
  camp_7d := (res_7d->>'campaign_id')::uuid;

  -- Simulate subscription expiration while camp_7d is running: running boost stays active!
  reset role;
  update private.featured_credits
    set issued_at = clock_timestamp() - interval '31 days',
        valid_from = clock_timestamp() - interval '31 days',
        expires_at = clock_timestamp() - interval '1 hour'
    where id = c_7d;
  if (select state from private.featured_campaigns where id = camp_7d) <> 'running' then
    raise exception 'subscription expiration must not terminate active boost';
  end if;

  -- Simulate 24h seller pause on l1 before selling so remaining pause allowance is 144h (not 168h).
  update public.listings set status = 'archived' where id = l1;
  update private.featured_campaigns set state_changed_at = state_changed_at - interval '24 hours' where id = camp1;
  update public.listings set status = 'active' where id = l1;
  select * into strict c_row from private.featured_campaigns where id = camp1;
  orig_deadline := c_row.ends_at;

  -- Mark l1 sold: immediately closed, transferable=true, transfer_deadline preserved!
  update public.listings set status = 'sold' where id = l1;
  select * into strict c_row from private.featured_campaigns where id = camp1;
  if c_row.state <> 'closed' or c_row.close_reason <> 'sold' or not c_row.transferable or c_row.transfer_deadline is distinct from orig_deadline then
    raise exception 'sold campaign must preserve exact transfer_deadline: %', c_row;
  end if;

  -- Transfer to already-boosted l3 must fail.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}', true);
  begin
    perform public.transfer_featured_campaign(camp1, l3, 'idem-tr-boosted');
    raise exception 'transfer to already boosted ad must fail';
  exception when sqlstate 'PT409' then null;
  end;

  -- Transfer from camp1 to eligible l2 succeeds and preserves deadline + remaining pause allowance (~144h).
  tr_res := public.transfer_featured_campaign(camp1, l2, 'idem-tr-l2');
  tr_camp := (tr_res->>'campaign_id')::uuid;

  -- Second transfer attempt on camp1 must fail.
  begin
    perform public.transfer_featured_campaign(camp1, l2, 'idem-tr-l2-second');
    raise exception 'second transfer on source campaign must fail';
  exception when sqlstate 'PT409' then null;
  end;

  reset role;
  select * into strict tr_row from private.featured_campaigns where id = tr_camp;
  if tr_row.ends_at is distinct from orig_deadline or not tr_row.transfer_used or tr_row.seller_pause_remaining_ms >= 604800000 then
    raise exception 'transferred campaign must preserve deadline, remaining pause allowance, and consume transfer right: %', tr_row;
  end if;

  -- Relisting original l1 must NEVER regain the campaign.
  update public.listings set status = 'active' where id = l1;
  if exists (select 1 from private.featured_campaigns where listing_id = l1 and state <> 'closed') then
    raise exception 'relisted original listing must never regain transferred campaign';
  end if;

  -- Selling destination l2 must NOT grant a second transfer!
  update public.listings set status = 'sold' where id = l2;
  select * into strict tr_row from private.featured_campaigns where id = tr_camp;
  if tr_row.transferable then
    raise exception 'destination campaign must not be transferable a second time: %', tr_row;
  end if;

  update private.featured_campaigns set starts_at=starts_at-interval '24 hours' where id=camp_7d;
  -- Admin downtime compensation on camp_7d (+12h) records extension + audit log.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","aal":"aal2","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}', true);
  perform public.admin_featured_recover(camp_7d,(now() at time zone 'Africa/Cairo')-interval '13 hours',12,'marketplace', 'Verified 12h platform outage compensation', 'idem-ext-12h');
  reset role;
  if (select downtime_extended_ms from private.featured_campaigns where id = camp_7d) <> 12::bigint * 3600000 then
    raise exception 'admin downtime extension not recorded on campaign';
  end if;
  if not exists (select 1 from private.featured_campaign_extensions where campaign_id = camp_7d and added_hours = 12) then
    raise exception 'admin downtime extension history row missing';
  end if;
end $$;
rollback to boost_phase2;
set local role authenticated;
select public.admin_featured_change(id,version,campaign,0) from pilot;
select is(public.browse_featured_listings()->>'featured_count','0','revoked placements disappear');
set local role anon;
select is(jsonb_array_length(public.search_public_listings()->'items'),24,'first page bounded to 24');
select is(jsonb_array_length(public.search_public_listings(p_page=>2)->'items'),1,'second page has remainder');
select isnt(public.search_public_listings()->'items'->0->>'id',public.search_public_listings(p_page=>2)->'items'->0->>'id','stable pages do not overlap');
select is(public.search_public_listings(p_query=>'SYNTHETIC',p_brand=>'head',p_category=>'balls',p_governorate=>'giza',p_condition=>'new',p_offer=>'sale',p_min=>100,p_max=>100)->>'total','25','combined search and filters match');
select is(public.search_public_listings(p_governorate=>'cairo')->>'total','0','location filter excludes');
select is(public.search_public_listings(p_query=>'%')->>'total','0','wildcards treated literally');
select throws_ok($$select public.search_public_listings(p_min=>200,p_max=>100)$$,'22023',null,'invalid price range rejected');
select throws_ok($$select public.search_public_listings(p_page=>0)$$,'22023',null,'invalid page rejected');
select ok(not (public.get_public_listing((select id from market_fixture limit 1)) ?| array['seller_id','version','whatsapp_e164','ready_manifest']),'detail excludes internal fields');
select ok(not (public.get_public_listing((select id from market_fixture limit 1))->'seller' ?| array['user_id','whatsapp_e164','public_id']),'seller summary excludes private identity/contact');
set local role service_role;
select is(public.get_listing_contact((select id from market_fixture limit 1))->>'phone','+201000000001','server resolves correct consented contact');
reset role;
-- Saved posts are private even while the underlying ad is public.
create temp table save_fixture as select id from market_fixture order by id limit 1;
grant select on save_fixture to authenticated;
select set_config('test.previous_claims',current_setting('request.jwt.claims'),true);
set local role anon;
select throws_ok($$select * from public.get_saved_listings()$$,'42501',null,'anonymous saved reads denied');
set local role authenticated;
select throws_ok($$select * from private.saved_listings$$,'42501',null,'no direct saved table access');
set local request.jwt.claims='{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","session_id":"00000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":1795000000}]}';
select ok(public.set_listing_saved((select id from save_fixture),true),'save active listing');
select ok(public.set_listing_saved((select id from save_fixture),true),'retry save');
select is((select count(*) from public.get_saved_listings()),1::bigint,'one private save');
select is((select item->>'id' from public.get_saved_listings()),(select id::text from save_fixture),'saved item projection');
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';
select is((select count(*) from public.get_saved_listings()),0::bigint,'another account cannot see the save');
select ok(public.set_listing_saved((select id from save_fixture),true),'second account saves');
select ok(not public.set_listing_saved((select id from save_fixture),false),'unsave');
select ok(public.set_listing_saved((select id from save_fixture),true),'explicit resave');
reset role;
update public.listings set status='reserved' where id=(select id from save_fixture);
select is((select count(removed_at) from private.saved_listings where listing_id=(select id from save_fixture)),2::bigint,'both saves retired without deleting rows');
set local role authenticated;
select throws_ok($$select public.set_listing_saved((select id from save_fixture),true)$$,'PT404',null,'reserved saves denied');
reset role;
update public.listings set status='active' where id=(select id from save_fixture);
select is((select count(*) from private.saved_listings where listing_id=(select id from save_fixture) and removed_at is null),0::bigint,'relisting never revives old saves');
select set_config('request.jwt.claims',current_setting('test.previous_claims'),true);
update public.listings set status='reserved' where id=(select id from market_fixture limit 1);
set local role anon;
select is(public.search_public_listings()->>'total','24','reserved excluded from discovery');
select is(public.get_public_listing((select id from market_fixture limit 1))->>'status','reserved','reserved direct detail visible');
set local role service_role;
select ok(public.get_listing_contact((select id from market_fixture limit 1)) is null,'reserved contact denied');
reset role;
update public.listings set status='sold' where id=(select id from market_fixture limit 1);
set local role anon;
select is(public.get_public_listing((select id from market_fixture limit 1))->>'status','sold','sold direct detail visible');
set local role service_role;
select ok(public.get_listing_contact((select id from market_fixture limit 1)) is null,'sold contact denied');
reset role;
update public.listings set status='active',price_egp=200 where id=(select id from market_fixture limit 1);
set local role anon;
select is(public.search_public_listings(p_sort=>'high')->'items'->0->>'price_egp','200','descending price order');
select is(public.search_public_listings(p_sort=>'low')->'items'->0->>'price_egp','100','ascending price order');
reset role;
update public.seller_profiles set public_contact_consent=false;
set local role anon;
select is(public.search_public_listings()->>'total','0','withdrawn contact consent hides discovery');
select ok(public.get_public_listing((select id from market_fixture limit 1)) is null,'withdrawn consent hides detail');
set local role service_role;
select ok(public.get_listing_contact((select id from market_fixture limit 1)) is null,'withdrawn consent denies fresh contact');
reset role;
update public.seller_profiles set public_contact_consent=true,is_public=false;
set local role anon;
select is(public.search_public_listings()->>'total','0','private profile hides inventory');
reset role;
update public.seller_profiles set is_public=true,account_status='suspended';
set local role anon;
select is(public.search_public_listings()->>'total','0','suspended seller hidden');
reset role;
update public.seller_profiles set account_status='active';
update private.listing_moderation_state set reviewed_media_manifest='[]';
set local role anon;
select is(public.search_public_listings()->>'total','0','changed reviewed media fails closed');
reset role;
select * from finish();
rollback;
