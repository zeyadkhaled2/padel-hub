'use client';

import { Button } from '@/components/ui/button';
import { useActionState, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  cancelRecovery,
  updateRecoveredPassword,
  verifyRecoveryMfa,
} from './actions';
import { AuthNotice, AuthSpinner } from './auth-notice';

export function RecoveryMfaForm() {
  const t = useTranslations('account');
  const locale = useLocale();
  const [state, action, pending] = useActionState(verifyRecoveryMfa.bind(null, locale), {});

  return (
    <>
      <form action={action} className="account-form">
        <p className="field-hint auth-field-hint">{t('recoveryMfaIntro')}</p>
        <div className="auth-field">
          <label htmlFor="recovery-mfa-code">{t('mfaCode')}</label>
          <input
            id="recovery-mfa-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            dir="ltr"
          />
        </div>
        <div aria-live="polite" aria-atomic="true">
          {state.message && (
            <AuthNotice message={state.message} role="alert">
              {t(state.message)}
            </AuthNotice>
          )}
        </div>
        <Button variant="primary" type="submit" disabled={pending} aria-busy={pending}>
          {pending && <AuthSpinner />}
          <span>{t(pending ? 'verifyingCode' : 'verifyMfaContinue')}</span>
        </Button>
      </form>
      <form action={cancelRecovery.bind(null, locale)} className="auth-cancel-form">
        <Button variant="secondary" type="submit">
          {t('cancelReset')}
        </Button>
      </form>
    </>
  );
}

export function ResetPasswordForm() {
  const t = useTranslations('account');
  const locale = useLocale();
  const [state, action, pending] = useActionState(
    updateRecoveredPassword.bind(null, locale),
    {},
  );
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [inlinePasswordErr, setInlinePasswordErr] = useState<string | null>(null);
  const [inlineMismatchErr, setInlineMismatchErr] = useState<string | null>(null);
  const newPwRef = useRef<HTMLInputElement>(null);
  const confirmPwRef = useRef<HTMLInputElement>(null);

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    const pw = newPwRef.current?.value ?? '';
    const confirmPw = confirmPwRef.current?.value ?? '';
    const pwInvalid = pw.length < 8;
    const mismatch = !pwInvalid && confirmPw !== pw;
    if (!pwInvalid && !mismatch) return;
    event.preventDefault();
    setInlinePasswordErr(pwInvalid ? 'inlinePasswordShort' : null);
    setInlineMismatchErr(mismatch ? 'inlinePasswordMismatch' : null);
    if (pwInvalid) {
      newPwRef.current?.focus();
    } else if (mismatch) {
      confirmPwRef.current?.focus();
    }
  }

  return (
    <>
      <form action={action} noValidate onSubmit={handleFormSubmit} className="account-form">
        <div className="auth-field">
          <label htmlFor="new-password">{t('newPassword')}</label>
          {!state.errors?.password && !inlinePasswordErr && (
            <p id="new-password-hint" className="field-hint auth-field-hint">
              {t('passwordHint')}
            </p>
          )}
          <div className="auth-password-wrap">
            <input
              ref={newPwRef}
              id="new-password"
              name="password"
              type={showNew ? 'text' : 'password'}
              autoComplete="new-password"
              enterKeyHint="next"
              required
              minLength={8}
              maxLength={128}
              onBlur={(event) => {
                const v = event.currentTarget.value;
                setInlinePasswordErr(v.length > 0 && v.length < 8 ? 'inlinePasswordShort' : null);
              }}
              onChange={(event) => {
                if (inlinePasswordErr && event.currentTarget.value.length >= 8) {
                  setInlinePasswordErr(null);
                }
              }}
              aria-invalid={!!state.errors?.password || !!inlinePasswordErr}
              aria-describedby={state.errors?.password || inlinePasswordErr ? 'new-password-error' : 'new-password-hint'}
            />
            <button
              type="button"
              className="auth-password-toggle"
              onClick={() => setShowNew((prev) => !prev)}
              aria-label={t(showNew ? 'hidePassword' : 'showPassword')}
              aria-pressed={showNew}
            >
              {showNew ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
            </button>
          </div>
          {(state.errors?.password || inlinePasswordErr) && (
            <p id="new-password-error" className="field-error" role="alert">
              {t(state.errors?.password ?? inlinePasswordErr!)}
            </p>
          )}
        </div>

        <div className="auth-field">
          <label htmlFor="confirm-password">{t('confirmPassword')}</label>
          <div className="auth-password-wrap">
            <input
              ref={confirmPwRef}
              id="confirm-password"
              name="confirmPassword"
              type={showConfirm ? 'text' : 'password'}
              autoComplete="new-password"
              enterKeyHint="done"
              required
              minLength={8}
              maxLength={128}
              onBlur={(event) => {
                const v = event.currentTarget.value;
                const pw = newPwRef.current?.value ?? '';
                setInlineMismatchErr(v && pw && v !== pw ? 'inlinePasswordMismatch' : null);
              }}
              onChange={(event) => {
                if (inlineMismatchErr && event.currentTarget.value === (newPwRef.current?.value ?? '')) {
                  setInlineMismatchErr(null);
                }
              }}
              aria-invalid={!!state.errors?.confirmPassword || !!inlineMismatchErr}
              aria-describedby={state.errors?.confirmPassword || inlineMismatchErr ? 'confirm-password-error' : undefined}
            />
            <button
              type="button"
              className="auth-password-toggle"
              onClick={() => setShowConfirm((prev) => !prev)}
              aria-label={t(showConfirm ? 'hidePassword' : 'showPassword')}
              aria-pressed={showConfirm}
            >
              {showConfirm ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
            </button>
          </div>
          {(state.errors?.confirmPassword || inlineMismatchErr) && (
            <p id="confirm-password-error" className="field-error" role="alert">
              {t(state.errors?.confirmPassword ?? inlineMismatchErr!)}
            </p>
          )}
        </div>

        <div aria-live="polite" aria-atomic="true">
          {state.message && (
            <AuthNotice message={state.message} role="alert">
              {t(state.message)}
            </AuthNotice>
          )}
        </div>

        <Button variant="primary" type="submit" disabled={pending} aria-busy={pending}>
          {pending && <AuthSpinner />}
          <span>{t(pending ? 'updatingPassword' : 'updatePassword')}</span>
        </Button>
      </form>
      <form action={cancelRecovery.bind(null, locale)} className="auth-cancel-form">
        <Button variant="secondary" type="submit">
          {t('cancelReset')}
        </Button>
      </form>
    </>
  );
}
