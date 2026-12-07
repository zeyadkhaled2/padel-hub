'use client';

import { useLocale } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { usePathname } from '@/i18n/navigation';

export function Preferences() {
  const locale = useLocale();
  const pathname = usePathname();
  const params = useSearchParams();

  const otherLocale = locale === 'en' ? 'ar' : 'en';
  const query = params.toString();
  const languageHref = `/${otherLocale}${pathname === '/' ? '' : pathname}${query ? `?${query}` : ''}`;

  return (
    <div className="preferences">
      {/* Dark-only launch: light theme switcher is intentionally omitted until light polish ships. */}
      <a className="language" href={languageHref} lang={otherLocale} hrefLang={otherLocale} dir="auto" translate="no">
        {locale === 'en' ? 'العربية' : 'English'}
      </a>
    </div>
  );
}
