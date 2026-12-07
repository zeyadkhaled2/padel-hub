'use client';

import { useActionState, useEffect, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { authenticate, resendConfirmationEmail } from './actions';
import { AuthNotice, AuthSpinner } from './auth-notice';
import { GoogleAuthButton } from './google-auth-button';
import type { AuthBannerNotice, ResendConfirmationMessage } from './types';

export function AuthForm({
  mode,
  bannerNotice = null,
  googleEnabled = false,
}: {
  mode: 'signin' | 'signup';
  bannerNotice?: AuthBannerNotice | null;
  googleEnabled?: boolean;
}) {
  const t = useTranslations('account');
  const locale = useLocale();
  const [state, action, pending] = useActionState(authenticate.bind(null, locale, mode), {});
  const [resendPending, startResendTransition] = useTransition();
  const [resendFeedback, setResendFeedback] = useState<{
    email: string;
    message: ResendConfirmationMessage;
  } | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const pendingKey = mode === 'signin' ? 'signingIn' : 'creatingAccount';
  const showBanner = Boolean(bannerNotice && !state.message && !state.errors);
  const canResendConfirmation = Boolean(
    state.email && (state.message === 'checkEmail' || state.message === 'confirmFirst'),
  );
  const visibleResendMessage =
    resendFeedback && state.email && resendFeedback.email === state.email
      ? resendFeedback.message
      : null;
  const hasCooldown = cooldownSeconds > 0;

  useEffect(() => {
    if (!hasCooldown) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasCooldown]);

  function handleResendConfirmation() {
    const email = state.email;
    if (!email || resendPending || cooldownSeconds > 0) return;
    startResendTransition(async () => {
      const result = await resendConfirmationEmail(locale, email);
      if (result.message) {
        setResendFeedback({ email, message: result.message });
        if (result.message === 'confirmationResent' || result.message === 'rateLimited') {
          setCooldownSeconds(60);
        }
      }
    });
  }
  return (
    <>
      {showBanner && bannerNotice && (
        <AuthNotice message={bannerNotice.message} role={bannerNotice.kind}>
          {t(bannerNotice.message)}
        </AuthNotice>
      )}
      {googleEnabled && <GoogleAuthButton />}
      <form action={action} className="account-form">
        <label htmlFor="email">{t('email')}</label>
        <input
          id="email"
          name="email"
          type="email"
          dir="ltr"
          autoComplete="email"
          required
          maxLength={254}
          defaultValue={state.email}
          aria-invalid={!!state.errors?.email || state.message === 'emailAlreadyRegistered'}
          aria-describedby={state.errors?.email ? 'email-error' : state.message === 'emailAlreadyRegistered' ? 'auth-feedback' : undefined}
        />
        {state.errors?.email && (
          <p id="email-error" className="field-error">
            {t(state.errors.email)}
          </p>
        )}
        <label htmlFor="password">{t('password')}</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          required
          minLength={mode === 'signup' ? 8 : 1}
          maxLength={128}
          aria-invalid={!!state.errors?.password}
          aria-describedby="password-hint"
        />
        <p id="password-hint" className="field-hint">
          {t(state.errors?.password ?? 'passwordHint')}
        </p>
        {mode === 'signin' && (
          <p className="auth-inline-link">
            <Link href="/auth/forgot-password">{t('forgotPasswordLink')}</Link>
          </p>
        )}
        <div id="auth-feedback" aria-live="polite" aria-atomic="true">
          {state.message && (
            <AuthNotice message={state.message}>
              {t(state.message)}
              {state.message === 'emailAlreadyRegistered' && (
                <span className="auth-inline-link">
                  {' '}<Link href="/auth/signin">{t('signin')}</Link>
                  {' · '}<Link href="/auth/forgot-password">{t('forgotPasswordLink')}</Link>
                </span>
              )}
            </AuthNotice>
          )}
        </div>
        {canResendConfirmation && (
          <div className="auth-resend-box" aria-live="polite" aria-atomic="true">
            {visibleResendMessage && (
              <AuthNotice message={visibleResendMessage}>
                {t(visibleResendMessage)}
              </AuthNotice>
            )}
            <button
              type="button"
              className="button secondary auth-resend-button"
              onClick={handleResendConfirmation}
              disabled={resendPending || cooldownSeconds > 0}
              aria-busy={resendPending}
            >
              {resendPending && <AuthSpinner />}
              <span>
                {resendPending
                  ? t('resendingConfirmation')
                  : cooldownSeconds > 0
                    ? t('resendCooldown', { seconds: cooldownSeconds })
                    : t('resendConfirmation')}
              </span>
            </button>
          </div>
        )}
        <button className="button primary" disabled={pending} aria-busy={pending}>
          {pending && <AuthSpinner />}
          <span>{t(pending ? pendingKey : mode)}</span>
        </button>
        {mode === 'signup' && (
          <p className="field-hint auth-legal-hint">
            {t('legalAgreementPrefix')}{' '}
            <Link href="/terms">{t('termsLink')}</Link> ·{' '}
            <Link href="/privacy">{t('privacyLink')}</Link> ·{' '}
            <Link href="/refund-policy">{t('refundLink')}</Link>
          </p>
        )}
      </form>
      <p className="account-switch">
        <Link href={`/auth/${mode === 'signin' ? 'signup' : 'signin'}`}>
          {t(mode === 'signin' ? 'newAccount' : 'haveAccount')}
        </Link>
      </p>
    </>
  );
}
