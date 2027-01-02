'use client';

import { Button } from '@/components/ui/button';
import { useActionState, useRef, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { requestPasswordReset } from './actions';
import { AuthNotice, AuthSpinner } from './auth-notice';

export function ForgotPasswordForm() {
  const t = useTranslations('account');
  const locale = useLocale();
  const [state, action, pending] = useActionState(
    requestPasswordReset.bind(null, locale),
    {},
  );
  const [inlineEmailErr, setInlineEmailErr] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    const emailVal = emailRef.current?.value.trim() ?? '';
    const emailInvalid = !emailVal || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal);
    if (!emailInvalid) return;
    event.preventDefault();
    setInlineEmailErr('inlineEmailInvalid');
    emailRef.current?.focus();
  }

  return (
    <>
      <form action={action} noValidate onSubmit={handleFormSubmit} className="account-form">
        <div className="auth-field">
          <label htmlFor="reset-email">{t('email')}</label>
          <input
            ref={emailRef}
            id="reset-email"
            name="email"
            type="email"
            dir="ltr"
            autoComplete="username"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            required
            maxLength={254}
            defaultValue={state.email}
            onBlur={(event) => {
              const v = event.currentTarget.value.trim();
              setInlineEmailErr(v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? 'inlineEmailInvalid' : null);
            }}
            onChange={(event) => {
              if (inlineEmailErr && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(event.currentTarget.value.trim())) {
                setInlineEmailErr(null);
              }
            }}
            aria-invalid={!!state.errors?.email || !!inlineEmailErr}
            aria-describedby={state.errors?.email || inlineEmailErr ? 'reset-email-error' : undefined}
          />
          {(state.errors?.email || inlineEmailErr) && (
            <p id="reset-email-error" className="field-error" role="alert">
              {t(state.errors?.email ?? inlineEmailErr!)}
            </p>
          )}
        </div>
        <div aria-live="polite" aria-atomic="true">
          {state.message && (
            <AuthNotice message={state.message} role="status">
              {t(state.message)}
            </AuthNotice>
          )}
        </div>
        <Button variant="primary" type="submit" disabled={pending} aria-busy={pending}>
          {pending && <AuthSpinner />}
          <span>{t(pending ? 'sendingReset' : 'sendResetLink')}</span>
        </Button>
      </form>
      <p className="account-switch">
        <Link href="/auth/signin">{t('backToSignIn')}</Link>
      </p>
    </>
  );
}
