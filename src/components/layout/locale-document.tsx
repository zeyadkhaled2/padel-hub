import { Suspense, type ReactNode } from 'react';
import { Analytics } from '@vercel/analytics/next';
import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider, hasLocale } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { pickPublicClientMessages } from '@/i18n/client-messages';
import { routing } from '@/i18n/routing';
import {
  defaultOgImagePath,
  getSiteOrigin,
  isIndexableEnvironment,
  resolveSeoLocale,
} from '@/lib/seo';
import { fetchViewerHeaderState } from '@/features/profile/server';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { SiteHeader } from '@/components/layout/site-header';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteChrome } from '@/components/layout/site-chrome';
import { RouteScroll } from '@/components/navigation/route-scroll';
import {
  MobileBottomAccountTab,
  MobileBottomNav,
} from '@/components/layout/mobile-bottom-nav';
import '@/app/globals.css';

async function MobileBottomAccountTabServer() {
  const { authenticated, displayName, avatarPreset, avatarMediaId } =
    await fetchViewerHeaderState();
  return (
    <MobileBottomAccountTab
      isAuthenticated={authenticated}
      displayName={displayName}
      avatarPreset={avatarPreset}
      avatarMediaId={avatarMediaId}
    />
  );
}

export const viewport: Viewport = {
  colorScheme: 'dark light',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0b0d' },
  ],
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const resolvedLocale = hasLocale(routing.locales, locale)
    ? resolveSeoLocale(locale)
    : routing.defaultLocale;
  const t = await getTranslations({ locale: resolvedLocale, namespace: 'shell' });
  const title = t('metaTitle');
  const description = t('metaDescription');
  const brandName = t('brandName');

  const appOrigin = getSiteOrigin();
  const ogImagePath = defaultOgImagePath(resolvedLocale);
  const indexable = isIndexableEnvironment();

  return {
    metadataBase: new URL(appOrigin),
    title,
    description,
    applicationName: brandName,
    other: {
      'text-scale': 'scale',
    },
    icons: {
      icon: [
        { url: '/favicon-96x96.png', type: 'image/png', sizes: '96x96' },
        { url: '/icon.svg', type: 'image/svg+xml', sizes: 'any' },
        { url: '/favicon.ico', type: 'image/x-icon', sizes: '16x16 32x32 48x48' },
      ],
      shortcut: [{ url: '/favicon.ico', type: 'image/x-icon' }],
      apple: [
        { url: '/apple-touch-icon.png', type: 'image/png', sizes: '180x180' },
      ],
    },
    appleWebApp: {
      capable: true,
      statusBarStyle: 'black',
      title: brandName,
    },
    openGraph: {
      title,
      description,
      siteName: brandName,
      type: 'website',
      locale: resolvedLocale === 'ar' ? 'ar_EG' : 'en_EG',
      alternateLocale: resolvedLocale === 'ar' ? 'en_EG' : 'ar_EG',
      images: [
        {
          url: ogImagePath,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImagePath],
    },
    robots: indexable
      ? { index: true, follow: true }
      : { index: false, follow: false },
  };
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function LocaleDocument({
  children,
  params,
  analyticsControls,
}: {
  children: ReactNode;
  analyticsControls?: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const [t, allMessages] = await Promise.all([getTranslations('shell'), getMessages()]);
  const publicMessages = pickPublicClientMessages(allMessages as Record<string, unknown>);

  return (
    <html
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-theme="dark"
      suppressHydrationWarning
    >
      <body data-clarity-mask={analyticsControls ? "true" : undefined}>
        <NextIntlClientProvider messages={publicMessages}>
          <ThemeProvider>
            <RouteScroll />
            <a className="skip-link" href="#main">
              {t('skip')}
            </a>
            <SiteChrome
              header={<SiteHeader />}
              footer={
                <>
                  {analyticsControls}
                  <SiteFooter />
                  <MobileBottomNav
                    accountTab={
                      <Suspense fallback={<MobileBottomAccountTab isAuthenticated={false} />}>
                        <MobileBottomAccountTabServer />
                      </Suspense>
                    }
                  />
                </>
              }
            >
              {children}
            </SiteChrome>
          </ThemeProvider>
        </NextIntlClientProvider>
        <Analytics />
      </body>
    </html>
  );
}
