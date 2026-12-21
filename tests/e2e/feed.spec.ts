import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SCREENSHOT_DIR =
  process.env.FEED_SCREENSHOT_DIR ||
  join(process.cwd(), '.cache', 'feed-screenshots');

test.describe('Marketplace Feed experience', () => {
  test('starts dark and preserves the explicit theme across reload and locale changes', async ({
    page,
  }) => {
    await page.goto('/en');
    const html = page.locator('html');
    const theme = page.locator('.theme-switch');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(theme).toHaveAttribute('aria-pressed', 'false');
    await theme.click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(theme).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await page.goto('/ar');
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(theme).toHaveAccessibleName('فاتح');
    await theme.click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
  });

  test('defaults to Grid, persists Feed/Grid selection, preserves filters, and has zero overflow or hydration errors', async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    await page.goto('/en');
    await page.evaluate(() => {
      window.localStorage.removeItem('raketna_marketplace_view');
    });
    await page.reload();

    const isMobile = info.project.name === 'mobile';
    const desktopButton = (view: 'feed' | 'grid') =>
      page.locator(`[data-view-option="${view}"]`);
    const mobileButton = page.locator('[data-view-target]');
    const selectView = (view: 'feed' | 'grid') =>
      isMobile ? page.locator(`[data-view-target="${view}"]`) : desktopButton(view);
    const expectView = async (view: 'feed' | 'grid') => {
      const other = view === 'feed' ? 'grid' : 'feed';
      await expect(page.locator(`[data-marketplace-view="${view}"]`)).toBeVisible();
      const toolbar = page.locator('.feed-top-bar');
      await expect(toolbar.locator('#equipment-heading')).toHaveClass(/\bsr-only\b/);
      await expect(toolbar.locator('.feed-top-heading')).toHaveCount(0);
      if (isMobile) {
        await expect(mobileButton).toBeVisible();
        await expect(mobileButton).toHaveAttribute('data-view-target', other);
        await expect(desktopButton('feed')).toBeHidden();
        await expect(desktopButton('grid')).toBeHidden();
      } else {
        await expect(mobileButton).toBeHidden();
        await expect(desktopButton(view)).toBeVisible();
        await expect(desktopButton(view)).toHaveAttribute('aria-pressed', 'true');
        await expect(desktopButton(other)).toHaveAttribute('aria-pressed', 'false');
      }
    };

    await expectView('grid');
    if (isMobile) {
      await expect(mobileButton).toHaveText('Feed');
      await selectView('feed').press('Enter');
      await expect(mobileButton).toBeFocused();
      await expect(mobileButton).toHaveText('Grid');
    } else {
      await selectView('feed').click();
    }
    await expectView('feed');

    await page.reload();
    await expectView('feed');
    await selectView('grid').click();
    await expectView('grid');

    // Layout changes must not replace the current search or filters.
    await page.goto('/en?q=padel&category=rackets&condition=used#equipment-heading');
    await expectView('grid');
    await selectView('feed').click();
    await expectView('feed');
    expect(new URL(page.url()).searchParams.get('q')).toBe('padel');
    expect(new URL(page.url()).searchParams.get('category')).toBe('rackets');
    expect(new URL(page.url()).searchParams.get('condition')).toBe('used');

    await page.reload();
    await expect(page.locator('[data-marketplace-view="feed"]')).toBeVisible();
    expect(new URL(page.url()).searchParams.get('category')).toBe('rackets');

    // Guests must sign in before saving. Authenticated behavior is exercised
    // against populated loopback fixtures in scripts/test-feed-saves.mjs.
    await page.goto('/en');
    const firstPost = page.locator('.feed-post-card').first();
    if (await firstPost.count()) {
      await firstPost.locator('.feed-post-heart-btn').click();
      await expect(page).toHaveURL(/\/en\/auth\/signin/);
    }

    // Check viewports for zero horizontal overflow in EN and AR.
    const viewports =
      info.project.name === 'desktop'
        ? [
            { width: 1440, height: 900 },
            { width: 768, height: 1024 },
            { width: 1024, height: 900 },
          ]
        : [
            { width: 375, height: 812 },
            { width: 390, height: 844 },
            { width: 430, height: 932 },
            { width: 320, height: 800 },
          ];

    for (const locale of ['en', 'ar'] as const) {
      for (const vp of viewports) {
        await page.setViewportSize(vp);
        await page.goto(`/${locale}`);
        await expect(page.locator('html')).toHaveAttribute(
          'dir',
          locale === 'ar' ? 'rtl' : 'ltr',
        );
        await expectView('feed');
        if (isMobile) {
          await expect(mobileButton).toHaveText(locale === 'ar' ? 'الشبكة' : 'Grid');
          await selectView('grid').click();
          await expectView('grid');
          await expect(mobileButton).toHaveText(locale === 'ar' ? 'المنشورات' : 'Feed');
          await selectView('feed').click();
          await expectView('feed');
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `Overflow in ${locale} at ${vp.width}px`).toBeLessThanOrEqual(1);
      }
    }

    // Capture screenshots at 1440px (desktop) and 390px (mobile) in Feed and Grid views.
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
    if (info.project.name === 'desktop') {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/en');
      await expectView('feed');
      await expect(page.locator('[data-marketplace-view="feed"]')).toBeVisible();
      await page.screenshot({
        path: join(SCREENSHOT_DIR, 'desktop-1440-feed.png'),
        fullPage: false,
      });
      await selectView('grid').click();
      await expect(page.locator('[data-marketplace-view="grid"]')).toBeVisible();
      await page.screenshot({
        path: join(SCREENSHOT_DIR, 'desktop-1440-grid.png'),
        fullPage: false,
      });
    } else {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/en');
      await expectView('feed');
      await expect(page.locator('[data-marketplace-view="feed"]')).toBeVisible();
      await page.screenshot({
        path: join(SCREENSHOT_DIR, 'mobile-390-feed.png'),
        fullPage: false,
      });
      await selectView('grid').click();
      await expect(page.locator('[data-marketplace-view="grid"]')).toBeVisible();
      await page.screenshot({
        path: join(SCREENSHOT_DIR, 'mobile-390-grid.png'),
        fullPage: false,
      });
    }

    expect(
      errors.filter((e) => /hydration|mismatch|Minified React error/i.test(e)),
    ).toEqual([]);
  });
});
