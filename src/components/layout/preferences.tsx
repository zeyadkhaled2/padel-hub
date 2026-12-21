'use client';

import { Moon, Sun } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import { usePathname } from '@/i18n/navigation';

const noSubscribe = () => () => {};

export function Preferences() {
  const t = useTranslations('shell');
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  const isLight = mounted && resolvedTheme === 'light';
  const locale = useLocale();
  const pathname = usePathname();
  const params = useSearchParams();

  const otherLocale = locale === 'en' ? 'ar' : 'en';
  const query = params.toString();
  const languageHref = `/${otherLocale}${pathname === '/' ? '' : pathname}${query ? `?${query}` : ''}`;

  return (
    <div className="preferences">
      <button
        type="button"
        className="language theme-switch"
        aria-label={t('light')}
        aria-pressed={mounted ? isLight : undefined}
        title={t('theme')}
        onClick={() => setTheme(isLight ? 'dark' : 'light')}
      >
        <Sun size={17} className="theme-switch-light-icon" aria-hidden />
        <Moon size={17} className="theme-switch-dark-icon" aria-hidden />
      </button>
      <a className="language" href={languageHref} lang={otherLocale} hrefLang={otherLocale} dir="auto" translate="no">
        {locale === 'en' ? 'العربية' : 'English'}
      </a>
    </div>
  );
}
