import { Suspense } from 'react';
import { IosInterestPrompt } from '@/features/ios-interest/prompt';
import { surveyConfig } from '@/features/ios-interest/server';
import { getTranslations } from 'next-intl/server';
import { HowItWorksSection } from '@/components/sections/how-it-works-section';
import { CommunityCtaSection } from '@/components/sections/community-cta-section';
import { MarketplaceResults } from './marketplace-results';
import { ProductGridSkeleton } from './product-grid-skeleton';
import { searchValues, type Query } from './public-data';
import { SearchPanel } from './search-panel';
import styles from './marketplace-home.module.css';

export async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const tFeed = await getTranslations('feed');
  const tMarket = await getTranslations('market');

  const survey = surveyConfig();
  const params = await searchParams;
  const values = searchValues(params);
  const { q: query, category, sort } = values;

  return (
    <main id="main" className={`container ${styles.home}`}>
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
            heading={tFeed('heading')}
            loadingLabel={tMarket('loading')}
          />
        }
      >
        <MarketplaceResults values={values} />
      </Suspense>

      <HowItWorksSection />

      <CommunityCtaSection />
      {survey && <IosInterestPrompt delayMs={survey.origin.startsWith('http://') ? 1_000 : 16_000} />}
    </main>
  );
}
