'use client';

import { Button } from '@/components/ui/button';
import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { authenticate, resendConfirmationEmail } from './actions';
import { AuthNotice, AuthSpinner } from './auth-notice';
import { GoogleAuthButton } from './google-auth-button';
import type { AuthBannerNotice, ResendConfirmationMessage } from './types';

export function AuthForm({
  mode,
  gift,
  bannerNotice = null,
  googleEnabled = false,
}: {
  mode: 'signin' | 'signup';
  gift?: 'welcome';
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
  const [showPassword, setShowPassword] = useState(false);
  const [inlineEmailErr, setInlineEmailErr] = useState<string | null>(null);
  const [inlinePasswordErr, setInlinePasswordErr] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const pendingKey = mode === 'signin' ? 'signingIn' : 'creatingAccount';

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    const emailVal = emailRef.current?.value.trim() ?? '';
    const passwordVal = passwordRef.current?.value ?? '';
    const emailInvalid = !emailVal || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal);
    const passwordInvalid = mode === 'signup' ? passwordVal.length < 8 : passwordVal.length === 0;

    if (!emailInvalid && !passwordInvalid) return;

    event.preventDefault();
    setInlineEmailErr(emailInvalid ? 'inlineEmailInvalid' : null);
    setInlinePasswordErr(
      passwordInvalid ? (mode === 'signup' ? 'inlinePasswordShort' : 'inlinePasswordRequired') : null,
    );
    if (emailInvalid) {
      emailRef.current?.focus();
    } else if (passwordInvalid) {
      passwordRef.current?.focus();
    }
  }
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
      const result = await resendConfirmationEmail(locale, email, gift);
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
      {googleEnabled && <GoogleAuthButton gift={gift} />}
      <form action={action} noValidate onSubmit={handleFormSubmit} className="account-form auth-form">
        {gift === 'welcome' && <input type="hidden" name="gift" value="welcome" />}
        <div className="auth-field">
          <label htmlFor="email">{t('email')}</label>
          <input
            ref={emailRef}
            id="email"
            name="email"
            type="email"
            dir="ltr"
            autoComplete={mode === 'signin' ? 'username' : 'email'}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="next"
            required
            maxLength={254}
            defaultValue={state.email}
            onInvalid={() => {
              setInlineEmailErr('inlineEmailInvalid');
            }}
            onBlur={(event) => {
              const v = event.currentTarget.value.trim();
              setInlineEmailErr(v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? 'inlineEmailInvalid' : null);
            }}
            onChange={(event) => {
              if (inlineEmailErr && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(event.currentTarget.value.trim())) {
                setInlineEmailErr(null);
              }
            }}
            aria-invalid={!!state.errors?.email || !!inlineEmailErr || state.message === 'emailAlreadyRegistered'}
            aria-describedby={state.errors?.email || inlineEmailErr ? 'email-error' : state.message === 'emailAlreadyRegistered' ? 'auth-feedback' : undefined}
          />
          {(state.errors?.email || inlineEmailErr) && (
            <p id="email-error" className="field-error" role="alert">
              {t(state.errors?.email ?? inlineEmailErr!)}
            </p>
          )}
        </div>
        <div className="auth-field">
          <div className="auth-label-row">
            <label htmlFor="password">{t('password')}</label>
            {mode === 'signin' && (
              <Link href="/auth/forgot-password" className="auth-forgot-link">
                {t('forgotPasswordLink')}
              </Link>
            )}
          </div>
          {mode === 'signup' && !state.errors?.password && !inlinePasswordErr && (
            <p id="password-hint" className="field-hint auth-field-hint">
              {t('passwordHint')}
            </p>
          )}
          <div className="auth-password-wrap">
            <input
              ref={passwordRef}
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              enterKeyHint="done"
              required
              minLength={mode === 'signup' ? 8 : 1}
              maxLength={128}
              onInvalid={() => {
                setInlinePasswordErr(mode === 'signup' ? 'inlinePasswordShort' : 'inlinePasswordRequired');
              }}
              onBlur={(event) => {
                if (mode !== 'signup') return;
                const v = event.currentTarget.value;
                setInlinePasswordErr(v.length > 0 && v.length < 8 ? 'inlinePasswordShort' : null);
              }}
              onChange={(event) => {
                const minLen = mode === 'signup' ? 8 : 1;
                if (inlinePasswordErr && event.currentTarget.value.length >= minLen) {
                  setInlinePasswordErr(null);
                }
              }}
              aria-invalid={!!state.errors?.password || !!inlinePasswordErr}
              aria-describedby={
                state.errors?.password || inlinePasswordErr
                  ? 'password-error'
                  : mode === 'signup'
                    ? 'password-hint'
                    : undefined
              }
            />
            <button
              type="button"
              className="auth-password-toggle"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={t(showPassword ? 'hidePassword' : 'showPassword')}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
            </button>
          </div>
          {(state.errors?.password || inlinePasswordErr) && (
            <p id="password-error" className="field-error" role="alert">
              {t(state.errors?.password ?? inlinePasswordErr!)}
            </p>
          )}
        </div>
        <div id="auth-feedback" aria-live="polite" aria-atomic="true">
          {state.message && (
            <AuthNotice message={state.message}>
              {t(state.message)}
              {state.message === 'emailAlreadyRegistered' && (
                <span className="auth-inline-link">
                  {' '}<Link href={gift === 'welcome' ? '/auth/signin?gift=welcome' : '/auth/signin'}>{t('signin')}</Link>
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
            <Button variant="secondary" className="auth-resend-button"
              type="button"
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
            </Button>
          </div>
        )}
        <Button variant="primary" type="submit" className="auth-submit-button" disabled={pending} aria-busy={pending}>
          {pending && <AuthSpinner />}
          <span>{t(pending ? pendingKey : mode)}</span>
        </Button>
        {mode === 'signup' && (
          <p className="field-hint auth-legal-hint">
            {t('legalAgreementPrefix')}{' '}
            <Link href="/terms">{t('termsLink')}</Link> ·{' '}
            <Link href="/privacy">{t('privacyLink')}</Link> ·{' '}
            <Link href="/refund-policy">{t('refundLink')}</Link>
          </p>
        )}
      </form>
      <p className="account-switch auth-switch">
        <span>{t(mode === 'signin' ? 'newAccountPrompt' : 'haveAccountPrompt')}</span>{' '}
        <Link href={`/auth/${mode === 'signin' ? 'signup' : 'signin'}${gift === 'welcome' ? '?gift=welcome' : ''}`}>
          {t(mode === 'signin' ? 'newAccountAction' : 'haveAccountAction')}
        </Link>
      </p>
    </>
  );
}
