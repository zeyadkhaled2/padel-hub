'use client';

import { useState } from 'react';
import {
  ArrowRight,
  ShoppingBag,
  Heart,
  LayoutGrid,
  MapPin,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Link, useRouter } from '@/i18n/navigation';
import { MediaImage } from '@/components/ui/media-image';
import {
  EGYPT_GOVERNORATES,
  type EquipmentCategory,
} from '@/lib/domain/equipment';
import { RecentlyViewedStrip } from './recently-viewed-strip';
import type { SavedPostPreview } from './feed-store';
import type { MarketplaceSearchValues } from './types';

const SIDEBAR_CATEGORIES: EquipmentCategory[] = ['rackets', 'balls', 'shoes', 'accessories'];

function GearIcon({ category }: { category: EquipmentCategory }) {
  if (category === 'accessories') return <ShoppingBag size={18} />;
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      {category === 'rackets' ? (
        <g transform="rotate(40 12 12)">
          <ellipse cx="12" cy="8.5" rx="6" ry="7.2" />
          <path d="M12 16v6m-1 0h2M10 6h.1M14 6h.1M10 10h.1M14 10h.1M12 8h.1" />
        </g>
      ) : category === 'shoes' ? (
        <path d="M2 18V9l3-2c1 4 5 3 7 0l5 5 4 1q2 1 1 5H2Zm0-3h20m-8-6-2 2m4 0-2 2" />
      ) : (
        <><circle cx="12" cy="12" r="9.5" /><path d="M3 9q9 0 9-6m0 18q0-7 9-7" /></>
      )}
    </svg>
  );
}

function buildFeedFilterHref(
  current: MarketplaceSearchValues,
  patch: Partial<MarketplaceSearchValues>,
): string {
  const merged: MarketplaceSearchValues = {
    ...current,
    ...patch,
    page: '',
  };
  if (patch.category !== undefined && patch.category !== 'shoes') {
    merged.size = '';
  }
  if (patch.governorate !== undefined) merged.zone = '';
  if (patch.category && patch.category !== 'rackets' && merged.offer !== 'sale') merged.offer = '';
  const params = new URLSearchParams();
  const keys: (keyof MarketplaceSearchValues)[] = [
    'q',
    'category',
    'governorate',
    'zone',
    'brand',
    'condition',
    'offer',
    'size',
    'min',
    'max',
    'sort',
  ];
  for (const key of keys) {
    const val = merged[key]?.trim();
    if (val) params.set(key, val);
  }
  const qs = params.toString();
  return `/${qs ? `?${qs}` : ''}#equipment-heading`;
}

