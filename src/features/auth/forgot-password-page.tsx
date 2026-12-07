import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { authConfig } from '@/server/supabase/config';
import { verifiedClient } from '@/server/supabase/server';
import { AuthNotice } from './auth-notice';
import { ForgotPasswordForm } from './forgot-password-form';
import { localeValue } from './types';

export async function ForgotPasswordPage({ locale }: { locale: string }) {
  const t = await getTranslations('account');
  if (await verifiedClient()) redirect(`/${localeValue(locale)}/account`);

  return (
    <main id="main" className="container account-page auth-page">
      <div className="auth-card">
        <header className="auth-header">
          <h1>{t('forgotPassword')}</h1>
          <p className="auth-intro">{t('forgotPasswordIntro')}</p>
        </header>
        {authConfig() ? (
          <ForgotPasswordForm />
        ) : (
          <AuthNotice message="unavailable" role="status">
            {t('unavailable')}
          </AuthNotice>
        )}
      </div>
    </main>
  );
}
