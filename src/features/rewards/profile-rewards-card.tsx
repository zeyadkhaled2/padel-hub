'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Award, CheckCircle2, Clock, Link2, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { claimWeeklyShareRewardAction } from './actions';
import {
  computeNextRewardProgress,
  formatCairoDateTime,
  type RewardsDashboard,
} from './types';
import styles from '../community/community.module.css';

/**
 * My Profile Rewards Card (draft card for joint owner design review).
 * Shows current spendable balance, lifetime earned, progress toward an available
 * reward (500 pts Custom photo or 1,000 pts 72h Boost — no levels), Share & Earn
 * collected state + next Cairo reset time, and Explore rewards CTA. Zero polling.
 */
export function ProfileRewardsCard({
  initial,
}: {
  initial: RewardsDashboard;
}) {
  const t = useTranslations('rewards');
  const publicT = useTranslations('publicProfile');
  const locale = useLocale();
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string>('');

  if (!data.has_profile) return null;

  const progress = computeNextRewardProgress(
    data.spendable_balance,
    data.custom_avatar_unlocked,
  );
  const nextResetLabel = formatCairoDateTime(data.weekly_share.next_reset_at, locale);
  const progressText =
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

  async function handleQuickShare(mode: 'copy_link' | 'share_profile') {
    if (!data.username || busy) return;
    setBusy(true);
    setFeedback('');
    const url = `${window.location.origin}/@${encodeURIComponent(data.username)}`;
    let ok = false;
    try {
      if (mode === 'share_profile' && typeof navigator.share === 'function') {
        await navigator.share({
          title: publicT('qrShareTitle', { username: data.username }),
          text: publicT('qrShareText', { username: data.username }),
          url,
        });
        ok = true;
      } else {
        await navigator.clipboard.writeText(url);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok) {
      setBusy(false);
      setFeedback(t('shareActionFailed'));
      return;
    }

    const res = await claimWeeklyShareRewardAction(mode);
    setBusy(false);
    if (res.ok && res.awarded) {
      setData((curr) => ({
        ...curr,
        spendable_balance: res.spendableBalance,
        lifetime_earned: res.lifetimeEarned,
        weekly_share: {
          ...curr.weekly_share,
          collected_this_week: true,
          collected_action: mode,
        },
      }));
      setFeedback(t('shareJustAwarded'));
    } else if (res.ok && res.alreadyCollected) {
      setData((curr) => ({
        ...curr,
        weekly_share: { ...curr.weekly_share, collected_this_week: true },
      }));
      setFeedback(t('shareAlreadyCollected'));
    }
  }

  return (
    <section
      className={styles.profileRewardsCard}
      aria-labelledby="profile-rewards-card-heading"
      data-profile-rewards-card
    >
      <div className={styles.profileRewardsHead}>
        <div>
          <span className={styles.eyebrow}>
            <Award size={14} aria-hidden />
            {t('cardTitle')}
          </span>
          <div className={styles.profileRewardsBalance} style={{ marginBlockStart: 6 }}>
            <strong
              id="profile-rewards-card-heading"
              className={styles.profileRewardsNumber}
            >
              {data.spendable_balance.toLocaleString(locale)}
            </strong>
            <span className={styles.mutedText}>{t('pointsShort')}</span>
          </div>
          <p className={`${styles.mutedText} ${styles.tabular}`}>
            {t('lifetimeLabel')}: {data.lifetime_earned.toLocaleString(locale)}
          </p>
        </div>

        <Button asChild variant="secondary">
          <Link href="/community?tab=rewards">{t('exploreCta')}</Link>
        </Button>
      </div>

      {data.account_type === 'business' ? (
        <p className={styles.mutedText}>{t('businessBannerBody')}</p>
      ) : (
        <>
          <div className={styles.progressWrap}>
            <div className={styles.sectionHead}>
              <span className={styles.mutedText}>{progressText}</span>
              <span className={`${styles.mutedText} ${styles.tabular}`}>
                {progress.percent}%
              </span>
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

          <div className={styles.profileRewardsShareRow}>
            <div style={{ display: 'grid', gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong>{t('shareHeading')}</strong>
                {data.weekly_share.collected_this_week ? (
                  <span className={`${styles.pill} ${styles.pillSuccess}`}>
                    <CheckCircle2 size={13} aria-hidden />
                    {t('shareCollectedBadge')}
                  </span>
                ) : data.weekly_share.eligible ? (
                  <span className={`${styles.pill} ${styles.pillAccent}`}>
                    {t('shareReadyBadge')}
                  </span>
                ) : null}
              </div>
              <span className={styles.mutedText}>
                <Clock size={12} aria-hidden style={{ display: 'inline', marginInlineEnd: 5 }} />
                {t('shareNextReset', { date: nextResetLabel })}
              </span>
            </div>

            {data.weekly_share.eligible && !data.weekly_share.collected_this_week && (
              <div className={styles.actionRow}>
                <Button
                  type="button"
                  variant="primary"
                  disabled={busy}
                  onClick={() => handleQuickShare('share_profile')}
                >
                  <Share2 size={15} aria-hidden />
                  <span>{t('shareActionProfile')}</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => handleQuickShare('copy_link')}
                >
                  <Link2 size={15} aria-hidden />
                  <span>{t('shareActionCopyLink')}</span>
                </Button>
              </div>
            )}
          </div>

          {!data.weekly_share.eligible && data.weekly_share.ineligible_reason && (
            <p className={styles.mutedText}>
              {data.weekly_share.ineligible_reason === 'profile_private'
                ? t('shareNeedPublic')
                : data.weekly_share.ineligible_reason === 'active_ad_required'
                  ? t('shareNeedActiveAd')
                  : null}
            </p>
          )}

          {feedback && (
            <p role="status" className={`${styles.statusMessage} ${styles.pillSuccess}`}>
              {feedback}
            </p>
          )}
        </>
      )}
    </section>
  );
}
