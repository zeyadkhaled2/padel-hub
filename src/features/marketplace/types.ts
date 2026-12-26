import type { AvatarPresetKey } from '@/lib/avatars';
import type {
  AccountType,
  BrandSlug,
  EquipmentCategory,
  GovernorateSlug,
  ListingCondition,
  OfferType,
  PublicListingStatus,
  RacketShape,
  SearchSortOption,
  ZoneSlug,
} from '@/lib/domain/equipment';

export type PublicSellerSummary = {
  display_name: string;
  username: string;
  account_type: AccountType;
  avatar_preset?: AvatarPresetKey | null;
  avatar_media_id?: string | null;
};

type BasePublicListing = {
  id: string;
  title: string;
  status: PublicListingStatus;
  brand_slug: BrandSlug;
  brand_custom: string | null;
  model: string | null;
  description: string | null;
  governorate_slug: GovernorateSlug;
  zone_slug?: ZoneSlug | null;
  district_text: string | null;
  condition: ListingCondition;
  condition_disclosure: string | null;
  price_egp: number | null;
  is_negotiable: boolean;
  has_original_receipt?: boolean;
  has_original_cover?: boolean;
  meetup_inspect_ok?: boolean;
  last_confirmed_available_at: string | null;
  published_at?: string | null;
  media_ids: string[];
  seller: PublicSellerSummary;
};

export type PublicRacketListing = BasePublicListing & {
  category: 'rackets';
  model: string;
  offer_type: OfferType;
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

export type PublicBallsListing = BasePublicListing & {
  category: 'balls';
  model: string;
  offer_type: 'sale';
  price_egp: number;
  swap_preference: null;
  racket_damage_repair_disclosure: null;
  racket_year: null;
  racket_shape: null;
  racket_weight_grams: null;
  racket_purchase_date: null;
  shoe_size_eu: null;
  balls_quantity_packaging: string;
  balls_availability_note: string | null;
};

export type PublicShoesListing = BasePublicListing & {
  category: 'shoes';
  model: string;
  offer_type: 'sale';
  price_egp: number;
  swap_preference: null;
  racket_damage_repair_disclosure: null;
  racket_year: null;
  racket_shape: null;
  racket_weight_grams: null;
  racket_purchase_date: null;
  shoe_size_eu: number;
  balls_quantity_packaging: null;
  balls_availability_note: null;
};

export type PublicAccessoriesListing = BasePublicListing & {
  category: 'accessories';
  model: string | null;
  offer_type: 'sale';
  price_egp: number;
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

export type PublicListing =
  | PublicRacketListing
  | PublicBallsListing
  | PublicShoesListing
  | PublicAccessoriesListing;

export type Query = Record<string, string | string[] | undefined>;

export type MarketplaceSearchValues = {
  snapshot?: string;
  q: string;
  category: string;
  governorate: string;
  zone?: string;
  brand: string;
  condition: string;
  offer: string;
  min: string;
  max: string;
  sort: string;
  page: string;
  size: string;
};

export type ParsedMarketplaceSearch = {
  q: string;
  category: '' | EquipmentCategory;
  governorate: string;
  zone: string;
  brand: string;
  condition: '' | ListingCondition;
  offer: '' | OfferType;
  min: number | null;
  max: number | null;
  sort: SearchSortOption;
  page: number;
  shoeSize: number | null;
};

export type PublicSearchResult =
  | {
      status: 'ok';
      items: PublicListing[];
      total: number;
      featuredCount?: number;
      snapshot?: number;
      latestPublishedAt?: string | null;
      todayPinnedCount?: number;
    }
  | { status: 'invalid'; items: []; total: 0 }
  | { status: 'unavailable'; items: []; total: 0 };

export type PublicListingLookupResult =
  | { status: 'ok'; listing: PublicListing }
  | { status: 'not_found' }
  | { status: 'unavailable' };

export type ListingContact = {
  title: string;
  phone: string;
};

export type PublicDetailFieldKey =
  | 'shoe_size_eu'
  | 'model'
  | 'description'
  | 'condition_disclosure'
  | 'racket_damage_repair_disclosure'
  | 'swap_preference'
  | 'balls_quantity_packaging'
  | 'balls_availability_note';
