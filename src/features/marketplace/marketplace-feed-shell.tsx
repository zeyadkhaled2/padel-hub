'use client';

import {
  useState,
  useEffect,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Heart, LayoutGrid, ListRestart, Rows3 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { readSavedPosts, setPostSaved, type SavedState } from './saved-posts';
import { Link, useRouter } from '@/i18n/navigation';
import { CompareTray } from './compare-tray';
import { FeaturedRow } from './featured-row';
import { GridSaveContext } from './grid-save-button';
import { FeedPostCard } from './feed-post-card';
import { FeedLeftSidebar, FeedSavedSidebar, SavedPostsSheet } from './feed-sidebars';
import { FindMyRacketDialog } from './find-my-racket';
import { RecentlyViewedStrip } from './recently-viewed-strip';
import {
  getMarketplaceViewSnapshot,
  setMarketplaceView,
  subscribeMarketplaceView,
  type FeedPostItem,
  type MarketplaceView,
} from './feed-store';
import type { MarketplaceSearchValues } from './types';
import styles from './marketplace-home.module.css';

interface MarketplaceFeedShellProps {
  initialSaved: SavedState;
  initialView: MarketplaceView;
  values: MarketplaceSearchValues;
  feedItems: FeedPostItem[];
  featuredCount: number;
  hasActiveFilter: boolean;
  showResultCount: boolean;
  totalCount: number;
  newestRelative: string | null;
  gridSlot: ReactNode;
  emptyOrErrorSlot: ReactNode;
  paginationSlot: ReactNode;
  storefrontShareSlot?: ReactNode;
}

export function MarketplaceFeedShell({
  initialSaved,
  initialView,
  values,
  feedItems,
  featuredCount,
  hasActiveFilter,
  showResultCount,
  totalCount,
  newestRelative,
  gridSlot,
  emptyOrErrorSlot,
  paginationSlot,
  storefrontShareSlot,
}: MarketplaceFeedShellProps) {
  const tFeed = useTranslations('feed');
  const tMarket = useTranslations('market');
  const [savedSheetOpen, setSavedSheetOpen] = useState(false);

  const view = useSyncExternalStore(
    subscribeMarketplaceView,
    () => getMarketplaceViewSnapshot(initialView),
    () => initialView,
  );

  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<'saveError' | 'inactive' | null>(null);
  const revision = useRef(0);
  const savedPosts = saved.posts;
  const mobileSwitcher = useRef<HTMLButtonElement>(null);
  const restoreSwitcherFocus = useRef(false);
  const nextView: MarketplaceView = view === 'feed' ? 'grid' : 'feed';
  const NextViewIcon = nextView === 'grid' ? LayoutGrid : Rows3;

  useEffect(() => {
    if (view === getMarketplaceViewSnapshot(initialView)) {
      delete document.documentElement.dataset.marketplaceViewBoot;
    }
  }, [view, initialView]);

  useEffect(() => {
    if (!restoreSwitcherFocus.current) return;
    restoreSwitcherFocus.current = false;
    mobileSwitcher.current?.focus({ preventScroll: true });
  }, [view]);

  useEffect(() => {
    if (busy || saved.status === 'guest') return;
    let disposed = false;
    const refresh = async () => {
      if (document.hidden) return;
      const ticket = ++revision.current;
      try {
        const latest = await readSavedPosts();
        if (!disposed && ticket === revision.current) setSaved(latest);
      } catch {
        if (!disposed && ticket === revision.current) setMessage('saveError');
      }
    };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [busy, saved.status]);

  async function changeSaved(id: string, next: boolean) {
    if (busy) return;
    if (saved.status === 'guest') return router.push('/auth/signin');
    revision.current++;
    setBusy(true);
    setMessage(null);
    try {
      const result = await setPostSaved(id, next);
      if (result === 'guest') {
        setSaved({ status: 'guest', posts: [] });
        router.push('/auth/signin');
        return;
      }
      if (result === 'error') return setMessage('saveError');
      if (result === 'inactive') setMessage('inactive');
      const item = feedItems.find((post) => post.id === id);
      const rest = savedPosts.filter((post) => post.id !== id);
      if (result === 'ok' && next && item) {
        rest.unshift({ id, title: item.title, locationLabel: item.locationLabel,
          priceLabel: item.priceLabel, mediaId: item.mediaIds[0] ?? null });
      }
      setSaved({ status: 'ready', posts: rest });
    } catch {
      setMessage('saveError');
    } finally {
      setBusy(false);
    }
  }

  const savedIds = new Set(savedPosts.map((post) => post.id));

  function handleSwitcherKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      setMarketplaceView(nextView);
    }
  }

  const featured = featuredCount > 0 && (
    <FeaturedRow
      items={feedItems.slice(0, featuredCount)}
      savedIds={savedIds}
      busy={busy}
      onSave={(id) => changeSaved(id, !savedIds.has(id))}
    />
  );

  const topToolbar = (
    <>
      <div className={`section-heading feed-top-bar ${styles.feedToolbar}`}>
        <div className={`feed-top-heading ${styles.feedHeadingGroup}`}>
          <h1 id="equipment-heading" className="feed-page-title">
            {view === 'feed' ? tFeed('heading') : tMarket('browseHeading')}
          </h1>
          {storefrontShareSlot}
        </div>

        <div className="section-heading-meta feed-top-controls">
          {newestRelative && (
            <span className="live-freshness-pill">
              <span className="live-freshness-dot" aria-hidden="true">
                <span className="live-freshness-ring" />
              </span>
              <span>{tMarket('updatedAgo', { time: newestRelative })}</span>
            </span>
          )}

          {hasActiveFilter && (
            <Link
              prefetch={false}
              href={{ pathname: '/', hash: 'equipment-heading' }}
              className="category-link"
              aria-label={tMarket('all')}
              title={tMarket('all')}
            >
              <ListRestart size={18} aria-hidden />
              <span>{tMarket('all')}</span>
            </Link>
          )}

          {showResultCount && (
            <span className="result-count">
              {tMarket('count', { count: totalCount })}
            </span>
          )}

          <FindMyRacketDialog items={feedItems} />

          <button
            type="button"
            className={`feed-saved-mobile-btn${savedPosts.length > 0 ? ' has-saved' : ''}`}
            aria-label={tFeed('openSaved', { count: savedPosts.length })}
            title={tFeed('savedHeading')}
            onClick={() => setSavedSheetOpen(true)}
          >
            <Heart size={18} aria-hidden />
            {savedPosts.length > 0 && (
              <span className="feed-saved-mobile-badge" aria-hidden="true">
                {savedPosts.length}
              </span>
            )}
          </button>

          <button
            ref={mobileSwitcher}
            type="button"
            className="feed-saved-mobile-btn feed-view-mobile-switch"
            aria-label={tFeed(nextView === 'grid' ? 'gridView' : 'feedView')}
            data-view-target={nextView}
            onClick={() => {
              restoreSwitcherFocus.current =
                document.activeElement === mobileSwitcher.current;
              setMarketplaceView(nextView);
            }}
          >
            <NextViewIcon size={17} aria-hidden />
            <span>{tFeed(nextView === 'grid' ? 'gridViewShort' : 'feedViewShort')}</span>
          </button>

          <div
            className="view-switcher"
            role="group"
            aria-label={tFeed('viewSwitcherLabel')}
            onKeyDown={handleSwitcherKeyDown}
          >
            <button
              type="button"
              className={`view-switcher-btn${view === 'feed' ? ' is-active' : ''}`}
              aria-label={tFeed('feedView')}
              title={tFeed('feedView')}
              aria-pressed={view === 'feed'}
              data-view-option="feed"
              onClick={() => setMarketplaceView('feed')}
            >
              <Rows3 size={17} aria-hidden />
            </button>
            <button
              type="button"
              className={`view-switcher-btn${view === 'grid' ? ' is-active' : ''}`}
              aria-label={tFeed('gridView')}
              title={tFeed('gridView')}
              aria-pressed={view === 'grid'}
              data-view-option="grid"
              onClick={() => setMarketplaceView('grid')}
            >
              <LayoutGrid size={17} aria-hidden />
            </button>
          </div>
        </div>
      </div>
      {(message || saved.status === 'error') && <p role="alert">{tFeed(message ?? 'saveError')}</p>}
    </>
  );

  return (
    <>
      {view === 'feed' ? (
        <div className="feed-workspace" data-marketplace-view="feed">
          <FeedLeftSidebar values={values} />

          <div className="feed-center-column">
            {topToolbar}
            <RecentlyViewedStrip />
            {featured}

            {feedItems.length > 0 ? (
              <div className="feed-stream">
                {feedItems.slice(featuredCount).map((item, index) => (
                  <FeedPostCard
                    key={item.id}
                    item={item}
                    busy={busy}
                    onSave={() => changeSaved(item.id, !savedIds.has(item.id))}
                    isSaved={savedIds.has(item.id)}
                    priority={index === 0}
                  />
                ))}
              </div>
            ) : (
              emptyOrErrorSlot
            )}

            {paginationSlot}
          </div>

          <FeedSavedSidebar
            savedPosts={savedPosts} busy={busy} onRemove={(id) => changeSaved(id, false)}
            onOpenAll={() => setSavedSheetOpen(true)}
          />
        </div>
      ) : (
        <div className="grid-workspace" data-marketplace-view="grid">
          <FeedLeftSidebar values={values} />
          <div className={styles.gridResults}>
            {topToolbar}
            <RecentlyViewedStrip />
            {featured}
            {feedItems.length > 0 ? (
              <GridSaveContext.Provider value={{
                savedIds,
                busy,
                toggle: (id) => changeSaved(id, !savedIds.has(id)),
              }}>
                {gridSlot}
              </GridSaveContext.Provider>
            ) : emptyOrErrorSlot}
            {paginationSlot}
          </div>
        </div>
      )}

      <SavedPostsSheet
        open={savedSheetOpen}
        onOpenChange={setSavedSheetOpen}
        savedPosts={savedPosts} busy={busy} onRemove={(id) => changeSaved(id, false)}
      />

      <CompareTray />
    </>
  );
}
