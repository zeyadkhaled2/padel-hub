import { MAX_PAGE, PAGE_SIZE } from '@/lib/domain/equipment';
import type { PublicRacketListing, PublicSearchResult } from './types';

export type FinderListing = Pick<PublicRacketListing,
  'id' | 'title' | 'category' | 'condition' | 'price_egp' | 'zone_slug' |
  'governorate_slug' | 'racket_shape' | 'racket_weight_grams' | 'media_ids'
>;

// Never present a partial scan as a marketplace-wide result.
export async function loadFinderInventory(
  getPage: (page: number) => Promise<PublicSearchResult>,
): Promise<FinderListing[]> {
  const items = new Map<string, FinderListing>();
  let pages = 1;
  for (let page = 1; page <= pages; page++) {
    const result = await getPage(page);
    if (result.status !== 'ok') throw new Error('Finder inventory unavailable');
    if (page === 1) {
      pages = Math.ceil(result.total / PAGE_SIZE);
      if (pages > MAX_PAGE) throw new Error('Finder inventory exceeds search limit');
    }
    if (pages && !result.items.length) throw new Error('Incomplete inventory');
    for (const ad of result.items) {
      if (ad.status !== 'active' || ad.category !== 'rackets') continue;
      items.set(ad.id, {
        id: ad.id, title: ad.title, category: ad.category, condition: ad.condition,
        price_egp: ad.price_egp, zone_slug: ad.zone_slug, governorate_slug: ad.governorate_slug,
        racket_shape: ad.racket_shape, racket_weight_grams: ad.racket_weight_grams,
        media_ids: ad.media_ids.slice(0, 1),
      });
    }
  }
  return [...items.values()];
}
