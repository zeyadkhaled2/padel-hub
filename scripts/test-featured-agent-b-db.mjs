import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

// Agent B isolated disposable Docker PostgreSQL test harness.
// Uses unique run-scoped role names and NEVER drops pre-existing shared cluster roles.
const container = 'supabase_db_padelhub-local';
const runId = randomBytes(4).toString('hex');
const database = `padelhub_b_${runId}`;
const rolePrefix = `b_${runId}_`;
const root = join(process.cwd(), 'supabase');
let created = false;
const createdRoles = new Set();

function docker(args, input) {
  const result = spawnSync('docker', args, {
    input,
    encoding: 'utf8',
    maxBuffer: 24 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw new Error(result.error?.message || result.stderr || `Docker exited ${result.status}`);
  }
  return result.stdout;
}

function sql(input) {
  return docker(
    ['exec', '-i', container, 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', database],
    input,
  );
}

function scopeRoles(rawSql) {
  return rawSql.replace(/\b(padelhub_[a-z0-9_]+)\b/g, (match) => {
    const scoped = `${rolePrefix}${match}`;
    createdRoles.add(scoped);
    return scoped;
  });
}

function session(appName) {
  const child = spawn('docker', [
    'exec', '-i', container, 'psql', '-X', '-Atq', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', database,
  ]);
  const state = { child, stdout: '', stderr: '' };
  child.stdout.on('data', (d) => { state.stdout += d.toString(); });
  child.stderr.on('data', (d) => { state.stderr += d.toString(); });
  state.done = new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout: state.stdout, stderr: state.stderr }));
  });
  child.stdin.write(
    `\\set VERBOSITY sqlstate\nset application_name='${appName}'; set statement_timeout='12s'; set idle_in_transaction_session_timeout='15s';\n`,
  );
  return state;
}

