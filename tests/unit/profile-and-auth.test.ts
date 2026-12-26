import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AVATAR_PRESET_KEYS,
  getAvatarPresetSrc,
  isAvatarPresetKey,
} from '@/lib/avatars';
import {
  computeProfileReadiness,
  suggestUsernameFromDisplayName,
  hasProfileContactDiff,
  hasProfileDetailsDiff,
  mapProfileRpcError,
  mapToggleLikeRpcError,
  parseAccountDeletionInput,
  parseAccountDeletionRequest,
  parseProfileBundle,
  parseProfileMutation,
  parsePublicProfile,
  parseToggleProfileLikeResponse,
  resolveViewerDisplayName,
} from '@/features/profile/validation';
import {
  classifySessionAmr,
  extractJwtSessionId,
  hasRecoveryAmr,
  hasSupabaseAuthCookie,
  isSignupSessionCandidate,
  isTrustedOAuthRedirectUrl,
  mapAuthSignInError,
  mapAuthSignUpError,
  mapAuthSignUpUser,
  mapOAuthCallbackErrorParam,
  mapResendConfirmationError,
  mapResetPasswordError,
  parseAuthBannerNotice,
  parseAuthCredentials,
  parseCallbackCode,
  parseCallbackTokenParams,
  parseForgotPasswordEmail,
  parseResendConfirmationEmail,
  parseResetPasswordInput,
} from '@/features/auth/validation';
import { getAuthNoticeTone } from '@/features/auth/auth-notice';
import { normalizeEgyptWhatsappInput } from '@/lib/validation/shared';

test('duplicate signup responses show a registered-email error without misclassifying new users', () => {
  assert.equal(mapAuthSignUpError({ code: 'user_already_exists', status: 422 }), 'emailAlreadyRegistered');
  assert.equal(mapAuthSignUpError({ code: 'email_exists' }), 'emailAlreadyRegistered');
  assert.equal(mapAuthSignUpError({ status: 429 }), 'rateLimited');
  assert.equal(mapAuthSignUpError({ status: 500 }), 'signupFailed');
  assert.equal(mapAuthSignUpUser({ identities: [] }), 'emailAlreadyRegistered');
  assert.equal(mapAuthSignUpUser({ identities: [{ provider: 'email' }] }), 'checkEmail');
  assert.equal(mapAuthSignUpUser({}), 'checkEmail');
  assert.equal(mapAuthSignUpUser(null), 'signupFailed');
  assert.equal(getAuthNoticeTone('emailAlreadyRegistered'), 'danger');
  assert.equal(getAuthNoticeTone('confirmationResent'), 'success');
  assert.equal(parseResendConfirmationEmail('  Player@Example.COM '), 'Player@Example.COM');
  assert.equal(parseResendConfirmationEmail('not-an-email'), null);
  assert.equal(mapResendConfirmationError({ status: 429 }), 'rateLimited');
  assert.equal(mapResendConfirmationError({ code: 'over_email_send_rate_limit' }), 'rateLimited');
  assert.equal(mapResendConfirmationError({ status: 500 }), 'resendFailed');
});
import {
  dataUrlToPngBytes,
  dataUrlToPngFile,
  formatShareHostPath,
  shareProfileQrCard,
} from '@/features/profile/qr-card';

