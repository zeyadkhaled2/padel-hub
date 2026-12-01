import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { chromium, devices, expect } from '@playwright/test';

const origin = 'http://127.0.0.1:3198';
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
        id: '33333333-3333-4333-8333-333333333333',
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
    res.end(
      JSON.stringify({
        profile: {
          public_id: '55555555-5555-4555-8555-555555555555',
          username: 'omar_padel',
          display_name: 'Omar Padel',
          account_type: 'individual',
          account_status: 'active',
          governorate_slug: 'cairo',
          district_text: 'Maadi',
          bio: null,
          favorite_racket: null,
          is_public: true,
          public_contact_consent: true,
          whatsapp_e164: '+201012345678',
          version: 1,
          contact_version: 1,
        },
      }),
    );
    return;
  }
  if (req.url === '/rest/v1/rpc/get_my_account_deletion_request') {
    res.end('null');
    return;
  }
  if (req.url === '/rest/v1/rpc/get_my_listing') {
    res.end(JSON.stringify(draftState));
    return;
  }
  if (req.url === '/rest/v1/rpc/update_listing_draft') {
    draftState = {
      ...draftState,
      ...body.p_patch,
      version: draftState.version + 1,
      content_version: draftState.content_version + 1,
    };
    res.end(JSON.stringify(draftState));
    return;
  }
  if (req.url === '/rest/v1/rpc/get_public_listing') {
    res.end(
      JSON.stringify({
        id: listingId,
        title: 'Babolat Technical Viper 2026',
        category: 'rackets',
        status: 'active',
        brand_slug: 'babolat',
        brand_custom: null,
        model: 'Technical Viper',
        description: null,
        governorate_slug: 'cairo',
        district_text: 'New Cairo',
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

await new Promise((resolve) => mock.listen(3197, '127.0.0.1', resolve));
const app = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '--port', '3198', '--hostname', '127.0.0.1'],
  {
    windowsHide: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      PADELHUB_APP_ORIGIN: origin,
      PADELHUB_SUPABASE_URL: 'http://127.0.0.1:3197',
      PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_only',
      PADELHUB_SUPABASE_SERVICE_ROLE_KEY: '',
    },
  },
);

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

  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
  await mkdir('.cache/streamlined-editor', { recursive: true });

  const ctx = await browser.newContext({ ...devices['iPhone 14'] });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.route('**/api/media/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"/>',
    }),
  );

  // Sign in to establish cookie session
  await page.goto(`${origin}/en/auth/signin`);
  await page.locator('input[name="email"]').fill('seller@example.test');
  await page.locator('input[name="password"]').fill('SyntheticPassword123!');
  await page.locator('form button.button.primary').click();
  await page.waitForURL(/\/en\/account/);

  // 1. Open streamlined racket editor on iPhone 14 (EN)
  await page.goto(`${origin}/en/account/listings/${listingId}`);
  await page.locator('.theme-switch input[value="light"]').check();

  // Verify default Offer type = 'sale', collapsed optional specs, and no disclosures before selecting Used
  await expect(page.getByLabel('Offer type')).toHaveValue('sale');
  await expect(page.getByLabel('Condition details and wear')).toHaveCount(0);
  await expect(page.getByLabel(/Racket damage or repairs/)).toHaveCount(0);
  await expect(page.locator('.editor-optional-specs')).not.toHaveAttribute('open');

  // Selecting New keeps disclosures hidden
  await page.getByLabel('Condition', { exact: true }).selectOption('new');
  await expect(page.getByLabel('Condition details and wear')).toHaveCount(0);

  // Selecting Used reveals single unified disclosure with racket hint, then switching back to New hides & clears it on save
  await page.getByLabel('Condition', { exact: true }).selectOption('used');
  await expect(page.getByLabel('Condition details and wear')).toBeVisible();
  await expect(page.getByText(/whether the frame has any cracks or repairs/)).toBeVisible();
  await page.getByLabel('Condition details and wear').fill('Temporary draft note');
  await page.getByLabel('Condition', { exact: true }).selectOption('new');
  await expect(page.getByLabel('Condition details and wear')).toHaveCount(0);

  // Expand optional specs and ensure typing does not collapse <details>
  await page.locator('.editor-optional-specs > summary').click();
  await expect(page.locator('.editor-optional-specs')).toHaveAttribute('open', '');
  await page.getByLabel('Weight (grams)', { exact: true }).fill('365');
  await expect(page.locator('.editor-optional-specs')).toHaveAttribute('open', '');
  await page.getByLabel('Weight (grams)', { exact: true }).fill('');
  await page.locator('.editor-optional-specs > summary').click();
  await expect(page.locator('.editor-optional-specs')).not.toHaveAttribute('open');

  // Fill minimal New racket (blank Description!) and save -> readyToSubmit becomes enabled!
  await page.getByLabel('Listing title', { exact: true }).fill('Babolat Technical Viper 2026');
  await page.getByLabel('Brand', { exact: true }).selectOption('babolat');
  await page.getByLabel('Model', { exact: true }).fill('Technical Viper');
  await page.getByLabel('Price in EGP (whole offer)').fill('11800');
  await page.getByLabel('Governorate', { exact: true }).selectOption('cairo');
  await page.screenshot({ path: '.cache/streamlined-editor/editor-en-mobile-new.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Draft saved.');
  await expect(page.getByRole('button', { name: 'Submit for approval', exact: true })).toBeEnabled();
  expect(draftState.description).toBeNull();
  expect(draftState.condition_disclosure).toBeNull();
  expect(draftState.racket_damage_repair_disclosure).toBeNull();

  // 2. Check Arabic RTL dark mobile editor
  await page.goto(`${origin}/ar/account/listings/${listingId}`);
  await page.locator('.theme-switch input[value="dark"]').check();
  await expect(page.getByRole('button', { name: 'إرسال للمراجعة', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '.cache/streamlined-editor/editor-ar-mobile-dark.png', fullPage: true });

  // 3. Check PublicDetail (/en/equipment/[id]) with null description & null disclosures
  await page.goto(`${origin}/en/equipment/${listingId}`);
  await page.locator('.theme-switch input[value="light"]').check();
  await expect(page.getByRole('heading', { level: 1, name: 'Babolat Technical Viper 2026' })).toBeVisible();
  await expect(page.locator('#disclosures-heading')).toHaveCount(0);
  await expect(page.locator('#description-heading')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '.cache/streamlined-editor/public-detail-new-mobile.png', fullPage: true });

  expect(pageErrors).toEqual([]);
  console.log('PASS streamlined editor & public detail across EN/AR mobile');
} finally {
  await browser?.close();
  app.kill();
  mock.closeAllConnections();
  await new Promise((resolve) => mock.close(resolve));
}
