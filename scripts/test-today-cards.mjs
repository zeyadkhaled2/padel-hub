import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';

// Against a local production build only. No hosted data or real contact.
const baseline = process.env.TODAY_BASELINE === '1';
const appPort = Number(process.env.TODAY_APP_PORT ?? 3494);
const origin = `http://127.0.0.1:${appPort}`;
const captureDir = process.env.TODAY_CAPTURE_DIR;
const cDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', dateStyle: 'short' });
const now = Date.now();
const today = cDate.format(now);
let lo = now - 30 * 3_600_000, hi = now;
while (hi - lo > 1) {
  const middle = Math.floor((lo + hi) / 2);
  if (cDate.format(middle) === today) hi = middle;
  else lo = middle;
}
const timestamp = [
  new Date(hi).toISOString(), new Date(lo).toISOString(), null,
  new Date(now + 3_600_000).toISOString(), 'invalid', new Date(now).toISOString(),
];
const ids = timestamp.map((_, i) => `11111111-1111-4111-8111-11111111111${i}`);
const listings = timestamp.map((published_at, i) => ({
  id: ids[i], title: ['Nox AT10 Genius', 'Bullpadel Vertex 04', 'Head Speed Motion',
    'Adidas Metalbone', 'Babolat Air Viper', 'Kuikma Precision'][i],
  status: 'active', category: 'rackets', brand_slug: 'adidas', brand_custom: null,
  model: 'Demo', description: null, governorate_slug: i % 2 ? 'giza' : 'cairo',
  zone_slug: i % 2 ? 'sheikh_zayed' : 'new_cairo', district_text: null,
  condition: i % 2 ? 'used' : 'new', condition_disclosure: null, offer_type: i === 0 ? 'swap' : 'sale',
  price_egp: i === 0 ? null : 4300 + 1000 * i, is_negotiable: false, swap_preference: null,
  racket_damage_repair_disclosure: null, racket_year: null, racket_shape: null,
  racket_weight_grams: null, racket_purchase_date: null, shoe_size_eu: null,
  balls_quantity_packaging: null, balls_availability_note: null,
  last_confirmed_available_at: null, published_at,
  media_ids: ['22222222-2222-4222-8222-222222222222'],
  seller: { display_name: 'Court Gear', username: 'court_gear', account_type: 'individual' },
}));
const cover = await readFile('public/images/category-preview/racket.webp');
let featured = false;
const mock = http.createServer(async (req, res) => {
  // Consume the request before responding to the local runtime's PostgREST client.
  for await (const chunk of req) { void chunk; }
  res.setHeader('content-type', 'application/json');
  const send = body => res.end(JSON.stringify(body));
  if (req.url?.startsWith('/rest/v1/rpc/search_public_listings')) {
    return send({ items: listings, total: listings.length });
  }
  if (req.url?.startsWith('/rest/v1/rpc/browse_featured_listings')) {
    if (!featured) return send(null);
    const remainder = listings.map((ad, index) => ({
      ...ad, id: `11111111-1111-4111-8111-22222222222${index}`,
    }));
    const ranked = [...listings, ...remainder];
    return send({ items: ranked, total: ranked.length, featured_count: 2, snapshot: now });
  }
  res.statusCode = 404;
  return send(null);
});
await new Promise(resolve => mock.listen(0, '127.0.0.1', resolve));
const mockOrigin = `http://127.0.0.1:${mock.address().port}`;
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', String(appPort), '--hostname', '127.0.0.1'], {
  stdio: 'ignore',
  env: { ...process.env, FEATURED_ADS_ENABLED: '1', PADELHUB_APP_ORIGIN: origin,
    PADELHUB_SUPABASE_URL: mockOrigin, PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_only',
    PADELHUB_SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_synthetic_only' },
});
let browser;
const todayText = { en: 'Today', ar: 'اليوم' };
const todaySelector = '[data-listing-today="true"]';
try {
  await expect.poll(async () => {
    try { return (await fetch(origin + '/en')).status; } catch { return 0; }
  }, { timeout: 40_000 }).toBe(200);
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined });
  if (captureDir) await mkdir(captureDir, { recursive: true });
  for (const width of baseline ? [390] : [320, 390]) {
    for (const locale of ['en', 'ar']) {
      for (const theme of ['light', 'dark']) {
        const context = await browser.newContext({ viewport: {width, height: 844}, deviceScaleFactor: 2, reducedMotion: 'reduce' });
        try {
          const page = await context.newPage();
          await page.addInitScript(mode => localStorage.setItem('theme', mode), theme);
          await page.route('**/api/media/**', route => route.fulfill({ contentType: 'image/webp', body: cover }));
          await page.goto(`${origin}/${locale}`);
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
          const grid = page.locator('[data-marketplace-view="grid"]');
          const card = index => grid.locator(`article[data-listing-id="${ids[index]}"]`);
          await expect(grid.locator('.listing-card')).toHaveCount(6);
          await expect(card(0).locator('.grid-card-save-btn')).toBeVisible();
          await expect(card(0).locator('.card-overlay-pill')).toHaveCount(2);
          const badge = baseline ? '.card-photo-fresh-badge' : todaySelector;
          await expect(card(0).locator(badge)).toHaveText(todayText[locale]);
          await expect(card(1).locator(badge)).toHaveCount(baseline ? 1 : 0);
          for (const invalid of [2, 3, 4]) await expect(card(invalid).locator(badge)).toHaveCount(0);
          if (!baseline) {
            await expect(card(0).locator('.public-photo').locator(todaySelector)).toHaveCount(0);
            await expect(card(0).locator('.card-footer .location').locator(todaySelector)).toBeVisible();
            await expect(card(0).locator('.listing-place-time-separator')).toHaveCount(1);
            const place = card(0).locator('.listing-place-time-label');
            const seller = card(0).locator('.card-seller-name');
            await expect(place).toHaveText(locale === 'ar' ? /القاهرة/ : /Cairo/);
            await expect(seller).toHaveText('Court Gear');
            const fits = locator => locator.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.clientWidth > 0);
            assert(await fits(place), 'Named Cairo zone should remain readable at this width');
            assert(await fits(seller), 'Short seller name should remain readable at this width');
            const metrics = await card(0).locator(todaySelector).evaluate(el => {
              const text = getComputedStyle(el).color;
              let parent = el;
              let bg = getComputedStyle(parent).backgroundColor;
              while (parent.parentElement && (bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent')) {
                parent = parent.parentElement;
                bg = getComputedStyle(parent).backgroundColor;
              }
              const lum = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(n => n / 255)
                .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
                .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
              const a = lum(text), b = lum(bg);
              const rect = el.getBoundingClientRect(), cardBounds = el.closest('article').getBoundingClientRect();
              return { ratio: (Math.max(a, b) + 0.05)/(Math.min(a, b) + 0.05),
                overflow: document.documentElement.scrollWidth > innerWidth + 1
                  || rect.left < cardBounds.left - 1 || rect.right > cardBounds.right + 1
                  || el.scrollWidth > el.clientWidth + 1 };
            });
            assert(metrics.ratio >= 4.5 && !metrics.overflow, JSON.stringify(metrics));
            console.log(`Grid ${width} ${locale} ${theme} Today contrast ${metrics.ratio.toFixed(2)}:1`);
          }
          if (captureDir && width === 390) {
            await card(0).scrollIntoViewIfNeeded();
            for (const i of [0, 1]) {
              const photo = card(i).locator('.card-photo-img');
              await expect.poll(() => photo.evaluate(el => el.complete && el.naturalWidth > 0)).toBe(true);
              await expect(photo).toHaveClass(/is-loaded/);
            }
            await page.evaluate(async () => document.fonts.ready);
            await page.screenshot({ path: path.join(captureDir, `Today-${baseline ? 'before' : 'after'}-${locale}-${theme}-390.png`), animations: 'disabled' });
          }
          if (!baseline) {
            await page.locator('[data-view-target="feed"]:visible').click();
            const feed = page.locator('[data-marketplace-view="feed"]');
            await expect(feed.locator(`article[data-listing-id="${ids[0]}"] .feed-post-meta ${todaySelector}`)).toHaveText(todayText[locale]);
            await expect(feed.locator(`article[data-listing-id="${ids[1]}"] ${todaySelector}`)).toHaveCount(0);
            featured = true;
            try {
              await page.goto(`${origin}/${locale}?category=rackets`);
              const promoted = page.locator('[data-featured]');
              await expect(promoted.locator(`article[data-listing-id="${ids[0]}"] small ${todaySelector}`)).toHaveText(todayText[locale]);
              await expect(promoted.locator(`article[data-listing-id="${ids[1]}"] ${todaySelector}`)).toHaveCount(0);
            } finally {
              featured = false;
            }
          }
        } finally {
          await context.close();
        }
      }
    }
  }
  console.log(`PASS ${baseline ? 'before captures' : 'Cairo-day Grid, Feed and Featured at 320/390px in EN/AR and both themes'}`);
} finally {
  await browser?.close();
  app.kill();
  mock.closeAllConnections();
  await new Promise(resolve => mock.close(resolve));
}
