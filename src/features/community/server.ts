import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { anonClient } from '@/server/supabase/clients';
import {
  parseAdminCommunityIdeas,
  parseMyCommunityIdeas,
  parsePublicCommunityIdeas,
  type AdminCommunityIdeasPage,
  type MyCommunityIdeas,
  type PublicCommunityIdeasPage,
} from './types';

export async function fetchPublicCommunityIdeas(
  page: number = 1,
  authenticatedClient: SupabaseClient | null = null,
): Promise<{ data: PublicCommunityIdeasPage | null; error: boolean }> {
  const client = authenticatedClient ?? anonClient();
  if (!client) return { data: null, error: true };

  const safePage = Number.isInteger(page) && page >= 1 ? page : 1;
  const { data, error } = await client.rpc('list_public_community_ideas', {
    p_page: safePage,
    p_limit: 20,
  });
  if (error) return { data: null, error: true };
  const parsed = parsePublicCommunityIdeas(data);
  return { data: parsed, error: !parsed };
}

export async function fetchMyCommunityIdeas(
  client: SupabaseClient,
): Promise<{ data: MyCommunityIdeas | null; error: boolean }> {
  const { data, error } = await client.rpc('get_my_community_ideas');
  if (error) return { data: null, error: true };
  const parsed = parseMyCommunityIdeas(data);
  return { data: parsed, error: !parsed };
}

export async function fetchAdminCommunityIdeas(
  client: SupabaseClient,
  status: string = 'under_review',
  page: number = 1,
): Promise<{ data: AdminCommunityIdeasPage | null; error: boolean }> {
  const { data, error } = await client.rpc('admin_list_community_ideas', {
    p_status: status,
    p_page: page,
  });
  if (error) return { data: null, error: true };
  const parsed = parseAdminCommunityIdeas(data);
  return { data: parsed, error: !parsed };
}
