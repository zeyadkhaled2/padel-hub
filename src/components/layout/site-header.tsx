import { Button } from '@/components/ui/button';
import { SellerAvatar } from '@/components/ui/seller-avatar';
import { Suspense } from 'react';
import { Plus, User } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { fetchViewerHeaderState } from '@/features/profile/server';
import { Link } from '@/i18n/navigation';
import { BrandLogo } from './brand-logo';
import { Preferences } from './preferences';
import { SiteNavLink } from './site-nav-link';

async function HeaderAccountLink({
  guestLabel,
  accountLabel,
}: {
  guestLabel: string;
  accountLabel: string;
}) {
  const { authenticated, displayName, avatarPreset, avatarMediaId } =
    await fetchViewerHeaderState();

  if (!authenticated) {
    return (
      <SiteNavLink
        href="/auth/signin"
        prefetch={false}
        className="site-nav-account"
      >
        {guestLabel}
      </SiteNavLink>
    );
  }

  return (
    <SiteNavLink
      href="/account"
      prefetch={false}
      className="site-nav-account"
      title={displayName ?? undefined}
    >
      {avatarMediaId || avatarPreset || displayName ? (
        <SellerAvatar
          avatarPreset={avatarPreset}
          avatarMediaId={avatarMediaId}
          displayName={displayName}
          size={22}
          className="avatar small site-nav-account-avatar"
          priority
        />
      ) : (
        <User size={17} aria-hidden />
      )}
      <span>{accountLabel}</span>
    </SiteNavLink>
  );
}

export async function SiteHeader() {
  const t = await getTranslations('shell');
  const guestLabel = t('signIn');
  const accountLabel = t('account');

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link className="brand-link" href="/" aria-label={t('brandHomeLabel')}>
          <BrandLogo decorative />
        </Link>

        <nav className="site-nav" aria-label={t('navigation')}>
          <SiteNavLink href="/" exact>
            {t('explore')}
          </SiteNavLink>
          <SiteNavLink href="/community">{t('community')}</SiteNavLink>
          <SiteNavLink href="/about">{t('how')}</SiteNavLink>
        </nav>

        <div className="header-actions">
          <Suspense
            fallback={
              <SiteNavLink
                href="/auth/signin"
                prefetch={false}
                className="site-nav-account"
              >
                {guestLabel}
              </SiteNavLink>
            }
          >
            <HeaderAccountLink
              guestLabel={guestLabel}
              accountLabel={accountLabel}
            />
          </Suspense>
          <Button asChild variant="primary" className="header-sell-link">
            <Link
              href="/account/listings"
              prefetch={false}
            >
              <Plus size={16} strokeWidth={2.5} aria-hidden />
              <span>{t('sell')}</span>
            </Link>
          </Button>
          <Suspense>
            <Preferences />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
