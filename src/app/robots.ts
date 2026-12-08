import type { MetadataRoute } from 'next';
import { getSiteOrigin, isIndexableEnvironment } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  const origin = getSiteOrigin();

  if (!isIndexableEnvironment()) {
    return {
      rules: {
        userAgent: '*',
        disallow: '/',
      },
    };
  }

  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/api/media/'],
      disallow: [
        '/en/admin',
        '/ar/admin',
        '/en/account',
        '/ar/account',
        '/en/auth',
        '/ar/auth',
        '/en/demo',
        '/ar/demo',
        '/en/preview',
        '/ar/preview',
        '/api/admin/',
        '/api/analytics/',
        '/api/contact/',
        '/api/support-contact',
        '/api/listings/',
        '/api/profiles/',
      ],
    },
    sitemap: `${origin}/sitemap.xml`,
  };
}
