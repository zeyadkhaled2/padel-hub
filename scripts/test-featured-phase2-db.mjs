import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

// Disposable local Docker Postgres runner for Featured Ads Phase 1 + Phase 2 + real multi-session lock races.
// Uses unique run-scoped roles (padelhub_*_<runTag>) so parallel runs and shared clusters are never mutated.
const container = 'supabase_db_padelhub-local';
const runTag = randomBytes(4).toString('hex');
const database = `padelhub_feat2_${runTag}`;
const root = join(process.cwd(), 'supabase');
let created = false;

function scopeRoles(input) {
  return input.replace(/\b(padelhub_[a-z0-9_]+)\b/g, `$1_${runTag}`);
}

function docker(args, input) {
  const result = spawnSync('docker', args, {
    input,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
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

async function runLockRace(label, firstSql, secondSql, expectedSqlState) {
  const firstApp = `feat2_${runTag}_first`;
  const secondApp = `feat2_${runTag}_second`;
  const first = session(firstApp);
  let second;
  try {
    first.child.stdin.write(`begin;\n${firstSql}\nselect 'LOCK_HELD';\n`);
    for (let i = 0; !first.stdout.includes('LOCK_HELD'); i++) {
      if (i >= 100 || first.child.exitCode !== null) {
        throw new Error(`${label} first session failed: ${first.stderr}`);
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    second = session(secondApp);
    second.child.stdin.end(`begin;\n${secondSql}\ncommit;\n`);
    let blocked = false;
    for (let i = 0; i < 40; i++) {
      const waiting = sql(
        `select count(*) from pg_stat_activity where datname=current_database() and application_name='${secondApp}' and wait_event_type='Lock';`,
      );
      if (/\b1\b/.test(waiting)) {
        blocked = true;
        break;
      }
      if (second.child.exitCode !== null) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    if (!blocked) {
      throw new Error(`${label}: contender did not wait on a Postgres lock`);
    }
    first.child.stdin.end('commit;\n');
    const [winner, loser] = await Promise.all([first.done, second.done]);
    if (winner.code !== 0) {
      throw new Error(`${label}: winner failed (${winner.code}): ${winner.stderr}`);
    }
    if (loser.code === 0 || !loser.stderr.includes(expectedSqlState)) {
      throw new Error(`${label}: expected loser ${expectedSqlState}, got code=${loser.code} stderr=${loser.stderr}`);
    }
    console.log(`PASS: concurrent race — ${label} (contender blocked on lock, rejected with ${expectedSqlState})`);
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
  sql(scopeRoles(authSchema));

  const migrations = readdirSync(join(root, 'migrations'))
    .filter((name) => name.endsWith('.sql'))
    .sort();
  for (const name of migrations) {
    try {
      sql(scopeRoles(readFileSync(join(root, 'migrations', name), 'utf8')));
    } catch (err) {
      throw new Error(`Migration ${name} failed: ${err.message}`);
    }
  }
  console.log(`PASS: applied all ${migrations.length} migrations cleanly to disposable Postgres database (${database}).`);

  if (process.env.TEST_FORCE_FAIL === '1') {
    throw new Error('Intentional forced failure for A01 cleanup verification');
  }

  // 1. Run full marketplace.test.sql (Phase 1 + Phase 2 SQL assertions).
  sql(scopeRoles(readFileSync(join(root, 'tests', 'listing-fixtures.sql'), 'utf8')));
  const mpOut = sql(scopeRoles(readFileSync(join(root, 'tests', 'marketplace.test.sql'), 'utf8')));
  const passed = [...mpOut.matchAll(/^\s*ok \d+\b/gm)].length;
  const failed = [...mpOut.matchAll(/^\s*not ok \d+\b/gm)].length;
  const planned = Number(mpOut.match(/^\s*1\.\.(\d+)/m)?.[1]);
  if (failed || !planned || passed !== planned || !mpOut.includes('ROLLBACK')) {
    console.error(mpOut);
    throw new Error(`marketplace.test.sql failed: ${passed}/${planned} passed, ${failed} failed`);
  }
  console.log(`PASS: marketplace.test.sql: ${passed}/${planned} pgTAP assertions + Phase 1 & Phase 2 lifecycle blocks passed.`);

  // 2. Seed persistent fixture inside the disposable DB for real multi-session concurrent lock races.
  sql(`
    begin;
    insert into auth.users(id, email, email_confirmed_at, raw_app_meta_data, aud, role) values
      ('11111111-1111-4111-8111-111111111111','shop@test.local',now(),'{}','authenticated','authenticated'),
      ('99999999-9999-4999-8999-999999999999','admin@test.local',now(),'{"role":"admin"}','authenticated','authenticated');
    insert into private.admin_roles(user_id, role)
      values ('99999999-9999-4999-8999-999999999999','admin');

    set local role authenticated;
    set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';
    select public.create_seller_profile('shop_race','Shop Race','cairo','business');
    select public.update_seller_profile(1,'{"is_public":true}');
    select public.update_my_contact(2,1,'+201000000001',true);
    reset role;

    -- Create 8 active visible listings via official test_fixtures.listing + admin approval so inventory floor (>=6) is met.
    create table public._race_listings(idx int primary key, id uuid not null);
    grant select on public._race_listings to authenticated;
    do $$
    declare
      i int;
      lid uuid;
    begin
      for i in 1..8 loop
        lid := test_fixtures.listing('11111111-1111-4111-8111-111111111111', 'pending');
        insert into public._race_listings(idx, id) values (i, lid);
      end loop;
    end $$;

    set local role authenticated;
    set local request.jwt.claims='{"sub":"99999999-9999-4999-8999-999999999999","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000099","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
    do $$
    declare
      item record;
      snap jsonb;
    begin
      for item in select id from public._race_listings order by idx loop
        snap := public.admin_get_listing_review(item.id);
        perform public.admin_approve_listing(item.id, 1, 1, 3, snap->'media_manifest');
      end loop;
      perform public.admin_featured_set_enabled(true, 'Enable Featured for phase2 race fixture');
    end $$;
    reset role;

    -- Grant 3 credits to the business account.
    insert into private.featured_credits(id, owner_user_id, source, duration_hours, issued_by, issue_reason) values
      ('c0000000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','standalone',72,'99999999-9999-4999-8999-999999999999','Race credit 1'),
      ('c0000000-0000-4000-8000-000000000002','11111111-1111-4111-8111-111111111111','standalone',72,'99999999-9999-4999-8999-999999999999','Race credit 2'),
      ('c0000000-0000-4000-8000-000000000003','11111111-1111-4111-8111-111111111111','standalone',168,'99999999-9999-4999-8999-999999999999','Race credit 3');
    commit;
  `);

  const listingIds = [...sql('select id from public._race_listings order by idx;').matchAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g)].map((m) => m[0]);
  if (listingIds.length < 6) throw new Error(`Expected 8 race listings, got ${listingIds.length}`);
  const [l1, l2, l3, l4, l5] = listingIds;

  const sellerAuth = `
    set local role authenticated;
    set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';
  `;

  // Race 1: Two concurrent sessions try to redeem the SAME credit on two different listings.
  await runLockRace(
    'same credit redeemed concurrently on 2 listings',
    `${sellerAuth} select public.redeem_featured_credit('${l1}','c0000000-0000-4000-8000-000000000001','race-same-credit-1');`,
    `${sellerAuth} select public.redeem_featured_credit('${l2}','c0000000-0000-4000-8000-000000000001','race-same-credit-2');`,
    'PT409',
  );

  // Race 2: Two concurrent sessions try to redeem TWO DIFFERENT credits onto the SAME listing.
  await runLockRace(
    'two different credits redeemed concurrently onto same listing',
    `${sellerAuth} select public.redeem_featured_credit('${l3}','c0000000-0000-4000-8000-000000000002','race-same-listing-1');`,
    `${sellerAuth} select public.redeem_featured_credit('${l3}','c0000000-0000-4000-8000-000000000003','race-same-listing-2');`,
    'PT409',
  );

  // Verify credit 3 was NOT consumed by the losing concurrent attempt!
  const c3Status = sql("select status from private.featured_credits where id='c0000000-0000-4000-8000-000000000003';").trim();
  if (!c3Status.includes('available')) {
    throw new Error(`Expected losing credit 3 to remain available, got: ${c3Status}`);
  }
  console.log('PASS: losing concurrent redemption left credit 3 untouched (status=available).');

  // Race 3: Mark listing 1 sold, then two concurrent sessions try to transfer its campaign to two different destinations.
  const srcCampId = sql(`
    update public.listings set status='sold' where id='${l1}';
    select id from private.featured_campaigns where listing_id='${l1}' limit 1;
  `).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/)?.[0];
  if (!srcCampId) throw new Error('Could not resolve sold source campaign id');

  await runLockRace(
    'one-time transfer raced concurrently to 2 destinations',
    `${sellerAuth} select public.transfer_featured_campaign('${srcCampId}','${l4}','race-transfer-1');`,
    `${sellerAuth} select public.transfer_featured_campaign('${srcCampId}','${l5}','race-transfer-2');`,
    'PT409',
  );

  const transferCount = sql(
    `select count(*) from private.featured_campaigns where transferred_from_campaign_id='${srcCampId}';`,
  );
  if (!/\b1\b/.test(transferCount)) {
    throw new Error(`Expected exactly 1 transferred destination campaign, got: ${transferCount}`);
  }
  console.log('PASS: exactly one destination campaign created under concurrent transfer race.');
} finally {
  if (created && /^padelhub_feat2_[0-9a-f]{8}$/.test(database)) {
    docker(['exec', container, 'dropdb', '--force', '-U', 'postgres', database]);
  }
  // Drop ONLY roles created by this specific run (never pre-existing or parallel-run roles).
  docker(
    ['exec', '-i', container, 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'],
    `do $$ declare r record; begin
       for r in select rolname from pg_roles where rolname like 'padelhub\\_%\\_${runTag}' escape '\\' loop
         execute format('drop role if exists %I', r.rolname);
       end loop;
     end $$;`,
  );
  console.log(`Cleaned up disposable database (${database}) and run-scoped roles (*_${runTag}); shared cluster roles untouched.`);
}
