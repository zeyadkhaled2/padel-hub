import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function DemoLayout({
  children,
}: {
  children: ReactNode;
}) {
  const t = await getTranslations('shell');

  return (
    <>
      <aside className="demo-banner" role="note">
        <div className="container demo-banner-inner">
          <p className="demo-banner-copy">{t('demo')}</p>
          <Link href="/" className="demo-banner-link">
            {t('backToLive')}
          </Link>
        </div>
      </aside>
      {children}
    </>
  );
}
