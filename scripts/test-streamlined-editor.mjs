import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { chromium, devices, expect } from '@playwright/test';

const appPort = Number(process.env.RAKETNA_SYNTHETIC_APP_PORT ?? '3196');
const mockPort = appPort - 1;
const origin = `http://127.0.0.1:${appPort}`;
let createdDrafts = 0;
const draftRequests = new Map();
const attemptedDraftKeys = [];
let acceptedSubmissions = 0;
let failDraftUpdate = false;
let failedDraftUpdates = 0;
let loseNextCreateReply = false;
let currentOwner = '33333333-3333-4333-8333-333333333333';
const listingId = '11111111-1111-4111-8111-111111111111';
const mediaIds = [
  '22222222-2222-4222-8222-222222222221',
  '22222222-2222-4222-8222-222222222222',
  '22222222-2222-4222-8222-222222222223',
];

const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const nowSec = Math.floor(Date.now() / 1000);
const syntheticJwt = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({
  sub: '33333333-3333-4333-8333-333333333333',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'seller@example.test',
  aal: 'aal1',
  amr: [{ method: 'password', timestamp: nowSec }],
  session_id: '44444444-4444-4444-8444-444444444444',
  iat: nowSec,
  exp: nowSec + 3600,
})}.sig`;

let draftState = {
  id: listingId,
  category: 'rackets',
  status: 'draft',
  title: null,
  brand_slug: null,
  brand_custom: null,
  model: null,
  description: null,
  governorate_slug: null,
  district_text: null,
  condition: null,
  condition_disclosure: null,
  offer_type: 'sale',
  price_egp: null,
  is_negotiable: false,
  swap_preference: null,
  racket_damage_repair_disclosure: null,
  racket_year: null,
  racket_shape: null,
  racket_weight_grams: null,
  racket_purchase_date: null,
  shoe_size_eu: null,
  balls_quantity_packaging: null,
  balls_availability_note: null,
  version: 1,
  content_version: 1,
  last_approved_content_version: null,
  media_ids: mediaIds,
  deleted: false,
};

let profileState = {
  public_id: '55555555-5555-4555-8555-555555555555',
  username: 'omar_padel',
  display_name: 'Omar Padel',
  account_type: 'individual',
  account_status: 'active',
  governorate_slug: 'cairo',
  district_text: 'Maadi',
  bio: null,
  favorite_racket: null,
  likes_count: 5,
  is_public: true,
  public_contact_consent: true,
  whatsapp_e164: '+201012345678',
  version: 1,
  contact_version: 1,
};

let otherProfileState = {
  public_id: '66666666-6666-4666-8666-666666666666',
  username: 'ali_court',
  display_name: 'Ali Court',
  account_type: 'business',
  bio: 'Court gear specialist in Heliopolis.',
  governorate_slug: 'cairo',
  district_text: 'Heliopolis',
  favorite_racket: 'HEAD Extreme Pro',
  likes_count: 5,
  liked_by_viewer: false,
};

const readBody = (req) =>
  new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => resolve(data ? JSON.parse(data) : {}));
  });

const mock = http.createServer(async (req, res) => {
  const body = await readBody(req);
  res.setHeader('content-type', 'application/json');
  res.setHeader('x-supabase-api-version', '2024-01-01');

  if (req.url === '/auth/v1/settings') {
    res.end(JSON.stringify({ mailer_autoconfirm: false, external: { email: true, google: false } }));
    return;
  }
  if (req.url?.startsWith('/auth/v1/token')) {
    res.end(
      JSON.stringify({
        access_token: syntheticJwt,
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: nowSec + 3600,
        refresh_token: 'synthetic_refresh',
        user: {
          id: '33333333-3333-4333-8333-333333333333',
          aud: 'authenticated',
          role: 'authenticated',
          email: 'seller@example.test',
          email_confirmed_at: new Date().toISOString(),
          factors: [],
        },
      }),
    );
    return;
  }
  if (req.url === '/auth/v1/user') {
    res.end(
      JSON.stringify({
        id: currentOwner,
        aud: 'authenticated',
        role: 'authenticated',
        email: 'seller@example.test',
        email_confirmed_at: new Date().toISOString(),
        factors: [],
      }),
    );
    return;
  }
  if (req.url === '/rest/v1/rpc/get_my_profile_bundle') {
    // get_my_profile_bundle returns flat profile bundle fields directly
    res.end(JSON.stringify(profileState));
    return;
  }
  if (req.url === '/rest/v1/rpc/update_seller_profile') {
    profileState = {
      ...profileState,
      ...body.p_patch,
      version: profileState.version + 1,
    };
    res.end(JSON.stringify(profileState));
    return;
  }
  if (req.url === '/rest/v1/rpc/update_my_contact') {
    profileState = {
      ...profileState,
      whatsapp_e164: body.p_whatsapp_e164,
      public_contact_consent: Boolean(body.p_whatsapp_e164 && body.p_public_contact_consent),
      version: profileState.version + 1,
      contact_version: profileState.contact_version + 1,
    };
    res.end(JSON.stringify(profileState));
    return;
  }
  if (req.url === '/rest/v1/rpc/get_public_profile') {
    const authHeader = req.headers.authorization || '';
    const isAuthed = authHeader.includes(syntheticJwt);
    const uname = String(body.p_username || '').toLowerCase();
    if (uname === 'omar_padel') {
      res.end(
        JSON.stringify({
          public_id: profileState.public_id,
          username: profileState.username,
          display_name: profileState.display_name,
          account_type: profileState.account_type,
          bio: profileState.bio,
          governorate_slug: profileState.governorate_slug,
          district_text: profileState.district_text,
          favorite_racket: profileState.favorite_racket,
          likes_count: profileState.likes_count,
          viewer_has_liked: false,
          is_own_profile: isAuthed,
          items: [],
          total: 0,
        }),
      );
      return;
    }
    if (uname === 'ali_court') {
      res.end(
        JSON.stringify({
          public_id: otherProfileState.public_id,
          username: otherProfileState.username,
          display_name: otherProfileState.display_name,
          account_type: otherProfileState.account_type,
          bio: otherProfileState.bio,
          governorate_slug: otherProfileState.governorate_slug,
          district_text: otherProfileState.district_text,
          favorite_racket: otherProfileState.favorite_racket,
          likes_count: otherProfileState.likes_count,
          viewer_has_liked: isAuthed ? otherProfileState.liked_by_viewer : false,
          is_own_profile: false,
          items: [],
          total: 0,
        }),
      );
      return;
    }
    res.end('null');
    return;
  }
  if (req.url === '/rest/v1/rpc/toggle_profile_like') {
    otherProfileState.liked_by_viewer = !otherProfileState.liked_by_viewer;
    otherProfileState.likes_count += otherProfileState.liked_by_viewer ? 1 : -1;
    res.end(
      JSON.stringify({
        public_id: otherProfileState.public_id,
        liked: otherProfileState.liked_by_viewer,
        likes_count: otherProfileState.likes_count,
      }),
    );
    return;
  }
  if (req.url === '/rest/v1/rpc/get_my_account_deletion_request') {
    res.end('null');
    return;
  }
  if (req.url === '/rest/v1/rpc/get_my_listings') {
    if (draftState.deleted) {
      res.end('[]');
      return;
    }
    res.end(
      JSON.stringify([
        {
          id: listingId,
          category: draftState.category,
          title: draftState.title || 'Bullpadel Vertex 04',
          status: draftState.status,
          offer_type: draftState.offer_type,
          price_egp: draftState.price_egp ?? 7200,
          is_negotiable: draftState.is_negotiable,
          condition: draftState.condition ?? 'new',
          version: draftState.version,
          updated_at: new Date().toISOString(),
          cover_media_id: draftState.media_ids[0] ?? null,
          photo_count: draftState.media_ids.length,
          rejection_reason: null,
        },
      ]),
    );
    return;
  }
  if (req.url === '/rest/v1/rpc/get_my_listing_decision') {
    res.end('null');
    return;
  }
  if (req.url === '/rest/v1/rpc/get_listing_metrics') {
    res.end(JSON.stringify({ views: 14, contacts: 0 }));
    return;
  }
  if (req.url === '/rest/v1/rpc/get_my_listing_metrics') {
    res.end(JSON.stringify({ total_views: 12, items: [] }));
    return;
  }
  if (req.url === '/rest/v1/rpc/create_listing_draft' || req.url === '/rest/v1/rpc/create_listing_draft_idempotent') {
    const key = body.p_request_id && currentOwner + ':' + body.p_request_id;
    if (key) {
      attemptedDraftKeys.push(key);
      if (draftRequests.has(key)) {
        res.end(JSON.stringify(draftRequests.get(key)));
        return;
      }
      if (!body.p_allow_create) {
        res.end('null');
        return;
      }
    }
    createdDrafts++;
    draftState = {
      ...draftState,
      category: body.p_category,
      status: 'draft',
      title: null,
      brand_slug: null,
      model: null,
      governorate_slug: null,
      district_text: null,
      condition: null,
      condition_disclosure: null,
      price_egp: null,
      version: 1,
      content_version: 1,
      media_ids: [],
      deleted: false,
    };
    if (key) draftRequests.set(key, { ...draftState });
    if (loseNextCreateReply) {
      loseNextCreateReply = false;
      res.writeHead(503);
      res.end(JSON.stringify({ message: 'Synthetic create response lost' }));
      return;
    }
    res.end(JSON.stringify(draftState));
    return;
  }
  if (req.url === '/rest/v1/rpc/get_my_listing') {
    res.end(draftState.deleted ? 'null' : JSON.stringify(draftState));
    return;
  }
  if (req.url === '/rest/v1/rpc/delete_listing') {
    draftState = {
      ...draftState,
      status: draftState.status === 'draft' ? 'draft' : 'archived',
      version: draftState.version + 1,
      deleted: true,
    };
    res.end(JSON.stringify({ id: listingId, deleted: true, version: draftState.version }));
    return;
  }
  if (req.url === '/rest/v1/rpc/update_listing_draft') {
    if (failDraftUpdate) {
      failedDraftUpdates++;
      res.writeHead(503);
      res.end(JSON.stringify({ message: 'Synthetic update failure' }));
      return;
    }
    draftState = {
      ...draftState,
      ...body.p_patch,
      version: draftState.version + 1,
      content_version: draftState.content_version + 1,
    };
    res.end(JSON.stringify(draftState));
    return;
  }
  if (req.url === '/rest/v1/rpc/submit_listing') {
    if (draftState.version !== body.p_expected_version || !['draft', 'rejected'].includes(draftState.status)) {
      res.writeHead(409);
      res.end(JSON.stringify({ code: 'PT409', message: 'Synthetic stale or invalid listing transition' }));
      return;
    }
    acceptedSubmissions++;
    draftState = {
      ...draftState,
      status: 'pending',
      version: draftState.version + 1,
    };
    res.end(JSON.stringify(draftState));
    return;
  }
  if (req.url === '/rest/v1/rpc/withdraw_listing') {
    draftState = {
      ...draftState,
      status: 'draft',
      version: draftState.version + 1,
    };
    res.end(JSON.stringify(draftState));
    return;
  }
  if (req.url === '/rest/v1/rpc/get_public_listing') {
    res.end(
      JSON.stringify({
        id: listingId,
        title: 'Babolat Technical Viper',
        category: 'rackets',
        status: 'active',
        brand_slug: 'babolat',
        brand_custom: null,
        model: 'Technical Viper',
        description: null,
        governorate_slug: 'cairo',
        district_text: 'Maadi',
        condition: 'new',
        condition_disclosure: null,
        offer_type: 'sale',
        price_egp: 11800,
        is_negotiable: false,
        swap_preference: null,
        racket_damage_repair_disclosure: null,
        racket_year: null,
        racket_shape: null,
        racket_weight_grams: null,
        racket_purchase_date: null,
        shoe_size_eu: null,
        balls_quantity_packaging: null,
        balls_availability_note: null,
        last_confirmed_available_at: null,
        published_at: new Date().toISOString(),
        media_ids: mediaIds,
        seller: {
          display_name: 'Omar Padel',
          username: 'omar_padel',
          account_type: 'individual',
        },
      }),
    );
    return;
  }
  if (req.url === '/rest/v1/rpc/record_listing_view') {
    res.end('null');
    return;
  }
  res.writeHead(404);
  res.end('{}');
});

await new Promise((resolve) => mock.listen(mockPort, '127.0.0.1', resolve));
const app = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '--port', String(appPort), '--hostname', '127.0.0.1'],
  {
    windowsHide: true,
    stdio: 'inherit',
    env: {
      ...process.env,
      PADELHUB_APP_ORIGIN: origin,
      PADELHUB_SUPABASE_URL: `http://127.0.0.1:${mockPort}`,
      PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_only',
      PADELHUB_SUPABASE_SERVICE_ROLE_KEY: '',
      PADELHUB_TELEGRAM_BOT_TOKEN: '',
      PADELHUB_TELEGRAM_ADMIN_CHAT_ID: '',
    },
  },
);

