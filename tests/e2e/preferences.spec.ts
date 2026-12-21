import { test, expect } from '@playwright/test';

const storageKey = 'raketna_marketplace_view';

test('new visitors start in Dark and Grid irrespective of operating system preference', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/en');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('[data-marketplace-view="grid"]')).toBeVisible();
});

test('explicit Light and Feed survive reload and locale changes', async ({ page, request, context }) => {
  await page.goto('/en?category=balls&sort=low');
  await page.locator('.theme-switch').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  const feed = page.locator(':is([data-view-option="feed"], [data-view-target="feed"]):visible').first();
  await feed.click();
  await expect(page.locator('[data-marketplace-view="feed"]')).toBeVisible();

  const cookie = (await context.cookies()).find((entry) => entry.name === storageKey);
  expect(cookie?.value).toBe('feed');
  const ssr = await request.get('/ar?category=balls&sort=low', {
    headers: { cookie: storageKey + '=feed' },
  });
  const body = await ssr.text();
  expect(body).toContain('data-marketplace-view="feed"');
  expect(body).not.toContain('data-marketplace-view="grid"');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('[data-marketplace-view="feed"]')).toBeVisible();
  await page.getByRole('link', { name: 'العربية', exact: true }).click();
  await expect(page).toHaveURL(/\/ar\?category=balls&sort=low/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('[data-marketplace-view="feed"]')).toBeVisible();
  await expect(page.locator('.language[hreflang="en"]')).toHaveAttribute('lang', 'en');
});

test('legacy Feed preference never shows Grid before hydration', async ({ page, context }) => {
  await page.addInitScript((key) => localStorage.setItem(key, 'feed'), storageKey);
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.route(/\/_next\/static\/.*\.js(?:\?|$)/, (route) => route.abort());
  await page.goto('/en');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('[data-marketplace-view="grid"]')).toHaveCSS('visibility', 'hidden');
  await expect(page.locator('.theme-switch-light-icon')).toBeVisible();
  await expect(page.locator('.theme-switch-dark-icon')).toBeHidden();
  expect((await context.cookies()).find((entry) => entry.name === storageKey)?.value).toBe('feed');
  await page.unroute(/\/_next\/static\/.*\.js(?:\?|$)/);
  await page.reload();
  await expect(page.locator('[data-marketplace-view="feed"]')).toBeVisible();
  await expect(page.locator('[data-marketplace-view="grid"]')).toHaveCount(0);
});

test('a changed stored preference cannot leave the current layout hidden', async ({ page }) => {
  let releaseChunks = () => {};
  const chunks = new Promise<void>((resolve) => { releaseChunks = resolve; });
  await page.addInitScript((key) => localStorage.setItem(key, 'feed'), storageKey);
  await page.route(/\/_next\/static\/.*\.js(?:\?|$)/, async (route) => {
    await chunks;
    await route.continue();
  });
  await page.goto('/en', { waitUntil: 'commit' });
  try {
    await expect(page.locator('[data-marketplace-view="grid"]')).toHaveCSS('visibility', 'hidden');
    await page.evaluate((key) => localStorage.setItem(key, 'grid'), storageKey);
  } finally {
    releaseChunks();
  }
  await expect(page.locator('[data-marketplace-view="grid"]')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-marketplace-view-boot');
});

test('the C2 palette follows the selected theme outside the marketplace homepage', async ({ page }) => {
  const dark = 'rgb(11, 11, 13)';
  const light = 'rgb(255, 255, 255)';
  const body = page.locator('body');
  const html = page.locator('html');

  await page.goto('/en');
  await expect(body).toHaveCSS('background-color', dark);
  await page.getByRole('link', { name: 'How it works', exact: true }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/en\/about/);
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(body).toHaveCSS('background-color', dark);

  await page.locator('.theme-switch').click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(body).toHaveCSS('background-color', light);
  await page.goto('/ar/privacy');
  await expect(html).toHaveAttribute('dir', 'rtl');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(body).toHaveCSS('background-color', light);

  await page.goto('/en/auth/signin');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(body).toHaveCSS('background-color', light);
  await page.locator('.theme-switch').click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(body).toHaveCSS('background-color', dark);
  await page.reload();
  await expect(body).toHaveCSS('background-color', dark);
});