test('parseProfileMutation validates profile creation, details and contact updates', () => {
  const created = parseProfileMutation(
    {
      intent: 'create',
      username: 'Player_01',
      display_name: '  Ziad  ',
      governorate_slug: 'cairo',
      account_type: 'business',
    },
    false,
  );
  assert.equal(created.ok, true);
  if (!created.ok || created.rpc !== 'create_seller_profile') return;
  assert.deepEqual(created.args, {
    p_username: 'Player_01',
    p_display_name: 'Ziad',
    p_governorate_slug: 'cairo',
    p_account_type: 'individual',
  });
  assert.deepEqual(created.contact, {
    p_whatsapp_e164: null,
    p_public_contact_consent: false,
  });

  const createdWithContact = parseProfileMutation(
    {
      intent: 'create',
      username: 'Player_02',
      display_name: '  Ziad  ',
      governorate_slug: 'cairo',
      whatsapp_e164: ' 01012345678 ',
      public_contact_consent: 'on',
    },
    false,
  );
  assert.equal(createdWithContact.ok, true);
  if (!createdWithContact.ok || createdWithContact.rpc !== 'create_seller_profile') return;
  assert.deepEqual(createdWithContact.contact, {
    p_whatsapp_e164: '+201012345678',
    p_public_contact_consent: true,
  });

  assert.equal(normalizeEgyptWhatsappInput('01012345678'), '+201012345678');
  assert.equal(normalizeEgyptWhatsappInput('011 2345 6789'), '+201123456789');
  assert.equal(normalizeEgyptWhatsappInput('012-3456-7890'), '+201234567890');
  assert.equal(normalizeEgyptWhatsappInput('01512345678'), '+201512345678');
  assert.equal(normalizeEgyptWhatsappInput('1012345678'), '+201012345678');
  assert.equal(normalizeEgyptWhatsappInput('201012345678'), '+201012345678');
  assert.equal(normalizeEgyptWhatsappInput('00201012345678'), '+201012345678');
  assert.equal(normalizeEgyptWhatsappInput('٠١٠١٢٣٤٥٦٧٨'), '+201012345678');

  for (const rawPhone of ['01012', '01312345678', 'not-a-number']) {
    assert.deepEqual(
      parseProfileMutation(
        {
          intent: 'create',
          username: 'Player_04',
          display_name: 'Ziad',
          governorate_slug: 'cairo',
          whatsapp_e164: rawPhone,
        },
        false,
      ),
      {
        ok: false,
        message: 'invalidFields',
        errors: { whatsapp_e164: 'phoneHint' },
      },
    );
  }

  assert.deepEqual(
    parseProfileMutation(
      {
        intent: 'create',
        username: 'Player_03',
        display_name: 'Ziad',
        governorate_slug: 'cairo',
        whatsapp_e164: '',
        public_contact_consent: 'on',
      },
      false,
    ),
    {
      ok: false,
      message: 'invalidFields',
      errors: { whatsapp_e164: 'phoneHint' },
    },
  );

  const badUsername = parseProfileMutation(
    {
      intent: 'create',
      username: 'bad-name',
      display_name: 'Ziad',
      governorate_slug: 'cairo',
    },
    false,
  );
  assert.deepEqual(badUsername, {
    ok: false,
    message: 'invalidFields',
    errors: { username: 'usernameHint' },
  });

  // Details require an existing profile and positive version.
  assert.deepEqual(
    parseProfileMutation({ intent: 'details', version: '1' }, false),
    { ok: false, message: 'conflict' },
  );

  const details = parseProfileMutation(
    {
      intent: 'details',
      version: '2',
      display_name: 'Updated Name',
      governorate_slug: 'giza',
      account_type: 'business',
      bio: '  Club shop  ',
      district_text: '   ',
      favorite_racket: '',
      is_public: 'on',
    },
    true,
    'individual',
  );
  assert.equal(details.ok, true);
  if (!details.ok || details.rpc !== 'update_seller_profile' || !('account_type' in details.args.p_patch)) return;
  assert.equal(details.args.p_expected_version, 2);
  assert.equal(details.args.p_patch.account_type, 'individual');
  assert.equal(details.args.p_patch.bio, 'Club shop');
  assert.equal(details.args.p_patch.district_text, null);
  assert.equal(details.args.p_patch.is_public, true);

  const businessDetails = parseProfileMutation(
    {
      intent: 'details',
      version: '2',
      display_name: 'Pro Shop',
      governorate_slug: 'cairo',
      account_type: 'individual',
    },
    true,
    'business',
  );
  assert.equal(businessDetails.ok, true);
  if (!businessDetails.ok || businessDetails.rpc !== 'update_seller_profile' || !('account_type' in businessDetails.args.p_patch)) return;
  assert.equal(businessDetails.args.p_patch.account_type, 'business');

  // Contact rejects consent without a phone number and malformed E.164 numbers.
  assert.deepEqual(
    parseProfileMutation(
      {
        intent: 'contact',
        version: '2',
        contact_version: '1',
        whatsapp_e164: '',
        public_contact_consent: 'on',
      },
      true,
    ),
    {
      ok: false,
      message: 'invalidFields',
      errors: { whatsapp_e164: 'phoneHint' },
    },
  );

  const contact = parseProfileMutation(
    {
      intent: 'contact',
      version: '2',
      contact_version: '1',
      whatsapp_e164: ' +201000000000 ',
      public_contact_consent: 'on',
    },
    true,
  );
  assert.equal(contact.ok, true);
  if (!contact.ok || contact.rpc !== 'update_my_contact') return;
  assert.deepEqual(contact.args, {
    p_expected_profile_version: 2,
    p_expected_contact_version: 1,
    p_whatsapp_e164: '+201000000000',
    p_public_contact_consent: true,
  });
});

