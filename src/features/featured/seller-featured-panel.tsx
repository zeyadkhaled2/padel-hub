'use client';

import { useMemo, useState, useTransition, type MouseEventHandler } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronDown,
  Info,
  MessageCircle,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Link } from '@/i18n/navigation';
import { splitDurationMinutes } from '@/features/admin/featured-state';
import type { OwnerListingSummary } from '@/features/listings/types';
import {
  redeemFeaturedCreditAction,
  transferFeaturedCampaignAction,
} from './actions';
import {
  getAvailableCredits,
  getCreditSourceTranslationKey,
  getNearestCreditExpiry,
  type FeaturedCreditActionError,
  type SellerFeaturedDashboard,
  type SellerFeaturedTransfer,
} from './types';
import styles from './seller-featured.module.css';

function formatCairo(iso: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: 'Africa/Cairo',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function generateIdempotencyKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function SellerFeaturedPanel({
  dashboard,
  canTransfer,
  supportHref,
  onOpenTransfer,
}: {
  canTransfer: boolean;
  dashboard: SellerFeaturedDashboard;
  supportHref: string | null;
  onOpenTransfer: (transfer: SellerFeaturedTransfer) => void;
}) {
  const t = useTranslations('featured');
  const photos = useTranslations('photos');
  const locale = useLocale();

  const nearestExpiry = useMemo(
    () => getNearestCreditExpiry(dashboard.credits),
    [dashboard.credits],
  );
  const totalAvailable = dashboard.available_3d + dashboard.available_7d;
  const totalFuture = (dashboard.future_3d ?? 0) + (dashboard.future_7d ?? 0);
  const nextFutureCredit = useMemo(
    () => dashboard.credits.find((c) => c.status === 'future' && c.valid_from) ?? null,
    [dashboard.credits],
  );
  const hasActivity =
    totalAvailable > 0 ||
    totalFuture > 0 ||
    dashboard.running_count > 0 ||
    dashboard.paused_count > 0 ||
    dashboard.transfers.length > 0;
  const hasUrgentNotice =
    dashboard.transfers.length > 0 ||
    dashboard.account_conversion_hold ||
    !dashboard.runtime_enabled;

  const summaryParts: string[] = [];
  if (totalAvailable > 0) {
    summaryParts.push(t('summaryAvailableCredits', { count: totalAvailable.toLocaleString(locale) }));
  }
  if (dashboard.running_count > 0) {
    summaryParts.push(t('summaryRunning', { count: dashboard.running_count.toLocaleString(locale) }));
  }
  if (dashboard.paused_count > 0) {
    summaryParts.push(t('summaryPaused', { count: dashboard.paused_count.toLocaleString(locale) }));
  }

  return (
    <section
      id="seller-featured-section"
      className={styles.panel}
      aria-labelledby="seller-featured-dashboard-heading"
      data-seller-featured-dashboard
    >
      {!dashboard.runtime_enabled && (
        <p role="status" className={`${styles.notice} ${styles.noticeWarning}`}>
          <AlertTriangle size={16} aria-hidden />
          <span>{t('deliveryOff')}</span>
        </p>
      )}
      {dashboard.account_conversion_hold && (
        <p role="status" className={`${styles.notice} ${styles.noticeWarning}`}>
          <AlertTriangle size={16} aria-hidden />
          <span>{t('conversionHold')}</span>
        </p>
      )}

      {dashboard.transfers.length > 0 && (
        <div className={styles.transferBanner} data-featured-transfer-opportunities>
          {dashboard.transfers.map((transfer) => {
            const rem = splitDurationMinutes(transfer.remaining_minutes);
            const title =
              transfer.listing_title?.trim() || photos(transfer.listing_category);
            return (
              <div key={transfer.campaign_id} className={styles.transferRow}>
                <div className={styles.transferCopy}>
                  <span className={styles.transferTitle}>
                    {t('transferAvailableTitle', { title })}
                  </span>
                  <span className={styles.transferMeta}>
                    {transfer.outage_paused ? t('frozenTransfer', rem) : t('transferAvailableMeta', {
                      days: rem.days,
                      hours: rem.hours,
                      minutes: rem.minutes,
                      date: formatCairo(transfer.transfer_deadline, locale),
                    })}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  disabled={!canTransfer || transfer.outage_paused}
                  onClick={() => onOpenTransfer(transfer)}
                  className={styles.transferAction}
                  data-open-transfer={transfer.campaign_id}
                >
                  <ArrowLeftRight size={15} aria-hidden />
                  <span>{t('transferAction')}</span>
                </Button>
              </div>
            );
          })}
        </div>
      )}

      <details className={styles.disclosure} open={hasActivity || hasUrgentNotice}>
        <summary className={styles.disclosureSummary}>
          <span className={styles.headingRow}>
            <span className={styles.headingIcon} aria-hidden>
              <Sparkles size={15} />
            </span>
            <h2 id="seller-featured-dashboard-heading" className={styles.title}>
              {t('dashboardTitle')}
            </h2>
          </span>

          <span className={styles.summaryEnd}>
            <span className={styles.summaryMeta}>
              {summaryParts.length > 0 ? summaryParts.join(' · ') : t('summaryEmptyAction')}
            </span>
            <ChevronDown size={16} className={styles.chevron} aria-hidden />
          </span>
        </summary>

        <div className={styles.disclosureBody}>
          {hasActivity ? (
            <>
              <dl className={styles.metrics}>
                <div className={styles.metricCard} data-featured-metric="credits-3d">
                  <dt className={styles.metricLabel}>{t('metricCredits3d')}</dt>
                  <dd className={styles.metricValue}>{dashboard.available_3d.toLocaleString(locale)}</dd>
                </div>
                <div className={styles.metricCard} data-featured-metric="credits-7d">
                  <dt className={styles.metricLabel}>{t('metricCredits7d')}</dt>
                  <dd className={styles.metricValue}>{dashboard.available_7d.toLocaleString(locale)}</dd>
                </div>
                <div className={styles.metricCard} data-featured-metric="running">
                  <dt className={styles.metricLabel}>{t('metricRunning')}</dt>
                  <dd className={styles.metricValue}>{dashboard.running_count.toLocaleString(locale)}</dd>
                </div>
                <div className={styles.metricCard} data-featured-metric="paused">
                  <dt className={styles.metricLabel}>{t('metricPaused')}</dt>
                  <dd className={styles.metricValue}>{dashboard.paused_count.toLocaleString(locale)}</dd>
                </div>
              </dl>

              {nearestExpiry && (
                <p className={styles.metricMeta}>
                  {t('nearestCreditExpiry', { date: formatCairo(nearestExpiry, locale) })}
                </p>
              )}

              {totalFuture > 0 && nextFutureCredit?.valid_from && (
                <div className={`${styles.notice} ${styles.noticeInfo}`} data-featured-future-credits>
                  <Info size={16} aria-hidden />
                  <span>
                    {t('futureCreditsSummary', {
                      count: totalFuture,
                      date: formatCairo(nextFutureCredit.valid_from, locale),
                    })}
                  </span>
                </div>
              )}

              <div className={styles.supportRow}>
                {supportHref ? (
                  <Button asChild variant="secondary" size="sm">
                    <a href={supportHref} target="_blank" rel="noopener noreferrer">
                      <MessageCircle size={15} aria-hidden />
                      <span>{t('contactAdminForCredits')}</span>
                    </a>
                  </Button>
                ) : (
                  <Button asChild variant="secondary" size="sm">
                    <Link href="/plans">{t('viewPlansCta')}</Link>
                  </Button>
                )}
              </div>
            </>
          ) : (
            <div className={styles.emptyCredits} data-featured-empty-credits>
              <span>{t('noCreditsDashboardHint')}</span>
              {supportHref ? (
                <Button asChild variant="secondary" size="sm">
                  <a href={supportHref} target="_blank" rel="noopener noreferrer">
                    <MessageCircle size={15} aria-hidden />
                    <span>{t('contactAdminForCredits')}</span>
                  </a>
                </Button>
              ) : (
                <Button asChild variant="secondary" size="sm">
                  <Link href="/plans">{t('viewPlansCta')}</Link>
                </Button>
              )}
            </div>
          )}
        </div>
      </details>
    </section>
  );
}

export function FeatureAdButton({
  listingId,
  className,
  disabled,
  onClick,
}: {
  listingId: string;
  className?: string;
  disabled?: boolean;
  onClick: MouseEventHandler<HTMLButtonElement>;
}) {
  const t = useTranslations('featured');
  return (
    <Button type="button" variant="primary" className={className} disabled={disabled}
      aria-haspopup="dialog" data-feature-ad-button={listingId} onClick={onClick}>
      <Sparkles size={15} aria-hidden />
      <span>{t('featureThisAd')}</span>
    </Button>
  );
}

export function RedeemFeaturedSheet({
  listing,
  dashboard,
  supportHref,
  onClose,
  onSuccess,
  restoreFocus,
}: {
  listing: Pick<OwnerListingSummary, 'id' | 'title' | 'category'> | null;
  dashboard: SellerFeaturedDashboard;
  supportHref: string | null;
  onClose: () => void;
  onSuccess: () => void;
  restoreFocus?: () => void;
}) {
  const t = useTranslations('featured');
  const photos = useTranslations('photos');
  const locale = useLocale();
  const router = useRouter();

  const availableCredits = useMemo(
    () => getAvailableCredits(dashboard.credits),
    [dashboard.credits],
  );
  const [selectedCreditId, setSelectedCreditId] = useState<string>(
    () => availableCredits[0]?.id ?? '',
  );
  const [idempotencyKey] = useState<string>(() => generateIdempotencyKey('redeem'));
  const [errorKey, setErrorKey] = useState<FeaturedCreditActionError | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!listing) return null;

  const effectiveCreditId = availableCredits.some((c) => c.id === selectedCreditId)
    ? selectedCreditId
    : (availableCredits[0]?.id ?? '');
  const selectedCredit =
    availableCredits.find((c) => c.id === effectiveCreditId) ?? null;

  const listingTitle = listing.title?.trim() || photos(listing.category);
  const categoryCount = dashboard.inventory.category_counts[listing.category] ?? 0;
  const homepageEligible = dashboard.inventory.homepage_eligible;
  const categoryEligible = categoryCount >= 6;
  const homepageOnly = homepageEligible && !categoryEligible;
  const hasOtherCampaigns = dashboard.running_count + dashboard.paused_count > 0;

  function handleConfirm() {
    if (!listing || !selectedCredit || isPending) return;
    setErrorKey(null);
    startTransition(async () => {
      const result = await redeemFeaturedCreditAction(locale, {
        listingId: listing.id,
        creditId: selectedCredit.id,
        idempotencyKey,
      });
      if (result.ok) {
        onSuccess();
        onClose();
        router.refresh();
      } else {
        setErrorKey(result.error);
      }
    });
  }

  return (
    <Sheet
      open={Boolean(listing)}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
    >
      <SheetContent className={styles.sheet} closeLabel={t('closeDialog')}
        onCloseAutoFocus={restoreFocus ? (event) => {
          event.preventDefault();
          restoreFocus();
        } : undefined}>
        <SheetHeader>
          <SheetTitle>{t('redeemDialogTitle')}</SheetTitle>
          <SheetDescription>{t('redeemDialogDescription')}</SheetDescription>
        </SheetHeader>

        <div className={styles.sheetBody} aria-busy={isPending} data-redeem-featured-dialog>
          <div className={styles.listingPreview}>
            <span className={styles.listingPreviewTitle}>
              <bdi>{listingTitle}</bdi>
            </span>
            <span className={styles.listingPreviewMeta}>{photos(listing.category)}</span>
          </div>

          {errorKey && (
            <div role="alert" className={`${styles.notice} ${styles.noticeError}`}>
              <AlertTriangle size={16} aria-hidden />
              <span>{t(`errors.${errorKey}`)}</span>
            </div>
          )}

          {!dashboard.profile_ready && (
            <div role="alert" className={`${styles.notice} ${styles.noticeWarning}`}>
              <AlertTriangle size={16} aria-hidden />
              <span>{t('errors.profileNotReady')}</span>
            </div>
          )}

          {!homepageEligible && (
            <div role="alert" className={`${styles.notice} ${styles.noticeWarning}`}>
              <AlertTriangle size={16} aria-hidden />
              <span>
                {t('inventoryBlocked', {
                  homepage: dashboard.inventory.homepage_count,
                  category: categoryCount,
                })}
              </span>
            </div>
          )}

          {availableCredits.length === 0 ? (
            <div className={styles.conditionsBox} data-redeem-empty-credits>
              <p className={styles.conditionsHeading}>{t('noCreditsTitle')}</p>
              <p className={styles.listingPreviewMeta}>{t('noCreditsBody')}</p>
              <div className={styles.sheetFooter}>
                <Button type="button" variant="secondary" onClick={onClose}>
                  {t('cancel')}
                </Button>
                {supportHref ? (
                  <Button asChild variant="primary">
                    <a href={supportHref} target="_blank" rel="noopener noreferrer">
                      <MessageCircle size={15} aria-hidden />
                      <span>{t('contactAdminForCredits')}</span>
                    </a>
                  </Button>
                ) : (
                  <Button asChild variant="primary">
                    <Link href="/plans">{t('viewPlansCta')}</Link>
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div
                className={styles.optionGroup}
                role="radiogroup"
                aria-label={t('selectCreditLabel')}
              >
                {availableCredits.map((credit) => {
                  const days = credit.duration_hours === 168 ? 7 : 3;
                  const sourceLabel = t(getCreditSourceTranslationKey(credit.source));
                  return (
                    <label key={credit.id} className={styles.optionLabel}>
                      <input
                        type="radio"
                        name="featured-credit"
                        value={credit.id}
                        checked={effectiveCreditId === credit.id}
                        disabled={isPending}
                        onChange={() => setSelectedCreditId(credit.id)}
                      />
                      <span className={styles.optionContent}>
                        <span className={styles.optionTitle}>
                          {t('creditDurationLabel', { days })} · {sourceLabel}
                        </span>
                        <span className={styles.optionMeta}>
                          {credit.expires_at
                            ? t('creditExpiresMeta', {
                                date: formatCairo(credit.expires_at, locale),
                              })
                            : t('creditNoExpiryMeta')}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>

              {homepageOnly && (
                <div className={`${styles.notice} ${styles.noticeInfo}`}>
                  <Info size={16} aria-hidden />
                  <span>
                    {t('homepageOnlyNotice', {
                      category: categoryCount,
                      homepage: dashboard.inventory.homepage_count,
                    })}
                  </span>
                </div>
              )}

              {hasOtherCampaigns && (
                <div className={`${styles.notice} ${styles.noticeWarning}`}>
                  <AlertTriangle size={16} aria-hidden />
                  <span>{t('redeemSharedRotationNotice')}</span>
                </div>
              )}

              <div className={styles.conditionsBox}>
                <h3 className={styles.conditionsHeading}>{t('redeemConditionsTitle')}</h3>
                <ul className={styles.conditionsList}>
                  <li>
                    {t('redeemConditionDuration', {
                      days: selectedCredit?.duration_hours === 168 ? 7 : 3,
                    })}
                  </li>
                  <li>
                    {homepageOnly
                      ? t('redeemConditionSurfaceHomepageOnly')
                      : t('redeemConditionSurfaceBoth')}
                  </li>
                  <li>{t('redeemConditionSharedRotation')}</li>
                  <li>{t('redeemConditionPauseProtection')}</li>
                  <li>{t('redeemConditionAdminReview')}</li>
                  <li>{t('redeemConditionOneTimeTransfer')}</li>
                  <li>{t('redeemConditionNoRefundOnSale')}</li>
                </ul>
              </div>

              <div className={styles.sheetFooter}>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isPending}
                  onClick={onClose}
                >
                  {t('cancel')}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={
                    isPending ||
                    !selectedCredit ||
                    !homepageEligible ||
                    !dashboard.profile_ready
                  }
                  onClick={handleConfirm}
                  data-confirm-redeem
                >
                  <Sparkles size={15} aria-hidden />
                  <span>{isPending ? t('redeeming') : t('confirmRedeem')}</span>
                </Button>
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function TransferFeaturedSheet({
  transfer,
  eligibleDestinations,
  homepageEligible,
  profileReady,
  onClose,
  onSuccess,
}: {
  transfer: SellerFeaturedTransfer | null;
  eligibleDestinations: OwnerListingSummary[];
  homepageEligible: boolean;
  profileReady: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const t = useTranslations('featured');
  const photos = useTranslations('photos');
  const locale = useLocale();
  const router = useRouter();

  // Never auto-select a destination advertisement.
  const [selectedDestinationId, setSelectedDestinationId] = useState<string>('');
  const [idempotencyKey] = useState<string>(() => generateIdempotencyKey('transfer'));
  const [errorKey, setErrorKey] = useState<FeaturedCreditActionError | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!transfer) return null;

  const rem = splitDurationMinutes(transfer.remaining_minutes);
  const pauseRem = splitDurationMinutes(transfer.pause_remaining_minutes);
  const sourceTitle = transfer.listing_title?.trim() || photos(transfer.listing_category);

  function handleConfirmTransfer() {
    if (!transfer || !selectedDestinationId || isPending) return;
    setErrorKey(null);
    startTransition(async () => {
      const result = await transferFeaturedCampaignAction(locale, {
        sourceCampaignId: transfer.campaign_id,
        destinationListingId: selectedDestinationId,
        idempotencyKey,
      });
      if (result.ok) {
        onSuccess();
        onClose();
        router.refresh();
      } else {
        setErrorKey(result.error);
      }
    });
  }

  return (
    <Sheet
      open={Boolean(transfer)}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
    >
      <SheetContent className={styles.sheet} closeLabel={t('closeDialog')}>
        <SheetHeader>
          <SheetTitle>{t('transferDialogTitle')}</SheetTitle>
          <SheetDescription>{t('transferDialogDescription')}</SheetDescription>
        </SheetHeader>

        <div className={styles.sheetBody} aria-busy={isPending} data-transfer-featured-dialog>
          <div className={styles.listingPreview}>
            <span className={styles.listingPreviewTitle}>
              <bdi>{sourceTitle}</bdi>
            </span>
            <span className={styles.listingPreviewMeta}>
              {t('transferRemainingSummary', {
                days: rem.days,
                hours: rem.hours,
                minutes: rem.minutes,
                date: formatCairo(transfer.transfer_deadline, locale),
              })}
            </span>
            <span className={styles.listingPreviewMeta}>
              {t('transferPausePreserved', {
                days: pauseRem.days,
                hours: pauseRem.hours,
              })}
            </span>
          </div>

          <div className={`${styles.notice} ${styles.noticeWarning}`}>
            <AlertTriangle size={16} aria-hidden />
            <span>{t('transferOneTimeNotice')}</span>
          </div>

          {errorKey && (
            <div role="alert" className={`${styles.notice} ${styles.noticeError}`}>
              <AlertTriangle size={16} aria-hidden />
              <span>{t(`errors.${errorKey}`)}</span>
            </div>
          )}

          {!profileReady && (
            <div role="alert" className={`${styles.notice} ${styles.noticeWarning}`}>
              <AlertTriangle size={16} aria-hidden />
              <span>{t('errors.profileNotReady')}</span>
            </div>
          )}

          {!homepageEligible && (
            <div role="alert" className={`${styles.notice} ${styles.noticeWarning}`}>
              <AlertTriangle size={16} aria-hidden />
              <span>{t('errors.insufficientInventory')}</span>
            </div>
          )}

          {eligibleDestinations.length === 0 ? (
            <div className={styles.conditionsBox} data-transfer-no-destinations>
              <p className={styles.conditionsHeading}>{t('transferNoEligibleTitle')}</p>
              <p className={styles.listingPreviewMeta}>
                {t('transferNoEligibleBody', {
                  date: formatCairo(transfer.transfer_deadline, locale),
                })}
              </p>
              <div className={styles.sheetFooter}>
                <Button type="button" variant="secondary" onClick={onClose}>
                  {t('closeDialog')}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div
                className={styles.optionGroup}
                role="radiogroup"
                aria-label={t('transferSelectDestinationLabel')}
              >
                {eligibleDestinations.map((dest) => {
                  const destTitle = dest.title?.trim() || photos(dest.category);
                  return (
                    <label key={dest.id} className={styles.optionLabel}>
                      <input
                        type="radio"
                        name="transfer-destination"
                        value={dest.id}
                        checked={selectedDestinationId === dest.id}
                        disabled={isPending}
                        onChange={() => setSelectedDestinationId(dest.id)}
                      />
                      <span className={styles.optionContent}>
                        <span className={styles.optionTitle}>
                          <bdi>{destTitle}</bdi>
                        </span>
                        <span className={styles.optionMeta}>{photos(dest.category)}</span>
                      </span>
                    </label>
                  );
                })}
              </div>

              <div className={styles.sheetFooter}>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isPending}
                  onClick={onClose}
                >
                  {t('cancel')}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={
                    isPending ||
                    !selectedDestinationId ||
                    !homepageEligible ||
                    !profileReady
                  }
                  onClick={handleConfirmTransfer}
                  data-confirm-transfer
                >
                  <ArrowLeftRight size={15} aria-hidden />
                  <span>{isPending ? t('transferring') : t('confirmTransfer')}</span>
                </Button>
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
