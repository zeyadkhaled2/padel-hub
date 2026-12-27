import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { IosInterestPrompt } from '@/features/ios-interest/prompt';
import { surveyConfig } from '@/features/ios-interest/server';
import { getTranslations } from 'next-intl/server';
import { HowItWorksSection } from '@/components/sections/how-it-works-section';
import { CommunityCtaSection } from '@/components/sections/community-cta-section';
import { WelcomeGiftSlot } from '@/features/rewards/welcome-gift-slot';
import { MarketplaceResults } from './marketplace-results';
import { FeedStreamSkeleton, ProductGridSkeleton } from './product-grid-skeleton';
import { searchValues, type Query } from './public-data';
import { SearchPanel } from './search-panel';
import styles from './marketplace-home.module.css';
import { DEFAULT_MARKETPLACE_VIEW, MARKETPLACE_VIEW_KEY, marketplaceViewBootstrap, parseMarketplaceView } from './view-preference';

export async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const [tMarket, tFeed, cookieJar] = await Promise.all([
    getTranslations('market'),
    getTranslations('feed'),
    cookies(),
  ]);
  const initialView = parseMarketplaceView(cookieJar.get(MARKETPLACE_VIEW_KEY)?.value) ?? DEFAULT_MARKETPLACE_VIEW;

  const survey = surveyConfig();
  const params = await searchParams;
  const values = searchValues(params);
  const { q: query, category, sort } = values;
  const welcomeGiftReturn = params.welcome_gift === '1';

  return (
    <main id="main" className={`container ${styles.home}`}>
      <script dangerouslySetInnerHTML={{ __html: marketplaceViewBootstrap(initialView) }} />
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
          initialView === 'grid' ? (
            <div data-marketplace-grid-loading>
              <ProductGridSkeleton heading={tMarket('browseHeading')} loadingLabel={tMarket('loading')} />
            </div>
          ) : (
            <div data-marketplace-feed-loading>
              <FeedStreamSkeleton heading={tFeed('heading')} loadingLabel={tMarket('loading')} />
            </div>
          )
        }
      >
        <MarketplaceResults values={values} initialView={initialView} />
      </Suspense>

      <HowItWorksSection />

      <CommunityCtaSection />
      <Suspense fallback={null}>
        <WelcomeGiftSlot forceShow={welcomeGiftReturn} />
      </Suspense>
      {survey && <IosInterestPrompt delayMs={survey.origin.startsWith('http://') ? 1_000 : 16_000} />}
    </main>
  );
}
