'use client';
/* eslint-disable @next/next/no-img-element -- Owner listing thumbnails bypass the shared image optimizer. */

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertTriangle,
  Archive,
  ArrowLeftRight,
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Eye,
  ImagePlus,
  MoreHorizontal,
  PackageOpen,
  Pencil,
  RotateCcw,
  Share2,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Link } from '@/i18n/navigation';
import {
  MAX_LISTING_PHOTOS,
  MIN_LISTING_PHOTOS,
  canMarkListingSold,
  canMarkListingTraded,
  isListingArchivable,
  isListingDeletable,
  isListingEditable,
  isListingRelistable,
  isListingWithdrawable,
  meetsListingPhotoRules,
  type ListingStatus,
} from '@/lib/domain/equipment';
import { formatAmount } from '@/lib/format';
import {
  buildListingStoryCardDataUrl,
  shareOrDownloadListingStoryCard,
} from '@/features/marketplace/story-card';
import { runDashboardListingAction } from './actions';
import type { ListingEditorMessage, OwnerListingSummary } from './types';

type StatusFilter =
  | 'all'
  | 'active'
  | 'pending'
  | 'rejected'
  | 'draft'
  | 'completed'
  | 'archived';

const PUBLIC_PREVIEW_STATUSES: readonly ListingStatus[] = ['active', 'reserved', 'sold', 'traded'];

function matchesStatusFilter(status: ListingStatus, filter: StatusFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'completed') return status === 'sold' || status === 'traded';
  if (filter === 'archived') return status === 'archived' || status === 'removed';
  return status === filter;
}

