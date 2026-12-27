'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { CheckCircle2, Link2, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { claimWeeklyShareRewardAction } from './actions';
import {
  computeNextRewardProgress,
  formatCairoWeekdayDate,
  WELCOME_GIFT_REWARDS_SYNC_EVENT,
  type RewardsDashboard,
  type ShareActionType,
} from './types';
import styles from '../community/community.module.css';

export type ShareRewardFeedback = {
  tone: 'success' | 'info' | 'error';
  kind?: 'awarded' | 'already_collected' | 'cancelled' | 'ineligible' | 'error';
  text: string;
};

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

/**
 * Compact My Profile Rewards Card.
 * Single calm panel: available balance + quiet View rewards link opposite,
 * one progress bar + one short goal line (no lifetime, percent, or extra boxes),
 * and one weekly status row (available vs collected with Cairo reset date vs
 * succinct ineligibility). Zero polling, zero duplicate collected banner.
 */
export function ProfileRewardsCard({
  initial,
  data: controlledData,
  busy: controlledBusy,
  feedback: controlledFeedback,
  onClaimShare,
  onShareOutcome,
}: {
  initial: RewardsDashboard;
  data?: RewardsDashboard;
  busy?: boolean;
  feedback?: ShareRewardFeedback | null;
  onClaimShare?: (action: ShareActionType) => Promise<void>;
  onShareOutcome?: (outcome: 'cancelled' | 'failed') => void;
}) {
  const t = useTranslations('rewards');
  const publicT = useTranslations('publicProfile');
  const locale = useLocale();
  const router = useRouter();
  const [prevInitial, setPrevInitial] = useState(initial);
  const [localData, setLocalData] = useState(initial);
  const [localBusy, setLocalBusy] = useState(false);
  const [localFeedback, setLocalFeedback] = useState<ShareRewardFeedback | null>(null);
  const inFlightRef = useRef(false);
  const seqRef = useRef(0);

  if (prevInitial !== initial) {
    setPrevInitial(initial);
    setLocalData(initial);
  }

  useEffect(() => {
    const sync = () => {
      router.refresh();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === WELCOME_GIFT_REWARDS_SYNC_EVENT) {
        sync();
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(WELCOME_GIFT_REWARDS_SYNC_EVENT, sync);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(WELCOME_GIFT_REWARDS_SYNC_EVENT, sync);
    };
  }, [router]);

  const data = controlledData ?? localData;
  const busy = controlledBusy ?? localBusy;
  const feedback = controlledFeedback !== undefined ? controlledFeedback : localFeedback;

  if (!data.has_profile || data.account_type === 'business') return null;

  const progress = computeNextRewardProgress(
    data.spendable_balance,
    data.custom_avatar_unlocked,
  );
  const nextResetDate = formatCairoWeekdayDate(data.weekly_share.next_reset_at, locale);
  const progressText =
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

  async function handleQuickShare(mode: 'copy_link' | 'share_profile') {
    if (!data.username || busy || inFlightRef.current) return;
    const url = `${window.location.origin}/@${encodeURIComponent(data.username)}`;
    let outcome: 'ok' | 'cancelled' | 'failed' = 'failed';
    try {
      if (mode === 'share_profile' && typeof navigator.share === 'function') {
        await navigator.share({
          title: publicT('qrShareTitle', { username: data.username }),
          text: publicT('qrShareText', { username: data.username }),
          url,
        });
        outcome = 'ok';
      } else {
        await navigator.clipboard.writeText(url);
        outcome = 'ok';
      }
    } catch (error) {
      outcome = isAbortError(error) ? 'cancelled' : 'failed';
    }

    if (outcome !== 'ok') {
      if (onShareOutcome) {
        onShareOutcome(outcome);
      } else {
        setLocalFeedback({
          tone: outcome === 'cancelled' ? 'info' : 'error',
          kind: outcome === 'cancelled' ? 'cancelled' : 'error',
          text: outcome === 'cancelled' ? t('shareActionCancelled') : t('shareActionFailed'),
        });
      }
      return;
    }

    if (onClaimShare) {
      await onClaimShare(mode);
      return;
    }

    inFlightRef.current = true;
    setLocalBusy(true);
    setLocalFeedback(null);
    const reqSeq = ++seqRef.current;
    try {
      const res = await claimWeeklyShareRewardAction(mode);
      if (reqSeq !== seqRef.current) return;
      if (!res.ok) {
        setLocalFeedback({ tone: 'error', kind: 'error', text: t('errGeneric') });
        return;
      }
      setLocalData((curr) => ({
        ...curr,
        spendable_balance: res.spendableBalance,
        lifetime_earned: res.lifetimeEarned,
        weekly_share: {
          ...curr.weekly_share,
          collected_this_week:
            res.awarded || res.alreadyCollected || curr.weekly_share.collected_this_week,
          collected_action: res.awarded ? mode : curr.weekly_share.collected_action,
          eligible: res.eligible,
          next_reset_at: res.nextResetAt || curr.weekly_share.next_reset_at,
        },
      }));
      if (res.awarded) {
        setLocalFeedback({ tone: 'success', kind: 'awarded', text: t('shareJustAwarded') });
      } else if (res.alreadyCollected) {
        setLocalFeedback({
          tone: 'info',
          kind: 'already_collected',
          text: t('shareAlreadyCollected'),
        });
      }
    } catch {
      if (reqSeq === seqRef.current) {
        setLocalFeedback({ tone: 'error', kind: 'error', text: t('errGeneric') });
      }
    } finally {
      inFlightRef.current = false;
      setLocalBusy(false);
    }
  }

  // Never render a second permanent success/already-collected box when the weekly row
  // already shows collected state; reserve inline alert for cancellations and errors.
  const showVisibleFeedback = Boolean(
    feedback &&
      (feedback.tone === 'error' ||
        feedback.kind === 'cancelled' ||
        (!data.weekly_share.collected_this_week && feedback.kind === 'ineligible')),
  );

  return (
    <section
      className={styles.profileRewardsCard}
      aria-labelledby="profile-rewards-card-heading"
      data-profile-rewards-card
    >
      <h2 id="profile-rewards-card-heading" className="sr-only">
        {t('cardTitle')}
      </h2>

      <div className={styles.profileRewardsHead}>
        <div className={styles.profileRewardsBalance}>
          <strong className={styles.profileRewardsNumber} data-rewards-balance>
            <bdi>{data.spendable_balance.toLocaleString(locale)}</bdi>
          </strong>
          <span className={styles.mutedText}>{t('pointsShort')}</span>
        </div>

        <Link href="/community?tab=rewards" className={styles.quietLink}>
          {t('viewRewardsLink')}
        </Link>
      </div>

      <div className={styles.progressWrap}>
        <div className={styles.progressGoalRow}>
          <span className={styles.mutedText}>{progressText}</span>
          {progress.ready && (
            <Link href="/community?tab=rewards" className={styles.quietLink}>
              {t('progressReadyLink')}
            </Link>
          )}
        </div>
        <div
          className={styles.progressTrack}
          role="progressbar"
          aria-valuenow={progress.currentPoints}
          aria-valuemin={0}
          aria-valuemax={progress.targetPoints}
          aria-label={progressText}
        >
          <div
            className={styles.progressFill}
            style={{ inlineSize: `${progress.percent}%` }}
          />
        </div>
      </div>

      <div className={styles.profileRewardsWeeklyRow}>
        {data.weekly_share.collected_this_week ? (
          <span
            className={styles.collectedLine}
            data-rewards-collected="true"
            data-rewards-next-reset
          >
            <CheckCircle2 size={15} aria-hidden />
            <span>{t('shareCollectedCompact', { date: nextResetDate })}</span>
          </span>
        ) : data.weekly_share.eligible ? (
          <div className={styles.profileRewardsActions} data-rewards-collected="false">
            <Button
              type="button"
              variant="primary"
              className={styles.profileRewardsPrimaryBtn}
              disabled={busy}
              onClick={() => handleQuickShare('share_profile')}
            >
              <Share2 size={15} aria-hidden />
              <span>{t('shareProfileEarnCta')}</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className={styles.profileRewardsCopyBtn}
              disabled={busy}
              aria-label={t('shareActionCopyLink')}
              title={t('shareActionCopyLink')}
              onClick={() => handleQuickShare('copy_link')}
            >
              <Link2 size={16} aria-hidden />
            </Button>
          </div>
        ) : (
          <p className={styles.mutedText} data-rewards-ineligible>
            {data.weekly_share.ineligible_reason === 'profile_private'
              ? t('shareNeedPublicShort')
              : data.weekly_share.ineligible_reason === 'active_ad_required'
                ? t('shareNeedActiveAdShort')
                : t('shareNeedProfile')}
          </p>
        )}
      </div>

      {/* Always announce status changes to screen readers without duplicating collected UI. */}
      <span className="sr-only" role="status" aria-live="polite" data-rewards-announcement>
        {feedback?.text ?? ''}
      </span>

      {showVisibleFeedback && feedback && (
        <p
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          data-rewards-feedback={feedback.tone}
          className={`${styles.statusMessage} ${
            feedback.tone === 'error' ? styles.pillDanger : styles.pillNeutral
          }`}
        >
          {feedback.text}
        </p>
      )}
    </section>
  );
}
