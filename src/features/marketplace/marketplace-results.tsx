import { getLocale, getNow, getTranslations } from 'next-intl/server';
import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PadelEmptyMark } from '@/components/ui/padel-empty-mark';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
  getPaginationItems,
} from '@/components/ui/pagination';
import { Link } from '@/i18n/navigation';
import { MAX_PAGE, PAGE_SIZE } from '@/lib/domain/equipment';
import { formatAmount, formatRelativeTime, isPublishedTodayInCairo } from '@/lib/format';
import type { FeedPostItem } from './feed-store';
import { MarketplaceFeedShell } from './marketplace-feed-shell';
import { MarketplaceScrollRestore } from './marketplace-scroll-restore';
import { PublicCard } from './public-card';
import { readSavedPosts } from './saved-posts';
import { searchPublic } from './public-data';
import { resolveFreshnessPublishedAt } from './search';
import type { MarketplaceSearchValues } from './types';
import type { MarketplaceView } from './view-preference';

export async function MarketplaceResults({ values, initialView }: { values: MarketplaceSearchValues; initialView: MarketplaceView }) {
  const [tBuyer, tMarket, tEditor, tAccount, tFeed, locale, requestTime] = await Promise.all([
    getTranslations('buyer'),
    getTranslations('market'),
    getTranslations('listingEditor'),
    getTranslations('account'),
    getTranslations('feed'),
    getLocale(),
    getNow(),
  ]);
  const { q, category } = values;
  const query = q.trim();
  const base = '/';
  const hasActiveFilter = Boolean(
    category ||
      query ||
      values.governorate ||
      values.zone ||
      values.brand ||
      values.condition ||
      values.offer ||
      values.min ||
      values.max ||
      values.size,
  );
  const recoveryQuery = Object.fromEntries(
    Object.entries(values).filter(([key, value]) => value && !['q', 'page', 'snapshot'].includes(key)),
  );
  const [result, initialSaved] = await Promise.all([searchPublic(values, true), readSavedPosts()]);
  const featuredCount = result.status === 'ok' ? result.featuredCount ?? 0 : 0;
  const snapshot = result.status === 'ok' ? result.snapshot : undefined;
  const totalCount = result.total;
  const showResultCount = hasActiveFilter;
  const totalPages =
    result.status === 'ok'
      ? Math.min(MAX_PAGE, Math.ceil(result.total / PAGE_SIZE))
      : 0;
  const rawPage = Number(values.page) || 1;
  const currentPage = totalPages > 0 ? Math.max(1, Math.min(rawPage, totalPages)) : 1;
  const referenceTime = requestTime.getTime();
  const freshPublishedAt =
    result.status === 'ok'
      ? resolveFreshnessPublishedAt({
          currentPage,
          latestPublishedAt: result.latestPublishedAt,
          items: result.items,
          referenceTime,
        })
      : null;
  const newestRelative = freshPublishedAt
    ? formatRelativeTime(freshPublishedAt, locale, referenceTime)
    : null;
  const todayPinnedCount =
    result.status === 'ok' && currentPage === 1 && !hasActiveFilter && values.sort === ''
      ? result.todayPinnedCount ?? 0
      : 0;
  const paginationItems = getPaginationItems(currentPage, totalPages);
  const pageLink = (next: number) => ({
    pathname: base,
    query: Object.fromEntries(
      Object.entries({ ...values, snapshot: snapshot ? String(snapshot) : '', page: next > 1 ? String(next) : '' }).filter(([, v]) => v !== ''),
    ),
    hash: 'equipment-heading',
  });

  const feedItems: FeedPostItem[] =
    result.status === 'ok'
      ? result.items.map((listing) => {
          const locationLabel =
            listing.zone_slug && listing.zone_slug !== 'other'
              ? tAccount(`zones.${listing.zone_slug}`)
              : tAccount(`governorates.${listing.governorate_slug}`);
          const priceLabel =
            listing.price_egp === null
              ? tEditor('swap')
              : tMarket('price', { amount: formatAmount(listing.price_egp, locale) });
          const openToSwapLabel =
            listing.offer_type === 'both'
              ? tFeed('openToSwap')
              : listing.offer_type === 'swap'
                ? tEditor('swap')
                : null;
          return {
            id: listing.id,
            title: listing.title,
            description: listing.description,
            category: listing.category,
            categoryLabel: tMarket(listing.category),
            condition: listing.condition,
            conditionLabel: tEditor(listing.condition),
            offerType: listing.offer_type,
            openToSwapLabel,
            priceLabel,
            priceEgp: listing.price_egp,
            isNegotiable: listing.is_negotiable,
            negotiableLabel: tMarket('negotiable'),
            locationLabel,
            relativeTime: formatRelativeTime(listing.published_at, locale, referenceTime),
            todayLabel: isPublishedTodayInCairo(listing.published_at, referenceTime) ? tBuyer('today') : null,
            mediaIds: listing.media_ids,
            sellerDisplayName: listing.seller.display_name,
            sellerUsername: listing.seller.username,
            sellerAccountType: listing.seller.account_type,
            sellerBadgeLabel:
              listing.seller.account_type === 'business' ? tAccount('business') : null,
            sellerAvatarPreset: listing.seller.avatar_preset ?? null,
            sellerAvatarMediaId: listing.seller.avatar_media_id ?? null,
            whatsappHref: `/api/contact/${listing.id}?locale=${locale}`,
            brandModel: [listing.brand_custom ?? listing.brand_slug, listing.model].filter(Boolean).join(' ') || null,
            racketShape: listing.racket_shape ?? null,
            racketWeightGrams: listing.racket_weight_grams ?? null,
            shapeLabel: listing.racket_shape ? tEditor(`shapes.${listing.racket_shape}`) : null,
            weightLabel: listing.racket_weight_grams ? `${listing.racket_weight_grams} g` : null,
            yearLabel: listing.racket_year ? String(listing.racket_year) : null,
            shoeSizeLabel: listing.shoe_size_eu ? `EU ${listing.shoe_size_eu}` : null,
            swapPreference: listing.swap_preference ?? null,
          };
        })
      : [];

  const gridSlot =
    result.status === 'ok' && result.items.length > 0 ? (
      <div className="listing-grid">
        {result.items.slice(featuredCount).map((listing, index) => (
          <PublicCard
            key={listing.id}
            listing={listing}
            showUsedCondition
            showSave
            priority={index < 2}
            referenceTime={referenceTime}
          />
        ))}
      </div>
    ) : null;

  const emptyOrErrorSlot =
    result.status !== 'ok' ? (
      <p role="alert" className="form-notice">
        {tBuyer(result.status === 'invalid' ? 'invalidSearch' : 'unavailable')}
      </p>
    ) : !hasActiveFilter ? (
      <div className="empty-state">
        <PadelEmptyMark />
        <h3>{tBuyer('emptyNoFilter')}</h3>
        <p>{tBuyer('emptyNoFilterHint')}</p>
        <Button asChild variant="primary">
          <Link prefetch={false} href="/account/listings">
            {tMarket('heroSellCta')}
          </Link>
        </Button>
      </div>
    ) : (
      <div className="empty-state">
        <PadelEmptyMark />
        <h3>{query ? tBuyer('emptyQueryTitle', { query }) : tBuyer('emptyFiltersTitle')}</h3>
        <p>{query ? tBuyer('emptyQueryHint') : tBuyer('emptyFiltersHint')}</p>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <Button asChild variant="primary">
            <Link
              prefetch={false}
              href={{
                pathname: base,
                query: query ? recoveryQuery : (values.sort ? { sort: values.sort } : undefined),
                hash: 'equipment-heading',
              }}
            >
              {query ? tMarket('clearSearch') : tBuyer('clearFilters')}
            </Link>
          </Button>
          <Button asChild variant="secondary">
            <a
              href={`/api/support-contact?plan=request&locale=${locale}${(() => {
                const summary = [
                  query?.trim(),
                  category ? tMarket(category) : '',
                  values.brand ? values.brand.replace(/-/g, ' ') : '',
                  values.size ? tMarket('euSizeShort', { size: values.size }) : '',
                ]
                  .filter(Boolean)
                  .join(' · ');
                return summary ? `&q=${encodeURIComponent(summary)}` : '';
              })()}`}
              rel="nofollow"
            >
              <MessageCircle size={16} aria-hidden />
              <span>{tBuyer('requestGearCta')}</span>
            </a>
          </Button>
          {category !== 'rackets' && (
            <Button asChild variant="secondary">
              <Link
                prefetch={false}
                href={{ pathname: base, query: { category: 'rackets' }, hash: 'equipment-heading' }}
              >
                {tBuyer('browseRackets')}
              </Link>
            </Button>
          )}
        </div>
      </div>
    );

  const paginationSlot =
    totalPages > 1 ? (
      <Pagination aria-label={tBuyer('pages')} className="mt-8">
        <PaginationContent>
          {currentPage > 1 && (
            <PaginationItem>
              <PaginationPrevious
                href={pageLink(currentPage - 1)}
                label={tBuyer('previous')}
              />
            </PaginationItem>
          )}
          {paginationItems.map((item, idx) =>
            item === 'ellipsis' ? (
              <PaginationItem key={`ellipsis-${idx}`}>
                <PaginationEllipsis label={tBuyer('pages')} />
              </PaginationItem>
            ) : (
              <PaginationItem key={item}>
                <PaginationLink
                  href={pageLink(item)}
                  isActive={item === currentPage}
                >
                  {item.toLocaleString(locale)}
                </PaginationLink>
              </PaginationItem>
            ),
          )}
          {currentPage < totalPages && (
            <PaginationItem>
              <PaginationNext
                href={pageLink(currentPage + 1)}
                label={tBuyer('next')}
              />
            </PaginationItem>
          )}
        </PaginationContent>
      </Pagination>
    ) : null;

  return (
    <section className="market-section" aria-labelledby="equipment-heading">
      <MarketplaceScrollRestore />
      <MarketplaceFeedShell
        initialSaved={initialSaved}
        initialView={initialView}
        values={values}
        feedItems={feedItems}
        featuredCount={featuredCount}
        todayPinnedCount={todayPinnedCount}
        hasActiveFilter={hasActiveFilter}
        showResultCount={showResultCount}
        totalCount={totalCount}
        newestRelative={newestRelative}
        gridSlot={gridSlot}
        emptyOrErrorSlot={emptyOrErrorSlot}
        paginationSlot={paginationSlot}
      />
    </section>
  );
}
