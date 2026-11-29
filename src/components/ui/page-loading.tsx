'use client';

import { useTranslations } from 'next-intl';

export function PageLoading() {
  const t = useTranslations('shell');
  return (
    <main id="main" className="container page-loading" aria-busy="true">
      <div role="status" className="page-loading-status">
        <span className="page-loading-spinner" aria-hidden="true" />
        <span>{t('pageLoading')}</span>
      </div>
    </main>
  );
}
