import { Button } from '@/components/ui/button';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { AuthNotice } from './auth-notice';
import { RecoveryMfaForm, ResetPasswordForm } from './reset-password-form';
import { getRecoverySessionState } from './server';

export async function ResetPasswordPage({
  invalidLink = false,
}: {
  invalidLink?: boolean;
}) {
  const t = await getTranslations('account');
  const recovery = await getRecoverySessionState();
  const missingMessage = invalidLink ? 'recoveryLinkInvalid' : 'recoverySessionMissing';

  return (
    <main id="main" className="container account-page auth-page">
      <div className="auth-card">
        <header className="auth-header">
          <h1>{t('resetPassword')}</h1>
          {(recovery.status === 'ready' || recovery.status === 'mfa_required') && (
            <p className="auth-intro">{t('resetPasswordIntro')}</p>
          )}
        </header>

        {recovery.status === 'unavailable' ? (
          <AuthNotice message="unavailable" role="status">
            {t('unavailable')}
          </AuthNotice>
        ) : recovery.status === 'ready' ? (
          <ResetPasswordForm />
        ) : recovery.status === 'mfa_required' ? (
          <RecoveryMfaForm />
        ) : (
          <>
            <AuthNotice message={missingMessage} role="alert">
              {t(missingMessage)}
            </AuthNotice>
            <div className="auth-recovery-actions">
              <Button asChild variant="primary">
                <Link href="/auth/forgot-password">{t('requestNewReset')}</Link>
              </Button>
              <Button asChild variant="ghost">
                <Link href="/auth/signin">{t('backToSignIn')}</Link>
              </Button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
