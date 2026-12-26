import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CommunityPage } from '@/features/community/community-page';
import { buildLocaleAlternates } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'community' });
  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
    alternates: buildLocaleAlternates(locale, '/community'),
  };
}

export default async function LocalizedCommunityPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  setRequestLocale(locale);
  const rawTab = Array.isArray(query.tab) ? query.tab[0] : query.tab;
  const activeTab: 'ideas' | 'rewards' = rawTab === 'rewards' ? 'rewards' : 'ideas';
  return <CommunityPage activeTab={activeTab} />;
}
