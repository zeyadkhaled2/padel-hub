import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { pickShellClientMessages } from '@/i18n/client-messages';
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
  const [locale, t, allMessages] = await Promise.all([
    getLocale(),
    getTranslations('shell'),
    getMessages(),
  ]);
  const shellMessages = pickShellClientMessages(allMessages as Record<string, unknown>);
  return (
    <html
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-theme="dark"
      suppressHydrationWarning
    >
      <body>
        <NextIntlClientProvider messages={shellMessages}>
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
