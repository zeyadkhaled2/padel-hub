import { spawn, spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

// Disposable Postgres 17 concurrency race test for Community & Rewards V1.
// Verifies atomic locking under simultaneous requests for:
//   1. Concurrent 150-pt idea rewards on the same idea
//   2. Concurrent weekly share claims (copy_link + share_profile)
//   3. Concurrent 500-pt custom avatar unlocks
//   4. Concurrent 1,000-pt 72h boost redemptions competing for a 1,000-pt balance
const container = "supabase_db_padelhub-local";
const runTag = randomBytes(4).toString("hex");
const database = `padelhub_cr_race_${runTag}`;
const root = fileURLToPath(new URL("../supabase/", import.meta.url));
let created = false;

function scopeRoles(input) {
  return input.replace(/\b(padelhub_[a-z0-9_]+)\b/g, `$1_${runTag}`);
}

function docker(args, input) {
  const result = spawnSync("docker", args, {
    input,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw new Error(result.error?.message || result.stderr || `Docker exited ${result.status}`);
  }
  return result.stdout;
}

function sql(input) {
  return docker(
    ["exec", "-i", container, "psql", "-X", "-Atq", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", database],
    input,
  );
}

function startSession(appName) {
  const child = spawn("docker", [
    "exec", "-i", container, "psql", "-X", "-Atq", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", database,
  ]);
  const state = { child, stdout: "", stderr: "" };
  child.stdout.on("data", (d) => { state.stdout += d.toString(); });
  child.stderr.on("data", (d) => { state.stderr += d.toString(); });
  state.done = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout: state.stdout, stderr: state.stderr }));
  });
  child.stdin.write(
    `\\set VERBOSITY sqlstate\nset application_name='${appName}'; set statement_timeout='12s'; set idle_in_transaction_session_timeout='15s';\n`,
  );
  return state;
}

