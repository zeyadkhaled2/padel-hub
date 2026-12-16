import {
  CURATED_BRANDS,
  LISTING_TEXT_LIMITS,
  RACKET_SHAPES,
  type BrandSlug,
  type EquipmentCategory,
  type GovernorateSlug,
  type ListingCondition,
  type ListingStatus,
  type ListingTextFieldKey,
  type OfferType,
  type RacketShape,
  type ZoneSlug,
} from '@/lib/domain/equipment';

type BaseOwnerListing = {
  id: string;
  status: ListingStatus;
  title: string | null;
  brand_slug: BrandSlug | null;
  brand_custom: string | null;
  model: string | null;
  description: string | null;
  governorate_slug: GovernorateSlug | null;
  zone_slug: ZoneSlug | null;
  district_text: string | null;
  condition: ListingCondition | null;
  condition_disclosure: string | null;
  price_egp: number | null;
  is_negotiable: boolean;
  has_original_receipt: boolean;
  has_original_cover: boolean;
  meetup_inspect_ok: boolean;
  version: number;
  content_version: number;
  last_approved_content_version: number | null;
  media_ids: string[];
};

export type RacketOwnerListing = BaseOwnerListing & {
  category: 'rackets';
  offer_type: OfferType | null;
  swap_preference: string | null;
  racket_damage_repair_disclosure: string | null;
  racket_year: number | null;
  racket_shape: RacketShape | null;
  racket_weight_grams: number | null;
  racket_purchase_date: string | null;
  shoe_size_eu: null;
  balls_quantity_packaging: null;
  balls_availability_note: null;
};

export type BallsOwnerListing = BaseOwnerListing & {
  category: 'balls';
  offer_type: 'sale' | null;
  swap_preference: null;
  racket_damage_repair_disclosure: null;
  racket_year: null;
  racket_shape: null;
  racket_weight_grams: null;
  racket_purchase_date: null;
  shoe_size_eu: null;
  balls_quantity_packaging: string | null;
  balls_availability_note: string | null;
};

export type ShoesOwnerListing = BaseOwnerListing & {
  category: 'shoes';
  offer_type: 'sale' | null;
  swap_preference: null;
  racket_damage_repair_disclosure: null;
  racket_year: null;
  racket_shape: null;
  racket_weight_grams: null;
  racket_purchase_date: null;
  shoe_size_eu: number | null;
  balls_quantity_packaging: null;
  balls_availability_note: null;
};

export type AccessoriesOwnerListing = BaseOwnerListing & {
  category: 'accessories';
  offer_type: 'sale' | null;
  swap_preference: null;
  racket_damage_repair_disclosure: null;
  racket_year: null;
  racket_shape: null;
  racket_weight_grams: null;
  racket_purchase_date: null;
  shoe_size_eu: null;
  balls_quantity_packaging: null;
  balls_availability_note: null;
};

export type Listing =
  | RacketOwnerListing
  | BallsOwnerListing
  | ShoesOwnerListing
  | AccessoriesOwnerListing;

export type OwnerListingSummary = {
  id: string;
  category: EquipmentCategory;
  title: string | null;
  status: ListingStatus;
  offer_type: OfferType | null;
  price_egp: number | null;
  is_negotiable: boolean;
  condition: ListingCondition | null;
  version: number;
  updated_at: string | null;
  cover_media_id: string | null;
  photo_count: number;
  rejection_reason: string | null;
};

export type PhotoDraftSummary = {
  id: string;
  category: EquipmentCategory;
  title: string | null;
  version: number;
  status: ListingStatus;
  photo_count: number;
};

export type ListingRejectionDecision = {
  decision: 'rejected';
  reason: string;
  decided_at: string | null;
};

export type ListingEditorMessage =
  | 'copyIncomplete'
  | 'saved'
  | 'submitted'
  | 'withdrawn'
  | 'deleted'
  | 'reopened'
  | 'statusUpdated'
  | 'session'
  | 'invalid'
  | 'unavailable'
  | 'conflict'
  | 'conflictOrLimit'
  | 'limitReached'
  | 'requirements';

import type { Profile } from '@/features/profile/types';

export type ListingFormFieldKey =
  | ListingTextFieldKey
  | 'category'
  | 'brand_slug'
  | 'governorate_slug'
  | 'zone_slug'
  | 'condition'
  | 'offer_type'
  | 'price_egp'
  | 'shoe_size_eu'
  | 'racket_year'
  | 'racket_weight_grams'
  | 'racket_shape';

export type ListingFieldErrorKey =
  | 'fieldTooLong'
  | 'fieldInvalidChoice'
  | 'fieldInvalidPrice'
  | 'fieldInvalidShoeSize'
  | 'fieldInvalidRacketYear'
  | 'fieldInvalidRacketWeight';

export type ListingFieldErrors = Partial<Record<ListingFormFieldKey, ListingFieldErrorKey>>;

export type ListingDraftPatch = {
  category?: EquipmentCategory;
  title: string | null;
  brand_slug: BrandSlug | null;
  brand_custom: string | null;
  model: string | null;
  description: string | null;
  governorate_slug: GovernorateSlug | null;
  zone_slug: ZoneSlug | null;
  district_text: string | null;
  condition: ListingCondition | null;
  condition_disclosure: string | null;
  offer_type: OfferType | null;
  price_egp: number | null;
  is_negotiable: boolean;
  has_original_receipt: boolean;
  has_original_cover: boolean;
  meetup_inspect_ok: boolean;
  swap_preference: string | null;
  racket_damage_repair_disclosure: string | null;
  racket_year: number | null;
  racket_weight_grams: number | null;
  racket_shape: RacketShape | null;
  shoe_size_eu: number | null;
  balls_quantity_packaging: string | null;
  balls_availability_note: string | null;
};

export type InlineSellerVisibilityResult =
  | { ok: true; profile: Profile }
  | { ok: false; reason: 'invalid' | 'session' | 'conflict' | 'unavailable' };

export type ListingState = {
  listing: Listing;
  message?: ListingEditorMessage;
  values?: Record<string, string>;
  fieldErrors?: ListingFieldErrors;
};

export type DashboardActionResult =
  | { ok: true; listing: Listing; message: ListingEditorMessage }
  | { ok: true; deletedId: string; message: 'deleted' }
  | { ok: false; message: ListingEditorMessage };

export type ListingReadinessItem = {
  key: 'basics' | 'condition' | 'offer' | 'photos' | 'account';
  done: boolean;
};

export const textFields = LISTING_TEXT_LIMITS;
export const brands = CURATED_BRANDS;
export const racketShapes = RACKET_SHAPES;
