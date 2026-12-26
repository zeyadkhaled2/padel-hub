import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  parseAdminPendingAvatars,
  parseAdminRewardLookup,
  parseRewardsDashboard,
  type AdminPendingAvatarsPage,
  type AdminRewardLookup,
  type RewardsDashboard,
} from './types';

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
