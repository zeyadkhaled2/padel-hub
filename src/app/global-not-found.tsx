import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { SiteHeader } from '@/components/layout/site-header';
import { SiteFooter } from '@/components/layout/site-footer';
import { NotFoundPage } from '@/components/layout/not-found-page';
import './globals.css';

export async function generateMetadata() {
  const t = await getTranslations('notFoundPage');
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default async function GlobalNotFound() {
  const locale = await getLocale();
  const t = await getTranslations('shell');
  return (
    <html
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-theme="dark"
      suppressHydrationWarning
    >
      <body>
        <NextIntlClientProvider>
          <ThemeProvider>
            <a className="skip-link" href="#main">{t('skip')}</a>
            <SiteHeader />
            <NotFoundPage />
            <SiteFooter />
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
