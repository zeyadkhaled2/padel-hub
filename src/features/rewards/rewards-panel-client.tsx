'use client';

import {
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent,
} from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  CheckCircle2,
  Clock,
  Gift,
  Image as ImageIcon,
  Link2,
  QrCode,
  Share2,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { buildRaketnaQrCardDataUrl, shareProfileQrCard } from '@/features/profile/qr-card';
import { Link } from '@/i18n/navigation';
import {
  claimWeeklyShareRewardAction,
  claimWelcomeGiftAction,
  dismissRewardsWelcomeAction,
  redeemRewardBoostAction,
  unlockCustomAvatarAction,
  type RedeemActionState,
} from './actions';
import {
  computeNextRewardProgress,
  formatCairoDateShort,
  formatCairoDateTime,
  REWARD_COSTS,
  WELCOME_GIFT_REWARDS_SYNC_EVENT,
  type RewardsDashboard,
  type ShareActionType,
} from './types';
import { WelcomeGiftToast } from './welcome-gift-toast';
import styles from '../community/community.module.css';
import giftStyles from './welcome-gift.module.css';

function errorKeyForRewards(code: string | undefined): string {
  switch (code) {
    case 'insufficientPoints':
      return 'errInsufficientPoints';
    case 'personalOnly':
      return 'errPersonalOnly';
    case 'alreadyFeatured':
      return 'errAlreadyFeatured';
    case 'profileNotReady':
      return 'errProfileNotReady';
    case 'insufficientInventory':
      return 'errInsufficientInventory';
    case 'featuredPaused':
      return 'errFeaturedPaused';
    default:
      return 'errGeneric';
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

function makeIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`.slice(0, 120);
}

export function RewardsPanelClient({
  initial,
}: {
  initial: RewardsDashboard;
}) {
  const t = useTranslations('rewards');
  const tGift = useTranslations('welcomeGift');
  const publicT = useTranslations('publicProfile');
  const locale = useLocale();
  const router = useRouter();
  const [prevInitial, setPrevInitial] = useState<RewardsDashboard>(initial);
  const [dashboard, setDashboard] = useState<RewardsDashboard>(initial);
  const [welcomeDismissed, setWelcomeDismissed] = useState(initial.welcome_notice_dismissed);
  const [giftClaiming, setGiftClaiming] = useState(false);
  const [giftError, setGiftError] = useState<string | null>(null);
  const [giftToastPoints, setGiftToastPoints] = useState<number | null>(null);
  const giftClaimInFlightRef = useRef(false);

  if (prevInitial !== initial) {
    setPrevInitial(initial);
    setDashboard(initial);
  }

  useEffect(() => {
    const syncFromOtherTab = () => {
      router.refresh();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === WELCOME_GIFT_REWARDS_SYNC_EVENT) {
        syncFromOtherTab();
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(WELCOME_GIFT_REWARDS_SYNC_EVENT, syncFromOtherTab);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(WELCOME_GIFT_REWARDS_SYNC_EVENT, syncFromOtherTab);
    };
  }, [router]);

  const handleDismissGiftToast = useCallback(() => {
    setGiftToastPoints(null);
  }, []);

  async function handleClaimWelcomeGift() {
    if (giftClaimInFlightRef.current) return;
    giftClaimInFlightRef.current = true;
    setGiftClaiming(true);
    setGiftError(null);

    try {
      const res = await claimWelcomeGiftAction();
      if (res.ok) {
        setDashboard((curr) => ({
          ...curr,
          spendable_balance: res.spendableBalance,
          lifetime_earned: res.lifetimeEarned,
          welcome_claimed: true,
          welcome_eligible: false,
          recent_activity:
            res.ledgerEntry && !curr.recent_activity.some((item) => item.id === res.ledgerEntry!.id)
              ? [res.ledgerEntry, ...curr.recent_activity]
              : curr.recent_activity,
        }));
        try {
          window.localStorage.setItem(WELCOME_GIFT_REWARDS_SYNC_EVENT, String(Date.now()));
        } catch {
          // Ignore storage failures.
        }
        router.refresh();
        if (res.awarded && res.pointsAwarded > 0) {
          setGiftToastPoints(res.pointsAwarded);
        }
        return;
      }

      if (res.status === 'disabled' || res.status === 'ineligible' || res.status === 'personal_only') {
        setDashboard((curr) => ({
          ...curr,
          welcome_eligible: false,
          welcome_grant_enabled: res.status === 'disabled' ? false : curr.welcome_grant_enabled,
        }));
        router.refresh();
        return;
      }

      setGiftError(tGift('claimError'));
    } catch {
      setGiftError(tGift('claimError'));
    } finally {
      giftClaimInFlightRef.current = false;
      setGiftClaiming(false);
    }
  }
  const [shareFeedback, setShareFeedback] = useState<{
    tone: 'success' | 'neutral' | 'error';
    text: string;
  } | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [, startTransition] = useTransition();

  const [avatarConfirmOpen, setAvatarConfirmOpen] = useState(false);
  const [avatarIdemKey, setAvatarIdemKey] = useState(() => makeIdempotencyKey('avatar'));

  const [selectedListingId, setSelectedListingId] = useState<string>(
    initial.eligible_boost_listings[0]?.id ?? '',
  );
  const [boostConfirmOpen, setBoostConfirmOpen] = useState(false);
  const [boostIdemKey, setBoostIdemKey] = useState(() => makeIdempotencyKey('boost'));
  const [historyTab, setHistoryTab] = useState<'redemptions' | 'activity'>('redemptions');
  const redemptionsTabRef = useRef<HTMLButtonElement | null>(null);
  const activityTabRef = useRef<HTMLButtonElement | null>(null);

  function handleHistoryTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowRight' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return;
    }
    event.preventDefault();
    const nextTab: 'redemptions' | 'activity' =
      event.key === 'Home'
        ? 'redemptions'
        : event.key === 'End'
          ? 'activity'
          : historyTab === 'redemptions'
            ? 'activity'
            : 'redemptions';
    setHistoryTab(nextTab);
    if (nextTab === 'redemptions') {
      redemptionsTabRef.current?.focus();
    } else {
      activityTabRef.current?.focus();
    }
  }

  const [avatarState, avatarAction, avatarPending] = useActionState<RedeemActionState, FormData>(
    async (prev, formData) => {
      const res = await unlockCustomAvatarAction(prev, formData);
      if (res.ok) {
        setAvatarConfirmOpen(false);
        setDashboard((curr) => ({
          ...curr,
          custom_avatar_unlocked: true,
          can_upload_custom_avatar: true,
          spendable_balance:
            typeof res.spendableBalance === 'number'
              ? res.spendableBalance
              : Math.max(0, curr.spendable_balance - (res.pointsSpent ?? 0)),
        }));
      }
      return res;
    },
    {},
  );

  const [boostState, boostAction, boostPending] = useActionState<RedeemActionState, FormData>(
    async (prev, formData) => {
      const res = await redeemRewardBoostAction(prev, formData);
      if (res.ok) {
        setBoostConfirmOpen(false);
        setBoostIdemKey(makeIdempotencyKey('boost'));
        setDashboard((curr) => ({
          ...curr,
          spendable_balance:
            typeof res.spendableBalance === 'number'
              ? res.spendableBalance
              : Math.max(0, curr.spendable_balance - REWARD_COSTS.boost72h),
          eligible_boost_listings: curr.eligible_boost_listings.filter(
            (item) => item.id !== selectedListingId,
          ),
        }));
      }
      return res;
    },
    {},
  );

  function handleDismissWelcome() {
    setWelcomeDismissed(true);
    startTransition(async () => {
      await dismissRewardsWelcomeAction();
    });
  }

  async function runShareAction(actionType: ShareActionType) {
    if (!dashboard.username || !dashboard.public_id || shareBusy) return;
    setShareBusy(true);
    setShareFeedback(null);
    const url = `${window.location.origin}/@${encodeURIComponent(dashboard.username)}`;

    let outcome: 'ok' | 'cancelled' | 'failed' = 'failed';
    try {
      if (actionType === 'copy_link') {
        await navigator.clipboard.writeText(url);
        outcome = 'ok';
      } else if (actionType === 'share_profile') {
        if (typeof navigator.share === 'function') {
          await navigator.share({
            title: publicT('qrShareTitle', { username: dashboard.username }),
            text: publicT('qrShareText', { username: dashboard.username }),
            url,
          });
          outcome = 'ok';
        } else {
          await navigator.clipboard.writeText(url);
          outcome = 'ok';
        }
      } else if (actionType === 'copy_qr') {
        const qrDataUrl = await buildRaketnaQrCardDataUrl({
          origin: window.location.origin,
          publicId: dashboard.public_id,
          username: dashboard.username,
        });
        const qrOutcome = await shareProfileQrCard({
          qrDataUrl,
          username: dashboard.username,
          profileUrl: url,
          shareTitle: publicT('qrShareTitle', { username: dashboard.username }),
          shareText: publicT('qrShareText', { username: dashboard.username }),
        });
        if (
          qrOutcome.kind === 'shared' ||
          qrOutcome.kind === 'imageCopied' ||
          qrOutcome.kind === 'linkCopied'
        ) {
          outcome = 'ok';
        } else if (qrOutcome.kind === 'cancelled') {
          outcome = 'cancelled';
        }
      }
    } catch (error) {
      outcome = isAbortError(error) ? 'cancelled' : 'failed';
    }

    if (outcome !== 'ok') {
      setShareBusy(false);
      setShareFeedback({
        tone: outcome === 'cancelled' ? 'neutral' : 'error',
        text: outcome === 'cancelled' ? t('shareActionCancelled') : t('shareActionFailed'),
      });
      return;
    }

    const claim = await claimWeeklyShareRewardAction(actionType);
    setShareBusy(false);

    if (!claim.ok) {
      setShareFeedback({ tone: 'error', text: t(errorKeyForRewards(claim.error)) });
      return;
    }

    if (claim.awarded) {
      setDashboard((curr) => ({
        ...curr,
        spendable_balance: claim.spendableBalance,
        lifetime_earned: claim.lifetimeEarned,
        weekly_share: {
          ...curr.weekly_share,
          collected_this_week: true,
          collected_action: actionType,
          next_reset_at: claim.nextResetAt || curr.weekly_share.next_reset_at,
        },
      }));
      setShareFeedback({ tone: 'success', text: t('shareJustAwarded') });
    } else if (claim.alreadyCollected) {
      setDashboard((curr) => ({
        ...curr,
        weekly_share: {
          ...curr.weekly_share,
          collected_this_week: true,
          next_reset_at: claim.nextResetAt || curr.weekly_share.next_reset_at,
        },
      }));
      setShareFeedback({ tone: 'neutral', text: t('shareAlreadyCollected') });
    } else if (claim.ineligibleReason === 'profile_private') {
      setShareFeedback({ tone: 'neutral', text: t('shareNeedPublic') });
    } else if (claim.ineligibleReason === 'active_ad_required') {
      setShareFeedback({ tone: 'neutral', text: t('shareNeedActiveAd') });
    }
  }

  if (!dashboard.has_profile) {
    return (
      <section className={styles.card}>
        <h2 className={styles.sectionTitle}>{t('profileRequiredTitle')}</h2>
        <p className={styles.mutedText}>{t('profileRequiredBody')}</p>
        <Button asChild variant="primary">
          <Link href="/account">{t('createProfileCta')}</Link>
        </Button>
      </section>
    );
  }

  const progress = computeNextRewardProgress(
    dashboard.spendable_balance,
    dashboard.custom_avatar_unlocked,
  );
  const nextResetLabel = formatCairoDateTime(dashboard.weekly_share.next_reset_at, locale);
  const selectedListing =
    dashboard.eligible_boost_listings.find((l) => l.id === selectedListingId) ??
    dashboard.eligible_boost_listings[0] ??
    null;

  const progressCopy =
    progress.rewardKey === 'customAvatar'
      ? progress.ready
        ? t('progressReadyAvatar')
        : t('progressCustomAvatar', {
            remaining: progress.remainingPoints.toLocaleString(locale),
          })
      : progress.ready
        ? t('progressReadyBoost')
        : t('progressBoost72h', {
            remaining: progress.remainingPoints.toLocaleString(locale),
          });

  const avatarShortfall = Math.max(0, REWARD_COSTS.customAvatar - dashboard.spendable_balance);
  const boostShortfall = Math.max(0, REWARD_COSTS.boost72h - dashboard.spendable_balance);
  const canRedeemBoostNow =
    dashboard.eligible_personal &&
    boostShortfall === 0 &&
    dashboard.featured_enabled &&
    dashboard.featured_inventory_eligible &&
    dashboard.eligible_boost_listings.length > 0;

  return (
    <div className={styles.grid}>
      {!welcomeDismissed && (
        <section className={styles.bannerSlim} aria-label={t('welcomeTitle')} data-welcome-banner>
          <div className={styles.bannerSlimCopy}>
            <p className={styles.bannerSlimText}>
              <strong>{t('welcomeTitle')}:</strong> {t('welcomeBody')}
            </p>
            {dashboard.welcome_granted_now && (
              <p className={`${styles.pill} ${styles.pillSuccess}`}>
                {t('welcomeGrantNote', { points: dashboard.welcome_grant_points })}
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="secondary"
            className={styles.bannerDismissBtn}
            onClick={handleDismissWelcome}
          >
            {t('welcomeDismiss')}
          </Button>
        </section>
      )}

      {dashboard.account_type === 'business' && (
        <section className={styles.cardSoft} role="note">
          <strong className={styles.sectionTitle}>{t('businessBannerTitle')}</strong>
          <p className={styles.mutedText}>{t('businessBannerBody')}</p>
        </section>
      )}

      {dashboard.welcome_eligible &&
        !dashboard.welcome_claimed &&
        dashboard.welcome_grant_enabled &&
        dashboard.welcome_grant_points > 0 && (
          <section
            className={giftStyles.rewardsEntry}
            aria-labelledby="rewards-welcome-gift-heading"
            data-rewards-welcome-gift-entry
          >
            <div className={giftStyles.rewardsEntryLead}>
              <span className={giftStyles.rewardsEntryIcon} aria-hidden="true">
                <Gift size={18} />
              </span>
              <div className={giftStyles.rewardsEntryCopy}>
                <h2 id="rewards-welcome-gift-heading" className={giftStyles.rewardsEntryTitle}>
                  {tGift('rewardsEntryTitle')}
                </h2>
                <p className={giftStyles.rewardsEntrySub}>
                  {tGift('rewardsEntrySubtitle', {
                    points: dashboard.welcome_grant_points.toLocaleString('en-US'),
                  })}
                </p>
              </div>
            </div>
            <div className={giftStyles.rewardsEntryActions}>
              <button
                type="button"
                className={giftStyles.rewardsEntryBtn}
                disabled={giftClaiming}
                aria-busy={giftClaiming}
                onClick={() => void handleClaimWelcomeGift()}
                data-rewards-welcome-gift-claim
              >
                {giftClaiming
                  ? tGift('claiming')
                  : giftError
                    ? tGift('retryCta')
                    : tGift('claimCta')}
              </button>
              {giftError && (
                <p role="alert" className={giftStyles.rewardsEntryError}>
                  {giftError}
                </p>
              )}
            </div>
          </section>
        )}

      {/* Merged Top Strip: Balance + Progress (start) | Weekly Share & Earn (end) */}
      <section className={styles.rewardsSummaryStrip} aria-labelledby="rewards-balance-heading">
        <div className={styles.rewardsSummaryPane}>
          <h2 id="rewards-balance-heading" className="sr-only">
            {t('cardTitle')}
          </h2>

          <div className={styles.rewardsTopBalance}>
            <div className={styles.balancePrimary}>
              <span className={styles.metricValue} data-spendable-balance>
                <bdi>{dashboard.spendable_balance.toLocaleString(locale)}</bdi>
              </span>
              <span className={styles.mutedText}>{t('pointsShort')}</span>
            </div>

            <span className={`${styles.mutedText} ${styles.tabular}`} data-lifetime-earned>
              {t('lifetimeLabel')}:{' '}
              <bdi>{dashboard.lifetime_earned.toLocaleString(locale)}</bdi>
            </span>
          </div>

          {dashboard.eligible_personal && (
            <div className={styles.progressWrap}>
              <span
                className={
                  progress.ready ? styles.progressReadyText : styles.mutedText
                }
              >
                {progressCopy}
              </span>
              <div
                className={styles.progressTrack}
                role="progressbar"
                aria-valuenow={progress.currentPoints}
                aria-valuemin={0}
                aria-valuemax={progress.targetPoints}
                aria-label={progressCopy}
              >
                <div
                  className={styles.progressFill}
                  style={{ inlineSize: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className={`${styles.rewardsSummaryPane} ${styles.rewardsSharePane}`} aria-labelledby="share-earn-heading">
          <div className={styles.sectionHead}>
            <div className={styles.shareTitleGroup}>
              <h2 id="share-earn-heading" className={styles.sectionTitle}>
                {t('shareHeading')}
              </h2>
              <p className={styles.shareResetLine}>
                <Clock size={13} aria-hidden />
                <bdi>{t('shareNextReset', { date: nextResetLabel })}</bdi>
              </p>
            </div>
            {dashboard.weekly_share.collected_this_week ? (
              <span className={`${styles.pill} ${styles.pillSuccess}`} data-share-collected>
                <CheckCircle2 size={14} aria-hidden />
                {t('shareCollectedBadge')}
              </span>
            ) : dashboard.weekly_share.eligible ? (
              <span className={`${styles.pill} ${styles.pillAccent}`}>
                {t('shareReadyBadge')}
              </span>
            ) : null}
          </div>

          {dashboard.account_type === 'business' ? (
            <p className={styles.mutedText}>{t('shareBusinessNote')}</p>
          ) : !dashboard.is_public ? (
            <div className={styles.shareIneligibleRow}>
              <p className={styles.mutedText}>{t('shareNeedPublic')}</p>
              <Button asChild variant="secondary">
                <Link href="/account">{t('createProfileCta')}</Link>
              </Button>
            </div>
          ) : !dashboard.weekly_share.has_active_ad ? (
            <p className={styles.mutedText}>{t('shareNeedActiveAd')}</p>
          ) : (
            <div className={styles.shareCompactRow}>
              <Button
                type="button"
                variant={dashboard.weekly_share.collected_this_week ? 'secondary' : 'primary'}
                className={styles.sharePrimaryBtn}
                disabled={shareBusy}
                onClick={() => runShareAction('share_profile')}
              >
                <Share2 size={15} aria-hidden />
                <span>{t('shareActionProfile')}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                className={styles.shareSecondaryBtn}
                disabled={shareBusy}
                onClick={() => runShareAction('copy_link')}
              >
                <Link2 size={15} aria-hidden />
                <span>{t('shareActionCopyLink')}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                className={styles.shareQrBtn}
                disabled={shareBusy}
                aria-label={t('shareActionCopyQr')}
                title={t('shareActionCopyQr')}
                onClick={() => runShareAction('copy_qr')}
              >
                <QrCode size={15} aria-hidden />
                <span className={styles.shareQrLabel}>{t('shareActionCopyQr')}</span>
              </Button>
            </div>
          )}

          {shareFeedback && (
            <div
              role={shareFeedback.tone === 'error' ? 'alert' : 'status'}
              className={`${styles.statusMessage} ${
                shareFeedback.tone === 'success'
                  ? styles.pillSuccess
                  : shareFeedback.tone === 'error'
                    ? styles.pillDanger
                    : styles.pillNeutral
              }`}
            >
              {shareFeedback.text}
            </div>
          )}
        </div>
      </section>

      {/* Redeem Catalog: equal-height side by side on desktop, stacked on mobile */}
      <section className={styles.grid} aria-labelledby="catalog-heading">
        <h2 id="catalog-heading" className={styles.sectionTitle}>
          {t('catalogHeading')}
        </h2>

        <div className={styles.catalogGrid}>
          {/* Reward 1: Custom Profile Picture (500 pts one-time) */}
          <article className={`${styles.card} ${styles.rewardCard}`} data-reward-card="avatar">
            <div className={styles.rewardCardTop}>
              <div className={styles.sectionHead}>
                <h3 className={styles.sectionTitle}>
                  <ImageIcon size={16} aria-hidden style={{ display: 'inline', marginInlineEnd: 6 }} />
                  {t('avatarRewardTitle')}
                </h3>
                <span className={`${styles.pill} ${styles.pillAccent}`}>
                  {dashboard.account_type === 'business'
                    ? t('avatarBusinessFreeBadge')
                    : dashboard.custom_avatar_unlocked
                      ? t('avatarUnlockedBadge')
                      : t('avatarRewardCost')}
                </span>
              </div>
              <p className={styles.mutedText}>{t('avatarRewardBody')}</p>
            </div>

            <div className={styles.rewardCardBottom}>
              {avatarState.ok && (
                <div role="status" className={`${styles.statusMessage} ${styles.pillSuccess}`}>
                  {t('redeemAvatarSuccess')}
                </div>
              )}
              {avatarState.error && (
                <div role="alert" className={`${styles.statusMessage} ${styles.pillDanger}`}>
                  {t(errorKeyForRewards(avatarState.error))}
                </div>
              )}

              {dashboard.can_upload_custom_avatar ? (
                <Button asChild variant="secondary">
                  <Link href="/account">{t('avatarUploadCta')}</Link>
                </Button>
              ) : !dashboard.eligible_personal ? (
                <p className={styles.shortfallNote}>{t('errPersonalOnly')}</p>
              ) : avatarShortfall > 0 ? (
                <p className={styles.shortfallNote} data-avatar-shortfall>
                  {t('rewardShortfall', { remaining: avatarShortfall.toLocaleString(locale) })}
                </p>
              ) : avatarConfirmOpen ? (
                <div className={styles.confirmBox}>
                  <strong>{t('avatarConfirmTitle')}</strong>
                  <p className={styles.mutedText}>{t('avatarConfirmBody')}</p>
                  <form action={avatarAction} className={styles.actionRow}>
                    <input type="hidden" name="idempotency_key" value={avatarIdemKey} />
                    <Button type="submit" variant="primary" disabled={avatarPending}>
                      {avatarPending ? t('redeeming') : t('confirmAction')}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={avatarPending}
                      onClick={() => setAvatarConfirmOpen(false)}
                    >
                      {t('cancelAction')}
                    </Button>
                  </form>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => {
                    setAvatarIdemKey(makeIdempotencyKey('avatar'));
                    setAvatarConfirmOpen(true);
                  }}
                >
                  {t('avatarUnlockCta')}
                </Button>
              )}
            </div>
          </article>

          {/* Reward 2: 72-hour Ad Boost (1,000 pts) */}
          <article className={`${styles.card} ${styles.rewardCard}`} data-reward-card="boost">
            <div className={styles.rewardCardTop}>
              <div className={styles.sectionHead}>
                <h3 className={styles.sectionTitle}>
                  <Sparkles size={16} aria-hidden style={{ display: 'inline', marginInlineEnd: 6 }} />
                  {t('boostRewardTitle')}
                </h3>
                <span className={`${styles.pill} ${styles.pillAccent}`}>{t('boostRewardCost')}</span>
              </div>
              <p className={styles.mutedText}>{t('boostRewardBody')}</p>

              <div className={styles.priorityNote} role="note" data-boost-priority-note>
                {t('boostDisclosure')}
              </div>
            </div>

            <div className={styles.rewardCardBottom}>
              {boostState.ok && (
                <div role="status" className={`${styles.statusMessage} ${styles.pillSuccess}`}>
                  {t('redeemBoostSuccess')}
                </div>
              )}
              {boostState.error && (
                <div role="alert" className={`${styles.statusMessage} ${styles.pillDanger}`}>
                  {t(errorKeyForRewards(boostState.error))}
                </div>
              )}

              {!dashboard.eligible_personal ? (
                <p className={styles.shortfallNote}>{t('errPersonalOnly')}</p>
              ) : boostShortfall > 0 ? (
                <p className={styles.shortfallNote} data-boost-shortfall>
                  {t('rewardShortfall', { remaining: boostShortfall.toLocaleString(locale) })}
                </p>
              ) : !dashboard.featured_enabled ? (
                <p className={styles.mutedText}>{t('boostPausedNote')}</p>
              ) : !dashboard.featured_inventory_eligible ? (
                <p className={styles.mutedText}>{t('boostInventoryNote')}</p>
              ) : !canRedeemBoostNow ? (
                <p className={styles.mutedText}>{t('boostNoListings')}</p>
              ) : (
                <>
                  <div>
                    <label htmlFor="reward-boost-listing" className="field-label">
                      {t('boostSelectLabel')}
                    </label>
                    <select
                      id="reward-boost-listing"
                      className={styles.select}
                      value={selectedListing?.id ?? ''}
                      onChange={(e) => setSelectedListingId(e.target.value)}
                      disabled={boostPending}
                    >
                      {dashboard.eligible_boost_listings.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title ?? item.category}
                        </option>
                      ))}
                    </select>
                  </div>

                  {boostConfirmOpen && selectedListing ? (
                    <div className={styles.confirmBox}>
                      <strong>{t('boostConfirmTitle')}</strong>
                      <p className={styles.mutedText}>
                        {t('boostConfirmBody', {
                          title: selectedListing.title ?? selectedListing.category,
                        })}
                      </p>
                      <form action={boostAction} className={styles.actionRow}>
                        <input type="hidden" name="listing_id" value={selectedListing.id} />
                        <input type="hidden" name="idempotency_key" value={boostIdemKey} />
                        <Button type="submit" variant="primary" disabled={boostPending}>
                          {boostPending ? t('redeeming') : t('confirmAction')}
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={boostPending}
                          onClick={() => setBoostConfirmOpen(false)}
                        >
                          {t('cancelAction')}
                        </Button>
                      </form>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="primary"
                      disabled={!selectedListing}
                      onClick={() => {
                        setBoostIdemKey(makeIdempotencyKey('boost'));
                        setBoostConfirmOpen(true);
                      }}
                    >
                      {t('boostRedeemCta')}
                    </Button>
                  )}
                </>
              )}
            </div>
          </article>
        </div>
      </section>

      {/* Unified Tabbed History Card: Redemptions | Points Activity */}
      <section className={styles.historyCard} aria-label={t('historyHeading')}>
        <div className={styles.historyTabs} role="tablist" aria-label={t('historyHeading')}>
          <button
            ref={redemptionsTabRef}
            type="button"
            role="tab"
            id="rewards-tab-redemptions"
            tabIndex={historyTab === 'redemptions' ? 0 : -1}
            aria-selected={historyTab === 'redemptions'}
            aria-controls="rewards-panel-redemptions"
            className={styles.historyTab}
            onClick={() => setHistoryTab('redemptions')}
            onKeyDown={handleHistoryTabKeyDown}
          >
            <span>{t('historyHeading')}</span>
            <span className={styles.historyTabCount}>{dashboard.redemptions.length}</span>
          </button>
          <button
            ref={activityTabRef}
            type="button"
            role="tab"
            id="rewards-tab-activity"
            tabIndex={historyTab === 'activity' ? 0 : -1}
            aria-selected={historyTab === 'activity'}
            aria-controls="rewards-panel-activity"
            className={styles.historyTab}
            data-points-activity-tab
            onClick={() => setHistoryTab('activity')}
            onKeyDown={handleHistoryTabKeyDown}
          >
            <span>{t('activitySummaryCount', { count: dashboard.recent_activity.length })}</span>
          </button>
        </div>

        <div
          id="rewards-panel-redemptions"
          role="tabpanel"
          aria-labelledby="rewards-tab-redemptions"
          hidden={historyTab !== 'redemptions'}
          className={styles.historyPanel}
        >
          {dashboard.redemptions.length === 0 ? (
            <p className={styles.mutedText}>{t('historyEmpty')}</p>
          ) : (
            <>
              {/* Mobile stacked labeled cards (< 640px, zero sideways scroll) */}
              <div className={styles.historyMobileList} data-history-mobile>
                {dashboard.redemptions.map((row) => {
                  const statusKey =
                    row.status === 'active'
                      ? 'historyStatusActive'
                      : row.status === 'paused'
                        ? 'historyStatusPaused'
                        : row.status === 'expired'
                          ? 'historyStatusExpired'
                          : row.status === 'closed'
                            ? 'historyStatusClosed'
                            : 'historyStatusCompleted';
                  const statusClass =
                    row.status === 'active' || row.status === 'completed'
                      ? styles.pillSuccess
                      : row.status === 'paused'
                        ? styles.pillWarn
                        : styles.pillNeutral;
                  const rewardLabel =
                    row.reward_type === 'custom_avatar'
                      ? t('avatarRewardTitle')
                      : t('boostRewardTitle');
                  const detailLabel =
                    row.reward_type === 'boost_72h'
                      ? `${row.listing_title ?? ''} · ${t('historyDuration72h')}`
                      : t('historyPermanent');

                  return (
                    <article key={row.id} className={styles.historyMobileCard}>
                      <div className={styles.historyMobileHead}>
                        <strong>{rewardLabel}</strong>
                        <span className={`${styles.pill} ${statusClass}`}>{t(statusKey)}</span>
                      </div>
                      <dl className={styles.historyMobileMeta}>
                        <div className={styles.historyMobileRow}>
                          <dt>{t('historyColDate')}</dt>
                          <dd className={styles.tabular}>
                            <bdi>{formatCairoDateShort(row.created_at, locale)}</bdi>
                          </dd>
                        </div>
                        <div className={styles.historyMobileRow}>
                          <dt>{t('historyColPoints')}</dt>
                          <dd className={styles.tabular}>
                            <bdi dir="ltr">-{row.points_spent.toLocaleString(locale)}</bdi>
                          </dd>
                        </div>
                        <div className={styles.historyMobileRow}>
                          <dt>{t('historyColDetails')}</dt>
                          <dd dir="auto">{detailLabel}</dd>
                        </div>
                      </dl>
                    </article>
                  );
                })}
              </div>

              {/* Desktop table (>= 640px) */}
              <div
                className={styles.historyDesktop}
                data-history-desktop
                tabIndex={0}
                role="region"
                aria-label={t('redemptionsTab')}
              >
                <table className={styles.historyTable}>
                  <thead>
                    <tr>
                      <th>{t('historyColDate')}</th>
                      <th>{t('historyColReward')}</th>
                      <th>{t('historyColPoints')}</th>
                      <th>{t('historyColStatus')}</th>
                      <th>{t('historyColDetails')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.redemptions.map((row) => {
                      const statusKey =
                        row.status === 'active'
                          ? 'historyStatusActive'
                          : row.status === 'paused'
                            ? 'historyStatusPaused'
                            : row.status === 'expired'
                              ? 'historyStatusExpired'
                              : row.status === 'closed'
                                ? 'historyStatusClosed'
                                : 'historyStatusCompleted';
                      const statusClass =
                        row.status === 'active' || row.status === 'completed'
                          ? styles.pillSuccess
                          : row.status === 'paused'
                            ? styles.pillWarn
                            : styles.pillNeutral;
                      return (
                        <tr key={row.id}>
                          <td className={styles.tabular}>
                            <bdi>{formatCairoDateShort(row.created_at, locale)}</bdi>
                          </td>
                          <td>
                            {row.reward_type === 'custom_avatar'
                              ? t('avatarRewardTitle')
                              : t('boostRewardTitle')}
                          </td>
                          <td className={styles.tabular}>
                            <bdi dir="ltr">-{row.points_spent.toLocaleString(locale)}</bdi>
                          </td>
                          <td>
                            <span className={`${styles.pill} ${statusClass}`}>{t(statusKey)}</span>
                          </td>
                          <td dir="auto">
                            {row.reward_type === 'boost_72h'
                              ? `${row.listing_title ?? ''} · ${t('historyDuration72h')}`
                              : t('historyPermanent')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div
          id="rewards-panel-activity"
          role="tabpanel"
          aria-labelledby="rewards-tab-activity"
          hidden={historyTab !== 'activity'}
          className={styles.historyPanel}
        >
          {dashboard.recent_activity.length === 0 ? (
            <p className={styles.mutedText}>{t('activityEmpty')}</p>
          ) : (
            <div className={styles.activityBody}>
              {dashboard.recent_activity.map((entry) => {
                const labelKey =
                  entry.entry_type === 'welcome_grant'
                    ? 'entryWelcomeGrant'
                    : entry.entry_type === 'weekly_share'
                      ? 'entryWeeklyShare'
                      : entry.entry_type === 'idea_reward'
                        ? 'entryIdeaReward'
                        : entry.entry_type === 'redeem_custom_avatar'
                          ? 'entryRedeemAvatar'
                          : entry.entry_type === 'redeem_boost_72h'
                            ? 'entryRedeemBoost'
                            : 'entryAdminAdjustment';
                const positive = entry.points_delta > 0;
                return (
                  <div key={entry.id} className={styles.activityRow}>
                    <div>
                      <strong>{t(labelKey)}</strong>
                      {entry.reason && (
                        <p className={styles.mutedText} dir="auto">
                          {entry.reason}
                        </p>
                      )}
                    </div>
                    <div style={{ textAlign: 'end' }}>
                      <span
                        className={`${styles.pill} ${positive ? styles.pillSuccess : styles.pillNeutral}`}
                      >
                        <bdi dir="ltr">
                          {positive ? `+${entry.points_delta}` : entry.points_delta}
                        </bdi>
                      </span>
                      <p className={`${styles.mutedText} ${styles.tabular}`}>
                        <bdi>{formatCairoDateShort(entry.created_at, locale)}</bdi>
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {giftToastPoints !== null && (
        <WelcomeGiftToast
          message={tGift('toastAdded', { points: giftToastPoints.toLocaleString('en-US') })}
          actionLabel={tGift('toastViewRewards')}
          showAction={false}
          onDismiss={handleDismissGiftToast}
        />
      )}
    </div>
  );
}
