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
    await page.route('**/api/racket-finder', route => route.fulfill({ json: [] }));
    await page.goto(`/${locale}?category=balls`);
    await page.locator('button.finder-trigger-btn').press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(arabic ? /الأسعار والمواصفات/ : /seller-listed prices and specs/i)).toBeVisible();
    await expect(dialog.locator('.finder-pill[aria-pressed=true]')).toHaveCount(3);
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
    await expect(dialog.getByText(arabic ? /مفيش مضارب متاحة/ : /no available rackets/i)).toBeVisible();
    const browse = dialog.getByRole('link', { name: arabic ? 'تصفّح كل الراكتات' : 'Browse all rackets' });
    await expect(browse).toBeVisible();
    await browse.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/${locale}\\?category=rackets#equipment-heading$`));
  });
}

test('the grid card link leaves the Compare button tappable', async ({ page }) => {
  await page.goto('/en');
  // A public build without a database has no ads. Exercise the same stretched link.
  await page.evaluate(() => {
    const card = document.createElement('article');
    card.className = 'listing-card';
    card.innerHTML = '<div class="listing-content"><div class="card-price-row">' +
      '<button class="compare-toggle-btn" aria-label="Compare"><span>Compare</span></button></div>' +
      '<h3><a class="listing-card-link" href="#details">Ad</a></h3></div>';
    card.style.marginBottom = '100vh';
    document.body.append(card);
    card.querySelector('button')!.onclick = () => { card.dataset.selected = 'yes'; };
    card.scrollIntoView({ block: 'center' });
  });
  const card = page.locator('body > .listing-card');
  const button = card.getByRole('button', { name: 'Compare' });
  if (page.viewportSize()!.width <= 899) {
    await expect(button.locator('span')).toBeHidden();
    // Visual button stays compact (30px) while its ::after pseudo-element expands the touch target to >=44px.
    const hitTarget = await button.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const after = getComputedStyle(el, '::after');
      const insetX = Math.abs(parseFloat(after.left) || 0) + Math.abs(parseFloat(after.right) || 0);
      const insetY = Math.abs(parseFloat(after.top) || 0) + Math.abs(parseFloat(after.bottom) || 0);
      return { width: rect.width + insetX, height: rect.height + insetY };
    });
    expect(hitTarget.width).toBeGreaterThanOrEqual(44);
    expect(hitTarget.height).toBeGreaterThanOrEqual(44);
  } else {
    await expect(button.locator('span')).toBeVisible();
  }
  await card.locator('.compare-toggle-btn').click({ timeout: 4000 });
  await expect(card).toHaveAttribute('data-selected', 'yes');
  await expect(card.locator('.listing-card-link')).toHaveAttribute('href', '#details');
});

for (const locale of ['en', 'ar']) {
  test('compact recent searches and matching suggestions in ' + locale, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      localStorage.setItem('raketna_recent_searches', JSON.stringify(['NOX', 'Head', 'Adidas', 'Asics', 'Balls']));
    });
    await page.goto('/' + locale);
    const input = page.locator('#marketplace-search-input');
    const popup = page.locator('#marketplace-search-suggestions');
    await input.click();
    await expect(popup.getByRole('option')).toHaveText(['NOX', 'Head']);
    expect((await popup.boundingBox())!.height).toBeLessThan(150);
    await popup.locator('.search-autocomplete-remove').first().click();
    await expect(popup.getByRole('option')).toHaveText(['Head', 'Adidas']);
    await input.fill('zzznomatch');
    await expect(popup).toBeHidden();
    await expect(input).toHaveAttribute('aria-expanded', 'false');
    await input.fill('nox');
    await expect(popup.getByRole('option').first()).toContainText('NOX');
    await input.fill('');
    await popup.locator('.search-autocomplete-clear').click();
    await expect(popup).toBeHidden();
    await input.click();
    await expect(popup).toBeHidden();
    await page.setViewportSize({ width: 1200, height: 850 });
    await expect(popup.getByRole('option')).toHaveCount(5);
  });
}

test('finder loads on demand beyond the current category and reports failures', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/racket-finder', route => {
    requests++;
    return requests === 1 ? route.fulfill({ json: [{
      id: 'b87a20f4-9431-40bf-836c-8cef088135bc', title: 'Cross-category racket',
      category: 'rackets', condition: 'used', governorate_slug: 'cairo',
      racket_shape: 'round', racket_weight_grams: 355, price_egp: 3700, media_ids: [],
    }] }) : route.fulfill({ status: 503, json: { error: 'unavailable' } });
  });
  await page.goto('/en?category=shoes');
  expect(requests).toBe(0);
  const trigger = page.locator('button.finder-trigger-btn');
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Cross-category racket')).toBeVisible();
  await dialog.locator('.finder-pill').first().click();
  expect(requests).toBe(1);
  await page.keyboard.press('Escape');
  await trigger.click();
  await expect(dialog.getByText(/load rackets/)).toBeVisible();
  await expect(dialog.getByText('Cross-category racket')).toHaveCount(0);
  await expect(dialog.getByRole('link', { name: 'Browse all rackets' })).toBeVisible();
});

test('viewing ads leaves the marketplace clear and history is available in Saved', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem('raketna_recently_viewed_v1', JSON.stringify([
      { id: 'a', title: 'First viewed racket', mediaId: null, priceEgp: 8000 },
      { id: 'b', title: 'Second viewed racket', mediaId: null, priceEgp: 1500 },
    ]));
  });
  for (const locale of ['en', 'ar']) {
    await page.goto('/' + locale);
    for (let i = 0; i < 2; i++) {
      await expect(page.locator('.recently-viewed-strip')).toHaveCount(0);
      await page.locator('.feed-saved-mobile-btn:not(.feed-view-mobile-switch)').click();
      const history = page.getByRole('dialog').locator('.recently-viewed-strip');
      await expect(history.locator('a')).toHaveCount(2);
      if (i === 1) {
        await history.locator('.recently-viewed-clear').click();
        await expect(history).toHaveCount(0);
        expect(await page.evaluate(() => localStorage.getItem('raketna_recently_viewed_v1'))).toBeNull();
      }
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
      if (i === 0) await page.locator('.feed-view-mobile-switch').click();
    }
  }
});
