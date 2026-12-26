import 'server-only';
import { cache } from 'react';
import { classifyRpcError } from '@/lib/errors/domain';
import { uuidSchema } from '@/lib/validation/shared';
import { anonClient } from '@/server/supabase/clients';
import {
  extractSearchValues,
  parseMarketplaceSearch,
  parsePublicListing,
  parsePublicSearchResponse,
} from './search';
import type {
  MarketplaceSearchValues,
  PublicListingLookupResult,
  PublicSearchResult,
} from './types';

export type {
  MarketplaceSearchValues,
  PublicListing,
  PublicListingLookupResult,
  PublicSearchResult,
  Query,
} from './types';
export { extractSearchValues as searchValues };

export async function searchPublic(
  values: MarketplaceSearchValues,
  browse = false,
): Promise<PublicSearchResult> {
  const parsed = parseMarketplaceSearch(values);
  if (!parsed.ok) {
    return { status: 'invalid', items: [], total: 0 };
  }

  const client = anonClient();
  if (!client) {
    return { status: 'unavailable', items: [], total: 0 };
  }

  const { params } = parsed;
  const openToSwap = params.offer === 'swap';
  const rpc = openToSwap ? 'search_swappable_listings' : 'search_public_listings';
  const filters = {
    p_category: params.category,
    p_governorate: params.governorate,
    p_brand: params.brand,
    p_condition: params.condition,
    p_min: params.min,
    p_max: params.max,
    p_page: params.page,
    p_shoe_size: params.shoeSize,
    p_zone: params.zone,
  };

  if (browse && process.env.FEATURED_ADS_ENABLED === '1' && !params.q && !params.sort) {
    try {
      const { data, error } = await client.rpc('browse_featured_listings', {
        ...filters, p_offer: params.offer, p_snapshot: values.snapshot ? Number(values.snapshot) : null,
      }).abortSignal(AbortSignal.timeout(3500));
      const page = !error && parsePublicSearchResponse(data);
      const count = data?.featured_count;
      const cap = page && params.page === 1 ? Math.min(3, Math.floor(page.total / 6), page.items.length) : 0;
      if (page && Number.isSafeInteger(data.snapshot) && Number.isInteger(count) && count >= 0 && count <= cap) {
        return { status: 'ok', ...page, featuredCount: count, snapshot: data.snapshot };
      }
    } catch {
      // Keep the ordinary marketplace available during rollout or timeouts.
    }
    console.warn('Featured search unavailable, using ordinary listings');
  }
  const { data, error } = await client.rpc(rpc, {
    ...filters,
    p_query: params.q,
    p_sort: params.sort,
    ...(!openToSwap && { p_offer: params.offer }),
    ...(browse && !openToSwap && values.snapshot ? { p_snapshot: Number(values.snapshot) } : {}),
  });

  if (error) {
    return classifyRpcError(error) === 'invalid_input'
      ? { status: 'invalid', items: [], total: 0 }
      : { status: 'unavailable', items: [], total: 0 };
  }

  const response = parsePublicSearchResponse(data);
  if (!response) {
    return { status: 'unavailable', items: [], total: 0 };
  }
  return { status: 'ok', ...response };
}

export const publicListing = cache(async function publicListing(
  id: string,
): Promise<PublicListingLookupResult> {
  if (!uuidSchema.safeParse(id).success) {
    return { status: 'not_found' };
  }

  const client = anonClient();
  if (!client) {
    return { status: 'unavailable' };
  }

  const { data, error } = await client.rpc('get_public_listing', { p_listing: id });
  if (error) {
    return { status: 'unavailable' };
  }
  if (data === null || data === undefined) {
    return { status: 'not_found' };
  }

  const listing = parsePublicListing(data);
  if (!listing) {
    return { status: 'unavailable' };
  }
  return { status: 'ok', listing };
});
