import { spawn, spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

// Never reset postgres or connect to a hosted URL. No host port is needed.
// Uses unique run-scoped roles (padelhub_*_<runTag>) so shared cluster roles are never mutated.
const container = "supabase_db_padelhub-local";
const runTag = randomBytes(4).toString("hex");
const database = `padelhub_test_${runTag}`;
const root = fileURLToPath(new URL("../", import.meta.url));
let created = false;

function scopeRoles(input) {
  return input.replace(/\b(padelhub_[a-z0-9_]+)\b/g, `$1_${runTag}`);
}

function docker(args, input) {
  const result = spawnSync("docker", args, {
    input, encoding: "utf8", maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    const failures = result.stdout?.match(/^\s*(?:not ok|# Failed test|# +caught:|# +wanted:).*$/gm);
    if (failures) console.error(failures.join("\n"));
    throw new Error(result.error?.message || result.stderr || `Docker exited ${result.status}`);
  }
  return result.stdout;
}

function sql(input) {
  return docker([
    "exec", "-i", container, "psql", "-X", "-v", "ON_ERROR_STOP=1",
    "-U", "postgres", "-d", database,
  ], input);
}

function session(applicationName) {
  const child = spawn("docker", ["exec", "-i", container, "psql", "-X", "-Atq", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", database]);
  const state = { child, stdout: "", stderr: "" };
  child.stdout.on("data", (data) => { state.stdout += data.toString(); });
  child.stderr.on("data", (data) => { state.stderr += data.toString(); });
  state.done = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout: state.stdout, stderr: state.stderr }));
  });
  child.stdin.write(`\\set VERBOSITY sqlstate\nset application_name='${applicationName}'; set statement_timeout='12s'; set idle_in_transaction_session_timeout='15s';\n`);
  return state;
}

async function concurrentRace(firstSql, secondSql, expectedState) {
  const firstApp = `padelhub_race_${runTag}_first`;
  const secondApp = `padelhub_race_${runTag}_second`;
  const first = session(firstApp);
  let second;
  try {
    first.child.stdin.write(`${firstSql}\nselect 'CLAIM_HELD';\n`);
    for (let i = 0; !first.stdout.includes("CLAIM_HELD"); i++) {
      if (i >= 100 || first.child.exitCode !== null) throw new Error(`First race session failed: ${first.stderr}`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    second = session(secondApp);
    second.child.stdin.end(`${secondSql}\ncommit;\n`);
    let blocked = false;
    for (let i = 0; i < 30; i++) {
      const result = sql(`select count(*) from pg_stat_activity where datname=current_database() and application_name='${secondApp}' and wait_event_type='Lock';`);
      if (/\b1\b/.test(result)) { blocked = true; break; }
      if (second.child.exitCode !== null) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (!blocked) throw new Error("Concurrent contender did not demonstrably wait on a database lock.");
    first.child.stdin.end("commit;\n");
    const [winner, loser] = await Promise.all([first.done, second.done]);
    if (winner.code !== 0 || (expectedState === null ? loser.code !== 0 : loser.code === 0 || !loser.stderr.includes(expectedState))) {
      throw new Error(`Unexpected race result: winner ${winner.code}; loser ${loser.code}: ${loser.stderr}`);
    }
  } finally {
    for (const state of [first, second].filter(Boolean)) {
      if (!state.child.stdin.destroyed) state.child.stdin.end("rollback;\n");
    }
    await Promise.all([first.done, second?.done].filter(Boolean));
  }
}

try {
  // A schema-only copy is owned by the scratch operator. Check the actual vendor
  // schema too, so missing grant authority in Studio cannot be masked by it.
  docker(["exec", "-i", container, "psql", "-X", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"], `
    do $$ declare capability text; begin
      if to_regprocedure('public.get_my_profile_bundle()') is not null then
        foreach capability in array array['padelhub_profile_writer','padelhub_listing_writer','padelhub_review_writer'] loop
          if exists(select 1 from pg_roles where rolname=capability)
            and not has_schema_privilege(capability,'auth','USAGE') then
            raise exception 'Installed local capability % lacks Auth schema USAGE; see migration 006', capability;
          end if;
        end loop;
      end if;
    end $$;
  `);
  console.log("PASS: installed local writer Auth schema privileges (when present).");
  docker(["exec", container, "createdb", "-U", "postgres", database]);
  created = true;
  // Vendor Auth schema only: no users, sessions, credentials or application data.
  const authSchema = docker([
    "exec", container, "pg_dump", "-U", "postgres", "-d", "postgres",
    "--schema-only", "--schema=auth", "--no-owner", "--no-privileges",
  ]).replace(/^CREATE POLICY (?:profile_writer_identity|listing_writer_identity|review_writer_identity) ON auth\.users\b[\s\S]*?;\r?\n/gm, "");
  // Studio may already have our migrations. Recreate this application-owned
  // Auth policy via migrations, not via the vendor-schema bootstrap dump.
  sql(scopeRoles(authSchema));
  const selected = process.argv.find(arg => arg.startsWith("--sql-only="))?.slice(11);
  const baseline = process.argv.includes("--before-featured");
  if (baseline && !selected) throw new Error("Baseline comparison requires --sql-only=<file>");
  const migrations = readdirSync(join(root, "migrations")).filter((name) =>
    name.endsWith(".sql") && (!baseline || name < "20261215130000")).sort();
  for (const name of migrations) {
    const rawSql = readFileSync(join(root, "migrations", name), "utf8");
    sql(scopeRoles(rawSql));
    console.log(`Applied ${name} to disposable database.`);
  }
  try {
    sql(scopeRoles(readFileSync(join(root, "tests", "listing-fixtures.sql"), "utf8")));
  } catch (e) {
    throw new Error(`listing-fixtures.sql failed: ${e.message}`);
  }
  let total = 0;
  const failedFiles = [];
  const tests = readdirSync(join(root, "tests")).filter(name =>
    name.endsWith(".test.sql") && (!selected || name === selected)).sort();
  if (!tests.length) throw new Error("No matching SQL test");
  for (const test of tests) {
  let output;
  try {
    output = sql(scopeRoles(readFileSync(join(root, "tests", test), "utf8")));
  } catch (e) {
    console.error(`${test} failed: ${e.message}`);
    failedFiles.push(test);
    continue;
  }
  const passed = [...output.matchAll(/^\s*ok \d+\b/gm)].length;
  const failed = [...output.matchAll(/^\s*not ok \d+\b/gm)].length;
  const planned = Number(output.match(/^\s*1\.\.(\d+)/m)?.[1]);
  if (failed || !planned || passed !== planned || !output.includes("ROLLBACK")) {
    console.error(output);
    console.error(`${test} SQL assertions failed: ${passed} passed, ${failed} failed, ${planned} planned.`);
    failedFiles.push(test);
    continue;
  }
  total += passed;
  console.log(`PASS: ${test}: ${passed}/${planned} assertions; fixtures rolled back.`);
  }
  if (failedFiles.length) throw new Error(`Failed tests: ${failedFiles.join(", ")}`);
  if (!selected) {
  console.log(`PASS: ${total} SQL assertions in total.`);
  sql(`insert into auth.users(id,email_confirmed_at) values
    ('aaaaaaaa-1111-4111-8111-111111111111',now()),('bbbbbbbb-2222-4222-8222-222222222222',now());`);
  const asCaller = (id) => `begin; set local role authenticated; set local request.jwt.claims='{"sub":"${id}","role":"authenticated","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';`;
  await concurrentRace(
    `${asCaller("aaaaaaaa-1111-4111-8111-111111111111")} select public.create_seller_profile('Race_Player','Synthetic A','cairo');`,
    `${asCaller("bbbbbbbb-2222-4222-8222-222222222222")} select public.create_seller_profile('race_player','Synthetic B','giza');`,
    "23505",
  );
  console.log("PASS: concurrent case-insensitive claims: observed lock wait, one commit, one conflict (23505).");
  await concurrentRace(
    `${asCaller("aaaaaaaa-1111-4111-8111-111111111111")} select public.update_seller_profile(1,'{"bio":"winner"}');`,
    `${asCaller("aaaaaaaa-1111-4111-8111-111111111111")} select public.update_seller_profile(1,'{"bio":"stale"}');`,
    "PT409",
  );
  console.log("PASS: concurrent profile updates: observed lock wait, one commit, one stale-version rejection (PT409).");
  sql(`do $$ begin
    if (select count(*) from public.seller_profiles)<>1 or
       (select count(*) from public.username_registry where username_lower='race_player' and kind='active_profile')<>1 or
       (select bio from public.seller_profiles limit 1)<>'winner' or
       (select version from public.seller_profiles limit 1)<>2 then raise exception 'race state invalid'; end if;
    end $$;`);
  console.log("PASS: committed race state and deferred constraints verified.");
  // Scratch-only coverage of dormant alias implementation.
  sql(scopeRoles("grant padelhub_profile_writer to postgres; grant execute on function public.rename_seller_username(integer,text) to authenticated; revoke padelhub_profile_writer from postgres;"));
  for (const [version, name] of [[2, "race_alias"], [3, "race_player"], [4, "race_alias"], [5, "race_player"]]) {
    sql(`${asCaller("aaaaaaaa-1111-4111-8111-111111111111")} select public.rename_seller_username(${version},'${name}'); commit;`);
  }
  sql(`do $$ begin
    if (select username from public.seller_profiles limit 1)<>'race_player' or
       (select count(*) from public.username_aliases where is_active)<>1 or
       (select kind from public.username_registry where username_lower='race_alias')<>'alias'
    then raise exception 'repeated alias reclaim state invalid'; end if;
    end $$;`);
  sql(scopeRoles("grant padelhub_profile_writer to postgres; revoke execute on function public.rename_seller_username(integer,text) from authenticated; revoke padelhub_profile_writer from postgres;"));
  console.log("PASS: dormant alias implementation preserves deferred invariants; permission revoked again.");
  for (const [user, username, accountType, cap] of [
    ["cccccccc-3333-4333-8333-333333333333", "race_individual", "individual", 5],
    ["dddddddd-4444-4444-8444-444444444444", "race_business", "business", 20],
  ]) {
    sql(`insert into auth.users(id,email_confirmed_at) values ('${user}',now());`);
    sql(`${asCaller(user)}
      select public.create_seller_profile('${username}','Synthetic race seller','cairo','${accountType}');
      select public.update_seller_profile(1,'{"is_public":true}');
      select public.update_my_contact(2,1,'+201000000003',true); commit;`);
    sql(`begin;
      select test_fixtures.listing('${user}','pending') from generate_series(1,${cap - 1});
      select test_fixtures.listing('${user}','reserved');
      select test_fixtures.listing('${user}','draft') from generate_series(1,2); commit;`);
    const candidates = sql(`select id from public.listings where seller_id='${user}' and status='draft' order by id;`).match(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/g);
    if (candidates?.length !== 2) throw new Error("Missing last-slot draft fixtures");
    for (const isolation of ["repeatable read", "serializable"]) {
      sql(`begin isolation level ${isolation}; set local role authenticated;
        set local request.jwt.claims='{"sub":"${user}","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}';
        do $$ begin
          begin
            perform public.submit_listing('${candidates[0]}',1);
            raise exception 'Fixed-snapshot submission unexpectedly accepted';
          exception when sqlstate '25001' then null;
          end;
        end $$; rollback;`);
    }
    console.log(`PASS: ${accountType} submissions reject fixed-snapshot isolation before mutation.`);
    await concurrentRace(
      `${asCaller(user)} select public.submit_listing('${candidates[0]}',1);`,
      `${asCaller(user)} select public.submit_listing('${candidates[1]}',1);`,
      "54000",
    );
    sql(`do $$ begin
      if (select count(*) from public.listings where seller_id='${user}' and status in ('active','pending'))<>${cap}
        or (select status from public.listings where id='${candidates[0]}')<>'pending'
        or (select version from public.listings where id='${candidates[0]}')<>2
        or (select status from public.listings where id='${candidates[1]}')<>'draft'
        or (select version from public.listings where id='${candidates[1]}')<>1
        then raise exception 'last-slot race violated cap or rollback'; end if;
      end $$;`);
    console.log(`PASS: ${accountType} last-slot submissions: lock wait observed, one commit, one cap conflict; count=${cap}, losing draft unchanged.`);
    await concurrentRace(
      `${asCaller(user)} select public.update_listing_draft('${candidates[1]}',1,'{"title":"Winner edit"}');`,
      `${asCaller(user)} select public.update_listing_draft('${candidates[1]}',1,'{"title":"Stale edit"}');`,
      "PT409",
    );
    console.log(`PASS: ${accountType} concurrent draft edits: lock wait observed, stale write rejected.`);
  }
  const reviewOwner = "eeeeeeee-5555-4555-8555-555555555555";
  const reviewer = "ffffffff-6666-4666-8666-666666666666";
  const asReviewer = () => `begin; set local role authenticated; set local request.jwt.claims='{"sub":"${reviewer}","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000002","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';`;
  sql(`insert into auth.users(id,email_confirmed_at) values ('${reviewOwner}',now()),('${reviewer}',now());
    insert into private.admin_roles(user_id,role) values('${reviewer}','admin');
    create table test_fixtures.reviews(name text primary key,id uuid,snapshot jsonb);
    grant usage on schema test_fixtures to authenticated;
    grant select,update on test_fixtures.reviews to authenticated;`);
  sql(`${asCaller(reviewOwner)}
    select public.create_seller_profile('review_race_owner','Synthetic reviewer race','cairo');
    select public.update_seller_profile(1,'{"is_public":true}');
    select public.update_my_contact(2,1,'+201000000004',true); commit;`);
  for (const name of ["owner_first", "admin_first", "privacy_first", "cap_first", "revocation_first"]) {
    sql(`begin; insert into test_fixtures.reviews(name,id) values('${name}',test_fixtures.listing('${reviewOwner}','pending')); commit;`);
  }
  sql(`${asReviewer()} update test_fixtures.reviews set snapshot=public.admin_get_listing_review(id); commit;`);
  for (const isolation of ["repeatable read", "serializable"]) {
    for (const decision of ["approve", "reject"]) {
      sql(`begin isolation level ${isolation}; set local role authenticated;
        set local request.jwt.claims='{"sub":"${reviewer}","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000002","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
        do $$ begin begin
          perform public.admin_${decision}_listing(
            (select id from test_fixtures.reviews where name='owner_first'),1,1,3,
            (select snapshot->'media_manifest' from test_fixtures.reviews where name='owner_first')${decision === "reject" ? ",'Synthetic reason'" : ""});
          raise exception 'Fixed-snapshot review decision unexpectedly accepted';
        exception when sqlstate '25001' then null; end; end $$; rollback;`);
    }
  }
  console.log("PASS: four fixed-snapshot approve/reject attempts denied before mutation.");
  const reviewId = (name) => `(select id from test_fixtures.reviews where name='${name}')`;
  const approve = (name) => `select public.admin_approve_listing(${reviewId(name)},1,1,3,(select snapshot->'media_manifest' from test_fixtures.reviews where name='${name}'));`;
  await concurrentRace(
    `${asCaller(reviewOwner)} select public.withdraw_listing(${reviewId("owner_first")},1); select public.update_listing_draft(${reviewId("owner_first")},2,'{"title":"Owner changed after review"}');`,
    `${asReviewer()} ${approve("owner_first")}`, "PT409",
  );
  sql(`do $$ begin
    if (select status from public.listings where id=${reviewId("owner_first")})<>'draft'
      or (select content_version from public.listings where id=${reviewId("owner_first")})<>2
      or exists(select 1 from private.listing_moderation_state where listing_id=${reviewId("owner_first")})
    then raise exception 'owner-first review race invalid'; end if;
  end $$;`);
  console.log("PASS: owner withdrawal/edit wins observed lock race; stale approval rejected without snapshot.");
  await concurrentRace(
    `${asReviewer()} ${approve("admin_first")}`,
    `${asCaller(reviewOwner)} select public.withdraw_listing(${reviewId("admin_first")},1);`, "PT409",
  );
  sql(`${asCaller(reviewOwner)} select public.withdraw_listing(${reviewId("admin_first")},2); commit;`);
  sql(`do $$ begin
    if (select status from public.listings where id=${reviewId("admin_first")})<>'draft'
      or (select last_approved_content_version from public.listings where id=${reviewId("admin_first")})<>1
      or (select reviewed_content_version from private.listing_moderation_state where listing_id=${reviewId("admin_first")})<>1
    then raise exception 'admin-first review race invalid'; end if;
  end $$;`);
  console.log("PASS: approval wins observed lock race; stale withdrawal fails, refreshed withdrawal preserves reviewed history.");
  await concurrentRace(
    `${asCaller(reviewOwner)} select public.update_seller_profile(3,'{"is_public":false}');`,
    `${asReviewer()} ${approve("privacy_first")}`, "PT409",
  );
  console.log("PASS: profile privacy change wins observed lock race; stale profile review rejected.");
  sql(`${asCaller(reviewOwner)} select public.update_seller_profile(4,'{"is_public":true}'); commit;`);
  const currentApprove = (name) => approve(name).replace(",1,1,3,", ",1,1,5,");
  await concurrentRace(
    "begin; update public.platform_settings set individual_active_pending_limit=1;",
    `${asReviewer()} ${currentApprove("cap_first")}`, "PT409",
  );
  sql("update public.platform_settings set individual_active_pending_limit=5;");
  console.log("PASS: settings cap cut wins observed lock race; approval recount rejects over-cap state.");
  // Admin B direct removal uses the same profile -> listing -> media lock order.
  for (const name of ["remove_race", "remove_owner_first"]) {
    sql(`begin; insert into test_fixtures.reviews(name,id) values('${name}',test_fixtures.listing('${reviewOwner}','pending')); commit;`);
    sql(`${asReviewer()} update test_fixtures.reviews set snapshot=public.admin_get_listing_review(id) where name='${name}'; ${currentApprove(name)} commit;`);
  }
  const remove = (name) => `select public.admin_remove_listing(${reviewId(name)},2,1,5,(select snapshot->'media_manifest' from test_fixtures.reviews where name='${name}'),'Synthetic race removal');`;
  for (const isolation of ["repeatable read", "serializable"]) {
    sql(`begin isolation level ${isolation}; set local role authenticated;
      set local request.jwt.claims='{"sub":"${reviewer}","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000002","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
      do $$ begin begin perform public.admin_remove_listing(${reviewId('remove_race')},2,1,5,(select snapshot->'media_manifest' from test_fixtures.reviews where name='remove_race'),'Synthetic reason');
      raise exception 'Fixed-snapshot removal unexpectedly accepted'; exception when sqlstate '25001' then null; end; end $$; rollback;`);
  }
  console.log("PASS: two fixed-snapshot removal attempts denied before mutation.");
  await concurrentRace(`${asReviewer()} ${remove('remove_race')}`, `${asReviewer()} ${remove('remove_race')}`, "PT409");
  sql(`do $$ begin if (select count(*) from private.audit_logs where target_id=${reviewId('remove_race')}::text and action='listing.removed')<>1
    or (select status from public.listings where id=${reviewId('remove_race')})<>'removed'
    then raise exception 'removal race audit invalid'; end if; end $$;`);
  console.log("PASS: concurrent removal decisions: observed lock wait, one removal/audit, one stale rejection.");
  await concurrentRace(`${asCaller(reviewOwner)} select public.withdraw_listing(${reviewId('remove_owner_first')},2);`, `${asReviewer()} ${remove('remove_owner_first')}`, "PT409");
  console.log("PASS: owner withdrawal wins observed lock race; stale removal denied.");
  await concurrentRace(
    `begin; update private.admin_roles set revoked_at=now() where user_id='${reviewer}';`,
    `${asReviewer()} ${currentApprove("revocation_first")}`, "42501",
  );
  console.log("PASS: admin-role revocation wins observed lock race; approval denied.");

  // Admin C concurrency & isolation checks: fixed-snapshot rejection + concurrent
  // submissions, approvals, allowance cuts, account-type changes, and seller moderation.
  const sellerRaceOwner = "99999999-7777-4777-8777-777777777777";
  const sellerAdmin = "88888888-8888-4888-8888-888888888888";
  const asSellerAdmin = () => `begin; set local role authenticated; set local request.jwt.claims='{"sub":"${sellerAdmin}","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000008","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';`;
  sql(`insert into auth.users(id,email_confirmed_at) values ('${sellerRaceOwner}',now()),('${sellerAdmin}',now());
    insert into private.admin_roles(user_id,role) values('${sellerAdmin}','admin');`);
  sql(`${asCaller(sellerRaceOwner)}
    select public.create_seller_profile('admin_c_race_owner','Synthetic Admin C race','cairo','business');
    select public.update_seller_profile(1,'{"is_public":true}');
    select public.update_my_contact(2,1,'+201000000088',true); commit;`);
  const sellerPublicId = sql(`select public_id from public.seller_profiles where user_id='${sellerRaceOwner}';`).match(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/)?.[0];
  if (!sellerPublicId) throw new Error("Missing Admin C race seller public_id");

  // Seed 2 pending listings + 2 ready drafts so usage=2.
  sql(`begin;
    insert into test_fixtures.reviews(name,id) values('c_pending_1',test_fixtures.listing('${sellerRaceOwner}','pending'));
    insert into test_fixtures.reviews(name,id) values('c_pending_2',test_fixtures.listing('${sellerRaceOwner}','pending'));
    insert into test_fixtures.reviews(name,id) values('c_draft_1',test_fixtures.listing('${sellerRaceOwner}','draft'));
    insert into test_fixtures.reviews(name,id) values('c_draft_2',test_fixtures.listing('${sellerRaceOwner}','draft'));
    commit;`);
  sql(`${asSellerAdmin()} update test_fixtures.reviews set snapshot=public.admin_get_listing_review(id) where name='c_pending_1'; commit;`);

  // Fixed-snapshot isolation checks for all 3 Admin C mutating RPCs.
  for (const isolation of ["repeatable read", "serializable"]) {
    sql(`begin isolation level ${isolation}; set local role authenticated;
      set local request.jwt.claims='{"sub":"${sellerAdmin}","aal":"aal2","session_id":"00000000-0000-4000-8000-000000000008","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
      do $$ begin
        begin perform public.admin_update_seller_account_type('${sellerPublicId}',3,'individual','iso'); raise exception 'accepted'; exception when sqlstate '25001' then null; end;
        begin perform public.admin_update_seller_listing_limit('${sellerPublicId}',3,4,'iso'); raise exception 'accepted'; exception when sqlstate '25001' then null; end;
        begin perform public.admin_moderate_seller_status('${sellerPublicId}',3,'hidden','iso'); raise exception 'accepted'; exception when sqlstate '25001' then null; end;
      end $$; rollback;`);
  }
  console.log("PASS: Admin C mutation RPCs reject fixed-snapshot isolation before mutation.");

  // Race 1: Admin cuts listing allowance to 2 (v3->v4) while seller concurrently tries to submit 3rd listing -> submit fails 54000.
  await concurrentRace(
    `${asSellerAdmin()} select public.admin_update_seller_listing_limit('${sellerPublicId}',3,2,'Cap at current usage');`,
    `${asCaller(sellerRaceOwner)} select public.submit_listing(${reviewId("c_draft_1")},1);`,
    "54000",
  );
  sql(`do $$ begin
    if (select listing_limit_override from public.seller_profiles where public_id='${sellerPublicId}')<>2
      or (select version from public.seller_profiles where public_id='${sellerPublicId}')<>4
      or (select count(*) from public.listings where seller_id='${sellerRaceOwner}' and status in ('active','pending'))<>2
    then raise exception 'allowance-vs-submit race invalid'; end if;
  end $$;`);
  console.log("PASS: concurrent allowance cap vs listing submission: lock wait observed, submission rejected at new cap.");

  // Race 2: Raise cap to 3 (v4->v5), then seller submits c_draft_1 (usage 2->3) while admin tries to cut allowance back to 2 -> cut fails PT409!
  sql(`${asSellerAdmin()} select public.admin_update_seller_listing_limit('${sellerPublicId}',4,3,'Allow one more'); commit;`);
  await concurrentRace(
    `${asCaller(sellerRaceOwner)} select public.submit_listing(${reviewId("c_draft_1")},1);`,
    `${asSellerAdmin()} select public.admin_update_seller_listing_limit('${sellerPublicId}',5,2,'Late reduction below usage');`,
    "PT409",
  );
  console.log("PASS: concurrent submission wins lock race; allowance reduction below updated usage rejected (PT409).");

  // Race 3: Concurrent allowance/type update vs pending listing approval -> approval rejected on stale profile version (PT409).
  sql(`${asSellerAdmin()} update test_fixtures.reviews set snapshot=public.admin_get_listing_review(id) where name='c_pending_1'; commit;`);
  await concurrentRace(
    `${asSellerAdmin()} select public.admin_update_seller_account_type('${sellerPublicId}',5,'individual','Switch to personal');`,
    `${asSellerAdmin()} select public.admin_approve_listing(${reviewId("c_pending_1")},1,1,5,(select snapshot->'media_manifest' from test_fixtures.reviews where name='c_pending_1'));`,
    "PT409",
  );
  console.log("PASS: concurrent account-type change vs approval: lock wait observed, stale approval rejected (PT409).");

  // Race 4: Concurrent admin account-type change vs concurrent admin allowance change on same version (v6) -> one commits, one PT409.
  await concurrentRace(
    `${asSellerAdmin()} select public.admin_update_seller_listing_limit('${sellerPublicId}',6,null,'Reset to individual default 5');`,
    `${asSellerAdmin()} select public.admin_update_seller_account_type('${sellerPublicId}',6,'business','Stale concurrent type change');`,
    "PT409",
  );
  console.log("PASS: concurrent allowance reset vs account-type change: lock wait observed, stale version rejected (PT409).");

  // Race 5: Concurrent seller suspension (v7->v8) vs seller submitting c_draft_2 -> submission denied (42501).
  await concurrentRace(
    `${asSellerAdmin()} select public.admin_moderate_seller_status('${sellerPublicId}',7,'suspended','Concurrent suspension');`,
    `${asCaller(sellerRaceOwner)} select public.submit_listing(${reviewId("c_draft_2")},1);`,
    "42501",
  );
  console.log("PASS: concurrent seller suspension vs listing submission: lock wait observed, submission denied (42501).");

  // Pending deletion must serialize even before a seller profile exists.
  const deletionOwner = 'de111111-1111-4111-8111-111111111111';
  sql(`insert into auth.users(id,email_confirmed_at) values ('${deletionOwner}',now());`);
  await concurrentRace(
    `${asCaller(deletionOwner)} select public.request_account_deletion('race');`,
    `${asCaller(deletionOwner)} select public.create_seller_profile('deletion_race','Blocked','cairo');`,
    '42501',
  );
  console.log('PASS: deletion vs profile-less creation: observed lock wait and 42501.');
  sql(`update private.account_deletion_requests set status='cancelled' where user_id='${deletionOwner}';`);
  await concurrentRace(
    `${asCaller(deletionOwner)} select public.request_account_deletion('fixed snapshot');`,
    `begin isolation level repeatable read; set local role authenticated; set local request.jwt.claims='{"sub":"${deletionOwner}","session_id":"00000000-0000-4000-8000-000000000001","amr":[{"method":"password","timestamp":1795000000}]}'; select public.create_seller_profile('deletion_snapshot','Blocked','cairo');`,
    '40001',
  );
  console.log('PASS: deletion invalidates fixed-snapshot profile creation after lock wait (40001).');
  await concurrentRace(
    `begin; select private.lock_account('${deletionOwner}'); delete from auth.users where id='${deletionOwner}';`,
    `${asCaller(deletionOwner)} select public.request_account_deletion('concurrent operator removal');`,
    '42501',
  );
  console.log('PASS: operator removal vs account request: observed lock wait and missing-account denial.');

  const mutationFirst = 'de222222-2222-4222-8222-222222222222';
  sql(`insert into auth.users(id,email_confirmed_at) values ('${mutationFirst}',now());`);
  await concurrentRace(
    `${asCaller(mutationFirst)} select public.create_seller_profile('before_deletion','Synthetic','cairo'); select public.update_seller_profile(1,'{"is_public":true}');`,
    `${asCaller(mutationFirst)} select public.request_account_deletion('after mutation');`,
    null,
  );
  sql(`do $$ begin if (select is_public from public.seller_profiles where user_id='${mutationFirst}') then raise exception 'deletion did not hide concurrent profile'; end if; end $$;`);
  console.log('PASS: creation/publication wins first; deletion waits then hides the newly committed profile.');

  // Featured Ads concurrent lifecycle races (real multi-session Postgres lock waits).
  const featSeller = "f1111111-1111-4111-8111-111111111111";
  const featAdmin = "f2222222-2222-4222-8222-222222222222";
  const asFeatAdmin = () => `begin; set local role authenticated; set local request.jwt.claims='{"sub":"${featAdmin}","aal":"aal2","session_id":"00000000-0000-4000-8000-0000000000f2","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';`;
  sql(`insert into auth.users(id,email_confirmed_at) values ('${featSeller}',now()),('${featAdmin}',now());
    insert into private.admin_roles(user_id,role) values('${featAdmin}','admin');
    update public.platform_settings set individual_active_pending_limit=20;`);
  sql(`${asCaller(featSeller)}
    select public.create_seller_profile('feat_race_seller','Featured Race Seller','cairo');
    select public.update_seller_profile(1,'{"is_public":true}');
    select public.update_my_contact(2,1,'+201000000099',true); commit;`);
  sql(`begin;
    create table test_fixtures.feat_ads(idx int primary key, id uuid);
    insert into test_fixtures.feat_ads(idx, id)
    select g, test_fixtures.listing('${featSeller}','pending') from generate_series(1,7) g;
    grant usage on schema test_fixtures to authenticated;
    grant select on test_fixtures.feat_ads to authenticated;
    commit;`);
  sql(`${asFeatAdmin()}
    do $$ declare r record; s jsonb; begin
      for r in select id from test_fixtures.feat_ads order by idx loop
        s := public.admin_get_listing_review(r.id);
        perform public.admin_approve_listing(r.id, 1, 1, 3, s->'media_manifest');
      end loop;
      perform public.admin_featured_set_enabled(true, 'Enable Featured for foundation race fixture');
    end $$; commit;`);

  // Featured Race 1: Two concurrent boost activations on the same listing -> one wins, second rejected PT409.
  await concurrentRace(
    `${asFeatAdmin()} select public.admin_featured_change((select id from test_fixtures.feat_ads where idx=1), 2, 'f3333333-3333-4333-8333-333333333331', 3);`,
    `${asFeatAdmin()} select public.admin_featured_change((select id from test_fixtures.feat_ads where idx=1), 2, 'f3333333-3333-4333-8333-333333333332', 7);`,
    "PT409",
  );
  sql(`do $$ begin
    if (select count(*) from private.featured_campaigns where listing_id=(select id from test_fixtures.feat_ads where idx=1) and state<>'closed')<>1
    then raise exception 'concurrent Featured activation created duplicate open campaigns'; end if;
  end $$;`);
  console.log("PASS: concurrent Featured activations on same listing: lock wait observed, one commit, one PT409.");

  // Featured Race 2: Concurrent archive + admin revoke on boosted listing -> serializes cleanly, ends revoked.
  await concurrentRace(
    `${asCaller(featSeller)} select public.change_listing_status((select id from test_fixtures.feat_ads where idx=1), 2, 'archive');`,
    `${asFeatAdmin()} select public.admin_featured_change((select id from test_fixtures.feat_ads where idx=1), 2, 'f3333333-3333-4333-8333-333333333331', 0);`,
    "PT409",
  );
  console.log("PASS: concurrent archive vs stale-version revoke: lock wait observed, stale revoke rejected (PT409).");

  // Featured Race 3: Concurrent seller suspension vs admin boost start -> suspension wins, boost start rejected (PT409).
  const featPublicId = sql(`select public_id from public.seller_profiles where user_id='${featSeller}';`).match(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/)?.[0];
  await concurrentRace(
    `${asFeatAdmin()} select public.admin_moderate_seller_status('${featPublicId}', 3, 'suspended', 'Featured suspension race');`,
    `${asFeatAdmin()} select public.admin_featured_change((select id from test_fixtures.feat_ads where idx=2), 2, 'f3333333-3333-4333-8333-333333333333', 3);`,
    "PT409",
  );
  sql(`do $$ begin
    if exists(select 1 from private.featured_campaigns where listing_id in (select id from test_fixtures.feat_ads) and state<>'closed')
    then raise exception 'suspended seller still has open Featured campaign'; end if;
  end $$;`);
  console.log("PASS: concurrent seller suspension vs Featured start: lock wait observed, start denied and all paused grants closed.");

  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  // Only the database and run-scoped roles created by this invocation can be dropped.
  if (created && /^padelhub_test_[0-9a-f]{8}$/.test(database)) {
    try {
      docker(["exec", container, "dropdb", "--force", "-U", "postgres", database]);
      docker(
        ["exec", "-i", container, "psql", "-X", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"],
        `do $$ declare r record; begin
           for r in select rolname from pg_roles where rolname like 'padelhub\\_%\\_${runTag}' escape '\\' loop
             execute format('drop role if exists %I', r.rolname);
           end loop;
         end $$;`,
      );
      console.log(`Removed disposable test database (${database}) and run-scoped roles (*_${runTag}); Studio database unchanged.`);
    } catch (error) {
      console.error(`Scratch cleanup failed for ${database}: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
