import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
import sharp from 'sharp';
import jsQR from 'jsqr';
import { readFile } from 'node:fs/promises';
import { approveLocalListing } from './local-review';
test.use({ trace: 'off', screenshot: 'off', video: 'off' }); // Never record authentication credentials.

// Account creation uses real local Auth + Mailpit. Approval uses the isolated local-review fixture; no production MFA UI is claimed.
test.describe('local verified accounts', () => {
  test.skip(process.env.PADELHUB_AUTH_E2E !== '1', 'Requires the dedicated local Auth launcher and Mailpit');
  test.setTimeout(120_000);

  async function save(page: Page, name: string) {
    await Promise.all([
      page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/account')),
      page.getByRole('button', { name, exact: true }).click(),
    ]);
  }

  async function confirmation(request: APIRequestContext, email: string) {
    let id: string | undefined;
    await expect.poll(async () => {
      const response = await request.get('http://127.0.0.1:54324/api/v1/messages');
      const body = await response.json();
      id = body.messages?.find((message: { To: { Address: string }[] }) => message.To.some(to => to.Address === email))?.ID;
      return !!id;
    }, { timeout: 20_000 }).toBe(true);
    const message = await (await request.get(`http://127.0.0.1:54324/api/v1/message/${id}`)).json();
    const link = (message.HTML || message.Text).match(/https?:\/\/[^\s"<>]+\/auth\/v1\/verify[^\s"<>]*/)?.[0]?.replaceAll('&amp;', '&');
    if (!link) throw new Error('Local confirmation message has no verification link');
    const destination = new URL(link);
    if (!['127.0.0.1', 'localhost'].includes(destination.hostname)) throw new Error('Refusing nonlocal email link');
    return link as string;
  }

  async function signup(page: Page, email: string, password: string, locale = 'en') {
    await page.goto(`/${locale}/auth/signup`);
    await page.getByLabel(locale === 'en' ? 'Email address' : 'البريد الإلكتروني').fill(email);
    await page.getByLabel(locale === 'en' ? 'Password' : 'كلمة المرور', { exact: true }).fill(password);
    await page.getByRole('button', { name: locale === 'en' ? 'Create account' : 'إنشاء حساب', exact: true }).click();
    await expect(page.getByText(locale === 'en' ? /Check your inbox/ : /راجع بريدك/)).toBeVisible();
  }

  test('confirmation, private profile, RPC edits, conflict, signout and isolation', async ({ page, context, request, browser }, info) => {
    const suffix = `${Date.now()}${info.project.name === 'mobile' ? 'm' : 'd'}`;
    const email = `t03-${suffix}@example.test`;
    const password = 'Local-only-Padel-739!';
    const username = `p_${suffix}`;
    const anonymous = await page.goto('/en/account');
    expect(anonymous?.headers()['cache-control']).toContain('no-store');
    await expect(page).toHaveURL(/\/en\/auth\/signin$/);
    await expect(page).toHaveTitle('Sign in — Raketna');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    const signupLocale = info.project.name === 'mobile' ? 'ar' : 'en';
    await signup(page, email, password, signupLocale);
    const link = await confirmation(request, email);

    // Still unconfirmed: neither password login nor profile access is allowed.
    await page.goto('/en/auth/signin');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText('Confirm your email before signing in.', { exact: false })).toBeVisible();
    await page.goto(link);
    await expect(page).toHaveURL(new RegExp(`/${signupLocale}/account$`));
    await page.goto('/en/account');
    await expect(page.getByRole('heading', { name: 'Create profile' })).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'My profile', exact: true }),
    ).toBeVisible();
    await expect(page.locator('form.account-form').first().locator('input[type="checkbox"]')).toHaveCount(0);
    await page.getByLabel('Username', { exact: true }).fill(username);
    await page.getByLabel('Display name').fill('Synthetic T03 Player');
    await page.getByLabel('Governorate').selectOption('cairo');
    await save(page, 'Create profile');
    await expect(page).toHaveURL(/\/en\/account\/listings\?welcome=1$/);
    await expect(page.getByRole('status')).toContainText('Profile ready! Pick a category below to post your first ad.');
    await page.goto('/en/account');
    await expect(page.getByRole('heading', { name: 'My profile' })).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Synthetic T03 Player', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Private profile', { exact: false })).toBeVisible();
    await expect(page.getByText('0 likes', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Display name')).toHaveCount(0);

    const openProfileSettings = async (targetPage: Page) => {
      const summary = targetPage.locator('.profile-settings-summary');
      if ((await summary.getAttribute('open')) === null) {
        await summary.locator('.profile-settings-summary-head').click();
      }
    };

    await openProfileSettings(page);
    await expect(page.getByLabel('Username', { exact: true })).toHaveCount(0);
    await expect(page.locator('.profile-hub-row', { hasText: 'Username' }).getByText('Fixed', { exact: true })).toBeVisible();
    expect((await request.get(`/en/@${username}`)).status()).toBe(404);

    await page.locator('.profile-hub-row', { hasText: 'WhatsApp contact' }).getByRole('button').click();
    await page.getByRole('button', { name: /WhatsApp consent/i }).click();
    await expect(page.getByLabel(/I agree to let buyers/)).not.toBeChecked();

    await page.getByLabel('WhatsApp number (optional)').fill('not-a-number');
    await page.getByLabel(/I agree to let buyers/).check();
    await save(page, 'Save contact preferences');
    await expect(page.locator('.profile-inline-editor').getByRole('alert')).toContainText('Check the highlighted fields');
    await expect(page.getByLabel('WhatsApp number (optional)')).toHaveValue('not-a-number');
    await expect(page.getByLabel(/I agree to let buyers/)).toBeChecked();
    await page.getByLabel('WhatsApp number (optional)').fill('+201000000000');
    await save(page, 'Save contact preferences');
    await expect(page.getByRole('status')).toContainText('Saved successfully');
    // Sheet closes automatically on save.
    await expect(page.getByLabel('WhatsApp number (optional)')).toHaveCount(0);
    await expect(page.locator('.profile-hub-row', { hasText: 'WhatsApp contact' })).toContainText('Active');
    await page.reload();
    await openProfileSettings(page);
    await page.locator('.profile-hub-row', { hasText: 'WhatsApp contact' }).getByRole('button').click();
    await page.getByRole('button', { name: /WhatsApp consent/i }).click();
    await expect(page.getByLabel(/I agree to let buyers/)).toBeChecked();
    await page.locator('.profile-inline-editor').getByRole('button', { name: 'Cancel', exact: true }).click();

    await page.locator('.profile-hub-row', { hasText: 'About you' }).getByRole('button').click();
    await page.getByLabel('About you (optional)').fill('Unsaved biography remains across validation errors.');
    await save(page, 'Save profile details');
    await expect(page.getByRole('status')).toContainText('Saved successfully');

    const stale = await context.newPage();
    await stale.goto('/en/account');
    await openProfileSettings(stale);
    await stale.locator('.profile-hub-row', { hasText: 'Display name' }).getByRole('button').click();
    await stale.getByLabel('Display name').fill('Stale edit must remain');
    await page.locator('.profile-hub-row', { hasText: 'Display name' }).getByRole('button').click();
    await page.getByLabel('Display name').fill('Latest saved player');
    await save(page, 'Save profile details');
    await expect(page.getByRole('status')).toContainText('Saved successfully');
    await expect(
      page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Latest saved player', exact: true }),
    ).toBeVisible();
    await stale.getByRole('button', { name: 'Save profile details' }).click();
    await expect(stale.locator('.profile-inline-editor').getByRole('alert')).toContainText('profile changed in another session');
    await expect(stale.getByLabel('Display name')).toHaveValue('Stale edit must remain');
    await expect(stale.getByRole('button', { name: 'Save profile details' })).toBeDisabled();
    await stale.getByRole('link', { name: 'Reload saved profile' }).click();
    await expect(stale.locator('.profile-hub-name')).toHaveText('Latest saved player');
    await stale.close();

    await page.reload();
    await openProfileSettings(page);
    await page.locator('.profile-hub-row', { hasText: 'Public profile' }).getByRole('button').click();
    await page.getByLabel('Allow my seller profile to be public').check();
    await save(page, 'Save profile details');
    await expect(page.getByRole('status')).toContainText('Saved successfully');
    await page.reload();
    await openProfileSettings(page);
    await page.locator('.profile-hub-row', { hasText: 'Public profile' }).getByRole('button').click();
    await expect(page.getByLabel('Allow my seller profile to be public')).toBeChecked();
    await page.getByLabel('Allow my seller profile to be public').uncheck();
    await save(page, 'Save profile details');
    await expect(page.getByRole('status')).toContainText('Saved successfully');
    await page.locator('.profile-hub-row', { hasText: 'WhatsApp contact' }).getByRole('button').click();
    await page.getByRole('button', { name: /WhatsApp consent/i }).click();
    await page.getByLabel(/I agree to let buyers/).uncheck();
    await save(page, 'Save contact preferences');
    await expect(page.getByRole('status')).toContainText('Saved successfully');
    await page.reload();
    await openProfileSettings(page);
    await page.locator('.profile-hub-row', { hasText: 'Public profile' }).getByRole('button').click();
    await expect(page.getByLabel('Allow my seller profile to be public')).not.toBeChecked();
    await page.locator('.profile-inline-editor').getByRole('button', { name: 'Cancel', exact: true }).click();

    // A separate verified account gets its own empty profile, never this profile.
    const other = await browser.newContext({ baseURL: 'http://127.0.0.1:3100' });
    const otherPage = await other.newPage();
    await signup(otherPage, `t03-other-${suffix}@example.test`, password);
    await otherPage.goto(await confirmation(request, `t03-other-${suffix}@example.test`));
    await expect(otherPage.getByRole('heading', { name: 'Create profile' })).toBeVisible();
    await expect(otherPage.getByLabel('Display name')).toHaveValue('');
    await other.close();

    const privateResponse = await page.reload();
    expect(privateResponse?.headers()['cache-control']).toContain('no-store');
    await page.getByRole('link', { name: 'العربية' }).click();
    await expect(page).toHaveURL(/\/ar\/account$/);
    await expect(page).toHaveTitle('ملفي الشخصي — راكتنا');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('.profile-hub-name')).toHaveText('Latest saved player');
    await expect(
      page.getByRole('navigation', { name: 'القائمة الرئيسية' }).getByRole('link', { name: 'Latest saved player', exact: true }),
    ).toBeVisible();
    await page.locator('.profile-hub-rail .profile-hub-signout-btn').click();
    await expect(page).toHaveURL(/\/ar\/auth\/signin$/);
    await expect(
      page.getByRole('navigation', { name: 'القائمة الرئيسية' }).getByRole('link', { name: 'صفحتي', exact: true }),
    ).toBeVisible();
    await page.goto('/en/account');
    await expect(page).toHaveURL(/\/en\/auth\/signin$/);
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/account$/);
    await expect(page.locator('.profile-hub-name')).toHaveText('Latest saved player');
    const sessionCookies = (await context.cookies()).filter(cookie => /^sb-.*-auth-token(?:\.\d+)?$/.test(cookie.name));
    expect(sessionCookies.length).toBeGreaterThan(0);
    expect(sessionCookies.every(cookie => cookie.httpOnly && cookie.sameSite === 'Lax')).toBe(true);
    // Make the stored expiry stale while keeping the genuine refresh credential.
    // The proxy must renew it with Auth and persist the new session cookies.
    const serialized = sessionCookies.sort((a, b) => a.name.localeCompare(b.name)).map(cookie => cookie.value).join('');
    const session = JSON.parse(Buffer.from(serialized.replace(/^base64-/, ''), 'base64url').toString());
    session.expires_at = 1;
    const expired = `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`;
    const cookieName = sessionCookies[0].name.replace(/\.\d+$/, '');
    await context.clearCookies({ name: /^sb-.*-auth-token(?:\.\d+)?$/ });
    const chunks = expired.match(/.{1,3000}/g)!;
    await context.addCookies(chunks.map((value, index) => ({ ...sessionCookies[0], name: chunks.length === 1 ? cookieName : `${cookieName}.${index}`, value })));
    await page.reload();
    await expect(page.locator('.profile-hub-name')).toHaveText('Latest saved player');
    const renewed = (await context.cookies()).filter(cookie => /^sb-.*-auth-token(?:\.\d+)?$/.test(cookie.name)).sort((a,b)=>a.name.localeCompare(b.name)).map(cookie=>cookie.value).join('');
    expect(JSON.parse(Buffer.from(renewed.replace(/^base64-/, ''), 'base64url').toString()).expires_at).toBeGreaterThan(Date.now() / 1000);
    // Actual synchronous photo upload, durable attachment and metadata stripping.
    await page.goto('/en/account/photos');
    await page.getByRole('button', { name: 'Create photo draft' }).click();
    await expect(page).toHaveURL(/listing=/);
    const listingId = new URL(page.url()).searchParams.get('listing');
    expect(listingId).toBeTruthy();
    const source = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#245b38' } }).jpeg().withMetadata().toBuffer();
    await page.getByLabel('Choose equipment photo').setInputFiles({ name: 'equipment.jpg', mimeType: 'image/jpeg', buffer: source });
    await page.getByRole('button', { name: 'Upload photo', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Photo saved to your draft');
    await page.reload();
    const savedImage = page.locator('.photo-grid img');
    await expect(savedImage).toHaveCount(1);
    const imageUrl = (await savedImage.getAttribute('src'))!;
    const imageResponse = await page.request.get(imageUrl);
    expect(imageResponse.status()).toBe(200);
    expect(imageResponse.headers()['cache-control']).toContain('no-store');
    const metadata = await sharp(await imageResponse.body()).metadata();
    expect(metadata.format).toBe('webp');
    expect(metadata.exif).toBeUndefined();
    expect((await page.request.get(imageUrl, { headers: { Range: 'bytes=0-10' } })).status()).toBe(416);
    expect((await page.request.head(imageUrl)).status()).toBe(200);
    await page.getByRole('button', { name: 'Replace photo', exact: true }).click();
    await page.getByLabel('Choose equipment photo').setInputFiles({ name: 'fake.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not an image') });
    await page.getByRole('button', { name: 'Replace photo', exact: true }).last().click();
    await expect(page.getByRole('status')).toContainText('Use a valid, still');
    await expect(savedImage).toHaveAttribute('src', imageUrl);
    await page.getByLabel('Choose equipment photo').setInputFiles({ name: 'replacement.jpg', mimeType: 'image/jpeg', buffer: source });
    const replacementResponse = page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/photos'));
    await page.getByRole('button', { name: 'Replace photo', exact: true }).last().click();
    const replacementResult = await (await replacementResponse).json();
    await expect(page.getByRole('status')).toContainText('Photo saved to your draft');
    await expect(savedImage).not.toHaveAttribute('src', imageUrl);
    await expect(savedImage).toHaveCount(1);
    expect((await page.request.get(imageUrl)).status()).toBe(200); // Saved original retained privately.
    expect((await page.request.post(`/api/listings/${listingId}/photos`, { headers: { Origin: 'http://127.0.0.1:3100', 'X-Listing-Version': '1' }, data: source })).status()).toBe(409);
    const racingUploads = await Promise.all([0, 1].map(() => page.request.post(`/api/listings/${listingId}/photos`, { headers: { Origin: 'http://127.0.0.1:3100', 'X-Listing-Version': String(replacementResult.version) }, data: source })));
    expect(racingUploads.map(response => response.status()).sort()).toEqual([201, 409]);
    expect((await page.request.post(`/api/listings/${listingId}/photos`, { headers: { Origin: 'http://127.0.0.1:3100', 'X-Listing-Version': '1' }, data: Buffer.alloc(8 * 1024 * 1024 + 1) })).status()).toBe(413);
    const privateVisitor = await browser.newContext({ baseURL: 'http://127.0.0.1:3100' });
    expect((await privateVisitor.request.get(imageUrl)).status()).toBe(404);
    expect((await privateVisitor.request.post(`/api/listings/${listingId}/photos`, { headers: { Origin: 'http://127.0.0.1:3100', 'X-Listing-Version': '1' }, data: source })).status()).toBe(401);
    await privateVisitor.close();
    expect((await page.request.post(`/api/listings/${listingId}/photos`, { headers: { Origin: 'https://example.com', 'X-Listing-Version': '1' }, data: source })).status()).toBe(403);
    // Complete a real racket draft, enforce consent, submit and withdraw.
    await page.goto(`/en/account/photos?listing=${listingId}`);
    await page.getByLabel('Choose equipment photo').setInputFiles({ name: 'third.jpg', mimeType: 'image/jpeg', buffer: source });
    await page.getByRole('button', { name: 'Upload photo', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Photo saved');
    await page.getByRole('link', { name: 'Ad details', exact: true }).click();
    await expect(page).toHaveURL(/account\/listings\/[0-9a-f-]+$/);
    const editorUrl = page.url();
    await page.getByLabel('Ad title', { exact: true }).fill('Synthetic racket listing');
    await page.getByLabel('Brand', { exact: true }).selectOption('head');
    await page.getByLabel('Model', { exact: true }).fill('Test model');
    await page.getByLabel('Description', { exact: true }).fill('Synthetic equipment for local tests only.');
    await expect(page.locator('.editor-location-summary')).toContainText('Cairo');
    // Condition = New hides condition disclosure; switching to Used reveals unified disclosure box
    await page.locator('.segmented-pill', { has: page.locator('input[name="condition"][value="new"]') }).click();
    await expect(page.getByLabel('Condition details and wear')).toHaveCount(0);
    await page.locator('.segmented-pill', { has: page.locator('input[name="condition"][value="used"]') }).click();
    await page.getByLabel('Condition details and wear').fill('Light wear, no cracks or repairs');
    await expect(page.locator('input[name="offer_type"][value="sale"]')).toBeChecked();
    await page.getByLabel('Price in EGP').fill('2500');
    await page.locator('.editor-optional-specs > summary').click();
    await page.getByLabel('Model year', { exact: true }).fill('2026');
    await page.getByLabel('Weight (grams)', { exact: true }).fill('365');
    await page.getByLabel('Racket shape', { exact: true }).selectOption('teardrop');

    await expect(page.getByRole('button', { name: 'Submit for review', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Draft saved.');
    await page.reload();
    await expect(page.getByLabel('Ad title', { exact: true })).toHaveValue('Synthetic racket listing');
    await expect(page.getByLabel('Model year', { exact: true })).toHaveValue('2026');
    await expect(page.getByLabel('Weight (grams)', { exact: true })).toHaveValue('365');
    await expect(page.getByLabel('Racket shape', { exact: true })).toHaveValue('teardrop');

    // Optional values can be cleared and persisted, not coerced to zero.
    await page.getByLabel('Model year', { exact: true }).fill('');
    await page.getByLabel('Racket shape', { exact: true }).selectOption('');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Draft saved.');
    await page.reload();
    await expect(page.getByLabel('Model year', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('Weight (grams)', { exact: true })).toHaveValue('365');
    await expect(page.getByLabel('Racket shape', { exact: true })).toHaveValue('');

    // Re-enter valid year & shape, then bypass native HTML limits to verify server-side validation and retained input.
    await page.getByLabel('Model year', { exact: true }).fill('2026');
    await page.getByLabel('Racket shape', { exact: true }).selectOption('teardrop');
    await page.locator('form.account-form').evaluate((form: HTMLFormElement) => { form.noValidate = true; });
    await page.getByLabel('Weight (grams)', { exact: true }).fill('299');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('status')).not.toHaveText('Draft saved.');
    await expect(page.getByLabel('Weight (grams)', { exact: true })).toHaveValue('299');
    await expect(page.getByLabel('Model year', { exact: true })).toHaveValue('2026');

    await page.locator('form.account-form').evaluate((form: HTMLFormElement) => { form.noValidate = true; });
    await page.getByLabel('Weight (grams)', { exact: true }).fill('365');
    await page.getByLabel('Model year', { exact: true }).fill('2009');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('status')).not.toHaveText('Draft saved.');
    await expect(page.getByLabel('Model year', { exact: true })).toHaveValue('2009');

    await page.getByLabel('Model year', { exact: true }).fill('2026');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Draft saved.');

    if (info.project.name === 'desktop') {
      for (const locale of ['en', 'ar']) for (const theme of ['light', 'dark']) {
        await page.setViewportSize({ width: 390, height: 900 });
        await page.goto(editorUrl.replace('/en/', `/${locale}/`));
        await page.locator('.theme-switch input[value="' + theme + '"]').check();
        await expect(page.locator('input[name="racket_weight_grams"]')).toHaveValue('365');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        if (locale === 'ar' && theme === 'dark') {
          await page.locator('fieldset').last().screenshot({ path: '.cache/racket-specs-ar-dark.png' });
        }
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(editorUrl);
    }

    const staleListing = await context.newPage();
    await staleListing.goto(editorUrl);
    const editMainTitle = page.getByRole('button', { name: 'Edit', exact: true });
    if (await editMainTitle.isVisible()) await editMainTitle.click();
    await page.getByLabel('Ad title', { exact: true }).fill(`Latest racket title ${suffix}`);
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Draft saved.');
    const editStaleTitle = staleListing.getByRole('button', { name: 'Edit', exact: true });
    if (await editStaleTitle.isVisible()) await editStaleTitle.click();
    await staleListing.getByLabel('Ad title', { exact: true }).fill('Stale title stays here');
    await staleListing.getByLabel('Weight (grams)', { exact: true }).fill('380');
    await staleListing.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(staleListing.getByRole('status')).toContainText('changed elsewhere');
    await expect(staleListing.getByLabel('Ad title', { exact: true })).toHaveValue('Stale title stays here');
    await expect(staleListing.getByLabel('Weight (grams)', { exact: true })).toHaveValue('380');
    await staleListing.close();
    await page.getByRole('button', { name: 'Submit for review', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Submission needs');
    await page.goto('/en/account');
    await openProfileSettings(page);
    await page.locator('.profile-hub-row', { hasText: 'Public profile' }).getByRole('button').click();
    await page.getByLabel('Allow my seller profile to be public').check();
    await save(page, 'Save profile details');
    await page.locator('.profile-hub-row', { hasText: 'WhatsApp contact' }).getByRole('button').click();
    await page.getByRole('button', { name: /WhatsApp consent/i }).click();
    await page.getByLabel(/I agree to let buyers/).check();
    await save(page, 'Save contact preferences');
    await page.goto(editorUrl);
    await page.getByRole('button', { name: 'Submit for review', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Submitted.');
    await page.goto('/en/account/listings');
    await expect(
      page.getByRole('listitem').filter({ hasText: `Latest racket title ${suffix}` }).getByText('Waiting for approval', { exact: false }),
    ).toBeVisible();
    await page.getByRole('link', { name: `Latest racket title ${suffix}`, exact: true }).click();
    await expect(page.locator('.editor-status-pill')).toHaveText('Waiting for approval');
    await expect(page.getByLabel('Ad title', { exact: true })).toHaveCount(0);
    approveLocalListing(listingId!);
    const buyer = await browser.newContext({ baseURL: 'http://127.0.0.1:3100' });
    const buyerPage = await buyer.newPage();
    await buyerPage.goto(`/@${username}`);
    await expect(buyerPage).toHaveURL(new RegExp(`/en/@${username}$`));
    await expect(buyerPage.locator('.listing-card')).toHaveCount(1);
    await buyerPage.getByRole('button', { name: 'Show QR code', exact: true }).click();
    const qrImage = buyerPage.getByRole('img', { name: `QR code for @${username}`, exact: true });
    await expect(qrImage).toBeVisible();
    const downloadEvent = buyerPage.waitForEvent('download');
    await buyerPage.getByRole('link', { name: 'Download QR code', exact: true }).click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toBe(`raketna-${username}-qr.png`);
    const png = await readFile((await download.path())!);
    const decodedImage = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const code = jsQR(new Uint8ClampedArray(decodedImage.data), decodedImage.info.width, decodedImage.info.height);
    expect(code?.data).toMatch(/^http:\/\/127\.0\.0\.1:3100\/api\/profiles\/[a-f0-9-]{36}$/);
    const qrTarget = code!.data;
    const qrResponse = await buyer.request.get(qrTarget, { maxRedirects: 0 });
    expect(qrResponse.status()).toBe(302);
    expect(qrResponse.headers().location).toBe(`/@${username}`);
    expect(qrResponse.headers()['cache-control']).toContain('no-store');
    await buyerPage.getByRole('button', { name: 'Hide QR code', exact: true }).click();
    await expect(qrImage).toHaveCount(0);
    expect(await buyerPage.content()).not.toContain('+201000000000');
    await buyer.addCookies([{name:'NEXT_LOCALE', value:'ar', url:'http://127.0.0.1:3100'}]);
    await buyerPage.goto(qrTarget);
    await expect(buyerPage).toHaveURL(new RegExp(`/ar/@${username}$`));
    await expect(buyerPage.locator('html')).toHaveAttribute('dir','rtl');
    await expect(buyerPage.getByRole('button', { name: 'نسخ رابط الملف' })).toBeVisible();
    await buyerPage.goto(`/en?q=${encodeURIComponent(`Latest racket title ${suffix}`)}&category=rackets&governorate=cairo&brand=head&condition=used&offer=sale&min=2000&max=3000&sort=low`);
    await expect(buyerPage.locator('.listing-card')).toHaveCount(1);
    const publicImage = buyerPage.locator('.listing-card img');
    await expect.poll(() => publicImage.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await buyerPage.getByRole('heading', { name: `Latest racket title ${suffix}` }).getByRole('link').click();
    await expect(buyerPage.getByRole('heading', { level: 1 })).toHaveText(`Latest racket title ${suffix}`);
    await expect(buyerPage.getByRole('heading', { name: 'Model year', exact: true })).toBeVisible();
    await expect(buyerPage.getByText('2026', { exact: true })).toBeVisible();
    await expect(buyerPage.getByRole('heading', { name: 'Weight (grams)', exact: true })).toBeVisible();
    await expect(buyerPage.getByText('365', { exact: true })).toBeVisible();
    await expect(buyerPage.getByRole('heading', { name: 'Racket shape', exact: true })).toBeVisible();
    await expect(buyerPage.getByText('Teardrop', { exact: true })).toBeVisible();
    await expect(buyerPage.getByText('Light wear', { exact: true })).toBeVisible();
    expect(await buyerPage.content()).not.toContain('+201000000000');
    const contact = await buyer.request.get(`/api/contact/${listingId}?locale=en&next=https://example.com`, { maxRedirects: 0 });
    expect(contact.status()).toBe(302);
    expect(contact.headers()['cache-control']).toContain('no-store');
    const destination = new URL(contact.headers().location);
    expect(destination.origin).toBe('https://wa.me');
    expect(destination.pathname).toBe('/201000000000');
    expect(destination.searchParams.get('text')).toContain(`/en/equipment/${listingId}`);
    await buyerPage.goto(`/ar/equipment/${listingId}`);
    await expect(buyerPage.getByRole('heading', { name: 'سنة الموديل', exact: true })).toBeVisible();
    await expect(buyerPage.getByRole('heading', { name: 'الوزن (جرام)', exact: true })).toBeVisible();
    await expect(buyerPage.getByRole('heading', { name: 'شكل الراكت', exact: true })).toBeVisible();
    await expect(buyerPage.getByText('دمعة', { exact: true })).toBeVisible();
    await expect(buyerPage.getByRole('link', { name: 'تواصل عبر واتساب' })).toBeVisible();
    await page.reload();
    const staleStatus = await page.context().newPage();
    await staleStatus.goto(`/en/account/listings/${listingId}`);
    await expect(page.getByRole('button', { name: 'Mark as traded', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Mark as sold', exact: true }).click();
    await expect(page.locator('.editor-status-pill')).toHaveText('Sold');
    await buyerPage.goto(`/en/@${username}`);
    await expect(buyerPage.locator('.listing-card')).toHaveCount(0);
    await staleStatus.getByRole('button', { name: 'Archive ad', exact: true }).click();
    await expect(staleStatus.getByRole('status')).toContainText('changed elsewhere');
    await staleStatus.close();
    expect((await buyer.request.get(`/api/contact/${listingId}`, { maxRedirects: 0 })).status()).toBe(404);
    await buyerPage.goto(`/en/equipment/${listingId}`);
    await expect(buyerPage.getByRole('link', { name: 'Contact on WhatsApp' })).toHaveCount(0);
    await expect(buyerPage.locator('.condition')).toContainText('Sold');
    await buyerPage.goto(`/en?q=${encodeURIComponent(`Latest racket title ${suffix}`)}`);
    await expect(buyerPage.locator('.listing-card')).toHaveCount(0);
    await page.getByRole('button', { name: 'Repost for approval', exact: true }).click();
    await expect(page.locator('.editor-status-pill')).toHaveText('Waiting for approval');
    expect((await buyer.request.get(`/en/equipment/${listingId}`)).status()).toBe(404);
    await expect(page.getByRole('button', { name: 'Withdraw to edit', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Delete ad', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.locator('.editor-status-pill')).toHaveText('Waiting for approval');
    await page.getByRole('button', { name: 'Delete ad', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm delete', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/account\/listings\?deleted=1$/);
    await expect(page.locator('.seller-feedback-banner[role="status"]')).toContainText('Ad deleted.');
    expect((await buyer.request.get(`/api/contact/${listingId}`, { maxRedirects: 0 })).status()).toBe(404);
    expect((await buyer.request.get(`/en/equipment/${listingId}`)).status()).toBe(404);
    await buyer.close();
    await page.getByRole('button', { name: 'Create balls ad', exact: true }).click();
    await expect(page.getByLabel('Ball quantity and packaging')).toBeVisible();
    await expect(page.getByLabel('Racket damage or repairs')).toHaveCount(0);
    await expect(page.locator('[name="racket_year"], [name="racket_weight_grams"], [name="racket_shape"]')).toHaveCount(0);
    await page.getByLabel('Ad title', { exact: true }).fill('Synthetic balls');
    await page.getByLabel('Ball quantity and packaging').fill('Three sealed balls');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Draft saved.');
    await page.getByRole('button', { name: 'Submit for review', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Submission needs');
    await page.reload();
    await expect(page.getByLabel('Ball quantity and packaging')).toHaveValue('Three sealed balls');
    for (const [category, ariaName] of [
      ['shoes', 'Create padel shoes ad'],
      ['accessories', 'Create accessories ad'],
    ] as const) {
      await page.goto('/en/account/listings');
      await page.getByRole('button', { name: ariaName, exact: true }).click();
      await page.getByLabel('Ad title', { exact: true }).fill(`Synthetic ${category} ${suffix}`);
      await expect(page.locator('input[name="offer_type"]')).toHaveCount(0);
      await expect(page.getByLabel('Ball quantity and packaging')).toHaveCount(0);
      if (category === 'shoes') await page.getByLabel('Shoe size (EU)', { exact: false }).fill('42.5');
      else await expect(page.locator('input[name="shoe_size_eu"]')).toHaveCount(0);
      await expect(page.locator('[name="racket_year"], [name="racket_weight_grams"], [name="racket_shape"]')).toHaveCount(0);
      await page.getByRole('button', { name: 'Save draft', exact: true }).click();
      await expect(page.getByRole('status')).toContainText('Draft saved');
      await page.reload();
      await expect(page.getByLabel('Ad title', { exact: true })).toHaveValue(`Synthetic ${category} ${suffix}`);
      if (category === 'shoes') await expect(page.locator('input[name="shoe_size_eu"]')).toHaveValue('42.5');
    }
    const listingVisitor = await browser.newContext({ baseURL: 'http://127.0.0.1:3100' });
    const visitorPage = await listingVisitor.newPage();
    await visitorPage.goto(editorUrl);
    await expect(visitorPage).toHaveURL(/auth\/signin/);
    await listingVisitor.close();
    await page.goto('/en/account');
    const forged = await browser.newContext({ baseURL: 'http://127.0.0.1:3100' });
    await forged.addCookies(sessionCookies.map(cookie => ({ ...cookie, value: 'base64-invalid-session' })));
    const forgedPage = await forged.newPage();
    await forgedPage.goto('/en/account');
    await expect(forgedPage).toHaveURL(/\/en\/auth\/signin$/);
    await forged.close();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/auth\/signin$/);
    // Confirmation is one-time; no arbitrary next URL may influence the callback.
    await page.goto('/en/auth/callback?code=invalid&next=https://example.com');
    await expect(page).toHaveURL(/127\.0\.0\.1:3100\/en\/auth\/signin\?error=confirmation$/);
    await expect(page.locator('main').getByRole('alert')).toContainText('confirmation link');

    // Password recovery end-to-end via local Mailpit: unknown email, valid reset, reuse rejection, old vs new password, profile preserved.
    // Google OAuth is disabled in local Supabase, so the nonfunctional Continue with Google button stays hidden.
    await page.goto('/en/auth/signin');
    await expect(page.getByRole('button', { name: 'Continue with Google', exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: 'Forgot password?', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/auth\/forgot-password$/);

    // Unknown email returns the exact same generic confirmation without leaking account existence.
    await page.getByLabel('Email address').fill(`nonexistent-${suffix}@example.test`);
    await page.getByRole('button', { name: 'Send reset link', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('If an account exists');

    // Known verified account requests password reset.
    const beforeMessages = (await (await request.get('http://127.0.0.1:54324/api/v1/messages')).json()).messages ?? [];
    const seenIds = new Set<string>(beforeMessages.map((m: { ID: string }) => m.ID));
    await page.getByLabel('Email address').fill(email);
    await page.getByRole('button', { name: 'Send reset link', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('If an account exists');

    let recoveryMsgId: string | undefined;
    await expect.poll(async () => {
      const body = await (await request.get('http://127.0.0.1:54324/api/v1/messages')).json();
      recoveryMsgId = body.messages?.find(
        (m: { ID: string; To: { Address: string }[] }) =>
          !seenIds.has(m.ID) && m.To.some((to) => to.Address === email),
      )?.ID;
      return !!recoveryMsgId;
    }, { timeout: 20_000 }).toBe(true);
    const recoveryMsg = await (await request.get(`http://127.0.0.1:54324/api/v1/message/${recoveryMsgId}`)).json();
    const recoveryLink = (recoveryMsg.HTML || recoveryMsg.Text)
      .match(/https?:\/\/[^\s"<>]+\/auth\/v1\/verify[^\s"<>]*/)?.[0]
      ?.replaceAll('&amp;', '&');
    if (!recoveryLink) throw new Error('Local recovery message has no verification link');

    await page.goto(recoveryLink);
    await expect(page).toHaveURL(/\/en\/auth\/reset-password$/);

    // Mid-recovery session cannot access account pages, private photos, or photo upload APIs.
    await page.goto('/en/account');
    await expect(page).toHaveURL(/\/en\/auth\/signin$/);
    await page.goto('/en/account/listings');
    await expect(page).toHaveURL(/\/en\/auth\/signin$/);
    expect((await page.request.get(imageUrl)).status()).toBe(404);
    expect(
      (
        await page.request.post(`/api/listings/${listingId}/photos`, {
          headers: { Origin: 'http://127.0.0.1:3100', 'X-Listing-Version': '1' },
          data: source,
        })
      ).status(),
    ).toBe(401);

    // Simulating cookie expiry/removal and token refresh keeps the recovery boundary intact.
    const recCookies = (await context.cookies()).filter((c) => /^sb-.*-auth-token(?:\.\d+)?$/.test(c.name));
    await context.clearCookies();
    if (recCookies.length > 0) {
      const recSerialized = recCookies.sort((a, b) => a.name.localeCompare(b.name)).map((c) => c.value).join('');
      const recSession = JSON.parse(Buffer.from(recSerialized.replace(/^base64-/, ''), 'base64url').toString());
      recSession.expires_at = 1;
      const recExpired = `base64-${Buffer.from(JSON.stringify(recSession)).toString('base64url')}`;
      const recBaseName = recCookies[0].name.replace(/\.\d+$/, '');
      const recChunks = recExpired.match(/.{1,3000}/g)!;
      await context.addCookies(
        recChunks.map((value, index) => ({
          ...recCookies[0],
          name: recChunks.length === 1 ? recBaseName : `${recBaseName}.${index}`,
          value,
        })),
      );
    }
    await page.goto('/en/account');
    await expect(page).toHaveURL(/\/en\/auth\/signin$/);
    expect((await page.request.get(imageUrl)).status()).toBe(404);
    expect(
      (
        await page.request.post(`/api/listings/${listingId}/photos`, {
          headers: { Origin: 'http://127.0.0.1:3100', 'X-Listing-Version': '1' },
          data: source,
        })
      ).status(),
    ).toBe(401);
    await page.goto('/en/auth/reset-password');

    // Mismatched password confirmation is rejected safely.
    const nextPassword = 'Reset-Local-Padel-942!';
    await page.getByLabel('New password', { exact: true }).fill(nextPassword);
    await page.getByLabel('Confirm new password', { exact: true }).fill('Different-Padel-942!');
    await page.getByRole('button', { name: 'Update password', exact: true }).click();
    await expect(
      page.getByText('The passwords do not match. Enter the same new password in both fields.'),
    ).toBeVisible();

    // Valid password reset signs out globally and redirects to sign-in with confirmation banner.
    await page.getByLabel('New password', { exact: true }).fill(nextPassword);
    await page.getByLabel('Confirm new password', { exact: true }).fill(nextPassword);
    await page.getByRole('button', { name: 'Update password', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/auth\/signin\?reset=1$/);
    await expect(page.getByRole('status')).toContainText('Your password has been updated');

    // Reusing the same recovery link fails safely (browser preserves GoTrue's #error fragment across redirect).
    await page.goto(recoveryLink);
    await expect(page).toHaveURL(/\/en\/auth\/reset-password\?error=invalid(?:#.*)?$/);
    await expect(page.locator('input[type="password"]')).toHaveCount(0);

    // Old password no longer works; new password signs in and preserves existing seller profile.
    await page.goto('/en/auth/signin');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText('Sign-in failed', { exact: false })).toBeVisible();

    await page.getByLabel('Password', { exact: true }).fill(nextPassword);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/account$/);
    await expect(page.locator('.profile-hub-name')).toHaveText('Latest saved player');

    // Authenticated account deletion request: lives under Privacy & Account tab (and auto-selects on #account-deletion).
    await page.getByRole('tab', { name: 'Privacy & Account', exact: true }).click();
    const deletionSection = page.locator('#account-deletion');
    await expect(deletionSection).toBeVisible();
    const deletionTrigger = deletionSection.getByRole('button', { name: /Delete account/i });
    await expect(deletionTrigger).toHaveAttribute('aria-expanded', 'false');
    await expect(deletionSection.getByLabel(/Reason for leaving/i)).toHaveCount(0);
    await deletionTrigger.click();
    await expect(deletionTrigger).toHaveAttribute('aria-expanded', 'true');
    const submitDeletion = deletionSection.getByRole('button', { name: 'Request account deletion', exact: true });
    await expect(submitDeletion).toBeDisabled();
    await deletionSection.getByLabel(/Reason for leaving/i).fill('Finished testing local pilot account');
    await deletionSection.getByLabel(/I understand my public profile/i).check();
    await expect(submitDeletion).toBeEnabled();
    await submitDeletion.click();
    await expect(deletionSection.getByRole('status')).toContainText('Account deletion request received');
    await expect(page.locator('.seller-profile-page input:not([type="hidden"]), .seller-profile-page textarea')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#account-deletion').getByRole('status')).toContainText('Account deletion request received');
    await expect(page.locator('.seller-profile-page input:not([type="hidden"]), .seller-profile-page textarea')).toHaveCount(0);
    for (const locale of ['en', 'ar']) {
      await page.goto(`/${locale}/account`);
      for (const theme of ['light', 'dark']) {
        await page.locator('.theme-switch input[value="' + theme + '"]').check();
        await expect(page.locator('#account-deletion').getByRole('status')).toBeVisible();
        await expect(page.locator('.seller-profile-page input:not([type="hidden"]), .seller-profile-page textarea')).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        if (locale === 'ar' && theme === 'dark') {
          await page.screenshot({ path: info.outputPath('pending-deletion-ar-dark.png'), fullPage: true });
        }
      }
    }
    // Direct navigation remains readable, with every mutation control unavailable.
    for (const locale of ['en', 'ar']) {
      await page.goto(`/${locale}/account/listings`);
      await expect(page.locator('.seller-feedback-banner a[href$="/account#account-deletion"]')).toBeVisible();
      await expect(page.locator('.seller-create-card')).toHaveCount(0);
      await expect(page.locator('.seller-listing-actions button:enabled')).toHaveCount(0);
      await page.goto(`/${locale}/account/listings/${listingId}`);
      await expect(page.locator('.seller-feedback-banner a[href$="/account#account-deletion"]')).toBeVisible();
      await expect(page.locator('.editor-page fieldset[disabled]')).toBeVisible();
      if (locale === 'ar') await page.screenshot({ path: info.outputPath('pending-editor-ar-dark.png'), fullPage: true });
      await expect(page.locator('.editor-page input:enabled:not([type="hidden"]), .editor-page select:enabled, .editor-page textarea:enabled, .editor-page button:enabled')).toHaveCount(0);
      await page.goto(`/${locale}/account/photos?listing=${listingId}`);
      await expect(page.locator('.seller-feedback-banner a[href$="/account#account-deletion"]')).toBeVisible();
      await expect(page.locator('input[type="file"]')).toHaveCount(0);
      await expect(page.locator('.photo-draft-controls form[action]')).toHaveCount(0);
      await expect(page.locator('.photo-manager-page img')).not.toHaveCount(0);
      if (locale === 'ar') await page.screenshot({ path: info.outputPath('pending-photos-ar-dark.png'), fullPage: true });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await page.goto('/en/account');
    expect((await request.get(`/en/@${username}`)).status()).toBe(404);
    expect((await request.get(qrTarget, { maxRedirects: 0 })).status()).toBe(404);
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/en(?:\/auth\/signin)?$/);
  });

  test('pending deletion hides profile creation for accounts without a profile', async ({ page, request }, info) => {
    const email = `delete-empty-${Date.now()}-${info.project.name}@example.test`;
    await signup(page, email, 'Local-only-Padel-739!');
    await page.goto(await confirmation(request, email));
    await expect(page.getByRole('heading', { name: 'Create profile', exact: true })).toBeVisible();
    const deletionSection = page.locator('#account-deletion');
    const deletionTrigger = deletionSection.getByRole('button', { name: /Delete account/i });
    await expect(deletionTrigger).toHaveAttribute('aria-expanded', 'false');
    await deletionTrigger.click();
    const submitDeletion = deletionSection.getByRole('button', { name: 'Request account deletion', exact: true });
    await expect(submitDeletion).toBeDisabled();
    await deletionSection.getByLabel(/I understand my public profile/i).check();
    await expect(submitDeletion).toBeEnabled();
    await submitDeletion.click();
    await expect(deletionSection.getByRole('status')).toContainText('Account deletion request received');
    await expect(page.locator('.seller-profile-page input:not([type="hidden"]), .seller-profile-page textarea')).toHaveCount(0);
    await page.reload();
    await expect(deletionSection.getByRole('status')).toContainText('Account deletion request received');
    await expect(page.locator('.seller-profile-page input:not([type="hidden"]), .seller-profile-page textarea')).toHaveCount(0);
    await page.goto('/en/account/listings');
    await expect(page.locator('.seller-feedback-banner a[href$="/account#account-deletion"]')).toBeVisible();
    await expect(page.locator('.seller-create-card')).toHaveCount(0);
    await expect(page.locator('.seller-profile-needed')).toHaveCount(0);
    await page.goto('/en/account/photos');
    await expect(page.locator('.seller-feedback-banner a[href$="/account#account-deletion"]')).toBeVisible();
    await expect(page.locator('.photo-draft-controls form[action]')).toHaveCount(0);
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await page.goto('/en/account');
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/en(?:\/auth\/signin)?$/);
  });
});


