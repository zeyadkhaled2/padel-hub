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

  // Seed fixtures: Personal U1 with 6 active visible listings + Admin U2 + 1 public idea.
  const u1 = "11111111-aaaa-4aaa-8aaa-111111111111";
  const u2 = "22222222-bbbb-4bbb-8bbb-222222222222";
  sql(`
    insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    values
      ('${u1}', 'u1@race.local', now(), '{}'::jsonb, '{}'::jsonb, 'authenticated', 'authenticated'),
      ('${u2}', 'u2@race.local', now(), '{}'::jsonb, '{}'::jsonb, 'authenticated', 'authenticated');
    insert into private.admin_roles (user_id, role) values ('${u2}', 'admin');
    insert into public.seller_profiles (user_id, username, display_name, account_type, governorate_slug, is_public, public_contact_consent, public_contact_consented_at, account_status)
    values ('${u1}', 'race_player', 'Race Player', 'individual', 'cairo', true, true, now(), 'active');
    insert into private.seller_contacts (user_id, whatsapp_e164) values ('${u1}', '+201000000099');

    do $$
    declare idx int; l_id uuid; m_id uuid; att uuid; h text := repeat('f', 64); man jsonb;
    begin
      for idx in 1..6 loop
        l_id := ('aaaa0000-0000-4000-8000-00000000000' || idx::text)::uuid;
        m_id := ('bbbb0000-0000-4000-8000-00000000000' || idx::text)::uuid;
        att  := ('cccc0000-0000-4000-8000-00000000000' || idx::text)::uuid;
        man := jsonb_build_object(
          'thumb', jsonb_build_object('key', 'processed/' || m_id || '/' || att || '/thumb.webp', 'sha256', h, 'bytes', 1000),
          'card',  jsonb_build_object('key', 'processed/' || m_id || '/' || att || '/card.webp',  'sha256', h, 'bytes', 2000),
          'full',  jsonb_build_object('key', 'processed/' || m_id || '/' || att || '/full.webp',  'sha256', h, 'bytes', 3000)
        );
        insert into public.media_assets (id, owner_id, purpose, status, private_storage_path, input_mime_type, byte_size, width_px, height_px, exif_stripped, ready_attempt_id, ready_manifest, content_sha256)
        values (m_id, '${u1}', 'listing_photo', 'ready', man->'full'->>'key', 'image/webp', 3000, 800, 800, true, att, man, h);
        insert into public.listings (id, seller_id, category, status, title, brand_slug, model, description, governorate_slug, condition, condition_disclosure, offer_type, price_egp, racket_damage_repair_disclosure, version, content_version, last_approved_content_version, published_at)
        values (l_id, '${u1}', 'rackets', 'active', 'Race Racket ' || idx, 'bullpadel', 'Hack ' || idx, 'Race fixture listing description.', 'cairo', 'used', 'Clean', 'sale', 5000, 'None', 1, 1, 1, now() - interval '1 day');
        insert into public.listing_media (listing_id, owner_id, media_id, sort_order) values (l_id, '${u1}', m_id, 0);
        insert into private.listing_moderation_state (listing_id, last_decision, reviewed_content_version, reviewed_media_manifest, reviewer_id, decided_at)
        values (l_id, 'approved', 1, private.review_media_manifest(l_id), '${u2}', now());
      end loop;
    end $$;
  `);

  const userAuth = `set local role authenticated; select set_config('request.jwt.claims', json_build_object('sub','${u1}','role','authenticated','aal','aal1','email_verified',true)::text, true);`;
  const adminAuth = `set local role authenticated; select set_config('request.jwt.claims', json_build_object('sub','${u2}','role','authenticated','aal','aal2','email_verified',true)::text, true);`;

  // Create & publish 1 idea for race 1.
  const ideaId = sql(`
    ${userAuth}
    select (public.submit_community_idea('Add verified club dropoff zones in New Cairo', false, false)->>'id');
  `).trim();
  sql(`${adminAuth} select public.admin_moderate_community_idea('${ideaId}'::uuid, 'publish', null);`);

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
  sql(`${adminAuth} select public.admin_adjust_reward_points('${pubId}'::uuid, 1300, 'Race balance top-up', 'race-topup-1');`);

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
    `${userAuth}\nselect public.redeem_reward_boost('aaaa0000-0000-4000-8000-000000000001'::uuid, 'boost-race-k1');`,
    `${userAuth}\nselect public.redeem_reward_boost('aaaa0000-0000-4000-8000-000000000002'::uuid, 'boost-race-k2');`,
    (r2) => {
      if (r2.code === 0 || !r2.stderr.includes("PT409")) {
        throw new Error(`Expected PT409 insufficient points on second boost race, got code=${r2.code} err=${r2.stderr}`);
      }
    },
  );
  const finalState = sql(`select spendable_balance || ':' || lifetime_earned from private.reward_accounts where user_id='${u1}';`).trim();
  if (finalState !== "0:1500") throw new Error(`Expected final 0:1500, got ${finalState}`);

  console.log("ALL 4 CONCURRENCY RACE TESTS PASSED (final spendable=0, lifetime=1500).");
} finally {
  if (created) {
    try {
      docker(["exec", container, "psql", "-U", "postgres", "-c", `drop database if exists "${database}" with (force);`]);
    } catch {
      // ignore cleanup error
    }
  }
}
