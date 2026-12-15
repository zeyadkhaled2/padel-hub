import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import sharp from 'sharp';

// Synthetic mock boundary and local browser only. No hosted accounts or files.
const origin = 'http://127.0.0.1:3248';
const userId = '11111111-1111-4111-8111-111111111111';
const listingId = '22222222-2222-4222-8222-222222222222';
const profileId = '33333333-3333-4333-8333-333333333333';
const attemptId = '55555555-5555-4555-8555-555555555555';
const iso = '2026-12-14T16:00:00Z';
const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'admin@example.test',
  email_confirmed_at: iso, factors: [] };
const now = Math.floor(Date.now() / 1000);
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
  sub: userId, aud: 'authenticated', role: 'authenticated', aal: 'aal2',
  amr: [{ method: 'password', timestamp: now }, { method: 'totp', timestamp: now }],
  iat: now, exp: now + 3600, session_id: listingId,
})}.fixture`;
const profile = { user_id: userId, version: 3, username: 'sample_seller', display_name: 'Sample Padel Seller',
  account_type: 'business', account_status: 'active', is_public: true, public_contact_consent: true, has_contact: true };
const sellerDetail = {
  profile: { ...profile, public_id: profileId, public_profile_visible: true, governorate_slug: 'cairo',
    district_text: 'Maadi', bio: 'Fixture seller with a long bidirectional display field العربية and private metadata omitted.',
    favorite_racket: 'Vertex 04', public_contact_consented_at: iso, created_at: iso, updated_at: iso },
  allowance: { individual_default: 5, business_default: 20, default_limit: 5, override_limit: 6, effective_limit: 6,
    active_count: 1, pending_count: 2, used_count: 3, remaining_count: 3, over_limit: false, override_min: 0, override_max: 500 },
  listing_counts: { total: 3, public_visible: 1, draft: 0, pending: 2, rejected: 0, active: 1, reserved: 0,
    sold: 0, traded: 0, archived: 0, removed: 0 },
  open_reports_count: 1, engagement_30d: { views: 42, contacts: 7, window_end_utc: '2026-12-14' }, recent_activity: [],
};
const path = `/api/admin/sellers/${profileId}/bulk-import`;
const photoInput = await sharp({ create: { width: 100, height: 125, channels: 3, background: '#24345c' } }).png().toBuffer();
const sellerId = '66666666-6666-4666-8666-666666666666';
const testRow = {
  sku: 'SHOP-001', category: 'balls', title: 'New Padel balls', brand: 'Head',
  model: 'Pro', condition: 'new', price_egp: 250, description: 'Three sealed Padel balls.',
  shoe_size_eu: null, balls_quantity_packaging: '3 in a sealed can', condition_disclosure: 'Sealed',
  racket_damage_repair_disclosure: null,
};
const serviceKey = 'sb_secret_bulk_fixture_only';
let allowed = true, approvedProfile = true, sellerType = 'business', sellerStatus = 'active', remaining = 3;
let writes = 0, uploads = 0, record = null, savedPhoto = null, unauthorizedCall = false;
const mock = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const piece of req) chunks.push(piece);
  res.setHeader('content-type', 'application/json');
  const send = (data, status = 200) => { res.statusCode = status; res.end(JSON.stringify(data)); };
  const url = new URL(req.url, origin);
  const endpoint = url.pathname;
  const service = req.headers.apikey === serviceKey;
  if (endpoint === '/auth/v1/settings') return send({ mailer_autoconfirm: false, external: { email: true } });
  if (endpoint === '/auth/v1/token') return send({ access_token: token, refresh_token: 'fixture-only', token_type: 'bearer',
    expires_in: 3600, expires_at: now + 3600, user });
  if (endpoint === '/auth/v1/user') return send(user);
  if (endpoint === '/rest/v1/rpc/get_my_profile_bundle') return send(null);
  if (endpoint === '/rest/v1/rpc/get_my_admin_access') return send({ is_admin: true, mfa_verified: true });
  if (endpoint === '/rest/v1/rpc/admin_bulk_import_access') return send(allowed);
  if (endpoint === '/rest/v1/rpc/admin_seller_detail') return send({ ...sellerDetail,
    profile: { ...sellerDetail.profile, account_type: sellerType, account_status: sellerStatus },
    allowance: { ...sellerDetail.allowance, remaining_count: remaining },
  });
  if (endpoint.startsWith('/storage/v1/object/media-private/')) {
    if (!service) unauthorizedCall = true;
    uploads++;
    return send({ Key: endpoint, Id: randomUUID() }, 200);
  }
  const payload = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
  if (endpoint === '/rest/v1/rpc/admin_bulk_create_draft') {
    if (service || !allowed) unauthorizedCall = true;
    assert.equal(payload.p_seller, profileId);
    if (record) return send({ status: record.attempt === payload.p_attempt && record.status === 'draft' ? 'created' : 'duplicate', listingId });
    record = { attempt: payload.p_attempt, status: 'draft', row: payload.p_row };
    writes++;
    return send({ status: 'created', listingId });
  }
  if (endpoint === '/rest/v1/rpc/admin_bulk_draft_context') {
    if (service || !allowed) unauthorizedCall = true;
    if (payload.p_seller !== profileId || payload.p_listing !== listingId || payload.p_attempt !== record?.attempt || record?.status !== 'draft') {
      return send({ code: '42501' }, 403);
    }
    return send({ ownerId: sellerId, version: savedPhoto ? 2 : 1, mediaCount: savedPhoto ? 1 : 0 });
  }
  if (endpoint === '/rest/v1/rpc/get_photo_upload_receipt') {
    if (!service) unauthorizedCall = true;
    assert.equal(payload.p_owner, sellerId);
    return send(payload.p_upload_key === savedPhoto?.key ? savedPhoto.receipt : null);
  }
  if (endpoint === '/rest/v1/rpc/admin_bulk_save_photo') {
    if (!service) unauthorizedCall = true;
    assert.equal(payload.p_actor, userId);
    assert.equal(payload.p_seller, profileId);
    assert.equal(payload.p_listing, listingId);
    assert.equal(payload.p_attempt, record.attempt);
    assert.equal(payload.p_version, 1);
    assert.equal(Object.keys(payload.p_manifest).length, 3);
    savedPhoto = { key: payload.p_upload_key, receipt: { id: payload.p_asset, expected_version: 1, version: 2, replace_photo_id: null } };
    return send({ id: payload.p_asset, version: 2 });
  }
  if (endpoint === '/rest/v1/rpc/admin_bulk_submit_draft') {
    if (service || !allowed) unauthorizedCall = true;
    if (!approvedProfile) return send({ code: '23514' }, 422);
    if (remaining === 0) return send({ code: '54000' }, 409);
    assert.equal(record.status, 'draft');
    assert(savedPhoto);
    record.status = 'pending';
    return send({ status: 'created', listingId });
  }
  return send(null, 404);
});
await new Promise(resolve => mock.listen(3247, '127.0.0.1', resolve));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3248'], {
  stdio: 'inherit', env: { ...process.env, PADELHUB_APP_ORIGIN: origin, PADELHUB_SUPABASE_URL: 'http://127.0.0.1:3247',
    PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture_only', PADELHUB_SUPABASE_SERVICE_ROLE_KEY: serviceKey },
});
let browser;
try {
  await expect.poll(async () => { try { return (await fetch(origin + '/en/auth/signin')).status; } catch { return 0; } }, { timeout: 30000 }).toBe(200);
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', event => {
    if (event.type() === 'error' && /MISSING_MESSAGE|hydration|did not match/i.test(event.text())) errors.push(event.text());
  });
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const bulkPage = locale => `${origin}/${locale}/admin/sellers/${profileId}/bulk-import`;
  await page.goto(bulkPage('en'));
  await page.waitForURL('**/auth/signin');
  const post = async (fields, sameOrigin = true) => {
    const response = await page.request.post(origin + path, { headers: { Origin: sameOrigin ? origin : 'https://example.test' }, multipart: fields });
    return { http: response.status(), ...(await response.json()) };
  };
  const row = { confirmed: 'yes', attemptId, row: JSON.stringify(testRow) };
  assert.equal((await post(row)).http, 403);
  await page.locator('input[name="email"]:visible').fill(user.email);
  await page.locator('input[name="password"]:visible').fill('SyntheticFixtureOnly123!');
  await page.locator('button.auth-submit-button:visible').click();
  await page.waitForURL('**/en/account');

  allowed = false;
  assert.equal((await post(row)).http, 403);
  allowed = true;
  assert.equal((await post(row, false)).http, 403);
  assert.equal((await post({ ...row, row: JSON.stringify({ ...testRow, status: 'active' }) })).http, 400);
  assert.equal(writes, 0);
  for (const width of [320, 390, 1440]) {
    for (const locale of ['en', 'ar']) {
      await page.setViewportSize({ width, height: 920 });
      await page.goto(`${origin}/${locale}/admin/sellers/${profileId}`);
      const importTool = page.locator('[data-seller-bulk-import]:visible');
      await expect(importTool).toBeVisible();
      await expect(importTool).toContainText(locale === 'ar' ? 'الإعلانات بتتحفظ كمسودات خاصة' : 'Imports are saved as private drafts');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'No seller detail page overflow');
      const settings = page.locator('summary:visible', { hasText: locale === 'ar' ? 'إعدادات الحساب والإشراف' : 'Account settings & moderation' });
      await expect(settings).toBeVisible();
      if (width === 320) {
        await settings.focus();
        await settings.press('Enter');
        await expect(settings.locator('..')).toHaveAttribute('open', '');
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'No overflow with seller settings open');
        await settings.press('Enter');
      }
      const profileSummary = page.locator('summary:visible', {
        hasText: locale === 'ar' ? 'تفاصيل ملف البائع' : 'Seller profile details',
      });
      await profileSummary.click();
      const facts = profileSummary.locator('..').locator('.seller-profile-dl');
      await expect(facts).toBeVisible();
      assert.equal((await facts.evaluate(el => getComputedStyle(el).gridTemplateColumns)).split(' ').length,
        width <= 460 ? 1 : 2, 'Seller facts use one column on narrow screens');
      const firstFact = facts.locator(':scope > div').first();
      assert.equal(await firstFact.evaluate(el => getComputedStyle(el).borderTopWidth), '1px');
      assert.equal(await firstFact.evaluate(el => getComputedStyle(el).borderBottomWidth), '0px');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'No overflow with seller facts open');
      await profileSummary.click();
      if (process.env.ADMIN_CAPTURE_DIR && width !== 320) {
        await mkdir(process.env.ADMIN_CAPTURE_DIR, { recursive: true });
        await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
        await page.screenshot({ path: join(process.env.ADMIN_CAPTURE_DIR, `shop-${locale}-${width}.png`), animations: 'disabled' });
      }
      await importTool.getByRole('link').click();
      await page.waitForURL('**/bulk-import?*');
      await expect(page.locator('[data-admin-page-header]:visible h1')).toBeVisible();
      await expect(page.locator('[data-admin-page-header]:visible')).toContainText(profile.display_name);
      await expect(page.locator('[data-admin-page-header]:visible')).toContainText('@' + profile.username);
      await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'No page overflow');
      if (process.env.ADMIN_CAPTURE_DIR && width !== 320) {
        await mkdir(process.env.ADMIN_CAPTURE_DIR, { recursive: true });
        await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
        await page.screenshot({ path: join(process.env.ADMIN_CAPTURE_DIR, `bulk-${locale}-${width}.png`), animations: 'disabled' });
      }
      const example = page.locator('details:visible').filter({
        has: page.locator('summary', { hasText: locale === 'ar' ? 'شوف مثال لملف CSV' : 'See a CSV example' }),
      });
      await expect(example.locator('pre')).not.toBeVisible();
      const trigger = example.locator('summary');
      await trigger.focus();
      await trigger.press('Enter');
      await expect(example.locator('pre')).toBeVisible();
      await expect(example.locator('pre')).toHaveAttribute('dir', 'ltr');
      await expect(example.locator('pre')).toContainText('EXAMPLE-001');
      await expect(example.locator('pre')).toContainText('42.5');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'No page overflow with CSV example open');
      assert.equal(writes, 0, 'Opening an example does not create any drafts');
      if (width === 320 && locale === 'ar') {
        const downloading = page.waitForEvent('download');
        await page.getByRole('button', { name: 'نزّل قالب CSV' }).click();
        const download = await downloading;
        const file = await readFile(await download.path(), 'utf8');
        const visible = await example.locator('pre').textContent();
        assert(file.startsWith('\uFEFF'));
        assert.equal(file.slice(1), visible);
      }
    }
  }
  const sellerPage = `${origin}/en/admin/sellers/${profileId}`;
  const importTool = page.locator('[data-seller-bulk-import]:visible');
  sellerType = 'individual';
  await page.goto(sellerPage);
  await expect(importTool).toContainText('only for active business accounts');
  await expect(importTool.getByRole('link')).toHaveCount(0);
  sellerType = 'business';
  sellerStatus = 'hidden';
  await page.goto(sellerPage);
  await expect(importTool).toContainText('only for active business accounts');
  await expect(importTool.getByRole('link')).toHaveCount(0);
  sellerStatus = 'active';
  allowed = false;
  await page.goto(sellerPage);
  await expect(importTool).toContainText('does not have CSV import access');
  await expect(importTool.getByRole('link')).toHaveCount(0);
  await page.goto(bulkPage('en'));
  await expect(page.locator('#bulk-template-heading:visible')).toHaveCount(0);
  allowed = true;

  const created = await post(row);
  assert.equal(created.status, 'created');
  assert.equal(record.status, 'draft');
  assert.equal(record.row.sku, testRow.sku);
  assert.equal((await post(row)).status, 'created');
  assert.equal((await post({ ...row, attemptId: randomUUID() })).status, 'duplicate');
  assert.equal(writes, 1);
  const photo = { confirmed: 'yes', listingId, attemptId, photoKey: randomUUID(),
    photo: { name: 'synthetic.png', mimeType: 'image/png', buffer: photoInput } };
  assert.equal((await post({ ...photo, attemptId: randomUUID() })).http, 403);
  assert.equal((await post({ ...photo, photo: { ...photo.photo, buffer: Buffer.from('not a real image') } })).code, 'photo');
  assert.equal(uploads, 0);
  assert.equal((await post(photo)).status, 'created');
  assert.equal(uploads, 3);
  assert.equal((await post(photo)).status, 'created');
  assert.equal(uploads, 3);
  const send = { confirmed: 'yes', listingId, attemptId, intent: 'submit' };
  approvedProfile = false;
  assert.equal((await post(send)).code, 'profile');
  approvedProfile = true; remaining = 0;
  assert.equal((await post(send)).code, 'limit');
  remaining = 3;
  assert.equal(record.status, 'draft');
  assert.equal((await post(send)).status, 'created');
  assert.equal(record.status, 'pending');
  assert.equal((await post({ ...photo, photoKey: randomUUID() })).http, 403);
  record = null; savedPhoto = null; uploads = 0; writes = 0;
  await page.setViewportSize({ width: 390, height: 900 });
  const csv = ['sku,category,title,brand,model,condition,price_egp,description,balls_quantity_packaging',
    'UI-001,balls,Synthetic balls UI,Head,Pro,new,250,Three sealed test balls.,One tube'].join('\n');
  const load = async () => {
    await page.goto(bulkPage('en'));
    await page.locator('input[accept=".csv,text/csv"]:visible').setInputFiles({ name: 'smoke.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(page.getByText('Synthetic balls UI', { exact: true })).toBeVisible();
  };
  const save = async () => {
    await page.getByLabel('Add photos to CSV line 2').setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: photoInput });
    await page.getByRole('button', { name: 'Select valid rows' }).click();
    await expect(page.getByRole('button', { name: /^Save selected drafts/ })).toBeDisabled();
    await page.getByRole('checkbox', { name: /^I confirm/ }).check();
    await page.getByRole('button', { name: /^Save selected drafts/ }).click();
    await expect(page.getByText('Draft saved', { exact: true })).toBeVisible();
  };
  await load();
  await save();
  assert.equal(record.status, 'draft');
  assert.equal(writes, 1);
  assert.equal(uploads, 3);
  await load();
  await save();
  assert.equal(writes, 1, 'Reopening the same CSV resumes its private draft');
  assert.equal(uploads, 3, 'An identical photo is recognized on retry');
  await page.getByRole('button', { name: 'Send for review' }).click();
  await expect(page.getByText('Sent for review', { exact: true })).toBeVisible();
  assert.equal(record.status, 'pending');
  assert.equal(unauthorizedCall, false);
  assert.deepEqual(errors, []);
  console.log('PASS: Admin entry / EN+AR responsive, confirmation and role gates, private idempotent drafts, real photo processing, retries and explicit pending transition.');
} finally {
  await browser?.close();
  app.kill();
  mock.closeAllConnections();
  await new Promise(resolve => mock.close(resolve));
}
