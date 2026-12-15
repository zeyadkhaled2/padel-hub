import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

// Run after a production build. Loopback-only; never use a live account or database.
const origin = 'http://127.0.0.1:3188';
const id = '11111111-1111-4111-8111-111111111111';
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
  public_id: '55555555-5555-4555-8555-555555555555', username: 'test_seller',
  display_name: 'Sample Seller', account_type: 'individual', account_status: 'active',
  governorate_slug: 'cairo', district_text: null, bio: null, favorite_racket: null,
  likes_count: 0, is_public: true, public_contact_consent: true, whatsapp_e164: '+201012345678',
  version: 1, contact_version: 1,
};
const draft = {
  id, category: 'rackets', status: 'draft', title: null, brand_slug: null, brand_custom: null,
  model: null, description: null, governorate_slug: null, district_text: null, condition: null,
  condition_disclosure: null, offer_type: 'sale', price_egp: null, is_negotiable: false,
  swap_preference: null, racket_damage_repair_disclosure: null, racket_year: null,
  racket_shape: null, racket_weight_grams: null, racket_purchase_date: null,
  shoe_size_eu: null, balls_quantity_packaging: null, balls_availability_note: null,
  version: 1, content_version: 1, last_approved_content_version: null, media_ids: [], deleted: false,
};
const summary = {
  id, category: draft.category, status: draft.status, title: draft.title,
  offer_type: 'sale', price_egp: null, is_negotiable: false, condition: null,
  version: 1, updated_at: new Date().toISOString(), cover_media_id: null, photo_count: 0,
  rejection_reason: null,
};
const published = {
  ...summary, id: '22222222-2222-4222-8222-222222222222',
  title: 'Sample racket with an extra long listing title to check line wraps',
  status: 'active', condition: 'new', price_egp: 7200, photo_count: 3,
};
let deleted = false;
let attempts = 0;
let shouldFail = true;
const mock = http.createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json');
  const url = req.url?.split('?')[0];
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  const data = raw ? JSON.parse(raw) : {};
  const send = (body) => res.end(JSON.stringify(body));
  if (url === '/auth/v1/settings') return send({ mailer_autoconfirm: false, external: { email: true, google: false } });
  if (url === '/auth/v1/user') return send(user);
  if (url === '/auth/v1/token') return send({
    access_token: token, token_type: 'bearer', expires_in: 3600,
    expires_at: now + 3600, refresh_token: 'synthetic_only', user,
  });
  if (url === '/rest/v1/rpc/get_my_profile_bundle') return send(profile);
  if (url === '/rest/v1/rpc/get_my_account_deletion_request') return send(null);
  if (url === '/rest/v1/rpc/my_featured_boosts') return send([
    {
      id,
      state: 'paused_seller',
      pause_reason: 'draft',
      close_reason: null,
      protected: true,
      pause_exhausted: false,
      minutes: 301,
      remaining_minutes: 301,
      pause_remaining_minutes: 1440,
      pause_until: new Date(Date.now() + 86400000).toISOString(),
      ends_at: new Date(Date.now() + 104460000).toISOString(),
      closed_at: null,
    },
    {
      id: published.id,
      state: 'running',
      pause_reason: null,
      close_reason: null,
      protected: false,
      pause_exhausted: false,
      minutes: 4320,
      remaining_minutes: 4320,
      pause_remaining_minutes: 10080,
      pause_until: null,
      ends_at: new Date(Date.now() + 3 * 86400000).toISOString(),
      closed_at: null,
    },
  ]);
  if (url === '/rest/v1/rpc/get_my_listings') return send(deleted ? [published] : [summary, published]);
  if (url === '/rest/v1/rpc/get_my_listing') return send(data.p_listing_id === id && !deleted ? draft : null);
  if (url === '/rest/v1/rpc/get_listing_metrics') return send({ views: 0, contacts: 0 });
  if (url === '/rest/v1/rpc/delete_listing') {
    assert.equal(data.p_listing_id, id);
    assert.equal(data.p_expected_version, 1);
    attempts++;
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (shouldFail) {
      res.statusCode = 500;
      return send({ code: 'XX000', message: 'Fixture rejected first delete' });
    }
    deleted = true;
    return send({ id, deleted: true, version: 2 });
  }
  res.statusCode = 404;
  return send(null);
});
await new Promise((resolve) => mock.listen(3187, '127.0.0.1', resolve));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', '3188', '--hostname', '127.0.0.1'], {
  stdio: 'ignore',
  env: { ...process.env, FEATURED_ADS_ENABLED:'1', PADELHUB_APP_ORIGIN: origin, PADELHUB_SUPABASE_URL: 'http://127.0.0.1:3187',
    PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_only', PADELHUB_SUPABASE_SERVICE_ROLE_KEY: '' },
});
let browser;
try {
  await expect.poll(async () => {
    try { return (await fetch(origin + '/en/auth/signin')).status; } catch { return 0; }
  }, { timeout: 30000 }).toBe(200);
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && /missing_message|hydration/i.test(message.text())) errors.push(message.text());
  });
  await page.goto(origin + '/en/auth/signin');
  await page.locator('input[name="email"]:visible').fill(user.email);
  await page.locator('input[name="password"]:visible').fill('SyntheticPassword123!');
  await page.locator('button.auth-submit-button:visible').click();
  await page.waitForURL(/\/en\/account/);
  await mkdir('.cache/mobile-my-ads', { recursive: true });
  for (const locale of ['en', 'ar']) {
    profile.account_type = locale === 'en' ? 'business' : 'individual';
    profile.listing_limit = profile.account_type === 'business' ? 20 : 5;
    const { listingEditor: t, photos, buyer, account } = JSON.parse(await readFile(`messages/${locale}.json`, 'utf8'));
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 780 });
      await page.goto(`${origin}/${locale}/account/listings`);
      await expect(page.locator('.seller-listing-card[data-status="draft"]:visible [data-boost-status]')).toContainText(
        locale === 'en' ? 'Paused — Draft or archived' : 'متوقف مؤقتًا — مسودة أو مؤرشف',
      );
      await expect(page.locator('.seller-listing-card[data-status="active"]:visible [data-boost-status]')).toContainText(
        locale === 'en' ? 'Featured — Running' : 'مميّز — شغّال',
      );
      const sellerIdentity = page.locator('.seller-identity-row:visible');
      await expect(sellerIdentity).toContainText(profile.display_name);
      await expect(sellerIdentity.getByText(account[profile.account_type], { exact: true })).toHaveCount(0);
      await expect(page.locator('.seller-readiness-pills:visible')).toContainText(String(profile.listing_limit));
      const ad = page.locator('.seller-listing-card[data-status="draft"]:visible');
      const live = page.locator('.seller-listing-card[data-status="active"]:visible');
      const trigger = ad.getByRole('button', { name: t.delete, exact: true });
      await expect(ad.locator('h3')).toHaveText(photos.rackets);
      await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
      const story = live.getByRole('button', { name: buyer.storyCard, exact: true, includeHidden: true });
      if (width <= 700) await expect(story).toBeHidden();
      else await expect(story).toBeVisible();
      await live.getByRole('button', { name: t.moreActions }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toHaveAccessibleDescription(t.moreActionsHint);
      await expect(dialog.locator('.sr-only')).toContainText(t.moreActionsHint);
      if (width <= 700) {
        const share = dialog.getByRole('button', { name: buyer.storyCard, exact: true });
        await expect(share).toBeVisible();
        if (locale === 'en' && width === 390) {
          // Exercise the share workflow without external sends or filesystem handoff.
          await page.evaluate(() => {
            Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
            Object.defineProperty(navigator, 'share', {
              configurable: true, value: ({ files }) => {
                if (files[0]?.type !== 'image/png') throw new Error('Expected a story PNG');
                return Promise.resolve();
              },
            });
          });
          await share.click();
          await expect(dialog.getByRole('button', { name: buyer.storyCardDownloaded, exact: true })).toBeVisible();
        }
      }
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await trigger.click();
      await expect(dialog.getByRole('heading', { name: t.deleteAdTitle })).toBeVisible();
      await expect(dialog.getByText(t.deleteAdDescription, { exact: true })).toBeVisible();
      await expect(dialog.locator('strong')).toHaveText(photos.rackets);
      await expect(dialog).not.toContainText('listingEditor.');
      const cancel = dialog.getByRole('button', { name: t.deleteCancel, exact: true });
      await expect(cancel).toBeFocused();
      expect(await cancel.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (width === 390) await page.screenshot({ path: `.cache/mobile-my-ads/${locale}.png` });
      await cancel.click();
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
      expect(attempts).toBe(0);
      await page.goto(`${origin}/${locale}/account/listings/${id}`);
      const editor = page.locator('.editor-sections-stack:visible');
      await expect(editor).toBeVisible();
      const dividerGap = width <= 700 ? 16 : 24;
      await expect(editor).toHaveCSS('row-gap', `${dividerGap}px`);
      await expect(editor.locator('#editor-section-pricing')).toHaveCSS('padding-block-start', `${dividerGap}px`);
      await expect(editor.locator('#editor-section-pricing')).toHaveCSS('border-block-start-width', '1px');
      console.log('PASS localized title, mobile story menu, focus, safe cancel and editor divider:', locale, width);
    }
  }
  await page.setViewportSize({ width: 390, height: 780 });
  profile.account_type = 'business';
  await page.goto(origin + '/en/account');
  const identity = page.locator('.profile-hub-name-row:visible');
  await expect(identity).toContainText(profile.display_name);
  await expect(identity.getByText('Business', { exact: true })).toHaveCount(0);
  console.log('PASS account and My Ads labels hidden; listing allowances retained');
  await page.goto(origin + '/en/account/listings');
  const draftCard = page.locator('.seller-listing-card[data-status="draft"]:visible');
  await draftCard.getByRole('button', { name: 'Delete ad', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Delete ad', exact: true }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Delete this ad?' })).toBeVisible();
  expect(attempts).toBe(1);
  await expect(draftCard).toBeAttached();
  shouldFail = false;
  await dialog.getByRole('button', { name: 'Delete ad', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(draftCard).toHaveCount(0);
  expect(attempts).toBe(2);
  expect(errors).toEqual([]);
  console.log('PASS synthetic delete failure, retry, and confirmed removal; no real ads changed');
} finally {
  await browser?.close();
  app.kill();
  mock.closeAllConnections();
  await new Promise((resolve) => mock.close(resolve));
}
