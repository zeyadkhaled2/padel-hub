import { localMailpitUrl, localFixtureAppOrigin, localFixtureQrUrl, setFixtureTheme } from './fixture-env';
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

  async function confirmation(request: APIRequestContext, email: string, exclude?: string[]) {
    let id: string | undefined;
    await expect.poll(async () => {
      const response = await request.get(localMailpitUrl('/api/v1/messages'));
      const body = await response.json();
      id = body.messages?.find((message: { ID: string; To: { Address: string }[] }) => !exclude?.includes(message.ID) && message.To.some(to => to.Address === email))?.ID;
      return !!id;
    }, { timeout: 20_000 }).toBe(true);
    const message = await (await request.get(localMailpitUrl(`/api/v1/message/${id}`))).json();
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
    const mobile = info.project.name === 'mobile';
    async function expectAccountNavigation(locale: 'en' | 'ar' = 'en', signedIn = true) {
      const container = mobile
        ? page.getByRole('navigation', { name: locale === 'ar' ? 'التنقل السريع' : 'Mobile navigation' })
        : page.locator('.site-header .header-actions');
      const label = signedIn
        ? locale === 'ar'
          ? 'صفحتي'
          : mobile
            ? 'Profile'
            : 'My profile'
        : locale === 'ar'
          ? 'تسجيل الدخول'
          : 'Sign in';
      const account = container.getByRole('link', { name: label, exact: true });
      await expect(account).toBeVisible();
      await expect(account).toHaveAttribute('href', `/${locale}/${signedIn ? 'account' : 'auth/signin'}`);
    }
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
    await expectAccountNavigation('en');
    const onboarding = page.getByRole('main').locator('.profile-create-layout form.account-form');
    await expect(onboarding).toContainText('Your profile starts private');
    const contactConsent = onboarding.locator('input[type="checkbox"][name="public_contact_consent"]');
    await expect(contactConsent).toBeVisible();
    await expect(contactConsent).not.toBeChecked();
    await page.getByLabel('Username', { exact: true }).fill(username);
    await page.getByLabel('Display name').fill('Synthetic T03 Player');
    await page.getByLabel('Governorate').selectOption('cairo');
    await save(page, 'Create profile');
    await expect(page).toHaveURL(/\/en\/account\/listings\?welcome=1$/);
    await expect(page.getByRole('status')).toContainText('Profile ready! Pick a category below to post your first ad.');
    await page.goto('/en/account');
    await expect(page.getByRole('main').getByRole('heading', { name: 'Your profile', exact: true })).toBeVisible();
    await expect(page.locator('main .profile-settings-summary')).toHaveCount(1);
    await expectAccountNavigation('en');
    await expect(page.locator('.profile-hub-identity').getByText('Private profile', { exact: true })).toBeVisible();
    await expect(page.locator('.profile-hub-identity .profile-hub-likes')).toHaveText('0 likes');
    // The collapsed settings row has an accessible edit button, not an open form.
    await expect(page.locator('.profile-settings-summary')).not.toHaveAttribute('open');
    await expect(page.getByRole('textbox', { name: 'Display name', exact: true })).toHaveCount(0);

    const openProfileSettings = async (targetPage: Page) => {
      const summary = targetPage.locator('main .profile-settings-summary:visible');
      await expect(summary).toHaveCount(1);
      if ((await summary.getAttribute('open')) === null) {
        await summary.locator('.profile-settings-summary-head').click();
      }
    };

    await openProfileSettings(page);
    await expect(page.getByRole('textbox', { name: 'Username', exact: true })).toHaveCount(0);
    await expect(page.locator('.profile-hub-row', { hasText: 'Display name' }).getByRole('button')).toBeVisible();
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
    await expect(page.getByRole('status').filter({ hasText: 'Saved successfully.' })).toBeVisible();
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
    await expect(page.getByRole('status').filter({ hasText: 'Saved successfully.' })).toBeVisible();

    const stale = await context.newPage();
    await stale.goto('/en/account');
    await openProfileSettings(stale);
    await stale.locator('.profile-hub-row', { hasText: 'Display name' }).getByRole('button').click();
    await stale.getByLabel('Display name').fill('Stale edit must remain');
    await page.locator('.profile-hub-row', { hasText: 'Display name' }).getByRole('button').click();
    await page.getByLabel('Display name').fill('Latest saved player');
    await save(page, 'Save profile details');
    await expect(page.getByRole('status').filter({ hasText: 'Saved successfully.' })).toBeVisible();
    await expectAccountNavigation('en');
    await stale.getByRole('button', { name: 'Save profile details' }).click();
    await expect(stale.locator('.profile-inline-editor').getByRole('alert')).toContainText('profile changed in another session');
    await expect(stale.getByLabel('Display name')).toHaveValue('Stale edit must remain');
    await expect(stale.getByRole('button', { name: 'Save profile details' })).toBeDisabled();
    await stale.getByRole('link', { name: 'Reload saved profile' }).click();
    await expect(stale.locator('main .profile-hub-name:visible')).toHaveCount(1);
    await expect(stale.locator('main .profile-hub-name:visible')).toHaveText('Latest saved player');
    await stale.close();

    await page.reload();
    await openProfileSettings(page);
    await page.locator('.profile-hub-row', { hasText: 'Public profile' }).getByRole('button').click();
    await page.getByLabel('Allow my seller profile to be public').check();
    await save(page, 'Save profile details');
    await expect(page.getByRole('status').filter({ hasText: 'Saved successfully.' })).toBeVisible();
    await page.reload();
    await openProfileSettings(page);
    await page.locator('.profile-hub-row', { hasText: 'Public profile' }).getByRole('button').click();
    await expect(page.getByLabel('Allow my seller profile to be public')).toBeChecked();
    await page.getByLabel('Allow my seller profile to be public').uncheck();
    await save(page, 'Save profile details');
    await expect(page.getByRole('status').filter({ hasText: 'Saved successfully.' })).toBeVisible();
    await page.locator('.profile-hub-row', { hasText: 'WhatsApp contact' }).getByRole('button').click();
    await page.getByRole('button', { name: /WhatsApp consent/i }).click();
    await page.getByLabel(/I agree to let buyers/).uncheck();
    await save(page, 'Save contact preferences');
    await expect(page.getByRole('status').filter({ hasText: 'Saved successfully.' })).toBeVisible();
    await page.reload();
    await openProfileSettings(page);
    await page.locator('.profile-hub-row', { hasText: 'Public profile' }).getByRole('button').click();
    await expect(page.getByLabel('Allow my seller profile to be public')).not.toBeChecked();
    await page.locator('.profile-inline-editor').getByRole('button', { name: 'Cancel', exact: true }).click();

    // A separate verified account gets its own empty profile, never this profile.
    const other = await browser.newContext({ baseURL: localFixtureAppOrigin() });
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
    await expect(page.locator('main .profile-hub-name:visible')).toHaveCount(1);
    await expect(page.locator('main .profile-hub-name:visible')).toHaveText('Latest saved player');
    await expectAccountNavigation('ar');
    await page.getByRole('main').getByRole('button', { name: 'تسجيل الخروج', exact: true }).click();
    await expect(page).toHaveURL(/\/ar\/auth\/signin$/);
    if (mobile) {
      await expect(page.getByRole('navigation', { name: 'التنقل السريع' })).toHaveCount(0);
      await page.goto('/ar');
    }
    await expectAccountNavigation('ar', false);
    await page.goto('/en/account');
    await expect(page).toHaveURL(/\/en\/auth\/signin$/);
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/account$/);
    await expect(page.locator('main .profile-hub-name:visible')).toHaveCount(1);
    await expect(page.locator('main .profile-hub-name:visible')).toHaveText('Latest saved player');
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
    await expect(page.locator('main .profile-hub-name:visible')).toHaveCount(1);
    await expect(page.locator('main .profile-hub-name:visible')).toHaveText('Latest saved player');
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
    expect((await page.request.post(`/api/listings/${listingId}/photos`, { headers: { Origin: localFixtureAppOrigin(), 'X-Listing-Version': '1' }, data: source })).status()).toBe(409);
    const racingUploads = await Promise.all([0, 1].map(() => page.request.post(`/api/listings/${listingId}/photos`, { headers: { Origin: localFixtureAppOrigin(), 'X-Listing-Version': String(replacementResult.version) }, data: source })));
    expect(racingUploads.map(response => response.status()).sort()).toEqual([201, 409]);
    expect((await page.request.post(`/api/listings/${listingId}/photos`, { headers: { Origin: localFixtureAppOrigin(), 'X-Listing-Version': '1' }, data: Buffer.alloc(8 * 1024 * 1024 + 1) })).status()).toBe(413);
    const privateVisitor = await browser.newContext({ baseURL: localFixtureAppOrigin() });
    expect((await privateVisitor.request.get(imageUrl)).status()).toBe(404);
    expect((await privateVisitor.request.post(`/api/listings/${listingId}/photos`, { headers: { Origin: localFixtureAppOrigin(), 'X-Listing-Version': '1' }, data: source })).status()).toBe(401);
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
    const openEditorReview = async (targetPage: Page) => {
      const offer = targetPage.locator('#editor-section-pricing:visible');
      const reviewTab = targetPage.getByRole('tab', { name: 'Price, location & review' });
      const nextStep = targetPage.locator('.editor-island-actions').getByRole('button', { name: 'Continue', exact: true });
      await expect(targetPage.locator('#editor-section-details, #editor-section-pricing').first()).toBeAttached();
      await expect(reviewTab.or(nextStep).or(offer).first()).toBeVisible();
      if (!(await offer.isVisible())) {
        const control = (await reviewTab.isVisible()) ? reviewTab : nextStep;
        await control.click();
      }
      await expect(offer).toBeVisible();
      const submit = targetPage.locator('button[value="submit"]:visible').first();
      await expect(submit).toBeVisible();
      return submit;
    };
    const openOptionalSpecs = async (targetPage: Page) => {
      const specs = targetPage.locator('main .editor-optional-specs:visible').first();
      if ((await specs.getAttribute('open')) === null) {
        await specs.locator('> summary').click();
      }
      await expect(specs).toHaveAttribute('open', '');
      return specs;
    };
    const saveDraftAtReview = async (targetPage: Page) => {
      await openEditorReview(targetPage);
      await targetPage.locator('button[value="save"]:visible').first().click();
    };
    const reviewControlFor = async (targetPage: Page) => {
      const reviewTab = targetPage.getByRole('tab', { name: 'Price, location & review' });
      return (await reviewTab.isVisible())
        ? reviewTab
        : targetPage.locator('.editor-island-actions').getByRole('button', { name: 'Continue', exact: true });
    };
    const backToDetailsStep = async (targetPage: Page) => {
      const detailsPanel = targetPage.locator('#editor-section-details:visible');
      if (await detailsPanel.isVisible()) return;
      const detailsTab = targetPage.getByRole('tab', { name: 'Photos & equipment details' });
      const backBtn = targetPage.getByRole('button', { name: 'Photos & equipment details' }).first();
      if (await detailsTab.isVisible()) {
        await detailsTab.click();
      } else {
        await backBtn.click();
      }
      await expect(detailsPanel).toBeVisible();
    };

    const editInitialTitle = page.getByRole('button', { name: 'Edit', exact: true });
    if (await editInitialTitle.isVisible()) await editInitialTitle.click();
    await page.getByLabel('Ad title', { exact: true }).fill('Synthetic racket listing');
    await page.getByLabel('Brand', { exact: true }).selectOption('head');
    await page.getByLabel('Model', { exact: true }).fill('Test model');
    // Condition = New hides condition disclosure; switching to Used reveals unified disclosure box
    await page.locator('.segmented-pill', { has: page.locator('input[name="condition"][value="new"]') }).click();
    await expect(page.getByLabel('Condition details and wear')).toHaveCount(0);
    await page.locator('.segmented-pill', { has: page.locator('input[name="condition"][value="used"]') }).click();
    await page.getByLabel('Condition details and wear').fill('Light wear, no cracks or repairs');
    const specs = await openOptionalSpecs(page);
    await specs.locator('textarea[name="description"]').fill('Synthetic equipment for local tests only.');
    await page.getByLabel('Model year', { exact: true }).fill('2026');
    await page.getByLabel('Weight (grams)', { exact: true }).fill('365');
    await page.getByLabel('Racket shape', { exact: true }).selectOption('teardrop');

    const submitBtn = await openEditorReview(page);
    const offer = page.locator('#editor-section-pricing:visible');
    await expect(offer.locator('.editor-location-summary')).toContainText('Cairo');
    await expect(offer.locator('input[name="offer_type"][value="sale"]')).toBeChecked();
    await offer.getByLabel('Price in EGP').fill('2500');
    await expect(submitBtn).toBeEnabled();
    await page.locator('button[value="save"]:visible').first().click();
    await expect(page.getByRole('status').filter({ hasText: 'Draft saved.' }).first()).toBeVisible();
    await page.reload();
    await expect(page.getByRole('main').getByLabel('Ad title', { exact: true })).toHaveValue('Synthetic racket listing');
    await openOptionalSpecs(page);
    await expect(page.getByRole('main').getByLabel('Model year', { exact: true })).toHaveValue('2026');
    await expect(page.getByRole('main').getByLabel('Weight (grams)', { exact: true })).toHaveValue('365');
    await expect(page.getByRole('main').getByLabel('Racket shape', { exact: true })).toHaveValue('teardrop');

    // Optional values can be cleared and persisted, not coerced to zero.
    await page.getByRole('main').getByLabel('Model year', { exact: true }).fill('');
    await page.getByRole('main').getByLabel('Racket shape', { exact: true }).selectOption('');
    await saveDraftAtReview(page);
    await expect(page.getByRole('status').filter({ hasText: 'Draft saved.' }).first()).toBeVisible();
    await page.reload();
    await expect(page.getByRole('main').getByLabel('Ad title', { exact: true })).toHaveValue('Synthetic racket listing');
    await openOptionalSpecs(page);
    await expect(page.getByRole('main').getByLabel('Model year', { exact: true })).toHaveValue('');
    await expect(page.getByRole('main').getByLabel('Weight (grams)', { exact: true })).toHaveValue('365');
    await expect(page.getByRole('main').getByLabel('Racket shape', { exact: true })).toHaveValue('');

    // Re-enter valid year & shape, then verify numeric constraints and retained input.
    const mainArea = page.getByRole('main');
    await mainArea.getByLabel('Model year', { exact: true }).fill('2026');
    await mainArea.getByLabel('Racket shape', { exact: true }).selectOption('teardrop');
    const weightInput = mainArea.getByLabel('Weight (grams)', { exact: true });
    await weightInput.fill('299');
    expect(await weightInput.evaluate((input: HTMLInputElement) => input.validity.rangeUnderflow)).toBe(true);
    await expect(weightInput).toHaveValue('299');
    await expect(mainArea.getByLabel('Model year', { exact: true })).toHaveValue('2026');

    await weightInput.fill('365');
    const yearInput = mainArea.getByLabel('Model year', { exact: true });
    await yearInput.fill('2009');
    expect(await yearInput.evaluate((input: HTMLInputElement) => input.validity.rangeUnderflow)).toBe(true);
    await expect(yearInput).toHaveValue('2009');

    await yearInput.fill('2026');
    await saveDraftAtReview(page);
    await expect(page.getByRole('status').filter({ hasText: 'Draft saved.' }).first()).toBeVisible();

    if (info.project.name === 'desktop') {
      for (const locale of ['en', 'ar']) for (const theme of ['light', 'dark'] as const) {
        await page.setViewportSize({ width: 390, height: 900 });
        await page.goto(editorUrl.replace('/en/', `/${locale}/`));
        await setFixtureTheme(page, theme);
        await openOptionalSpecs(page);
        await expect(page.locator('main input[name="racket_weight_grams"]:visible')).toHaveValue('365');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        if (locale === 'ar' && theme === 'dark') {
          await page.locator('main .editor-optional-specs:visible').first().screenshot({ path: '.cache/racket-specs-ar-dark.png' });
        }
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(editorUrl);
    }

    const staleListing = await context.newPage();
    await staleListing.goto(editorUrl);
    await backToDetailsStep(page);
    const editMainTitle = page.getByRole('button', { name: 'Edit', exact: true });
    if (await editMainTitle.isVisible()) await editMainTitle.click();
    await page.getByLabel('Ad title', { exact: true }).fill(`Latest racket title ${suffix}`);
    await saveDraftAtReview(page);
    await expect(page.getByRole('status').filter({ hasText: 'Draft saved.' }).first()).toBeVisible();
    const editStaleTitle = staleListing.getByRole('button', { name: 'Edit', exact: true });
    if (await editStaleTitle.isVisible()) await editStaleTitle.click();
    await staleListing.getByLabel('Ad title', { exact: true }).fill('Stale title stays here');
    await openOptionalSpecs(staleListing);
    await staleListing.getByLabel('Weight (grams)', { exact: true }).fill('380');
    await saveDraftAtReview(staleListing);
    await expect(staleListing.getByRole('status').filter({ hasText: 'changed elsewhere' })).toBeVisible();
    await backToDetailsStep(staleListing);
    await openOptionalSpecs(staleListing);
    await expect(staleListing.getByLabel('Ad title', { exact: true })).toHaveValue('Stale title stays here');
    await expect(staleListing.getByLabel('Weight (grams)', { exact: true })).toHaveValue('380');
    await staleListing.close();
    await (await openEditorReview(page)).click();
    await expect(page.getByRole('status').filter({ hasText: 'Finish these before submitting:' }).first()).toBeVisible();
    await expect(page.getByText('Your profile is currently private')).toBeVisible();
    await page.goto('/en/account');
    await openProfileSettings(page);
    await page.locator('.profile-hub-row', { hasText: 'Public profile' }).getByRole('button').click();
    await page.getByLabel('Allow my seller profile to be public').check();
    await save(page, 'Save profile details');
    await expect(page.getByRole('status').filter({ hasText: 'Saved successfully.' })).toBeVisible();
    await page.locator('.profile-hub-row', { hasText: 'WhatsApp contact' }).getByRole('button').click();
    await page.getByRole('button', { name: /WhatsApp consent/i }).click();
    await page.getByLabel(/I agree to let buyers/).check();
    await save(page, 'Save contact preferences');
    await expect(page.getByRole('status').filter({ hasText: 'Saved successfully.' })).toBeVisible();
    await page.goto(editorUrl);
    await (await openEditorReview(page)).click();
    await expect(page.getByRole('heading', { name: 'Your ad is under review', exact: true })).toBeVisible();
    await page.goto('/en/account/listings');
    await expect(
      page.getByRole('listitem').filter({ hasText: `Latest racket title ${suffix}` }).getByText('Waiting for approval', { exact: false }),
    ).toBeVisible();
    await page.getByRole('link', { name: `Latest racket title ${suffix}`, exact: true }).click();
    await expect(page.locator('main .editor-status-pill:visible')).toHaveText('Waiting for approval');
    await expect(page.getByLabel('Ad title', { exact: true })).toHaveCount(0);
    approveLocalListing(listingId!);
    const buyer = await browser.newContext({ baseURL: localFixtureAppOrigin() });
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
    localFixtureQrUrl(code?.data);
    const qrTarget = code!.data;
    const qrResponse = await buyer.request.get(qrTarget, { maxRedirects: 0 });
    expect(qrResponse.status()).toBe(302);
    expect(qrResponse.headers().location).toBe(`/@${username}`);
    expect(qrResponse.headers()['cache-control']).toContain('no-store');
    await buyerPage.getByRole('button', { name: 'Hide QR code', exact: true }).click();
    await expect(qrImage).toHaveCount(0);
    expect(await buyerPage.content()).not.toContain('+201000000000');
    await buyer.addCookies([{name:'NEXT_LOCALE', value:'ar', url:localFixtureAppOrigin()}]);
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
    await expect(buyerPage.getByText('Light wear, no cracks or repairs', { exact: true })).toBeVisible();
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
    await expect(buyerPage.locator('#detail-primary-cta').getByRole('link', { name: 'تواصل عبر واتساب' })).toBeVisible();
    await page.reload();
    const staleStatus = await page.context().newPage();
    await staleStatus.goto(`/en/account/listings/${listingId}`);
    await expect(page.getByRole('button', { name: 'Mark as traded', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Mark as sold', exact: true }).click();
    await expect(page.locator('main .editor-status-pill:visible')).toHaveText('Sold');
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
    await expect(page.getByRole('heading', { name: 'Your ad is under review', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.locator('main .editor-status-pill:visible')).toHaveText('Waiting for approval');
    expect((await buyer.request.get(`/en/equipment/${listingId}`)).status()).toBe(404);
    await expect(page.getByRole('button', { name: 'Withdraw to edit', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Delete ad', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.locator('main .editor-status-pill:visible')).toHaveText('Waiting for approval');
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
    await expect(page).toHaveURL(/\/en\/account\/listings\/[0-9a-f-]+$/);
    const survivingListingId = page.url().split('/').pop()!;
    await expect(page.getByRole('status').filter({ hasText: 'Draft saved.' }).first()).toBeVisible();
    await expect(await reviewControlFor(page)).toBeDisabled();
    await page.reload();
    await expect(page.getByLabel('Ball quantity and packaging')).toHaveValue('Three sealed balls');
    for (const [category, ariaName] of [
      ['shoes', 'Create padel shoes ad'],
      ['accessories', 'Create accessories ad'],
    ] as const) {
      await page.goto('/en/account/listings');
      const newAdToggle = page.locator('main summary:visible', { hasText: 'New ad' }).first();
      if (await newAdToggle.isVisible()) await newAdToggle.click();
      await page.getByRole('button', { name: ariaName, exact: true }).click();
      await page.getByLabel('Ad title', { exact: true }).fill(`Synthetic ${category} ${suffix}`);
      await expect(page.getByLabel('Ball quantity and packaging')).toHaveCount(0);
      if (category === 'shoes') await page.getByLabel('Shoe size (EU)', { exact: false }).fill('42.5');
      else await expect(page.locator('input[name="shoe_size_eu"]')).toHaveCount(0);
      await expect(page.locator('[name="racket_year"], [name="racket_weight_grams"], [name="racket_shape"]')).toHaveCount(0);
      await expect(page).toHaveURL(/\/en\/account\/listings\/[0-9a-f-]+$/);
      await expect(page.getByRole('status').filter({ hasText: 'Draft saved.' }).first()).toBeVisible();
      await page.reload();
      await expect(page.getByRole('main').getByLabel('Ad title', { exact: true })).toHaveValue(`Synthetic ${category} ${suffix}`);
      if (category === 'shoes') await expect(page.locator('main input[name="shoe_size_eu"]:visible')).toHaveValue('42.5');
    }
    const listingVisitor = await browser.newContext({ baseURL: localFixtureAppOrigin() });
    const visitorPage = await listingVisitor.newPage();
    await visitorPage.goto(editorUrl);
    await expect(visitorPage).toHaveURL(/auth\/signin/);
    await listingVisitor.close();
    await page.goto('/en/account');
    const forged = await browser.newContext({ baseURL: localFixtureAppOrigin() });
    await forged.addCookies(sessionCookies.map(cookie => ({ ...cookie, value: 'base64-invalid-session' })));
    const forgedPage = await forged.newPage();
    await forgedPage.goto('/en/account');
    await expect(forgedPage).toHaveURL(/\/en\/auth\/signin$/);
    await forged.close();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/auth\/signin$/);
    // Confirmation is one-time; no arbitrary next URL may influence the callback.
    await page.goto('/en/auth/callback?code=invalid&next=https://example.com');
    await expect(page).toHaveURL(url => url.href === localFixtureAppOrigin() + '/en/auth/signin?error=confirmation');
    await expect(page.locator('main').getByRole('alert')).toContainText('confirmation link');

    // Password recovery end-to-end via local Mailpit: unknown email, valid reset, reuse rejection, old vs new password, profile preserved.
    // Google OAuth is disabled in local Supabase, so the nonfunctional Continue with Google button stays hidden.
    await page.goto('/en/auth/signin');
    await expect(page.getByRole('button', { name: 'Continue with Google', exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: 'Forgot password?', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/auth\/forgot-password$/);

    // Unknown email returns the exact same generic confirmation without leaking account existence.
    await page.locator('main #reset-email:visible').fill(`nonexistent-${suffix}@example.test`);
    await page.getByRole('button', { name: 'Send reset link', exact: true }).click();
    await expect(page.getByRole('main').getByRole('status')).toContainText('If an account exists');

    // Known verified account requests password reset.
    const beforeMessages = (await (await request.get(localMailpitUrl('/api/v1/messages'))).json()).messages ?? [];
    const seenIds = new Set<string>(beforeMessages.map((m: { ID: string }) => m.ID));
    await page.locator('main #reset-email:visible').fill(email);
    await page.getByRole('button', { name: 'Send reset link', exact: true }).click();
    await expect(page.getByRole('main').getByRole('status')).toContainText('If an account exists');

    let recoveryMsgId: string | undefined;
    await expect.poll(async () => {
      const body = await (await request.get(localMailpitUrl('/api/v1/messages'))).json();
      recoveryMsgId = body.messages?.find(
        (m: { ID: string; To: { Address: string }[] }) =>
          !seenIds.has(m.ID) && m.To.some((to) => to.Address === email),
      )?.ID;
      return !!recoveryMsgId;
    }, { timeout: 20_000 }).toBe(true);
    const recoveryMsg = await (await request.get(localMailpitUrl(`/api/v1/message/${recoveryMsgId}`))).json();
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
          headers: { Origin: localFixtureAppOrigin(), 'X-Listing-Version': '1' },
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
          headers: { Origin: localFixtureAppOrigin(), 'X-Listing-Version': '1' },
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
      page.getByText(/passwords do not match/i),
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
    await page.locator('main #email:visible').fill(email);
    await page.locator('main #password:visible').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText('Sign-in failed', { exact: false })).toBeVisible();

    await page.locator('main #password:visible').fill(nextPassword);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/account$/);
    await expect(page.locator('main .profile-hub-name:visible')).toHaveCount(1);
    await expect(page.locator('main .profile-hub-name:visible')).toHaveText('Latest saved player');

    // Authenticated account deletion request: lives directly below ads on /account.
    const deletionSection = page.locator('main #account-deletion:visible');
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
    await expect(page.locator('main #account-deletion:visible').getByRole('status')).toContainText('Account deletion request received');
    await expect(page.locator('main .seller-profile-page input:not([type="hidden"]), main .seller-profile-page textarea')).toHaveCount(0);
    for (const locale of ['en', 'ar']) {
      await page.goto(`/${locale}/account`);
      for (const theme of ['light', 'dark'] as const) {
        await setFixtureTheme(page, theme);
        await expect(page.locator('main #account-deletion:visible').getByRole('status')).toBeVisible();
        await expect(page.locator('main .seller-profile-page input:not([type="hidden"]), main .seller-profile-page textarea')).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        if (locale === 'ar' && theme === 'dark') {
          await page.screenshot({ path: info.outputPath('pending-deletion-ar-dark.png'), fullPage: true });
        }
      }
    }
    // Direct navigation remains readable, with every mutation control unavailable.
    for (const locale of ['en', 'ar'] as const) {
      const readOnlyPattern = locale === 'ar' ? /طلب حذف حسابك قيد الانتظار/ : /Your account deletion request is pending/;
      const deleteLinkName = locale === 'ar' ? 'حذف الحساب' : 'Delete account';
      await page.goto(`/${locale}/account/listings`);
      await expect(page.getByRole('status').filter({ hasText: readOnlyPattern }).getByRole('link', { name: deleteLinkName }).first()).toHaveAttribute('href', `/${locale}/account#account-deletion`);
      await expect(page.locator('.seller-create-card')).toHaveCount(0);
      await expect(page.locator('.seller-listing-actions button:enabled')).toHaveCount(0);
      await page.goto(`/${locale}/account/listings/${survivingListingId}`);
      await expect(page.getByRole('status').filter({ hasText: readOnlyPattern }).getByRole('link', { name: deleteLinkName }).first()).toHaveAttribute('href', `/${locale}/account#account-deletion`);
      await expect(page.getByRole('main').getByRole('heading', { level: 1, name: 'Synthetic balls' })).toBeVisible();
      if (locale === 'ar') await page.screenshot({ path: info.outputPath('pending-editor-ar-dark.png'), fullPage: true });
      await expect(page.locator('.editor-page input:enabled:not([type="hidden"]), .editor-page select:enabled, .editor-page textarea:enabled, .editor-page button:enabled')).toHaveCount(0);
      await page.goto(`/${locale}/account/photos?listing=${survivingListingId}`);
      await expect(page.getByRole('status').filter({ hasText: readOnlyPattern }).getByRole('link', { name: deleteLinkName }).first()).toHaveAttribute('href', `/${locale}/account#account-deletion`);
      await expect(page.locator('input[type="file"]')).toHaveCount(0);
      await expect(page.locator('.photo-draft-controls form[action]')).toHaveCount(0);
      if (locale === 'ar') await page.screenshot({ path: info.outputPath('pending-photos-ar-dark.png'), fullPage: true });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await page.goto('/en/account');
    expect((await request.get(`/en/@${username}`)).status()).toBe(404);
    expect((await request.get(qrTarget, { maxRedirects: 0 })).status()).toBe(404);
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/en(?:\/auth\/signin)?$/);
  });

  test('captured recovery email resets the password without granting account access during recovery', async ({ page, request, context }, info) => {
    const email = `recovery-check-${Date.now()}-${info.project.name}@example.test`;
    const oldPassword = 'Local-only-Padel-739!';
    const newPassword = 'Local-only-Padel-842!';
    await signup(page, email, oldPassword);
    await page.goto(await confirmation(request, email));
    await expect(page).toHaveURL(/\/en\/account$/);
    const existing = (await (await request.get(localMailpitUrl('/api/v1/messages'))).json()).messages ?? [];
    await context.clearCookies();
    await page.goto('/en/auth/forgot-password');
    await page.getByLabel('Email address').fill(email);
    await page.getByRole('button', { name: 'Send reset link', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('If an account exists');
    const recoveryLink = await confirmation(request, email, existing.map((m: { ID: string }) => m.ID));
    await page.goto(recoveryLink);
    await expect(page).toHaveURL(/\/en\/auth\/reset-password$/);
    await page.goto('/en/account');
    await expect(page).toHaveURL(/\/en\/auth\/signin$/);
    await page.goto('/en/auth/reset-password');
    await page.getByLabel('New password', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirm new password', { exact: true }).fill(newPassword);
    await page.getByRole('button', { name: 'Update password', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/auth\/signin\?reset=1$/);
    await expect(page.getByRole('status')).toContainText('Your password has been updated');
    await page.goto(recoveryLink);
    await expect(page).toHaveURL(/\/en\/auth\/reset-password\?error=invalid(?:#.*)?$/);
    await page.goto('/en/auth/signin');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(oldPassword);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText('Sign-in failed', { exact: false })).toBeVisible();
    await page.getByLabel('Password', { exact: true }).fill(newPassword);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/account$/);
  });

  test('existing seller can request deletion and its public profile is disabled', async ({ page, request }, info) => {
    const suffix = `${Date.now()}${info.project.name === 'mobile' ? 'm' : 'd'}`;
    const email = `delete-seller-${suffix}@example.test`;
    const username = `del_${suffix}`;
    await signup(page, email, 'Local-only-Padel-739!');
    await page.goto(await confirmation(request, email));
    await page.getByLabel('Username', { exact: true }).fill(username);
    await page.getByLabel('Display name').fill('Synthetic deletion seller');
    await page.getByLabel('Governorate').selectOption('cairo');
    await save(page, 'Create profile');
    await expect(page).toHaveURL(/account\/listings\?welcome=1$/);
    await page.goto('/en/account');
    await page.locator('main .profile-settings-summary:visible .profile-settings-summary-head').click();
    await page.locator('.profile-hub-row', { hasText: 'Public profile' }).getByRole('button').click();
    await page.getByLabel('Allow my seller profile to be public').check();
    await save(page, 'Save profile details');
    await expect(page.getByRole('status').filter({ hasText: 'Saved successfully.' })).toBeVisible();
    expect((await request.get(`/en/@${username}`)).status()).toBe(200);

    const deletion = page.locator('#account-deletion');
    await deletion.getByRole('button', { name: /Delete account/i }).click();
    const submit = deletion.getByRole('button', { name: 'Request account deletion', exact: true });
    await expect(submit).toBeDisabled();
    await deletion.getByLabel(/I understand my public profile/i).check();
    await submit.click();
    await expect(deletion.getByRole('status')).toContainText('Account deletion request received');
    await page.reload();
    await expect(deletion.getByRole('status')).toContainText('Account deletion request received');
    await expect(page.locator('.profile-hub-row')).toHaveCount(0);
    expect((await request.get(`/en/@${username}`)).status()).toBe(404);
  });

  test('pending deletion hides profile creation for accounts without a profile', async ({ page, request, browser }, info) => {
    const suffix = `${Date.now()}-${info.project.name}`;
    const email = `delete-empty-${suffix}@example.test`;
    const password = 'Local-only-Padel-739!';

    await page.goto('/en/privacy');
    await page.getByRole('link', { name: 'Request account deletion', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/auth\/signin(?:#.*)?$/);
    await expect(page.locator('#account-deletion')).toHaveCount(0);
    await signup(page, email, password);
    await page.goto(await confirmation(request, email));
    await expect(page.getByRole('heading', { name: 'Create profile', exact: true })).toBeVisible();
    const deletionSection = page.locator('#account-deletion');
    const deletionTrigger = deletionSection.getByRole('button', { name: /Delete account/i });
    await expect(deletionTrigger).toHaveAttribute('aria-expanded', 'false');
    // The public Privacy entry now lands on the existing authenticated workflow
    // without requiring seller onboarding.
    await page.goto('/en/privacy');
    await page.getByRole('link', { name: 'Request account deletion', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/account#account-deletion$/);
    await expect(deletionTrigger).toHaveAttribute('aria-expanded', 'true');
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
    await expect(page.getByRole('status').filter({ hasText: /Your account deletion request is pending/ }).getByRole('link', { name: 'Delete account' }).first()).toHaveAttribute('href', '/en/account#account-deletion');
    await expect(page.locator('.seller-create-card')).toHaveCount(0);
    await expect(page.locator('.seller-profile-needed')).toHaveCount(0);
    await page.goto('/en/account/photos');
    await expect(page.getByRole('status').filter({ hasText: /Your account deletion request is pending/ }).getByRole('link', { name: 'Delete account' }).first()).toHaveAttribute('href', '/en/account#account-deletion');
    await expect(page.locator('.photo-draft-controls form[action]')).toHaveCount(0);
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    const otherContext = await browser.newContext({ baseURL: localFixtureAppOrigin() });
    try {
      const other = await otherContext.newPage();
      const otherEmail = `delete-empty-other-${suffix}@example.test`;
      await signup(other, otherEmail, password);
      await other.goto(await confirmation(request, otherEmail));
      await expect(other.getByRole('heading', { name: 'Create profile', exact: true })).toBeVisible();
      await expect(other.locator('#account-deletion').getByRole('status')).toHaveCount(0);
      await expect(other.locator('#account-deletion').getByRole('button', { name: /Delete account/i }))
        .toHaveAttribute('aria-expanded', 'false');
    } finally {
      await otherContext.close();
    }

    await page.goto('/en/account');
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/en(?:\/auth\/signin)?$/);
  });
});


