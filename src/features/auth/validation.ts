import { z } from 'zod';
import type {
  AuthBannerNotice,
  AuthFieldErrors,
  AuthMessage,
  AuthMode,
  ResendConfirmationMessage,
  ResetPasswordFieldErrors,
  ResetPasswordMessage,
} from './types';

export type ParsedAuthCredentials =
  | { ok: true; data: { email: string; password: string } }
  | { ok: false; email: string; errors: AuthFieldErrors };

export type ParsedForgotPasswordInput =
  | { ok: true; email: string }
  | { ok: false; email: string; errors: { email: 'emailInvalid' } };

export type ParsedResetPasswordInput =
  | { ok: true; password: string }
  | { ok: false; errors: ResetPasswordFieldErrors };

export type CallbackTokenParams = {
  tokenHash: string;
  type: 'signup' | 'recovery';
};

export type SessionAmrClass =
  | 'primary'
  | 'signup_candidate'
  | 'otp_signup_candidate'
  | 'recovery'
  | 'restricted';

const MAX_AUTH_PARAM_LENGTH = 2048;
export const WELCOME_GIFT_INTENT_COOKIE = 'raketna_welcome_gift_intent';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isWelcomeGiftIntent(value: unknown): value is 'welcome' {
  return value === 'welcome';
}
const PRIMARY_AMR_METHODS = new Set(['password', 'oauth', 'sso/saml', 'webauthn']);
const RESTRICTED_AMR_METHODS = new Set(['otp', 'email/signup', 'recovery', 'magiclink', 'invite']);
const HARD_RESTRICTED_AMR_METHODS = new Set(['recovery', 'magiclink', 'invite']);

export function parseAuthCredentials(mode: AuthMode, form: FormData): ParsedAuthCredentials {
  const email = String(form.get('email') ?? '').trim();
  const password = form.get('password');
  const schema = z.object({
    email: z.email().max(254),
    password: z
      .string()
      .min(mode === 'signup' ? 8 : 1)
      .max(128),
  });

  const parsed = schema.safeParse({ email, password });
  if (!parsed.success) {
    const errors: AuthFieldErrors = {};
    for (const issue of parsed.error.issues) {
      if (issue.path[0] === 'email') errors.email = 'emailInvalid';
      if (issue.path[0] === 'password') errors.password = 'passwordInvalid';
    }
    return { ok: false, email, errors };
  }

  return { ok: true, data: parsed.data };
}

export function parseForgotPasswordEmail(form: FormData): ParsedForgotPasswordInput {
  const email = String(form.get('email') ?? '').trim();
  const parsed = z.email().max(254).safeParse(email);
  if (!parsed.success) {
    return { ok: false, email, errors: { email: 'emailInvalid' } };
  }
  return { ok: true, email: parsed.data };
}

export function parseResetPasswordInput(form: FormData): ParsedResetPasswordInput {
  const password = form.get('password');
  const confirmPassword = form.get('confirmPassword');
  const errors: ResetPasswordFieldErrors = {};

  const parsedPassword = z.string().min(8).max(128).safeParse(password);
  if (!parsedPassword.success) {
    errors.password = 'passwordInvalid';
  }
  if (typeof confirmPassword !== 'string' || confirmPassword !== password) {
    errors.confirmPassword = 'passwordMismatch';
  }

  if (errors.password || errors.confirmPassword || !parsedPassword.success) {
    return { ok: false, errors };
  }

  return { ok: true, password: parsedPassword.data };
}

export function mapAuthSignUpError(error: { status?: number; code?: string }): AuthMessage {
  if (error.status === 429) return 'rateLimited';
  if (error.code === 'user_already_exists' || error.code === 'email_exists') return 'emailAlreadyRegistered';
  return 'signupFailed';
}

export function mapAuthSignUpUser(user: { identities?: unknown[] } | null): AuthMessage {
  // With confirmation enabled, Supabase obfuscates confirmed duplicate signups
  // as a user with an explicitly empty identities array. Missing data is not proof.
  if (!user) return 'signupFailed';
  if (Array.isArray(user.identities) && user.identities.length === 0) return 'emailAlreadyRegistered';
  return 'checkEmail';
}

export function mapAuthSignInError(error: { code?: string; status?: number }): AuthMessage {
  if (error.code === 'email_not_confirmed') return 'confirmFirst';
  if (error.status === 429) return 'rateLimited';
  return 'signinFailed';
}

export function mapResetPasswordError(error: {
  code?: string;
  status?: number;
}): ResetPasswordMessage {
  if (error.status === 429) return 'rateLimited';
  if (error.code === 'insufficient_aal') return 'mfaRequiredForReset';
  if (error.code === 'same_password') return 'passwordSame';
  if (error.code === 'weak_password') return 'passwordWeak';
  return 'resetFailed';
}

