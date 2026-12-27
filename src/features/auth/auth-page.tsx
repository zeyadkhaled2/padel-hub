import { Check } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { BrandLogo } from '@/components/layout/brand-logo';
import { SellerAvatar } from '@/components/ui/seller-avatar';
import { authConfig } from '@/server/supabase/config';
import { verifiedClient } from '@/server/supabase/server';
import { AuthForm } from './auth-form';
import { AuthNotice } from './auth-notice';
import { readAuthProviderSettings } from './server';
import { localeValue, type AuthBannerNotice } from './types';

const AUTH_COMMUNITY_AVATARS = [
  'tariq',
  'nour',
  'youssef',
  'salma',
  'mekhallil',
] as const;

export async function AuthPage({
  locale,
  mode,
  gift,
  bannerNotice = null,
}: {
  locale: string;
  mode: 'signin' | 'signup';
  gift?: 'welcome';
  bannerNotice?: AuthBannerNotice | null;
}) {
  const t = await getTranslations('account');
  if (await verifiedClient()) {
    redirect(
      gift === 'welcome'
        ? `/${localeValue(locale)}?welcome_gift=1`
        : `/${localeValue(locale)}/account`,
    );
  }
  const config = authConfig();
  const providerSettings = config
    ? await readAuthProviderSettings(config.url, config.key)
    : null;
  const googleEnabled = providerSettings?.googleEnabled === true;

  const benefits = [
    t('authBenefitReview'),
    t('authBenefitWhatsapp'),
    t('authBenefitPrivacy'),
  ];

  return (
    <main id="main" className="container account-page auth-page auth-page-split">
      <div className="auth-shell">
        <aside className="auth-brand-panel" aria-hidden="false">
          <svg
            className="auth-court-lines"
            viewBox="0 0 420 520"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <rect x="24" y="24" width="372" height="472" rx="20" stroke="currentColor" strokeWidth="1" />
            <line x1="24" y1="260" x2="396" y2="260" stroke="currentColor" strokeWidth="1" />
            <line x1="210" y1="120" x2="210" y2="400" stroke="currentColor" strokeWidth="1" />
            <line x1="24" y1="120" x2="396" y2="120" stroke="currentColor" strokeWidth="1" />
            <line x1="24" y1="400" x2="396" y2="400" stroke="currentColor" strokeWidth="1" />
          </svg>

          <div className="auth-brand-top">
            <BrandLogo variant="horizontal" tone="light" />
          </div>

          <div className="auth-brand-body">
            <h2>{t('authBrandHeadline')}</h2>

            <ul className="auth-brand-benefits">
              {benefits.map((label) => (
                <li key={label} className="auth-brand-benefit">
                  <span className="auth-brand-check" aria-hidden="true">
                    <Check size={14} strokeWidth={2.5} />
                  </span>
                  <span>{label}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="auth-brand-footer">
            <div className="auth-avatar-stack" aria-hidden="true">
              {AUTH_COMMUNITY_AVATARS.map((key) => (
                <SellerAvatar
                  key={key}
                  avatarPreset={key}
                  displayName={key}
                  size={36}
                  className="avatar auth-avatar-chip"
                  priority
                />
              ))}
            </div>
            <p className="auth-community-caption">{t('authCommunityCaption')}</p>
          </div>
        </aside>

        <div className="auth-form-panel">
          <div className="auth-mobile-brand" aria-hidden="true">
            <BrandLogo variant="icon" size="sm" decorative />
          </div>
          <header className="auth-header">
            <h1>{t(mode)}</h1>
            {mode === 'signup' && <p className="auth-intro">{t('signUpIntro')}</p>}
          </header>
          {config ? (
            <AuthForm
              key={mode}
              mode={mode}
              gift={gift}
              bannerNotice={bannerNotice}
              googleEnabled={googleEnabled}
            />
          ) : (
            <AuthNotice message="unavailable" role="status">
              {t('unavailable')}
            </AuthNotice>
          )}
        </div>
      </div>
    </main>
  );
}
