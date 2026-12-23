import { expect, type Page } from '@playwright/test';

const loopbackHosts = new Set(['127.0.0.1', 'localhost']);

function loopbackOrigin(raw: string) {
  const url = new URL(raw);
  if (url.protocol !== 'http:' || !loopbackHosts.has(url.hostname) || !url.port ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('A local HTTP fixture origin with an explicit port is required');
  }
  return url.origin;
}

export function localFixtureDb() {
  if (process.env.PADELHUB_AUTH_E2E !== '1') throw new Error('Local Auth fixture required');
  loopbackOrigin(process.env.PADELHUB_SUPABASE_URL ?? '');
  const override = process.env.PADELHUB_TEST_DB_CONTAINER;
  if (override && !/^raketna-[a-z0-9-]{1,48}-db$/.test(override) && override !== 'supabase_db_raketna-admin-20261223') {
    throw new Error('A dedicated Raketna Docker fixture is required');
  }
  return override ?? 'supabase_db_padelhub-local';
}

export function localFixtureAppOrigin() {
  if (process.env.PADELHUB_AUTH_E2E !== '1') throw new Error('Local Auth fixture required');
  return loopbackOrigin(process.env.PADELHUB_APP_ORIGIN ?? 'http://127.0.0.1:3100');
}

export function localFixtureQrUrl(value: string | undefined) {
  if (!value) throw new Error('Synthetic profile QR code is missing its payload');
  const url = new URL(value);
  expect(url.origin).toBe(localFixtureAppOrigin());
  expect(url.pathname).toMatch(/^\/api\/profiles\/[a-f0-9-]{36}$/);
  expect(url.search + url.hash).toBe('');
  return url;
}

export function localMailpitUrl(path: string) {
  if (!/^\/api\/v1\/(messages|message\/[A-Za-z0-9_-]+)$/.test(path)) {
    throw new Error('Unexpected Mailpit API endpoint');
  }
  return loopbackOrigin(process.env.PADELHUB_TEST_MAILPIT_ORIGIN ?? 'http://127.0.0.1:54324') + path;
}

export async function setFixtureTheme(page: Page, theme: 'light' | 'dark') {
  const html = page.locator('html');
  const control = page.locator('.theme-switch[aria-pressed]:visible');
  await expect(control).toHaveCount(1);
  const selected = await html.getAttribute('data-theme');
  expect(['dark', 'light']).toContain(selected);
  if (selected !== theme) await control.click();
  await expect(control).toHaveAttribute('aria-pressed', String(theme === 'light'));
  await expect(html).toHaveAttribute('data-theme', theme);
}
