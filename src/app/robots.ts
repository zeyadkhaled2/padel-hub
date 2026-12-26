import type { MetadataRoute } from 'next';
import { getSiteOrigin, isIndexableEnvironment } from '@/lib/seo';

export const revalidate = 86400;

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