async function runLockRace(label, firstSql, secondSql, expectLoser) {
  const first = session(`b_${runId}_first`);
  let second;
  try {
    first.child.stdin.write(`begin;\n${firstSql}\nselect 'LOCK_HELD';\n`);
    for (let i = 0; !first.stdout.includes('LOCK_HELD'); i++) {
      if (i >= 100 || first.child.exitCode !== null) {
        throw new Error(`${label} first session failed: ${first.stderr}`);
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    second = session(`b_${runId}_second`);
    second.child.stdin.end(`begin;\n${secondSql}\ncommit;\n`);
    let blocked = false;
    for (let i = 0; i < 40; i++) {
      const waiting = sql(
        `select count(*) from pg_stat_activity where datname=current_database() and application_name='b_${runId}_second' and wait_event_type='Lock';`,
      );
      if (/\b1\b/.test(waiting)) {
        blocked = true;
        break;
      }
      if (second.child.exitCode !== null) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    if (!blocked) {
      throw new Error(`${label}: contender did not demonstrably wait on a Postgres lock`);
    }
    first.child.stdin.end('commit;\n');
    const [winner, loser] = await Promise.all([first.done, second.done]);
    if (winner.code !== 0) {
      throw new Error(`${label}: winner failed (${winner.code}): ${winner.stderr}`);
    }
    if (expectLoser === 'REPLAY_OK') {
      if (loser.code !== 0 || !loser.stdout.includes('"idempotent_replay": true')) {
        throw new Error(`${label}: expected idempotent replay, got code=${loser.code} out=${loser.stdout} err=${loser.stderr}`);
      }
    } else if (expectLoser === 'UPGRADE_DELTA_OK') {
      if (loser.code !== 0 || !loser.stdout.includes('"count": 2')) {
        throw new Error(`${label}: expected upgrade delta count=2, got code=${loser.code} out=${loser.stdout} err=${loser.stderr}`);
      }
    } else if (loser.code === 0 || !loser.stderr.includes(expectLoser)) {
      throw new Error(`${label}: expected loser ${expectLoser}, got code=${loser.code} stderr=${loser.stderr}`);
    }
    console.log(`PASS: concurrent race — ${label}`);
  } finally {
    for (const s of [first, second].filter(Boolean)) {
      if (!s.child.stdin.destroyed) s.child.stdin.end('rollback;\n');
    }
    await Promise.all([first.done, second?.done].filter(Boolean));
  }
}

try {
  docker(['exec', container, 'createdb', '-U', 'postgres', database]);
  created = true;

  const authSchema = docker([
    'exec', container, 'pg_dump', '-U', 'postgres', '-d', 'postgres',
    '--schema-only', '--schema=auth', '--no-owner', '--no-privileges',
  ]).replace(
    /^CREATE POLICY (?:profile_writer_identity|listing_writer_identity|review_writer_identity) ON auth\.users\b[\s\S]*?;\r?\n/gm,
    '',
  );
  sql(authSchema);

  const migrations = readdirSync(join(root, 'migrations'))
    .filter((name) => name.endsWith('.sql'))
    .sort();
  for (const name of migrations) {
    try {
      const scoped = scopeRoles(readFileSync(join(root, 'migrations', name), 'utf8'));
      sql(scoped);
    } catch (err) {
      throw new Error(`Migration ${name} failed: ${err.message}`);
    }
  }
  console.log(`PASS: applied all ${migrations.length} migrations cleanly with isolated role prefix ${rolePrefix}.`);

  sql(scopeRoles(readFileSync(join(root, 'tests', 'listing-fixtures.sql'), 'utf8')));
  // Analytics regression coverage lives in the full foundation suite.
  // 2. Seed persistent fixture for B01, B02, B03, B04, B05, R07, R10, R11 + concurrent races.
  sql(`
    begin;
    insert into auth.users(id, email, email_confirmed_at, raw_app_meta_data, aud, role) values
      ('11111111-1111-4111-8111-111111111111','shop_b@test.local',now(),'{}','authenticated','authenticated'),
      ('22222222-2222-4222-8222-222222222222','shop_c@test.local',now(),'{}','authenticated','authenticated'),
      ('99999999-9999-4999-8999-999999999999','admin_b@test.local',now(),'{"role":"admin"}','authenticated','authenticated');
    insert into private.admin_roles(user_id, role)
      values ('99999999-9999-4999-8999-999999999999','admin');

    set local role authenticated;
    set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';
    select public.create_seller_profile('shop_b_test','Shop B','cairo','business');
    select public.update_seller_profile(1,'{"is_public":true}');
    select public.update_my_contact(2,1,'+201000000011',true);

    set local request.jwt.claims='{"sub":"22222222-2222-4222-8222-222222222222","session_id":"00000000-0000-4000-8000-000000000002","amr":[{"method":"password","timestamp":1795000000}]}';
    select public.create_seller_profile('shop_c_test','Shop C','cairo','business');
    select public.update_seller_profile(1,'{"is_public":true}');
    select public.update_my_contact(2,1,'+201000000022',true);
    reset role;

    create table public._b_listings(idx int primary key, id uuid not null);
    grant select on public._b_listings to authenticated;
    do $$
    declare i int; lid uuid;
    begin
      for i in 1..8 loop
        lid := test_fixtures.listing('11111111-1111-4111-8111-111111111111', 'pending');
        insert into public._b_listings(idx, id) values (i, lid);
      end loop;
    end $$;

    set local role authenticated;
    set local request.jwt.claims='{"sub":"99999999-9999-4999-8999-999999999999","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000099","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
    do $$
    declare item record; snap jsonb;
    begin
      for item in select id from public._b_listings order by idx loop
        snap := public.admin_get_listing_review(item.id);
        perform public.admin_approve_listing(item.id, 1, 1, 3, snap->'media_manifest');
      end loop;
    end $$;
    reset role;
    commit;
  `);

  const uuidRe = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
  const pubB = sql("select public_id from public.seller_profiles where user_id='11111111-1111-4111-8111-111111111111';").match(uuidRe)?.[0];
  const pubC = sql("select public_id from public.seller_profiles where user_id='22222222-2222-4222-8222-222222222222';").match(uuidRe)?.[0];
  const listings = [...sql('select id from public._b_listings order by idx;').matchAll(new RegExp(uuidRe.source, 'g'))].map((m) => m[0]);
  const [l1, l2, l3] = listings;

  const adminAuth = `set local role authenticated; set local request.jwt.claims='{"sub":"99999999-9999-4999-8999-999999999999","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000099","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';`;
  sql(`begin; ${adminAuth} select public.admin_featured_set_enabled(true, 'Enable test fixture'); commit;`);
  const sellerBAuth = `set local role authenticated; set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';`;

  // 4. B01: Calendar month validation, leap year, year rollover, Egypt DST, future redemption block, standalone optional expiry.
  sql(`
    begin;
    do $$
    declare
      b_feb_leap record;
      b_feb_std record;
      b_rollover record;
      b_dst_spring record;
      b_dst_fall record;
    begin
      -- Invalid periods rejected
      begin perform * from private.featured_period_bounds('2026-00'); raise exception 'month 00 must fail'; exception when sqlstate '22023' then null; end;
      begin perform * from private.featured_period_bounds('2026-13'); raise exception 'month 13 must fail'; exception when sqlstate '22023' then null; end;
      begin perform * from private.featured_period_bounds('not-a-month'); raise exception 'garbage must fail'; exception when sqlstate '22023' then null; end;

      -- Leap year vs non-leap year in Africa/Cairo
      select * into b_feb_leap from private.featured_period_bounds('2028-02');
      select * into b_feb_std from private.featured_period_bounds('2026-02');
      if extract(epoch from (b_feb_leap.period_end - b_feb_leap.period_start)) / 86400 <> 29 then
        raise exception '2028-02 must be 29 days: %', b_feb_leap;
      end if;
      if extract(epoch from (b_feb_std.period_end - b_feb_std.period_start)) / 86400 <> 28 then
        raise exception '2026-02 must be 28 days: %', b_feb_std;
      end if;

      -- Year rollover 2026-12 -> 2027-01
      select * into b_rollover from private.featured_period_bounds('2026-12');
      if (b_rollover.period_end at time zone 'Africa/Cairo') <> timestamp '2027-01-01 00:00:00' then
        raise exception '2026-12 rollover end wrong: %', b_rollover;
      end if;

      -- Egypt DST transitions (April spring-forward = 719h, October fall-back = 745h)
      select * into b_dst_spring from private.featured_period_bounds('2027-04');
      select * into b_dst_fall from private.featured_period_bounds('2027-10');
      if extract(epoch from (b_dst_spring.period_end - b_dst_spring.period_start)) / 3600 <> 719 then
        raise exception '2027-04 Egypt DST spring-forward expected 719h, got %', extract(epoch from (b_dst_spring.period_end - b_dst_spring.period_start)) / 3600;
      end if;
      if extract(epoch from (b_dst_fall.period_end - b_dst_fall.period_start)) / 3600 <> 745 then
        raise exception '2027-10 Egypt DST fall-back expected 745h, got %', extract(epoch from (b_dst_fall.period_end - b_dst_fall.period_start)) / 3600;
      end if;
    end $$;
    commit;
  `);
  console.log('PASS (B01): Africa/Cairo calendar-month bounds validated (invalid months, leap year 29d vs 28d, year rollover, Egypt DST 719h/745h).');

  const futurePeriod = "to_char((now() at time zone 'Africa/Cairo') + interval '2 months','YYYY-MM')";
  sql(`
    begin;
    ${adminAuth}
    do $$
    declare
      res jsonb;
      future_id uuid;
      dash jsonb;
    begin
      -- Mismatched expiry on monthly grant must fail
      begin
        perform public.admin_featured_grant_credit('${pubB}', 'subscription_starter', 72, 'Bad expiry', ${futurePeriod}, now() + interval '5 days', 'b01-bad-exp');
        raise exception 'mismatched monthly expiry must fail';
      exception when sqlstate '22023' then null;
      end;

      res := public.admin_featured_grant_credit('${pubB}', 'subscription_starter', 72, 'Future Starter', ${futurePeriod}, null, 'b01-future-starter');
      future_id := (res->'credit_ids'->>0)::uuid;
      if (res->>'expires_at') is null then
        raise exception 'monthly credit must never have null expiry: %', res;
      end if;

      -- Switch to seller B: dashboard shows future_3d=1, available_3d=0; direct redemption blocked!
      perform set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}', true);
      dash := public.my_featured_dashboard();
      if (dash->>'future_3d')::int <> 1 or (dash->>'available_3d')::int <> 0 then
        raise exception 'future credit misclassified in dashboard: %', dash;
      end if;
      begin
        perform public.redeem_featured_credit('${l1}', future_id, 'b01-early-redeem');
        raise exception 'early redemption of future credit must fail';
      exception when sqlstate 'PT409' then null;
      end;
    end $$;
    commit;
  `);
  console.log('PASS (B01/B03): monthly grant derives non-null Cairo bounds; future credit shown as scheduled and blocked from early redemption.');

  // 5. B02: Starter -> spend 3d -> Pro upgrade adds ONLY 2x7d; Pro -> Starter blocked; revoked slot NOT reissued.
  sql(`
    begin;
    ${adminAuth}
    do $$
    declare
      cur_period text := to_char(clock_timestamp() at time zone 'Africa/Cairo', 'YYYY-MM');
      st_res jsonb;
      st_credit uuid;
      pro_res jsonb;
    begin
      st_res := public.admin_featured_grant_credit('${pubB}', 'subscription_starter', 72, 'Current month Starter', cur_period, null, 'b02-starter-1');
      st_credit := (st_res->'credit_ids'->>0)::uuid;

      -- Spend the Starter 3d credit first!
      perform set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}', true);
      perform public.redeem_featured_credit('${l1}', st_credit, 'b02-redeem-starter');

      -- Upgrade same month to Pro -> MUST add ONLY the 2 missing 168h credits!
      perform set_config('request.jwt.claims', '{"sub":"99999999-9999-4999-8999-999999999999","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000099","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}', true);
      pro_res := public.admin_featured_grant_credit('${pubB}', 'subscription_pro', 168, 'Mid-month Pro upgrade', cur_period, null, 'b02-pro-upgrade');
      if (pro_res->>'count')::int <> 2 or (pro_res->>'upgrade_delta')::boolean is not true then
        raise exception 'Starter->Pro upgrade must add exactly 2 missing 7d credits: %', pro_res;
      end if;

      -- Duplicate Pro or Pro -> Starter in same month must fail 23505
      begin
        perform public.admin_featured_grant_credit('${pubB}', 'subscription_pro', 168, 'Dup Pro', cur_period, null, 'b02-pro-dup');
        raise exception 'duplicate Pro grant must fail';
      exception when unique_violation then null;
      end;
      begin
        perform public.admin_featured_grant_credit('${pubB}', 'subscription_starter', 72, 'Downgrade Starter', cur_period, null, 'b02-starter-after-pro');
        raise exception 'Starter after Pro must fail';
      exception when unique_violation then null;
      end;

      -- Revoking one Pro 7d slot and re-granting Pro must NOT reissue the revoked slot
      perform public.admin_featured_revoke_credit((pro_res->'credit_ids'->>0)::uuid, 'Revoke test slot');
      begin
        perform public.admin_featured_grant_credit('${pubB}', 'subscription_pro', 168, 'Retry after revoke', cur_period, null, 'b02-pro-after-revoke');
        raise exception 're-granting after revoke must not reissue revoked slot';
      exception when unique_violation then null;
      end;
    end $$;
    commit;
  `);
  console.log('PASS (B02/R10): Starter->redeem->Pro upgrade adds only 2x7d; Pro->Starter, duplicate Pro, and revoke-reissue all blocked.');

  // Concurrent Starter + Pro upgrade race on shop C (same month!) -> serializes cleanly, total 3 credits (1x3d + 2x7d)!
  const curMonth = sql("select to_char(clock_timestamp() at time zone 'Africa/Cairo', 'YYYY-MM');").match(/\d{4}-\d{2}/)[0];
  await runLockRace(
    'B02 concurrent Starter + Pro upgrade for same business & month',
    `${adminAuth} select public.admin_featured_grant_credit('${pubC}','subscription_starter',72,'Race Starter','${curMonth}',null,'b02-race-st');`,
    `${adminAuth} select public.admin_featured_grant_credit('${pubC}','subscription_pro',168,'Race Pro','${curMonth}',null,'b02-race-pro');`,
    'UPGRADE_DELTA_OK',
  );
  const cMonthlyCount = sql(`select count(*) from private.featured_credits where owner_user_id='22222222-2222-4222-8222-222222222222' and entitlement_period='${curMonth}';`);
  if (!/\b3\b/.test(cMonthlyCount)) {
    throw new Error(`Expected exactly 3 monthly credits after concurrent Starter+Pro race, got: ${cMonthlyCount}`);
  }
  console.log('PASS (B02): concurrent Starter + Pro race produced exact 3 credits (1x3d + 2x7d).');

  // 6. B04: Admin idempotency replay, mismatched payload rejection, and concurrent double-submission.
  await runLockRace(
    'B04 concurrent duplicate admin_featured_grant_credit with same key',
    `${adminAuth} select public.admin_featured_grant_credit('${pubC}','standalone',72,'Concurrent grant','2026-12',null,'b04-conc-grant');`,
    `${adminAuth} select public.admin_featured_grant_credit('${pubC}','standalone',72,'Concurrent grant','2026-12',null,'b04-conc-grant');`,
    'REPLAY_OK',
  );
  const camp1Id = sql(`select id from private.featured_campaigns where listing_id = '${l1}' and state <> 'closed' limit 1;`).match(uuidRe)?.[0];
  if (!camp1Id) throw new Error('Expected open campaign on l1');
  sql(`update private.featured_campaigns set starts_at=starts_at-interval '24 hours' where id='${camp1Id}';`);
  sql(`
    begin;
    ${adminAuth}
    do $$
    declare
      ext1 jsonb;
      ext2 jsonb;
    begin
      -- Mismatched payload on reused grant key must fail PT409
      begin
        perform public.admin_featured_grant_credit('${pubC}','standalone',168,'Concurrent grant','2026-12',null,'b04-conc-grant');
        raise exception 'mismatched payload on reused grant key must fail';
      exception when sqlstate 'PT409' then null;
      end;

      -- Extend campaign idempotency replay + mismatch rejection
      ext1 := public.admin_featured_recover('${camp1Id}',(now() at time zone 'Africa/Cairo')-interval '13 hours',6,'B04', 'Verified outage B04', 'b04-ext-key-1');
      ext2 := public.admin_featured_recover('${camp1Id}',(now() at time zone 'Africa/Cairo')-interval '13 hours',6,'B04', 'Verified outage B04', 'b04-ext-key-1');
      if (ext2->>'idempotent_replay')::boolean is not true or (ext2->>'extension_id') <> (ext1->>'extension_id') then
        raise exception 'extend replay failed: % vs %', ext1, ext2;
      end if;
      begin
        perform public.admin_featured_recover('${camp1Id}',(now() at time zone 'Africa/Cairo')-interval '12 hours',3,'OTHER','Overlap','b04-ext-key-2');
        raise exception 'overlapping compensation accepted';
      exception when sqlstate 'PT409' then null;
      end;
      begin
        perform public.admin_featured_recover('${camp1Id}',(now() at time zone 'Africa/Cairo')-interval '13 hours',12,'B04', 'Verified outage B04', 'b04-ext-key-1');
        raise exception 'mismatched extend payload must fail PT409';
      exception when sqlstate 'PT409' then null;
      end;
    end $$;
    commit;
  `);
  console.log('PASS (B04): admin grant & extend idempotency replays cleanly without duplicates and rejects mismatched payloads (PT409).');

  sql(`
    begin;
    update private.featured_credits set valid_from=now()-interval '31 days', expires_at=now()-interval '1 hour'
      where redeemed_campaign_id='${camp1Id}';
    do $$ begin
      if not exists(select from private.featured_campaigns c join private.featured_credits cr
        on cr.redeemed_campaign_id=c.id where c.id='${camp1Id}' and cr.expires_at<now() and c.state='running')
        then raise exception 'expiry interrupted a spent credit'; end if;
    end $$;
    update public.listings set status='sold' where id='${l1}';
    ${sellerBAuth}
    do $$ begin
      if not exists(select from jsonb_array_elements(public.my_featured_dashboard()->'transfers') entry
        where entry->>'campaign_id'='${camp1Id}') then raise exception 'transfer lost at plan expiry'; end if;
    end $$;
    rollback;
  `);
  console.log('PASS B03: spent monthly benefit retains delivery and subsequent transfer after expiry.');

  // 7. B05: 65 available credits + 70 expired credits + older valid transfer behind 65 closed campaigns -> seller & admin agree!
  sql(`
    begin;
    -- Insert 65 available standalone 3d credits and 70 old expired credits for shop B
    insert into private.featured_credits(owner_user_id, source, duration_hours, issued_at, valid_from, issued_by, issue_reason, expires_at)
    select '11111111-1111-4111-8111-111111111111', 'standalone', 72,
      clock_timestamp() - (g || ' minutes')::interval,
      clock_timestamp() - (g || ' minutes')::interval,
      '99999999-9999-4999-8999-999999999999', 'B05 avail ' || g, null
    from generate_series(1, 65) g;

    insert into private.featured_credits(owner_user_id, source, duration_hours, issued_at, valid_from, issued_by, issue_reason, expires_at)
    select '11111111-1111-4111-8111-111111111111', 'complimentary', 72,
      clock_timestamp() - interval '60 days',
      clock_timestamp() - interval '60 days',
      '99999999-9999-4999-8999-999999999999', 'B05 expired ' || g,
      clock_timestamp() - interval '30 days'
    from generate_series(1, 70) g;

    update public.listings set status='sold' where id='${l2}';
    -- Insert 1 older valid transferable campaign on l2 + 65 newer closed non-transferable campaigns on l3
    insert into private.featured_campaigns(
      id, listing_id, approved_version, identity_category, identity_confirmed_at, identity_confirmed_by,
      started_by, starts_at, duration_hours, remaining_ms, state, state_changed_at, ends_at, original_ends_at,
      closed_at, close_reason, transferable, preserved_remaining_ms, transfer_deadline, source
    ) values (
      'e0000000-0000-4000-8000-000000000001', '${l2}', 1, 'rackets', now() - interval '2 days', '11111111-1111-4111-8111-111111111111',
      '11111111-1111-4111-8111-111111111111', now() - interval '2 days', 168, 86400000, 'closed', now() - interval '1 day', now() - interval '1 day', now() + interval '4 days',
      now() - interval '1 day', 'sold', true, 86400000, now() + interval '4 days', 'standalone'
    );

    insert into private.featured_campaigns(
      id, listing_id, approved_version, identity_category, identity_confirmed_at, identity_confirmed_by,
      started_by, starts_at, duration_hours, remaining_ms, state, state_changed_at, ends_at, original_ends_at,
      closed_at, close_reason, transferable, source
    )
    select gen_random_uuid(), '${l3}', 1, 'rackets', now() - (g || ' minutes')::interval, '11111111-1111-4111-8111-111111111111',
      '11111111-1111-4111-8111-111111111111', now() - (g || ' minutes')::interval, 72, 0, 'closed', now() - (g || ' minutes')::interval, now() - (g || ' minutes')::interval, now() - (g || ' minutes')::interval,
      now() - (g || ' minutes')::interval, 'expired', false, 'standalone'
    from generate_series(1, 65) g;

    -- Verify seller dashboard & admin summary agree 100% on balances (>60!) and transfer reachability!
    ${sellerBAuth}
    do $$
    declare
      seller_dash jsonb := public.my_featured_dashboard();
      admin_sum jsonb;
      seller_avail_list int;
      has_older_transfer boolean;
    begin
      if (seller_dash->>'available_3d')::int <> 65 then
        raise exception 'B05 seller available_3d expected 65, got %', seller_dash->>'available_3d';
      end if;
      select count(*) into seller_avail_list from jsonb_array_elements(seller_dash->'credits') elem where elem->>'status' = 'available' and (elem->>'duration_hours')::int = 72;
      if seller_avail_list <> 65 then
        raise exception 'B05 all 65 available 3d credits must be reachable in credits array, got %', seller_avail_list;
      end if;
      select exists(select 1 from jsonb_array_elements(seller_dash->'transfers') elem where elem->>'campaign_id' = 'e0000000-0000-4000-8000-000000000001') into has_older_transfer;
      if not has_older_transfer then
        raise exception 'B05 older valid transfer dropped behind 65 closed campaigns';
      end if;

      perform set_config('request.jwt.claims', '{"sub":"99999999-9999-4999-8999-999999999999","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000099","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}', true);
      admin_sum := public.admin_featured_seller_summary('${pubB}');
      if (admin_sum->>'available_3d')::int <> (seller_dash->>'available_3d')::int
        or (admin_sum->>'available_7d')::int <> (seller_dash->>'available_7d')::int
        or (admin_sum->>'future_3d')::int <> (seller_dash->>'future_3d')::int
        or (admin_sum->>'running_count')::int <> (seller_dash->>'running_count')::int then
        raise exception 'B05/R11 seller and admin counts disagree: seller=% admin=%', seller_dash, admin_sum;
      end if;
    end $$;
    commit;
  `);
  console.log('PASS (B05/R11): 65 available credits + 70 expired + older valid transfer behind 65 closed campaigns all aggregated accurately and match across seller & admin.');
  const expired = sql(`select id from private.featured_campaigns where listing_id='${l3}' and close_reason='expired' limit 1`).match(uuidRe)[0];
  sql(`
    begin;
    update private.featured_campaigns set starts_at=now()-interval '4 days' where id='${expired}';
    insert into private.featured_protected_intervals values ('${expired}',tstzrange(now()-interval '9 hours',now()-interval '6 hours'));
    ${adminAuth}
    do $$
    declare local_now timestamp := now() at time zone 'Africa/Cairo';
    begin
      begin
        perform public.admin_featured_recover('${expired}',local_now-interval '8 hours',1,'auto','Already protected','incident-one',true);
        raise exception 'protected time paid twice';
      exception when sqlstate 'PT409' then null;
      end;
      perform public.admin_featured_recover('${expired}',local_now-interval '12 hours',1,'incident','Service failure','incident-two',true);
      begin
        perform public.admin_featured_recover('${expired}',local_now-interval '14 hours',1,'another','Repeated remedy','incident-three',true);
        raise exception 'repeat replacement accepted';
      exception when sqlstate 'PT409' then null;
      end;
    end $$;
    reset role;
    do $$ begin
      if (select count(*) from private.featured_credits where source='replacement' and duration_hours=72)<>1
         or (select state from private.featured_campaigns where id='${expired}')<>'closed' then
        raise exception 'wrong remedy or expired campaign reopened';
      end if;
    end $$;
    rollback;
  `);
  console.log('PASS B10: excluded protected hours, one replacement and no revival.');
  sql(`update private.featured_campaigns set starts_at=now()-interval '4 days' where id='${expired}';`);
  const compensate = (ref, key) => `${adminAuth} select public.admin_featured_recover(
    '${expired}',(now() at time zone 'Africa/Cairo')-interval '12 hours',1,'${ref}','Verified delivery failure','${key}',true);`;
  await runLockRace('B10 duplicate replacement across independent requests',
    compensate('first-incident','first-request'), compensate('second-incident','second-request'), 'PT409');
  assert.match(sql("select count(*) from private.featured_credits where source='replacement'"), /^\s*1\s*$/m);
  sql(`begin; ${adminAuth}
    do $$
    declare old_revision bigint;
    begin
      perform public.admin_featured_set_enabled(false,'First outage');
      old_revision := (public.admin_featured_state()->>'runtime_revision')::bigint;
      perform public.admin_featured_set_enabled(true,'First recovery',old_revision);
      perform public.admin_featured_set_enabled(false,'Unrelated outage');
      begin
        perform public.admin_featured_set_enabled(true,'Stale browser',old_revision);
        raise exception 'A stale admin page resumed a different outage';
      exception when sqlstate 'PT409' then null;
      end;
      if (public.admin_featured_state()->>'runtime_enabled')::boolean then raise exception 'Delivery unexpectedly enabled'; end if;
    end $$;
    rollback;`);
  console.log('PASS: stale resume cannot override a subsequent shutdown.');
} finally {
  if (created) {
    docker(['exec', container, 'dropdb', '--force', '-U', 'postgres', database]);
  }
  if (createdRoles.size > 0) {
    const dropSql = [...createdRoles].map((r) => `drop role if exists ${r};`).join(' ');
    docker(['exec', '-i', container, 'psql', '-X', '-U', 'postgres', '-d', 'postgres'], dropSql);
  }
  console.log(`Cleaned up ONLY disposable database ${database} and ${createdRoles.size} run-scoped roles; shared cluster roles and Studio database untouched.`);
}
