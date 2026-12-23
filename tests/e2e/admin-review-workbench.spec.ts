import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { localFixtureAppOrigin, localFixtureDb, setFixtureTheme } from './fixture-env';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.skip(process.env.PADELHUB_AUTH_E2E !== '1', 'Local Auth and Storage required');

function totp(secret: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret.toUpperCase().replace(/=+$/, '')].map(c => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map(byte => parseInt(byte, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac('sha1', key).update(counter).digest(); const offset = digest[19] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
}

test('pending workbench: real authenticated approvals and rejections advance safely within filtered queue', async ({ page, browser }, info) => {
  test.setTimeout(240000);
  const url = process.env.PADELHUB_SUPABASE_URL!;
  if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname)) throw new Error('Local test only');
  const service = createClient(url, process.env.PADELHUB_SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const suffix = `${Date.now()}${info.project.name === 'mobile' ? 'm' : 'd'}`;
  const password = 'Local-admin-only-739!';
  const adminEmail = `review-workbench-admin-${suffix}@example.test`;
  const ownerEmail = `review-workbench-owner-${suffix}@example.test`;
  const admin = await service.auth.admin.createUser({ email: adminEmail, password, email_confirm: true });
  const owner = await service.auth.admin.createUser({ email: ownerEmail, password, email_confirm: true });
  if (admin.error || owner.error) throw new Error('Cannot create local fixtures');
  const ownerId = owner.data.user.id;
  const seller = createClient(url, process.env.PADELHUB_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  await seller.auth.signInWithPassword({ email: ownerEmail, password });
  const rpc = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await seller.rpc(name, args);
    if (result.error) throw new Error(`${name}: ${result.error.code}`);
    return result.data;
  };
  await rpc('create_seller_profile', { p_username: `rw_${suffix}`, p_display_name: 'Synthetic review seller', p_governorate_slug: 'cairo' });
  await rpc('update_seller_profile', { p_expected_version: 1, p_patch: { is_public: true } });
  await rpc('update_my_contact', { p_expected_profile_version: 2, p_expected_contact_version: 1, p_whatsapp_e164: '+201000000001', p_public_contact_consent: true });
  const makeAd = async (index: number) => {
    const title = `Synthetic review racket ${suffix} ${index}`;
    const draft = await rpc('create_listing_draft', { p_category: 'rackets' });
    const id = draft.id;
    await rpc('update_listing_draft', { p_listing_id: id, p_expected_version: 1, p_patch: { title, brand_slug: 'bullpadel', model: 'Vertex 04', description: 'Synthetic moderation test. Transparent condition disclosure.', governorate_slug: 'cairo', condition: 'used', condition_disclosure: 'Clean frame, light wear on grip', racket_damage_repair_disclosure: 'No repairs', offer_type: 'sale', price_egp: 4800 + index * 100, racket_year: 2025, racket_shape: 'diamond' } });
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800" viewBox="0 0 640 800"><rect width="640" height="800" fill="#10283a"/><g transform="translate(320 330) rotate(-8)"><path d="M0,-232 C125,-230 190,-128 183,-15 C178,89 123,154 25,177 L22,292 L-22,292 L-25,177 C-123,152 -178,88 -183,-15 C-190,-128 -125,-230 0,-232Z" fill="#2d3848" stroke="#d6e6f3" stroke-width="10"/><path d="M-23,215 L23,215 L23,316 Q0,328 -23,316Z" fill="#8793a7"/><path d="M-145,0 L147,-75" stroke="#608fff" stroke-width="27"/>${[-120,-60,0,60].map(y => [-105,-35,35,105].map(x => `<circle cx="${x}" cy="${y}" r="13" fill="#0a1826"/>`).join('')).join('')}</g><text x="24" y="766" font-family="Arial" font-size="19" fill="#e2e8f0">SYNTHETIC QA PHOTO</text></svg>`);
    const bytes = await sharp(svg).webp().toBuffer();
    const hash = createHash('sha256').update(bytes).digest('hex');
    const asset = randomUUID(); const attempt = randomUUID(); const manifest: Record<string, unknown> = {};
    for (const variant of ['thumb', 'card', 'full']) {
      const key = `processed/${asset}/${attempt}/${variant}.webp`;
      const upload = await service.storage.from('media-private').upload(key, bytes, { contentType: 'image/webp' });
      if (upload.error) throw new Error('Synthetic photo upload failed');
      manifest[variant] = { key, sha256: hash, bytes: bytes.length };
    }
    const photo = await service.rpc('save_listing_photo', { p_owner: ownerId, p_listing: id, p_version: 2, p_asset: asset, p_attempt: attempt, p_mime: 'image/webp', p_bytes: bytes.length * 3, p_width: 640, p_height: 800, p_hash: hash, p_manifest: manifest });
    if (photo.error) throw new Error('Fixture attachment failed');
    await rpc('submit_listing', { p_listing_id: id, p_expected_version: 3 });
    return { id, asset, title };
  };
  const first = await makeAd(1); const second = await makeAd(2);
  execFileSync('docker', ['exec', '-i', localFixtureDb(), 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
    input: `insert into private.admin_roles(user_id,role) select id,'admin' from auth.users where id='${admin.data.user.id}' and email='${adminEmail}';`, stdio: ['pipe', 'pipe', 'pipe'],
  });
  const sellerContext = await browser.newContext({ baseURL: localFixtureAppOrigin() });
  const sellerPage = await sellerContext.newPage();
  const login = async (p: typeof page, email: string) => {
    await p.goto('/en/auth/signin'); await p.getByLabel('Email address').fill(email);
    await p.getByLabel('Password', { exact: true }).fill(password);
    await p.getByRole('button', { name: 'Sign in', exact: true }).click(); await expect(p).toHaveURL(/\/account$/);
  };
  const queue = `/admin/listings?q=${suffix}&status=pending&category=rackets&sort=pending`;
  const reviewHref = (id: string, locale = 'en') => `/${locale}/admin/listings/${id}?returnTo=${encodeURIComponent(queue)}`;
  const photoUrl = `/api/admin/listings/${first.id}/photos/${first.asset}?variant=card`;
  try {
    await login(sellerPage, ownerEmail);
    expect((await sellerPage.goto(reviewHref(first.id)))?.status()).toBe(404);
    expect((await sellerPage.request.get(photoUrl)).status()).not.toBe(200);
    await login(page, adminEmail);
    await page.goto(reviewHref(first.id));
    await expect(page.getByRole('heading', { name: 'Admin verification' })).toBeVisible();
    expect((await page.request.get(photoUrl)).status()).not.toBe(200);
    await page.getByRole('button', { name: 'Set up authenticator' }).click();
    const secret = await page.getByTestId('mfa-secret').innerText();
    await page.getByLabel('Authenticator code').fill(totp(secret));
    await page.getByRole('button', { name: 'Verify code' }).click();
    await expect(page.getByRole('heading', { name: 'Admin overview' })).toBeVisible();
    for (const locale of ['en', 'ar']) {
      await page.goto(reviewHref(first.id, locale));
      await expect(page.locator('[data-review-summary]')).toBeVisible();
      await expect(page.locator('[data-review-form] input[name="advance"]')).toBeChecked();
      await page.locator('[data-admin-detail="listing"] figure img').first().scrollIntoViewIfNeeded();
      await expect.poll(() => page.locator('[data-admin-detail="listing"] figure img').evaluateAll(imgs => imgs.length > 0 && imgs.every(i => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0))).toBe(true);
      expect(await page.evaluate(() => document.documentElement.dir)).toBe(locale === 'ar' ? 'rtl' : 'ltr');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await setFixtureTheme(page, locale === 'en' ? 'light' : 'dark');
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `.cache/admin-workbench-${info.project.name}-${locale}.png`, fullPage: true });
      expect(await page.content()).not.toContain(`processed/${first.asset}/`);
    }
    await page.goto(reviewHref(first.id));
    const stale = await page.context().newPage(); await stale.goto(reviewHref(first.id));
    // Missing reason must fail without leaving the current review.
    await page.getByRole('button', { name: 'Reject ad', exact: true }).click();
    await expect(page.locator('[data-review-form]').getByRole('alert')).toContainText('Enter a moderation reason');
    await expect(page).toHaveURL(new RegExp(first.id));
    await expect(page.locator('[data-review-form] input[name="advance"]')).toBeChecked();
    await page.getByRole('button', { name: 'Approve ad', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(second.id));
    await expect(page.getByRole('status').filter({ hasText: 'Review decision saved.' })).toBeVisible();
    expect((await sellerPage.request.get(`/en/equipment/${first.id}`)).status()).toBe(200);
    await stale.getByRole('button', { name: 'Approve ad', exact: true }).click();
    await expect(stale.locator('[data-review-form]').getByRole('alert')).toContainText('changed');
    await expect(stale).toHaveURL(new RegExp(first.id)); await stale.close();
    await page.getByLabel('Reason for rejection').fill('Synthetic correction required.');
    await page.getByRole('button', { name: 'Reject ad', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/admin\/listings\?/);
    await expect(page.getByRole('status').filter({ hasText: 'Review decision saved.' })).toBeVisible();
    expect(new URL(page.url()).searchParams.get('q')).toBe(suffix);
    expect(new URL(page.url()).searchParams.get('status')).toBe('pending');
    await expect(page.getByText('No ads match this view.', { exact: false })).toBeVisible();
    expect((await sellerPage.request.get(`/en/equipment/${second.id}`)).status()).toBe(404);
    await sellerPage.goto(`/en/account/listings/${second.id}`);
    await expect(sellerPage.getByRole('region', { name: 'Your ad needs a small update', exact: true }).filter({ visible: true }).getByText('Synthetic correction required.', { exact: true })).toBeVisible();
  } finally {
    await sellerContext.close();
  }
});

