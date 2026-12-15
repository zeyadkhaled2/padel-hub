import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { chromium, expect } from '@playwright/test';

// Run after a production build. Loopback-only; never use a live account or database.
const origin = 'http://127.0.0.1:3192';
const userId = '33333333-3333-4333-8333-333333333333';
const listingA = '11111111-1111-4111-8111-111111111111';
const listingB = '22222222-2222-4222-8222-222222222222';
const listingSold = '44444444-4444-4444-8444-444444444444';
const credit3d = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const credit7d = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const sourceCampaignId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';

const user = {
  id: userId,
  aud: 'authenticated',
  role: 'authenticated',
  factors: [],
  email: 'shop@example.test',
  email_confirmed_at: new Date().toISOString(),
};
const now = Math.floor(Date.now() / 1000);
const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
  sub: userId,
  aud: 'authenticated',
  role: 'authenticated',
  email: user.email,
  aal: 'aal1',
  amr: [{ method: 'password', timestamp: now }],
  iat: now,
  exp: now + 3600,
  session_id: '55555555-5555-4555-8555-555555555555',
})}.sig`;

const profile = {
  public_id: '66666666-6666-4666-8666-666666666666',
  username: 'cairo_padel_shop',
  display_name: 'Cairo Padel Shop',
  account_type: 'business',
  account_status: 'active',
  governorate_slug: 'cairo',
  district_text: null,
  bio: null,
  favorite_racket: null,
  likes_count: 0,
  is_public: true,
  public_contact_consent: true,
  whatsapp_e164: '+201012345678',
  listing_limit: 20,
  version: 1,
  contact_version: 1,
};

const listings = [
  {
    id: listingA,
    category: 'rackets',
    status: 'active',
    title: 'Bullpadel Vertex 04 Pro',
    offer_type: 'sale',
    price_egp: 9500,
    is_negotiable: false,
    condition: 'new',
    version: 1,
    updated_at: new Date().toISOString(),
    cover_media_id: null,
    photo_count: 3,
    rejection_reason: null,
  },
  {
    id: listingB,
    category: 'shoes',
    status: 'active',
    title: 'Asics Gel Resolution 9',
    offer_type: 'sale',
    price_egp: 5400,
    is_negotiable: true,
    condition: 'new',
    version: 1,
    updated_at: new Date().toISOString(),
    cover_media_id: null,
    photo_count: 2,
    rejection_reason: null,
  },
  {
    id: listingSold,
    category: 'rackets',
    status: 'sold',
    title: 'Head Speed Pro X',
    offer_type: 'sale',
    price_egp: 8200,
    is_negotiable: false,
    condition: 'used',
    version: 2,
    updated_at: new Date().toISOString(),
    cover_media_id: null,
    photo_count: 2,
    rejection_reason: null,
  },
];

let redeemedCalls = [];
let transferCalls = [];
let paused = true;
let emptyCreditsMode = false;
let completionFixture = null;
let lifecycleCalls = [];


const futureIso = (hours) => new Date(Date.now() + hours * 3600_000).toISOString();

function buildDashboard() {
  if (emptyCreditsMode) {
    return {
      runtime_enabled: !paused, eligible_business: !emptyCreditsMode, account_conversion_hold: emptyCreditsMode,
      profile_ready: true,
      available_3d: 0,
      available_7d: 0,
      running_count: 0,
      paused_count: 0,
      credits: [],
      transfers: [],
      campaigns: [],
      inventory: {
        homepage_count: 20,
        homepage_eligible: true,
        category_counts: { rackets: 12, balls: 4, shoes: 2, accessories: 2 },
      },
    };
  }
  const hasRedeemedA = redeemedCalls.some((c) => c.p_listing_id === listingA);
  const hasTransferred = transferCalls.length > 0;
  return {
    runtime_enabled: !paused, eligible_business: !emptyCreditsMode, account_conversion_hold: emptyCreditsMode,
    profile_ready: true,
    available_3d: hasRedeemedA ? 0 : 1,
    available_7d: 1,
    running_count: (hasRedeemedA ? 1 : 0) + (hasTransferred ? 1 : 0),
    paused_count: 0,
    credits: [
      {
        id: credit3d,
        source: 'subscription_starter',
        duration_hours: 72,
        status: hasRedeemedA ? 'redeemed' : 'available',
        entitlement_period: '2026-12',
        issued_at: new Date().toISOString(),
        expires_at: futureIso(240),
        redeemed_at: hasRedeemedA ? new Date().toISOString() : null,
        redeemed_campaign_id: hasRedeemedA ? 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1' : null,
      },
      {
        id: credit7d,
        source: 'standalone',
        duration_hours: 168,
        status: 'available',
        entitlement_period: null,
        issued_at: new Date().toISOString(),
        expires_at: null,
        redeemed_at: null,
        redeemed_campaign_id: null,
      },
    ],
    transfers: hasTransferred || completionFixture?.status === 'active'
      ? []
      : [
          {
            campaign_id: sourceCampaignId,
            listing_id: listingSold,
            listing_title: 'Head Speed Pro X',
            listing_category: 'rackets',
            source: 'subscription_pro',
            duration_hours: 168,
            close_reason: completionFixture?.status ?? 'sold',
            outage_paused: paused, transfer_deadline: futureIso(96),
            remaining_minutes: 5760,
            pause_remaining_minutes: 8640,
          },
        ],
    campaigns: [
      ...(completionFixture?.status === 'active'
        ? [{
            campaign_id: sourceCampaignId,
            listing_id: listingSold,
            listing_title: completionFixture.title,
            listing_category: 'rackets',
            source: 'subscription_pro',
            duration_hours: 168,
            state: 'running',
            pause_reason: null,
            ends_at: futureIso(96),
            pause_until: null,
            remaining_minutes: 5760,
            pause_remaining_minutes: 8640,
            transfer_used: false,
          }]
        : []),
      ...(hasRedeemedA
        ? [
            {
              campaign_id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
              listing_id: listingA,
              listing_title: 'Bullpadel Vertex 04 Pro',
              listing_category: 'rackets',
              source: 'subscription_starter',
              duration_hours: 72,
              state: 'running',
              pause_reason: null,
              ends_at: futureIso(72),
              pause_until: null,
              remaining_minutes: 4320,
              pause_remaining_minutes: 10080,
              transfer_used: false,
            },
          ]
        : []),
      ...(hasTransferred
        ? [
            {
              campaign_id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
              listing_id: listingB,
              listing_title: 'Asics Gel Resolution 9',
              listing_category: 'shoes',
              source: 'subscription_pro',
              duration_hours: 168,
              state: 'running',
              pause_reason: null,
              ends_at: futureIso(96),
              pause_until: null,
              remaining_minutes: 5760,
              pause_remaining_minutes: 8640,
              transfer_used: true,
            },
          ]
        : []),
    ],
    inventory: {
      homepage_count: 20,
      homepage_eligible: true,
      category_counts: { rackets: 12, balls: 4, shoes: 2, accessories: 2 },
    },
  };
}

const mock = http.createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json');
  const url = req.url?.split('?')[0];
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  const data = raw ? JSON.parse(raw) : {};
  const send = (body) => res.end(JSON.stringify(body));

  if (url === '/auth/v1/settings') return send({ mailer_autoconfirm: false, external: { email: true, google: false } });
  if (url === '/auth/v1/user') return send(user);
  if (url === '/auth/v1/token') {
    return send({
      access_token: token,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: now + 3600,
      refresh_token: 'synthetic_only',
      user,
    });
  }
  if (url === '/rest/v1/rpc/get_my_profile_bundle') return send(profile);
  if (url === '/rest/v1/rpc/get_my_account_deletion_request') return send(null);
  if (url === '/rest/v1/rpc/get_my_listings') {
    return send(listings.map((listing) =>
      listing.id === completionFixture?.id ? completionFixture : listing
    ));
  }
  if (url === '/rest/v1/rpc/get_my_listing' && data.p_listing_id === completionFixture?.id) {
    return send(completionFixture);
  }
  if (url === '/rest/v1/rpc/change_listing_status' && data.p_listing_id === completionFixture?.id) {
    lifecycleCalls.push(data);
    completionFixture = {
      ...completionFixture,
      status: data.p_action,
      version: completionFixture.version + 1,
    };
    return send(completionFixture);
  }
  if (url === '/rest/v1/rpc/get_my_analytics') {
    return send({ listings: [], totals: { views_7d: 0, views_30d: 0, contacts_7d: 0, contacts_30d: 0 } });
  }
  if (url === '/rest/v1/rpc/my_featured_boosts') return send([]);
  if (url === '/rest/v1/rpc/my_featured_dashboard') return send(buildDashboard());
  if (url === '/rest/v1/rpc/redeem_featured_credit') {
    redeemedCalls.push(data);
    return send({
      campaign_id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
      listing_id: data.p_listing_id,
      credit_id: data.p_credit_id,
      duration_hours: 72,
      ends_at: futureIso(72),
      idempotent_replay: false,
    });
  }
  if (url === '/rest/v1/rpc/transfer_featured_campaign') {
    transferCalls.push(data);
    return send({
      campaign_id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
      source_campaign_id: data.p_source_campaign_id,
      destination_listing_id: data.p_destination_listing_id,
      ends_at: futureIso(96),
      remaining_ms: 5760 * 60_000,
      seller_pause_remaining_ms: 8640 * 60_000,
      idempotent_replay: false,
    });
  }
  res.statusCode = 404;
  send({ error: url });
});

await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve));
const mockPort = mock.address().port;

const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '3192'], {
  env: {
    ...process.env,
    PADELHUB_APP_ORIGIN: origin,
    PADELHUB_SUPABASE_URL: `http://127.0.0.1:${mockPort}`,
    PADELHUB_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_only',
    PADELHUB_SUPABASE_SERVICE_ROLE_KEY: '',
    FEATURED_ADS_ENABLED: '1',
    PADELHUB_SUPPORT_WHATSAPP_E164: '+201000000000',
  },
  stdio: 'pipe',
});

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${origin}/en/auth/signin`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Server failed to start');
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined,
  });

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  // Sign in via synthetic loopback auth.
  await page.goto(`${origin}/en/auth/signin`, { waitUntil: 'networkidle' });
  await page.locator('input[name="email"]:visible').fill(user.email);
  await page.locator('input[name="password"]:visible').fill('TestPassword123!');
  await page.locator('button.auth-submit-button:visible').click();
  await page.waitForURL(/\/en\/account/, { timeout: 15000 });

  // My Profile uses the exact same eligibility gate as My Ads.
  assert.equal(await page.locator('[data-feature-ad-button]').count(), 0, 'paused runtime must not offer Profile redemption');

  // 1. EN Desktop: My Ads Featured Dashboard + Redemption + Transfer.
  await page.goto(`${origin}/en/account/listings`, { waitUntil: 'networkidle' });
  await page.locator('[data-seller-featured-dashboard]').waitFor({ state: 'visible' });
  assert.equal(await page.locator('[data-feature-ad-button]').count(), 0);
  assert.equal(await page.locator('[data-open-transfer]').isDisabled(), true);
  assert.match(await page.locator('[data-featured-transfer-opportunities]').innerText(), /Transfer window paused/);
  paused = false;
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(
    await page.locator('[data-featured-metric="credits-3d"] dd').textContent(),
    '1',
    '3-day credits metric should be 1',
  );
  assert.equal(
    await page.locator('[data-featured-metric="credits-7d"] dd').textContent(),
    '1',
    '7-day credits metric should be 1',
  );
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    'EN desktop 1440px should have zero horizontal overflow',
  );

  assert.equal(await page.locator(`[data-feature-ad-button="${listingA}"]:visible`).count(), 1, 'My Ads retains a visible direct CTA');

  for (const [locale, width] of [['ar', 320], ['en', 390], ['en', 1440]]) {
    await page.setViewportSize({width,height:900});
    await page.goto(`${origin}/${locale}/account`, { waitUntil: 'networkidle' });
    const trigger = page.locator(`[data-feature-ad-button="${listingA}"]`);
    await trigger.waitFor({ state: 'visible' });
    assert.equal(await page.locator(`[data-feature-ad-button="${listingSold}"]`).count(), 0);
    assert.equal(await trigger.evaluate(btn => {
      const box = btn.getBoundingClientRect();
      return box.width > 0 && box.height >= 44 && box.x >= 0 && box.right <= innerWidth &&
        document.documentElement.scrollWidth <= innerWidth + 1;
    }), true, `${locale} ${width}px Profile fits and keeps a 44px tap target`);
    await trigger.click();
    await page.locator('[data-redeem-featured-dialog]').waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-redeem-featured-dialog]').innerText().then(text => text.includes('Bullpadel Vertex 04 Pro')), true);
    await page.keyboard.press('Escape');
    await page.locator('[data-redeem-featured-dialog]').waitFor({ state: 'hidden' });
    await expect(trigger, 'Close returns focus to the card').toBeFocused();
  }

  // Confirm redemption directly from the Profile card.
  await page.click(`[data-feature-ad-button="${listingA}"]`);
  const redeemDialog = page.locator('[data-redeem-featured-dialog]');
  await redeemDialog.waitFor({ state: 'visible' });
  const redeemText = await redeemDialog.textContent();
  assert.ok(redeemText?.includes('7 days (168 hours)'), 'Redemption dialog must explain 7-day pause protection');
  assert.ok(redeemText?.includes('one free transfer'), 'Redemption dialog must explain one-time transfer');
  assert.ok(redeemText?.includes('not automatically refunded'), 'Redemption dialog must explain no automatic refund');

  await page.click('[data-confirm-redeem]');
  await redeemDialog.waitFor({ state: 'hidden', timeout: 10000 });
  assert.equal(redeemedCalls.length, 1, 'redeem_featured_credit RPC must be called once');
  assert.equal(redeemedCalls[0].p_listing_id, listingA);
  assert.equal(redeemedCalls[0].p_credit_id, credit3d);
  assert.ok(redeemedCalls[0].p_idempotency_key?.startsWith('redeem-'), 'Redemption must pass idempotency key');

  await page.locator(`[data-profile-featured-status="${listingA}"]`).waitFor({ state: 'visible' });
  assert.equal(await page.locator(`[data-feature-ad-button="${listingA}"]`).count(), 0, 'Profile prevents a second redemption for the active campaign');
  await page.goto(`${origin}/en/account/listings`, { waitUntil: 'networkidle' });
  // Open one-time transfer dialog from the transfer opportunity banner.
  await page.click(`[data-open-transfer="${sourceCampaignId}"]`);
  const transferDialog = page.locator('[data-transfer-featured-dialog]');
  await transferDialog.waitFor({ state: 'visible' });
  assert.equal(
    await page.locator('[data-confirm-transfer]').isDisabled(),
    true,
    'Transfer must never auto-select a destination ad',
  );
  await transferDialog.locator(`input[type="radio"][value="${listingB}"]`).check();
  assert.equal(
    await page.locator('[data-confirm-transfer]').isDisabled(),
    false,
    'Confirm transfer enables after explicit seller selection',
  );
  await page.click('[data-confirm-transfer]');
  await transferDialog.waitFor({ state: 'hidden', timeout: 10000 });
  assert.equal(transferCalls.length, 1, 'transfer_featured_campaign RPC must be called once');
  assert.equal(transferCalls[0].p_source_campaign_id, sourceCampaignId);
  assert.equal(transferCalls[0].p_destination_listing_id, listingB);

  // Match the reported post-sale state: one message and a single usable transfer button.
  for (const [locale, width, status, menuLabel, actionLabel, transferLabel, confirmation] of [
    ['en', 320, 'sold', 'More actions', 'Mark as sold', 'Transfer boost', /Ad marked as sold/],
    ['ar', 390, 'traded', 'خيارات إضافية', 'تم التبديل', 'نقل التمييز', /إعلانك اتسجّل كمتبدّل/],
    ['en', 1440, 'sold', 'More actions', 'Mark as sold', 'Transfer boost', /Ad marked as sold/],
  ]) {
    transferCalls = [];
    lifecycleCalls = [];
    completionFixture = {
      ...listings[2],
      status: 'active', offer_type: 'both', version: 2, content_version: 1,
      last_approved_content_version: 1, media_ids: [],
      brand_slug: null, brand_custom: null, model: null, description: null,
      governorate_slug: 'cairo', district_text: null, condition_disclosure: null,
      swap_preference: null, racket_damage_repair_disclosure: null, racket_year: null,
      racket_shape: null, racket_weight_grams: null, racket_purchase_date: null,
      shoe_size_eu: null, balls_quantity_packaging: null, balls_availability_note: null,
    };
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${origin}/${locale}/account/listings`, { waitUntil: 'networkidle' });
    await page.getByRole('listitem').filter({ hasText: completionFixture.title })
      .getByRole('button', { name: menuLabel, exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: actionLabel, exact: true }).click();
    const feedback = page.locator('.seller-board > .seller-feedback-banner');
    await expect(feedback).toHaveCount(1);
    await expect(feedback).toHaveText(confirmation);
    const transfer = page.getByRole('button', { name: transferLabel, exact: true });
    await expect(transfer).toHaveCount(1);
    await expect(transfer).toBeEnabled();
    assert.equal(lifecycleCalls.length, 1);
    assert.equal(lifecycleCalls[0].p_action, status);
    const geometry = await transfer.evaluate((button) => {
      const label = button.querySelector('span');
      const range = document.createRange();
      range.selectNodeContents(label);
      return {
        lines: range.getClientRects().length,
        height: button.getBoundingClientRect().height,
        fits: document.documentElement.scrollWidth <= window.innerWidth,
      };
    });
    assert.equal(geometry.lines, 1, `${locale} ${width}px: CTA must be one line`);
    assert.ok(geometry.height >= 44 && geometry.fits, `${locale} ${width}px: button must fit and be tappable`);
    await transfer.click();
    await expect(page.locator('[data-transfer-featured-dialog]')).toBeVisible();
    assert.equal(transferCalls.length, 0, 'opening the sheet must not move a boost');
  }
  completionFixture = null;

  // 2. AR Mobile (390x844, RTL) + Empty Credits state (no fake checkout).
  emptyCreditsMode = true;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/ar/account/listings`, { waitUntil: 'networkidle' });
  assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl', 'Arabic page must be RTL');
  await page.locator('[data-featured-empty-credits]').waitFor({ state: 'visible' });
  assert.match(await page.locator('[data-seller-featured-dashboard]').innerText(), /حساب بيزنس/);
  assert.equal(await page.locator('[data-feature-ad-button]').count(), 0);
  const emptyText = await page.locator('[data-featured-empty-credits]').textContent();
  assert.ok(emptyText?.includes('تواصل مع الإدارة'), 'Empty credits state must offer Contact admin in Arabic');
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    'AR mobile 390px should have zero horizontal overflow',
  );

  assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
  console.log('PASS: Featured Phase 2 UI checks (EN 1440px + AR 390px RTL, redemption, transfer, empty credits)');
} finally {
  if (browser) await browser.close();
  app.kill();
  mock.close();
}
