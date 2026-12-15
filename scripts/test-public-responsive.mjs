import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { chromium, expect } from '@playwright/test';

// Run after a production build. Only synthetic ads and profiles are used.
const origin = 'http://127.0.0.1:3214';
const handle = 'long_handle_fixture_2026';
const uuid = (n) => `44444444-4444-4444-8444-${String(n).padStart(12, '0')}`;
const fixture = (locale) => {
  const ar = locale === 'ar';
  const seller = {
    display_name: ar ? 'معدات البادل لأعضاء النادي وعشاق اللعبة' : 'Padel equipment for local club players and collectors',
    username: handle, account_type: 'business',
  };
  const ads = Array.from({ length: 6 }, (_, index) => ({
    id: uuid(index + (ar ? 11 : 1)), title: ar
      ? 'مضرب بادل إصدار النادي الموسمي إصدار خاص بمواصفات إضافية'
      : 'Limited club edition padel racket with an extra-long specification title',
    category: 'rackets', status: 'active', brand_slug: 'adidas', brand_custom: null, model: 'Fixture edition',
    description: ar ? 'متوفر للمعاينة في النادي.' : 'Available for inspection at the club.',
    governorate_slug: 'giza', district_text: null, condition: 'used', condition_disclosure: 'Synthetic wear',
    offer_type: 'sale', price_egp: 99999, is_negotiable: true, swap_preference: null,
    racket_damage_repair_disclosure: 'Synthetic inspection note', racket_year: null, racket_shape: null,
    racket_weight_grams: null, racket_purchase_date: null, shoe_size_eu: null,
    balls_quantity_packaging: null, balls_availability_note: null, meetup_inspect_ok: true,
    last_confirmed_available_at: null, media_ids: [uuid(101), uuid(102)], published_at: new Date().toISOString(), seller,
  }));
  return { ads, profile: { ...seller, public_id: uuid(201), governorate_slug: 'giza',
    district_text: 'InternationalClubDistrictWithoutBreaks'.repeat(2),
    favorite_racket: 'SupportersEditionModelIdentifierWithoutBreaks'.repeat(2),
    bio: ar ? 'إعلانات معدات البادل في مصر.' : 'A storefront for club equipment in Egypt.',
    items: ads, total: ads.length } };
};

