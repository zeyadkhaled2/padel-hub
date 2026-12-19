import { expect, test } from '@playwright/test';

const locales = [
  {
    id: 'en',
    badge: '30-day free trial',
    starter: 'Request 30-day Starter trial',
    pro: 'Request 30-day Pro trial',
    duration: '30 days from manual activation',
    autoCharge: 'no automatic charge',
    checkout: 'Online checkout is not available yet.',
    unrelatedRefund: '7–14 day error refunds',
    unrelatedAddon: '79 EGP / 30 days',
    wrongTrial: /14[- ]day\s+(?:free\s+)?trial|trial[\w\s-]{0,12}14\s+days/i,
  },
  {
    id: 'ar',
    badge: 'تجربة مجانية ٣٠ يومًا',
    starter: 'اطلب تجربة Starter (٣٠ يوم مجانًا)',
    pro: 'اطلب تجربة Pro (٣٠ يوم مجانًا)',
    duration: '٣٠ يومًا من التفعيل اليدوي',
    autoCharge: 'مفيش خصم تلقائي',
    checkout: 'الدفع أونلاين مش متاح حاليًا.',
    unrelatedRefund: '٧–١٤ يوم عمل لأخطاء الدفع',
    unrelatedAddon: '٧٩ ج.م / ٣٠ يومًا',
    wrongTrial: /تجرب[ةتك][^.،]{0,14}١٤\s+يوم/,
  },
] as const;

for (const copy of locales) {
  test(`${copy.id}: Starter and Pro advertise one manually activated 30-day trial`, async ({ page }) => {
    const result = await page.goto(`/${copy.id}/plans`);
    expect(result?.status()).toBe(200);

    const main = page.locator('#main');
    const trial = page.locator('.plans-trust-grid .plans-trust-item').nth(1);
    await expect(main.locator('.plan-trial-pill')).toHaveText([copy.badge, copy.badge]);
    await expect(main.locator('.is-tier-personal .plan-trial-pill')).toHaveCount(0);
    await expect(main.getByRole('link', { name: copy.starter, exact: true })).toBeVisible();
    await expect(main.getByRole('link', { name: copy.pro, exact: true })).toBeVisible();
    await expect(trial).toContainText(copy.duration);
    await expect(trial).toContainText(copy.autoCharge);
    await expect(trial).toContainText(copy.checkout);
    await expect(main).not.toContainText(copy.wrongTrial);
    await expect(main.getByText(copy.unrelatedAddon, { exact: true })).toBeVisible();
    await expect(main).toContainText(copy.unrelatedRefund);
  });
}