export function parseAuthBannerNotice(
  params: {
    error?: string;
    reset?: string;
    reason?: string;
    gift?: string;
  },
  mode: AuthMode = 'signin',
): AuthBannerNotice | null {
  if (params.error) {
    if (params.error === 'oauth_cancelled') {
      return { kind: 'alert', message: 'oauthCancelled' };
    }
    if (params.error === 'oauth') {
      return { kind: 'alert', message: 'oauthFailed' };
    }
    return { kind: 'alert', message: 'callbackFailed' };
  }
  if (params.reset === '1') {
    return { kind: 'status', message: 'passwordUpdated' };
  }
  if (params.reason === 'save') {
    return { kind: 'status', message: 'saveRequiresSignIn' };
  }
  if (isWelcomeGiftIntent(params.gift)) {
    return {
      kind: 'status',
      message: mode === 'signup' ? 'welcomeGiftSignUpNotice' : 'welcomeGiftSignInNotice',
    };
  }
  return null;
}

export function mapOAuthCallbackErrorParam(errorParam: string | null): 'oauth_cancelled' | 'oauth' {
  return errorParam === 'access_denied' ? 'oauth_cancelled' : 'oauth';
}

export function parseCallbackCode(searchParams: URLSearchParams): string | null {
  const code = searchParams.get('code')?.trim() ?? '';
  if (!code || code.length >= MAX_AUTH_PARAM_LENGTH) return null;
  return code;
}

export function parseCallbackTokenParams(
  searchParams: URLSearchParams,
): CallbackTokenParams | null {
  const tokenHash = searchParams.get('token_hash')?.trim() ?? '';
  const type = searchParams.get('type')?.trim() ?? '';
  if (!tokenHash || tokenHash.length >= MAX_AUTH_PARAM_LENGTH) return null;
  // Never accept `type=email`: GoTrue accepts recovery token hashes under `type=email`.
  if (type !== 'signup' && type !== 'recovery') return null;
  return { tokenHash, type };
}

export function classifySessionAmr(
  methods: ReadonlyArray<string | { method?: string; timestamp?: number }> | null | undefined,
): SessionAmrClass {
  if (!methods || methods.length === 0) return 'restricted';

  let hasPrimary = false;
  let hasRestricted = false;
  let hasHardRestricted = false;
  let hasOtp = false;
  let hasEmailSignup = false;
  let hasRecovery = false;
  let hasOtherRestricted = false;

  for (const entry of methods) {
    const method = (typeof entry === 'string' ? entry : entry?.method)?.trim();
    if (!method) continue;
    if (PRIMARY_AMR_METHODS.has(method)) hasPrimary = true;
    if (RESTRICTED_AMR_METHODS.has(method)) hasRestricted = true;
    if (HARD_RESTRICTED_AMR_METHODS.has(method)) hasHardRestricted = true;
    if (method === 'otp') hasOtp = true;
    if (method === 'email/signup') hasEmailSignup = true;
    if (method === 'recovery') hasRecovery = true;
    if (method === 'magiclink' || method === 'invite') hasOtherRestricted = true;
  }

  if (hasPrimary && !hasRestricted) return 'primary';
  if (!hasPrimary && hasEmailSignup && !hasOtp && !hasHardRestricted) return 'signup_candidate';
  if (!hasPrimary && hasOtp && !hasEmailSignup && !hasHardRestricted) return 'otp_signup_candidate';
  if (!hasPrimary && hasRecovery && !hasOtp && !hasEmailSignup && !hasOtherRestricted) {
    return 'recovery';
  }
  return 'restricted';
}

export function isSignupSessionCandidate(amrClass: SessionAmrClass): boolean {
  return amrClass === 'signup_candidate' || amrClass === 'otp_signup_candidate';
}

export function hasRecoveryAmr(
  methods: ReadonlyArray<string | { method?: string; timestamp?: number }> | null | undefined,
): boolean {
  const kind = classifySessionAmr(methods);
  return kind === 'otp_signup_candidate' || kind === 'recovery';
}

export function extractJwtSessionId(accessToken: string | null | undefined): string | null {
  if (!accessToken) return null;
  const parts = accessToken.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      session_id?: unknown;
    };
    if (typeof payload.session_id !== 'string' || !UUID_RE.test(payload.session_id)) {
      return null;
    }
    return payload.session_id.toLowerCase();
  } catch {
    return null;
  }
}

export function isTrustedOAuthRedirectUrl(
  rawUrl: string | null | undefined,
  expectedSupabaseOrigin: string,
): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    const expected = new URL(expectedSupabaseOrigin);
    if (parsed.origin !== expected.origin) return false;
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.pathname.startsWith('/auth/v1/authorize');
  } catch {
    return false;
  }
}

export function parseResendConfirmationEmail(value: string): string | null {
  const parsed = z.email().max(254).safeParse(value.trim());
  return parsed.success ? parsed.data : null;
}

export function mapResendConfirmationError(error: {
  status?: number;
  code?: string;
}): ResendConfirmationMessage {
  if (error.status === 429 || error.code === 'over_email_send_rate_limit') {
    return 'rateLimited';
  }
  return 'resendFailed';
}

export function hasSupabaseAuthCookie(
  entries: ReadonlyArray<{ name: string }>,
): boolean {
  return entries.some(
    (cookie) => cookie.name.startsWith('sb-') && cookie.name.includes('-auth-token'),
  );
}