test('parseProfileBundle strips private user_id while preserving owner DTO fields', () => {
  const parsed = parseProfileBundle({
    user_id: '11111111-1111-4111-8111-111111111111',
    public_id: '22222222-2222-4222-8222-222222222222',
    username: 'omar_padel',
    display_name: 'Omar',
    governorate_slug: 'cairo',
    account_type: 'individual',
    bio: null,
    district_text: 'Maadi',
    favorite_racket: null,
    is_public: false,
    account_status: 'active',
    version: 1,
    contact_version: 1,
    whatsapp_e164: null,
    public_contact_consent: false,
  });

  assert.ok(parsed);
  assert.equal(parsed.username, 'omar_padel');
  assert.equal(parsed.public_id, '22222222-2222-4222-8222-222222222222');
  assert.equal(parsed.likes_count, 0);
  assert.equal('user_id' in parsed, false);

  const unified = parseProfileMutation(
    {
      intent: 'save',
      version: '3',
      contact_version: '2',
      display_name: '  Omar Updated  ',
      governorate_slug: 'giza',
      account_type: 'business',
      bio: '  Padel club pro shop  ',
      district_text: 'Sheikh Zayed',
      favorite_racket: 'Nox AT10',
      is_public: 'on',
      whatsapp_e164: ' +201012345678 ',
      public_contact_consent: 'on',
    },
    true,
    'business',
  );
  assert.equal(unified.ok, true);
  if (unified.ok && unified.rpc === 'save_profile_and_contact') {
    assert.equal(unified.detailsArgs.p_expected_version, 3);
    assert.equal(unified.detailsArgs.p_patch.display_name, 'Omar Updated');
    assert.equal(unified.detailsArgs.p_patch.account_type, 'business');
    assert.equal(unified.detailsArgs.p_patch.is_public, true);
    assert.equal(unified.contactArgs.p_expected_contact_version, 2);
    assert.equal(unified.contactArgs.p_whatsapp_e164, '+201012345678');
    assert.equal(unified.contactArgs.p_public_contact_consent, true);
    assert.equal(hasProfileDetailsDiff(parsed, unified.detailsArgs.p_patch), true);
    assert.equal(
      hasProfileContactDiff(
        parsed,
        unified.contactArgs.p_whatsapp_e164,
        unified.contactArgs.p_public_contact_consent,
      ),
      true,
    );
  }

  const unifiedInvalid = parseProfileMutation(
    {
      intent: 'save',
      version: '3',
      contact_version: '2',
      display_name: '   ',
      governorate_slug: 'cairo',
      account_type: 'individual',
      whatsapp_e164: 'bad-phone',
      public_contact_consent: 'on',
    },
    true,
  );
  assert.deepEqual(unifiedInvalid, {
    ok: false,
    message: 'invalidFields',
    errors: {
      display_name: 'invalidField',
      whatsapp_e164: 'phoneHint',
    },
  });

  const pubProfile = parsePublicProfile({
    public_id: '22222222-2222-4222-8222-222222222222',
    username: 'omar_padel',
    display_name: 'Omar',
    account_type: 'individual',
    bio: 'Player',
    governorate_slug: 'cairo',
    district_text: null,
    favorite_racket: null,
    likes_count: 7,
    viewer_has_liked: true,
    is_own_profile: false,
    items: [],
    total: 0,
  });
  assert.ok(pubProfile);
  assert.equal(pubProfile.likes_count, 7);
  assert.equal(pubProfile.viewer_has_liked, true);
  assert.equal(pubProfile.is_own_profile, false);

  assert.deepEqual(
    parseToggleProfileLikeResponse({
      public_id: '22222222-2222-4222-8222-222222222222',
      liked: true,
      likes_count: 8,
    }),
    { liked: true, likesCount: 8 },
  );
  assert.equal(mapToggleLikeRpcError({ code: 'PT429' }), 'rateLimited');
  assert.equal(mapToggleLikeRpcError({ code: '22023' }), 'self');
  assert.equal(mapToggleLikeRpcError({ code: '42501' }), 'unavailable');
});

test('mapProfileRpcError maps conflicts, duplicate usernames and suspension cleanly', () => {
  assert.deepEqual(mapProfileRpcError({ code: 'PT409' }), { message: 'conflict' });
  assert.deepEqual(mapProfileRpcError({ code: '23505' }), {
    message: 'usernameUnavailable',
    errors: { username: 'usernameUnavailable' },
  });
  assert.deepEqual(mapProfileRpcError({ code: '42501' }), { message: 'notAllowed' });
  assert.deepEqual(mapProfileRpcError({ code: '50000' }), { message: 'saveFailed' });
});

test('auth credential validation and error mapping match signup/signin policies', () => {
  const signupForm = new FormData();
  signupForm.set('email', '  player@example.com  ');
  signupForm.set('password', 'short');
  const shortSignup = parseAuthCredentials('signup', signupForm);
  assert.equal(shortSignup.ok, false);
  if (!shortSignup.ok) {
    assert.equal(shortSignup.email, 'player@example.com');
    assert.deepEqual(shortSignup.errors, { password: 'passwordInvalid' });
  }

  const signinForm = new FormData();
  signinForm.set('email', 'player@example.com');
  signinForm.set('password', 'x');
  assert.deepEqual(parseAuthCredentials('signin', signinForm), {
    ok: true,
    data: { email: 'player@example.com', password: 'x' },
  });

  assert.equal(mapAuthSignUpError({ status: 429 }), 'rateLimited');
  assert.equal(mapAuthSignUpError({ status: 400 }), 'signupFailed');
  assert.equal(mapAuthSignInError({ code: 'email_not_confirmed' }), 'confirmFirst');
  assert.equal(mapAuthSignInError({ status: 429 }), 'rateLimited');
  assert.equal(mapAuthSignInError({ code: 'invalid_credentials' }), 'signinFailed');
});

