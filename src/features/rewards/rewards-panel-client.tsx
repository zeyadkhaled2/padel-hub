'use client';

import { useActionState, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  Award,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Link2,
  QrCode,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { buildRaketnaQrCardDataUrl, shareProfileQrCard } from '@/features/profile/qr-card';
import { Link } from '@/i18n/navigation';
import {
  claimWeeklyShareRewardAction,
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
  type RewardsDashboard,
  type ShareActionType,
} from './types';
import styles from '../community/community.module.css';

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
  const publicT = useTranslations('publicProfile');
  const locale = useLocale();
  const [dashboard, setDashboard] = useState<RewardsDashboard>(initial);
  const [welcomeDismissed, setWelcomeDismissed] = useState(initial.welcome_notice_dismissed);
  const [shareFeedback, setShareFeedback] = useState<{ tone: 'success' | 'neutral' | 'error'; text: string } | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [, startTransition] = useTransition();

  const [avatarConfirmOpen, setAvatarConfirmOpen] = useState(false);
  const [avatarIdemKey, setAvatarIdemKey] = useState(() => makeIdempotencyKey('avatar'));

  const [selectedListingId, setSelectedListingId] = useState<string>(
    initial.eligible_boost_listings[0]?.id ?? '',
  );
  const [boostConfirmOpen, setBoostConfirmOpen] = useState(false);
  const [boostIdemKey, setBoostIdemKey] = useState(() => makeIdempotencyKey('boost'));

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

    let completed = false;
    try {
      if (actionType === 'copy_link') {
        await navigator.clipboard.writeText(url);
        completed = true;
      } else if (actionType === 'share_profile') {
        if (typeof navigator.share === 'function') {
          await navigator.share({
            title: publicT('qrShareTitle', { username: dashboard.username }),
            text: publicT('qrShareText', { username: dashboard.username }),
            url,
          });
          completed = true;
        } else {
          await navigator.clipboard.writeText(url);
          completed = true;
        }
      } else if (actionType === 'copy_qr') {
        const qrDataUrl = await buildRaketnaQrCardDataUrl({
          origin: window.location.origin,
          publicId: dashboard.public_id,
          username: dashboard.username,
        });
        const outcome = await shareProfileQrCard({
          qrDataUrl,
          username: dashboard.username,
          profileUrl: url,
          shareTitle: publicT('qrShareTitle', { username: dashboard.username }),
          shareText: publicT('qrShareText', { username: dashboard.username }),
        });
        completed =
          outcome.kind === 'shared' ||
          outcome.kind === 'imageCopied' ||
          outcome.kind === 'linkCopied';
      }
    } catch {
      // Cancelled share or failed clipboard: NEVER award points!
      completed = false;
    }

    if (!completed) {
      setShareBusy(false);
      setShareFeedback({ tone: 'neutral', text: t('shareActionFailed') });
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
        },
      }));
      setShareFeedback({ tone: 'success', text: t('shareJustAwarded') });
    } else if (claim.alreadyCollected) {
      setDashboard((curr) => ({
        ...curr,
        weekly_share: { ...curr.weekly_share, collected_this_week: true },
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
            remaining: progress.remainingPoints,
            target: progress.targetPoints,
          })
      : progress.ready
        ? t('progressReadyBoost')
        : t('progressBoost72h', {
            remaining: progress.remainingPoints,
            target: progress.targetPoints,
          });

  return (
    <div className={styles.grid}>
      {!welcomeDismissed && (
        <section className={styles.banner} aria-label={t('welcomeTitle')} data-welcome-banner>
          <div className={styles.grid} style={{ gap: 6 }}>
            <strong className={styles.sectionTitle}>{t('welcomeTitle')}</strong>
            <p className={styles.mutedText}>{t('welcomeBody')}</p>
            {dashboard.welcome_granted_now && (
              <p className={`${styles.pill} ${styles.pillSuccess}`}>
                {t('welcomeGrantNote', { points: dashboard.welcome_grant_points })}
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('welcomeDismiss')}
            onClick={handleDismissWelcome}
          >
            <X size={18} aria-hidden />
          </Button>
        </section>
      )}

      {dashboard.account_type === 'business' && (
        <section className={styles.cardSoft} role="note">
          <strong className={styles.sectionTitle}>{t('businessBannerTitle')}</strong>
          <p className={styles.mutedText}>{t('businessBannerBody')}</p>
        </section>
      )}

      {/* Balance & Progress toward next real reward (no levels) */}
      <section className={styles.card} aria-labelledby="rewards-balance-heading">
        <div className={styles.sectionHead}>
          <div>
            <span className={styles.eyebrow}>
              <Award size={14} aria-hidden />
              {t('eyebrow')}
            </span>
            <h2 id="rewards-balance-heading" className={styles.sectionTitle}>
              {t('cardTitle')}
            </h2>
          </div>
        </div>

        <div className={styles.balanceGrid}>
          <div className={styles.metricTile}>
            <span className={styles.metricLabel}>{t('balanceLabel')}</span>
            <span className={styles.metricValue} data-spendable-balance>
              {t('pointsUnit', { points: dashboard.spendable_balance.toLocaleString(locale) })}
            </span>
          </div>
          <div className={styles.metricTile}>
            <span className={styles.metricLabel}>{t('lifetimeLabel')}</span>
            <span className={styles.metricValue} data-lifetime-earned>
              {t('pointsUnit', { points: dashboard.lifetime_earned.toLocaleString(locale) })}
            </span>
          </div>
        </div>

        {dashboard.eligible_personal && (
          <div className={styles.progressWrap}>
            <div className={styles.sectionHead}>
              <span className={styles.mutedText}>{progressCopy}</span>
              <span className={`${styles.mutedText} ${styles.tabular}`}>{progress.percent}%</span>
            </div>
            <div
              className={styles.progressTrack}
              role="progressbar"
              aria-valuenow={progress.currentPoints}
              aria-valuemin={0}
              aria-valuemax={progress.targetPoints}
              aria-label={progressCopy}
            >
              <div className={styles.progressFill} style={{ inlineSize: `${progress.percent}%` }} />
            </div>
          </div>
        )}
      </section>

      {/* Share & Earn (50 pts/week, Africa/Cairo Saturday 00:00) */}
      <section className={styles.card} aria-labelledby="share-earn-heading">
        <div className={styles.sectionHead}>
          <div>
            <h2 id="share-earn-heading" className={styles.sectionTitle}>
              {t('shareHeading')}
            </h2>
            <p className={styles.mutedText}>{t('shareSubtitle')}</p>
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

        <p className={styles.mutedText}>
          <Clock size={14} aria-hidden style={{ display: 'inline', marginInlineEnd: 6 }} />
          {t('shareNextReset', { date: nextResetLabel })}
        </p>

        {dashboard.account_type === 'business' ? (
          <p className={styles.mutedText}>{t('shareBusinessNote')}</p>
        ) : !dashboard.is_public ? (
          <div className={styles.cardSoft}>
            <p className={styles.mutedText}>{t('shareNeedPublic')}</p>
            <Button asChild variant="secondary">
              <Link href="/account">{t('createProfileCta')}</Link>
            </Button>
          </div>
        ) : !dashboard.weekly_share.has_active_ad ? (
          <div className={styles.cardSoft}>
            <p className={styles.mutedText}>{t('shareNeedActiveAd')}</p>
          </div>
        ) : (
          <div className={styles.actionRow}>
            <Button
              type="button"
              variant="primary"
              disabled={shareBusy}
              onClick={() => runShareAction('share_profile')}
            >
              <Share2 size={16} aria-hidden />
              <span>{t('shareActionProfile')}</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={shareBusy}
              onClick={() => runShareAction('copy_link')}
            >
              <Link2 size={16} aria-hidden />
              <span>{t('shareActionCopyLink')}</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={shareBusy}
              onClick={() => runShareAction('copy_qr')}
            >
              <QrCode size={16} aria-hidden />
              <span>{t('shareActionCopyQr')}</span>
            </Button>
          </div>
        )}

        <p className={styles.mutedText}>{t('shareHonestNote')}</p>

        {shareFeedback && (
          <div
            role="status"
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
      </section>

      {/* Redeem Catalog */}
      <section className={styles.grid} aria-labelledby="catalog-heading">
        <h2 id="catalog-heading" className={styles.sectionTitle}>
          {t('catalogHeading')}
        </h2>

        <div className={styles.catalogGrid}>
          {/* Reward 1: Custom Profile Picture (500 pts one-time) */}
          <article className={styles.card}>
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
                disabled={
                  !dashboard.eligible_personal ||
                  dashboard.spendable_balance < REWARD_COSTS.customAvatar
                }
                onClick={() => {
                  setAvatarIdemKey(makeIdempotencyKey('avatar'));
                  setAvatarConfirmOpen(true);
                }}
              >
                {t('avatarUnlockCta')}
              </Button>
            )}
          </article>

          {/* Reward 2: 72-hour Ad Boost (1,000 pts) */}
          <article className={styles.card}>
            <div className={styles.sectionHead}>
              <h3 className={styles.sectionTitle}>
                <Sparkles size={16} aria-hidden style={{ display: 'inline', marginInlineEnd: 6 }} />
                {t('boostRewardTitle')}
              </h3>
              <span className={`${styles.pill} ${styles.pillAccent}`}>{t('boostRewardCost')}</span>
            </div>
            <p className={styles.mutedText}>{t('boostRewardBody')}</p>

            <div className={styles.disclosureBox} role="note">
              {t('boostDisclosure')}
            </div>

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

            {!dashboard.featured_enabled ? (
              <p className={styles.mutedText}>{t('boostPausedNote')}</p>
            ) : !dashboard.featured_inventory_eligible ? (
              <p className={styles.mutedText}>{t('boostInventoryNote')}</p>
            ) : dashboard.eligible_boost_listings.length === 0 ? (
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
                      {t('boostConfirmBody', { title: selectedListing.title ?? selectedListing.category })}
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
                    disabled={
                      !dashboard.eligible_personal ||
                      dashboard.spendable_balance < REWARD_COSTS.boost72h ||
                      !selectedListing
                    }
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
          </article>
        </div>
      </section>

      {/* Redemption History (persists after expiry) */}
      <section className={styles.card} aria-labelledby="redemption-history-heading">
        <h2 id="redemption-history-heading" className={styles.sectionTitle}>
          {t('historyHeading')}
        </h2>
        {dashboard.redemptions.length === 0 ? (
          <p className={styles.mutedText}>{t('historyEmpty')}</p>
        ) : (
          <div className={styles.historyTableWrap}>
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
                      <td className={styles.tabular}>{formatCairoDateShort(row.created_at, locale)}</td>
                      <td>
                        {row.reward_type === 'custom_avatar'
                          ? t('avatarRewardTitle')
                          : t('boostRewardTitle')}
                      </td>
                      <td className={styles.tabular}>-{row.points_spent.toLocaleString(locale)}</td>
                      <td>
                        <span className={`${styles.pill} ${statusClass}`}>{t(statusKey)}</span>
                      </td>
                      <td>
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
        )}
      </section>

      {/* Recent Points Activity */}
      <section className={styles.card} aria-labelledby="points-activity-heading">
        <h2 id="points-activity-heading" className={styles.sectionTitle}>
          {t('activityHeading')}
        </h2>
        {dashboard.recent_activity.length === 0 ? (
          <p className={styles.mutedText}>{t('activityEmpty')}</p>
        ) : (
          <div className={styles.ideaList}>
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
                <div key={entry.id} className={styles.profileRewardsShareRow}>
                  <div>
                    <strong>{t(labelKey)}</strong>
                    {entry.reason && <p className={styles.mutedText}>{entry.reason}</p>}
                  </div>
                  <div style={{ textAlign: 'end' }}>
                    <span
                      className={`${styles.pill} ${positive ? styles.pillSuccess : styles.pillNeutral}`}
                    >
                      {positive ? `+${entry.points_delta}` : entry.points_delta}
                    </span>
                    <p className={`${styles.mutedText} ${styles.tabular}`}>
                      {formatCairoDateShort(entry.created_at, locale)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
