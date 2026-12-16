import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { chromium, expect } from '@playwright/test';

// Runs against a production build with a synthetic project, no Microsoft traffic.
const origin = 'http://127.0.0.1:3264';
const id = '11111111-1111-4111-8111-111111111111';
const item = {
  id, title: 'Synthetic listing', category: 'shoes', status: 'active',
  brand_slug: 'adidas', brand_custom: null, model: 'Court', description: 'Synthetic only',
  governorate_slug: 'cairo', district_text: null, condition: 'used', condition_disclosure: 'Used',
  offer_type: 'sale', price_egp: 3200, is_negotiable: false, swap_preference: null,
  racket_damage_repair_disclosure: null, racket_year: null, racket_shape: null,
  racket_weight_grams: null, racket_purchase_date: null, shoe_size_eu: 44.5,
  balls_quantity_packaging: null, balls_availability_note: null, last_confirmed_available_at: null,
  published_at: new Date().toISOString(), media_ids: [],
  seller: { display_name: 'Sample Seller', username: 'synthetic', account_type: 'individual' },
};
const mock = createServer((req, res) => {
  req.resume();
  res.setHeader('content-type', 'application/json');
  const send = (body) => res.end(JSON.stringify(body));
  const path = req.url?.split('?')[0];
  if (path === '/rest/v1/rpc/get_public_listing') return send(item);
  if (path === '/rest/v1/rpc/search_public_listings') return send({ items: [item], total: 1 });
  if (path === '/rest/v1/rpc/record_listing_metric') return send(null);
  if (path === '/auth/v1/settings') return send({ external: { email: true, google: false } });
  res.statusCode = 404;
  return send(null);
});
await new Promise(resolve => mock.listen(3263, '127.0.0.1', resolve));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3264', '-H', '127.0.0.1'], {
  stdio: 'ignore', env: { ...process.env, VERCEL_ENV: '', PADELHUB_APP_ORIGIN: origin,
    PADELHUB_SUPABASE_URL: 'http://127.0.0.1:3263', PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    PADELHUB_SUPABASE_SERVICE_ROLE_KEY: '', CLARITY_PROJECT_ID: 'fixtureonly' },
});
let browser;
try {
  await expect.poll(async () => {
    try { return (await fetch(origin + '/en')).status; } catch { return 0; }
  }, { timeout: 30000 }).toBe(200);
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const tagRequests = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.hostname === 'www.clarity.ms' && url.pathname === '/tag/fixtureonly') {
      tagRequests.push(url.href);
      return route.fulfill({ contentType: 'application/javascript', body: 'window.clarityFixtureLoaded = true;' });
    }
    return route.abort();
  });
  const path = '/en/equipment/' + id;
  const consent = page.locator('[data-clarity-consent]');
  const tag = page.locator('#clarity-script');
  const openSettings = async () => {
    if (!await consent.locator('details').evaluate(el => el.open)) await consent.locator('summary').click();
  };
  const choice = 'raketna:clarity-consent:v1';
  const permission = () => page.evaluate(() => Array.from(window.clarity.q[0]));
  for (const [locale, width] of [['en', 320], ['ar', 320], ['en', 1440], ['ar', 390]]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(origin + '/' + locale + '/equipment/' + id);
    await expect(consent.getByRole('button')).toHaveCount(2);
    assert(await consent.evaluate(el => {
      const [allow, deny] = [...el.querySelectorAll('button')].map(b => b.getBoundingClientRect());
      return allow.height >= 44 && deny.height >= 44 &&
        Math.abs(allow.width - deny.width) <= 1 && Math.abs(allow.y - deny.y) <= 1 &&
        allow.left >= 0 && deny.left >= 0 && allow.right <= innerWidth && deny.right <= innerWidth;
    }), locale + ' ' + width + 'px: equally sized consent controls stay in their row');
    await expect(tag).toHaveCount(0);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + '/en?q=fixture');
  await page.locator('a[href^="/en/equipment/"]').first().click();
  await expect(page).toHaveURL(origin + path);
  assert.equal(await page.evaluate(() => document.referrer), origin + '/');
  await expect(page.getByRole('heading', { name: 'Synthetic listing' })).toBeVisible();
  await expect(consent.getByRole('button', { name: 'Allow analytics' })).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-clarity-mask', 'true');
  await expect(tag).toHaveCount(0);
  await consent.getByRole('button', { name: 'Don’t allow' }).click();
  await page.reload();
  assert.equal(await page.evaluate(key => localStorage.getItem(key), choice), 'deny');
  await expect(tag).toHaveCount(0);
  assert.equal(tagRequests.length, 0);

  await openSettings();
  await consent.getByRole('button', { name: 'Allow analytics' }).click();
  await expect(tag).toHaveCount(1);
  await expect.poll(() => tagRequests.length).toBe(1);
  assert.deepEqual(await permission(), ['consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' }]);
  await page.evaluate(() => { window.clarityDocumentMarker = true; });
  await openSettings();
  await consent.getByRole('link', { name: 'Privacy policy' }).click();
  await expect(page).toHaveURL(origin + '/en/privacy');
  await expect(consent).toHaveCount(0);
  assert.equal(await page.evaluate(() => window.clarityDocumentMarker), undefined, 'Leaving listing swaps the document');

  for (const route of ['/en', '/en/auth/signin', '/en/account', '/en/admin', '/en/@synthetic', path + '?q=private']) {
    await page.goto(origin + route);
    await expect(tag).toHaveCount(0);
    assert.equal(tagRequests.length, 1, route + ' never sends a tag request');
  }

  await page.goto(origin + '/ar/equipment/' + id);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect.poll(() => tagRequests.length).toBe(2);
  await openSettings();
  await Promise.all([
    page.waitForEvent('domcontentloaded'),
    consent.getByRole('button', { name: 'عدم السماح' }).click(),
  ]);
  assert.equal(await page.evaluate(key => localStorage.getItem(key), choice), 'deny');
  await expect(tag).toHaveCount(0);
  assert.equal(tagRequests.length, 2, 'Revoking must not start a new recorder');
  console.log('PASS Clarity opt-in/revoke, masked DOM, AR/EN, scoped requests and full document boundary');
} finally {
  await browser?.close();
  app.kill();
  mock.closeAllConnections();
  await new Promise(resolve => mock.close(resolve));
}
