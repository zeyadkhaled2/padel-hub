'use server';

import { cookies } from 'next/headers';
import { getLocale, getTranslations } from 'next-intl/server';
import { hasSupabaseAuthCookie } from '@/features/auth/validation';
import { verifiedClient } from '@/server/supabase/server';
import { uuidSchema } from '@/lib/validation/shared';
import { formatAmount } from '@/lib/format';
import { parsePublicListing } from './search';
import type { SavedPostPreview } from './feed-store';

export type SavedState = {
  status: 'guest' | 'ready' | 'error';
  posts: SavedPostPreview[];
};

export async function readSavedPosts(): Promise<SavedState> {
  const guest: SavedState = { status: 'guest', posts: [] };
  if (!hasSupabaseAuthCookie((await cookies()).getAll())) return guest;
  try {
    const client = await verifiedClient();
    if (!client) return guest;
    const [locale, market, editor, account] = await Promise.all([
      getLocale(), getTranslations('market'), getTranslations('listingEditor'), getTranslations('account'),
    ]);
    const posts = new Map<string, SavedPostPreview>();
    const limit = 100;
    for (let offset = 0; ; offset += limit) {
      const { data, error } = await client.rpc('get_saved_listings', {
        p_limit: limit, p_offset: offset,
      });
      if (error || !Array.isArray(data)) return { status: 'error', posts: [] };
      for (const row of data) {
        const ad = parsePublicListing(row.item);
        if (!ad || ad.status !== 'active' || ad.id !== row.listing_id) continue;
        posts.set(ad.id, {
          id: ad.id,
          title: ad.title,
          mediaId: ad.media_ids[0] ?? null,
          priceLabel: ad.price_egp === null ? editor('swap')
            : market('price', { amount: formatAmount(ad.price_egp, locale) }),
          locationLabel: ad.zone_slug && ad.zone_slug !== 'other'
            ? account(`zones.${ad.zone_slug}`) : account(`governorates.${ad.governorate_slug}`),
        });
      }
      if (data.length < limit) break;
    }
    return { status: 'ready', posts: [...posts.values()] };
  } catch {
    return { status: 'error', posts: [] };
  }
}

export async function setPostSaved(id: string, saved: boolean) {
  if (!uuidSchema.safeParse(id).success || typeof saved !== 'boolean') return 'error';
  const client = await verifiedClient();
  if (!client) return 'guest';
  const { data, error } = await client.rpc('set_listing_saved', { p_listing: id, p_saved: saved });
  if (error?.code === 'PT404') return 'inactive';
  if (error || data !== saved) return 'error';
  return 'ok';
}
