'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { authConfig } from '@/server/supabase/config';
import { serverClient } from '@/server/supabase/server';
import {
  getRecoverySessionState,
  readAuthProviderSettings,
} from './server';
import {
  localeValue,
  type AuthMode,
  type ForgotPasswordState,
  type FormState,
  type GoogleAuthState,
  type RecoveryMfaState,
  type ResendConfirmationState,
  type ResetPasswordState,
} from './types';
import {
  isTrustedOAuthRedirectUrl,
  isWelcomeGiftIntent,
  mapAuthSignInError,
  mapAuthSignUpError,
  mapAuthSignUpUser,
  mapResendConfirmationError,
  mapResetPasswordError,
  parseAuthCredentials,
  parseForgotPasswordEmail,
  parseResendConfirmationEmail,
  parseResetPasswordInput,
  WELCOME_GIFT_INTENT_COOKIE,
} from './validation';

const TOTP_CODE_RE = /^\d{6}$/;

async function setWelcomeGiftIntentCookie() {
  const jar = await cookies();
  jar.set(WELCOME_GIFT_INTENT_COOKIE, '1', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60,
    path: '/',
  });
}

async function clearWelcomeGiftIntentCookie() {
  const jar = await cookies();
  jar.delete(WELCOME_GIFT_INTENT_COOKIE);
}

export async function authenticate(
  locale: string,
  mode: AuthMode,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const credentials = parseAuthCredentials(mode, form);
  if (!credentials.ok) {
    return { email: credentials.email, errors: credentials.errors };
  }

  const client = await serverClient();
  const config = authConfig();
  const { email } = credentials.data;
  if (!client || !config) return { email, message: 'unavailable' };

  const welcomeGift = isWelcomeGiftIntent(form.get('gift'));
  const safeLocale = localeValue(locale);
  const callbackUrl = `${config.origin}/${safeLocale}/auth/callback${welcomeGift ? '?gift=welcome' : ''}`;

  if (mode === 'signup') {
    const settings = await readAuthProviderSettings(config.url, config.key);
    if (!settings?.emailConfirmationEnforced) return { email, message: 'unavailable' };

    if (welcomeGift) {
      await setWelcomeGiftIntentCookie();
    }

    const { data, error } = await client.auth.signUp({
      ...credentials.data,
      options: { emailRedirectTo: callbackUrl },
    });
    if (error) return { email, message: mapAuthSignUpError(error) };
    return { email, message: mapAuthSignUpUser(data.user) };
  }

  const { error } = await client.auth.signInWithPassword(credentials.data);
  if (error) return { email, message: mapAuthSignInError(error) };

  const { data } = await client.auth.getUser();
  if (!data.user?.email_confirmed_at) {
    await client.auth.signOut({ scope: 'local' });
    return { email, message: 'confirmFirst' };
  }

  if (welcomeGift) {
    const { data: profileRow } = await client
      .from('seller_profiles')
      .select('user_id')
      .eq('user_id', data.user.id)
      .maybeSingle();
    if (profileRow) {
      await clearWelcomeGiftIntentCookie();
      redirect(`/${safeLocale}?welcome_gift=1`);
    }
    await setWelcomeGiftIntentCookie();
    redirect(`/${safeLocale}/account`);
  }

  redirect(`/${safeLocale}/account`);
}

