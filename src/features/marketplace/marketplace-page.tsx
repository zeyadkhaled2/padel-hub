import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { HeroSection } from '@/components/sections/hero-section';
import { HowItWorksSection } from '@/components/sections/how-it-works-section';
import { CommunityCtaSection } from '@/components/sections/community-cta-section';
import { fetchViewerActiveShareState } from '@/features/profile/server';
import { ShareProfile } from '@/features/profile/share-profile';
import { MarketplaceResults } from './marketplace-results';
import { ProductGridSkeleton } from './product-grid-skeleton';
import { searchValues, type Query } from './public-data';
import { SearchPanel } from './search-panel';
import styles from './marketplace-home.module.css';

async function HeroShareTriggerServer() {
  const share = await fetchViewerActiveShareState();
  if (!share) return null;
  return (
    <ShareProfile
      username={share.username}
      publicId={share.publicId}
      variant="hero"
    />
  );
}

export async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const tMarket = await getTranslations('market');

  const params = await searchParams;
  const values = searchValues(params);
  const { q: query, category, sort } = values;

  return (
    <main id="main" className={`container ${styles.home}`}>
      <HeroSection
        shareTrigger={
          <Suspense fallback={null}>
            <HeroShareTriggerServer />
          </Suspense>
        }
      />

      <SearchPanel
        query={query}
        category={category}
        sort={sort}
        values={values}
        base="/"
      />

      {/* Reserved placeholder for future Founding Business partner logos */}
      <section id="founders-strip" hidden aria-hidden="true" />

      <Suspense
        key={JSON.stringify(values)}
        fallback={
          <ProductGridSkeleton
            heading={tMarket('heading')}
            loadingLabel={tMarket('loading')}
          />
        }
      >
        <MarketplaceResults values={values} />
      </Suspense>

      <HowItWorksSection />

      <CommunityCtaSection />
    </main>
  );
}
