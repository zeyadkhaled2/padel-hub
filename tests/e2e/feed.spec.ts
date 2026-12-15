import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SCREENSHOT_DIR =
  process.env.FEED_SCREENSHOT_DIR ||
  join(process.cwd(), '.cache', 'feed-screenshots');

test.describe('Marketplace Feed experience', () => {
  test('defaults to Feed, persists Feed/Grid selection, preserves filters, and has zero overflow or hydration errors', async ({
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

    // Feed is the default view for first-time visitors.
    await expect(page.locator('[data-marketplace-view="feed"]')).toBeVisible();
    await expect(page.locator('[data-view-option="feed"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('[data-view-option="grid"]')).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    // Switch to Grid and verify persistence across reload.
    await page.locator('[data-view-option="grid"]').click();
    await expect(page.locator('[data-marketplace-view="grid"]')).toBeVisible();
    await expect(page.locator('[data-view-option="grid"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await page.reload();
    await expect(page.locator('[data-marketplace-view="grid"]')).toBeVisible();
    await expect(page.locator('[data-view-option="grid"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Apply a filter and verify it remains applied when switching back to Feed.
    await page.goto('/en?category=rackets&condition=used#equipment-heading');
    await expect(page.locator('[data-marketplace-view="grid"]')).toBeVisible();
    await page.locator('[data-view-option="feed"]').click();
    await expect(page.locator('[data-marketplace-view="feed"]')).toBeVisible();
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
          ]
        : [
            { width: 390, height: 844 },
            { width: 360, height: 800 },
          ];

    for (const locale of ['en', 'ar'] as const) {
      for (const vp of viewports) {
        await page.setViewportSize(vp);
        await page.goto(`/${locale}`);
        await expect(page.locator('html')).toHaveAttribute(
          'dir',
          locale === 'ar' ? 'rtl' : 'ltr',
        );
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
      await page.locator('[data-view-option="feed"]').click();
      await expect(page.locator('[data-marketplace-view="feed"]')).toBeVisible();
      await page.screenshot({
        path: join(SCREENSHOT_DIR, 'desktop-1440-feed.png'),
        fullPage: false,
      });
      await page.locator('[data-view-option="grid"]').click();
      await expect(page.locator('[data-marketplace-view="grid"]')).toBeVisible();
      await page.screenshot({
        path: join(SCREENSHOT_DIR, 'desktop-1440-grid.png'),
        fullPage: false,
      });
    } else {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/en');
      await page.locator('[data-view-option="feed"]').click();
      await expect(page.locator('[data-marketplace-view="feed"]')).toBeVisible();
      await page.screenshot({
        path: join(SCREENSHOT_DIR, 'mobile-390-feed.png'),
        fullPage: false,
      });
      await page.locator('[data-view-option="grid"]').click();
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
