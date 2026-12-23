import { localFixtureDb, localFixtureAppOrigin, setFixtureTheme } from './fixture-env';
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';

test.use({ trace: 'off', screenshot: 'off', video: 'off' }); // Never capture credentials or MFA enrollment.
test.skip(process.env.PADELHUB_AUTH_E2E !== '1', 'Disposable Auth and Storage required');

function operator(sql: string) {
  execFileSync('docker', ['exec', '-i', localFixtureDb(), 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
    input: sql, stdio: ['pipe', 'pipe', 'pipe'],
  });
}
function totp(secret: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret.toUpperCase().replace(/=+$/, '')].map(c => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map(byte => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[19] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
}

test('Growth intelligence uses actual authorized events and renders on desktop/mobile in both languages and themes', async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const dbUrl = process.env.PADELHUB_SUPABASE_URL!;
  if (!['127.0.0.1', 'localhost'].includes(new URL(dbUrl).hostname)) throw new Error('Local test only');
  localFixtureDb();
  const service = createClient(dbUrl, process.env.PADELHUB_SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const suffix = String(Date.now()) + (info.project.name === 'mobile' ? 'm' : 'd');
  const password = 'Local-growth-fixture-821!';
  const adminEmail = 'growth-admin-' + suffix + '@example.test';
  const sellerEmail = 'growth-seller-' + suffix + '@example.test';
  const username = 'growth_' + suffix;
  const [admin, seller] = await Promise.all([
    service.auth.admin.createUser({ email: adminEmail, password, email_confirm: true }),
    service.auth.admin.createUser({ email: sellerEmail, password, email_confirm: true }),
  ]);
  if (admin.error || seller.error) throw new Error('Growth fixture account creation failed');
  const sellerClient = createClient(dbUrl, process.env.PADELHUB_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  if ((await sellerClient.auth.signInWithPassword({ email: sellerEmail, password })).error) throw new Error('Growth fixture login failed');
  const rpc = async (name: string, args: Record<string, unknown>) => {
    const result = await sellerClient.rpc(name, args);
    if (result.error) throw new Error('Growth fixture RPC failed: ' + name + ' ' + result.error.code);
    return result.data;
  };
  const profile = await rpc('create_seller_profile', {
    p_username: username, p_display_name: 'Growth demo seller', p_governorate_slug: 'cairo', p_account_type: 'individual',
  });
  await rpc('update_seller_profile', { p_expected_version: 1, p_patch: { is_public: true } });
  await rpc('update_my_contact', {
    p_expected_profile_version: 2, p_expected_contact_version: 1,
    p_whatsapp_e164: '+201000000811', p_public_contact_consent: true,
  });
  const draft = await rpc('create_listing_draft', { p_category: 'balls' });
  const listingId = draft.id as string;
  const title = 'Growth demo balls ' + suffix;
  await rpc('update_listing_draft', {
    p_listing_id: listingId, p_expected_version: 1,
    p_patch: {
      title, brand_slug: 'head', model: 'Pro S', description: 'Synthetic growth fixture only.',
      governorate_slug: 'cairo', condition: 'new', condition_disclosure: 'Sealed synthetic pack',
      offer_type: 'sale', price_egp: 280, balls_quantity_packaging: '3 balls',
    },
  });
  const bytes = await sharp({ create: { width: 320, height: 240, channels: 3, background: '#14533c' } }).webp().toBuffer();
  const hash = createHash('sha256').update(bytes).digest('hex');
  const asset = randomUUID();
  const attempt = randomUUID();
  const manifest: Record<string, unknown> = {};
  for (const variant of ['thumb', 'card', 'full']) {
    const key = 'processed/' + asset + '/' + attempt + '/' + variant + '.webp';
    if ((await service.storage.from('media-private').upload(key, bytes, { contentType: 'image/webp' })).error) throw new Error('Fixture upload failed');
    manifest[variant] = { key, sha256: hash, bytes: bytes.length };
  }
  const saved = await service.rpc('save_listing_photo', {
    p_owner: seller.data.user.id, p_listing: listingId, p_version: 2, p_asset: asset, p_attempt: attempt,
    p_mime: 'image/webp', p_bytes: bytes.length * 3, p_width: 320, p_height: 240, p_hash: hash, p_manifest: manifest,
  });
  if (saved.error) throw new Error('Fixture photo save failed');
  // Seed only this synthetic listing in disposable storage. No business workflow changed.
  operator("insert into private.admin_roles(user_id,role) values('" + admin.data.user.id + "','admin');" +
    "update public.listings set status='active',last_approved_content_version=content_version,approved_at=now()-interval '15 days'," +
    "published_at=now()-interval '15 days',updated_at=now()-interval '15 days',last_confirmed_available_at=null where id='" + listingId + "';" +
    "insert into private.listing_moderation_state(listing_id,last_decision,reviewed_content_version,reviewed_media_manifest)" +
    " select l.id,'approved',l.content_version,(select coalesce(jsonb_agg(jsonb_build_object('media_id',a.id,'sort_order',m.sort_order,'ready_attempt_id',a.ready_attempt_id,'content_sha256',a.content_sha256,'variants',a.ready_manifest) order by m.sort_order),'[]'::jsonb) from public.listing_media m join public.media_assets a on a.id=m.media_id where m.listing_id=l.id) from public.listings l where l.id='" + listingId + "'" +
    " on conflict (listing_id) do update set last_decision='approved',reviewed_content_version=excluded.reviewed_content_version," +
    " reviewed_media_manifest=excluded.reviewed_media_manifest;" +
    "insert into private.listing_daily_metrics(listing_id,day,views,contacts,whatsapp_button_clicks)" +
    " values('" + listingId + "',(now() at time zone 'UTC')::date-1,100000,90000,3000);");

  const sellerContext = await browser.newContext({ baseURL: localFixtureAppOrigin() });
  const sellerPage = await sellerContext.newPage();
  const login = async (p: typeof page, email: string) => {
    await p.goto('/en/auth/signin');
    await p.getByLabel('Email address').fill(email);
    await p.getByLabel('Password', { exact: true }).fill(password);
    await p.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(p).toHaveURL(/\/account$/);
  };
  try {
    await page.goto('/en/admin/analytics');
    await expect(page).toHaveURL(/auth\/signin/);
    await login(sellerPage, sellerEmail);
    expect((await sellerPage.goto('/en/admin/analytics'))?.status()).toBe(404);
    expect((await sellerClient.rpc('admin_growth_intelligence')).error?.code).toBe('42501');
    await login(page, adminEmail);
    await page.goto('/en/admin/analytics');
    await expect(page).toHaveURL(/\/en\/admin$/);
    await expect(page.getByRole('heading', { name: 'Admin verification' })).toBeVisible();
    await page.getByRole('button', { name: 'Set up authenticator' }).click();
    const secret = await page.getByTestId('mfa-secret').innerText();
    await page.getByLabel('Authenticator code').fill(totp(secret));
    await page.getByRole('button', { name: 'Verify code' }).click();
    await expect(page.getByRole('heading', { name: 'Admin overview' })).toBeVisible();

    await page.goto('/en/admin/analytics?growthCategory=balls');
    const growth = page.locator('[data-admin-growth]');
    await expect(growth).toBeVisible();
    const row = growth.locator('[data-admin-growth-listing="' + listingId + '"]');
    await expect(row).toBeVisible();
    await expect(row).toContainText('100,000');
    await expect(row).toContainText('3,000');
    await expect(row).toContainText('3%');
    await expect(row).not.toContainText('90,000');
    await expect(growth.locator('[data-admin-growth-stale-listing="' + listingId + '"]')).toBeVisible();
    expect(await growth.innerText()).not.toContain('+201000000811');
    expect(await growth.innerText()).not.toContain(seller.data.user.id);

    await row.getByRole('link', { name: title }).click();
    await expect(page).toHaveURL(new RegExp('/admin/listings/' + listingId));
    await page.goto('/en/admin/analytics?growthCategory=balls');
    await row.getByRole('link', { name: 'Open seller @' + username }).click();
    await expect(page).toHaveURL(new RegExp('/admin/sellers/' + profile.public_id));

    await page.goto('/en/admin/analytics?growthCategory=balls');
    const filter = growth.getByRole('navigation', { name: 'Filter growth shortlists by category' });
    await expect(filter.getByRole('link', { name: 'Balls', exact: true })).toHaveAttribute('aria-current', 'page');
    await filter.getByRole('link', { name: 'Rackets', exact: true }).click();
    await expect(page).toHaveURL(/growthCategory=rackets/);
    await expect(row).toHaveCount(0);
    await expect(growth.locator('[data-admin-growth-supply] li')).toHaveCount(4);
    await page.goto('/en/admin/analytics?growthCategory=invalid');
    await expect(filter.getByRole('link', { name: 'All categories' })).toHaveAttribute('aria-current', 'page');

    // Explicitly capture only after completed MFA and only synthetic fixture data.
    if (info.project.name === 'desktop') {
      mkdirSync('.cache/admin-growth-screenshots', { recursive: true });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      for (const width of [320, 390, 768, 1440]) {
        for (const locale of ['en', 'ar']) {
          for (const theme of ['light', 'dark'] as const) {
            await page.setViewportSize({ width, height: 900 });
            await page.goto('/' + locale + '/admin/analytics?growthCategory=balls');
            await expect(row).toBeVisible();
            await setFixtureTheme(page, theme);
            expect(await page.locator('html').getAttribute('dir')).toBe(locale === 'ar' ? 'rtl' : 'ltr');
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
            expect(await row.getByRole('link', { name: title }).evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
            if ((width === 1440 && locale === 'en' && theme === 'light') || (width === 390 && locale === 'ar' && theme === 'dark')) {
              await growth.screenshot({ path: '.cache/admin-growth-screenshots/growth-' + width + '-' + locale + '-' + theme + '.png', animations: 'disabled' });
            }
          }
        }
      }
      expect(errors).toEqual([]);
    }
  } finally {
    await sellerContext.close();
  }
});