export function SellerListingsBoard({
  readOnly = false,
  initialItems,
  hasProfile,
  profileReadyForPublic,
}: {
  readOnly?: boolean;
  initialItems: OwnerListingSummary[];
  hasProfile: boolean;
  profileReadyForPublic: boolean;
}) {
  const t = useTranslations('listingEditor');
  const photos = useTranslations('photos');
  const market = useTranslations('market');
  const buyer = useTranslations('buyer');
  const locale = useLocale();
  const router = useRouter();

  const [items, setItems] = useState<OwnerListingSummary[]>(initialItems);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [statsOpen, setStatsOpen] = useState(false);
  const [completedOpen, setCompletedOpen] = useState(false);
  const [busyListingId, setBusyListingId] = useState<string | null>(null);
  const [storyBusyId, setStoryBusyId] = useState<string | null>(null);
  const [storyDoneId, setStoryDoneId] = useState<string | null>(null);
  const [actionMenuListingId, setActionMenuListingId] = useState<string | null>(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [confirmingEditId, setConfirmingEditId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    message: ListingEditorMessage;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const counts = useMemo(() => {
    const map = {
      all: items.length,
      active: 0,
      pending: 0,
      rejected: 0,
      draft: 0,
      sold: 0,
      traded: 0,
      completed: 0,
      archived: 0,
    };
    for (const item of items) {
      if (item.status === 'active') map.active++;
      else if (item.status === 'pending') map.pending++;
      else if (item.status === 'rejected') map.rejected++;
      else if (item.status === 'draft') map.draft++;
      else if (item.status === 'sold') {
        map.sold++;
        map.completed++;
      } else if (item.status === 'traded') {
        map.traded++;
        map.completed++;
      } else if (item.status === 'archived' || item.status === 'removed') {
        map.archived++;
      }
    }
    return map;
  }, [items]);

  const filteredItems = useMemo(
    () => items.filter((item) => matchesStatusFilter(item.status, filter)),
    [items, filter],
  );
  const completedItems = useMemo(
    () =>
      filter === 'all'
        ? filteredItems.filter((item) => item.status === 'sold' || item.status === 'traded')
        : [],
    [filteredItems, filter],
  );
  const visibleItems = useMemo(
    () =>
      filter === 'all'
        ? filteredItems.filter((item) => item.status !== 'sold' && item.status !== 'traded')
        : filteredItems,
    [filteredItems, filter],
  );

  function triggerLifecycleAction(
    item: OwnerListingSummary,
    intent: 'delete' | 'sold' | 'traded' | 'archive' | 'relist' | 'reopen' | 'withdraw',
    navigateToEditor = false,
  ) {
    if (readOnly) return;
    setBusyListingId(item.id);
    setConfirmingDeleteId(null);
    setConfirmingEditId(null);
    setFeedback(null);
    const form = new FormData();
    form.set('id', item.id);
    form.set('version', String(item.version));
    form.set('intent', intent);

    startTransition(async () => {
      try {
        const result = await runDashboardListingAction(locale, form);
        if (result.ok) {
          setActionMenuListingId(null);
          if ('deletedId' in result) {
            setItems((previous) => previous.filter((entry) => entry.id !== result.deletedId));
            setFeedback({ kind: 'success', message: 'deleted' });
            router.refresh();
            return;
          }
          setItems((previous) =>
            previous.map((entry) =>
              entry.id === item.id
                ? {
                    ...entry,
                    status: result.listing.status,
                    version: result.listing.version,
                    rejection_reason:
                      result.listing.status === 'rejected' ? entry.rejection_reason : null,
                  }
                : entry,
            ),
          );
          if (navigateToEditor) {
            router.push(`/${locale}/account/listings/${item.id}`);
            return;
          }
          if (intent === 'sold' || intent === 'traded') {
            setCompletedOpen(true);
          }
          setFeedback({ kind: 'success', message: result.message });
          router.refresh();
        } else {
          setFeedback({ kind: 'error', message: result.message });
        }
      } catch {
        setFeedback({ kind: 'error', message: 'unavailable' });
      } finally {
        setBusyListingId(null);
      }
    });
  }

  const filterTabs: { id: StatusFilter; label: string; count: number }[] = [
    { id: 'all', label: t('dashboardFilterAll'), count: counts.all },
    { id: 'active', label: t('active'), count: counts.active },
    { id: 'pending', label: t('pending'), count: counts.pending },
    { id: 'rejected', label: t('rejected'), count: counts.rejected },
    { id: 'draft', label: t('draft'), count: counts.draft },
    { id: 'completed', label: t('dashboardFilterCompleted'), count: counts.completed },
    { id: 'archived', label: t('archived'), count: counts.archived },
  ];

  async function handleExportStoryCard(item: OwnerListingSummary) {
    if (storyBusyId || typeof window === 'undefined') return;
    setStoryBusyId(item.id);
    try {
      const origin = window.location.origin;
      const listingUrl = `${origin}/${locale}/equipment/${item.id}`;
      const title = item.title?.trim() || t(item.category);
      const priceLabel =
        item.price_egp === null
          ? buyer('swapOnlyLabel')
          : market('price', { amount: formatAmount(item.price_egp, locale) });

      const storyDataUrl = await buildListingStoryCardDataUrl({
        listingId: item.id,
        origin,
        listingUrl,
        title,
        photoUrl: item.cover_media_id
          ? `/api/media/${item.cover_media_id}?listing=${item.id}&variant=card`
          : null,
        priceLabel,
        conditionLabel: item.condition ? t(item.condition) : null,
        offerLabel: item.offer_type ? t(item.offer_type) : null,
        locationLabel: null,
        sellerHandle: null,
        scanHint: buyer('storyCardScanHint'),
        isRtl: locale === 'ar',
      });
      const outcome = await shareOrDownloadListingStoryCard({
        storyDataUrl,
        listingId: item.id,
        shareTitle: title,
        listingUrl,
      });
      if (outcome.kind === 'shared' || outcome.kind === 'downloaded') {
        setStoryDoneId(item.id);
        window.setTimeout(() => {
          setStoryDoneId((prev) => (prev === item.id ? null : prev));
        }, 2800);
      }
    } finally {
      setStoryBusyId(null);
    }
  }

  function renderListingCard(item: OwnerListingSummary, index: number) {
    const displayTitle = item.title || `${photos(item.category)} · ${index + 1}`;
    const editable = isListingEditable(item.status);
    const canPreview =
      profileReadyForPublic && PUBLIC_PREVIEW_STATUSES.includes(item.status);
    const busy = isPending && busyListingId === item.id;
    const needsMorePhotos = editable && item.photo_count < MIN_LISTING_PHOTOS;
    const hasExcessPhotos = editable && item.photo_count > MAX_LISTING_PHOTOS;
    const relistable = isListingRelistable(item.status);
    const relistPhotoValid = meetsListingPhotoRules(item.photo_count);
    const photoBadgeWarn = needsMorePhotos || hasExcessPhotos || (relistable && !relistPhotoValid);

    return (
      <li key={item.id} className="seller-listing-card">
                    <Link
                      href={`/account/listings/${item.id}`}
                      className="seller-listing-thumb"
                      aria-hidden="true"
                      tabIndex={-1}
                    >
                      {item.cover_media_id ? (
                        <img
                          src={`/api/media/${item.cover_media_id}?variant=card`}
                          alt=""
                          width={320}
                          height={240}
                          loading={index < 6 ? 'eager' : 'lazy'}
                        />
                      ) : (
                        <span className="seller-thumb-placeholder">
                          <Camera size={24} />
                          <span>{t('dashboardNoPhoto')}</span>
                        </span>
                      )}
                      <span
                        dir="ltr"
                        className={`seller-thumb-count${photoBadgeWarn ? ' is-warn' : ''}`}
                      >
                        {item.photo_count} / {MAX_LISTING_PHOTOS}
                      </span>
                    </Link>

                    <div className="seller-listing-body">
                      <div className="seller-listing-top">
                        <div className="card-tags">
                          <span className={`seller-status-badge is-${item.status}`}>
                            {item.status === 'active' && <CheckCircle2 size={13} aria-hidden />}
                            {item.status === 'pending' && <Clock size={13} aria-hidden />}
                            {item.status === 'rejected' && <AlertTriangle size={13} aria-hidden />}
                            {item.status === 'archived' && <Archive size={13} aria-hidden />}
                            <span>{t(item.status)}</span>
                          </span>
                          <span className="card-meta-tag">{photos(item.category)}</span>
                          {item.condition && (
                            <span className={`condition is-${item.condition}`}>
                              {t(item.condition)}
                            </span>
                          )}
                          {item.offer_type && (
                            <span className="card-meta-tag">{t(item.offer_type)}</span>
                          )}
                        </div>

                        <p className="seller-listing-price">
                          {item.offer_type === 'swap' ? (
                            <span className="seller-price-swap">{t('swap')}</span>
                          ) : item.price_egp !== null ? (
                            <>
                              <span>{market('price', { amount: formatAmount(item.price_egp, locale) })}</span>
                              {item.is_negotiable && (
                                <span className="card-negotiable-tag">{market('negotiable')}</span>
                              )}
                            </>
                          ) : (
                            <span className="seller-price-unset">{t('dashboardPriceUnset')}</span>
                          )}
                        </p>
                      </div>

                      <h3 className="seller-listing-title">
                        <Link href={`/account/listings/${item.id}`}>
                          <bdi>{displayTitle}</bdi>
                        </Link>
                      </h3>

                      {editable && needsMorePhotos && (
                        <p className="seller-photo-alert">
                          <ImagePlus size={14} aria-hidden />
                          <span>
                            {t('dashboardPhotosNeeded', {
                              current: item.photo_count,
                              min: MIN_LISTING_PHOTOS,
                              max: MAX_LISTING_PHOTOS,
                            })}
                          </span>
                        </p>
                      )}

                      {editable && hasExcessPhotos && (
                        <p className="seller-photo-alert">
                          <AlertTriangle size={14} aria-hidden />
                          <span>
                            {t('dashboardPhotosExcess', {
                              current: item.photo_count,
                              excess: item.photo_count - MAX_LISTING_PHOTOS,
                              min: MIN_LISTING_PHOTOS,
                              max: MAX_LISTING_PHOTOS,
                            })}
                          </span>
                        </p>
                      )}

                      {relistable && !relistPhotoValid && (
                        <p className="seller-photo-alert">
                          <AlertTriangle size={14} aria-hidden />
                          <span>
                            {item.photo_count < MIN_LISTING_PHOTOS
                              ? t('relistPhotoTooFew', {
                                  count: item.photo_count,
                                  min: MIN_LISTING_PHOTOS,
                                  max: MAX_LISTING_PHOTOS,
                                })
                              : t('relistPhotoTooMany', {
                                  count: item.photo_count,
                                  min: MIN_LISTING_PHOTOS,
                                  max: MAX_LISTING_PHOTOS,
                                })}
                          </span>
                        </p>
                      )}

                      {item.status === 'rejected' && item.rejection_reason && (
                        <div className="seller-rejection-box">
                          <p className="seller-rejection-title">
                            <AlertTriangle size={15} aria-hidden />
                            <span>{t('dashboardRejectionLabel')}</span>
                          </p>
                          <p className="user-copy seller-rejection-copy">{item.rejection_reason}</p>
                        </div>
                      )}
                    </div>

                    <div className="seller-listing-actions">
                        {item.status === 'active' ? (
                          <>
                            <button
                              type="button"
                              className="button primary seller-card-btn"
                              disabled={busy || storyBusyId === item.id}
                              onClick={() => handleExportStoryCard(item)}
                            >
                              <Share2 size={15} aria-hidden />
                              <span>
                                {storyBusyId === item.id
                                  ? buyer('storyCardBuilding')
                                  : storyDoneId === item.id
                                    ? buyer('storyCardDownloaded')
                                    : buyer('storyCard')}
                              </span>
                            </button>

                            <Link
                              href={`/equipment/${item.id}`}
                              prefetch={false}
                              className="button secondary seller-card-btn"
                            >
                              <ExternalLink size={15} aria-hidden />
                              <span>{t('dashboardViewPublic')}</span>
                            </Link>

                            <button
                              type="button"
                              className="button secondary seller-card-icon-btn"
                              aria-label={t('moreActions')}
                              title={t('moreActions')}
                              onClick={() => {
                                setConfirmingDeleteId(null);
                                setConfirmingEditId(null);
                                setActionMenuListingId(item.id);
                              }}
                            >
                              <MoreHorizontal size={18} aria-hidden />
                            </button>
                          </>
                        ) : item.status === 'draft' || item.status === 'rejected' ? (
                          <>
                            <Link
                              href={`/account/listings/${item.id}`}
                              className="button primary seller-card-btn"
                            >
                              <Pencil size={15} aria-hidden />
                              <span>
                                {readOnly
                                  ? t('dashboardManage')
                                  : item.status === 'rejected'
                                    ? t('dashboardFixResubmit')
                                    : t('dashboardEdit')}
                              </span>
                            </Link>

                            {isListingDeletable(item.status) && !readOnly && (
                              <button
                                type="button"
                                className="button secondary seller-card-icon-btn seller-delete-trigger"
                                aria-label={t('delete')}
                                title={t('delete')}
                                disabled={busy}
                                onClick={() => {
                                  setConfirmingEditId(null);
                                  setConfirmingDeleteId(item.id);
                                  setActionMenuListingId(item.id);
                                }}
                              >
                                <Trash2 size={17} aria-hidden />
                              </button>
                            )}
                          </>
                        ) : item.status === 'pending' ? (
                          <>
                            <Link
                              href={`/account/listings/${item.id}`}
                              className="button secondary seller-card-btn"
                            >
                              <Eye size={15} aria-hidden />
                              <span>{t('dashboardManage')}</span>
                            </Link>

                            {!readOnly && (
                              <button
                                type="button"
                                className="button secondary seller-card-icon-btn"
                                aria-label={t('moreActions')}
                                title={t('moreActions')}
                                onClick={() => {
                                  setConfirmingDeleteId(null);
                                  setConfirmingEditId(null);
                                  setActionMenuListingId(item.id);
                                }}
                              >
                                <MoreHorizontal size={18} aria-hidden />
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            {relistable && relistPhotoValid && !readOnly ? (
                              <button
                                type="button"
                                className="button primary seller-card-btn"
                                disabled={busy}
                                onClick={() => triggerLifecycleAction(item, 'relist')}
                              >
                                <RotateCcw size={15} aria-hidden />
                                <span>{t('relist')}</span>
                              </button>
                            ) : relistable && !relistPhotoValid && !readOnly ? (
                              <button
                                type="button"
                                className="button primary seller-card-btn"
                                disabled={busy}
                                onClick={() => triggerLifecycleAction(item, 'reopen')}
                              >
                                <Pencil size={15} aria-hidden />
                                <span>{t('reopen')}</span>
                              </button>
                            ) : (
                              <Link
                                href={`/account/listings/${item.id}`}
                                className="button secondary seller-card-btn"
                              >
                                <Eye size={15} aria-hidden />
                                <span>{t('dashboardManage')}</span>
                              </Link>
                            )}

                            {(canPreview || relistable || (isListingDeletable(item.status) && !readOnly)) && (
                              <button
                                type="button"
                                className="button secondary seller-card-icon-btn"
                                aria-label={t('moreActions')}
                                title={t('moreActions')}
                                onClick={() => {
                                  setConfirmingDeleteId(null);
                                  setConfirmingEditId(null);
                                  setActionMenuListingId(item.id);
                                }}
                              >
                                <MoreHorizontal size={18} aria-hidden />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                  </li>
    );
  }

  return (
    <div className="seller-board">
      {/* Real listing status counts grouped by status */}
      {items.length > 0 && (
        <div className="seller-stats-disclosure">
          <button
            type="button"
            className="seller-stats-toggle"
            aria-expanded={statsOpen}
            aria-controls="seller-stats-breakdown"
            aria-label={t('dashboardCountsLabel')}
            onClick={() => setStatsOpen((open) => !open)}
          >
            <span className="seller-stats-summary-main">
              <span className="seller-stats-summary-label">{t('dashboardTotal')}</span>
              <strong className="seller-stats-summary-value">
                {counts.all.toLocaleString(locale)}
              </strong>
              {counts.rejected > 0 && (
                <span className="seller-stats-alert-pill">
                  {counts.rejected.toLocaleString(locale)} {t('rejected')}
                </span>
              )}
            </span>
            <span className="seller-stats-summary-action">
              <span className="seller-stats-summary-hint">{t('dashboardStatsBreakdown')}</span>
              <ChevronDown
                size={16}
                className={`seller-stats-chevron${statsOpen ? ' is-open' : ''}`}
                aria-hidden
              />
            </span>
          </button>

          {statsOpen && (
            <div id="seller-stats-breakdown" className="seller-stats-breakdown">
              <div className="seller-stats-grid" aria-label={t('dashboardCountsLabel')}>
                <div className="seller-stat-card is-active">
                  <span className="seller-stat-label">{t('active')}</span>
                  <strong className="seller-stat-value">{counts.active.toLocaleString(locale)}</strong>
                </div>
                <div className="seller-stat-card is-pending">
                  <span className="seller-stat-label">{t('pending')}</span>
                  <strong className="seller-stat-value">{counts.pending.toLocaleString(locale)}</strong>
                </div>
                <div className={`seller-stat-card is-rejected${counts.rejected > 0 ? ' is-highlighted' : ''}`}>
                  <span className="seller-stat-label">{t('rejected')}</span>
                  <strong className="seller-stat-value">{counts.rejected.toLocaleString(locale)}</strong>
                </div>
                <div className="seller-stat-card">
                  <span className="seller-stat-label">{t('draft')}</span>
                  <strong className="seller-stat-value">{counts.draft.toLocaleString(locale)}</strong>
                </div>
                <div className="seller-stat-card">
                  <span className="seller-stat-label">{t('dashboardFilterCompleted')}</span>
                  <strong className="seller-stat-value">{counts.completed.toLocaleString(locale)}</strong>
                  {(counts.sold > 0 || counts.traded > 0) && (
                    <span className="seller-stat-meta">
                      {t('dashboardCompletedSplit', {
                        sold: counts.sold.toLocaleString(locale),
                        traded: counts.traded.toLocaleString(locale),
                      })}
                    </span>
                  )}
                </div>
                <div className="seller-stat-card">
                  <span className="seller-stat-label">{t('archived')}</span>
                  <strong className="seller-stat-value">{counts.archived.toLocaleString(locale)}</strong>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`seller-feedback-banner ${feedback.kind === 'error' ? 'is-error' : 'is-success'}`}
        >
          <span>{t(feedback.message)}</span>
          {(feedback.message === 'conflict' || feedback.message === 'conflictOrLimit') && (
            <button
              type="button"
              className="button secondary seller-inline-btn"
              onClick={() => {
                setFeedback(null);
                router.refresh();
              }}
            >
              {t('dashboardRefresh')}
            </button>
          )}
        </div>
      )}

      {items.length === 0 ? (
        <div className="seller-empty-panel">
          <div className="seller-empty-head">
            <span className="storefront-empty-icon" aria-hidden>
              <PackageOpen size={24} />
            </span>
            <h2>{t('dashboardEmptyTitle')}</h2>
            <p>{t('empty')}</p>
          </div>
          <ol className="seller-onboarding-steps">
            <li className="seller-onboarding-step">
              <span className="step-number">1</span>
              <div>
                <h3>{t('onboardingStep1Title')}</h3>
                <p>{t('onboardingStep1Body')}</p>
              </div>
            </li>
            <li className="seller-onboarding-step">
              <span className="step-number">2</span>
              <div>
                <h3>{t('onboardingStep2Title')}</h3>
                <p>
                  {t('onboardingStep2Body', {
                    min: MIN_LISTING_PHOTOS,
                    max: MAX_LISTING_PHOTOS,
                  })}
                </p>
              </div>
            </li>
            <li className="seller-onboarding-step">
              <span className="step-number">3</span>
              <div>
                <h3>{t('onboardingStep3Title')}</h3>
                <p>{t('onboardingStep3Body')}</p>
              </div>
            </li>
          </ol>
          {(!hasProfile || !profileReadyForPublic) && !readOnly && (
            <div className="seller-empty-cta">
              <Link href="/account" className="button secondary">
                <span>{hasProfile ? t('onboardingConfigureProfile') : t('onboardingCreateProfile')}</span>
                <ArrowRight size={16} className="icon-directional" aria-hidden />
              </Link>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Filter bar */}
          <div className="seller-filter-bar" role="group" aria-label={t('dashboardFilterLabel')}>
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`category-link seller-filter-pill${filter === tab.id ? ' selected' : ''}`}
                aria-pressed={filter === tab.id}
                onClick={() => setFilter(tab.id)}
              >
                <span>{tab.label}</span>
                <span className="seller-pill-count">{tab.count.toLocaleString(locale)}</span>
              </button>
            ))}
          </div>

          {filteredItems.length === 0 ? (
            <div className="empty-state">
              <h3>{t('dashboardNoFilterMatch')}</h3>
              <p>{t('dashboardNoFilterMatchHint')}</p>
              <button
                type="button"
                className="button secondary"
                onClick={() => setFilter('all')}
              >
                {t('dashboardShowAll')}
              </button>
            </div>
          ) : (
            <>
              {visibleItems.length > 0 && (
                <ul className="seller-listings-list">
                  {visibleItems.map((item, index) => renderListingCard(item, index))}
                </ul>
              )}

              {completedItems.length > 0 && (
                <div className="seller-completed-disclosure">
                  <button
                    type="button"
                    className="seller-stats-toggle"
                    aria-expanded={completedOpen}
                    aria-controls="seller-completed-list"
                    onClick={() => setCompletedOpen((open) => !open)}
                  >
                    <span className="seller-stats-summary-main">
                      <span className="seller-stats-summary-label">{t('dashboardCompletedSection')}</span>
                      <strong className="seller-stats-summary-value">
                        {completedItems.length.toLocaleString(locale)}
                      </strong>
                    </span>
                    <span className="seller-stats-summary-action">
                      <span className="seller-stats-summary-hint">
                        {completedOpen ? t('dashboardCompletedHide') : t('dashboardCompletedShow')}
                      </span>
                      <ChevronDown
                        size={16}
                        className={`seller-stats-chevron${completedOpen ? ' is-open' : ''}`}
                        aria-hidden
                      />
                    </span>
                  </button>

                  {completedOpen && (
                    <ul id="seller-completed-list" className="seller-listings-list">
                      {completedItems.map((item, index) => renderListingCard(item, index))}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}

      {(() => {
        const menuItem = actionMenuListingId
          ? items.find((entry) => entry.id === actionMenuListingId) ?? null
          : null;
        if (!menuItem) return null;
        const menuTitle = menuItem.title?.trim() || t(menuItem.category);
        const menuBusy = busyListingId === menuItem.id && isPending;
        const menuCanPreview = PUBLIC_PREVIEW_STATUSES.includes(menuItem.status);
        const menuRelistable = isListingRelistable(menuItem.status);
        const menuRelistPhotoValid = meetsListingPhotoRules(menuItem.photo_count);

        return (
          <Sheet
            open={Boolean(menuItem)}
            onOpenChange={(open) => {
              if (!open) {
                setActionMenuListingId(null);
                setConfirmingDeleteId(null);
                setConfirmingEditId(null);
              }
            }}
          >
            <SheetContent closeLabel={t('deleteCancel')}>
              <SheetHeader>
                <SheetTitle>
                  <bdi>{menuTitle}</bdi>
                </SheetTitle>
                <SheetDescription>{t('moreActionsHint')}</SheetDescription>
              </SheetHeader>

              <div className="seller-sheet-actions">
                {menuCanPreview && (
                  <Link
                    href={`/equipment/${menuItem.id}`}
                    prefetch={false}
                    className="seller-sheet-action-row"
                    onClick={() => setActionMenuListingId(null)}
                  >
                    <ExternalLink size={18} aria-hidden />
                    <span>{t('dashboardViewPublic')}</span>
                  </Link>
                )}

                {canMarkListingSold(menuItem.status, menuItem.offer_type) && (
                  <button
                    type="button"
                    className="seller-sheet-action-row"
                    disabled={menuBusy || readOnly}
                    onClick={() => triggerLifecycleAction(menuItem, 'sold')}
                  >
                    <CheckCircle2 size={18} aria-hidden />
                    <span>{t('markSold')}</span>
                  </button>
                )}

                {canMarkListingTraded(menuItem.category, menuItem.status, menuItem.offer_type) && (
                  <button
                    type="button"
                    className="seller-sheet-action-row"
                    disabled={menuBusy || readOnly}
                    onClick={() => triggerLifecycleAction(menuItem, 'traded')}
                  >
                    <ArrowLeftRight size={18} aria-hidden />
                    <span>{t('markTraded')}</span>
                  </button>
                )}

                {isListingWithdrawable(menuItem.status) && !readOnly && (
                  menuItem.status === 'pending' ? (
                    <button
                      type="button"
                      className="seller-sheet-action-row"
                      disabled={menuBusy}
                      onClick={() => triggerLifecycleAction(menuItem, 'withdraw')}
                    >
                      <Undo2 size={18} aria-hidden />
                      <span>{t('withdraw')}</span>
                    </button>
                  ) : confirmingEditId === menuItem.id ? (
                    <div className="seller-sheet-confirm-box">
                      <button
                        type="button"
                        className="button primary seller-card-btn"
                        disabled={menuBusy}
                        onClick={() => triggerLifecycleAction(menuItem, 'withdraw', true)}
                      >
                        <Pencil size={15} aria-hidden />
                        <span>{t('editLiveConfirm')}</span>
                      </button>
                      <button
                        type="button"
                        className="button secondary seller-card-btn"
                        disabled={menuBusy}
                        onClick={() => setConfirmingEditId(null)}
                      >
                        <span>{t('deleteCancel')}</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="seller-sheet-action-row"
                      disabled={menuBusy}
                      onClick={() => {
                        setConfirmingDeleteId(null);
                        setConfirmingEditId(menuItem.id);
                      }}
                    >
                      <Pencil size={18} aria-hidden />
                      <span>{t('editLiveCta')}</span>
                    </button>
                  )
                )}

                {menuRelistable && menuRelistPhotoValid && !readOnly && (
                  <button
                    type="button"
                    className="seller-sheet-action-row"
                    disabled={menuBusy}
                    onClick={() => triggerLifecycleAction(menuItem, 'reopen')}
                  >
                    <Pencil size={18} aria-hidden />
                    <span>{t('reopen')}</span>
                  </button>
                )}

                {menuItem.status !== 'active' &&
                  menuItem.status !== 'draft' &&
                  menuItem.status !== 'rejected' && (
                    <Link
                      href={`/account/listings/${menuItem.id}`}
                      className="seller-sheet-action-row"
                      onClick={() => setActionMenuListingId(null)}
                    >
                      <Eye size={18} aria-hidden />
                      <span>{t('dashboardManage')}</span>
                    </Link>
                  )}

                {isListingArchivable(menuItem.status) && (
                  <button
                    type="button"
                    className="seller-sheet-action-row"
                    disabled={menuBusy || readOnly}
                    onClick={() => triggerLifecycleAction(menuItem, 'archive')}
                  >
                    <Archive size={18} aria-hidden />
                    <span>{t('archive')}</span>
                  </button>
                )}

                {isListingDeletable(menuItem.status) && !readOnly && (
                  confirmingDeleteId === menuItem.id ? (
                    <div className="seller-sheet-confirm-box is-danger">
                      <button
                        type="button"
                        className="button seller-danger-button seller-card-btn"
                        disabled={menuBusy}
                        onClick={() => triggerLifecycleAction(menuItem, 'delete')}
                      >
                        <Trash2 size={15} aria-hidden />
                        <span>{t('deleteConfirm')}</span>
                      </button>
                      <button
                        type="button"
                        className="button secondary seller-card-btn"
                        disabled={menuBusy}
                        onClick={() => setConfirmingDeleteId(null)}
                      >
                        <span>{t('deleteCancel')}</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="seller-sheet-action-row is-danger"
                      disabled={menuBusy}
                      onClick={() => {
                        setConfirmingEditId(null);
                        setConfirmingDeleteId(menuItem.id);
                      }}
                    >
                      <Trash2 size={18} aria-hidden />
                      <span>{t('delete')}</span>
                    </button>
                  )
                )}
              </div>
            </SheetContent>
          </Sheet>
        );
      })()}
    </div>
  );
}
