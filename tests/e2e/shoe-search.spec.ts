import { test, expect } from '@playwright/test';

test('shoe size search URL persists across refresh, locale and category navigation', async ({ page }, info) => {
  await page.goto('/en?category=shoes&size=45.5');
  await expect(page.locator('.section-heading-meta').getByRole('link', { name: 'All equipment' })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/category=shoes.*size=45\.5|size=45\.5.*category=shoes/);
  await page.getByRole('link', { name: 'العربية' }).click();
  await expect(page).toHaveURL(/\/ar\?.*size=45\.5/);
  await expect(page.locator('.section-heading-meta').getByRole('link', { name: 'كل المعدات' })).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.locator('.theme-switch input[value="' + theme + '"]').check();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  if (info.project.name === 'mobile') await page.screenshot({ path: '.cache/shoe-search-ar-dark.png', fullPage: true });
  await page.goto('/en?category=shoes&size=45.5&min=100');
  await page
    .locator('section[aria-labelledby="shop-by-category-heading"]')
    .getByRole('link', { name: 'Accessories', exact: true })
    .click();
  await expect(page).toHaveURL(/category=accessories/);
  expect(new URL(page.url()).searchParams.has('size')).toBe(false);
  expect(new URL(page.url()).searchParams.get('min')).toBe('100');
  await page.goBack();
  await expect(page).toHaveURL(/size=45\.5/);
  await page.goto('/en?size=42.3');
  await expect(page.locator('main [role="alert"]')).toBeVisible();
});
