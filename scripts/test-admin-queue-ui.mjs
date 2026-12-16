import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';

// Run after npm run build; loopback admin and data fixtures only.
const origin = 'http://127.0.0.1:3232';
const userId = '11111111-1111-4111-8111-111111111111';
const listingId = '22222222-2222-4222-8222-222222222222';
const sellerId = '33333333-3333-4333-8333-333333333333';
const reportId = '44444444-4444-4444-8444-444444444444';
const iso = '2026-12-14T16:00:00Z';
const user = { id: userId, aud: 'authenticated', role: 'authenticated',
  email: 'admin@example.test', email_confirmed_at: iso, factors: [] };
const now = Math.floor(Date.now() / 1000);
const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
  sub: userId, aud: 'authenticated', role: 'authenticated', aal: 'aal2',
  amr: [{ method: 'password', timestamp: now }, { method: 'totp', timestamp: now }],
  iat: now, exp: now + 3600, session_id: listingId,
})}.fixture`;
const listings = { total: 28, counts: { pending: 3, active: 21, draft: 1, sold: 2, reserved: 1 },
  filtered_seller: { public_id: sellerId, display_name: 'Synthetic Long Seller Name مثال', username: 'synthetic_seller' },
  items: [{ id: listingId, seller_public_id: sellerId, title: 'Synthetic court balls bundle with long model description',
    category: 'balls', status: 'pending', offer_type: 'sale', price_egp: 28500, swap_preference: null,
    display_name: 'Synthetic Long Seller Name مثال', username: 'synthetic_seller',
    created_at: iso, updated_at: iso, submitted_at: iso, public_visible: false, cover_media_id: null }] };
const sellers = { total: 28, defaults: { individual: 5, business: 20 },
  counts: { total: 28, individual: 25, business: 3, active: 26, suspended: 1, hidden: 1 },
  items: [{ public_id: sellerId, display_name: 'Synthetic Long Seller Name مثال', username: 'synthetic_seller',
    account_type: 'business', governorate_slug: 'cairo', account_status: 'active', is_public: true,
    public_profile_visible: true, active_listings: 2, pending_listings: 1, total_listings: 4,
    default_listing_limit: 20, effective_listing_limit: 30, listing_limit_override: 30, created_at: iso, updated_at: iso }] };
const reports = { total: 28, items: [{ id: reportId, version: 1, target_version: 3,
  target_type: 'listing', title: 'Synthetic report target with a long storefront product name',
  username: 'synthetic_seller', listing_id: listingId, reason_code: 'misleading', created_at: iso,
  details: 'Synthetic evidence. Please check the public description.' }] };
let queueReads = 0;
let resolvePayload;
const mock = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  const payload = raw ? JSON.parse(raw) : {};
  res.setHeader('content-type', 'application/json');
  const send = (value) => res.end(JSON.stringify(value));
  const path = new URL(req.url, origin).pathname;
  if (path === '/auth/v1/settings') return send({ mailer_autoconfirm: false, external: { email: true } });
  if (path === '/auth/v1/token') return send({ access_token: token, refresh_token: 'fixture-only',
    token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, user });
  if (path === '/auth/v1/user') return send(user);
  if (path === '/rest/v1/rpc/get_my_admin_access') return send({ is_admin: true, mfa_verified: true });
  if (path === '/rest/v1/rpc/admin_listing_inventory') {
    queueReads++;
    return send({ ...listings, filtered_seller: payload.p_seller_public_id ? listings.filtered_seller : null });
  }
  if (path === '/rest/v1/rpc/admin_seller_inventory') { queueReads++; return send(sellers); }
  if (path === '/rest/v1/rpc/admin_reports') { queueReads++; return send(reports); }
  if (path === '/rest/v1/rpc/resolve_report') { resolvePayload = payload; return send(null); }
  res.statusCode = 404;
  return send(null);
});
await new Promise(resolve => mock.listen(3231, '127.0.0.1', resolve));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3232'], {
  stdio: 'inherit', env: { ...process.env, PADELHUB_APP_ORIGIN: origin, PADELHUB_SUPABASE_URL: 'http://127.0.0.1:3231',
    PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture_only', PADELHUB_SUPABASE_SERVICE_ROLE_KEY: '' },
});

let browser;
try {
  await expect.poll(async () => { try { return (await fetch(origin + '/en/auth/signin')).status; } catch { return 0; } }, { timeout: 30000 }).toBe(200);
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', event => {
    if (event.type() === 'error' && /MISSING_MESSAGE|hydration|did not match/i.test(event.text())) errors.push(event.text());
  });
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  for (const queue of ['listings', 'sellers', 'reports']) {
    await page.goto(`${origin}/en/admin/${queue}`);
    await page.waitForURL(/auth\/signin/);
  }
  assert.equal(queueReads, 0);
  await page.locator('input[name="email"]:visible').fill(user.email);
  await page.locator('input[name="password"]:visible').fill('SyntheticFixtureOnly123!');
  await page.locator('button.auth-submit-button:visible').click();
  await page.waitForURL(/\/en\/account/);
  const captureDir = process.env.ADMIN_QUEUE_CAPTURE_DIR;
  if (captureDir) await mkdir(captureDir, { recursive: true });
  let cases = 0;
  for (const [width, height] of [[320, 850], [390, 900], [768, 950], [1024, 960], [1120, 1000], [1440, 1080]]) {
    for (const locale of ['en', 'ar']) {
      for (const queue of ['listings', 'sellers', 'reports']) {
        await page.setViewportSize({ width, height });
        const qs = queue === 'listings'
          ? `?seller=${sellerId}&status=reserved&category=balls&sort=updated`
          : queue === 'sellers' ? '?status=active&account=business&sort=activity' : '';
        await page.goto(`${origin}/${locale}/admin/${queue}${qs}`);
        const main = page.getByRole('main');
        await expect(main.locator(`[data-admin-page-header="${queue}"] h1`)).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
        if (queue === 'reports') {
          const summary = main.locator('[data-report-row] summary');
          await expect(summary).toBeVisible();
          await expect(main.getByText('Synthetic evidence.', { exact: false })).toBeHidden();
          await summary.focus();
          await summary.press('Enter');
          await expect(main.getByText('Synthetic evidence.', { exact: false })).toBeVisible();
          await expect(main.locator('[data-report-row] form').first()).toBeVisible();
          assert(await main.locator('[data-report-row] summary').evaluate(el => el.getBoundingClientRect().height >= 44));
          await summary.press('Enter');
          await expect(main.getByText('Synthetic evidence.', { exact: false })).toBeHidden();
          await expect(main.locator(`a[href="/${locale}/admin/reports?page=2"]`)).toBeVisible();
        } else {
          const toolbar = main.getByRole('search');
          const toggle = toolbar.locator('button[aria-expanded]');
          await expect(toolbar.getByRole('searchbox')).toBeVisible();
          await expect(toggle).toHaveAttribute('aria-expanded', 'false');
          await expect(toolbar.locator('select').first()).toBeHidden();
          assert(await toggle.evaluate(el => el.getBoundingClientRect().height >= 44));
          await toggle.focus();
          await toggle.press('Enter');
          await expect(toggle).toHaveAttribute('aria-expanded', 'true');
          await expect(toolbar.locator('select').first()).toBeVisible();
          await expect(toolbar.locator('select[name="sort"]')).toHaveValue(queue === 'listings' ? 'updated' : 'activity');
          await toggle.press('Enter');
          await expect(toolbar.locator('select').first()).toBeHidden();
          await expect(main.locator('table tbody tr')).toHaveCount(1);
          const rowLayout = await main.locator('table tbody tr').evaluate(row => getComputedStyle(row).display);
          assert.equal(rowLayout, width <= 1024 ? 'grid' : 'table-row', 'Rows adapt to available queue width, including when sidebar appears');
          const currentFilter = main.locator(`nav a[aria-current="page"][href*="status=${queue === 'listings' ? 'reserved' : 'active'}"]`);
          await expect(currentFilter).toBeAttached();
          const detailLink = main.locator('table td:last-child a');
          await expect(detailLink).toHaveAttribute('href', new RegExp(`/${queue}/.+returnTo=`));
          assert(await detailLink.evaluate(el => el.getBoundingClientRect().height >= 44));
        }
        for (const theme of ['light', 'dark']) {
          await page.evaluate(mode => { document.documentElement.dataset.theme = mode; }, theme);
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `overflow: ${locale} ${queue} ${width} ${theme}`);
        }
        if (captureDir && locale === 'ar' && (width === 390 || width === 1440)) {
          await page.screenshot({ path: join(captureDir, `Raketna Admin ${queue} ${width}.png`) });
        }
        cases++;
      }
    }
  }
  // Search submits through the real GET form, retaining hidden advanced and seller filters.
  await page.goto(`${origin}/en/admin/listings?seller=${sellerId}&status=reserved&category=balls`);
  await page.getByRole('searchbox').fill('synthetic');
  await page.getByRole('searchbox').press('Enter');
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('synthetic');
  const retained = new URL(page.url()).searchParams;
  assert.equal(retained.get('seller'), sellerId);
  assert.equal(retained.get('category'), 'balls');
  assert.equal(retained.get('status'), 'reserved');
  assert.deepEqual(errors, []);
  // No destructive action is submitted in this visual fixture.
  assert.equal(resolvePayload, undefined);
  console.log(`PASS ${cases} real queue page layouts, guest gate, keyboard disclosure, hidden moderation form, GET retention, status, hierarchy, no horizontal overflow.`);
} finally {
  await browser?.close();
  app.kill();
  mock.closeAllConnections();
  await new Promise(resolve => mock.close(resolve));
}
