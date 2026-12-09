import { test, expect } from '@playwright/test';

test('search panel, category showcase filtering, and category-aware filters work cleanly', async ({ page }, info) => {
  await page.goto('/en/demo');
  await expect(page.locator('.search-panel')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.demo-banner')).toBeVisible();
  await expect(page.locator('.demo-banner').getByRole('link', { name: 'Go to live marketplace' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Equipment' })).toHaveCount(0);
  await expect(page.locator('.listing-card')).toHaveCount(3);
  await expect(page.locator('.section-heading-meta').getByRole('link', { name: 'All equipment' })).toHaveCount(0);

  // Search box filters demo listings directly and renders a removable chip.
  await page.locator('#marketplace-search-input').fill('Head');
  await page.locator('.search-panel button[type="submit"]').click();
  await expect(page).toHaveURL(/\/en\/demo\?q=Head.*#equipment-heading$/);
  await expect(page.locator('.listing-card')).toHaveCount(2);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const queryChip = page.locator('.search-panel').getByRole('button', { name: 'Remove “Head”' });
  await expect(queryChip).toBeVisible();
  await queryChip.click();
  await expect(page).toHaveURL(/\/en\/demo#equipment-heading$/);
  await expect(page.locator('.listing-card')).toHaveCount(3);

  const showcase = page.locator('section[aria-labelledby="shop-by-category-heading"]');
  const racketsCard = showcase.getByRole('link', { name: 'Rackets', exact: true });
  await racketsCard.click();
  await expect(page).toHaveURL(/\/en\/demo\?category=rackets#equipment-heading$/);
  await expect(racketsCard).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.listing-card')).toHaveCount(2);
  await expect(page.locator('.section-heading-meta').getByRole('link', { name: 'All equipment' })).toBeVisible();

  // Clicking the selected category card again toggles back to all equipment.
  await racketsCard.click();
  await expect(page).toHaveURL(/\/en\/demo#equipment-heading$/);
  await expect(racketsCard).not.toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.listing-card')).toHaveCount(3);

  // Clicking "All equipment" in the results header resets any active category filter.
  await showcase.getByRole('link', { name: 'Balls', exact: true }).click();
  await expect(page.locator('.listing-card')).toHaveCount(1);
  await page.locator('.section-heading-meta').getByRole('link', { name: 'All equipment' }).click();
  await expect(page).toHaveURL(/\/en\/demo#equipment-heading$/);
  await expect(page.locator('.listing-card')).toHaveCount(3);

  // Category-aware filters inside Sheet: EU shoe size appears only for shoes; offer pills hide for shoes.
  await page.goto('/en?category=rackets');
  await page.locator('.search-panel').getByRole('button', { name: /Filters/ }).click();
  const racketDialog = page.getByRole('dialog');
  await expect(racketDialog).toBeVisible();
  if (info.project.name === 'mobile') {
    await expect(racketDialog.locator('.sheet-grabber')).toBeVisible();
  } else {
    await expect(racketDialog.locator('.sheet-grabber-wrap')).not.toBeVisible();
  }
  await expect(racketDialog.locator('select[name="size"]')).toHaveCount(0);
  await expect(racketDialog.getByRole('button', { name: 'Sale', exact: true })).toBeVisible();
  await racketDialog.getByRole('button', { name: 'Close filters', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.goto('/en?category=shoes');
  await page.locator('.search-panel').getByRole('button', { name: /Filters/ }).click();
  const shoeDialog = page.getByRole('dialog');
  await expect(shoeDialog).toBeVisible();
  await expect(shoeDialog.locator('select[name="size"]')).toBeVisible();
  await expect(shoeDialog.getByRole('button', { name: 'Sale', exact: true })).toHaveCount(0);
  await shoeDialog.getByRole('button', { name: 'Close filters', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Quick-filter chips hide Swap/Sale on closed-offer categories and toggle condition filters in one tap.
  const shoeRail = page.getByRole('group', { name: 'Quick filters' });
  await expect(shoeRail.getByRole('button', { name: 'Swap', exact: true })).toHaveCount(0);
  await expect(shoeRail.getByRole('button', { name: 'Sale', exact: true })).toHaveCount(0);

  await page.goto('/en');
  const rail = page.getByRole('group', { name: 'Quick filters' });
  const newPill = rail.getByRole('button', { name: 'New', exact: true });
  await newPill.click();
  await expect(page).toHaveURL(/\/en\?condition=new#equipment-heading$/);
  await expect(rail.getByRole('button', { name: 'New', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await rail.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page).toHaveURL(/\/en#equipment-heading$/);

  if (info.project.name === 'mobile') {
    await page.goto('/en');
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    await page
      .getByRole('navigation', { name: 'Mobile navigation' })
      .getByRole('link', { name: 'Home', exact: true })
      .click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(4);
  }
});

test('category empty state, reset, detail and seller navigation', async ({ page }, info) => {
  await page.goto('/en/demo');
  if (info.project.name === 'mobile') {
    await expect(page.locator('.site-nav')).not.toBeVisible();
    const headerBox = await page.locator('.site-header').boundingBox();
    expect(headerBox).not.toBeNull();
    expect(headerBox!.height).toBeLessThanOrEqual(68);
    const island = page.locator('.mobile-bottom-nav');
    await expect(island).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('link', { name: 'Sign in', exact: true }),
    ).toBeVisible();
    const islandMetrics = await island.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        radius: parseFloat(cs.borderTopLeftRadius),
        left: rect.left,
        bottom: rect.bottom,
        innerHeight: window.innerHeight,
      };
    });
    expect(islandMetrics.radius).toBeGreaterThanOrEqual(20);
    expect(islandMetrics.left).toBeGreaterThanOrEqual(8);
    expect(islandMetrics.bottom).toBeLessThan(islandMetrics.innerHeight);
  } else {
    await expect(
      page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Sign in', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'My profile', exact: true }),
    ).toHaveCount(0);
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Raketna, Rock Your Game.',
  );
  const showcase = page.locator('section[aria-labelledby="shop-by-category-heading"]');
  await showcase.getByRole('link', { name: 'Shoes', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'No matching equipment yet' }),
  ).toBeVisible();
  await page.locator('.empty-state').getByRole('link', { name: 'All equipment' }).click();
  await expect(page.locator('.listing-card')).toHaveCount(3);
  await expect(page.locator('.install-app-tip')).toHaveCount(0);
  if (info.project.name === 'mobile') {
    const gridBoxes = await page.locator('.listing-card').evaluateAll((cards) =>
      cards.slice(0, 2).map((card) => {
        const r = card.getBoundingClientRect();
        return { top: Math.round(r.top), left: Math.round(r.left) };
      }),
    );
    expect(Math.abs(gridBoxes[0].top - gridBoxes[1].top)).toBeLessThanOrEqual(2);
    expect(gridBoxes[1].left).toBeGreaterThan(gridBoxes[0].left);
    // Tap the price area on the card (whole card is tappable) after scrolling down and verify detail starts at y=0.
    const priceTarget = page.locator('.listing-card .price').first();
    await priceTarget.scrollIntoViewIfNeeded();
    const priceBox = await priceTarget.boundingBox();
    expect(priceBox).not.toBeNull();
    await page.touchscreen.tap(
      priceBox!.x + priceBox!.width / 2,
      priceBox!.y + priceBox!.height / 2,
    );
  } else {
    await page
      .getByRole('heading', { name: 'Head Delta Motion' })
      .getByRole('link')
      .click();
  }
  await expect(page).toHaveURL(/\/en\/demo\/equipment\/head-delta-motion$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Head Delta Motion',
  );
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(4);
  await expect(page.locator('.spec-value-pill.is-condition-used')).toBeVisible();
  await expect(page.locator('.spec-value-pill.is-offer')).toBeVisible();
  expect(
    await page
      .locator('.spec-tile')
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor),
  ).toBe('rgba(0, 0, 0, 0)');
  if (info.project.name === 'mobile') {
    await expect(page.locator('.mobile-bottom-nav')).toHaveCount(0);
  }
  await expect(
    page.getByText('Contact is not connected in this preview.'),
  ).toBeVisible();
  await page.getByRole('link', { name: /Omar Hassan/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Omar Hassan',
  );
});

test('dark theme persists and locale switch preserves filters without overflow', async ({
  page,
}) => {
  await page.goto('/en/demo?category=balls&sort=low');
  await expect(page.locator('.listing-card')).toHaveCount(1);
  await expect(page.locator('.theme-switch')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('link', { name: 'العربية' }).click();
  await expect(page).toHaveURL(/\/ar\/demo\?.*category=balls/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.listing-card')).toHaveCount(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test('both locales fit a narrow screen with single-row header and floating island', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  for (const locale of ['en', 'ar']) {
    await page.goto(`/${locale}/demo`);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.site-nav')).not.toBeVisible();
    const island = page.locator('.mobile-bottom-nav');
    await expect(island).toBeVisible();
    const islandBounds = await island.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return { left: rect.left, right: rect.right, innerWidth: window.innerWidth };
    });
    expect(islandBounds.left).toBeGreaterThanOrEqual(0);
    expect(islandBounds.right).toBeLessThanOrEqual(islandBounds.innerWidth);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
});

test('category showcase preserves search and sort, and equipment images load', async ({
  page,
}) => {
  await page.goto('/en/demo?q=Head&sort=low');
  await expect(page.locator('.listing-card')).toHaveCount(2);
  await expect(page.locator('.section-heading-meta').getByRole('link', { name: 'All equipment' })).toBeVisible();
  const image = page.locator('.listing-card .equipment-art img').first();
  await image.scrollIntoViewIfNeeded();
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
    )
    .toBe(true);
  await expect(page.locator('.listing-card .art-label')).toHaveCount(0);

  // Interactive 4-category showcase preserves search/sort, toggles off, and navigates to #equipment-heading
  const showcase = page.locator('section[aria-labelledby="shop-by-category-heading"]');
  const showcaseLinks = showcase.locator('a');
  await expect(showcaseLinks).toHaveCount(4);
  await expect(showcaseLinks).toHaveText(['Rackets', 'Balls', 'Shoes', 'Accessories']);
  await showcase.locator('img:visible').evaluateAll((imgs) =>
    Promise.all(imgs.map((img) => (img as HTMLImageElement).decode())),
  );
  const vw = page.viewportSize()?.width ?? 0;
  if (vw >= 1024) {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(450);
    const beforeBox = await showcaseLinks.first().boundingBox();
    await showcaseLinks.first().hover();
    await page.waitForTimeout(500);
    const afterBox = await showcaseLinks.first().boundingBox();
    expect(afterBox!.width).toBeGreaterThan(beforeBox!.width * 1.2);
  }
  await showcaseLinks.nth(1).click();
  await expect(page).toHaveURL(/category=balls.*#equipment-heading$/);
  expect(new URL(page.url()).searchParams.get('q')).toBe('Head');
  expect(new URL(page.url()).searchParams.get('sort')).toBe('low');
  await expect(showcaseLinks.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.listing-card')).toHaveCount(1);

  await showcaseLinks.nth(1).click();
  await expect(page).not.toHaveURL(/category=balls/);
  expect(new URL(page.url()).searchParams.get('q')).toBe('Head');
  expect(new URL(page.url()).searchParams.get('sort')).toBe('low');
  await expect(page.locator('.listing-card')).toHaveCount(2);
});

test('mobile category showcase renders a stable 2x2 touch grid without vanishing surfaces on scroll or tap', async ({
  page,
}, info) => {
  if (info.project.name !== 'mobile') return;

  for (const locale of ['en', 'ar'] as const) {
    await page.goto(`/${locale}/demo`);
    const showcase = page.locator('section[aria-labelledby="shop-by-category-heading"]');
    const cards = showcase.locator('a');
    await expect(cards).toHaveCount(4);

    // Scroll into view with normal motion enabled: cards must sit in a compact 2x2 grid with visible surfaces.
    await showcase.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);

    const metrics = await cards.evaluateAll((elements) =>
      elements.map((el) => {
        const rect = el.getBoundingClientRect();
        const surface = el.firstElementChild as HTMLElement | null;
        return {
          top: Math.round(rect.top),
          left: Math.round(rect.left),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          hasActive: el.hasAttribute('data-active'),
          hasReveal: el.hasAttribute('data-reveal'),
          surfaceOpacity: surface ? getComputedStyle(surface).opacity : '0',
        };
      }),
    );

    // Row 1 (cards 0 & 1) and Row 2 (cards 2 & 3) share vertical alignment and fit within one screen.
    expect(Math.abs(metrics[0].top - metrics[1].top)).toBeLessThanOrEqual(2);
    expect(Math.abs(metrics[2].top - metrics[3].top)).toBeLessThanOrEqual(2);
    expect(metrics[2].top).toBeGreaterThan(metrics[0].top + metrics[0].height);
    expect(metrics[3].top + metrics[3].height - metrics[0].top).toBeLessThanOrEqual(420);
    for (const card of metrics) {
      expect(card.hasActive).toBe(false);
      expect(card.hasReveal).toBe(false);
      expect(card.surfaceOpacity).toBe('1');
    }

    // Real touch tap selects the card without hiding its surface or leaving sticky hover state.
    await cards.first().tap();
    await expect(page).toHaveURL(new RegExp(`/${locale}/demo\\?category=rackets#equipment-heading$`));
    await expect(cards.first()).toHaveAttribute('aria-current', 'true');
    const tappedState = await cards.first().evaluate((el) => {
      const surface = el.firstElementChild as HTMLElement | null;
      return {
        hasActive: el.hasAttribute('data-active'),
        hasSelected: el.hasAttribute('data-selected'),
        surfaceOpacity: surface ? getComputedStyle(surface).opacity : '0',
      };
    });
    expect(tappedState).toEqual({
      hasActive: false,
      hasSelected: true,
      surfaceOpacity: '1',
    });
  }
});

test('streamlined homepage keeps 3-step workflow while How it works page hosts features and FAQ in both locales', async ({
  page,
}, info) => {
  await page.goto('/en/demo');
  await expect(page.locator('.inspection-section')).toHaveCount(0);
  await expect(page.locator('.features-section')).toHaveCount(0);
  await expect(page.locator('.faq-section')).toHaveCount(0);
  await expect(page.locator('.workflow-section')).toBeVisible();
  await expect(page.locator('.community-banner')).toBeVisible();

  if (info.project.name === 'mobile') {
    await page
      .locator('footer.site-footer')
      .getByRole('link', { name: 'How it works', exact: true })
      .click();
    await expect(page).toHaveURL(/\/en\/about$/);
  } else {
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'How it works', exact: true })
      .click();
    await expect(page).toHaveURL(/\/en\/about$/);
    await expect(
      page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'How it works', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('How Raketna works');
  await expect(page.locator('#safety-tips')).toBeVisible();
  await expect(page.locator('#support')).toBeVisible();
  await expect(page.locator('.workflow-section')).toBeVisible();
  await expect(page.locator('.features-section')).toBeVisible();
  await expect(
    page.getByRole('heading', {
      name: 'Before your first deal',
    }),
  ).toBeVisible();

  const footer = page.locator('footer.site-footer');
  await expect(footer.locator('.footer-links').getByRole('link', { name: 'Contact & support' })).toBeVisible();
  await expect(footer.locator('.footer-links').getByRole('link', { name: 'Safety tips' })).toBeVisible();
  await expect(footer.locator('.footer-legal-row').getByRole('link', { name: 'Open-source notices' })).toBeVisible();

  await page.getByRole('link', { name: 'العربية' }).click();
  await expect(page).toHaveURL(/\/ar\/about$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('إزاي راكتنا بتشتغل؟');
  await expect(page.locator('.workflow-section')).toBeVisible();
  await expect(page.locator('.features-section')).toBeVisible();
  await expect(
    page.getByRole('heading', {
      name: 'قبل أول اتفاق',
    }),
  ).toBeVisible();
});

test('auth recovery and OAuth callback routes fail closed and fit EN/AR narrow themes', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  // OAuth cancellation and error callbacks redirect to fixed sign-in notices without reflecting raw descriptions.
  const cancelled = await request.get(
    '/en/auth/callback?error=access_denied&error_description=InjectedText&next=https://evil.example',
    { maxRedirects: 0 },
  );
  expect([302, 307]).toContain(cancelled.status());
  expect(cancelled.headers()['location']).toMatch(/\/en\/auth\/signin\?error=oauth_cancelled$/);
  expect(cancelled.headers()['cache-control']).toContain('no-store');
  expect(cancelled.headers()['referrer-policy']).toBe('no-referrer');

  const badRecovery = await request.get(
    '/ar/auth/recovery?token_hash=invalid_hash&type=recovery&next=https://evil.example',
    { maxRedirects: 0 },
  );
  expect([302, 307]).toContain(badRecovery.status());
  expect(badRecovery.headers()['location']).toMatch(/\/ar\/auth\/reset-password\?error=invalid$/);
  expect(badRecovery.headers()['cache-control']).toContain('no-store');
  expect(badRecovery.headers()['referrer-policy']).toBe('no-referrer');

  // Direct visit to reset-password without a verified recovery session never shows password inputs or account data.
  for (const locale of ['en', 'ar']) {
    const res = await page.goto(`/${locale}/auth/reset-password`);
    expect(res?.status()).toBe(200);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('InjectedText');
  }

  // Narrow-viewport EN/AR dark-only check on forgot-password.
  await page.setViewportSize({ width: 320, height: 780 });
  for (const locale of ['en', 'ar']) {
    await page.goto(`/${locale}/auth/forgot-password`);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
});

test('sticky header clears #equipment-heading anchor in LTR and RTL and preserves skip-link keyboard focus', async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });

  for (const locale of ['en', 'ar'] as const) {
    await page.goto(`/${locale}/demo`);

    // Verify scroll-padding-top is not duplicated on html and scroll-margin-top is scoped to intended anchors.
    const scrollStyles = await page.evaluate(() => {
      const htmlPaddingTop = getComputedStyle(document.documentElement).scrollPaddingTop;
      const heading = document.getElementById('equipment-heading');
      const headingMarginTop = heading ? parseFloat(getComputedStyle(heading).scrollMarginTop) : 0;
      const tabPanel = document.querySelector('[role="tabpanel"][id]');
      const tabPanelMarginTop = tabPanel ? parseFloat(getComputedStyle(tabPanel).scrollMarginTop) : 0;
      return { htmlPaddingTop, headingMarginTop, tabPanelMarginTop };
    });
    expect(['auto', '0px']).toContain(scrollStyles.htmlPaddingTop);
    expect(scrollStyles.headingMarginTop).toBeGreaterThanOrEqual(
      info.project.name === 'mobile' ? 72 : 80,
    );
    expect(scrollStyles.tabPanelMarginTop).toBe(0);

    // Verify skip-link keyboard focus is visible above the sticky header.
    const skipLink = page.locator('.skip-link');
    await skipLink.focus();
    await expect(skipLink).toBeFocused();
    const skipBox = await skipLink.boundingBox();
    expect(skipBox).not.toBeNull();
    expect(skipBox!.y).toBeGreaterThanOrEqual(0);

    // Click the Hero Browse CTA (#equipment-heading) and verify #equipment-heading lands at a tight 8px-36px distance below sticky header.
    const browseCta = page.locator('.hero-actions a[href="#equipment-heading"]');
    await browseCta.click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/demo#equipment-heading$`));

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const header = document.querySelector('.site-header');
          const heading = document.getElementById('equipment-heading');
          if (!header || !heading) return -1;
          const headerRect = header.getBoundingClientRect();
          const headingRect = heading.getBoundingClientRect();
          if (window.scrollY <= 0) return -1;
          return Math.round(headingRect.top - headerRect.bottom);
        }),
      )
      .toBeGreaterThanOrEqual(8);

    const browseGap = await page.evaluate(() => {
      const header = document.querySelector('.site-header')!;
      const heading = document.getElementById('equipment-heading')!;
      return Math.round(heading.getBoundingClientRect().top - header.getBoundingClientRect().bottom);
    });
    expect(browseGap).toBeGreaterThanOrEqual(8);
    expect(browseGap).toBeLessThanOrEqual(36);

    // Click a CategoryShowcase card (#equipment-heading) and verify #equipment-heading lands at the same tight 8px-36px spacing below sticky header.
    await page.locator('section[aria-labelledby="shop-by-category-heading"] a[href*="category=balls"]').click();
    await expect(page).toHaveURL(
      new RegExp(`/${locale}/demo\\?.*category=balls.*#equipment-heading$`),
    );

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const header = document.querySelector('.site-header');
          const heading = document.getElementById('equipment-heading');
          if (!header || !heading) return -1;
          const headerRect = header.getBoundingClientRect();
          const headingRect = heading.getBoundingClientRect();
          return Math.round(headingRect.top - headerRect.bottom);
        }),
      )
      .toBeGreaterThanOrEqual(8);

    const pillGap = await page.evaluate(() => {
      const header = document.querySelector('.site-header')!;
      const heading = document.getElementById('equipment-heading')!;
      return Math.round(heading.getBoundingClientRect().top - header.getBoundingClientRect().bottom);
    });
    expect(pillGap).toBeGreaterThanOrEqual(8);
    expect(pillGap).toBeLessThanOrEqual(36);
  }
});

test('legal policies, EGP plans, structured support, and HTTP security headers work across EN/AR and narrow themes', async ({
  page,
  request,
}) => {
  // Baseline HTTP security headers on normal pages & preserved no-referrer on auth callbacks.
  const homeRes = await request.get('/en/demo');
  expect(homeRes.status()).toBe(200);
  expect(homeRes.headers()['x-content-type-options']).toBe('nosniff');
  expect(homeRes.headers()['x-frame-options']).toBe('DENY');
  expect(homeRes.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(homeRes.headers()['permissions-policy']).toContain('camera=()');

  // Web App Manifest and PWA icons resolve cleanly without middleware interception.
  const manifestRes = await request.get('/manifest.webmanifest');
  expect(manifestRes.status()).toBe(200);
  const manifestJson = await manifestRes.json();
  expect(manifestJson.short_name).toBe('Raketna');
  expect(manifestJson.display).toBe('standalone');
  expect(manifestJson.theme_color).toBe('#0e1629');
  expect(manifestJson.background_color).toBe('#0e1629');
  for (const iconPath of ['/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png']) {
    const iconRes = await request.get(iconPath);
    expect(iconRes.status()).toBe(200);
    expect(iconRes.headers()['content-type']).toContain('image/png');
  }

  // Footer links reach localized Privacy, Terms, Refund Policy, and EGP Plans cleanly without a public demo link.
  await page.goto('/en/demo');
  const footer = page.locator('footer.site-footer');
  await expect(footer.getByRole('link', { name: 'Explore the demo' })).toHaveCount(0);

  await footer.getByRole('link', { name: 'Privacy policy', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/privacy$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
  await expect(page.getByText(/PCI-DSS/).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Request account deletion', exact: true })).toBeVisible();

  await page.locator('footer.site-footer').getByRole('link', { name: 'Terms of use', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/terms$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Terms of Use' })).toBeVisible();
  await expect(page.getByText(/Arab Republic of Egypt/)).toBeVisible();

  await page.locator('footer.site-footer').getByRole('link', { name: 'Refund & cancellation policy', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/refund-policy$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Refund & Cancellation Policy' })).toBeVisible();
  await expect(page.getByText(/7 to 14 business days/)).toBeVisible();

  await page.locator('footer.site-footer').getByRole('link', { name: 'Plans & pricing', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/plans$/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(4);
  await expect(page.getByRole('heading', { level: 1, name: 'Flat monthly plans. Zero cuts on your gear sales.' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'Personal', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'Starter', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'Pro', exact: true })).toBeVisible();
  await expect(page.getByText('Priority review before publishing')).toBeVisible();
  await expect(page.locator('.is-tier-pro')).not.toContainText('Priority review before publishing');
  await expect(page.locator('.is-tier-starter')).not.toContainText('WhatsApp tap insights');
  await expect(page.locator('.is-tier-pro')).not.toContainText('views & taps');
  await expect(page.locator('.is-tier-starter .plan-price')).toHaveText('299 EGP');
  await expect(page.locator('.is-tier-starter .plan-price-regular')).toContainText('399 EGP');
  await expect(page.locator('.is-tier-starter')).toContainText('Earn a Coach page (first 15 coaches)');
  await expect(page.locator('.is-tier-starter [data-badge-preview="founding-coach"]')).toContainText('Coach');
  await expect(page.locator('.is-tier-pro .plan-price')).toHaveText('499 EGP');
  await expect(page.locator('.is-tier-pro .plan-price-regular')).toContainText('699 EGP');
  await expect(page.getByText('79 EGP / 30 days', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Add-ons', exact: true })).toBeVisible();
  await expect(page.locator('.addons-grid')).toContainText('699 EGP / year');
  await expect(page.locator('.addons-grid')).toContainText('Pro plan only');
  await expect(page.locator('.addons-grid')).not.toContainText('349 EGP Founder');
  await expect(page.locator('.plan-trial-pill')).toHaveCount(2);
  await expect(page.locator('.plan-feature-soon')).toHaveCount(0);
  await expect(page.locator('#main')).not.toContainText(/coming soon/i);
  await expect(page.locator('#main')).not.toContainText(/shop insights/i);
  await expect(page.locator('.is-tier-personal .plan-trial-pill')).toHaveCount(0);
  await expect(page.locator('.is-tier-starter .plan-trial-pill')).toContainText('14-day free trial');
  await expect(page.locator('.is-tier-pro .plan-trial-pill')).toContainText('14-day free trial');
  await expect(page.locator('.is-tier-personal')).toContainText('Free, forever');
  await expect(page.locator('.is-tier-pro li [data-badge-preview="founding"]')).toBeVisible();
  await expect(page.locator('.is-tier-pro li [data-badge-preview="verified"]')).toBeVisible();
  await expect(
    page
      .locator('.is-tier-pro .plan-features li')
      .filter({ has: page.locator('[data-badge-preview="founding"]') })
      .locator('[data-badge-preview="verified"]'),
  ).toHaveCount(0);
  await expect(page.locator('.plans-explainer')).toContainText('What is a Featured ad?');
  await expect(page.locator('.plans-explainer')).toContainText('What happens when you request a trial?');
  await expect(page.locator('.plans-custom-strip')).toBeVisible();

  const fallbackRes = await request.get('/api/support-contact?plan=starter&locale=en', {
    maxRedirects: 0,
  });
  expect(fallbackRes.status()).toBe(307);
  expect(fallbackRes.headers()['location']).toMatch(/\/en\/about#support$/);
  expect(fallbackRes.headers()['referrer-policy']).toBe('no-referrer');
  expect(fallbackRes.headers()['cache-control']).toContain('no-store');

  const plansCopyButton = page.locator('.plans-status-banner').getByRole('button', { name: /Copy/i });
  await plansCopyButton.click();
  await expect(plansCopyButton).toContainText('Email copied');

  // Starter/Pro CTAs route users to /about#support where support email and copy button live.
  await page.getByRole('link', { name: 'Request 14-day Starter trial', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/about#support$/);
  await expect(page.locator('#support')).toContainText('Cairo, Egypt');
  await expect(page.locator('#support')).toContainText('support@raketna.com');

  const supportCopyButton = page.locator('#support').getByRole('button', { name: /Copy/i });
  await supportCopyButton.click();
  await expect(supportCopyButton).toContainText('Email copied');

  // Narrow-screen 320px EN/AR dark-only check with zero horizontal overflow.
  await page.setViewportSize({ width: 320, height: 780 });
  for (const route of ['privacy', 'terms', 'refund-policy', 'plans', 'about'] as const) {
    for (const locale of ['en', 'ar'] as const) {
      await page.goto(`/${locale}/${route}`);
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    }
  }
});

test('SEO endpoints, canonical/hreflang tags, JSON-LD, and demo noindex guards work cleanly', async ({ page, request }) => {
  const robotsRes = await request.get('/robots.txt');
  expect(robotsRes.status()).toBe(200);
  const robotsText = await robotsRes.text();
  expect(robotsText).toContain('Allow: /api/media/');
  expect(robotsText).toContain('Disallow: /en/admin');
  expect(robotsText).toContain('Disallow: /en/account');
  expect(robotsText).toContain('Disallow: /en/demo');
  expect(robotsText).toContain('Sitemap:');

  const sitemapRes = await request.get('/sitemap.xml');
  expect(sitemapRes.status()).toBe(200);
  const sitemapXml = await sitemapRes.text();
  expect(sitemapXml).toContain('<urlset');
  expect(sitemapXml).toContain('/en</loc>');
  expect(sitemapXml).toContain('/ar</loc>');
  expect(sitemapXml).toContain('/en/about</loc>');
  expect(sitemapXml).toContain('/en/plans</loc>');
  expect(sitemapXml).toContain('hreflang="ar"');

  for (const locale of ['en', 'ar'] as const) {
    await page.goto(`/${locale}`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /index,\s*follow/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`/${locale}$`));
    await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute('href', /\/en$/);
    await expect(page.locator('link[rel="alternate"][hreflang="ar"]')).toHaveAttribute('href', /\/ar$/);
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute('href', /\/en$/);
    const homeLd = await page.locator('script[type="application/ld+json"]').first().textContent();
    expect(homeLd).toContain('"@type":"WebSite"');

    await page.goto(`/${locale}/demo`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  }

  await page.goto('/en/about');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/en\/about$/);
  const faqLd = await page.locator('script[type="application/ld+json"]').first().textContent();
  expect(faqLd).toContain('"@type":"FAQPage"');
});
