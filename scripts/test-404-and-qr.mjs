import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import sharp from 'sharp';
import jsQR from 'jsqr';

// Production-build regression checks. Synthetic loopback data only; no hosted credentials.
const origin = 'http://127.0.0.1:3194';
const publicId = '11111111-1111-4111-8111-111111111111';
const mock = http.createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  res.setHeader('content-type', 'application/json');
  if (req.url === '/rest/v1/rpc/get_public_profile') {
    res.end(JSON.stringify(JSON.parse(body).p_username === 'synthetic' ? {
      public_id: publicId, username: 'synthetic', display_name: 'Synthetic test seller',
      account_type: 'individual', bio: null, governorate_slug: 'giza', district_text: null,
      favorite_racket: null, items: [], total: 0,
    } : null));
  } else { res.writeHead(404); res.end('{}'); }
});
await new Promise(resolve => mock.listen(3193, '127.0.0.1', resolve));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', '3194', '--hostname', '127.0.0.1'], {
  windowsHide: true, stdio: 'ignore', env: {
    ...process.env, PADELHUB_APP_ORIGIN: origin, PADELHUB_SUPABASE_URL: 'http://127.0.0.1:3193',
    PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_only', PADELHUB_SUPABASE_SERVICE_ROLE_KEY: '',
  },
});
let browser;
try {
  await expect.poll(async () => { try { return (await fetch(`${origin}/en/demo`)).status; } catch { return 0; } }, { timeout: 30000 }).toBe(200);
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await mkdir('.cache/qr-404', { recursive: true });
  for (const locale of ['en', 'ar']) {
    const messages = JSON.parse(await readFile(`messages/${locale}.json`, 'utf8'));
    for (const width of [390, 768, 1440]) for (const theme of ['light', 'dark']) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${origin}/${locale}/@synthetic`);
      await page.locator(`.theme-switch input[value="${theme}"]`).check();
      await page.getByRole('button', { name: messages.publicProfile.showQr, exact: true }).click();
      const panel = page.locator('.profile-qr');
      await expect(panel.locator('.profile-qr-frame img')).toBeVisible();
      await expect(panel.locator('.profile-qr-body')).toHaveText('');
      const imageBox = await panel.locator('.profile-qr-frame').boundingBox();
      const actionBox = await panel.locator('.profile-qr-body').boundingBox();
      expect(actionBox.y).toBeGreaterThanOrEqual(imageBox.y + imageBox.height);
      const shareBtn = panel.getByRole('button', { name: messages.publicProfile.shareQr });
      await expect(shareBtn).toBeVisible();
      const shareBox = await shareBtn.boundingBox();
      expect(Math.round(shareBox.width)).toBe(44);
      expect(Math.round(shareBox.height)).toBe(44);
      await page.evaluate(() => {
        window.__sharedData = null;
        navigator.canShare = (data) => Boolean(data?.files?.length);
        navigator.share = async (data) => {
          window.__sharedData = {
            fileCount: data?.files?.length ?? 0,
            fileName: data?.files?.[0]?.name ?? '',
            fileType: data?.files?.[0]?.type ?? '',
            fileSize: data?.files?.[0]?.size ?? 0,
            text: data?.text ?? '',
          };
        };
      });
      await shareBtn.click();
      await expect(page.getByRole('status')).toContainText(messages.publicProfile.qrShared);
      const sharedInfo = await page.evaluate(() => window.__sharedData);
      expect(sharedInfo.fileCount).toBe(1);
      expect(sharedInfo.fileName).toBe('raketna-synthetic-qr.png');
      expect(sharedInfo.fileType).toBe('image/png');
      expect(sharedInfo.fileSize).toBeGreaterThan(1000);
      expect(sharedInfo.text).toContain(`${origin}/@synthetic`);
      const downloadLink = panel.getByRole('link', { name: messages.publicProfile.downloadQr });
      const downloadEvent = page.waitForEvent('download');
      await downloadLink.click();
      const download = await downloadEvent;
      expect(download.suggestedFilename()).toBe('raketna-synthetic-qr.png');
      const { data, info } = await sharp(await download.path()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(`${origin}/api/profiles/${publicId}`);
      const enlarge = panel.getByRole('button', { name: messages.publicProfile.enlargeQr });
      await enlarge.click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      expect((await dialog.locator('img').boundingBox()).width).toBeGreaterThan((await panel.locator('.profile-qr-frame img').boundingBox()).width);
      for (let tab = 0; tab < 4; tab++) {
        await page.keyboard.press('Tab');
        // Native dialogs can focus browser chrome (body), but never the inert page controls.
        expect(await dialog.evaluate(el => document.activeElement === document.body || el.contains(document.activeElement))).toBe(true);
      }
      if (width === 390 || width === 1440) await page.screenshot({ path: `.cache/qr-404/qr-${locale}-${width}-${theme}.png` });
      await page.keyboard.press('Escape');
      await expect(dialog).not.toBeVisible();
      await expect(enlarge).toBeFocused();
      await enlarge.click();
      await dialog.getByRole('button', { name: messages.publicProfile.closeQr }).click();
      await expect(dialog).not.toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (width === 390 || width === 1440) await page.screenshot({ path: `.cache/qr-404/panel-${locale}-${width}-${theme}.png` });
      for (const path of [`/${locale}/missing/deep`, `/${locale}/does-not-exist`, `/${locale}/@missing_seller`]) {
        const response = await page.goto(`${origin}${path}`);
        expect(response.status()).toBe(404);
        await expect(page.getByRole('heading', { level: 1, name: messages.notFoundPage.title })).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.locator('main a')).toHaveAttribute('href', `/${locale}`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
      if (width === 390 || width === 1440) await page.screenshot({ path: `.cache/qr-404/404-${locale}-${width}-${theme}.png` });
      console.log('PASS QR download/decode, enlarge/focus/close and 3 missing routes:', locale, width, theme);
    }
  }
  for (const path of ['/missing.png', '/en/missing/deep/file.png', '/api/missing-endpoint']) {
    console.log('CHECK global path', path);
    const response = await page.goto(`${origin}${path}`);
    expect(response.status()).toBe(404);
    await expect(page.locator('.not-found-page')).toBeVisible();
  }
  expect(errors).toEqual([]);
  console.log('PASS global unmatched paths; zero browser errors.');
} finally {
  await browser?.close(); app.kill(); mock.closeAllConnections();
  await new Promise(resolve => mock.close(resolve));
}