test('password recovery and OAuth callback validators enforce bounds, allowlists and safety checks', () => {
  const badEmailForm = new FormData();
  badEmailForm.set('email', 'not-an-email');
  assert.deepEqual(parseForgotPasswordEmail(badEmailForm), {
    ok: false,
    email: 'not-an-email',
    errors: { email: 'emailInvalid' },
  });

  const okEmailForm = new FormData();
  okEmailForm.set('email', '  player@example.com  ');
  assert.deepEqual(parseForgotPasswordEmail(okEmailForm), {
    ok: true,
    email: 'player@example.com',
  });

  const shortReset = new FormData();
  shortReset.set('password', 'short');
  shortReset.set('confirmPassword', 'different');
  assert.deepEqual(parseResetPasswordInput(shortReset), {
    ok: false,
    errors: { password: 'passwordInvalid', confirmPassword: 'passwordMismatch' },
  });

  const mismatchReset = new FormData();
  mismatchReset.set('password', 'StrongPass123!');
  mismatchReset.set('confirmPassword', 'StrongPass124!');
  assert.deepEqual(parseResetPasswordInput(mismatchReset), {
    ok: false,
    errors: { confirmPassword: 'passwordMismatch' },
  });

  const validReset = new FormData();
  validReset.set('password', 'StrongPass123!');
  validReset.set('confirmPassword', 'StrongPass123!');
  assert.deepEqual(parseResetPasswordInput(validReset), {
    ok: true,
    password: 'StrongPass123!',
  });

  assert.equal(mapResetPasswordError({ status: 429 }), 'rateLimited');
  assert.equal(mapResetPasswordError({ code: 'insufficient_aal' }), 'mfaRequiredForReset');
  assert.equal(mapResetPasswordError({ code: 'same_password' }), 'passwordSame');
  assert.equal(mapResetPasswordError({ code: 'weak_password' }), 'passwordWeak');
  assert.equal(mapResetPasswordError({ code: 'unknown' }), 'resetFailed');

  // Allowlisted banner notices never reflect arbitrary query strings.
  assert.deepEqual(parseAuthBannerNotice({ reset: '1' }), {
    kind: 'status',
    message: 'passwordUpdated',
  });
  assert.deepEqual(parseAuthBannerNotice({ error: 'oauth_cancelled' }), {
    kind: 'alert',
    message: 'oauthCancelled',
  });
  assert.deepEqual(parseAuthBannerNotice({ error: 'oauth' }), {
    kind: 'alert',
    message: 'oauthFailed',
  });
  assert.deepEqual(parseAuthBannerNotice({ error: 'anything_else' }), {
    kind: 'alert',
    message: 'callbackFailed',
  });
  assert.equal(parseAuthBannerNotice({ reset: '0' }), null);
  assert.deepEqual(parseAuthBannerNotice({ reason: 'save' }), {
    kind: 'status',
    message: 'saveRequiresSignIn',
  });
  assert.equal(parseAuthBannerNotice({ reason: 'unknown' }), null);

  assert.equal(mapOAuthCallbackErrorParam('access_denied'), 'oauth_cancelled');
  assert.equal(mapOAuthCallbackErrorParam('server_error'), 'oauth');
  assert.equal(mapOAuthCallbackErrorParam(null), 'oauth');

  // Callback query parsing bounds length and restricts token_hash types.
  assert.equal(parseCallbackCode(new URLSearchParams('code=abc123')), 'abc123');
  assert.equal(parseCallbackCode(new URLSearchParams(`code=${'a'.repeat(2048)}`)), null);
  assert.deepEqual(
    parseCallbackTokenParams(new URLSearchParams('token_hash=tok_123&type=recovery')),
    { tokenHash: 'tok_123', type: 'recovery' },
  );
  assert.deepEqual(
    parseCallbackTokenParams(new URLSearchParams('token_hash=tok_123&type=signup')),
    { tokenHash: 'tok_123', type: 'signup' },
  );
  assert.equal(
    parseCallbackTokenParams(new URLSearchParams('token_hash=tok_123&type=email')),
    null,
  );
  assert.equal(
    parseCallbackTokenParams(new URLSearchParams('token_hash=tok_123&type=invite')),
    null,
  );
  assert.equal(
    parseCallbackTokenParams(new URLSearchParams('token_hash=&type=recovery')),
    null,
  );

  // AMR session classification enforces strict primary vs OTP/recovery boundaries.
  assert.equal(classifySessionAmr([{ method: 'password', timestamp: 1 }]), 'primary');
  assert.equal(
    classifySessionAmr([{ method: 'password', timestamp: 1 }, { method: 'totp', timestamp: 2 }]),
    'primary',
  );
  assert.equal(classifySessionAmr([{ method: 'oauth', timestamp: 1 }]), 'primary');
  assert.equal(classifySessionAmr([{ method: 'email/signup', timestamp: 1 }]), 'signup_candidate');
  assert.equal(
    classifySessionAmr([{ method: 'email/signup', timestamp: 1 }, { method: 'totp', timestamp: 2 }]),
    'signup_candidate',
  );
  assert.equal(classifySessionAmr([{ method: 'otp', timestamp: 1 }]), 'otp_signup_candidate');
  assert.equal(
    classifySessionAmr([{ method: 'otp', timestamp: 1 }, { method: 'totp', timestamp: 2 }]),
    'otp_signup_candidate',
  );
  assert.equal(classifySessionAmr(['recovery']), 'recovery');
  assert.equal(
    classifySessionAmr([{ method: 'recovery', timestamp: 1 }, { method: 'totp', timestamp: 2 }]),
    'recovery',
  );
  assert.equal(classifySessionAmr([{ method: 'magiclink', timestamp: 1 }]), 'restricted');
  assert.equal(classifySessionAmr([{ method: 'invite', timestamp: 1 }]), 'restricted');
  assert.equal(
    classifySessionAmr([{ method: 'password', timestamp: 1 }, { method: 'otp', timestamp: 2 }]),
    'restricted',
  );
  assert.equal(
    classifySessionAmr([{ method: 'password', timestamp: 1 }, { method: 'email/signup', timestamp: 2 }]),
    'restricted',
  );
  assert.equal(
    classifySessionAmr([{ method: 'email/signup', timestamp: 1 }, { method: 'recovery', timestamp: 2 }]),
    'restricted',
  );
  assert.equal(
    classifySessionAmr([{ method: 'email/signup', timestamp: 1 }, { method: 'otp', timestamp: 2 }]),
    'restricted',
  );
  assert.equal(classifySessionAmr([{ method: 'totp', timestamp: 1 }]), 'restricted');
  assert.equal(classifySessionAmr([]), 'restricted');
  assert.equal(classifySessionAmr(null), 'restricted');

  // Signup candidate helper admits only server-allowlistable signup confirmation classes.
  assert.equal(isSignupSessionCandidate('signup_candidate'), true);
  assert.equal(isSignupSessionCandidate('otp_signup_candidate'), true);
  assert.equal(isSignupSessionCandidate('primary'), false);
  assert.equal(isSignupSessionCandidate('recovery'), false);
  assert.equal(isSignupSessionCandidate('restricted'), false);

  // Recovery AMR detection accepts otp/recovery only (never email/signup, primary, mixed, or magiclink).
  assert.equal(hasRecoveryAmr([{ method: 'otp', timestamp: 1 }]), true);
  assert.equal(hasRecoveryAmr([{ method: 'totp', timestamp: 2 }, { method: 'otp', timestamp: 1 }]), true);
  assert.equal(hasRecoveryAmr(['recovery']), true);
  assert.equal(hasRecoveryAmr([{ method: 'email/signup', timestamp: 1 }]), false);
  assert.equal(hasRecoveryAmr([{ method: 'password', timestamp: 1 }]), false);
  assert.equal(hasRecoveryAmr([{ method: 'oauth', timestamp: 1 }]), false);
  assert.equal(hasRecoveryAmr([{ method: 'password', timestamp: 1 }, { method: 'otp', timestamp: 2 }]), false);
  assert.equal(hasRecoveryAmr([{ method: 'magiclink', timestamp: 1 }]), false);
  assert.equal(hasRecoveryAmr([]), false);

  // JWT session_id extraction validates strict UUIDs and fails closed on malformed tokens.
  const validJwt = [
    Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url'),
    Buffer.from(JSON.stringify({ session_id: 'A0000000-0000-4000-8000-00000000000A' })).toString('base64url'),
    'sig',
  ].join('.');
  assert.equal(extractJwtSessionId(validJwt), 'a0000000-0000-4000-8000-00000000000a');
  const badSidJwt = [
    Buffer.from('{}').toString('base64url'),
    Buffer.from(JSON.stringify({ session_id: 'not-a-uuid' })).toString('base64url'),
    'sig',
  ].join('.');
  assert.equal(extractJwtSessionId(badSidJwt), null);
  assert.equal(extractJwtSessionId('malformed'), null);
  assert.equal(extractJwtSessionId(null), null);

  // OAuth redirect target must match the configured Supabase Auth origin and /auth/v1/authorize path.
  assert.equal(
    isTrustedOAuthRedirectUrl(
      'https://sxghreukdkxclymysryp.supabase.co/auth/v1/authorize?provider=google',
      'https://sxghreukdkxclymysryp.supabase.co',
    ),
    true,
  );
  assert.equal(
    isTrustedOAuthRedirectUrl(
      'https://evil.example/auth/v1/authorize?provider=google',
      'https://sxghreukdkxclymysryp.supabase.co',
    ),
    false,
  );
  assert.equal(
    isTrustedOAuthRedirectUrl(
      'https://sxghreukdkxclymysryp.supabase.co/other-path',
      'https://sxghreukdkxclymysryp.supabase.co',
    ),
    false,
  );
  assert.equal(
    isTrustedOAuthRedirectUrl('javascript:alert(1)', 'https://sxghreukdkxclymysryp.supabase.co'),
    false,
  );
});

