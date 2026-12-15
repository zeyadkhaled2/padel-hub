import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { chromium, expect } from '@playwright/test';

// Use a production build and loopback-only, synthetic user, app and database.
const port = 3264;
const origin = `http://127.0.0.1:${port}`;
const uid = '11111111-1111-4111-8111-111111111111';
const session = '22222222-2222-4222-8222-222222222222';
const now = Math.floor(Date.now() / 1000);
const user = { id: uid, aud: 'authenticated', role: 'authenticated', email: 'ios-preview@example.test',
  email_confirmed_at: new Date().toISOString(), factors: [] };
const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
  sub: uid, aud: 'authenticated', role: 'authenticated', aal: 'aal2',
  amr: [{ method: 'password', timestamp: now }, { method: 'totp', timestamp: now }],
  iat: now, exp: now + 3600, session_id: session,
})}.sig`;
let allowAdmin = true;
let retryOnce = true;
let readTotals = 0;
const claims = new Set();
const votes = new Map();
const rpcCalls = [];
const mock = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  const path = new URL(req.url, origin).pathname;
  const parts = [];
  for await (const chunk of req) parts.push(chunk);
  const raw = Buffer.concat(parts).toString();
  const body = raw ? JSON.parse(raw) : null;
  const send = value => res.end(JSON.stringify(value));
  if (path === '/auth/v1/settings') return send({ external: { email: true }, mailer_autoconfirm: false });
  if (path === '/auth/v1/token') return send({ access_token: token, expires_in: 3600, expires_at: now + 3600,
    refresh_token: 'fixture_only', token_type: 'bearer', user });
  if (path === '/auth/v1/user') return send(user);
  if (path.endsWith('/get_my_admin_access')) return send({ is_admin: allowAdmin, mfa_verified: allowAdmin });
  if (path.endsWith('/admin_dashboard_overview')) { res.statusCode = 503; return send(null); }
  if (path.endsWith('/get_my_profile_bundle')) return send(null);
  if (path.endsWith('/get_my_account_deletion_request')) return send(null);
  if (path.endsWith('/search_public_listings')) return send({ items: [], total: 0 });
  if (path.includes('ios_interest')) {
    if (req.headers.apikey !== 'sb_secret_fixture_only') { res.statusCode = 403; return send(null); }
    rpcCalls.push({ path, body });
    if (path.endsWith('/claim_ios_interest_prompt')) {
      const first = !claims.has(body.p_user_id);
      claims.add(body.p_user_id);
      return send(first);
    }
    if (path.endsWith('/record_ios_interest_response')) {
      if (retryOnce) { retryOnce = false; res.statusCode = 503; return send(null); }
      if (body.p_user_id && !claims.has(body.p_user_id)) return send(false);
      const id = body.p_user_id || body.p_browser_id;
      if (!votes.has(id)) votes.set(id, body.p_choice);
      return send(true);
    }
    if (path.endsWith('/get_ios_interest_totals')) {
      readTotals++;
      const result = { yes: 0, web: 0, no_iphone: 0, account_responses: 0, browser_responses: 0 };
      for (const [id, choice] of votes) {
        result[choice]++;
        result[id === uid ? 'account_responses' : 'browser_responses']++;
      }
      return send(result);
    }
  }
  res.statusCode = 404;
  return send(null);
});
await new Promise(resolve => mock.listen(0, '127.0.0.1', resolve));
const enabled = process.argv.includes('--disabled') ? '0' : '1';
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], {
  stdio: 'inherit',
  env: { ...process.env, PADELHUB_APP_ORIGIN: origin,
    PADELHUB_SUPABASE_URL: `http://127.0.0.1:${mock.address().port}`,
    PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture_only',
    PADELHUB_SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture_only',
    PADELHUB_IOS_POLL_SIGNING_SECRET: 'fake-fixture-key-not-for-production-ascii',
    IOS_INTEREST_POLL_ENABLED: enabled,
  },
});
let browser;
try {
  await expect.poll(async () => {
    try { return (await fetch(origin + '/en')).status; } catch { return 0; }
  }, { timeout: 30000 }).toBe(200);
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined });
  const cap = '[data-ios-interest]';
  const make = async (width, height = 800) => {
    const context = await browser.newContext({ viewport: { width, height } });
    await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    return context;
  };
  const signIn = async page => {
    await page.goto(origin + '/en/auth/signin');
    await page.locator('input[name="email"]:visible').fill(user.email);
    await page.locator('input[name="password"]:visible').fill('FixtureOnlyPass123!');
    await page.locator('button.auth-submit-button:visible').click();
    await page.waitForURL(/\/en\/account/);
  };
  const post = (context, body, requestOrigin = origin) => context.request.post(origin + '/api/ios-interest', {
    headers: { Origin: requestOrigin }, data: body,
  });
  async function noReprompt(page, locale) {
    const response = page.waitForResponse(res => res.url().endsWith('/api/ios-interest'));
    await page.goto(origin + '/' + locale);
    assert.deepEqual(await (await response).json(), { scope: null });
    await expect(page.locator(cap)).toHaveCount(0);
  }

  const guest = await make(320);
  const page = await guest.newPage();
  if (enabled === '0') {
    await page.goto(origin + '/ar');
    await page.waitForTimeout(1800);
    await expect(page.locator(cap)).toHaveCount(0);
    assert.equal((await post(guest, { action: 'claim' })).status(), 404);
    assert.equal(rpcCalls.length, 0);
    console.log('PASS disabled: no prompt, no database calls');
  } else {
    assert.equal((await post(guest, { action: 'claim' }, 'https://outside.example')).status(), 400);
    assert.equal((await post(guest, { action: 'vote', scope: 'browser', choice: 'yes', p_user_id: uid })).status(), 400);
    assert.equal((await post(guest, { action: 'vote', scope: 'browser', choice: 'yes' })).status(), 403);
    assert.equal((await post(guest, { action: 'vote', scope: 'account', choice: 'yes' })).status(), 401);
    await page.goto(origin + '/ar');
    const prompt = page.locator(cap);
    await expect(prompt).toBeVisible();
    await expect(prompt.getByRole('heading')).toContainText('آيفون');
    const sizes = await prompt.getByRole('button').evaluateAll(buttons => buttons.map(b => b.getBoundingClientRect().height));
    assert(sizes.every(size => size >= 44));
    const box = await prompt.boundingBox();
    const nav = await page.locator('.mobile-bottom-nav').boundingBox();
    assert(box.x >= 0 && box.x + box.width <= 320 && box.y + box.height <= nav.y + 1);
    assert.equal((await guest.cookies(origin + '/api/ios-interest')).find(c => c.name === 'raketna_ios_interest').httpOnly, true);
    assert.equal(votes.size, 0, 'showing a guest poll must not create a vote');
    const yes = prompt.locator('[data-ios-choice="yes"]');
    await yes.click();
    await expect(prompt.getByRole('alert')).toBeVisible();
    await yes.click();
    await expect(prompt.getByRole('status')).toContainText('شكرًا');
    assert.equal(votes.size, 1);
    assert.equal((await post(guest, { action: 'vote', scope: 'browser', choice: 'web' })).status(), 200);
    assert.deepEqual([...votes.values()], ['yes'], 'first choice cannot be overwritten');

    const sameBrowser = await guest.newPage();
    await noReprompt(sameBrowser, 'en');
    await noReprompt(page, 'ar');
    const dismissed = await make(390, 400);
    const english = await dismissed.newPage();
    await english.goto(origin + '/en');
    await expect(english.locator(cap)).toBeVisible();
    await english.locator(cap).getByRole('button', { name: 'Close the iPhone app survey' }).focus();
    await english.keyboard.press('Escape');
    await expect(english.locator(cap)).toHaveCount(0);
    await noReprompt(english, 'ar');
    assert.equal(votes.size, 1, 'dismissal must not create a vote');

    const account = await make(1440);
    const desktop = await account.newPage();
    await signIn(desktop);
    await desktop.goto(origin + '/en');
    await expect(desktop.locator(cap)).toBeVisible();
    await desktop.locator('[data-ios-choice="web"]').click();
    await expect(desktop.locator(cap).getByRole('status')).toContainText('Thanks');
    assert.equal(votes.get(uid), 'web');
    assert.equal((await account.cookies(origin + '/api/ios-interest')).some(c => c.name === 'raketna_ios_interest'), false);
    const secondDevice = await make(390);
    const mobileAccount = await secondDevice.newPage();
    await signIn(mobileAccount);
    await noReprompt(mobileAccount, 'ar');

    await page.goto(origin + '/en/admin/analytics');
    assert.equal(readTotals, 0, 'guest must not reach the aggregate RPC');
    allowAdmin = false;
    await desktop.goto(origin + '/en/admin/analytics');
    await expect(desktop.locator('[data-ios-interest-results]')).toHaveCount(0);
    assert.equal(readTotals, 0, 'non-admin must not reach the aggregate RPC');
    allowAdmin = true;
    await desktop.goto(origin + '/en/admin/analytics');
    const results = desktop.locator('[data-ios-interest-results]:visible');
    await expect(results.locator('[data-ios-tally="yes"]')).toHaveText('1');
    await expect(results.locator('[data-ios-tally="web"]')).toHaveText('1');
    await expect(results.locator('[data-ios-tally="no_iphone"]')).toHaveText('0');
    console.log('PASS iOS survey: EN/AR, guest browser and account once, dismiss, retry, safe votes, responsive controls and admin aggregates.');
  }
} finally {
  await browser?.close();
  app.kill();
  mock.closeAllConnections();
  await new Promise(resolve => mock.close(resolve));
}
