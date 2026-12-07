import { test, expect } from '@playwright/test';

test('dark-only launch overrides OS light preference and locale switch preserves filters', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => window.localStorage.setItem('theme', 'light'));
  await page.goto('/en/demo?category=balls&sort=low');
  await expect(page.locator('.theme-switch')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('link', { name: 'العربية', exact: true }).click();
  await expect(page).toHaveURL(/\/ar\/demo\?category=balls&sort=low/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.language')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.language')).toHaveAttribute('hreflang', 'en');
});
