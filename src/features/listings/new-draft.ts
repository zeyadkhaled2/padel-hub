import { getCategoryConfig, type EquipmentCategory } from '@/lib/domain/equipment';
import { uuidSchema } from '@/lib/validation/shared';
import type { Profile } from '@/features/profile/types';
import type { Listing, ListingDraftPatch } from './types';
import { buildListingDraftPatch, parseCreateListingCategory } from './validation';

export function blankListing(category: EquipmentCategory): Listing {
  const common = {
    id: '', status: 'draft' as const, title: null, brand_slug: null, brand_custom: null,
    model: null, description: null, governorate_slug: null, zone_slug: null, district_text: null,
    condition: null, condition_disclosure: null, price_egp: null, is_negotiable: false,
    has_original_receipt: false, has_original_cover: false, meetup_inspect_ok: false,
    version: 0, content_version: 0, last_approved_content_version: null, media_ids: [],
    offer_type: null, swap_preference: null, racket_damage_repair_disclosure: null,
    racket_year: null, racket_shape: null, racket_weight_grams: null, racket_purchase_date: null,
    shoe_size_eu: null, balls_quantity_packaging: null, balls_availability_note: null,
  };
  return { ...common, category };
}

export function newDraftHasDetails(
  category: EquipmentCategory,
  patch: ListingDraftPatch,
  profile: Pick<Profile, 'governorate_slug' | 'district_text'>,
): boolean {
  const baseline = buildListingDraftPatch(category, {
    governorate_slug: profile.governorate_slug ?? '',
    district_text: profile.district_text ?? '',
    offer_type: getCategoryConfig(category).defaultOfferType,
  });
  if (!baseline.ok) return false;
  return Object.keys(baseline.patch).some(key => {
    const field = key as keyof ListingDraftPatch;
    return patch[field] !== baseline.patch[field];
  });
}

const recoverableKeys = new Set([
  'category', 'title', 'brand_slug', 'brand_custom', 'model', 'description',
  'governorate_slug', 'zone_slug', 'district_text', 'condition', 'condition_disclosure',
  'offer_type', 'price_egp', 'is_negotiable', 'has_original_receipt', 'has_original_cover',
  'meetup_inspect_ok', 'swap_preference', 'racket_damage_repair_disclosure',
  'racket_year', 'racket_shape', 'racket_weight_grams', 'shoe_size_eu',
  'balls_quantity_packaging', 'balls_availability_note',
]);
export type DraftCreationAttempt = { id: string; category: EquipmentCategory };
export type NewDraftRecovery = { outgoing: boolean; values: Record<string, string>; attempt?: DraftCreationAttempt };

export function newDraftRecoveryKey(owner: string, draftKey: string): string {
  return `raketna:seller-draft:v1:${owner}:${draftKey}`;
}

export function recoverableListingValues(values: Iterable<readonly [string, unknown]>): Record<string, string> {
  return Object.fromEntries(Array.from(values).filter(
    (entry): entry is readonly [string, string] =>
      recoverableKeys.has(entry[0]) && typeof entry[1] === 'string' && entry[1].length <= 4000,
  ));
}

export function parseNewDraftRecovery(raw: string | null): NewDraftRecovery | null {
  if (!raw || raw.length > 30_000) return null;
  try {
    const v = JSON.parse(raw) as Partial<NewDraftRecovery>;
    if (typeof v.outgoing !== 'boolean' || !v.values || Array.isArray(v.values) || typeof v.values !== 'object') return null;
    const id = uuidSchema.safeParse(v.attempt?.id);
    const category = parseCreateListingCategory(v.attempt?.category ?? null);
    const attempt = v.outgoing && id.success && category ? { id: id.data, category } : undefined;
    return {
      outgoing: v.outgoing,
      values: recoverableListingValues(Object.entries(v.values)),
      ...(attempt ? { attempt } : {}),
    };
  } catch {
    return null;
  }
}
