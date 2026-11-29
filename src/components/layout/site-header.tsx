import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { fetchViewerDisplayName } from '@/features/profile/server';
import { Link } from '@/i18n/navigation';
import { BrandLogo } from './brand-logo';
import { Preferences } from './preferences';

async function HeaderAccountLink({ fallbackLabel }: { fallbackLabel: string }) {
  const displayName = await fetchViewerDisplayName();

  return (
    <Link
      href="/account"
      prefetch={false}
      className="site-nav-account"
      title={displayName ?? undefined}
    >
      {displayName ? (
        <span className="site-nav-account-name">
          <bdi>{displayName}</bdi>
        </span>
      ) : (
        fallbackLabel
      )}
    </Link>
  );
}

export async function SiteHeader() {
  const t = await getTranslations('shell');
  const accountLabel = t('account');

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link className="brand-link" href="/" aria-label={t('brandName')}>
          <BrandLogo decorative />
        </Link>

        <nav className="site-nav" aria-label={t('navigation')}>
          <Link href="/">{t('explore')}</Link>
          <Link href="/about">{t('how')}</Link>
          <Suspense
            fallback={
              <Link href="/account" prefetch={false} className="site-nav-account">
                {accountLabel}
              </Link>
            }
          >
            <HeaderAccountLink fallbackLabel={accountLabel} />
          </Suspense>
        </nav>

        <div className="header-actions">
          <Link
            href="/account/listings"
            prefetch={false}
            className="button secondary header-sell-link"
          >
            {t('sell')}
          </Link>
          <Suspense>
            <Preferences />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
