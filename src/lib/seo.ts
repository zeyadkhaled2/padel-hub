import type { Metadata } from 'next';
import type { PublicListing } from '@/features/marketplace/types';
import type { PublicProfile } from '@/features/profile/types';

export const DEFAULT_SITE_ORIGIN = 'https://raketna.com';

export function resolveSeoLocale(locale: string): 'en' | 'ar' {
  return locale === 'ar' ? 'ar' : 'en';
}

export function getSiteOrigin(
  env: Record<string, string | undefined> = process.env,
): string {
  const raw = env.PADELHUB_APP_ORIGIN?.trim();
  if (!raw) return DEFAULT_SITE_ORIGIN;

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return DEFAULT_SITE_ORIGIN;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_SITE_ORIGIN;
  }
}

export function isIndexableEnvironment(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (env.VERCEL_ENV === 'preview') return false;
  const raw = env.PADELHUB_APP_ORIGIN?.trim();
  if (raw) {
    try {
      const host = new URL(raw).hostname.toLowerCase();
      if (host.endsWith('.vercel.app')) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export function defaultOgImagePath(locale: string): string {
  return resolveSeoLocale(locale) === 'ar'
    ? '/images/og/raketna-og-ar.jpg'
    : '/images/og/raketna-og-en.jpg';
}

export function buildPublicMediaUrl(
  origin: string,
  listingId: string,
  mediaId: string,
  variant: 'card' | 'full' = 'card',
  format: 'webp' | 'jpeg' = 'webp',
): string {
  const base = `${origin}/api/media/${encodeURIComponent(mediaId)}?listing=${encodeURIComponent(listingId)}&variant=${variant}`;
  return format === 'jpeg' ? `${base}&format=jpeg` : base;
}

export function buildLocaleAlternates(
  locale: string,
  pathname = '',
  origin = getSiteOrigin(),
): NonNullable<Metadata['alternates']> {
  const safeLocale = resolveSeoLocale(locale);
  const trimmed = pathname.trim();
  const normalized =
    trimmed === '' || trimmed === '/'
      ? ''
      : trimmed.startsWith('/')
        ? trimmed.replace(/\/+$/, '')
        : `/${trimmed.replace(/\/+$/, '')}`;

  return {
    canonical: `${origin}/${safeLocale}${normalized}`,
    languages: {
      en: `${origin}/en${normalized}`,
      ar: `${origin}/ar${normalized}`,
      'x-default': `${origin}/en${normalized}`,
    },
  };
}

export function truncateMetaText(raw: string, maxLength = 155): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function escapeXmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function schemaAvailability(status: PublicListing['status']): string {
  switch (status) {
    case 'active':
      return 'https://schema.org/InStock';
    case 'reserved':
      return 'https://schema.org/LimitedAvailability';
    case 'sold':
    case 'traded':
    default:
      return 'https://schema.org/SoldOut';
  }
}

export function buildListingSeoData(input: {
  listing: PublicListing;
  locale: string;
  origin?: string;
  brandLabel: string;
  governorateLabel: string;
  conditionLabel: string;
  priceDisplay: string;
  brandName: string;
}): {
  metadata: Metadata;
  jsonLd: Record<string, unknown>;
} {
  const {
    listing,
    locale,
    origin = getSiteOrigin(),
    brandLabel,
    governorateLabel,
    conditionLabel,
    priceDisplay,
    brandName,
  } = input;
  const safeLocale = resolveSeoLocale(locale);
  const alternates = buildLocaleAlternates(
    safeLocale,
    `/equipment/${listing.id}`,
    origin,
  );
  const url = `${origin}/${safeLocale}/equipment/${listing.id}`;
  const title = `${listing.title} — ${priceDisplay} | ${brandName}`;
  const fallbackSummary = [
    conditionLabel,
    brandLabel,
    listing.model,
    governorateLabel,
    priceDisplay,
  ]
    .filter(Boolean)
    .join(' · ');
  const description = truncateMetaText(
    listing.description?.trim() ? listing.description : fallbackSummary,
  );

  const imageUrls =
    listing.media_ids.length > 0
      ? listing.media_ids
          .slice(0, 4)
          .map((mediaId) => buildPublicMediaUrl(origin, listing.id, mediaId, 'card'))
      : [`${origin}${defaultOgImagePath(safeLocale)}`];

  const primaryImage =
    listing.media_ids.length > 0
      ? buildPublicMediaUrl(origin, listing.id, listing.media_ids[0], 'card', 'jpeg')
      : `${origin}${defaultOgImagePath(safeLocale)}`;

  const metadata: Metadata = {
    title,
    description,
    alternates,
    openGraph: {
      title,
      description,
      url,
      siteName: brandName,
      type: 'website',
      locale: safeLocale === 'ar' ? 'ar_EG' : 'en_EG',
      alternateLocale: safeLocale === 'ar' ? 'en_EG' : 'ar_EG',
      images: [
        {
          url: primaryImage,
          type: 'image/jpeg',
          alt: listing.title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [primaryImage],
    },
  };

  const offer: Record<string, unknown> = {
    '@type': 'Offer',
    url,
    priceCurrency: 'EGP',
    availability: schemaAvailability(listing.status),
    itemCondition:
      listing.condition === 'new'
        ? 'https://schema.org/NewCondition'
        : 'https://schema.org/UsedCondition',
    seller: {
      '@type': listing.seller.account_type === 'business' ? 'Organization' : 'Person',
      name: listing.seller.display_name,
      url: `${origin}/${safeLocale}/@${listing.seller.username}`,
    },
  };
  if (listing.price_egp !== null) {
    offer.price = listing.price_egp;
  }

  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: listing.title,
    description,
    url,
    image: imageUrls,
    brand: {
      '@type': 'Brand',
      name: brandLabel,
    },
    itemCondition:
      listing.condition === 'new'
        ? 'https://schema.org/NewCondition'
        : 'https://schema.org/UsedCondition',
    offers: offer,
  };
  if (listing.model) {
    jsonLd.model = listing.model;
  }

  return { metadata, jsonLd };
}

export function buildProfileSeoData(input: {
  profile: PublicProfile;
  locale: string;
  origin?: string;
  governorateLabel: string;
  accountTypeLabel: string;
  brandName: string;
  adsSummary: string;
}): {
  metadata: Metadata;
  jsonLd: Record<string, unknown>;
} {
  const {
    profile,
    locale,
    origin = getSiteOrigin(),
    governorateLabel,
    accountTypeLabel,
    brandName,
    adsSummary,
  } = input;
  const safeLocale = resolveSeoLocale(locale);
  const alternates = buildLocaleAlternates(
    safeLocale,
    `/@${profile.username}`,
    origin,
  );
  const url = `${origin}/${safeLocale}/@${profile.username}`;
  const title = `${profile.display_name} (@${profile.username}) — ${brandName}`;
  const fallbackSummary = `${profile.display_name} · ${accountTypeLabel} · ${governorateLabel} · ${adsSummary}`;
  const description = truncateMetaText(
    profile.bio?.trim() ? profile.bio : fallbackSummary,
  );

  const featuredItem = profile.items.find((item) => item.media_ids.length > 0);
  const primaryImage = featuredItem
    ? buildPublicMediaUrl(origin, featuredItem.id, featuredItem.media_ids[0], 'card', 'jpeg')
    : `${origin}${defaultOgImagePath(safeLocale)}`;

  const metadata: Metadata = {
    title,
    description,
    alternates,
    openGraph: {
      title,
      description,
      url,
      siteName: brandName,
      type: 'profile',
      locale: safeLocale === 'ar' ? 'ar_EG' : 'en_EG',
      alternateLocale: safeLocale === 'ar' ? 'en_EG' : 'ar_EG',
      images: [
        {
          url: primaryImage,
          type: 'image/jpeg',
          alt: profile.display_name,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [primaryImage],
    },
  };

  const mainEntity: Record<string, unknown> = {
    '@type': profile.account_type === 'business' ? 'Organization' : 'Person',
    name: profile.display_name,
    alternateName: `@${profile.username}`,
    url,
    address: {
      '@type': 'PostalAddress',
      addressLocality: governorateLabel,
      addressCountry: 'EG',
    },
  };
  if (profile.bio) {
    mainEntity.description = profile.bio;
  }

  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url,
    name: profile.display_name,
    description,
    mainEntity,
  };

  return { metadata, jsonLd };
}

export function buildWebsiteJsonLd(
  origin: string,
  locale: string,
  brandName: string,
  description: string,
): Record<string, unknown> {
  const safeLocale = resolveSeoLocale(locale);
  const localeUrl = `${origin}/${safeLocale}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: brandName,
        url: origin,
        logo: `${origin}/brand/raketna-logo.png`,
        email: 'support@raketna.com',
      },
      {
        '@type': 'WebSite',
        name: brandName,
        url: localeUrl,
        inLanguage: safeLocale === 'ar' ? 'ar-EG' : 'en-EG',
        description,
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${localeUrl}?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };
}

export function buildFaqJsonLd(
  items: ReadonlyArray<{ question: string; answer: string }>,
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}
