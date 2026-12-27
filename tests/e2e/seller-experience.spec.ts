import { localFixtureDb, setFixtureTheme, localFixtureAppOrigin, localFixtureQrUrl } from './fixture-env';
import { test, expect, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import sharp from 'sharp';
import jsQR from 'jsqr';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

function localDbSql(sql: string) {
  execFileSync(
    'docker',
    ['exec', '-i', localFixtureDb(), 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'],
    { input: sql, stdio: ['pipe', 'pipe', 'pipe'] },
  );
}

function approveSyntheticSellerTestListing(listingId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(listingId)) throw new Error('Invalid listing id');
  const adminId = '00000000-0000-4000-8000-0000000000a2';
  localDbSql(`
    begin;
    do $$ begin
      if not exists(select 1 from public.listings l join auth.users u on u.id = l.seller_id where l.id = '${listingId}' and u.email like 'uic-seller-%@example.test') then
        raise exception 'Only synthetic UI-C seller-test inventory may be approved';
      end if;
    end $$;
    insert into auth.users(id, email_confirmed_at) values ('${adminId}', now()) on conflict (id) do nothing;
    insert into private.admin_roles(user_id, role) values ('${adminId}', 'admin')
      on conflict (user_id) do update set revoked_at = null;
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"${adminId}","aal":"aal2","session_id":"00000000-0000-4000-8000-0000000000a2","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
    do $$
    declare
      review jsonb := public.admin_get_listing_review('${listingId}');
    begin
      perform public.admin_approve_listing(
        '${listingId}',
        (review->'listing'->>'version')::integer,
        (review->'listing'->>'content_version')::integer,
        (review->'profile'->>'version')::integer,
        review->'media_manifest'
      );
    end $$;
    reset role;
    update private.admin_roles set revoked_at = now() where user_id = '${adminId}';
    commit;
  `);
}

function rejectLocalListing(listingId: string, reason: string) {
  if (!/^[0-9a-f-]{36}$/i.test(listingId)) throw new Error('Invalid listing id');
  const escaped = reason.replaceAll("'", "''");
  const adminId = '00000000-0000-4000-8000-0000000000a2';
  localDbSql(`
    begin;
    insert into auth.users(id, email_confirmed_at) values ('${adminId}', now()) on conflict (id) do nothing;
    insert into private.admin_roles(user_id, role) values ('${adminId}', 'admin')
      on conflict (user_id) do update set revoked_at = null;
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"${adminId}","aal":"aal2","session_id":"00000000-0000-4000-8000-0000000000a2","amr":[{"method":"password","timestamp":1795000000},{"method":"totp","timestamp":1795000001}]}';
    do $$
    declare
      review jsonb := public.admin_get_listing_review('${listingId}');
    begin
      perform public.admin_reject_listing(
        '${listingId}',
        (review->'listing'->>'version')::integer,
        (review->'listing'->>'content_version')::integer,
        (review->'profile'->>'version')::integer,
        review->'media_manifest',
        '${escaped}'
      );
    end $$;
    reset role;
    update private.admin_roles set revoked_at = now() where user_id = '${adminId}';
    commit;
  `);
}

async function makePhoto(color: string, labelSeed: number): Promise<Buffer> {
  return sharp({
    create: {
      width: 640 + (labelSeed % 3) * 16,
      height: 480,
      channels: 3,
      background: color,
    },
  })
    .jpeg({ quality: 88 })
    .withMetadata()
    .toBuffer();
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/en/auth/signin');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/account$/);
}

test.describe('Phase UI-C — Premium Seller Experience', () => {
  test.skip(process.env.PADELHUB_AUTH_E2E !== '1', 'Requires local Supabase Auth and Storage');
  test.setTimeout(180_000);

  test('seller can submit one to four photos, recommends three or four, and rejects zero or five', async ({ page }) => {
    test.setTimeout(120_000);
    const url = new URL(process.env.PADELHUB_SUPABASE_URL!);
    if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname) || !url.port) {
      throw new Error('Dedicated local Auth and Storage required');
    }
    const opts = { auth: { persistSession: false, autoRefreshToken: false } };
    const service = createClient(url.origin, process.env.PADELHUB_SUPABASE_SERVICE_ROLE_KEY!, opts);
    const seller = createClient(url.origin, process.env.PADELHUB_SUPABASE_PUBLISHABLE_KEY!, opts);
    const suffix = crypto.randomUUID().replaceAll('-', '').slice(0, 10);
    const email = 'uic-seller-' + suffix + '@example.test';
    const password = 'Local-Seller-UI-C-951!' + suffix;
    const user = await service.auth.admin.createUser({ email, password, email_confirm: true });
    expect(user.error).toBeNull();
    expect((await seller.auth.signInWithPassword({ email, password })).error).toBeNull();
    const rpc = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await seller.rpc(name, args);
      if (result.error) throw new Error(name + ': ' + result.error.code + ' ' + result.error.message);
      return result.data;
    };
    await signIn(page, email, password);
    await page.getByLabel('Username', { exact: true }).fill('proof_' + suffix);
    await page.getByLabel('Display name').fill('Synthetic photo proof');
    await page.getByLabel('Governorate').selectOption('cairo');
    await page.getByRole('button', { name: 'Create profile', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'My ads', exact: true })).toBeVisible();
    const profile = await rpc('get_my_profile_bundle');
    const publicProfile = await rpc('update_seller_profile', {
      p_expected_version: profile.version,
      p_patch: { display_name: profile.display_name, governorate_slug: profile.governorate_slug,
        account_type: profile.account_type, is_public: true },
    });
    await rpc('update_my_contact', { p_expected_profile_version: publicProfile.version,
      p_expected_contact_version: publicProfile.contact_version, p_whatsapp_e164: '+201012340099',
      p_public_contact_consent: true });
    const photos = await Promise.all(['#14533c', '#2a6f54', '#3d5a80', '#c85a32', '#6b705c'].map(makePhoto));
    const heic = await readFile('tests/fixtures/real-hevc-sample.heic');
    const cases = [
      { category: 'rackets', brand: 'babolat', model: 'Technical Viper', count: 1, extra: {} },
      { category: 'balls', brand: 'head', model: 'Padel Pro', count: 2, extra: { balls_quantity_packaging: '3 sealed cans' } },
      { category: 'shoes', brand: 'adidas', model: 'Barricade', count: 3, extra: { shoe_size_eu: 42.5 } },
      { category: 'accessories', brand: 'babolat', model: 'Thermo bag', count: 4, extra: {} },
    ];
    for (const item of cases) {
      const draft = await rpc('create_listing_draft', { p_category: item.category });
      const path = '/api/listings/' + draft.id + '/photos';
      const details = await rpc('update_listing_draft', { p_listing_id: draft.id, p_expected_version: draft.version,
        p_patch: { title: 'Photo contract ' + item.category + ' ' + suffix, brand_slug: item.brand, model: item.model,
          description: 'Local synthetic proof with a complete ad. No real buyer contact is initiated.',
          governorate_slug: 'cairo', condition: 'new', price_egp: 3200, offer_type: 'sale', ...item.extra } });
      let version: number = details.version;
      if (item.category === 'rackets') {
        // Validate the persistence boundary independently of the editor's input limits.
        const before = await rpc('get_my_listing', { p_listing_id: draft.id });
        for (const patch of [{ racket_weight_grams: 299 }, { racket_year: 2009 }]) {
          const invalid = await seller.rpc('update_listing_draft', {
            p_listing_id: draft.id, p_expected_version: version, p_patch: patch,
          });
          expect(invalid.error?.code).toBe('23514');
          expect(await rpc('get_my_listing', { p_listing_id: draft.id })).toMatchObject({
            version, racket_weight_grams: before.racket_weight_grams, racket_year: before.racket_year,
          });
        }
      }
      const rejected = await seller.rpc('submit_listing', { p_listing_id: draft.id, p_expected_version: version });
      expect(rejected.error?.code).toBe('23514');
      expect((await rpc('get_my_listing', { p_listing_id: draft.id })).status).toBe('draft');

      if (item.count === 1) {
        await page.goto('/en/account/photos?listing=' + draft.id);
        await expect(page.getByRole('main').getByText('1 required · 4 maximum photos', { exact: true })).toBeVisible();
        await expect(page.getByRole('main').getByText('1–4 clear photos (3–4 recommended)', { exact: false })).toBeVisible();
        const converted = page.waitForResponse(res => res.request().method() === 'POST' && new URL(res.url()).pathname === path);
        await page.locator('input[type=file]').setInputFiles({ name: 'proof.heic', mimeType: 'image/heic', buffer: heic });
        await expect(page.locator('.photo-queue-size')).toContainText('HEIC converted');
        const upload = page.getByRole('button', { name: 'Upload photo', exact: true });
        if (await upload.isVisible()) await upload.click();
        const response = await converted;
        expect(response.status()).toBe(201);
        expect(response.request().headers()['x-client-heic-fallback']).toBe('1');
        version = (await response.json()).version;
        await expect(page.getByText('1 of 4 photos', { exact: true })).toBeVisible();
        await expect(page.getByText('You can submit now or add more photos (3–4 recommended).', { exact: false })).toBeVisible();
      } else {
        for (let slot = 0; slot < item.count; slot++) {
          const upload = await page.request.post(path, { headers: { Origin: localFixtureAppOrigin(),
            'X-Listing-Version': String(version) }, data: photos[slot] });
          expect(upload.status()).toBe(201);
          version = (await upload.json()).version;
        }
      }
      const attached = await rpc('get_my_listing', { p_listing_id: draft.id });
      expect(attached.media_ids).toHaveLength(item.count);
      if (item.count === 4) {
        const extra = await page.request.post(path, { headers: { Origin: localFixtureAppOrigin(),
          'X-Listing-Version': String(version) }, data: photos[4] });
        expect(extra.status()).toBe(409);
        expect((await extra.json()).error).toBe('photoLimit');
        expect((await rpc('get_my_listing', { p_listing_id: draft.id })).media_ids).toEqual(attached.media_ids);
      }
      // Inspect the rendered offer step on a valid draft in every category.
      {
        await page.goto('/en/account/listings/' + draft.id);
        const reviewTab = page.getByRole('tab', { name: 'Price, location & review' });
        // A streamed desktop editor can mount its review tab after navigation resolves.
        const nextStep = page.locator('.editor-island-actions').getByRole('button', { name: 'Continue', exact: true });
        await expect(reviewTab.or(nextStep).first()).toBeVisible();
        const advance = (await reviewTab.isVisible()) ? reviewTab : nextStep;
        await expect(advance).toBeEnabled();
        await advance.click();
        const submit = page.locator('button[value="submit"]:visible');
        await expect(submit).toBeEnabled();
        const pricing = page.locator('#editor-section-pricing:visible');
        await expect(pricing.locator('input[name="price_egp"]')).toHaveValue('3200');
        if (item.category === 'rackets') {
          await expect(pricing.locator('input[name="offer_type"][value="sale"]')).toBeChecked();
          await submit.click();
        } else {
          await expect(pricing.locator('input[name="offer_type"]')).toHaveCount(0);
          const pending = await rpc('submit_listing', { p_listing_id: draft.id, p_expected_version: version });
          expect(pending.status).toBe('pending');
        }
      }
      await expect.poll(async () => (await rpc('get_my_listing', { p_listing_id: draft.id })).status).toBe('pending');
      console.log('Actual seller photo contract:', item.category, item.count, 'attached, pending review');
    }
  });

  test('seller dashboard, 1-4 photo rules across all 4 categories, photo manager, rejection resubmission, profile sharing, and responsive EN/AR/Light/Dark check', async ({
    page,
    browser,
  }, info) => {
    const supabaseUrl = process.env.PADELHUB_SUPABASE_URL!;
    if (!['127.0.0.1', 'localhost'].includes(new URL(supabaseUrl).hostname)) {
      throw new Error('Local test only');
    }

    const service = createClient(supabaseUrl, process.env.PADELHUB_SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false },
    });
    const suffix = `${Date.now()}${info.project.name === 'mobile' ? 'm' : 'd'}`;
    const email = `uic-seller-${suffix}@example.test`;
    const password = 'Local-Seller-UI-C-951!';
    const username = `uic_${suffix}`;

    const createdUser = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (createdUser.error || !createdUser.data.user) {
      throw new Error(`Could not create seller test user: ${createdUser.error?.message}`);
    }

    const sellerClient = createClient(supabaseUrl, process.env.PADELHUB_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false },
    });
    await sellerClient.auth.signInWithPassword({ email, password });
    const rpc = async (name: string, args: Record<string, unknown> = {}) => {
      const r = await sellerClient.rpc(name, args);
      if (r.error) throw new Error(`RPC ${name} failed: ${r.error.code} ${r.error.message}`);
      return r.data;
    };

    const createdListingIds: string[] = [];
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const photos = await Promise.all([
      makePhoto('#14533c', 0),
      makePhoto('#2a6f54', 1),
      makePhoto('#3d5a80', 2),
      makePhoto('#c85a32', 3),
      makePhoto('#6b705c', 4),
    ]);

    try {
      // 1. Sign in and create Seller Profile (Personal, Private by default)
      await signIn(page, email, password);
      await expect(page.getByRole('heading', { name: 'Create profile' })).toBeVisible();
      await page.getByLabel('Username', { exact: true }).fill(username);
      await page.getByLabel('Display name').fill('Nadia Courtside');
      await page.getByLabel('Governorate').selectOption('cairo');
      await page.getByRole('button', { name: 'Create profile', exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Profile ready!' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'My ads', exact: true })).toBeVisible();

      // 2. Verify Seller Dashboard empty onboarding state & real zero counts
      await page.goto('/en/account/listings');
      await expect(page.getByRole('heading', { name: 'My ads', exact: true })).toBeVisible();
      await expect(page.getByRole('main').getByText('Private profile', { exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Got gear you no longer use?', exact: true })).toBeVisible();
      await expect(page.getByText('WhatsApp redirects', { exact: true })).toHaveCount(0);

      // 3. Current profile settings: edit only the relevant rows, check private consent defaults.
      await page.goto('/en/account');
      await expect(page.getByRole('main').getByRole('heading', { name: 'Your profile', exact: true })).toBeVisible();
      const identity = page.locator('main .profile-hub-identity');
      await expect(identity.locator('.profile-hub-likes')).toHaveCount(1);
      await expect(identity.locator('.profile-hub-likes')).toHaveText('0 likes');
      await expect(identity.locator('.profile-account-type-pill')).toHaveText('Player');
      await expect.poll(async () => (await rpc('get_my_profile_bundle')).account_type).toBe('individual');
      const settings = page.locator('.profile-settings-summary');
      await settings.locator('summary').click();
      await expect(settings.locator('.profile-hub-row').filter({ hasText: 'Username' }).getByText('Fixed', { exact: true })).toBeVisible();
      const saveRow = page.getByRole('button', { name: 'Save profile details', exact: true });
      await settings.getByRole('button', { name: 'Edit Location', exact: true }).click();
      await page.getByLabel('District or area (optional)').fill('New Cairo');
      await saveRow.click();
      await expect(saveRow).toHaveCount(0);
      await expect.poll(async () => (await rpc('get_my_profile_bundle')).district_text).toBe('New Cairo');
      await settings.getByRole('button', { name: 'Add Favourite racket (optional)', exact: true }).click();
      await page.getByLabel('Favourite racket (optional)', { exact: true }).fill('Bullpadel Vertex 04');
      await saveRow.click();
      await expect(saveRow).toHaveCount(0);
      await expect.poll(async () => (await rpc('get_my_profile_bundle')).favorite_racket).toBe('Bullpadel Vertex 04');
      await settings.getByRole('button', { name: 'Add About you (optional)', exact: true }).click();
      await page.getByLabel('About you (optional)', { exact: true }).fill('Regular player in New Cairo selling well-kept court gear.');
      await expect(page.getByText(/57\s*\/\s*500/)).toBeVisible();
      await saveRow.click();
      await expect(saveRow).toHaveCount(0);
      await expect.poll(async () => (await rpc('get_my_profile_bundle')).bio).toContain('Regular player');

      await settings.getByRole('button', { name: 'Edit Public profile', exact: true }).click();
      await page.getByLabel('Allow my seller profile to be public', { exact: false }).check();
      await saveRow.click();
      await expect(saveRow).toHaveCount(0);
      await expect.poll(async () => (await rpc('get_my_profile_bundle')).is_public).toBe(true);
      await settings.getByRole('button', { name: 'Add WhatsApp contact', exact: true }).click();
      await page.getByLabel('WhatsApp number (optional)').fill('+201012340099');
      const consent = page.getByLabel(/I agree to let buyers/);
      if (!(await consent.isVisible())) await page.getByRole('button', { name: /WhatsApp consent/ }).click();
      await expect(consent).not.toBeChecked();
      await consent.check();
      const saveContact = page.getByRole('button', { name: 'Save contact preferences', exact: true });
      await saveContact.click();
      await expect(saveContact).toHaveCount(0);
      await expect.poll(async () => (await rpc('get_my_profile_bundle')).public_contact_consent).toBe(true);

      // Storefront sharing + QR code directly on /account
      await expect(identity.getByText(`@${username}`, { exact: true })).toBeVisible();
      await identity.getByRole('button', { name: 'Show QR code', exact: true }).click();
      const qrDialog = page.getByRole('dialog', { name: `QR code for @${username}`, exact: true });
      await expect(qrDialog).toBeVisible();
      const profileQr = qrDialog.getByRole('img', { name: `QR code for @${username}`, exact: true });
      await expect(profileQr).toBeVisible();
      await expect(page.getByRole('button', { name: 'Share QR code', exact: true })).toBeVisible();
      const qrDownloadPromise = page.waitForEvent('download');
      await page.getByRole('link', { name: 'Download QR code', exact: true }).click();
      const qrDownload = await qrDownloadPromise;
      expect(qrDownload.suggestedFilename()).toBe(`raketna-${username}-qr.png`);
      const qrPng = await readFile((await qrDownload.path())!);
      const decodedQrRaw = await sharp(qrPng).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const qrDecoded = jsQR(new Uint8ClampedArray(decodedQrRaw.data), decodedQrRaw.info.width, decodedQrRaw.info.height);
      localFixtureQrUrl(qrDecoded?.data);
      await qrDialog.getByRole('button', { name: 'Close enlarged QR code', exact: true }).click();
      await expect(qrDialog).toBeHidden();

      // 4. Create Racket Draft via 1-tap Compact Rectangle '+' Launcher, test field-level validation preserving entered values, conditional fields & save incomplete draft
      await page.goto('/en/account/listings');
      const beforeCategory = await rpc('get_my_listings');
      await page.getByRole('button', { name: 'Create racket ad', exact: true }).click();
      await expect(page).toHaveURL(/\/en\/account\/listings\/new\?category=rackets$/);
      await expect(page.getByLabel('Brand', { exact: true })).toBeVisible();
      expect(await rpc('get_my_listings')).toEqual(beforeCategory);

      // Brand "Other" toggles custom brand input
      const brand = page.getByLabel('Brand', { exact: true });
      await brand.selectOption('other');
      await expect(brand).toHaveValue('other');
      await expect(page.getByLabel('Other brand name (only for Other)')).toBeVisible();
      await expect(page).toHaveURL(/\/en\/account\/listings\/([0-9a-f-]+)$/);
      const racketId = page.url().split('/').pop()!;
      createdListingIds.push(racketId);
      // iOS can dispatch the native input before the committed change event.
      await brand.evaluate(async (element) => {
        const select = element as HTMLSelectElement;
        select.value = 'bullpadel';
        select.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await expect(brand).toHaveValue('bullpadel');
      await expect(page.getByLabel('Other brand name (only for Other)')).toHaveCount(0);

      // Condition = New hides wear/damage disclosures; Used reveals a single unified disclosure box
      await page.locator('.segmented-pill', { has: page.locator('input[name="condition"][value="new"]') }).click();
      await expect(page.getByLabel('Condition details and wear')).toHaveCount(0);

      // Fill complete racket fields + deliberately invalid weight to verify inline field validation & retained input
      const racketTitle = `Bullpadel Vertex 04 Hybrid ${suffix}`;
      const editTitleBtn = page.getByRole('button', { name: 'Edit', exact: true });
      if (await editTitleBtn.isVisible()) await editTitleBtn.click();
      await page.getByLabel('Ad title', { exact: true }).fill(racketTitle);
      await page.getByLabel('Model', { exact: true }).fill('Vertex 04 Hybrid');
      await page.locator('.segmented-pill', { has: page.locator('input[name="condition"][value="used"]') }).click();
      await page.getByLabel('Condition details and wear').fill('Light court scuffs on top protector; zero cracks or repairs.');
      await expect(page.locator('.editor-optional-specs')).not.toHaveAttribute('open');
      await page.locator('.editor-optional-specs > summary').click();
      await page.locator('.editor-optional-specs textarea[name="description"]').fill('Played 6 matches indoors. Sharp rough finish, clean grip.');
      await page.getByLabel('Model year', { exact: true }).fill('2025');
      await page.getByLabel('Weight (grams)', { exact: true }).fill('250'); // invalid (< 300)
      await page.getByLabel('Racket shape', { exact: true }).selectOption('teardrop');

      const weight = page.getByLabel('Weight (grams)', { exact: true });
      await expect(weight).toHaveAttribute('min', '300');
      expect(await weight.evaluate((input: HTMLInputElement) => input.validity.rangeUnderflow)).toBe(true);
      await expect(page.getByLabel('Weight (grams)', { exact: true })).toHaveValue('250');
      await expect(page.getByLabel('Ad title', { exact: true })).toHaveValue(racketTitle);

      // Step one autosaves. Check the stored values and both zero-photo guards.
      await weight.fill('365');
      const currentRacket = () => rpc('get_my_listing', { p_listing_id: racketId });
      await expect.poll(currentRacket).toMatchObject({
        title: racketTitle, racket_weight_grams: 365, status: 'draft', media_ids: [],
      });
      const reviewTab = page.getByRole('tab', { name: 'Price, location & review' });
      const nextStep = page.locator('.editor-island-actions').getByRole('button', { name: 'Continue', exact: true });
      const reviewControl = async () => (await reviewTab.isVisible()) ? reviewTab : nextStep;
      await expect(await reviewControl()).toBeDisabled();
      const noPhotos = await sellerClient.rpc('submit_listing', {
        p_listing_id: racketId, p_expected_version: (await currentRacket()).version,
      });
      expect(noPhotos.error?.code).toBe('23514');
      expect((await currentRacket()).status).toBe('draft');

      const openReview = async () => {
        const offerPanel = page.locator('#editor-section-pricing:visible');
        await expect(page.locator('#editor-section-details, #editor-section-pricing').first()).toBeAttached();
        await expect(reviewTab.or(nextStep).or(offerPanel).first()).toBeVisible();
        if (!(await offerPanel.isVisible())) {
          await (await reviewControl()).click();
        }
        await expect(offerPanel).toBeVisible();
        const submit = page.locator('button[value="submit"]:visible').first();
        await expect(submit).toBeVisible();
        return submit;
      };
      const submitForReview = async () => {
        const submit = await openReview();
        await expect(submit).toBeEnabled();
        await submit.click();
        await expect(page.getByRole('heading', { name: 'Your ad is under review', exact: true })).toBeVisible();
      };

      // 5. Photo Manager: preview and clear, upload 1–3, then fill and replace at the 4-photo cap.
      await page.goto(`/en/account/photos?listing=${racketId}`);
      await expect(page).toHaveURL(new RegExp(`/en/account/photos\\?listing=${racketId}$`));
      await expect(page.locator('.photo-counter-heading:visible').first()).toHaveText('0 of 4 photos');
      await expect(page.getByRole('main').getByText('1 required · 4 maximum photos')).toBeVisible();
      await expect(page.locator('.photo-empty-slot:visible')).toHaveCount(4);

      // Local preview before upload + clear selection
      await page.getByLabel('Choose equipment photo').setInputFiles({
        name: 'racket-front.jpg',
        mimeType: 'image/jpeg',
        buffer: photos[0],
      });
      await expect(page.locator('.photo-local-preview img')).toBeVisible();
      await expect(page.getByText('racket-front.jpg')).toBeVisible();
      await page.getByRole('button', { name: 'Clear', exact: true }).click();
      await expect(page.locator('.photo-local-preview')).toHaveCount(0);

      // Add the first two photos; both counts are eligible. Leave this draft editable for cap checks.
      for (let i = 0; i < 2; i++) {
        await page.getByLabel('Choose equipment photo').setInputFiles({
          name: `racket-${i + 1}.jpg`,
          mimeType: 'image/jpeg',
          buffer: photos[i],
        });
        await page.getByRole('button', { name: 'Upload photo', exact: true }).click();
        await expect(page.getByRole('status').filter({ hasText: 'Photo saved to your draft' })).toBeVisible();
        await expect(page.locator('.photo-counter-heading:visible')).toHaveText((i + 1) + ' of 4 photos');
      }
      await expect(page.locator('.photo-counter-heading:visible')).toHaveText('2 of 4 photos');
      await expect(page.locator('.photo-grid img:visible')).toHaveCount(2);
      await expect(page.locator('.photo-empty-slot:visible')).toHaveCount(2);

      const twoPhotoSnapshot = await rpc('get_my_listing', { p_listing_id: racketId });
      expect(twoPhotoSnapshot.media_ids).toHaveLength(2);
      expect(twoPhotoSnapshot.status).toBe('draft');

      // Upload 3rd photo -> submit succeeds
      await page.goto(`/en/account/photos?listing=${racketId}`);
      await page.getByLabel('Choose equipment photo').setInputFiles({
        name: 'racket-3.jpg',
        mimeType: 'image/jpeg',
        buffer: photos[2],
      });
      await page.getByRole('button', { name: 'Upload photo', exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Photo saved to your draft' })).toBeVisible();
      await expect(page.locator('.photo-counter-heading:visible')).toHaveText('3 of 4 photos');

      await page.getByRole('link', { name: 'Ad details', exact: true }).click();
      await openReview();
      const offer = page.locator('#editor-section-pricing:visible');
      // Offer type defaults to 'sale' and toggles price & swap preference dynamically via 1-tap radio pills
      await expect(offer.locator('input[name="offer_type"][value="sale"]')).toBeChecked();
      await offer.locator('.segmented-pill', { has: page.locator('input[name="offer_type"][value="swap"]') }).click();
      await expect(offer.getByLabel('Price in EGP (whole offer)')).toHaveCount(0);
      await expect(offer.getByLabel('What would you swap for?')).toBeVisible();
      await offer.locator('.segmented-pill', { has: page.locator('input[name="offer_type"][value="both"]') }).click();
      await expect(offer.getByLabel('Price in EGP (whole offer)')).toBeVisible();
      await expect(offer.getByLabel('What would you swap for?')).toBeVisible();
      await offer.getByLabel('Price in EGP (whole offer)').fill('7900');
      await offer.getByLabel('What would you swap for?').fill('Open to Nox AT10 18K 2025 in clean condition.');
      // Pickup location is pre-filled from seller profile (Cairo · New Cairo) and editable via Change
      await expect(offer.locator('.editor-location-summary')).toContainText('Cairo');
      await offer.locator('.editor-location-summary').getByRole('button', { name: 'Change', exact: true }).click();
      await offer.getByLabel('Governorate', { exact: true }).selectOption('cairo');
      await offer.getByLabel('District (optional)').fill('New Cairo');
      await expect.poll(currentRacket).toMatchObject({ offer_type: 'both', price_egp: 7900, district_text: 'New Cairo' });
      await submitForReview();
      await expect.poll(async () => (await currentRacket()).status).toBe('pending');

      // Return to draft via RPC to test 4th photo, 5th rejected & replacement at 4 without consuming extra slot
      const currentSubmitted = await rpc('get_my_listing', { p_listing_id: racketId });
      await rpc('withdraw_listing', { p_listing_id: racketId, p_expected_version: currentSubmitted.version });

      await page.goto(`/en/account/photos?listing=${racketId}`);
      const fourthRespPromise = page.waitForResponse(
        (res) => res.request().method() === 'POST' && res.url().includes(`/api/listings/${racketId}/photos`),
      );
      await page.getByLabel('Choose equipment photo').setInputFiles({
        name: 'racket-4.jpg',
        mimeType: 'image/jpeg',
        buffer: photos[3],
      });
      await page.getByRole('button', { name: 'Upload photo', exact: true }).click();
      const fourthJson = await (await fourthRespPromise).json();
      await expect(page.locator('.photo-counter-heading:visible')).toHaveText('4 of 4 photos');
      await expect(page.locator('.photo-grid img:visible')).toHaveCount(4);
      await expect(page.locator('.photo-empty-slot:visible')).toHaveCount(0);
      await expect(page.getByText('All 4 photo slots are filled', { exact: false })).toBeVisible();

      // 5th photo via API MUST be rejected with 409 photoLimit
      const fifthResp = await page.request.post(`/api/listings/${racketId}/photos`, {
        headers: {
          Origin: localFixtureAppOrigin(),
          'X-Listing-Version': String(fourthJson.version),
        },
        data: photos[4],
      });
      expect(fifthResp.status()).toBe(409);
      expect((await fifthResp.json()).error).toBe('photoLimit');

      // Replace photo #1 while at 4 photos: invalid replacement preserves original, valid replacement keeps count = 4
      const firstPhotoSrcBefore = (await page.locator('.photo-grid img:visible').first().getAttribute('src'))!;
      await page.getByRole('button', { name: 'Replace photo', exact: true }).first().click();
      await page.getByLabel('Choose equipment photo').setInputFiles({
        name: 'corrupt.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from('not-an-image'),
      });
      await page.getByRole('button', { name: 'Replace photo', exact: true }).last().click();
      await expect(page.getByRole('status').filter({ hasText: 'Use a valid, still' })).toBeVisible();
      await expect(page.locator('.photo-grid img:visible').first()).toHaveAttribute('src', firstPhotoSrcBefore);

      await page.getByLabel('Choose equipment photo').setInputFiles({
        name: 'racket-1-replaced.jpg',
        mimeType: 'image/jpeg',
        buffer: photos[4],
      });
      await page.getByRole('button', { name: 'Replace photo', exact: true }).last().click();
      await expect(page.getByRole('status').filter({ hasText: 'Photo saved to your draft' })).toBeVisible();
      await expect(page.locator('.photo-grid img:visible')).toHaveCount(4);
      await expect(page.locator('.photo-counter-heading:visible')).toHaveText('4 of 4 photos');
      await expect(page.locator('.photo-grid img:visible').first()).not.toHaveAttribute('src', firstPhotoSrcBefore);
      // Replaced original remains privately accessible to owner (never deleted)
      expect((await page.request.get(firstPhotoSrcBefore)).status()).toBe(200);

      // Submit 4-photo racket for admin review
      await page.getByRole('link', { name: 'Ad details', exact: true }).click();
      await submitForReview();

      // 6. Validate zero-photo rejection and 1–4-photo eligibility on balls, shoes and accessories.
      const categorySpecs = [
        {
          category: 'balls' as const,
          patch: {
            title: `Head Padel Pro S+ ${suffix}`,
            brand_slug: 'head',
            model: 'Padel Pro S+',
            description: 'Unopened case of pressurized cans stored indoors.',
            governorate_slug: 'cairo',
            condition: 'new',
            condition_disclosure: 'Factory sealed cans, bought this week.',
            offer_type: 'sale',
            price_egp: 950,
            balls_quantity_packaging: '3 pressurized cans (9 balls total)',
          },
        },
        {
          category: 'shoes' as const,
          patch: {
            title: `Adidas Barricade Padel ${suffix}`,
            brand_slug: 'adidas',
            model: 'Barricade Padel',
            description: 'Tried once indoors, half size too snug.',
            governorate_slug: 'giza',
            condition: 'used',
            condition_disclosure: 'Like new outsole, original box included.',
            offer_type: 'sale',
            price_egp: 4200,
            shoe_size_eu: 42.5,
          },
        },
        {
          category: 'accessories' as const,
          patch: {
            title: `Babolat RH Padel Bag & Overgrips ${suffix}`,
            brand_slug: 'babolat',
            model: null,
            description: 'Insulated thermal racket compartment plus 3 unopened overgrips.',
            governorate_slug: 'cairo',
            condition: 'used',
            condition_disclosure: 'Clean zippers and padded straps, light scuff on base.',
            offer_type: 'sale',
            price_egp: 2400,
          },
        },
      ];

      for (const spec of categorySpecs) {
        const draft = await rpc('create_listing_draft', { p_category: spec.category });
        createdListingIds.push(draft.id);
        let ver = (
          await rpc('update_listing_draft', {
            p_listing_id: draft.id,
            p_expected_version: draft.version,
            p_patch: spec.patch,
          })
        ).version as number;

        // 0 photos -> submit rejected
        const sub0 = await sellerClient.rpc('submit_listing', { p_listing_id: draft.id, p_expected_version: ver });
        expect(sub0.error?.code).toBe('23514');

        // Verify each supported photo count by submitting, then returning to draft for the next count.
        for (let p = 0; p < 4; p++) {
          const uploadRes = await page.request.post(`/api/listings/${draft.id}/photos`, {
            headers: { Origin: localFixtureAppOrigin(), 'X-Listing-Version': String(ver) },
            data: photos[p],
          });
          expect(uploadRes.status()).toBe(201);
          ver = (await uploadRes.json()).version;
          const submitted = await rpc('submit_listing', { p_listing_id: draft.id, p_expected_version: ver });
          expect(submitted.status).toBe('pending');
          expect(submitted.media_ids).toHaveLength(p + 1);
          const withdrawn = await rpc('withdraw_listing', { p_listing_id: draft.id, p_expected_version: submitted.version });
          ver = withdrawn.version;
        }

        const up5 = await page.request.post(`/api/listings/${draft.id}/photos`, {
          headers: { Origin: localFixtureAppOrigin(), 'X-Listing-Version': String(ver) },
          data: photos[4],
        });
        expect(up5.status()).toBe(409);
        expect((await up5.json()).error).toBe('photoLimit');
      }

      // Check shoes EU 42.5 half-size in editor UI
      const shoesId = createdListingIds[2];
      await page.goto(`/en/account/listings/${shoesId}`);
      await expect(page.getByLabel('Shoe size (EU)', { exact: false })).toHaveValue('42.5');
      await expect(page.getByLabel('Offer type', { exact: true })).toHaveCount(0);

      // 7. Admin rejects racket with reason -> verify visible on Seller Dashboard & Editor -> capture rejection screenshots!
      const rejectionReason = 'Please describe the grip condition and show the upper bumper edge clearly.';
      rejectLocalListing(racketId, rejectionReason);

      await page.goto('/en/account/listings');
      await expect(page.getByRole('main').getByText(rejectionReason)).toBeVisible();
      await expect(page.getByRole('main').getByRole('button', { name: /Needs correction/ })).toBeVisible();

      // Test status filter tabs on Seller Dashboard
      await page.getByRole('main').getByRole('button', { name: /^Needs correction/ }).click();
      await expect(page.getByRole('main').locator('.seller-listing-card')).toHaveCount(1);
      await expect(page.getByRole('main').getByText(racketTitle)).toBeVisible();
      await page.getByRole('main').getByRole('button', { name: /^All/ }).click();
      await expect(page.getByRole('main').locator('.seller-listing-card')).toHaveCount(4);

      // 8. Responsive EN/AR & Light/Dark check + visual verification screenshots (desktop run only)
      if (info.project.name === 'desktop') {
        await mkdir('.cache/ui-c-screenshots', { recursive: true });
        const checkPages = [
          { key: 'dashboard', path: '/account/listings' },
          { key: 'editor-rejected', path: `/account/listings/${racketId}` },
          { key: 'photos', path: `/account/photos?listing=${shoesId}` },
          { key: 'profile', path: '/account' },
        ];

        for (const width of [320, 390, 768, 1024, 1440]) {
          for (const locale of ['en', 'ar'] as const) {
            for (const theme of ['light', 'dark'] as const) {
              // Run full 4-page sweep on key breakpoints; keep 320/768/1024 focused on light EN & dark AR to stay fast while testing every width
              if ([320, 768, 1024].includes(width) && !((locale === 'en' && theme === 'light') || (locale === 'ar' && theme === 'dark'))) {
                continue;
              }
              await page.setViewportSize({ width, height: 900 });
              for (const target of checkPages) {
                await page.goto(`/${locale}${target.path}`);
                await setFixtureTheme(page, theme);
                expect(await page.evaluate(() => document.documentElement.dir)).toBe(locale === 'ar' ? 'rtl' : 'ltr');
                const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
                expect(overflow, `Overflow on ${target.key} ${width}px ${locale} ${theme}`).toBeLessThanOrEqual(0);

                if ((width === 1440 || width === 390) && ((locale === 'en' && (theme === 'light' || theme === 'dark')) || (locale === 'ar' && (theme === 'light' || theme === 'dark')))) {
                  const shouldCapture =
                    (width === 1440 && locale === 'en' && theme === 'light') ||
                    (width === 1440 && locale === 'en' && theme === 'dark') ||
                    (width === 1440 && locale === 'ar' && theme === 'light') ||
                    (width === 390 && locale === 'en' && theme === 'light') ||
                    (width === 390 && locale === 'ar' && theme === 'dark');
                  if (shouldCapture) {
                    await page.screenshot({
                      path: `.cache/ui-c-screenshots/${target.key}-${width}-${locale}-${theme}.png`,
                      fullPage: true,
                    });
                  }
                }
              }
            }
          }
        }
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto('/en/account/listings');
        await setFixtureTheme(page, 'light');
      }

      // 9. Correct rejected listing -> resubmit -> approve -> verify buyer view shows all 4 photos -> dashboard lifecycle actions
      await page.goto(`/en/account/listings/${racketId}`);
      await expect(page.getByRole('main').getByText(rejectionReason).first()).toBeVisible();
      // Rejected ads still expose an explicit save, including server-side field errors.
      const rejectedWeight = page.locator('main input[name="racket_weight_grams"]:visible');
      await rejectedWeight.fill('250');
      await page.locator('button[value="save"]:visible').click();
      await expect(rejectedWeight).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByRole('main').getByText('Enter a whole-number weight between 300 and 420 grams, or leave blank.')).toBeVisible();
      await expect(rejectedWeight).toHaveValue('250');
      expect((await currentRacket()).racket_weight_grams).toBe(365);
      await rejectedWeight.fill('365');
      await page.getByRole('main').getByLabel('Condition details and wear').fill('Fresh overgrip installed; light scuffs on bumper edge clearly photographed.');
      await page.locator('button[value="save"]:visible').click();
      await expect(page.getByRole('main').getByText('Draft saved.', { exact: true }).first()).toBeVisible();
      await submitForReview();

      approveSyntheticSellerTestListing(racketId);

      // Seller Dashboard shows Published status & View public listing link
      await page.goto('/en/account/listings');
      const racketCard = page.getByRole('main').locator('.seller-listing-card:visible', { hasText: racketTitle });
      await expect(racketCard.getByText('Published', { exact: true })).toBeVisible();
      await expect(racketCard.getByRole('link', { name: 'View public ad', exact: true })).toHaveAttribute(
        'href',
        `/en/equipment/${racketId}`,
      );

      // Anonymous buyer sees approved listing with 4-photo gallery
      const buyerCtx = await browser.newContext({ baseURL: localFixtureAppOrigin() });
      const buyerPage = await buyerCtx.newPage();
      await buyerPage.goto(`/en/equipment/${racketId}`);
      await expect(buyerPage.getByRole('heading', { level: 1 })).toHaveText(racketTitle);
      await expect(buyerPage.getByText('1 / 4')).toBeVisible();
      await expect(buyerPage.locator('.gallery-thumbs button')).toHaveCount(4);
      await buyerCtx.close();

      // Lifecycle actions directly from Seller Dashboard: Mark as traded -> Repost for approval -> Archive ad
      await racketCard.getByRole('button', { name: 'More actions', exact: true }).click();
      await page.getByRole('button', { name: 'Mark as traded', exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Ad marked as traded.' })).toBeVisible();
      await expect(racketCard.getByText('Traded', { exact: true })).toBeVisible();

      await racketCard.getByRole('button', { name: 'Repost for approval', exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Submitted. Your ad stays private until it is approved.' })).toBeVisible();
      await expect(racketCard.getByText('Waiting for approval', { exact: true })).toBeVisible();

      approveSyntheticSellerTestListing(racketId);
      await page.reload();
      await expect(racketCard.getByText('Published', { exact: true })).toBeVisible();

      await racketCard.getByRole('button', { name: 'More actions', exact: true }).click();
      await page.getByRole('button', { name: 'Archive ad', exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Ad status updated.' })).toBeVisible();
      await expect(racketCard.getByText('Archived', { exact: true })).toBeVisible();

      // 10. Safe photo detachment (without deleting Storage objects) & legacy relist-to-draft escape hatches
      // 10a. Reopen the archived 4-photo racket back to draft from Seller Dashboard, detach 1 photo -> verify count drops 4 -> 3 & detached asset remains privately readable (200)
      await racketCard.getByRole('button', { name: 'More actions', exact: true }).click();
      await page.getByRole('button', { name: 'Return to draft to edit', exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Returned to draft.' })).toBeVisible();
      await expect(racketCard.getByText('Not submitted', { exact: true })).toBeVisible();

      await page.goto(`/en/account/photos?listing=${racketId}`);
      await expect(page.locator('.photo-counter-heading:visible')).toHaveText('4 of 4 photos');
      const fourthImgSrc = (await page.locator('.photo-grid img:visible').nth(3).getAttribute('src'))!;
      await page.getByRole('button', { name: /Remove photo 4 from draft$/ }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Photo removed from this draft.' })).toBeVisible();
      await expect(page.locator('.photo-counter-heading:visible')).toHaveText('3 of 4 photos');
      await expect(page.locator('.photo-grid img:visible')).toHaveCount(3);
      await expect(page.locator('.photo-empty-slot:visible')).toHaveCount(1);
      // Underlying Storage object MUST remain preserved privately (HTTP 200 to owner, never deleted!)
      expect((await page.request.get(fourthImgSrc)).status()).toBe(200);

      // 10b. Legacy 5-photo draft: simulate pre-migration 5th attached photo, verify warning + detach down to 4 + submit succeeds!
      const bagsId = createdListingIds[3];
      const extraMediaId = new URL(fourthImgSrc, localFixtureAppOrigin()).pathname.split('/').pop()!;
      localDbSql(`
        insert into public.listing_media(listing_id, owner_id, media_id, sort_order)
        select '${bagsId}', seller_id, '${extraMediaId}', 4
        from public.listings
        where id = '${bagsId}';
      `);
      await page.goto(`/en/account/photos?listing=${bagsId}`);
      await expect(page.locator('.photo-counter-heading:visible')).toHaveText('5 of 4 photos');
      await expect(page.getByText(/Remove 1 photo from this draft/)).toBeVisible();
      await page.getByRole('button', { name: /Remove photo 5 from draft$/ }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Photo removed from this draft.' })).toBeVisible();
      await expect(page.locator('.photo-counter-heading:visible')).toHaveText('4 of 4 photos');
      await page.getByRole('link', { name: 'Ad details', exact: true }).click();
      await submitForReview();

      // Two photos are valid for reposting. Reopen through More actions to add a third.
      const ballsId = createdListingIds[1];
      localDbSql(`
        begin;
        delete from public.listing_media where listing_id = '${ballsId}' and sort_order >= 2;
        update public.listings set status = 'archived', version = version + 1 where id = '${ballsId}';
        commit;
      `);
      await page.goto('/en/account/listings');
      const ballsCard = page.locator('.seller-listing-card', { hasText: `Head Padel Pro S+ ${suffix}` });
      await expect(ballsCard.getByText(/currently has 2 photos/)).toHaveCount(0);
      await expect(ballsCard.getByRole('button', { name: 'Repost for approval', exact: true })).toBeEnabled();
      await ballsCard.getByRole('button', { name: 'More actions', exact: true }).click();
      await page.getByRole('button', { name: 'Return to draft to edit', exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Returned to draft.' })).toBeVisible();
      await page.goto(`/en/account/photos?listing=${ballsId}`);
      await expect(page.locator('.photo-counter-heading:visible')).toHaveText('2 of 4 photos');
      await page.getByLabel('Choose equipment photo').setInputFiles({
        name: 'balls-3rd.jpg',
        mimeType: 'image/jpeg',
        buffer: photos[2],
      });
      await page.getByRole('button', { name: 'Upload photo', exact: true }).click();
      await expect(page.locator('.photo-counter-heading:visible')).toHaveText('3 of 4 photos');
      await page.getByRole('link', { name: 'Ad details', exact: true }).click();
      await submitForReview();

      expect(pageErrors).toEqual([]);
    } finally {
      for (const lid of createdListingIds) {
        try {
          const current = await rpc('get_my_listing', { p_listing_id: lid });
          if (['active', 'pending', 'reserved'].includes(current.status)) {
            await rpc('withdraw_listing', { p_listing_id: lid, p_expected_version: current.version });
          }
        } catch {
          // Best-effort cleanup of synthetic test fixtures
        }
      }
    }
  });
});
