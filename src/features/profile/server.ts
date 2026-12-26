import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hasSupabaseAuthCookie } from '@/features/auth/validation';
import { usernameSchema } from '@/lib/validation/shared';
import { anonClient } from '@/server/supabase/clients';
import { verifiedClient } from '@/server/supabase/server';
import type { AccountDeletionRequest, Profile, PublicProfile } from './types';
import {
  parseAccountDeletionRequest,
  parseProfileBundle,
  parsePublicProfile,
  resolveViewerDisplayName,
} from './validation';

export const fetchViewerHeaderState = cache(async function fetchViewerHeaderState(): Promise<{
  authenticated: boolean;
  displayName: string | null;
  avatarPreset: string | null;
  avatarMediaId: string | null;
}> {
  const store = await cookies();
  if (!hasSupabaseAuthCookie(store.getAll())) {
    return { authenticated: false, displayName: null, avatarPreset: null, avatarMediaId: null };
  }

  try {
    const client = await verifiedClient();
    if (!client) {
      return { authenticated: false, displayName: null, avatarPreset: null, avatarMediaId: null };
    }

    const { profile, error } = await fetchMyProfileBundle(client);
    return {
      authenticated: true,
      displayName: error ? null : resolveViewerDisplayName(profile),
      avatarPreset: error ? null : (profile?.avatar_preset ?? null),
      avatarMediaId: error
        ? null
        : (profile?.pending_avatar_media_id ?? profile?.avatar_media_id ?? null),
    };
  } catch {
    return { authenticated: false, displayName: null, avatarPreset: null, avatarMediaId: null };
  }
});

export async function fetchViewerDisplayName(): Promise<string | null> {
  const { displayName } = await fetchViewerHeaderState();
  return displayName;
}

export const fetchViewerActiveShareState = cache(
  async function fetchViewerActiveShareState(): Promise<{
    username: string;
    publicId: string;
  } | null> {
    const store = await cookies();
    if (!hasSupabaseAuthCookie(store.getAll())) {
      return null;
    }

    try {
      const client = await verifiedClient();
      if (!client) return null;

      const { profile, error } = await fetchMyProfileBundle(client);
      if (
        error ||
        !profile ||
        profile.account_status !== 'active' ||
        !profile.is_public
      ) {
        return null;
      }

      // The public projection counts only active ads that pass marketplace visibility.
      // An active status in the owner's list alone is not enough to show the CTA.
      const storefrontResult = await client.rpc('get_public_profile', {
        p_username: profile.username,
        p_page: 1,
      });
      const storefront = storefrontResult.error ? null : parsePublicProfile(storefrontResult.data);
      if (!storefront?.is_own_profile || storefront.public_id !== profile.public_id || storefront.total < 1) {
        return null;
      }

      return {
        username: profile.username,
        publicId: profile.public_id,
      };
    } catch {
      return null;
    }
  },
);

export async function fetchMyAccountDeletionRequest(
  client: SupabaseClient,
): Promise<{ request: AccountDeletionRequest | null; error: boolean }> {
  const { data, error } = await client.rpc('get_my_account_deletion_request');
  if (error) return { request: null, error: true };
  if (data === null || data === undefined) return { request: null, error: false };
  const request = parseAccountDeletionRequest(data);
  if (!request) return { request: null, error: true };
  return { request, error: false };
}

export async function fetchMyProfileBundle(
  client: SupabaseClient,
): Promise<{ profile: Profile | null; error: boolean }> {
  const { data, error } = await client.rpc('get_my_profile_bundle');
  if (error) return { profile: null, error: true };
  if (data === null || data === undefined) return { profile: null, error: false };
  const profile = parseProfileBundle(data);
  if (!profile) return { profile: null, error: true };
  return { profile, error: false };
}

export const fetchPublicProfile = cache(async function fetchPublicProfile(
  username: string,
  page: number,
): Promise<
  | { status: 'ok'; profile: PublicProfile; isAuthenticated: boolean }
  | { status: 'not_found' }
  | { status: 'unavailable' }
> {
  const store = await cookies();
  const authedClient = hasSupabaseAuthCookie(store.getAll())
    ? await verifiedClient()
    : null;
  const client = authedClient ?? anonClient();
  if (!client) return { status: 'unavailable' };

  const { data, error } = await client.rpc('get_public_profile', {
    p_username: username,
    p_page: page,
  });
  if (error) return { status: 'unavailable' };
  if (data === null || data === undefined) return { status: 'not_found' };

  const profile = parsePublicProfile(data);
  if (!profile) return { status: 'unavailable' };
  return { status: 'ok', profile, isAuthenticated: authedClient !== null };
});

export async function resolvePublicProfileUsername(
  publicId: string,
): Promise<
  | { status: 'ok'; username: string }
  | { status: 'not_found' }
  | { status: 'unavailable' }
> {
  const client = anonClient();
  if (!client) return { status: 'unavailable' };

  const { data, error } = await client.rpc('resolve_public_profile', {
    p_public_id: publicId,
  });
  if (error) return { status: 'unavailable' };
  if (data === null || data === undefined) return { status: 'not_found' };

  const parsed = usernameSchema.safeParse(data);
  if (!parsed.success) return { status: 'unavailable' };
  return { status: 'ok', username: parsed.data };
}
