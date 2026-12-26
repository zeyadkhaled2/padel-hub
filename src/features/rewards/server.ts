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
