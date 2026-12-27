import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { hasSupabaseAuthCookie } from '@/features/auth/validation';
import { anonClient } from '@/server/supabase/clients';
import { verifiedClient } from '@/server/supabase/server';
import {
  parseAdminPendingAvatars,
  parseAdminRewardLookup,
  parseRewardsDashboard,
  parseWelcomeGiftState,
  type AdminPendingAvatarsPage,
  type AdminRewardLookup,
  type RewardsDashboard,
  type WelcomeGiftState,
} from './types';

const DISABLED_WELCOME_GIFT: WelcomeGiftState = {
  enabled: false,
  points: 0,
  audience: 'none',
  eligible: false,
  claimed: false,
  account_key: null,
};

/**
 * Fetches server-resolved Welcome Gift eligibility for the homepage.
 * Uses the authenticated client only when an auth cookie exists, avoiding
 * unnecessary auth work for guests while preventing guest-state flashes.
 */
export async function fetchWelcomeGiftState(): Promise<WelcomeGiftState> {
  try {
    const store = await cookies();
    const hasAuth = hasSupabaseAuthCookie(store.getAll());
    let client: SupabaseClient | null = null;
    if (hasAuth) {
      client = await verifiedClient();
    }
    if (!client) {
      client = anonClient();
    }
    if (!client) return DISABLED_WELCOME_GIFT;

    const { data, error } = await client.rpc('get_welcome_gift_state');
    if (error) return DISABLED_WELCOME_GIFT;
    return parseWelcomeGiftState(data) ?? DISABLED_WELCOME_GIFT;
  } catch {
    return DISABLED_WELCOME_GIFT;
  }
}

export async function fetchMyRewardsDashboard(
  client: SupabaseClient,
): Promise<{ data: RewardsDashboard | null; error: boolean }> {
  const { data, error } = await client.rpc('get_my_rewards_dashboard');
  if (error) return { data: null, error: true };
  const parsed = parseRewardsDashboard(data);
  return { data: parsed, error: !parsed };
}

export async function fetchAdminRewardLookup(
  client: SupabaseClient,
  query: string,
): Promise<{ data: AdminRewardLookup | null; notFound?: boolean; error: boolean }> {
  const trimmed = query.trim();
  if (!trimmed) return { data: null, error: false };
  const { data, error } = await client.rpc('admin_lookup_reward_account', {
    p_query: trimmed,
  });
  if (error) return { data: null, error: true };
  if (data === null) return { data: null, notFound: true, error: false };
  const parsed = parseAdminRewardLookup(data);
  return { data: parsed, error: !parsed };
}

export async function fetchAdminPendingAvatars(
  client: SupabaseClient,
  status: string = 'pending',
  page: number = 1,
): Promise<{ data: AdminPendingAvatarsPage | null; error: boolean }> {
  const { data, error } = await client.rpc('admin_list_pending_avatars', {
    p_status: status,
    p_page: page,
  });
  if (error) return { data: null, error: true };
  const parsed = parseAdminPendingAvatars(data);
  return { data: parsed, error: !parsed };
}

export type AdminRewardsSettings = {
  rewards_welcome_grant_enabled: boolean;
  rewards_welcome_grant_points: number;
};

export async function fetchAdminRewardsSettings(
  client: SupabaseClient,
): Promise<{ data: AdminRewardsSettings | null; error: boolean }> {
  const { data, error } = await client.rpc('admin_get_rewards_settings');
  if (error || !data || typeof data !== 'object') {
    return { data: null, error: true };
  }
  const r = data as Record<string, unknown>;
  if (typeof r.rewards_welcome_grant_enabled !== 'boolean') {
    return { data: null, error: true };
  }
  const points =
    typeof r.rewards_welcome_grant_points === 'number' && Number.isFinite(r.rewards_welcome_grant_points)
      ? r.rewards_welcome_grant_points
      : 250;
  return {
    data: {
      rewards_welcome_grant_enabled: r.rewards_welcome_grant_enabled,
      rewards_welcome_grant_points: points,
    },
    error: false,
  };
}
