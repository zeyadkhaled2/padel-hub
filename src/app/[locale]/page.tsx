import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { MarketplacePage } from '@/features/marketplace/marketplace-page';
import {
  buildLocaleAlternates,
  buildWebsiteJsonLd,
  getSiteOrigin,
  resolveSeoLocale,
  serializeJsonLd,
} from '@/lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safeLocale = resolveSeoLocale(locale);
  const origin = getSiteOrigin();

  return {
    alternates: buildLocaleAlternates(safeLocale, '', origin),
    openGraph: {
      url: `${origin}/${safeLocale}`,
    },
  };
}

export default async function Page(props: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await props.params;
  const shell = await getTranslations({
    locale: resolveSeoLocale(locale),
    namespace: 'shell',
  });
  const websiteJsonLd = buildWebsiteJsonLd(
    getSiteOrigin(),
    locale,
    shell('brandName'),
    shell('metaDescription'),
  );

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd) }}
      />
      <MarketplacePage searchParams={props.searchParams} />
    </>
  );
}