async function assertSubmissionConfirmation(page, locale) {
  const heading = page.getByRole('heading', {
    level: 1,
    name: locale === 'ar' ? 'إعلانك قيد المراجعة' : 'Your ad is under review',
  });
  await expect(heading).toBeFocused();
  const confirmation = page.getByRole('region', { name: await heading.textContent() });
  await expect(confirmation.getByRole('link')).toHaveCount(1);
  await expect(confirmation.getByRole('button')).toHaveCount(0);
  await expect(confirmation.getByRole('link')).toHaveAttribute('href', `/${locale}/account/listings`);
  await expect(confirmation.getByText(locale === 'ar' ? 'إعلانك هيظهر للناس بعد الموافقة عليه.' : 'It’ll go live once it’s approved.')).toBeVisible();
  await expect(page.locator('#listing-editor-form, .editor-status-pill, .feedback-group-card')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(draftState.status).toBe('pending');
}

async function testSubmissionOnly(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/media/**', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#1d4ed8"/></svg>',
  }));
  await page.goto(`${origin}/en/auth/signin`);
  await page.locator('[name="email"]:visible').fill('seller@example.test');
  await page.locator('[name="password"]:visible').fill('SyntheticPassword123!');
  await page.locator('form button.button.primary:visible').click();
  await page.waitForURL(/\/en\/account/);

  const screenshots = '.cache/express-listing-screenshots';
  await mkdir(screenshots, { recursive: true });
  for (const { locale, width } of [
    { locale: 'en', width: 1440 },
    { locale: 'en', width: 390 },
    { locale: 'ar', width: 320 },
  ]) {
    draftState = {
      ...draftState, status: 'draft', title: 'Babolat Technical Viper',
      brand_slug: 'babolat', model: 'Technical Viper', governorate_slug: 'cairo',
      district_text: 'Maadi', condition: 'new', price_egp: 11800,
    };
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${origin}/${locale}/account/listings/${listingId}`);
    await expect(page.locator('.editor-checklist li.is-done')).toHaveCount(5);
    await page.locator('button[value="submit"]:visible').click();
    await assertSubmissionConfirmation(page, locale);
    if (width < 500) {
      await page.screenshot({ path: `${screenshots}/submission-${locale}-mobile.png` });
    }
    await page.locator('main section[aria-labelledby="submission-confirmation-title"] a').click();
    await expect(page).toHaveURL(`${origin}/${locale}/account/listings`);
    await expect(page.getByText(draftState.title, { exact: true })).toBeVisible();

    // The confirmation is transient; pending details and management remain intact.
    await page.goto(`${origin}/${locale}/account/listings/${listingId}?submitted=1`);
    await expect(page.locator('#submission-confirmation-title')).toHaveCount(0);
    await expect(page.locator('.editor-status-pill')).toContainText(
      locale === 'ar' ? 'في انتظار الموافقة' : 'Waiting for approval',
    );
    await expect(page.locator('.editor-thumb-item img')).toHaveCount(mediaIds.length);
    await expect(page.locator('.seller-delete-trigger')).toBeVisible();
    await expect(page.locator('.feedback-group-card')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(errors).toEqual([]);
  await ctx.close();
  console.log('PASS focused listing submission EN desktop, EN / AR mobile, My ads navigation and pending management');
}

async function testSellerAudit(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && /missing_message|hydration/i.test(message.text())) {
      errors.push(message.text());
    }
  });
  await page.route('**/api/media/**', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#1d4ed8"/></svg>',
  }));
  await page.route('**/api/listings/*/photos', async (route) => {
    expect(route.request().method()).toBe('POST');
    draftState = {
      ...draftState, version: draftState.version + 1, media_ids: [...draftState.media_ids, mediaIds[0]],
    };
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ id: mediaIds[0], version: draftState.version, media_ids: draftState.media_ids }),
    });
  });
  for (const [locale, width] of [['en', 1440], ['ar', 320]]) {
    await page.setViewportSize({ width, height: 840 });
    await page.goto(`${origin}/${locale}/auth/signup`);
    await expect(page.locator('.auth-intro')).toBeVisible();
    await expect(page.locator('.auth-brand-subtitle')).toHaveCount(0);
    await page.goto(`${origin}/${locale}/auth/signin`);
    await expect(page.locator('.auth-intro')).toHaveCount(0);
    await expect(page.locator('input[name="email"]:visible')).toBeVisible();
  }
  await page.goto(`${origin}/en/auth/signin`);
  await page.locator('[name="email"]:visible').fill('seller@example.test');
  await page.locator('[name="password"]:visible').fill('SyntheticPassword123!');
  await page.locator('form button.button.primary:visible').click();
  await page.waitForURL(/\/en\/account/);
  const sample = await sharp({
    create: { width: 360, height: 240, channels: 3, background: '#2563eb' },
  }).jpeg().toBuffer();
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const atLeast44 = (locator) => locator.evaluateAll((els) =>
    els.length > 0 && els.every((el) => el.getBoundingClientRect().height >= 44),
  );

  for (const [locale, width] of [
    ['en', 320], ['en', 390], ['en', 768], ['en', 1440],
    ['ar', 320], ['ar', 390], ['ar', 768], ['ar', 1440],
  ]) {
    await page.setViewportSize({ width, height: 840 });
    await page.goto(`${origin}/${locale}/account`);
    await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
    await expect(page.locator('.seller-hero-subtitle')).toHaveCount(0);
    await expect(page.locator('.footer-tagline')).toHaveText(locale === 'ar'
      ? 'سوق البادل في مصر لبيع وشراء وتبديل المعدات.'
      : 'Egypt’s marketplace for buying, selling and swapping padel gear.');
    const settings = page.locator('details:has([data-inline-edit-target="display_name"]) > summary:visible');
    await settings.click();
    const trigger = page.locator('[data-inline-edit-target="display_name"]:visible');
    const displayName = page.locator('#sheet-display_name');
    await expect(trigger).toBeVisible();
    await trigger.click();
    await expect(displayName).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused({ timeout: 3000 });
    await trigger.click();
    await displayName.fill(locale === 'ar' ? `لاعب بادل ${width}` : `Padel Player ${width}`);
    await page.locator('.profile-inline-editor-actions button[type=submit]').click();
    // First save closes the inline form, keeps Settings open, and shows the new value.
    await expect(displayName).toHaveCount(0, { timeout: 5000 });
    await expect(page.locator('.profile-hub-name')).toHaveText(profileState.display_name);
    expect(await noOverflow()).toBe(true);

    draftState = { ...draftState, category: 'rackets', status: 'draft', media_ids: [] };
    await page.goto(`${origin}/${locale}/account/listings/${listingId}`);
    await expect(page.locator('.editor-photo-guide li')).toHaveCount(2);
    await expect(page.locator('.editor-photo-guide p')).toHaveCount(0);
    if (width === 390) {
      const form = page.locator('#listing-editor-form');
      await form.evaluate((element) => {
        element.addEventListener('submit', () => { element.dataset.submitted = 'yes'; });
      });
      const brand = form.locator('select[name=brand_slug]');
      await brand.selectOption('adidas');
      await page.locator('.editor-island-actions .editor-island-submit').click();
      await expect(page.locator('.editor-island-actions button[value=submit]')).toBeVisible();
      await expect(form).not.toHaveAttribute('data-submitted', 'yes');
      await page.locator('.editor-island-actions button[type=button]').click();
      await expect(brand).toHaveValue('adidas');
      await expect(form).not.toHaveAttribute('data-submitted', 'yes');
    }
    const category = page.locator('.editor-cat-trigger');
    const choices = page.locator('#editor-category-picker');
    await category.focus();
    await page.keyboard.press('Enter');
    await choices.getByRole('button').nth(1).focus();
    await page.keyboard.press('Escape');
    await expect(category).toBeFocused();
    await expect(choices).toHaveCount(0);
    await category.click();
    await expect(choices.getByRole('button', { pressed: true })).toHaveCount(1);
    await choices.getByRole('button', { pressed: false }).first().focus();
    await page.keyboard.press('Enter');
    await expect(category).toBeFocused();
    await expect(category).toHaveAttribute('aria-expanded', 'false');

    const input = page.locator('input[type=file][accept]').first();
    await input.setInputFiles({ name: 'synthetic-racket.jpg', mimeType: 'image/jpeg', buffer: sample });
    await expect(page.locator('.photo-detach-btn')).toBeVisible();
    await expect(page.locator('.photo-slot-card .photo-slot-action')).toHaveCount(2);
    if (width <= 390) expect(await atLeast44(page.locator('.photo-slot-card .photo-slot-action'))).toBe(true);
    expect(await noOverflow()).toBe(true);

    await page.goto(`${origin}/${locale}/@omar_padel`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(profileState.display_name);
    await expect(page.locator('.storefront-avatar-edit')).toHaveAttribute('href', `/${locale}/account`);
    await expect(page.locator('.profile-like-pill.is-readonly')).toBeVisible();
    await expect(page.locator('.storefront-empty p')).toHaveCount(0);
    await expect(page.locator('.storefront-empty a')).toHaveAttribute('href', `/${locale}`);
    expect(await noOverflow()).toBe(true);
    console.log('PASS profile save/cancel, owner storefront, category keyboard operation, synthetic photo upload:', locale, width);
  }
  expect(errors).toEqual([]);
  await page.close();
}

async function testLazyDraftOnly(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const editor = `${origin}/en/account/listings/new?category=rackets`;
  const title = page.locator('input[name="title"]:visible');
  const setTitle = async (text) => {
    if (!(await title.isVisible())) await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await title.fill(text);
  };
  const restoredTitle = (name) => page.getByRole('heading', { name, level: 1, exact: true });
  await page.goto(`${origin}/en/auth/signin`);
  await page.locator('[name="email"]:visible').fill('seller@example.test');
  await page.locator('[name="password"]:visible').fill('SyntheticPassword123!');
  await page.locator('form button.button.primary:visible').click();
  await page.waitForURL(/\/en\/account/);
  const open = async () => {
    await page.goto(`${origin}/en/account/listings`);
    const drawer = page.locator('.seller-create-disclosure:not([open]) > summary:visible').first();
    if (await drawer.isVisible()) await drawer.click();
    await page.getByRole('button', { name: 'Create racket ad', exact: true }).first().click();
    await expect(page).toHaveURL(editor);
    await expect(title).toBeVisible();
  };
  await open();
  await page.reload();
  await expect(title).toBeVisible();
  expect(createdDrafts).toBe(0);
  console.log('PASS category only plus refresh sends no create mutation');

  const photos = await Promise.all(['#2345cd', '#a564fc'].map((background) =>
    sharp({ create: { width: 420, height: 300, channels: 3, background } }).jpeg().toBuffer(),
  ));
  let photoRequests = 0;
  await page.route('**/api/listings/*/photos', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const id = mediaIds[photoRequests++];
    draftState.version++;
    draftState.media_ids = [...draftState.media_ids, id];
    await route.fulfill({ status: 201, json: { id, version: draftState.version, media_ids: draftState.media_ids } });
  });
  await page.getByRole('button', { name: 'Choose equipment photos', exact: true }).setInputFiles(photos.map((buffer, i) => ({
    name: `draft-photo-${i}.jpg`, mimeType: 'image/jpeg', buffer,
  })));
  await expect.poll(() => draftState.media_ids).toEqual(mediaIds.slice(0, 2));
  await expect(page).toHaveURL(`${origin}/en/account/listings/${listingId}`);
  expect(createdDrafts).toBe(1);
  expect(photoRequests).toBe(2);
  console.log('PASS two photos selected together create a single draft before upload');

  await open();
  failDraftUpdate = true;
  await setTitle('Interrupted first save');
  await expect(page).toHaveURL(`${origin}/en/account/listings/${listingId}`);
  await expect.poll(() => failedDraftUpdates).toBe(1);
  await page.reload();
  await expect(restoredTitle('Interrupted first save')).toBeVisible();
  expect(createdDrafts).toBe(2);
  expect(draftState.title).toBeNull();
  failDraftUpdate = false;
  await setTitle('Recovered draft');
  await expect.poll(() => draftState.title).toBe('Recovered draft');
  await page.reload();
  await expect(restoredTitle('Recovered draft')).toBeVisible();
  expect(createdDrafts).toBe(2);
  console.log('PASS confirmed identity survives failed autosave and restores the latest text');

  await open();
  loseNextCreateReply = true;
  await setTitle('Uncertain creation recovery');
  await expect(page.getByRole('alert').filter({ hasText: 'A draft may already be saved' })).toBeVisible();
  await page.reload();
  await expect(restoredTitle('Uncertain creation recovery')).toBeVisible();
  currentOwner = '77777777-7777-4777-8777-777777777777';
  await page.reload();
  await expect(title).toHaveValue('');
  await expect(page.getByText('A draft may already be saved', { exact: false })).toHaveCount(0);
  currentOwner = '33333333-3333-4333-8333-333333333333';
  await page.reload();
  await expect(restoredTitle('Uncertain creation recovery')).toBeVisible();
  const originalKey = attemptedDraftKeys.at(-1);
  await page.getByRole('button', { name: 'Recover draft', exact: true }).click();
  await expect(page).toHaveURL(new RegExp('/en/account/listings/' + listingId + '$'));
  await expect.poll(() => draftState.title).toBe('Uncertain creation recovery');
  expect(attemptedDraftKeys.at(-1)).toBe(originalKey);
  expect(createdDrafts).toBe(3);
  console.log('PASS committed response loss reuses the original operation and another account cannot restore its values');
  await mkdir('.cache/express-listing-screenshots', { recursive: true });
  await page.screenshot({ path: '.cache/express-listing-screenshots/lazy-draft-recovery.png', fullPage: true });
  draftState = {
    ...draftState, status: 'draft', title: 'Babolat Technical Viper',
    brand_slug: 'babolat', model: 'Technical Viper', governorate_slug: 'cairo',
    district_text: 'Maadi', condition: 'new', price_egp: 11800, media_ids: mediaIds,
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${origin}/en/account/listings/${listingId}`);
  await expect(page.locator('.editor-checklist li.is-done')).toHaveCount(5);
  const reviewStep = page.getByRole('tab', { name: 'Price, location & review' });
  await reviewStep.click();
  await expect(reviewStep).toHaveAttribute('aria-selected', 'true');
  await page.locator('button[value="submit"]:visible').evaluate((button) => {
    const form = button.form;
    form.requestSubmit(button);
    form.requestSubmit(button);
  });
  await expect.poll(() => acceptedSubmissions).toBe(1);
  await expect.poll(() => draftState.status).toBe('pending');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Withdraw to edit', exact: true }).first()).toBeVisible();
  expect(acceptedSubmissions).toBe(1);
  console.log('PASS two immediate submit requests produce one accepted transition');
  await page.close();
}

let browser;
try {
  await expect
    .poll(
      async () => {
        try {
          return (await fetch(`${origin}/en/auth/signin`)).status;
        } catch {
          return 0;
        }
      },
      { timeout: 30000 },
    )
    .toBe(200);

  const signinHtml = await (await fetch(`${origin}/en/auth/signin`)).text();
  if (!signinHtml.includes('name="email"')) {
    console.error('SIGNIN HTML MISSING EMAIL INPUT:', signinHtml.slice(0, 1200));
    process.exit(1);
  }
  browser = await chromium.launch(
    process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
      : { channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' },
  );
  if (process.argv.includes('--lazy-draft-only')) {
    await testLazyDraftOnly(browser);
  } else if (process.argv.includes('--submission-only')) {
    await testSubmissionOnly(browser);
  } else if (process.argv.includes('--seller-audit-only')) {
    await testSellerAudit(browser);
  } else {
  await mkdir('.cache/express-listing-screenshots', { recursive: true });

  const ctx = await browser.newContext({ ...devices['iPhone 14'] });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.route('**/api/media/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#dbeafe"/></svg>',
    }),
  );

  const samplePhotos = await Promise.all(
    ['#1d4ed8', '#0f766e', '#b45309'].map((bg) =>
      sharp({ create: { width: 320, height: 240, channels: 3, background: bg } }).jpeg().toBuffer(),
    ),
  );

  let uploadCounter = 0;
  await page.route('**/api/listings/*/photos', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    await new Promise((r) => setTimeout(r, 280));
    const addedId = mediaIds[uploadCounter % mediaIds.length];
    uploadCounter++;
    draftState = {
      ...draftState,
      version: draftState.version + 1,
      media_ids: [...draftState.media_ids, addedId],
    };
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        id: addedId,
        version: draftState.version,
        media_ids: draftState.media_ids,
      }),
    });
  });

  // 0. Anonymous visitor on /en/@ali_court sees Like link -> /en/auth/signin with 0 extra auth overhead
  const anonCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const anonPage = await anonCtx.newPage();
  anonPage.on('pageerror', (e) => pageErrors.push(e.message));
  await anonPage.goto(`${origin}/en/@ali_court`);
  await expect(anonPage.locator('a.profile-like-btn')).toHaveAttribute('href', '/en/auth/signin');
  await expect(anonPage.locator('.profile-like-count-badge')).toHaveText('5');
  expect(await anonPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await anonCtx.close();

  // Sign in to establish cookie session
  await page.goto(`${origin}/en/auth/signin`);
  await page.locator('input[name="email"]:visible').fill('seller@example.test');
  await page.locator('input[name="password"]:visible').fill('SyntheticPassword123!');
  await page.locator('form button.button.primary:visible').click();
  await page.waitForURL(/\/en\/account/);

  // 0b. Verify Summarized /account view by default + Unified Edit Profile (with WhatsApp consent) + Auto-Collapse
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.theme-switch input[value="light"]').check();
  await expect(page.locator('.profile-summary-card')).toBeVisible();
  await expect(page.getByText('5 likes', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Display name')).toHaveCount(0);
  await expect(page.getByLabel('WhatsApp number (optional)')).toHaveCount(0);
  await page.screenshot({ path: '.cache/express-listing-screenshots/account-summary-desktop-en-light.png', fullPage: true });

  await page.getByRole('button', { name: 'Edit profile details', exact: true }).click();
  await expect(page.getByLabel('Display name')).toHaveValue('Omar Padel');
  await expect(page.getByLabel('WhatsApp number (optional)')).toHaveValue('+201012345678');
  await page.getByLabel('About you (optional)').fill('Weekend tournament player in Maadi.');
  await page.getByLabel('WhatsApp number (optional)').fill('+201099998888');
  await page.getByRole('button', { name: 'Save profile details', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved successfully');
  await expect(page.locator('.profile-summary-card')).toBeVisible();
  await expect(page.getByLabel('Display name')).toHaveCount(0);
  await expect(page.getByText('Weekend tournament player in Maadi.')).toBeVisible();
  await expect(page.getByText('+201099998888')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/ar/account`);
  await page.locator('.theme-switch input[value="dark"]').check();
  await expect(page.locator('.profile-summary-card')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '.cache/express-listing-screenshots/account-summary-mobile-ar-dark.png', fullPage: true });

  // 0c. Signed-in Profile Likes: toggle Like/Unlike on @ali_court, read-only badge on own @omar_padel
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/en/@ali_court`);
  await page.locator('.theme-switch input[value="light"]').check();
  const likeBtn = page.locator('button.profile-like-btn');
  await expect(likeBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.profile-like-count-badge')).toHaveText('5');
  await likeBtn.click();
  await expect(likeBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.profile-like-count-badge')).toHaveText('6');
  await page.screenshot({ path: '.cache/express-listing-screenshots/public-profile-liked-mobile-en.png', fullPage: true });
  await likeBtn.click();
  await expect(likeBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.profile-like-count-badge')).toHaveText('5');

  await page.goto(`${origin}/en/@omar_padel`);
  await expect(page.locator('.profile-like-pill.is-readonly')).toContainText('5 likes');
  await expect(page.locator('button.profile-like-btn')).toHaveCount(0);

  // 1. Verify 4-card Compact Rectangle '+' Launcher on Desktop (1440px) & Mobile (390px & 320px) in EN & AR
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${origin}/en/account/listings`);
  await page.locator('.theme-switch input[value="light"]').check();
  await expect(page.locator('.seller-launcher-card')).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '.cache/express-listing-screenshots/launcher-desktop-en-light.png', fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/ar/account/listings`);
  await page.locator('.theme-switch input[value="dark"]').check();
  await expect(page.locator('.seller-launcher-card')).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '.cache/express-listing-screenshots/launcher-mobile-ar-dark.png', fullPage: true });

  await page.setViewportSize({ width: 320, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // 2. Tap the Racket '+' Compact Rectangle on mobile EN -> lands directly in editor!
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/en/account/listings`);
  await page.locator('.theme-switch input[value="light"]').check();
  await page.screenshot({ path: '.cache/express-listing-screenshots/launcher-mobile-en-light.png', fullPage: true });

  const createDrawer = page.locator('.seller-create-disclosure:not([open]) > summary:visible').first();
  if (await createDrawer.isVisible()) await createDrawer.click();
  await page.getByRole('button', { name: 'Create racket ad', exact: true }).first().click();
  await expect(page).toHaveURL(/\/en\/account\/listings\/new\?category=rackets$/);
  expect(createdDrafts).toBe(0);

  // Verify SINGLE unified 4-slot photo card (zero duplicate Add card, zero bottom Saved photos card, zero Equipment photos links)
  await expect(page.locator('.photo-unified-card')).toHaveCount(1);
  await expect(page.locator('.photo-upload-card')).toHaveCount(0);
  await expect(page.getByText('Saved photos:', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Equipment photos' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Manage photos' })).toHaveCount(0);
  await expect(page.locator('.photo-empty-slot.is-interactive')).toHaveCount(4);

  // Select 3 photos -> verify auto-upload with per-slot progress bar inside the slot + floating upload confirmation toast!
  await page.getByLabel('Choose equipment photos').setInputFiles([
    { name: 'racket-1.jpg', mimeType: 'image/jpeg', buffer: samplePhotos[0] },
    { name: 'racket-2.jpg', mimeType: 'image/jpeg', buffer: samplePhotos[1] },
    { name: 'racket-3.jpg', mimeType: 'image/jpeg', buffer: samplePhotos[2] },
  ]);
  await expect(page.locator('.photo-slot-progress-bar').first()).toBeVisible();
  await page.screenshot({ path: '.cache/express-listing-screenshots/editor-uploading-mobile-en.png' });

  await expect(page.locator('.photo-upload-toast')).toContainText('Photos uploaded (3/4) — ready to submit.');
  await expect(page).toHaveURL(new RegExp(`/en/account/listings/${listingId}$`));
  expect(createdDrafts).toBe(1);
  await expect(page.locator('.photo-empty-slot.is-interactive')).toHaveCount(1);

  // Verify pre-filled Pickup Location from profile (Cairo · Maadi · From your profile)
  await expect(page.locator('.editor-location-summary')).toContainText('Cairo');
  await expect(page.locator('.editor-location-summary')).toContainText('Maadi');
  await expect(page.locator('.editor-location-summary')).toContainText('From your profile');

  // Verify Draft Category Switcher + Category-Adaptive Basics + Category-Curated Brands (preserving Other!)
  await page.locator('.segmented-pill', { has: page.locator('input[name="category"][value="shoes"]') }).click();
  await expect(page.getByRole('heading', { name: 'Padel shoe basics' })).toBeVisible();
  await expect(page.getByLabel('Shoe size (EU)')).toBeVisible();
  const shoeBrandValues = await page
    .locator('#listing-field-brand_slug option')
    .evaluateAll((opts) => opts.map((o) => o.value).filter(Boolean));
  expect(shoeBrandValues.includes('asics')).toBe(true);
  expect(shoeBrandValues.includes('joma')).toBe(true);
  expect(shoeBrandValues.at(-1)).toBe('other');
  expect(shoeBrandValues.includes('royal_padel')).toBe(false);
  await page.getByLabel('Brand', { exact: true }).selectOption('asics');
  await page.getByLabel('Model', { exact: true }).fill('Gel Resolution 9');
  await page.getByRole('button', { name: '42.5', exact: true }).click();
  await expect(page.getByLabel('Listing title', { exact: true })).toHaveValue(
    'Asics Gel Resolution 9 · EU 42.5',
  );
  await page.screenshot({ path: '.cache/express-listing-screenshots/editor-shoes-basics-mobile-en.png' });

  // Switch to Balls -> incompatible 'asics' clears automatically, 'other' remains preserved, Ball pack field is in Basics!
  await page.locator('.segmented-pill', { has: page.locator('input[name="category"][value="balls"]') }).click();
  await expect(page.getByRole('heading', { name: 'Ball pack basics' })).toBeVisible();
  await expect(page.getByLabel('Ball quantity and packaging')).toBeVisible();
  await expect(page.getByLabel('Brand', { exact: true })).toHaveValue('');
  const ballBrandValues = await page
    .locator('#listing-field-brand_slug option')
    .evaluateAll((opts) => opts.map((o) => o.value).filter(Boolean));
  expect(ballBrandValues.at(-1)).toBe('other');
  expect(ballBrandValues.includes('starvie')).toBe(false);

  // Switch to Accessories -> Accessory basics + optional Model + 'other' preserved
  await page.locator('.segmented-pill', { has: page.locator('input[name="category"][value="accessories"]') }).click();
  await expect(page.getByRole('heading', { name: 'Accessory basics' })).toBeVisible();

  // Switch back to Rackets -> Racket basics + optional specs inside Section 1
  await page.locator('.segmented-pill', { has: page.locator('input[name="category"][value="rackets"]') }).click();
  await expect(page.getByRole('heading', { name: 'Racket basics' })).toBeVisible();
  await expect(page.getByLabel('Shoe size (EU)')).toHaveCount(0);

  // Verify Smart Auto-Title from Brand + Model
  await page.getByLabel('Brand', { exact: true }).selectOption('babolat');
  await page.getByLabel('Model', { exact: true }).fill('Technical Viper');
  await expect(page.getByLabel('Listing title', { exact: true })).toHaveValue('Babolat Technical Viper');

  // Verify 1-Tap Condition Pills (NO quick-comment wear chips when Used!) + zero-disclosure when New
  await page.locator('.segmented-pill', { has: page.locator('input[name="condition"][value="used"]') }).click();
  await expect(page.getByLabel('Condition details and wear')).toBeVisible();
  await expect(page.locator('.editor-disclosure-block .editor-quick-chip')).toHaveCount(0);
  await page.getByLabel('Condition details and wear').fill('Light bumper scuffs only, zero frame cracks.');

  await page.locator('.segmented-pill', { has: page.locator('input[name="condition"][value="new"]') }).click();
  await expect(page.getByLabel('Condition details and wear')).toHaveCount(0);
  await expect(page.getByText('New item — no wear or damage disclosures needed.')).toBeVisible();

  await page.getByLabel('Price in EGP (whole offer)').fill('11800');
  await expect(page.locator('.editor-checklist li.is-done')).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '.cache/express-listing-screenshots/editor-mobile-en-light.png', fullPage: true });

  // Verify 1-Tap Save & Submit (without clicking Save draft first!)
  await expect(page.getByRole('button', { name: 'Submit for approval', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Submit for approval', exact: true }).click();
  await assertSubmissionConfirmation(page, 'en');
  expect(draftState.status).toBe('pending');
  expect(draftState.title).toBe('Babolat Technical Viper');
  expect(draftState.governorate_slug).toBe('cairo');
  expect(draftState.district_text).toBe('Maadi');
  expect(draftState.condition_disclosure).toBeNull();

  // Verify Withdraw is gone and replaced by confirmed Delete listing (in both AR dark and EN light!)
  await expect(page.getByRole('button', { name: 'Withdraw to edit', exact: true })).toHaveCount(0);

  await page.goto(`${origin}/ar/account/listings/${listingId}`);
  await page.locator('.theme-switch input[value="dark"]').check();
  await expect(page.getByRole('button', { name: 'مسح الإعلان', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '.cache/express-listing-screenshots/editor-mobile-ar-dark.png', fullPage: true });

  await page.goto(`${origin}/en/account/listings/${listingId}`);
  await page.locator('.theme-switch input[value="light"]').check();
  await page.getByRole('button', { name: 'Delete listing', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.editor-status-pill')).toContainText('Waiting for approval');

  await page.getByRole('button', { name: 'Delete listing', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm delete', exact: true }).click();
  await page.waitForURL(/\/en\/account\/listings\?deleted=1$/);
  await expect(page.locator('.seller-feedback-banner[role="status"]')).toContainText('Listing deleted.');
  expect(draftState.deleted).toBe(true);

  expect(pageErrors).toEqual([]);
  console.log('PASS 4-card compact launcher + express single-sheet editor across EN/AR desktop & mobile');
  }
} finally {
  await browser?.close();
  app.kill();
  mock.closeAllConnections();
  await new Promise((resolve) => mock.close(resolve));
}
