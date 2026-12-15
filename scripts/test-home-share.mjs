import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { chromium, expect } from '@playwright/test';

// Run after a production build. All auth, listings and share destinations are loopback fixtures.
const origin = 'http://127.0.0.1:3214';
const userId = '33333333-3333-4333-8333-333333333333';
const user = {
  id: userId, aud: 'authenticated', role: 'authenticated', factors: [],
  email: 'seller@example.test', email_confirmed_at: new Date().toISOString(),
};
const now = Math.floor(Date.now() / 1000);
const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
  sub: userId, aud: 'authenticated', role: 'authenticated', email: user.email,
  aal: 'aal1', amr: [{ method: 'password', timestamp: now }], iat: now, exp: now + 3600,
  session_id: '44444444-4444-4444-8444-444444444444',
})}.sig`;
const profile = {
  public_id: '55555555-5555-4555-8555-555555555555', username: 'sample_seller',
  display_name: 'Sample Seller', account_type: 'individual', account_status: 'active',
  governorate_slug: 'cairo', district_text: null, bio: null, favorite_racket: null,
  likes_count: 0, is_public: true, public_contact_consent: true, whatsapp_e164: '+201012345678',
  version: 1, contact_version: 1,
};
const sale = {
  id: '11111111-1111-4111-8111-111111111111', title: 'Fixture sneakers',
  category: 'shoes', status: 'active', brand_slug: 'adidas', brand_custom: null,
  model: 'Court', description: 'Synthetic browser fixture', governorate_slug: 'cairo',
  district_text: null, condition: 'used', condition_disclosure: 'Synthetic wear',
  offer_type: 'sale', price_egp: 3200, is_negotiable: false, swap_preference: null,
  racket_damage_repair_disclosure: null, racket_year: null, racket_shape: null,
  racket_weight_grams: null, racket_purchase_date: null, shoe_size_eu: 44.5,
  balls_quantity_packaging: null, balls_availability_note: null,
  last_confirmed_available_at: null, published_at: new Date().toISOString(),
  media_ids: ['22222222-2222-4222-8222-222222222222'],
  seller: { display_name: profile.display_name, username: profile.username, account_type: profile.account_type },
};
let live = true;
let own = true;
let profileCalls = 0;
let publicCalls = 0;
const mock = createServer(async (req, res) => {
  req.resume();
  res.setHeader('content-type', 'application/json');
  const send = (body) => res.end(JSON.stringify(body));
  const path = req.url?.split('?')[0];
  if (path === '/auth/v1/settings') return send({ mailer_autoconfirm: false, external: { email: true, google: false } });
  if (path === '/auth/v1/user') return send(user);
  if (path === '/auth/v1/token') return send({
    access_token: token, token_type: 'bearer', expires_in: 3600,
    expires_at: now + 3600, refresh_token: 'synthetic_only', user,
  });
  if (path === '/rest/v1/rpc/get_my_profile_bundle') { profileCalls++; return send(profile); }
  if (path === '/rest/v1/rpc/get_my_account_deletion_request') return send(null);
  if (path === '/rest/v1/rpc/get_public_profile') {
    publicCalls++;
    return send({ ...profile, is_own_profile: own, items: live ? [sale] : [], total: live ? 1 : 0 });
  }
  if (path === '/rest/v1/rpc/search_public_listings') return send({ items: [sale], total: 1 });
  if (path === '/rest/v1/rpc/get_saved_listings') return send([]);
  res.statusCode = 404;
  return send(null);
});
await new Promise((resolve) => mock.listen(3213, '127.0.0.1', resolve));
const app = spawn(process.execPath, [
  'node_modules/next/dist/bin/next', 'start', '--port', '3214', '--hostname', '127.0.0.1',
], {
  stdio: 'ignore',
  env: { ...process.env, PADELHUB_APP_ORIGIN: origin, PADELHUB_SUPABASE_URL: 'http://127.0.0.1:3213',
    PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture_only', PADELHUB_SUPABASE_SERVICE_ROLE_KEY: '' },
});

let browser;
try {
  await expect.poll(async () => {
    try { return (await fetch(origin + '/en')).status; } catch { return 0; }
  }, { timeout: 30000 }).toBe(200);
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  });
  const page = await browser.newPage();
  await page.route('**/*', (route) => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin });

  const row = page.locator('[data-seller-share-row]');
  async function home(locale = 'en', expected = true, query = '') {
    await page.goto(origin + '/' + locale + query, { waitUntil: 'load' });
    await expect(page.locator('.feed-post-card')).toHaveCount(1);
    await expect(row).toHaveCount(expected ? 1 : 0);
  }
  await home('en', false);
  assert.equal(profileCalls, 0, 'Guest did not load an owner profile');
  assert.equal(publicCalls, 0, 'Guest did not load a share storefront');

  await page.goto(origin + '/en/auth/signin');
  await page.locator('input[name="email"]:visible').fill(user.email);
  await page.locator('input[name="password"]:visible').fill('SyntheticPassword123!');
  await page.locator('button.auth-submit-button:visible').click();
  await page.waitForURL(/\/en\/account/);
  await page.waitForLoadState('networkidle');
  const publicCallsAfterSignIn = publicCalls;

  profile.is_public = false;
  await home('en', false);
  assert.equal(publicCalls, publicCallsAfterSignIn, 'Private owner must not trigger public share lookup');
  profile.is_public = true;
  profile.account_status = 'hidden';
  await home('en', false);
  assert.equal(publicCalls, publicCallsAfterSignIn, 'Inactive account must not trigger public share lookup');
  profile.account_status = 'active';
  live = false;
  await home('en', false);
  live = true;
  own = false;
  await home('en', false);
  own = true;

  await page.addInitScript(() => {
    const nativeShare = (outcome) => Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: outcome ? async (payload) => {
        window.testShare = payload;
        if (outcome === 'cancel') throw new DOMException('Dismissed', 'AbortError');
      } : undefined,
    });
    window.testNativeShare = nativeShare;
    nativeShare();
  });

  for (const [locale, width, label] of [['en', 1440, 'Share my storefront link'], ['en', 390, 'Share my storefront link'], ['ar', 320, 'شارك رابط واجهة البيع بتاعتك']]) {
    await page.setViewportSize({ width, height: 830 });
    await home(locale);
    const button = row.getByRole('button', { name: label });
    await expect(button).toBeVisible();
    await expect(row.getByRole('button')).toHaveCount(1);
    assert(await row.evaluate((el) => {
      const search = document.getElementById('marketplace-search').getBoundingClientRect();
      const share = el.getBoundingClientRect();
      const toolbar = document.getElementById('equipment-heading').closest('.feed-top-bar');
      const title = toolbar.querySelector('h1').getBoundingClientRect();
      const control = el.querySelector('button').getBoundingClientRect();
      const label = el.querySelector('button span');
      return search.bottom <= control.top && toolbar.contains(el)
        && Math.abs((title.top + title.bottom) / 2 - (share.top + share.bottom) / 2) < 2
        && document.documentElement.scrollWidth <= innerWidth + 1
        && control.height >= 44 && control.width >= 44
        && (innerWidth <= 700 ? getComputedStyle(label).display === 'none' : getComputedStyle(label).display !== 'none');
    }));
    await button.focus();
    await button.press('Enter');
    await expect(row.getByRole('status')).not.toBeEmpty();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), origin + '/@sample_seller');
  }

  // A signed-in seller has Share, Favorites and the view switch all in the same row.
  for (const locale of ['en', 'ar']) {
    for (const width of [320, 360, 390, 430, 479]) {
      await page.setViewportSize({ width, height: 830 });
      for (const query of ['', '?category=shoes']) {
        await home(locale, true, query);
        await expect(row.getByRole('button')).toBeVisible();
        const switcher = page.locator('[data-view-target]:visible');
        if (await switcher.getAttribute('data-view-target') !== 'grid') await switcher.click();
        await expect(switcher).toHaveAttribute('data-view-target', 'grid');
        for (const view of ['feed', 'grid']) {
          await expect(page.locator(`[data-marketplace-view="${view}"]:visible`)).toBeVisible();
          const geometry = await page.locator('.feed-top-bar:visible').evaluate((toolbar, filtered) => {
            const title = toolbar.querySelector('h1');
            const elements = [...toolbar.querySelectorAll('[data-seller-share-row] button, .feed-top-controls > .feed-saved-mobile-btn, .feed-top-controls > .category-link')];
            const controls = elements.map(el => el.getBoundingClientRect());
            const bounds = title.getBoundingClientRect();
            const titleCenter = (bounds.top + bounds.bottom) / 2;
            const text = document.createRange();
            text.selectNodeContents(title);
            return {
              title: text.getClientRects().length === 1 && getComputedStyle(title).whiteSpace === 'nowrap',
              titleFits: title.scrollWidth <= title.clientWidth + 1,
              count: controls.length === (filtered ? 4 : 3),
              actions: controls.every(r => r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth &&
                Math.abs((r.top + r.bottom) / 2 - titleCenter) <= 2),
              noOverflow: document.documentElement.scrollWidth <= innerWidth + 1,
              rects: controls.map(({ width, height, left, top }) => ({ width, height, left, top })),
              titleCenter,
            };
          }, Boolean(query));
          assert(geometry.title && geometry.titleFits && geometry.count && geometry.actions && geometry.noOverflow,
            `${locale} ${width}px ${view}: owner toolbar must fit one row ${query} ${JSON.stringify(geometry)}`);
          await switcher.click();
        }
        await expect(switcher).toBeFocused();
        assert.equal(new URL(page.url()).searchParams.get('category'), query ? 'shoes' : null);
      }
    }
  }

  await home();
  await page.evaluate(async () => { await navigator.clipboard.writeText('untouched'); window.testNativeShare('cancel'); });
  await row.getByRole('button', { name: 'Share my storefront link' }).click();
  await expect.poll(() => page.evaluate(() => window.testShare)).toEqual({ url: origin + '/@sample_seller' });
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'untouched', 'Cancelled native share must not copy');

  await page.evaluate(() => { window.testShare = undefined; window.testNativeShare('success'); });
  await row.getByRole('button', { name: 'Share my storefront link' }).click();
  await expect.poll(() => page.evaluate(() => window.testShare)).toEqual({ url: origin + '/@sample_seller' });
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'untouched');

  await page.evaluate(() => {
    window.testNativeShare();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('Denied'); } } });
  });
  await row.getByRole('button', { name: 'Share my storefront link' }).click();
  const manual = row.getByLabel('Copy the link below.');
  await expect(manual).toHaveValue(origin + '/@sample_seller');
  await expect(manual).toBeFocused();
  assert(await manual.evaluate((el) => el.selectionStart === 0 && el.selectionEnd === el.value.length));
  await manual.press('Escape');
  await expect(manual).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Share my storefront link' })).toBeFocused();
  console.log('PASS home share owner/public/live gating, no guest lookup, EN/AR widths, keyboard & copy, native share/cancel, manual copy');
} finally {
  await browser?.close();
  app.kill();
  mock.closeAllConnections();
  await new Promise((resolve) => mock.close(resolve));
}
