import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { getTranslations } from 'next-intl/server';
import {
  ownerFeaturedBoostSchema,
  resolveFeaturedStatusKey,
  splitDurationMinutes,
} from '@/features/admin/featured-state';
import {
  sellerFeaturedDashboardSchema,
  type OwnerFeaturedSummary,
  type SellerFeaturedDashboard,
} from './types';

const boosts = z.array(ownerFeaturedBoostSchema);

export async function fetchOwnerFeaturedLabels(
  client: SupabaseClient,
  locale: string,
): Promise<Record<string, OwnerFeaturedSummary>> {
  if (process.env.FEATURED_ADS_ENABLED !== '1') return {};
  const { data } = await client.rpc('my_featured_boosts');
  const parsed = boosts.safeParse(data);
  if (!parsed.success) return {};
  const t = await getTranslations('featured');
  const cairo = new Intl.DateTimeFormat(locale, {
    timeZone: 'Africa/Cairo',
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const entries: [string, OwnerFeaturedSummary][] = [];
  for (const boost of parsed.data) {
    const statusKey = resolveFeaturedStatusKey(boost);
    if (!statusKey) continue;

    const remainingMinutes = boost.remaining_minutes ?? boost.minutes;
    const rem = splitDurationMinutes(remainingMinutes);
    const pauseRem =
      typeof boost.pause_remaining_minutes === 'number'
        ? splitDurationMinutes(boost.pause_remaining_minutes)
        : null;

    let detail: string | null = null;
    let tone: OwnerFeaturedSummary['tone'] = 'paused';

    if (statusKey === 'statusRunning') {
      tone = 'running';
      const endsLabel = boost.ends_at ? cairo.format(new Date(boost.ends_at)) : null;
      detail = endsLabel
        ? t('sellerRunningDetail', {
            days: rem.days,
            hours: rem.hours,
            minutes: rem.minutes,
            date: endsLabel,
          })
        : t('remainingDuration', { days: rem.days, hours: rem.hours, minutes: rem.minutes });
    } else if (statusKey === 'statusPausedPending') {
      tone = 'paused';
      detail = t('sellerPlatformPendingDetail', {
        days: rem.days,
        hours: rem.hours,
        minutes: rem.minutes,
      });
    } else if (statusKey === 'statusPausedInventory' || statusKey === 'statusPausedPlatformDisabled') {
      tone = 'paused';
      detail = t(
        statusKey === 'statusPausedPlatformDisabled'
          ? 'platformPauseFrozen'
          : 'sellerPlatformInventoryDetail',
        {
          days: rem.days,
          hours: rem.hours,
          minutes: rem.minutes,
        },
      );
    } else if (statusKey === 'statusPausedIdentityUnconfirmed') {
      tone = 'warning';
      detail = t('sellerIdentityUnconfirmedDetail', {
        days: rem.days,
        hours: rem.hours,
        minutes: rem.minutes,
      });
    } else if (statusKey === 'statusPauseExhausted') {
      tone = 'warning';
      const endsLabel = boost.ends_at ? cairo.format(new Date(boost.ends_at)) : '';
      detail = t('exhausted', { date: endsLabel });
    } else if (statusKey === 'statusExpired' || statusKey === 'statusCancelled') {
      tone = 'muted';
      const endedDate = boost.closed_at ?? boost.ends_at;
      detail = endedDate ? t('endedAt', { date: cairo.format(new Date(endedDate)) }) : null;
    } else {
      // Seller-controlled pause with remaining allowance
      tone = 'paused';
      const deadlineLabel = boost.pause_until ? cairo.format(new Date(boost.pause_until)) : null;
      if (pauseRem && deadlineLabel) {
        detail = t('sellerPausedDetail', {
          days: rem.days,
          hours: rem.hours,
          minutes: rem.minutes,
          pauseDays: pauseRem.days,
          pauseHours: pauseRem.hours,
          date: deadlineLabel,
        });
      } else if (deadlineLabel) {
        detail = t('paused', {
          hours: Math.floor(remainingMinutes / 60),
          minutes: remainingMinutes % 60,
          date: deadlineLabel,
        });
      } else {
        detail = t('remainingDuration', { days: rem.days, hours: rem.hours, minutes: rem.minutes });
      }
    }

    entries.push([
      boost.id,
      {
        statusLabel: t(statusKey),
        detail,
        tone,
      },
    ]);
  }
  return Object.fromEntries(entries);
}

export async function fetchSellerFeaturedDashboard(
  client: SupabaseClient,
): Promise<SellerFeaturedDashboard | null> {
  if (process.env.FEATURED_ADS_ENABLED !== '1') return null;
  const { data, error } = await client.rpc('my_featured_dashboard');
  if (error || !data) return null;
  const parsed = sellerFeaturedDashboardSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}