let data = fixture('en');
const mock = http.createServer(async (req, res) => {
  const path = new URL(req.url, origin).pathname;
  let payload = null;
  if (path.endsWith('/search_public_listings')) payload = { items: data.ads, total: data.ads.length };
  if (path.endsWith('/browse_featured_listings')) payload = { items: data.ads, total: data.ads.length, featured_count: 1, snapshot: Date.now() };
  if (path.endsWith('/get_public_listing')) payload = data.ads[0];
  if (path.endsWith('/get_public_profile')) payload = data.profile;
  if (path === '/auth/v1/settings') payload = { mailer_autoconfirm: false, external: { email: true, google: true } };
  res.writeHead(payload ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(payload));
});
await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', '3214', '--hostname', '127.0.0.1'], {
  stdio: 'inherit', env: { ...process.env, FEATURED_ADS_ENABLED: '1', PADELHUB_APP_ORIGIN: origin,
    PADELHUB_SUPABASE_URL: `http://127.0.0.1:${mock.address().port}`,
    PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_only',
    PADELHUB_SUPABASE_SERVICE_ROLE_KEY: '', NEXT_PUBLIC_CLARITY_PROJECT_ID: '' },
});
let browser;
try {
  await expect.poll(async () => {
    try { return (await fetch(`${origin}/en/about`)).status; } catch { return 0; }
  }, { timeout: 30_000 }).toBe(200);
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined });
  for (const locale of ['en', 'ar']) {
    data = fixture(locale);
    for (const width of [320, 390, 768, 1024, 1440]) {
      const mobile = width <= 768;
      const context = await browser.newContext({ viewport: { width, height: mobile ? 720 : 900 }, isMobile: mobile, hasTouch: mobile });
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/media/')) {
          return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#1a3769"/></svg>' });
        }
        if (url.pathname.startsWith('/api/analytics/')) return route.fulfill({ status: 204 });
        if (url.pathname.startsWith('/api/contact/')) return route.fulfill({ body: 'Loopback contact fixture' });
        return route.continue();
      });
      try {
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));
        const noOverflow = async (label) => {
          const sizes = await page.evaluate(() => ({
            viewport: document.documentElement.clientWidth,
            content: Math.max(document.body.scrollWidth, document.documentElement.scrollWidth),
          }));
          let overflowing = [];
          if (sizes.content > sizes.viewport + 1) {
            overflowing = await page.locator('main').evaluate(el => [...el.querySelectorAll('*')]
              .filter(node => node.getBoundingClientRect().width > 0)
              .filter(node => (node.getBoundingClientRect().x < -2 || node.getBoundingClientRect().right > innerWidth + 2)
                && !node.closest('.quick-filter-rail, .quick-chip-rail, .gallery-thumbs'))
              .map(node => node.getAttribute('class') || node.tagName).slice(0, 15));
          }
          assert.ok(sizes.content <= sizes.viewport + 1, `${locale} ${width}px ${label}: ${JSON.stringify({ sizes, overflowing })}`);
        };
        await page.goto(`${origin}/${locale}`);
        const featured = page.locator('[data-featured]');
        await expect(featured).toBeVisible();
        if (width <= 700) {
          await page.goto(`${origin}/${locale}?q=fixture`);
          const toolbar = page.locator('.feed-top-bar');
          await expect(toolbar).toBeVisible();
          const boxes = await toolbar.locator('h1, .category-link, .feed-saved-mobile-btn').evaluateAll(nodes =>
            nodes.filter(node => node.getClientRects().length).map(node => {
              const box = node.getBoundingClientRect();
              return [Math.round(box.y + box.height / 2), Math.round(box.height)];
            }));
          assert.equal(boxes.length, 4);
          const centers = boxes.map(([center]) => center);
          assert.ok(Math.max(...centers) - Math.min(...centers) <= 2, `Filtered toolbar should be one row: ${JSON.stringify({ locale, width, boxes })}`);
          await page.goto(`${origin}/${locale}`);
          await expect(featured).toBeVisible();
        }
        await noOverflow('home feed');
        const grid = page.locator(width <= 700 ? '[data-view-target="grid"]' : '[data-view-option="grid"]');
        await grid.click();
        await expect(page.locator('[data-marketplace-view="grid"]')).toBeVisible();
        await noOverflow('home grid');
        await featured.locator('.card-photo-link').click();
        await expect(page.locator('.detail-buy-box')).toBeVisible();
        await noOverflow('equipment detail');
        const similar = page.locator('.detail-similar-section');
        await expect(similar).toBeVisible();
        const spacing = width >= 1024 ? 24 : 16;
        await expect(similar).toHaveCSS('margin-block-start', `${spacing}px`);
        await expect(similar).toHaveCSS('padding-block-start', `${spacing}px`);
        await expect(similar).toHaveCSS('border-block-start-width', '1px');
        await page.locator('a.detail-seller-link').click();
        const heading = page.locator('.storefront-copy h1');
        await expect(heading).toHaveText(data.profile.display_name);
        await noOverflow('public storefront');
        await expect(page.locator('.storefront-meta-item bdi').first()).toHaveText(data.profile.district_text);
        await expect(page.locator('.storefront-meta-item bdi').last()).toHaveText(data.profile.favorite_racket);
        await expect(page.locator('.storefront-controls .report-trigger')).toBeVisible();
        await page.goto(`${origin}/${locale}/auth/signin`);
        const divider = page.locator('.auth-divider');
        await expect(divider).toBeVisible();
        const authGaps = await divider.evaluate((rule) => {
          const google = document.querySelector('.auth-google-button');
          const emailForm = document.querySelector('.auth-form-panel .account-form');
          const { top, bottom } = rule.getBoundingClientRect();
          return [Math.round(top - google.getBoundingClientRect().bottom),
            Math.round(emailForm.getBoundingClientRect().top - bottom),
            getComputedStyle(rule, '::before').height, getComputedStyle(rule, '::after').height];
        });
        assert.deepEqual(authGaps, [16, 16, '1px', '1px']);
        await noOverflow('sign-in');
        assert.deepEqual(errors, []);
        console.log(`PASS ${locale}/${width} feed, grid, featured -> detail -> public storefront`);
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser?.close();
  app.kill();
  mock.close();
}
