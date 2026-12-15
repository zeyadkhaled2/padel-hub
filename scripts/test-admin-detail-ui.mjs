import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';

// Run after npm run build. App and synthetic Supabase boundary bind loopback only.
const origin = 'http://127.0.0.1:3228';
const userId = '11111111-1111-4111-8111-111111111111';
const listingId = '22222222-2222-4222-8222-222222222222';
const profileId = '33333333-3333-4333-8333-333333333333';
const assetId = '44444444-4444-4444-8444-444444444444';
const attemptId = '55555555-5555-4555-8555-555555555555';
const iso = '2026-12-14T16:00:00Z';
const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'admin@example.test',
  email_confirmed_at: iso, factors: [] };
const now = Math.floor(Date.now() / 1000);
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
  sub: userId, aud: 'authenticated', role: 'authenticated', aal: 'aal2',
  amr: [{ method: 'password', timestamp: now }, { method: 'totp', timestamp: now }],
  iat: now, exp: now + 3600, session_id: listingId,
})}.fixture`;
const profile = { user_id: userId, version: 3, username: 'sample_seller', display_name: 'Sample Padel Seller',
  account_type: 'individual', account_status: 'active', is_public: true, public_contact_consent: true, has_contact: true };
const sellerDetail = {
  profile: { ...profile, public_id: profileId, public_profile_visible: true, governorate_slug: 'cairo',
    district_text: 'Maadi', bio: 'Fixture seller with a long bidirectional display field العربية and private metadata omitted.',
    favorite_racket: 'Vertex 04', public_contact_consented_at: iso, created_at: iso, updated_at: iso },
  allowance: { individual_default: 5, business_default: 20, default_limit: 5, override_limit: 6, effective_limit: 6,
    active_count: 1, pending_count: 2, used_count: 3, remaining_count: 3, over_limit: false, override_min: 0, override_max: 500 },
  listing_counts: { total: 3, public_visible: 1, draft: 0, pending: 2, rejected: 0, active: 1, reserved: 0,
    sold: 0, traded: 0, archived: 0, removed: 0 },
  open_reports_count: 1, engagement_30d: { views: 42, contacts: 7, window_end_utc: '2026-12-14' }, recent_activity: [],
};
const hash = 'a'.repeat(64);
const variants = Object.fromEntries(['thumb', 'card', 'full'].map((size, index) => [size, {
  key: `processed/${assetId}/${attemptId}/${size}.webp`, bytes: (index + 1) * 1000, sha256: hash,
}]));
const listing = {
  id: listingId, seller_id: userId, category: 'balls', status: 'pending', title: 'Synthetic court balls',
  brand_slug: 'head', brand_custom: null, model: 'Pro', description: 'Three sealed padel balls.',
  governorate_slug: 'cairo', district_text: null, condition: 'new', condition_disclosure: 'Fixture packaging evidence',
  offer_type: 'sale', price_egp: 250, is_negotiable: false, swap_preference: null, racket_damage_repair_disclosure: null,
  racket_year: null, racket_shape: null, racket_weight_grams: null, racket_purchase_date: null, shoe_size_eu: null,
  balls_quantity_packaging: '3 balls', balls_availability_note: null, version: 3, content_version: 2,
  last_approved_content_version: null, submitted_at: iso,
};
const snapshot = {
  listing, profile, media_manifest: [{ media_id: assetId, sort_order: 0, ready_attempt_id: attemptId, content_sha256: hash, variants }],
  inspection: { created_at: iso, updated_at: iso, approved_at: null, published_at: null, public_visible: false,
    seller_public_id: profileId, decision: null },
};
let detailReads = 0;
const mock = http.createServer((req, res) => {
  req.resume();
  res.setHeader('content-type', 'application/json');
  const send = (body) => res.end(JSON.stringify(body));
  const path = new URL(req.url, origin).pathname;
  if (path === '/auth/v1/settings') return send({ mailer_autoconfirm: false, external: { email: true } });
  if (path === '/auth/v1/token') return send({ access_token: token, refresh_token: 'fixture-only', token_type: 'bearer',
    expires_in: 3600, expires_at: now + 3600, user });
  if (path === '/auth/v1/user') return send(user);
  if (path === '/rest/v1/rpc/get_my_admin_access') return send({ is_admin: true, mfa_verified: true });
  if (path === '/rest/v1/rpc/admin_seller_detail') { detailReads++; return send(sellerDetail); }
  if (path === '/rest/v1/rpc/admin_listing_inspection') { detailReads++; return send(snapshot); }
  res.statusCode = 404;
  return send(null);
});
await new Promise(resolve => mock.listen(3227, '127.0.0.1', resolve));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3228'], {
  stdio: 'inherit', env: { ...process.env, PADELHUB_APP_ORIGIN: origin, PADELHUB_SUPABASE_URL: 'http://127.0.0.1:3227',
    PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture_only', PADELHUB_SUPABASE_SERVICE_ROLE_KEY: '' },
});
let browser;
try {
  await expect.poll(async () => { try { return (await fetch(origin + '/en/auth/signin')).status; } catch { return 0; } }, { timeout: 30000 }).toBe(200);
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (event) => {
    if (event.type() === 'error' && /MISSING_MESSAGE|hydration|did not match/i.test(event.text())) errors.push(event.text());
  });
  await page.route('**/*', (route) => new URL(route.request().url()).origin === origin
    ? route.continue()
    : route.abort());
  await page.route(`**/api/admin/listings/${listingId}/photos/${assetId}?variant=card`, route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><rect width="640" height="480" fill="#174264"/><circle cx="320" cy="240" r="90" fill="#d9ec52"/></svg>',
  }));
  await page.goto(`${origin}/en/admin/sellers/${profileId}`);
  await page.waitForURL(/auth\/signin/);
  assert.equal(detailReads, 0);
  await page.locator('input[name="email"]:visible').fill(user.email);
  await page.locator('input[name="password"]:visible').fill('SyntheticFixtureOnly123!');
  await page.locator('button.auth-submit-button:visible').click();
  await page.waitForURL(/\/en\/account/);
  for (const [width, height] of [[320, 850], [390, 900], [768, 950], [1440, 1080]]) {
    for (const locale of ['en', 'ar']) {
      for (const item of ['seller', 'listing']) {
        await page.setViewportSize({ width, height });
        const returnPath = item === 'seller' ? '/admin/sellers?q=sample' : '/admin/listings?status=pending&sort=created';
        const route = item === 'seller' ? `sellers/${profileId}` : `listings/${listingId}`;
        await page.goto(`${origin}/${locale}/admin/${route}?returnTo=${encodeURIComponent(returnPath)}`);
        const detail = page.getByRole('main').locator(`[data-admin-detail="${item}"]:visible`);
        await expect(detail).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
        const activeSection = item === 'seller' ? 'sellers' : 'listings';
        const workspace = page.locator('[data-admin-workspace]:visible');
        await expect(detail.locator(`[data-admin-page-header="${activeSection}"] h1`)).toBeVisible();
        const tabs = workspace.locator('[data-admin-primary-nav]').getByRole('link');
        await expect(tabs).toHaveCount(4);
        await expect(workspace.locator('[data-admin-primary-nav] [aria-current="page"]'))
          .toHaveAttribute('href', `/${locale}/admin/${activeSection}`);
        await expect(detail.locator('a').first()).toHaveAttribute('href', `/${locale}${returnPath}`);
        if (item === 'seller') {
          await expect(detail.locator('[aria-labelledby="seller-moderation-heading"] form')).toBeAttached();
          await expect(detail.locator('[aria-labelledby="seller-capacity-heading"]')).toContainText(/6|٦/);
          await expect(detail.locator(`a[href="/${locale}/admin/listings?seller=${profileId}"]`).first()).toBeVisible();
        } else {
          await expect(detail.locator('[aria-labelledby="review-media"] img')).toBeVisible();
          await expect(detail.locator('form [name="reason"]')).toBeVisible();
          await expect(detail.locator('form [value="approve"]')).toBeVisible();
          await expect(detail.locator('form [value="reject"]')).toBeVisible();
          await expect(detail.getByText('Fixture packaging evidence', { exact: true })).toBeVisible();
          await expect(detail.getByText(/account\.(?:private|public)/)).toHaveCount(0);
          const timeline = detail.locator('details').filter({ has: page.locator('time') });
          await expect(timeline).not.toHaveAttribute('open');
          await timeline.locator('summary').click();
          await expect(timeline.locator('time').first()).toBeVisible();
          await timeline.locator('summary').click();
          await detail.locator('a[href="#listing-decision"]').click();
          await expect(page).toHaveURL(/#listing-decision$/);
        }
        for (const theme of ['dark', 'light']) {
          await page.evaluate((mode) => { document.documentElement.dataset.theme = mode; }, theme);
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `No overflow at ${width}px ${locale} ${item} ${theme}`);
          if (process.env.ADMIN_CAPTURE_DIR && theme === 'dark' && [390, 1440].includes(width)) {
            await mkdir(process.env.ADMIN_CAPTURE_DIR, { recursive: true });
            await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
            await page.screenshot({ path: join(process.env.ADMIN_CAPTURE_DIR, `${item}-${locale}-${width}.png`) });
          }
        }
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log('Admin details passed: 32 viewport, locale and theme combinations; guest gate, evidence, action controls and return URLs preserved.');
} finally {
  await browser?.close();
  app.kill();
  mock.closeAllConnections();
  await new Promise(resolve => mock.close(resolve));
}
