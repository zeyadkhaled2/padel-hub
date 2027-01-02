'use client';

import { useTranslations } from 'next-intl';

export function PageLoading() {
  const t = useTranslations('shell');
  return (
    <div id="main" role="status" className="container page-loading" aria-busy="true">
      <div className="page-loading-status">
        <span className="page-loading-spinner" aria-hidden="true" />
        <span>{t('pageLoading')}</span>
      </div>
    </div>
  );
}
