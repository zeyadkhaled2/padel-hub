import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import http from 'node:http';
import { chromium } from '@playwright/test';

// No network writes; check the built app with synthetic auth settings on loopback.
const routes = ['', '/about', '/plans', '/privacy', '/terms', '/refund-policy', '/auth/signin',
  '/auth/signup', '/auth/forgot-password', '/auth/reset-password?error=invalid', '/does-not-exist'];
const widths = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920];
const port = 3246;
const origin = `http://127.0.0.1:${port}`;
const mock = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.url === '/auth/v1/settings') return res.end(JSON.stringify({ external: { email: true, google: true }, mailer_autoconfirm: false }));
  res.statusCode = 404;
  res.end('{}');
});
await new Promise(resolve => mock.listen(0, '127.0.0.1', resolve));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], {
  cwd: process.env.PLAYWRIGHT_APP_DIR || process.cwd(),
  env: { ...process.env,
    PADELHUB_APP_ORIGIN: origin,
    PADELHUB_SUPABASE_URL: `http://127.0.0.1:${mock.address().port}`,
    PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_only',
    PADELHUB_SUPABASE_SERVICE_ROLE_KEY: '',
    PADELHUB_SUPPORT_WHATSAPP_E164: '+201000000000',
  },
  stdio: ['ignore', 'inherit', 'inherit'],
});
let browser;
try {
  for (let i = 0; i < 60; i++) {
    try { await fetch(origin + '/en/privacy'); break; } catch {}
    if (i === 59) throw Error('Local app did not start.');
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined });
  const context = await browser.newContext({ viewport: { width: 320, height: 780 } });
  await context.route('**/*', route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
  const page = await context.newPage();
  const issues = [];
  let count = 0;
  page.on('pageerror', err => issues.push(`${page.url()}: ${err.message}`));
  const screenshotDir = process.env.RESPONSIVE_SCREENSHOT_DIR;
  if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
  for (const locale of ['en', 'ar']) {
    for (const route of routes) {
      const url = `/${locale}${route}`;
      await page.setViewportSize({ width: 320, height: 780 });
      await page.goto(origin + url);
      await page.locator('main').first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      for (const width of widths) {
        await page.setViewportSize({ width, height: width >= 768 ? 900 : 780 });
        const metrics = await page.evaluate(() => {
          const outside = (r) => r.width > 0 && (r.left < -1 || r.right > innerWidth + 1);
          const offenders = [...document.querySelectorAll('header a, header button, main button, main a.button, main input, footer a, .mobile-bottom-nav a')]
            .filter(el => outside(el.getBoundingClientRect()))
            .filter(el => !el.closest('.quick-filter-rail, [data-viewport], [data-carousel-viewport]'))
            .filter(el => getComputedStyle(el).position !== 'absolute')
            .map(el => el.className.toString().slice(0, 85));
          return { width: document.documentElement.scrollWidth, offenders, dir: document.documentElement.dir };
        });
        if (metrics.width > width + 1 || metrics.offenders.length) issues.push(`${url} @${width}: ${JSON.stringify(metrics)}`);
        assert.equal(metrics.dir, locale === 'ar' ? 'rtl' : 'ltr');
        if (route === '/plans' && width >= 1024) {
          const rows = await page.locator('.plan-cta').evaluateAll(controls =>
            controls.map(control => control.getBoundingClientRect().top)
          );
          if (rows.length !== 3 || Math.max(...rows) - Math.min(...rows) > 1) {
            issues.push(`${url} @${width}: pricing actions are misaligned (${rows.join(', ')})`);
          }
        }
        if (route === '/plans' && locale === 'ar' && width === 320) {
          const handles = await page.locator('.plan-handle[dir="ltr"]').allTextContents();
          if (handles.join(',') !== '/@username,@username') issues.push(`${url}: mixed-direction handles not isolated`);
        }
        if (route.startsWith('/auth/reset-password') && width === 320) {
          const primary = page.locator('main .auth-recovery-actions .primary');
          if (await primary.count() !== 1) {
            issues.push(`${url}: missing single primary recovery action`);
          } else {
            const size = await primary.boundingBox();
            if (!size || size.height < 44) issues.push(`${url}: recovery action is below the tap height`);
            await Promise.all([
              page.waitForURL(`**/${locale}/auth/forgot-password`),
              primary.click(),
            ]);
            await page.goto(origin + url);
          }
        }
        if (width <= 430) {
          const footerTargets = await page.locator('.footer-links a, .footer-legal-links a, .footer-social-link')
            .evaluateAll(links => links.map(link => link.getBoundingClientRect().height));
          if (footerTargets.some(height => height < 44)) issues.push(`${url} @${width}: footer tap target under 44px`);
        }
        if (screenshotDir && [320, 1440].includes(width)) {
          const filename = `${locale}-${route.split('?')[0].replaceAll('/', '-').slice(1) || 'home'}-${width}.png`;
          await page.screenshot({ path: `${screenshotDir}/${filename}`, animations: 'disabled', fullPage: true });
        }
        count++;
      }
    }
  }
  assert.deepEqual(issues, [], issues.join('\n'));
  console.log(`PASS: ${count} checks across ${routes.length} surfaces, 9 widths and 2 locales.`);
} finally {
  if (browser) await browser.close();
  app.kill();
  mock.close();
}