export function FeedLeftSidebar({ values }: { values: MarketplaceSearchValues }) {
  const router = useRouter();
  const tFeed = useTranslations('feed');
  const tMarket = useTranslations('market');
  const tAccount = useTranslations('account');
  const tEditor = useTranslations('listingEditor');
  const [pendingPatch, setPendingPatch] = useState<Partial<MarketplaceSearchValues> | null>(null);
  const [prevValuesKey, setPrevValuesKey] = useState(() => JSON.stringify(values));

  const valuesKey = JSON.stringify(values);
  if (prevValuesKey !== valuesKey) {
    setPrevValuesKey(valuesKey);
    setPendingPatch(null);
  }

  const effective = pendingPatch ? { ...values, ...pendingPatch } : values;
  const isSwapOpen = effective.offer === 'swap';

  function applyPatch(patch: Partial<MarketplaceSearchValues>) {
    setPendingPatch((prev) => ({ ...(prev ?? {}), ...patch }));
    router.push(buildFeedFilterHref(effective, patch));
  }

  return (
    <aside className="feed-sidebar feed-sidebar-left" aria-label={tFeed('categoriesHeading')}>
      <div className="feed-sidebar-card">
        <h2 className="feed-sidebar-title">{tFeed('categoriesHeading')}</h2>
        <nav className="feed-category-list" aria-label={tFeed('categoriesHeading')}>
          <button
            type="button"
            className={`feed-cat-btn${effective.category === '' ? ' is-active' : ''}`}
            aria-pressed={effective.category === ''}
            onClick={() => applyPatch({ category: '' })}
          >
            <span className="feed-cat-icon" aria-hidden>
              <LayoutGrid size={18} />
            </span>
            <span>{tFeed('allGear')}</span>
          </button>

          {SIDEBAR_CATEGORIES.map((cat) => {
            const active = effective.category === cat;
            return (
              <button
                key={cat}
                type="button"
                className={`feed-cat-btn${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => applyPatch({ category: active ? '' : cat })}
              >
                <span className="feed-cat-icon" aria-hidden><GearIcon category={cat} /></span>
                <span>{tMarket(cat)}</span>
              </button>
            );
          })}
        </nav>

        <hr className="feed-sidebar-divider" />

        <h2 className="feed-sidebar-title">{tMarket('filtersShort')}</h2>

        <label className="feed-sidebar-select-wrap">
          <MapPin size={16} className="feed-sidebar-select-icon" aria-hidden />
          <select
            aria-label={tFeed('locationFilter')}
            className="feed-sidebar-select"
            value={effective.governorate}
            onChange={(event) => applyPatch({ governorate: event.target.value })}
          >
            <option value="">{tFeed('allEgypt')}</option>
            {EGYPT_GOVERNORATES.map((slug) => (
              <option key={slug} value={slug}>
                {tAccount(`governorates.${slug}`)}
              </option>
            ))}
          </select>
        </label>

        {(!effective.category || effective.category === 'rackets') && <label className="feed-sidebar-check">
          <input
            type="checkbox"
            checked={isSwapOpen}
            onChange={(event) =>
              applyPatch({ offer: event.target.checked ? 'swap' : '' })
            }
          />
          <span>{tFeed('openToSwaps')}</span>
        </label>}

        <div className="feed-sidebar-conditions" role="group" aria-label={tFeed('conditionFilter')}>
          {(['new', 'used'] as const).map((cond) => {
            const active = effective.condition === cond;
            return (
              <button
                key={cond}
                type="button"
                aria-pressed={active}
                className={`feed-sidebar-cond-pill${active ? ' is-active' : ''}`}
                onClick={() => applyPatch({ condition: active ? '' : cond })}
              >
                {tEditor(cond)}
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}

export function FeedSavedSidebar({
  savedPosts,
  onRemove,
  busy,
  onOpenAll,
}: {
  savedPosts: SavedPostPreview[];
  onRemove: (id: string) => void;
  busy: boolean;
  onOpenAll: () => void;
}) {
  const tFeed = useTranslations('feed');
  const previewItems = savedPosts.slice(0, 4);

  return (
    <aside className="feed-sidebar feed-sidebar-right" aria-label={tFeed('savedHeading')}>
      <div className="feed-sidebar-card">
        <div className="feed-saved-head">
          <Heart size={18} className="feed-saved-head-icon" aria-hidden />
          <h2 className="feed-sidebar-title">{tFeed('savedHeading')}</h2>
          {savedPosts.length > 0 && (
            <span className="feed-saved-count">{savedPosts.length}</span>
          )}
        </div>

        {previewItems.length === 0 ? (
          <p className="feed-saved-empty">{tFeed('savedEmpty')}</p>
        ) : (
          <ul className="feed-saved-list">
            {previewItems.map((post) => (
              <li key={post.id} className="feed-saved-item">
                <Link
                  href={`/equipment/${post.id}`}
                  prefetch={false}
                  className="feed-saved-item-link"
                >
                  <span className="feed-saved-thumb">
                    {post.mediaId ? (
                      <MediaImage
                        src={`/api/media/${post.mediaId}?listing=${post.id}&variant=thumb`}
                        alt=""
                        width={64}
                        height={64}
                        iconSize={16}
                      />
                    ) : (
                      <LayoutGrid size={18} aria-hidden />
                    )}
                  </span>
                  <span className="feed-saved-copy">
                    <strong className="feed-saved-title">
                      <bdi>{post.title}</bdi>
                    </strong>
                    <span className="feed-saved-price">{post.priceLabel}</span>
                  </span>
                </Link>
                <button
                  type="button"
                  className="feed-saved-remove"
                  aria-label={tFeed('unsavePost')}
                  title={tFeed('unsavePost')}
                  disabled={busy} onClick={() => onRemove(post.id)}
                >
                  <X size={14} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="feed-saved-view-all" onClick={onOpenAll}>
          <span>{tFeed('savedAndRecent')}</span>
          <ArrowRight size={15} className="icon-directional" aria-hidden />
        </button>
      </div>
    </aside>
  );
}

export function SavedPostsSheet({
  open,
  onOpenChange,
  savedPosts,
  onRemove,
  busy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  savedPosts: SavedPostPreview[];
  onRemove: (id: string) => void;
  busy: boolean;
}) {
  const tFeed = useTranslations('feed');

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent closeLabel={tFeed('closeSaved')}>
        <SheetHeader>
          <SheetTitle>
            {tFeed('savedHeading')}
            {savedPosts.length > 0 ? ` (${savedPosts.length})` : ''}
          </SheetTitle>
          <SheetDescription>{tFeed('savedPreviewNote')}</SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {savedPosts.length === 0 ? (
            <div className="feed-saved-sheet-empty">
              <Heart size={28} aria-hidden />
              <p>{tFeed('savedEmpty')}</p>
            </div>
          ) : (
            <ul className="feed-saved-list is-sheet">
              {savedPosts.map((post) => (
                <li key={post.id} className="feed-saved-item">
                  <Link
                    href={`/equipment/${post.id}`}
                    prefetch={false}
                    className="feed-saved-item-link"
                    onClick={() => onOpenChange(false)}
                  >
                    <span className="feed-saved-thumb">
                      {post.mediaId ? (
                        <MediaImage
                          src={`/api/media/${post.mediaId}?listing=${post.id}&variant=thumb`}
                          alt=""
                          width={64}
                          height={64}
                          iconSize={16}
                        />
                      ) : (
                        <LayoutGrid size={18} aria-hidden />
                      )}
                    </span>
                    <span className="feed-saved-copy">
                      <strong className="feed-saved-title">
                        <bdi>{post.title}</bdi>
                      </strong>
                      <span className="feed-saved-price">{post.priceLabel}</span>
                      {post.locationLabel && (
                        <span className="feed-saved-loc">{post.locationLabel}</span>
                      )}
                    </span>
                  </Link>
                  <button
                    type="button"
                    className="feed-saved-remove"
                    aria-label={tFeed('unsavePost')}
                    title={tFeed('unsavePost')}
                    disabled={busy} onClick={() => onRemove(post.id)}
                  >
                    <X size={15} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <RecentlyViewedStrip onNavigate={() => onOpenChange(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