test('account deletion request input and DTO validators enforce explicit confirmation and length bounds', () => {
  const unconfirmed = new FormData();
  unconfirmed.set('reason', 'Done using');
  assert.deepEqual(parseAccountDeletionInput(unconfirmed), {
    ok: false,
    message: 'confirmRequired',
    reason: 'Done using',
  });

  const tooLong = new FormData();
  tooLong.set('confirm', 'on');
  tooLong.set('reason', 'a'.repeat(501));
  assert.equal(parseAccountDeletionInput(tooLong).ok, false);
  const longResult = parseAccountDeletionInput(tooLong);
  if (!longResult.ok) assert.equal(longResult.message, 'reasonTooLong');

  const valid = new FormData();
  valid.set('confirm', 'on');
  valid.set('reason', '  Moving abroad  ');
  assert.deepEqual(parseAccountDeletionInput(valid), {
    ok: true,
    reason: 'Moving abroad',
  });

  assert.equal(parseAccountDeletionRequest(null), null);
  assert.equal(parseAccountDeletionRequest({ status: 'bogus' }), null);
  assert.deepEqual(
    parseAccountDeletionRequest({
      status: 'pending',
      requested_at: '2026-11-26T12:00:00Z',
      updated_at: '2026-11-26T12:00:00Z',
      profile_taken_offline: true,
    }),
    {
      status: 'pending',
      requested_at: '2026-11-26T12:00:00Z',
      updated_at: '2026-11-26T12:00:00Z',
    },
  );
});

