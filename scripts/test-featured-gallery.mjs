import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { chromium, expect } from '@playwright/test';

// Run after npm run build. All ads, images, analytics and redirects are loopback fixtures.
const origin = 'http://127.0.0.1:3203';
const uuid = (n) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
const fixtures = Array.from({ length: 18 }, (_, index) => ({
  id: uuid(index + 1), title: `Carousel fixture ${index + 1}`,
  category: 'shoes', status: 'active', brand_slug: 'adidas', brand_custom: null,
  model: 'Barricade', description: 'Synthetic test listing', governorate_slug: 'giza', district_text: null,
  condition: 'used', condition_disclosure: 'Synthetic wear', offer_type: 'sale',
  price_egp: 3200, is_negotiable: false, swap_preference: null,
  racket_damage_repair_disclosure: null, racket_year: null, racket_shape: null, racket_weight_grams: null,
  racket_purchase_date: null, shoe_size_eu: 44.5, balls_quantity_packaging: null,
  balls_availability_note: null, last_confirmed_available_at: null,
  media_ids: index === 1 ? [uuid(104)] : index === 2 ? [] : [uuid(101), uuid(102), uuid(103)],
  published_at: new Date().toISOString(),
  seller: { display_name: 'Fixture merchant', username: 'fixture', account_type: 'business' },
}));
const mock = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const args = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
  const path = new URL(req.url, origin).pathname;
  const data = path.endsWith('/browse_featured_listings')
    ? { items: fixtures, total: fixtures.length, featured_count: 3, snapshot: Date.now() }
    : path.endsWith('/search_public_listings')
      ? { items: fixtures, total: fixtures.length }
      : path.endsWith('/get_public_listing')
        ? fixtures.find((ad) => Object.values(args).includes(ad.id)) ?? null
        : null;
  res.writeHead(data === null ? 404 : 200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(data));
});
await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', '3203', '--hostname', '127.0.0.1'], {
  stdio: 'inherit',
  env: { ...process.env, FEATURED_ADS_ENABLED: '1', PADELHUB_APP_ORIGIN: origin,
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
  for (const locale of ['en', 'ar']) for (const mobile of [true, false]) {
    const width = mobile ? 390 : 1440;
    const context = await browser.newContext({ viewport: { width, height: 850 }, isMobile: mobile, hasTouch: mobile });
    let clicks = 0;
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith('/api/media/')) {
        return route.fulfill({ contentType: 'image/svg+xml',
          body: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="${url.pathname.endsWith('102') ? 'blue' : 'red'}"/></svg>` });
      }
      if (url.pathname.endsWith('/whatsapp-click')) { clicks++; return route.fulfill({ status: 204 }); }
      if (url.pathname.startsWith('/api/contact/')) return route.fulfill({ body: 'Synthetic destination' });
      return route.continue();
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const session = mobile ? await context.newCDPSession(page) : null;
      await page.goto(`${origin}/${locale}`);
      const featured = page.locator('[data-featured]');
      const ad = (index) => featured.locator(`article[data-listing-id="${uuid(index)}"]`);
      const card = ad(1);
      const stage = card.locator('.card-photo-stage');
      const photo = stage.locator('.card-photo-img');
      const photoIs = (index) => expect(photo).toHaveAttribute('src', new RegExp(`${uuid(index)}\\?listing=${uuid(1)}&variant=card$`));
      const swipe = async (dx, dy) => {
        const box = await stage.boundingBox();
        const x = Math.round(box.x + box.width / 2 - dx / 2);
        const y = Math.round(box.y + box.height / 2 - dy / 2);
        const dispatch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
        await dispatch('touchStart', [{ x, y }]);
        for (let step = 1; step <= 6; step++) {
          await dispatch('touchMove', [{ x: Math.round(x + dx * step / 6), y: Math.round(y + dy * step / 6) }]);
        }
        await dispatch('touchEnd', []);
      };

      await expect(featured.locator('article')).toHaveCount(3);
      await expect(ad(2).locator('.card-photo-dot')).toHaveCount(0);
      await expect(ad(3).locator('.card-photo-stage')).toHaveCount(0);
      await expect(ad(3).locator('a[href*="/equipment/"]').first()).toHaveAttribute('href', new RegExp(`/equipment/${uuid(3)}$`));
      await photoIs(101);
      await stage.scrollIntoViewIfNeeded();
      await expect(photo).toHaveClass(/is-loaded/);
      if (mobile) {
        const next = locale === 'ar' ? 64 : -64;
        const row = featured.locator('article').first().locator('..');
        const initialRowOffset = await row.evaluate((el) => el.scrollLeft);
        await swipe(next, 0);
        await photoIs(102);
        await expect(photo).toHaveClass(/is-loaded/);
        if (process.env.FEATURED_GALLERY_SCREENSHOTS) {
          await page.screenshot({ path: `${process.env.FEATURED_GALLERY_SCREENSHOTS}/featured-gallery-${locale}.png` });
        }
        await expect(page).toHaveURL(`${origin}/${locale}`);
        assert.equal(await row.evaluate((el) => el.scrollLeft), initialRowOffset);
        await swipe(-next, 0);
        await photoIs(101);
        await swipe(-next, 0);
        await photoIs(103);
        await expect(page).toHaveURL(`${origin}/${locale}`);
        const initialScroll = await page.evaluate(() => window.scrollY);
        await swipe(0, -70);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(initialScroll);
        await photoIs(103);
      } else {
        const next = card.locator('.card-photo-nav.is-next');
        await expect(next).toHaveCSS('opacity', '1');
        await next.click();
        await photoIs(102);
        await card.locator('.card-photo-nav.is-prev').press('Enter');
        await photoIs(101);
      }
      await card.locator('.card-photo-dot').last().click();
      await photoIs(103);
      await expect(page).toHaveURL(`${origin}/${locale}`);
      assert.equal(clicks, 0);
      assert.deepEqual(errors, []);
      const switcher = page.locator(mobile ? '[data-view-target="grid"]' : '[data-view-option="grid"]');
      await switcher.click();
      await expect(page.locator('[data-marketplace-view="grid"]')).toBeVisible();
      await expect(page.locator(`.listing-card[data-listing-id="${uuid(4)}"] .card-photo-stage`)).toBeVisible();
      await expect(card.locator('.card-photo-stage')).toBeVisible();
      await card.locator('.card-photo-link').click();
      await expect(page).toHaveURL(new RegExp(`/equipment/${uuid(1)}$`));
      assert.equal(clicks, 0);
      await page.goBack();
      await expect(card).toBeVisible();
      const contact = card.locator('a[href^="/api/contact/"]');
      await contact.click();
      await expect(page).toHaveURL(new RegExp(`/api/contact/${uuid(1)}`));
      await expect.poll(() => clicks).toBe(1);
      console.log(`PASS ${locale} ${mobile ? 'mobile swipe + vertical scroll' : 'desktop arrow + keyboard'}; photo link, dots, grid and analytics isolation`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser?.close();
  app.kill();
  mock.close();
}
