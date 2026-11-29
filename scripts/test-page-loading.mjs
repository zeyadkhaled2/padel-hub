import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

// Controlled server-side delays, never artificial production loading timers.
const origin = 'http://127.0.0.1:3196';
let pending = [];
const release = () => {
  const waiting = pending; pending = [];
  for (const res of waiting) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ mailer_autoconfirm: false, external: { email: true, google: false } }));
  }
};
const mock = http.createServer((req, res) => {
  req.resume();
  if (req.url === '/auth/v1/settings') pending.push(res);
  else { res.writeHead(404); res.end('{}'); }
});
await new Promise(resolve => mock.listen(3195, '127.0.0.1', resolve));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', '3196', '--hostname', '127.0.0.1'], {
  windowsHide: true, stdio: 'ignore', env: {
    ...process.env, PADELHUB_APP_ORIGIN: origin, PADELHUB_SUPABASE_URL: 'http://127.0.0.1:3195',
    PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_only', PADELHUB_SUPABASE_SERVICE_ROLE_KEY: '',
  },
});
let browser;
let activePage;
try {
  await expect.poll(async () => { try { return (await fetch(`${origin}/en/demo`)).status; } catch { return 0; } }, { timeout: 30000 }).toBe(200);
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  await mkdir('.cache/page-loading', { recursive: true });
  for (const locale of ['en', 'ar']) for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
    const messages = JSON.parse(await readFile(`messages/${locale}.json`, 'utf8'));
    const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme: theme });
    activePage = page;
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${origin}/${locale}/demo`);
    await page.locator(`.theme-switch input[value="${theme}"]`).check();
    // Hold the first account RSC request to exercise the unprefetched link feedback.
    let held;
    await page.route(`**/${locale}/account?*`, route => { held = route; });
    await page.locator('.site-nav').getByRole('link', { name: messages.shell.account }).click();
    await expect.poll(() => Boolean(held)).toBe(true);
    await expect(page.locator('.route-progress')).toHaveCount(1);
    await held.continue();
    await page.unroute(`**/${locale}/account?*`);
    await expect(page.locator('.page-loading')).toBeVisible();
    await expect.poll(() => pending.length).toBeGreaterThan(0);
    await expect(page.locator('main:visible')).toHaveCount(1);
    await expect(page.locator('form.account-form:visible')).toHaveCount(0);
    await expect(page.getByRole('status', { name: '' })).toContainText(messages.shell.pageLoading);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await page.locator('.page-loading-spinner').evaluate(el => getComputedStyle(el).animationName)).toBe('none');
    if (width !== 768) await page.screenshot({ path: `.cache/page-loading/${locale}-${width}-${theme}.png` });
    release();
    await expect(page.getByRole('heading', { level: 1, name: messages.account.signin, exact: true })).toBeVisible();
    await expect(page.locator('.page-loading:visible')).toHaveCount(0);
    await expect(page.locator('.route-progress')).toHaveCount(0);
    await page.getByLabel(messages.account.email, { exact: true }).fill('previous@example.test');
    await page.locator('.account-switch a').click();
    await expect(page.locator('.page-loading')).toBeVisible();
    await expect(page.locator('main:visible')).toHaveCount(1);
    await expect(page.locator('form.account-form:visible')).toHaveCount(0);
    await expect.poll(() => pending.length).toBeGreaterThan(0);
    release();
    await expect(page.getByRole('heading', { level: 1, name: messages.account.signup, exact: true })).toBeVisible();
    await expect(page.getByLabel(messages.account.email, { exact: true })).toHaveValue('');
    await expect(page.locator('main:visible')).toHaveCount(1);
    await expect(page.locator('.route-progress')).toHaveCount(0);
    await page.goBack();
    release();
    await expect(page.getByRole('heading', { level: 1, name: messages.account.signin, exact: true })).toBeVisible();
    expect(errors).toEqual([]);
    await page.close();
    console.log('PASS account redirect, signin/signup loading, back, single page, reduced motion:', locale, width, theme);
  }
  const page = await browser.newPage();
  activePage = page;
  await page.goto(`${origin}/en/auth/signin`, { waitUntil: 'commit' });
  await expect(page.locator('.page-loading')).toBeVisible();
  await expect(page.locator('main:visible')).toHaveCount(1);
  await expect.poll(() => pending.length).toBeGreaterThan(0);
  release();
  await expect(page.locator('form.account-form')).toBeVisible();
  await expect(page.locator('.page-loading:visible')).toHaveCount(0);
  console.log('PASS first direct signin visit streams loading before form.');
  await page.goto(`${origin}/en/demo`);
  await page.locator('.site-nav a[href="/en/account"]').click();
  await expect(page.locator('.page-loading')).toBeVisible();
  await expect.poll(() => pending.length).toBeGreaterThan(0);
  await page.locator('.site-nav a[href="/en/about"]').click();
  await expect(page).toHaveURL(`${origin}/en/about`);
  await expect(page.locator('main:visible:not(.page-loading)')).toHaveCount(1);
  release();
  await expect(page.locator('.route-progress')).toHaveCount(0);
  await expect(page.locator('.page-loading:visible')).toHaveCount(0);
  console.log('PASS interrupted navigation; header remains usable.');
} catch (error) {
  if (activePage && !activePage.isClosed()) {
    await writeFile('.cache/page-loading/failure.html', await activePage.content());
    await activePage.screenshot({ path: '.cache/page-loading/failure.png' });
    console.error('Pending synthetic auth responses:', pending.length);
  }
  throw error;
} finally {
  release(); await browser?.close(); app.kill(); mock.closeAllConnections();
  await new Promise(resolve => mock.close(resolve));
}
