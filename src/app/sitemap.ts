import type { MetadataRoute } from 'next';
import { searchPublic, searchValues } from '@/features/marketplace/public-data';
import { PAGE_SIZE } from '@/lib/domain/equipment';
import {
  buildLocaleAlternates,
  buildPublicMediaUrl,
  escapeXmlText,
  getSiteOrigin,
  isIndexableEnvironment,
} from '@/lib/seo';

export const revalidate = 3600;

const STATIC_ROUTES = [
  { path: '', changeFrequency: 'daily' as const, priority: 1 },
  { path: '/about', changeFrequency: 'monthly' as const, priority: 0.7 },
  { path: '/plans', changeFrequency: 'monthly' as const, priority: 0.7 },
  { path: '/privacy', changeFrequency: 'yearly' as const, priority: 0.3 },
  { path: '/terms', changeFrequency: 'yearly' as const, priority: 0.3 },
  { path: '/refund-policy', changeFrequency: 'yearly' as const, priority: 0.3 },
];

const MAX_SITEMAP_PAGES = 5;

function sitemapAlternates(path: string, origin: string) {
  const languages = buildLocaleAlternates('en', path, origin).languages;
  return {
    languages: {
      en: String(languages?.en ?? `${origin}/en${path}`),
      ar: String(languages?.ar ?? `${origin}/ar${path}`),
      'x-default': String(languages?.['x-default'] ?? `${origin}/en${path}`),
    },
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!isIndexableEnvironment()) {
    return [];
  }

  const origin = getSiteOrigin();
  const entries: MetadataRoute.Sitemap = [];

  for (const route of STATIC_ROUTES) {
    const alternates = sitemapAlternates(route.path, origin);
    for (const locale of ['en', 'ar'] as const) {
      entries.push({
        url: `${origin}/${locale}${route.path}`,
        changeFrequency: route.changeFrequency,
        priority: route.priority,
        alternates,
      });
    }
  }

  const seenListingIds = new Set<string>();
  const seenUsernames = new Set<string>();

  for (let page = 1; page <= MAX_SITEMAP_PAGES; page += 1) {
    const result = await searchPublic(searchValues({ page: String(page), sort: 'newest' }));
    if (result.status !== 'ok' || result.items.length === 0) break;

    for (const item of result.items) {
      if (!seenListingIds.has(item.id)) {
        seenListingIds.add(item.id);
        const path = `/equipment/${item.id}`;
        const alternates = sitemapAlternates(path, origin);
        const lastModified =
          item.published_at ?? item.last_confirmed_available_at ?? undefined;
        const images =
          item.media_ids.length > 0
            ? [
                escapeXmlText(
                  buildPublicMediaUrl(origin, item.id, item.media_ids[0], 'card'),
                ),
              ]
            : undefined;

        for (const locale of ['en', 'ar'] as const) {
          entries.push({
            url: `${origin}/${locale}${path}`,
            lastModified,
            changeFrequency: 'daily',
            priority: 0.8,
            alternates,
            images,
          });
        }
      }

      const username = item.seller.username;
      if (username && !seenUsernames.has(username)) {
        seenUsernames.add(username);
        const path = `/@${username}`;
        const alternates = sitemapAlternates(path, origin);

        for (const locale of ['en', 'ar'] as const) {
          entries.push({
            url: `${origin}/${locale}${path}`,
            changeFrequency: 'weekly',
            priority: 0.7,
            alternates,
          });
        }
      }
    }

    if (result.items.length < PAGE_SIZE) break;
  }

  return entries;
}
