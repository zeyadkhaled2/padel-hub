'use client';
import { Button } from '@/components/ui/button';
/* eslint-disable @next/next/no-img-element -- Owner listing thumbnails bypass the shared image optimizer. */

import { useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertTriangle,
  Archive,
  ArrowLeftRight,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  ImagePlus,
  MoreHorizontal,
  PackageOpen,
  Pencil,
  RotateCcw,
  Share2,
  Sparkles,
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
import {
  RedeemFeaturedSheet,
  SellerFeaturedPanel,
  TransferFeaturedSheet,
} from '@/features/featured/seller-featured-panel';
import type {
  SellerFeaturedDashboard,
  SellerFeaturedTransfer,
} from '@/features/featured/types';
import { runDashboardListingAction } from './actions';
import type { ListingEditorMessage, OwnerListingSummary } from './types';
import styles from './seller-listings-board.module.css';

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

export type OwnerFeaturedSummary = {
  statusLabel: string;
  detail: string | null;
  tone: 'running' | 'paused' | 'warning' | 'muted';
};

export function SellerListingsBoard({
  readOnly = false,
  initialItems,
  featured = {},
  featuredDashboard = null,
  supportHref = null,
  hasProfile,
  profileReadyForPublic,
}: {
  readOnly?: boolean;
  initialItems: OwnerListingSummary[];
  featured?: Record<string, OwnerFeaturedSummary>;
  featuredDashboard?: SellerFeaturedDashboard | null;
  supportHref?: string | null;
  hasProfile: boolean;
  profileReadyForPublic: boolean;
}) {
  const t = useTranslations('listingEditor');
  const featuredT = useTranslations('featured');
  const photos = useTranslations('photos');
  const market = useTranslations('market');
  const buyer = useTranslations('buyer');
  const locale = useLocale();
  const router = useRouter();

  const [items, setItems] = useState<OwnerListingSummary[]>(initialItems);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [completedOpen, setCompletedOpen] = useState(false);
  const [busyListingId, setBusyListingId] = useState<string | null>(null);
  const [storyBusyId, setStoryBusyId] = useState<string | null>(null);
  const [storyDoneId, setStoryDoneId] = useState<string | null>(null);
  const [copiedPostId, setCopiedPostId] = useState<string | null>(null);
  const [actionMenuListingId, setActionMenuListingId] = useState<string | null>(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [confirmingEditId, setConfirmingEditId] = useState<string | null>(null);
  const [redeemListingId, setRedeemListingId] = useState<string | null>(null);
  const [activeTransfer, setActiveTransfer] = useState<SellerFeaturedTransfer | null>(null);
  const [soldTransferNotice, setSoldTransferNotice] = useState<{
    listingId: string;
    reason: 'sold' | 'traded';
  } | null>(null);
  const [featuredSuccessKey, setFeaturedSuccessKey] = useState<'redeemSuccess' | 'transferSuccess' | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    message: ListingEditorMessage;
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const boardRef = useRef<HTMLDivElement>(null);
  const actionTrigger = useRef<HTMLButtonElement>(null);
  const cancelDelete = useRef<HTMLButtonElement>(null);

  function listingTitle(item: OwnerListingSummary) {
    return item.title?.trim() || photos(item.category);
  }

  function openActionMenu(item: OwnerListingSummary, trigger: HTMLButtonElement, confirmDelete = false) {
    actionTrigger.current = trigger;
    setFeedback(null);
    setConfirmingEditId(null);
    setConfirmingDeleteId(confirmDelete ? item.id : null);
    setActionMenuListingId(item.id);
  }

  function closeActionMenu() {
    setActionMenuListingId(null);
    setConfirmingDeleteId(null);
    setConfirmingEditId(null);
  }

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

  const openFeaturedListingIds = useMemo(() => {
    const ids = new Set<string>();
    if (featuredDashboard) {
      for (const camp of featuredDashboard.campaigns) {
        ids.add(camp.listing_id);
      }
    }
    for (const [id, summary] of Object.entries(featured)) {
      if (summary.tone === 'running' || summary.tone === 'paused' || summary.tone === 'warning') {
        ids.add(id);
      }
    }
    return ids;
  }, [featured, featuredDashboard]);

  const transferByListingId = useMemo(() => {
    const map = new Map<string, SellerFeaturedTransfer>();
    if (featuredDashboard?.runtime_enabled && featuredDashboard.eligible_business && !readOnly) {
      for (const tr of featuredDashboard.transfers) {
        map.set(tr.listing_id, tr);
      }
    }
    return map;
  }, [featuredDashboard, readOnly]);

  const showFeaturedPanel = Boolean(
    featuredDashboard &&
      (featuredDashboard.account_conversion_hold || featuredDashboard.eligible_business ||
        featuredDashboard.credits.length > 0 ||
        featuredDashboard.campaigns.length > 0 ||
        featuredDashboard.transfers.length > 0),
  );

  const canSelfServiceRedeem = Boolean(featuredDashboard?.runtime_enabled && featuredDashboard.eligible_business && !readOnly);

  const redeemListing = redeemListingId
    ? items.find((entry) => entry.id === redeemListingId) ?? null
    : null;

  const eligibleTransferDestinations = useMemo(() => {
    if (!activeTransfer) return [];
    return items.filter(
      (entry) =>
        entry.status === 'active' &&
        entry.id !== activeTransfer.listing_id &&
        !openFeaturedListingIds.has(entry.id),
    );
  }, [activeTransfer, items, openFeaturedListingIds]);

  function triggerLifecycleAction(
    item: OwnerListingSummary,
    intent: 'delete' | 'sold' | 'traded' | 'archive' | 'relist' | 'reopen' | 'withdraw',
    navigateToEditor = false,
  ) {
    if (readOnly || busyListingId) return;
    const hadOpenBoost = openFeaturedListingIds.has(item.id);
    setBusyListingId(item.id);
    setFeedback(null);
    setFeaturedSuccessKey(null);
    const form = new FormData();
    form.set('id', item.id);
    form.set('version', String(item.version));
    form.set('intent', intent);

    startTransition(async () => {
      try {
        const result = await runDashboardListingAction(locale, form);
        if (result.ok) {
          closeActionMenu();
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
            if (hadOpenBoost && featuredDashboard) {
              setSoldTransferNotice({ listingId: item.id, reason: intent });
            }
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

  const allFilterTabs: { id: StatusFilter; label: string; count: number }[] = [
    { id: 'all', label: t('dashboardFilterAll'), count: counts.all },
    { id: 'active', label: t('active'), count: counts.active },
    { id: 'pending', label: t('pending'), count: counts.pending },
    { id: 'rejected', label: t('rejected'), count: counts.rejected },
    { id: 'draft', label: t('draft'), count: counts.draft },
    { id: 'completed', label: t('dashboardFilterCompleted'), count: counts.completed },
    { id: 'archived', label: t('archived'), count: counts.archived },
  ];
  const filterTabs = allFilterTabs.filter(
    (tab) => tab.id === 'all' || tab.count > 0 || filter === tab.id,
  );

  async function handleExportStoryCard(item: OwnerListingSummary) {
    if (storyBusyId || typeof window === 'undefined') return;
    setStoryBusyId(item.id);
    setFeedback(null);
    try {
      const origin = window.location.origin;
      const listingUrl = `${origin}/${locale}/equipment/${item.id}`;
      const title = listingTitle(item);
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
    } catch {
      setFeedback({ kind: 'error', message: 'unavailable' });
    } finally {
      setStoryBusyId(null);
    }
  }

  async function handleCopyWhatsAppPost(item: OwnerListingSummary) {
    if (typeof window === 'undefined') return;
    const listingUrl = `${window.location.origin}/${locale}/equipment/${item.id}`;
    const title = item.title?.trim() || t(item.category);
    const priceLabel =
      item.price_egp === null
        ? buyer('swapOnlyLabel')
        : market('price', { amount: formatAmount(item.price_egp, locale) });
    const postText =
      locale === 'ar'
        ? [
            `🎾 ${title}`,
            `💰 ${priceLabel}`,
            `📸 الصور والتفاصيل كاملة على راكتنا:`,
            listingUrl,
          ].join('\n')
        : [
            `🎾 ${title}`,
            `💰 ${priceLabel}`,
            `📸 Photos & full details on Raketna:`,
            listingUrl,
          ].join('\n');
    try {
      await navigator.clipboard.writeText(postText);
      setCopiedPostId(item.id);
      window.setTimeout(() => {
        setCopiedPostId((prev) => (prev === item.id ? null : prev));
      }, 2600);
    } catch {
      // Clipboard unavailable; fail silently.
    }
  }

  function renderListingCard(item: OwnerListingSummary, index: number) {
    const displayTitle = listingTitle(item);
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
      <li key={item.id} className="seller-listing-card" data-status={item.status}>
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

                      {featured[item.id] && (
                        <div
                          className={`mt-1.5 flex flex-col gap-0.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                            featured[item.id].tone === 'running'
                              ? 'border-primary/30 bg-primary/5 text-foreground'
                              : featured[item.id].tone === 'warning'
                                ? 'border-status-warn/40 bg-status-warn-bg text-foreground'
                                : featured[item.id].tone === 'muted'
                                  ? 'border-border bg-secondary/40 text-muted-foreground'
                                  : 'border-border bg-secondary/70 text-foreground'
                          }`}
                          data-boost-status={featured[item.id].tone}
                        >
                          <p className="font-semibold">{featured[item.id].statusLabel}</p>
                          {featured[item.id].detail && (
                            <p className="text-muted-foreground">{featured[item.id].detail}</p>
                          )}
                        </div>
                      )}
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
                            {canSelfServiceRedeem && !openFeaturedListingIds.has(item.id) && (
                              <Button
                                type="button"
                                variant="primary"
                                className="seller-card-btn"
                                disabled={busy}
                                data-feature-ad-button={item.id}
                                onClick={() => setRedeemListingId(item.id)}
                              >
                                <Sparkles size={15} aria-hidden />
                                <span>{featuredT('featureThisAd')}</span>
                              </Button>
                            )}

                            <Button variant={canSelfServiceRedeem && !openFeaturedListingIds.has(item.id) ? 'secondary' : 'primary'} className={`seller-card-btn ${styles.desktopStory}`}
                              type="button"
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
                            </Button>

                            <Button
                              type="button"
                              variant="secondary"
                              className="seller-card-btn"
                              disabled={busy}
                              onClick={() => handleCopyWhatsAppPost(item)}
                            >
                              {copiedPostId === item.id ? (
                                <Check size={15} aria-hidden />
                              ) : (
                                <Copy size={15} aria-hidden />
                              )}
                              <span>
                                {copiedPostId === item.id
                                  ? t('whatsappPostCopied')
                                  : t('copyWhatsAppPost')}
                              </span>
                            </Button>

                            <Button asChild variant="secondary" className={`seller-card-btn ${styles.publicAd}`}>
                              <Link
                                href={`/equipment/${item.id}`}
                                prefetch={false}
                              >
                                <ExternalLink size={15} aria-hidden />
                                <span>{t('dashboardViewPublic')}</span>
                              </Link>
                            </Button>

                            <Button variant="secondary" className="seller-card-icon-btn"
                              type="button"
                              aria-label={t('moreActions')}
                              title={t('moreActions')}
                              aria-haspopup="dialog"
                              onClick={(event) => openActionMenu(item, event.currentTarget)}
                            >
                              <MoreHorizontal size={18} aria-hidden />
                            </Button>
                          </>
                        ) : item.status === 'draft' || item.status === 'rejected' ? (
                          <>
                            <Button asChild variant="primary" className="seller-card-btn">
                              <Link
                                href={`/account/listings/${item.id}`}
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
                            </Button>

                            {isListingDeletable(item.status) && !readOnly && (
                              <Button variant="secondary" className="seller-card-icon-btn seller-delete-trigger"
                                type="button"
                                aria-label={t('delete')}
                                title={t('delete')}
                                disabled={busy}
                                aria-haspopup="dialog"
                                onClick={(event) => openActionMenu(item, event.currentTarget, true)}
                              >
                                <Trash2 size={17} aria-hidden />
                              </Button>
                            )}
                          </>
                        ) : item.status === 'pending' ? (
                          <>
                            <Button asChild variant="secondary" className="seller-card-btn">
                              <Link
                                href={`/account/listings/${item.id}`}
                              >
                                <Eye size={15} aria-hidden />
                                <span>{t('dashboardManage')}</span>
                              </Link>
                            </Button>

                            {!readOnly && (
                              <Button variant="secondary" className="seller-card-icon-btn"
                                type="button"
                                aria-label={t('moreActions')}
                                title={t('moreActions')}
                                aria-haspopup="dialog"
                                onClick={(event) => openActionMenu(item, event.currentTarget)}
                              >
                                <MoreHorizontal size={18} aria-hidden />
                              </Button>
                            )}
                          </>
                        ) : (
                          <>
                            {(() => {
                              const cardTransfer = transferByListingId.get(item.id);
                              if (!cardTransfer || readOnly) return null;
                              return (
                                <Button
                                  type="button"
                                  variant="primary"
                                  className="seller-card-btn"
                                  disabled={busy}
                                  data-transfer-card-button={item.id}
                                  onClick={() => setActiveTransfer(cardTransfer)}
                                >
                                  <ArrowLeftRight size={15} aria-hidden />
                                  <span>{featuredT('transferAction')}</span>
                                </Button>
                              );
                            })()}
                            {relistable && relistPhotoValid && !readOnly ? (
                              <Button variant="primary" className="seller-card-btn"
                                type="button"
                                disabled={busy}
                                onClick={() => triggerLifecycleAction(item, 'relist')}
                              >
                                <RotateCcw size={15} aria-hidden />
                                <span>{t('relist')}</span>
                              </Button>
                            ) : relistable && !relistPhotoValid && !readOnly ? (
                              <Button variant="primary" className="seller-card-btn"
                                type="button"
                                disabled={busy}
                                onClick={() => triggerLifecycleAction(item, 'reopen')}
                              >
                                <Pencil size={15} aria-hidden />
                                <span>{t('reopen')}</span>
                              </Button>
                            ) : (
                              <Button asChild variant="secondary" className="seller-card-btn">
                                <Link
                                  href={`/account/listings/${item.id}`}
                                >
                                  <Eye size={15} aria-hidden />
                                  <span>{t('dashboardManage')}</span>
                                </Link>
                              </Button>
                            )}

                            {(canPreview || relistable || (isListingDeletable(item.status) && !readOnly)) && (
                              <Button variant="secondary" className="seller-card-icon-btn"
                                type="button"
                                aria-label={t('moreActions')}
                                title={t('moreActions')}
                                aria-haspopup="dialog"
                                onClick={(event) => openActionMenu(item, event.currentTarget)}
                              >
                                <MoreHorizontal size={18} aria-hidden />
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                  </li>
    );
  }

  return (
    <div className={`seller-board ${styles.board}`} ref={boardRef} tabIndex={-1}>
      {showFeaturedPanel && featuredDashboard && (
        <SellerFeaturedPanel
          dashboard={featuredDashboard}
          canTransfer={canSelfServiceRedeem}
          supportHref={supportHref}
          onOpenTransfer={(transfer) => setActiveTransfer(transfer)}
        />
      )}

      {soldTransferNotice && transferByListingId.has(soldTransferNotice.listingId) && (
        <div
          role="status"
          aria-live="polite"
          className="seller-feedback-banner is-success"
          data-sold-transfer-notice
        >
          <span>
            {featuredT(
              soldTransferNotice.reason === 'traded'
                ? 'postTradeTransferBanner'
                : 'postSaleTransferBanner',
            )}
          </span>
          {(() => {
            const matched = transferByListingId.get(soldTransferNotice.listingId);
            if (!matched) return null;
            return (
              <Button
                type="button"
                variant="primary"
                className="seller-inline-btn"
                onClick={() => {
                  setSoldTransferNotice(null);
                  setActiveTransfer(matched);
                }}
              >
                <ArrowLeftRight size={15} aria-hidden />
                <span>{featuredT('transferAction')}</span>
              </Button>
            );
          })()}
        </div>
      )}

      {featuredSuccessKey && (
        <div role="status" aria-live="polite" className="seller-feedback-banner is-success">
          <CheckCircle2 size={16} aria-hidden />
          <span>{featuredT(featuredSuccessKey)}</span>
        </div>
      )}

      {feedback && !actionMenuListingId && (
        <div
          role="status"
          aria-live="polite"
          className={`seller-feedback-banner ${feedback.kind === 'error' ? 'is-error' : 'is-success'}`}
        >
          <span>{t(feedback.message)}</span>
          {feedback.message === 'limitReached' && (
            <Button asChild variant="primary" className="seller-inline-btn">
              <Link href="/plans">
                {t('quotaViewPlans')}
              </Link>
            </Button>
          )}
          {(feedback.message === 'conflict' || feedback.message === 'conflictOrLimit') && (
            <Button variant="secondary" className="seller-inline-btn"
              type="button"
              onClick={() => {
                setFeedback(null);
                router.refresh();
              }}
            >
              {t('dashboardRefresh')}
            </Button>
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
              <Button asChild variant="secondary">
                <Link href="/account">
                  <span>{hasProfile ? t('onboardingConfigureProfile') : t('onboardingCreateProfile')}</span>
                  <ArrowRight size={16} className="icon-directional" aria-hidden />
                </Link>
              </Button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Filter bar (only shown when there are multiple non-zero status groups) */}
          {(filterTabs.length > 2 || filter !== 'all') && (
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
          )}

          {filteredItems.length === 0 ? (
            <div className="empty-state">
              <h3>{t('dashboardNoFilterMatch')}</h3>
              <p>{t('dashboardNoFilterMatchHint')}</p>
              <Button variant="secondary"
                type="button"
                onClick={() => setFilter('all')}
              >
                {t('dashboardShowAll')}
              </Button>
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
        const menuTitle = listingTitle(menuItem);
        const deleting = confirmingDeleteId === menuItem.id;
        const menuBusy = busyListingId === menuItem.id && isPending;
        const menuCanPreview = PUBLIC_PREVIEW_STATUSES.includes(menuItem.status);
        const menuRelistable = isListingRelistable(menuItem.status);
        const menuRelistPhotoValid = meetsListingPhotoRules(menuItem.photo_count);

        return (
          <Sheet
            open={Boolean(menuItem)}
            onOpenChange={(open) => {
              if (!open && !menuBusy) closeActionMenu();
            }}
          >
            <SheetContent
              className={styles.sheet}
              closeLabel={t('actionSheetClose')}
              onOpenAutoFocus={(event) => {
                if (deleting && cancelDelete.current) {
                  event.preventDefault();
                  cancelDelete.current.focus();
                }
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                const trigger = actionTrigger.current;
                (trigger?.isConnected ? trigger : boardRef.current)?.focus();
              }}
            >
              <SheetHeader className={styles.sheetHeader}>
                <SheetTitle>
                  {deleting ? t('deleteAdTitle') : <bdi>{menuTitle}</bdi>}
                </SheetTitle>
                <SheetDescription>
                  {deleting ? t('deleteAdDescription') : t('moreActionsHint')}
                </SheetDescription>
              </SheetHeader>

              <div className={`seller-sheet-actions ${styles.sheetBody}`} aria-busy={menuBusy}>
                {feedback?.kind === 'error' && (
                  <p className="seller-feedback-banner is-error" role="alert">{t(feedback.message)}</p>
                )}
                {deleting ? (
                  <>
                    <div className={styles.deleteItem}>
                      <span className={styles.deleteIcon}><Trash2 size={19} aria-hidden /></span>
                      <div>
                        <strong><bdi>{menuTitle}</bdi></strong>
                        <span>{t(menuItem.status)}</span>
                      </div>
                    </div>
                    <div className={styles.confirmActions}>
                      <Button
                        variant="secondary"
                        type="button"
                        ref={cancelDelete}
                        disabled={menuBusy}
                        onClick={closeActionMenu}
                      >
                        {t('deleteCancel')}
                      </Button>
                      <Button
                        variant="danger"
                        type="button"
                        disabled={menuBusy}
                        onClick={() => triggerLifecycleAction(menuItem, 'delete')}
                      >
                        {menuBusy ? t('deletingAd') : t('delete')}
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    {menuItem.status === 'active' &&
                      canSelfServiceRedeem &&
                      !openFeaturedListingIds.has(menuItem.id) && (
                        <button
                          type="button"
                          className="seller-sheet-action-row"
                          disabled={menuBusy}
                          onClick={() => {
                            closeActionMenu();
                            setRedeemListingId(menuItem.id);
                          }}
                        >
                          <Sparkles size={18} aria-hidden />
                          <span>{featuredT('featureThisAd')}</span>
                        </button>
                      )}
                    {menuItem.status === 'active' && (
                      <button
                        type="button"
                        className={`seller-sheet-action-row ${styles.mobileStory}`}
                        disabled={menuBusy || storyBusyId === menuItem.id}
                        onClick={() => void handleExportStoryCard(menuItem)}
                      >
                        <Share2 size={18} aria-hidden />
                        <span aria-live="polite">
                          {storyBusyId === menuItem.id
                            ? buyer('storyCardBuilding')
                            : storyDoneId === menuItem.id
                              ? buyer('storyCardDownloaded')
                              : buyer('storyCard')}
                        </span>
                      </button>
                    )}
                    {menuCanPreview && (
                      <Link
                        href={`/equipment/${menuItem.id}`}
                        prefetch={false}
                        className="seller-sheet-action-row"
                        onClick={closeActionMenu}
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
                          <p className={styles.editHint}>{t('editLiveHint')}</p>
                          <Button variant="primary" className="seller-card-btn"
                            type="button"
                            disabled={menuBusy}
                            onClick={() => triggerLifecycleAction(menuItem, 'withdraw', true)}
                          >
                            <Pencil size={15} aria-hidden />
                            <span>{t('editLiveConfirm')}</span>
                          </Button>
                          <Button variant="secondary" className="seller-card-btn"
                            type="button"
                            disabled={menuBusy}
                            onClick={() => setConfirmingEditId(null)}
                          >
                            <span>{t('deleteCancel')}</span>
                          </Button>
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
                          onClick={closeActionMenu}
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
                      <button
                        type="button"
                        className="seller-sheet-action-row is-danger"
                        disabled={menuBusy}
                        onClick={() => {
                          setConfirmingEditId(null);
                          setConfirmingDeleteId(menuItem.id);
                          requestAnimationFrame(() => cancelDelete.current?.focus());
                        }}
                      >
                        <Trash2 size={18} aria-hidden />
                        <span>{t('delete')}</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </SheetContent>
          </Sheet>
        );
      })()}
      {canSelfServiceRedeem && featuredDashboard && redeemListing && (
        <RedeemFeaturedSheet
          key={redeemListing.id}
          listing={redeemListing}
          dashboard={featuredDashboard}
          supportHref={supportHref}
          onClose={() => setRedeemListingId(null)}
          onSuccess={() => setFeaturedSuccessKey('redeemSuccess')}
        />
      )}

      {featuredDashboard && activeTransfer && transferByListingId.get(activeTransfer.listing_id)?.campaign_id === activeTransfer.campaign_id && (
        <TransferFeaturedSheet
          key={activeTransfer.campaign_id}
          transfer={activeTransfer}
          eligibleDestinations={eligibleTransferDestinations}
          homepageEligible={featuredDashboard.inventory.homepage_eligible}
          profileReady={featuredDashboard.profile_ready}
          onClose={() => setActiveTransfer(null)}
          onSuccess={() => {
            setSoldTransferNotice(null);
            setFeaturedSuccessKey('transferSuccess');
          }}
        />
      )}
    </div>
  );
}