async function runLockRace(name, firstSql, secondSql, checkSecond) {
  const firstApp = `cr_race_${runTag}_1_${name}`;
  const secondApp = `cr_race_${runTag}_2_${name}`;
  const first = startSession(firstApp);
  let second;
  try {
    first.child.stdin.write(`begin;\n${firstSql}\nselect 'LOCK_HELD';\n`);
    for (let i = 0; !first.stdout.includes("LOCK_HELD"); i++) {
      if (i >= 100 || first.child.exitCode !== null) {
        throw new Error(`[${name}] First session failed: ${first.stderr}`);
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    second = startSession(secondApp);
    second.child.stdin.end(`begin;\n${secondSql}\ncommit;\n`);
    let waited = false;
    for (let i = 0; i < 40; i++) {
      const cnt = sql(
        `select count(*) from pg_stat_activity where datname=current_database() and application_name='${secondApp}' and wait_event_type='Lock';`,
      ).trim();
      if (cnt === "1") { waited = true; break; }
      if (second.child.exitCode !== null) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    if (!waited) throw new Error(`[${name}] Second session did not block on DB lock.`);
    first.child.stdin.end("commit;\n");
    const [r1, r2] = await Promise.all([first.done, second.done]);
    if (r1.code !== 0) throw new Error(`[${name}] Winner failed (${r1.code}): ${r1.stderr}`);
    checkSecond(r2);
    console.log(`PASS race: ${name}`);
  } finally {
    for (const s of [first, second].filter(Boolean)) {
      if (!s.child.stdin.destroyed) s.child.stdin.end("rollback;\n");
    }
    await Promise.all([first.done, second?.done].filter(Boolean));
  }
}

try {
  docker(["exec", container, "createdb", "-U", "postgres", database]);
  created = true;
  const authSchema = docker([
    "exec", container, "pg_dump", "-U", "postgres", "-d", "postgres",
    "--schema-only", "--schema=auth", "--no-owner", "--no-privileges",
  ]).replace(/^CREATE POLICY (?:profile_writer_identity|listing_writer_identity|review_writer_identity) ON auth\.users\b[\s\S]*?;\r?\n/gm, "");
  sql(scopeRoles(authSchema));

  const migrations = readdirSync(join(root, "migrations")).filter((f) => f.endsWith(".sql")).sort();
  for (const m of migrations) {
    sql(scopeRoles(readFileSync(join(root, "migrations", m), "utf8")));
  }
  sql(scopeRoles(readFileSync(join(root, "tests", "listing-fixtures.sql"), "utf8")));

  const u1 = "11111111-aaaa-4aaa-8aaa-111111111111";
  const u2 = "22222222-bbbb-4bbb-8bbb-222222222222";
  const userAuth = `set local role authenticated; set local request.jwt.claims = '{"sub":"${u1}","role":"authenticated","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';`;
  const adminAuth = `set local role authenticated; set local request.jwt.claims = '{"sub":"${u2}","role":"authenticated","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000002","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';`;

  sql(`
    insert into auth.users(id, email_confirmed_at) values ('${u1}', now()), ('${u2}', now());
    insert into private.admin_roles(user_id, role) values ('${u2}', 'admin');
    update public.platform_settings set individual_active_pending_limit = 50, business_active_pending_limit = 50;
  `);

  sql(`
    begin;
    ${userAuth}
    select public.create_seller_profile('race_player', 'Race Player', 'cairo', 'individual');
    select public.update_seller_profile(1, '{"is_public":true}');
    select public.update_my_contact(2, 1, '+201000000099', true);
    commit;
  `);

  // Create & approve 6 listings owned by u1, and enable Featured runtime.
  sql(`
    create table public._race_listings (seq int primary key, id uuid not null);
    grant select on public._race_listings to authenticated;
    insert into public._race_listings(seq, id)
    select g, test_fixtures.listing('${u1}'::uuid, 'pending') from generate_series(1, 6) g;
  `);
  sql(`
    begin;
    ${adminAuth}
    do $$
    declare item record; snap jsonb;
    begin
      for item in select id from public._race_listings order by seq loop
        snap := public.admin_get_listing_review(item.id);
        perform public.admin_approve_listing(
          item.id,
          (snap->'listing'->>'version')::integer,
          (snap->'listing'->>'content_version')::integer,
          (snap->'profile'->>'version')::integer,
          snap->'media_manifest'
        );
      end loop;
      perform public.admin_featured_set_enabled(true, 'Enable Featured for race test');
    end $$;
    commit;
  `);

  const listing1 = sql(`select id from public._race_listings where seq = 1;`).trim();
  const listing2 = sql(`select id from public._race_listings where seq = 2;`).trim();

  // Create & publish 1 idea for race 1.
  const ideaId = sql(`
    begin;
    ${userAuth}
    select (public.submit_community_idea('Add verified club dropoff zones in New Cairo', false, false)->>'id');
    commit;
  `).trim();
  sql(`begin; ${adminAuth} select public.admin_moderate_community_idea('${ideaId}'::uuid, 'publish', null); commit;`);

  // Race 1: Concurrent 150-pt idea reward on the same idea.
  await runLockRace(
    "concurrent_idea_reward",
    `${adminAuth}\nselect public.admin_award_idea_reward('${ideaId}'::uuid, 'First admin click');`,
    `${adminAuth}\nselect public.admin_award_idea_reward('${ideaId}'::uuid, 'Second simultaneous click');`,
    (r2) => {
      if (r2.code === 0 || !r2.stderr.includes("PT409")) {
        throw new Error(`Expected PT409 on duplicate concurrent idea reward, got code=${r2.code} err=${r2.stderr}`);
      }
    },
  );
  const balAfterIdea = sql(`select spendable_balance from private.reward_accounts where user_id='${u1}';`).trim();
  if (balAfterIdea !== "150") throw new Error(`Expected balance 150 after idea race, got ${balAfterIdea}`);

  // Race 2: Concurrent weekly share claims (copy_link vs share_profile).
  await runLockRace(
    "concurrent_weekly_share",
    `${userAuth}\nselect public.claim_weekly_share_reward('copy_link');`,
    `${userAuth}\nselect public.claim_weekly_share_reward('share_profile');`,
    (r2) => {
      if (r2.code !== 0 || !r2.stdout.includes('"already_collected": true')) {
        throw new Error(`Expected already_collected=true on second share race, got code=${r2.code} out=${r2.stdout} err=${r2.stderr}`);
      }
    },
  );
  const balAfterShare = sql(`select spendable_balance from private.reward_accounts where user_id='${u1}';`).trim();
  if (balAfterShare !== "200") throw new Error(`Expected balance 200 after share race, got ${balAfterShare}`);

  // Credit +1300 via admin adjustment -> total 1500 (500 avatar + 1000 boost).
  const pubId = sql(`select public_id from public.seller_profiles where user_id='${u1}';`).trim();
  sql(`begin; ${adminAuth} select public.admin_adjust_reward_points('${pubId}'::uuid, 1300, 'Race balance top-up', 'race-topup-1'); commit;`);

  // Race 3: Concurrent 500-pt custom avatar unlock (only ONE 500-pt charge!).
  await runLockRace(
    "concurrent_avatar_unlock",
    `${userAuth}\nselect public.unlock_custom_avatar('avatar-race-k1');`,
    `${userAuth}\nselect public.unlock_custom_avatar('avatar-race-k2');`,
    (r2) => {
      if (r2.code !== 0 || !r2.stdout.includes('"already_unlocked": true')) {
        throw new Error(`Expected already_unlocked=true on second avatar race, got code=${r2.code} out=${r2.stdout} err=${r2.stderr}`);
      }
    },
  );
  const balAfterAvatar = sql(`select spendable_balance from private.reward_accounts where user_id='${u1}';`).trim();
  if (balAfterAvatar !== "1000") throw new Error(`Expected balance 1000 after avatar race, got ${balAfterAvatar}`);

  // Race 4: Concurrent 1,000-pt boost redemptions on two DIFFERENT owned ads with only 1,000 pts!
  await runLockRace(
    "concurrent_boost_redemptions",
    `${userAuth}\nselect public.redeem_reward_boost('${listing1}'::uuid, 'boost-race-k1');`,
    `${userAuth}\nselect public.redeem_reward_boost('${listing2}'::uuid, 'boost-race-k2');`,
    (r2) => {
      if (r2.code === 0 || !r2.stderr.includes("PT409")) {
        throw new Error(`Expected PT409 insufficient points on second boost race, got code=${r2.code} err=${r2.stderr}`);
      }
    },
  );
  const finalState = sql(`select spendable_balance || ':' || lifetime_earned from private.reward_accounts where user_id='${u1}';`).trim();
  if (finalState !== "0:1500") throw new Error(`Expected final 0:1500, got ${finalState}`);

  // Race 5 (M3): Simultaneous duplicate admin adjustments with SAME idempotency_key -> exactly ONE ledger entry!
  await runLockRace(
    "concurrent_admin_adjustment_replay",
    `${adminAuth}\nselect public.admin_adjust_reward_points('${pubId}'::uuid, 120, 'Concurrent adjustment replay test', 'race-adj-idem-1');`,
    `${adminAuth}\nselect public.admin_adjust_reward_points('${pubId}'::uuid, 120, 'Concurrent adjustment replay test', 'race-adj-idem-1');`,
    (r2) => {
      if (r2.code !== 0 || !r2.stdout.includes('"idempotent_replay": true')) {
        throw new Error(`Expected idempotent_replay=true on duplicate admin adjustment race, got code=${r2.code} out=${r2.stdout} err=${r2.stderr}`);
      }
    },
  );
  const adjCount = sql(`select count(*) from private.reward_ledger where user_id='${u1}' and entry_type='admin_adjustment' and reason='Concurrent adjustment replay test';`).trim();
  if (adjCount !== "1") throw new Error(`Expected 1 ledger entry for duplicate admin adjustment race, got ${adjCount}`);

  // Race 6 (M3 conflict): Simultaneous admin adjustment reusing SAME idempotency_key with DIFFERENT delta -> PT409!
  await runLockRace(
    "concurrent_admin_adjustment_conflict",
    `${adminAuth}\nselect public.admin_adjust_reward_points('${pubId}'::uuid, 50, 'First conflict test', 'race-adj-conflict-1');`,
    `${adminAuth}\nselect public.admin_adjust_reward_points('${pubId}'::uuid, 90, 'First conflict test', 'race-adj-conflict-1');`,
    (r2) => {
      if (r2.code === 0 || !r2.stderr.includes("PT409")) {
        throw new Error(`Expected PT409 on conflicting admin adjustment race, got code=${r2.code} err=${r2.stderr}`);
      }
    },
  );
  const finalWithAdj = sql(`select spendable_balance || ':' || lifetime_earned from private.reward_accounts where user_id='${u1}';`).trim();
  if (finalWithAdj !== "170:1670") throw new Error(`Expected final 170:1670 after admin adjustment races, got ${finalWithAdj}`);

  // Race 7: Simultaneous explicit claim_welcome_gift() calls across two tabs -> exactly ONE 250-pt grant!
  sql(`begin; ${adminAuth} select public.admin_set_rewards_welcome_grant(true, 'Enable welcome gift for concurrency race'); commit;`);
  await runLockRace(
    "concurrent_welcome_gift_claim",
    `${userAuth}\nselect public.claim_welcome_gift();`,
    `${userAuth}\nselect public.claim_welcome_gift();`,
    (r2) => {
      if (r2.code !== 0 || !r2.stdout.includes('"already_claimed": true')) {
        throw new Error(`Expected already_claimed=true on second welcome claim race, got code=${r2.code} out=${r2.stdout} err=${r2.stderr}`);
      }
    },
  );
  const welcomeCount = sql(`select count(*) from private.reward_ledger where user_id='${u1}' and entry_type='welcome_grant';`).trim();
  if (welcomeCount !== "1") throw new Error(`Expected exactly 1 welcome_grant ledger entry, got ${welcomeCount}`);
  const finalAfterWelcome = sql(`select spendable_balance || ':' || lifetime_earned from private.reward_accounts where user_id='${u1}';`).trim();
  if (finalAfterWelcome !== "420:1920") throw new Error(`Expected final 420:1920 after welcome race, got ${finalAfterWelcome}`);

  console.log("ALL 7 CONCURRENCY RACE TESTS PASSED (final spendable=420, lifetime=1920).");
} finally {
  if (created) {
    try {
      docker(["exec", container, "psql", "-U", "postgres", "-c", `drop database if exists "${database}" with (force);`]);
    } catch {
      // ignore cleanup error
    }
  }
}