export async function continueWithGoogle(
  locale: string,
  _previous?: GoogleAuthState,
  form?: FormData,
): Promise<GoogleAuthState> {
  const client = await serverClient();
  const config = authConfig();
  if (!client || !config) return { message: 'unavailable' };

  const settings = await readAuthProviderSettings(config.url, config.key);
  if (!settings) return { message: 'unavailable' };
  if (!settings.googleEnabled) return { message: 'googleUnavailable' };

  const safeLocale = localeValue(locale);
  const welcomeGift = isWelcomeGiftIntent(form?.get('gift'));
  if (welcomeGift) {
    await setWelcomeGiftIntentCookie();
  }

  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${config.origin}/${safeLocale}/auth/callback${welcomeGift ? '?gift=welcome' : ''}`,
      // Minimal Google identity scopes only — never Gmail, Drive, or Calendar.
      scopes: 'openid email profile',
      queryParams: { prompt: 'select_account' },
    },
  });

  if (error || !data?.url || !isTrustedOAuthRedirectUrl(data.url, config.url)) {
    return { message: 'oauthFailed' };
  }

  redirect(data.url);
}

export async function requestPasswordReset(
  locale: string,
  _previous: ForgotPasswordState,
  form: FormData,
): Promise<ForgotPasswordState> {
  const parsed = parseForgotPasswordEmail(form);
  if (!parsed.ok) {
    return { email: parsed.email, errors: parsed.errors };
  }

  const client = await serverClient();
  const config = authConfig();
  if (!client || !config) return { email: parsed.email, message: 'unavailable' };

  const safeLocale = localeValue(locale);
  const { error } = await client.auth.resetPasswordForEmail(parsed.email, {
    redirectTo: `${config.origin}/${safeLocale}/auth/recovery`,
  });

  if (error?.status === 429) {
    return { email: parsed.email, message: 'rateLimited' };
  }

  // Always return the same generic confirmation to prevent account enumeration.
  return { email: parsed.email, message: 'resetEmailSent' };
}

export async function verifyRecoveryMfa(
  locale: string,
  _previous: RecoveryMfaState,
  form: FormData,
): Promise<RecoveryMfaState> {
  const recovery = await getRecoverySessionState();
  if (recovery.status === 'unavailable') return { message: 'unavailable' };
  if (recovery.status === 'missing') return { message: 'recoverySessionMissing' };
  if (recovery.status === 'ready') {
    redirect(`/${localeValue(locale)}/auth/reset-password`);
  }

  const code = String(form.get('code') ?? '').trim();
  if (!TOTP_CODE_RE.test(code)) {
    return { message: 'mfaCodeInvalid' };
  }

  const verified = await recovery.client.auth.mfa.challengeAndVerify({
    factorId: recovery.factorId,
    code,
  });
  if (verified.error) {
    return { message: 'mfaCodeInvalid' };
  }

  redirect(`/${localeValue(locale)}/auth/reset-password`);
}

export async function updateRecoveredPassword(
  locale: string,
  _previous: ResetPasswordState,
  form: FormData,
): Promise<ResetPasswordState> {
  const parsed = parseResetPasswordInput(form);
  if (!parsed.ok) {
    return { errors: parsed.errors };
  }

  const recovery = await getRecoverySessionState();
  if (recovery.status === 'unavailable') return { message: 'unavailable' };
  if (recovery.status === 'missing') return { message: 'recoverySessionMissing' };
  if (recovery.status === 'mfa_required') return { message: 'mfaRequiredForReset' };

  const { error } = await recovery.client.auth.updateUser({
    password: parsed.password,
  });
  if (error) {
    return { message: mapResetPasswordError(error) };
  }

  await recovery.client.auth.signOut({ scope: 'global' });
  redirect(`/${localeValue(locale)}/auth/signin?reset=1`);
}

export async function cancelRecovery(locale: string) {
  const client = await serverClient();
  if (client) await client.auth.signOut({ scope: 'local' });
  redirect(`/${localeValue(locale)}/auth/signin`);
}

export async function resendConfirmationEmail(
  locale: string,
  email: string,
  gift?: 'welcome',
): Promise<ResendConfirmationState> {
  const parsedEmail = parseResendConfirmationEmail(email);
  if (!parsedEmail) return { message: 'resendFailed' };

  const client = await serverClient();
  const config = authConfig();
  if (!client || !config) return { message: 'unavailable' };

  const settings = await readAuthProviderSettings(config.url, config.key);
  if (!settings?.emailConfirmationEnforced) return { message: 'unavailable' };

  const welcomeGift = isWelcomeGiftIntent(gift);
  const { error } = await client.auth.resend({
    type: 'signup',
    email: parsedEmail,
    options: {
      emailRedirectTo: `${config.origin}/${localeValue(locale)}/auth/callback${welcomeGift ? '?gift=welcome' : ''}`,
    },
  });
  if (error) return { message: mapResendConfirmationError(error) };
  return { message: 'confirmationResent' };
}

export async function signOut(locale: string) {
  await clearWelcomeGiftIntentCookie();
  const client = await serverClient();
  if (client) await client.auth.signOut({ scope: 'local' });
  redirect(`/${localeValue(locale)}/auth/signin`);
}