test('getAuthNoticeTone maps success, warning, and danger auth messages semantically', () => {
  assert.equal(getAuthNoticeTone('checkEmail'), 'success');
  assert.equal(getAuthNoticeTone('resetEmailSent'), 'success');
  assert.equal(getAuthNoticeTone('passwordUpdated'), 'success');
  assert.equal(getAuthNoticeTone('confirmFirst'), 'warning');
  assert.equal(getAuthNoticeTone('oauthCancelled'), 'warning');
  assert.equal(getAuthNoticeTone('saveRequiresSignIn'), 'warning');
  assert.equal(getAuthNoticeTone('unavailable'), 'warning');
  assert.equal(getAuthNoticeTone('signinFailed'), 'danger');
  assert.equal(getAuthNoticeTone('signupFailed'), 'danger');
  assert.equal(getAuthNoticeTone('callbackFailed'), 'danger');
  assert.equal(getAuthNoticeTone('recoveryLinkInvalid'), 'danger');
  assert.equal(getAuthNoticeTone('mfaCodeInvalid'), 'danger');
});

test('shareProfileQrCard supports mobile Web Share files, cancellation, and desktop clipboard fallbacks', async () => {
  const samplePngDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  assert.equal(formatShareHostPath('https://www.raketna.com', 'ziad_padel'), 'raketna.com/@ziad_padel');
  assert.equal(formatShareHostPath('http://127.0.0.1:3100', 'ziad_padel'), '127.0.0.1:3100/@ziad_padel');
  assert.equal(formatShareHostPath('not-a-url', 'ziad_padel'), 'raketna.com/@ziad_padel');

  const bytes = dataUrlToPngBytes(samplePngDataUrl);
  assert.equal(bytes[0], 0x89);
  assert.equal(bytes[1], 0x50);
  assert.equal(bytes[2], 0x4e);
  assert.equal(bytes[3], 0x47);

  const file = dataUrlToPngFile(samplePngDataUrl, 'raketna-ziad_padel-qr.png');
  assert.equal(file.name, 'raketna-ziad_padel-qr.png');
  assert.equal(file.type, 'image/png');
  assert.equal(file.size, bytes.byteLength);

  let sharedPayload: ShareData | undefined;
  const mobileOutcome = await shareProfileQrCard({
    qrDataUrl: samplePngDataUrl,
    username: 'ziad_padel',
    profileUrl: 'https://raketna.com/@ziad_padel',
    shareTitle: '@ziad_padel on Raketna',
    shareText: 'Scan or open @ziad_padel’s padel storefront on Raketna:',
    env: {
      canShare: (data) => Boolean(data?.files?.length),
      share: async (data) => {
        sharedPayload = data;
      },
    },
  });
  assert.deepEqual(mobileOutcome, { kind: 'shared' });
  assert.equal(sharedPayload?.files?.[0]?.name, 'raketna-ziad_padel-qr.png');
  assert.equal(
    sharedPayload?.text,
    'Scan or open @ziad_padel’s padel storefront on Raketna: https://raketna.com/@ziad_padel',
  );

  let fileOnlyPayload: ShareData | undefined;
  const fileOnlyOutcome = await shareProfileQrCard({
    qrDataUrl: samplePngDataUrl,
    username: 'ziad_padel',
    profileUrl: 'https://raketna.com/@ziad_padel',
    shareTitle: '@ziad_padel on Raketna',
    shareText: 'Scan:',
    env: {
      canShare: (data) => Boolean(data?.files?.length) && !data?.text,
      share: async (data) => {
        fileOnlyPayload = data;
      },
    },
  });
  assert.deepEqual(fileOnlyOutcome, { kind: 'shared' });
  assert.equal(fileOnlyPayload?.files?.length, 1);
  assert.equal(fileOnlyPayload?.text, undefined);

  let clipboardCalled = false;
  const cancelledOutcome = await shareProfileQrCard({
    qrDataUrl: samplePngDataUrl,
    username: 'ziad_padel',
    profileUrl: 'https://raketna.com/@ziad_padel',
    shareTitle: '@ziad_padel on Raketna',
    shareText: 'Scan:',
    env: {
      canShare: () => true,
      share: async () => {
        const abort = new Error('Share cancelled');
        abort.name = 'AbortError';
        throw abort;
      },
      writeClipboardText: async () => {
        clipboardCalled = true;
      },
    },
  });
  assert.deepEqual(cancelledOutcome, { kind: 'cancelled' });
  assert.equal(clipboardCalled, false);

  let copiedBlobType = '';
  const desktopImageOutcome = await shareProfileQrCard({
    qrDataUrl: samplePngDataUrl,
    username: 'ziad_padel',
    profileUrl: 'https://raketna.com/@ziad_padel',
    shareTitle: '@ziad_padel on Raketna',
    shareText: 'Scan:',
    env: {
      canShare: () => false,
      createClipboardItem: (items) => {
        copiedBlobType = items['image/png']?.type ?? '';
        return {} as ClipboardItem;
      },
      writeClipboardItems: async () => {},
    },
  });
  assert.deepEqual(desktopImageOutcome, { kind: 'imageCopied' });
  assert.equal(copiedBlobType, 'image/png');

  let copiedText = '';
  const linkCopiedOutcome = await shareProfileQrCard({
    qrDataUrl: samplePngDataUrl,
    username: 'ziad_padel',
    profileUrl: 'https://raketna.com/@ziad_padel',
    shareTitle: '@ziad_padel on Raketna',
    shareText: 'Scan:',
    env: {
      canShare: () => false,
      writeClipboardItems: async () => {
        throw new Error('NotAllowedError');
      },
      createClipboardItem: () => ({}) as ClipboardItem,
      writeClipboardText: async (text) => {
        copiedText = text;
      },
    },
  });
  assert.deepEqual(linkCopiedOutcome, { kind: 'linkCopied' });
  assert.equal(copiedText, 'https://raketna.com/@ziad_padel');

  const manualOutcome = await shareProfileQrCard({
    qrDataUrl: samplePngDataUrl,
    username: 'ziad_padel',
    profileUrl: 'https://raketna.com/@ziad_padel',
    shareTitle: '@ziad_padel on Raketna',
    shareText: 'Scan:',
    env: {
      canShare: () => false,
      writeClipboardItems: async () => {
        throw new Error('Blocked');
      },
      createClipboardItem: () => ({}) as ClipboardItem,
      writeClipboardText: async () => {
        throw new Error('Blocked');
      },
    },
  });
  assert.deepEqual(manualOutcome, {
    kind: 'manualCopy',
    url: 'https://raketna.com/@ziad_padel',
  });
});

