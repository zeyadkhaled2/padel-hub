import { expect, test } from '@playwright/test';

const ad = (id: string, title: string, priceLabel: string) => ({
  id,
  title,
  priceLabel,
  conditionLabel: 'Used',
  locationLabel: 'Cairo',
  offerLabel: 'Sale',
  brandModel: title,
  shapeLabel: 'Round',
  weightLabel: '355 g',
  yearLabel: null,
  shoeSizeLabel: null,
  swapPreference: null,
  mediaId: null,
  whatsappHref: '/api/contact/' + id,
});

test('mobile comparison sits above navigation and can be scrolled with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addInitScript((items) => {
    sessionStorage.setItem('raketna_compare_items', JSON.stringify(items));
  }, [ad('a', 'First equipment ad', 'EGP 1,000'), ad('b', 'Second equipment ad', 'EGP 2,000'), ad('c', 'Third equipment ad', 'EGP 3,000')]);
  await page.goto('/en');

  const tray = page.locator('.compare-tray');
  const nav = page.locator('.mobile-bottom-nav');
  await expect(tray).toBeVisible();
  await expect(nav).toBeVisible();
  const trayBox = await tray.boundingBox();
  const navBox = await nav.boundingBox();
  expect(trayBox).not.toBeNull();
  expect(navBox).not.toBeNull();
  expect(trayBox!.height).toBeLessThan(65);
  expect(trayBox!.y + trayBox!.height).toBeLessThanOrEqual(navBox!.y);
  await expect(tray.getByRole('button', { name: 'Clear' })).toBeVisible();

  const open = tray.getByRole('button', { name: 'Compare now' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Compare equipment' });
  const table = dialog.getByRole('region', { name: 'Compare equipment' });
  const label = dialog.getByRole('rowheader', { name: 'Price', exact: true });
  await expect(table).toBeVisible();
  await expect(label).toHaveCSS('position', 'sticky');
  await expect(dialog.getByText('Scroll sideways', { exact: false })).toBeVisible();
  await table.focus();
  await table.press('ArrowRight');
  await expect.poll(() => table.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await dialog.getByRole('button', { name: 'Close comparison' }).press('Enter');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await tray.getByRole('button', { name: 'Clear' }).press('Enter');
  await expect(tray).toBeHidden();
});

for (const locale of ['en', 'ar'] as const) {
  test(`finder scope, pressed indicator and empty recovery stay accessible in ${locale}`, async ({ page }) => {
    const arabic = locale === 'ar';
    // Measure the stable theme palettes, not the animated interpolation
    // between them after the fixture sets data-theme.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/${locale}?category=balls`);
    await page.locator('button.finder-trigger-btn').press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(arabic ? /مش من السوق كله/ : /not the whole marketplace/)).toBeVisible();
    await expect(dialog.locator('.finder-pill[aria-pressed=true] svg')).toHaveCount(3);
    const selected = dialog.locator('.finder-pill[aria-pressed=true]').first();
    const contrast = async () => selected.evaluate((el) => {
      function luminance(color: string) {
        const channels = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map((v) => {
          const s = v / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
      }
      const css = getComputedStyle(el);
      const colors = [luminance(css.color), luminance(css.backgroundColor)];
      return (Math.max(...colors) + 0.05) / (Math.min(...colors) + 0.05);
    });
    await page.locator('html').evaluate((html) => html.setAttribute('data-theme', 'light'));
    expect(await contrast()).toBeGreaterThanOrEqual(4.5);
    await page.locator('html').evaluate((html) => html.setAttribute('data-theme', 'dark'));
    expect(await contrast()).toBeGreaterThanOrEqual(4.5);
    const browse = dialog.getByRole('link', { name: arabic ? 'تصفّح كل الراكتات' : 'Browse all rackets' });
    await expect(browse).toBeVisible();
    await browse.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/${locale}\\?category=rackets#equipment-heading$`));
  });
}
