import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { HeroSection } from '@/components/sections/hero-section';
import { HowItWorksSection } from '@/components/sections/how-it-works-section';
import { CommunityCtaSection } from '@/components/sections/community-cta-section';
import { CategoryShowcase } from './category-showcase';
import { MarketplaceResults } from './marketplace-results';
import { ProductGridSkeleton } from './product-grid-skeleton';
import { searchValues, type Query } from './public-data';
import { SearchPanel } from './search-panel';

export async function MarketplacePage({
  searchParams,
  demo = false,
}: {
  searchParams: Promise<Query>;
  demo?: boolean;
}) {
  const tBuyer = await getTranslations('buyer');
  const tMarket = await getTranslations('market');

  const params = await searchParams;
  const values = searchValues(params);
  const { q: query, category, sort } = values;

  return (
    <main id="main" className="container">
      <HeroSection />

      <SearchPanel
        query={query}
        category={category}
        sort={sort}
        values={demo ? undefined : values}
        base={demo ? '/demo' : '/'}
      />

      <CategoryShowcase
        query={query}
        category={category}
        sort={sort}
        base={demo ? '/demo' : '/'}
        values={values}
      />

      {/* Reserved placeholder for future Founding Business partner logos */}
      <section id="founders-strip" hidden aria-hidden="true" />

      <Suspense
        key={JSON.stringify({ values, demo })}
        fallback={
          <ProductGridSkeleton
            heading={tMarket('heading')}
            description={demo ? tMarket('subheading') : tBuyer('subheading')}
            note={demo ? tMarket('demo') : tBuyer('approvedOnly')}
            loadingLabel={tMarket('loading')}
          />
        }
      >
        <MarketplaceResults values={values} demo={demo} />
      </Suspense>

      <HowItWorksSection />

      <CommunityCtaSection />
    </main>
  );
}