test('hasSupabaseAuthCookie and resolveViewerDisplayName handle anonymous, unprofiled, and signed-in header states', () => {
  assert.equal(hasSupabaseAuthCookie([]), false);
  assert.equal(
    hasSupabaseAuthCookie([{ name: 'NEXT_LOCALE' }, { name: 'sb-other-cookie' }]),
    false,
  );
  assert.equal(
    hasSupabaseAuthCookie([{ name: 'sb-127-auth-token' }]),
    true,
  );
  assert.equal(
    hasSupabaseAuthCookie([{ name: 'sb-ernfqdooxvopxslotebs-auth-token.0' }]),
    true,
  );

  assert.equal(resolveViewerDisplayName(null), null);
  assert.equal(resolveViewerDisplayName(undefined), null);
  assert.equal(resolveViewerDisplayName({ display_name: '   ' }), null);
  assert.equal(resolveViewerDisplayName({ display_name: 'a'.repeat(81) }), null);
  assert.equal(resolveViewerDisplayName({ display_name: '  Ziad Khaled  ' }), 'Ziad Khaled');
  assert.equal(resolveViewerDisplayName({ display_name: 'عمر حسن' }), 'عمر حسن');
});

test('avatar preset allowlist, path resolution, and profile mutation parsing enforce safe static keys', () => {
  assert.equal(AVATAR_PRESET_KEYS.length, 15);
  assert.equal(isAvatarPresetKey('tariq'), true);
  assert.equal(isAvatarPresetKey('mekhallil'), true);
  assert.equal(isAvatarPresetKey('not-an-avatar'), false);
  assert.equal(isAvatarPresetKey(null), false);

  assert.equal(getAvatarPresetSrc('tariq'), '/avatars/v1/tariq.svg');
  assert.equal(getAvatarPresetSrc('mekhallil'), '/avatars/v1/mekhallil.svg');
  assert.equal(getAvatarPresetSrc('../etc/passwd'), null);
  assert.equal(getAvatarPresetSrc(''), null);
  assert.equal(getAvatarPresetSrc(null), null);

  // Create accepts a valid preset and rejects unknown ones.
  const createdWithAvatar = parseProfileMutation(
    {
      intent: 'create',
      username: 'new_player',
      display_name: 'New Player',
      governorate_slug: 'cairo',
      avatar_preset: 'nour',
    },
    false,
  );
  assert.equal(createdWithAvatar.ok, true);
  if (createdWithAvatar.ok && createdWithAvatar.rpc === 'create_seller_profile') {
    assert.equal(createdWithAvatar.avatarPreset, 'nour');
  }

  const createdInvalidAvatar = parseProfileMutation(
    {
      intent: 'create',
      username: 'new_player',
      display_name: 'New Player',
      governorate_slug: 'cairo',
      avatar_preset: 'evil_svg',
    },
    false,
  );
  assert.deepEqual(createdInvalidAvatar, {
    ok: false,
    message: 'invalidFields',
    errors: { avatar_preset: 'invalidField' },
  });

  // Save/details handle selecting, clearing (empty -> null), and rejecting unknown keys.
  const saveValid = parseProfileMutation(
    {
      intent: 'save',
      version: '2',
      contact_version: '1',
      display_name: 'Omar',
      governorate_slug: 'cairo',
      avatar_preset: 'zizo',
    },
    true,
    'individual',
  );
  assert.equal(saveValid.ok, true);
  if (saveValid.ok && saveValid.rpc === 'save_profile_and_contact') {
    assert.equal(saveValid.detailsArgs.p_patch.avatar_preset, 'zizo');
  }

  const saveClear = parseProfileMutation(
    {
      intent: 'details',
      version: '2',
      display_name: 'Omar',
      governorate_slug: 'cairo',
      avatar_preset: '',
    },
    true,
    'individual',
  );
  assert.equal(saveClear.ok, true);
  if (saveClear.ok && saveClear.rpc === 'update_seller_profile') {
    assert.equal(saveClear.args.p_patch.avatar_preset, null);
  }

  const saveInvalid = parseProfileMutation(
    {
      intent: 'details',
      version: '2',
      display_name: 'Omar',
      governorate_slug: 'cairo',
      avatar_preset: 'bad_key',
    },
    true,
    'individual',
  );
  assert.deepEqual(saveInvalid, {
    ok: false,
    message: 'invalidFields',
    errors: { avatar_preset: 'invalidField' },
  });

  // Bundle/public parsers default missing avatar_preset to null and detect diffs cleanly.
  const parsed = parseProfileBundle({
    public_id: '22222222-2222-4222-8222-222222222222',
    username: 'omar_padel',
    display_name: 'Omar',
    governorate_slug: 'cairo',
    account_type: 'individual',
    bio: null,
    district_text: null,
    favorite_racket: null,
    is_public: false,
    account_status: 'active',
    version: 1,
    contact_version: 1,
    whatsapp_e164: null,
    public_contact_consent: false,
  });
  assert.ok(parsed);
  assert.equal(parsed.avatar_preset, null);
  assert.equal(
    hasProfileDetailsDiff(parsed, {
      display_name: 'Omar',
      governorate_slug: 'cairo',
      account_type: 'individual',
      bio: null,
      district_text: null,
      favorite_racket: null,
      avatar_preset: 'tariq',
      is_public: false,
    }),
    true,
  );
  assert.equal(
    hasProfileDetailsDiff(parsed, {
      display_name: 'Omar',
      governorate_slug: 'cairo',
      account_type: 'individual',
      bio: null,
      district_text: null,
      favorite_racket: null,
      avatar_preset: null,
      is_public: false,
    }),
    false,
  );

  // Direct WhatsApp-style avatar modal intent ('avatar') saves or clears avatar_preset with version check.
  const avatarSave = parseProfileMutation(
    { intent: 'avatar', version: '4', avatar_preset: 'salma' },
    true,
  );
  assert.deepEqual(avatarSave, {
    ok: true,
    rpc: 'update_seller_profile',
    args: {
      p_expected_version: 4,
      p_patch: { avatar_preset: 'salma' },
    },
  });

  const avatarClear = parseProfileMutation(
    { intent: 'avatar', version: '4', avatar_preset: '' },
    true,
  );
  assert.deepEqual(avatarClear, {
    ok: true,
    rpc: 'update_seller_profile',
    args: {
      p_expected_version: 4,
      p_patch: { avatar_preset: null },
    },
  });

  assert.deepEqual(
    parseProfileMutation(
      { intent: 'avatar', version: '4', avatar_preset: 'invalid' },
      true,
    ),
    {
      ok: false,
      message: 'invalidFields',
      errors: { avatar_preset: 'invalidField' },
    },
  );

  assert.deepEqual(
    parseProfileMutation({ intent: 'avatar', version: '4' }, true),
    {
      ok: false,
      message: 'invalidFields',
      errors: { avatar_preset: 'invalidField' },
    },
  );

  assert.deepEqual(
    parseProfileMutation({ intent: 'avatar', version: '4', avatar_preset: 'tariq' }, false),
    { ok: false, message: 'conflict' },
  );

  assert.deepEqual(computeProfileReadiness(parsed), {
    completed: 1,
    total: 5,
    percent: 20,
    isComplete: false,
  });
  assert.deepEqual(
    computeProfileReadiness({
      ...parsed,
      avatar_preset: 'tariq',
      bio: 'Left side player',
    }),
    {
      completed: 3,
      total: 5,
      percent: 60,
      isComplete: false,
    },
  );
  assert.deepEqual(
    computeProfileReadiness({
      ...parsed,
      avatar_preset: 'mekhallil',
      favorite_racket: 'NOX AT10',
      is_public: true,
      whatsapp_e164: '+201012345678',
      public_contact_consent: true,
    }),
    {
      completed: 5,
      total: 5,
      percent: 100,
      isComplete: true,
    },
  );

  assert.equal(suggestUsernameFromDisplayName('Omar El-Masry 99'), 'omar_el_masry_99');
  assert.equal(suggestUsernameFromDisplayName('عمر المصري'), '');
  assert.equal(suggestUsernameFromDisplayName('Al'), '');
});
