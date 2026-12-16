import { z } from 'zod';
import {
  CATEGORY_SPECIFIC_TEXT_FIELDS,
  LISTING_FORM_INTENTS,
  LISTING_LIFECYCLE_ACTIONS,
  LISTING_TEXT_LIMITS,
  MAX_LISTING_PHOTOS,
  MIN_LISTING_PHOTOS,
  formatBrandLabel,
  getCategoryConfig,
  isBrandSupportedForCategory,
  isZoneValidForGovernorate,
  type BrandSlug,
  type EquipmentCategory,
  type ListingFormIntent,
  type ListingLifecycleAction,
  type ListingTextFieldKey,
  type OfferType,
} from '@/lib/domain/equipment';
import { classifyRpcError, type RpcErrorLike } from '@/lib/errors/domain';
import {
  brandSlugSchema,
  equipmentCategorySchema,
  governorateSlugSchema,
  listingConditionSchema,
  listingPriceSchema,
  listingStatusSchema,
  nonNegativeIntSchema,
  offerTypeSchema,
  parseOptionalBoundedInt,
  parseShoeSizeEuInput,
  positiveVersionSchema,
  racketShapeSchema,
  racketWeightGramsSchema,
  racketYearSchema,
  shoeSizeEuSchema,
  strictPositiveIntSchema,
  uuidSchema,
  zoneSlugSchema,
} from '@/lib/validation/shared';
import type { Profile } from '@/features/profile/types';
import type {
  Listing,
  ListingDraftPatch,
  ListingEditorMessage,
  ListingFieldErrors,
  ListingReadinessItem,
  ListingRejectionDecision,
  OwnerListingSummary,
  PhotoDraftSummary,
} from './types';

const listingFormIntentSchema = z.enum(LISTING_FORM_INTENTS);

const baseOwnerListingSchema = z.object({
  id: uuidSchema,
  status: listingStatusSchema,
  title: z.string().nullable(),
  brand_slug: brandSlugSchema.nullable(),
  brand_custom: z.string().nullable(),
  model: z.string().nullable(),
  description: z.string().nullable(),
  governorate_slug: governorateSlugSchema.nullable(),
  zone_slug: zoneSlugSchema.nullable().optional().default(null),
  district_text: z.string().nullable(),
  condition: listingConditionSchema.nullable(),
  condition_disclosure: z.string().nullable(),
  price_egp: listingPriceSchema.nullable(),
  is_negotiable: z.boolean(),
  has_original_receipt: z.boolean().optional().default(false),
  has_original_cover: z.boolean().optional().default(false),
  meetup_inspect_ok: z.boolean().optional().default(false),
  version: strictPositiveIntSchema,
  content_version: strictPositiveIntSchema,
  last_approved_content_version: strictPositiveIntSchema.nullable(),
  media_ids: z.array(uuidSchema),
});

const ownerListingSchema = z.discriminatedUnion('category', [
  baseOwnerListingSchema.extend({
    category: z.literal('rackets'),
    offer_type: offerTypeSchema.nullable(),
    swap_preference: z.string().nullable(),
    racket_damage_repair_disclosure: z.string().nullable(),
    racket_year: racketYearSchema.nullable(),
    racket_shape: racketShapeSchema.nullable(),
    racket_weight_grams: racketWeightGramsSchema.nullable(),
    racket_purchase_date: z.string().nullable(),
    shoe_size_eu: z.null(),
    balls_quantity_packaging: z.null(),
    balls_availability_note: z.null(),
  }),
  baseOwnerListingSchema.extend({
    category: z.literal('balls'),
    offer_type: z.literal('sale').nullable(),
    swap_preference: z.null(),
    racket_damage_repair_disclosure: z.null(),
    racket_year: z.null(),
    racket_shape: z.null(),
    racket_weight_grams: z.null(),
    racket_purchase_date: z.null(),
    shoe_size_eu: z.null(),
    balls_quantity_packaging: z.string().nullable(),
    balls_availability_note: z.string().nullable(),
  }),
  baseOwnerListingSchema.extend({
    category: z.literal('shoes'),
    offer_type: z.literal('sale').nullable(),
    swap_preference: z.null(),
    racket_damage_repair_disclosure: z.null(),
    racket_year: z.null(),
    racket_shape: z.null(),
    racket_weight_grams: z.null(),
    racket_purchase_date: z.null(),
    shoe_size_eu: shoeSizeEuSchema.nullable(),
    balls_quantity_packaging: z.null(),
    balls_availability_note: z.null(),
  }),
  baseOwnerListingSchema.extend({
    category: z.literal('accessories'),
    offer_type: z.literal('sale').nullable(),
    swap_preference: z.null(),
    racket_damage_repair_disclosure: z.null(),
    racket_year: z.null(),
    racket_shape: z.null(),
    racket_weight_grams: z.null(),
    racket_purchase_date: z.null(),
    shoe_size_eu: z.null(),
    balls_quantity_packaging: z.null(),
    balls_availability_note: z.null(),
  }),
]);

const ownerListingSummaryListSchema = z.array(
  z.object({
    id: uuidSchema,
    category: equipmentCategorySchema,
    title: z.string().nullable(),
    status: listingStatusSchema,
    offer_type: offerTypeSchema.nullable().optional().default(null),
    price_egp: listingPriceSchema.nullable().optional().default(null),
    is_negotiable: z.boolean().optional().default(false),
    condition: listingConditionSchema.nullable().optional().default(null),
    version: strictPositiveIntSchema.optional().default(1),
    updated_at: z.string().nullable().optional().default(null),
    cover_media_id: uuidSchema.nullable().optional().default(null),
    photo_count: nonNegativeIntSchema.optional().default(0),
    rejection_reason: z.string().nullable().optional().default(null),
  }),
);

const photoDraftSummaryListSchema = z.array(
  z.object({
    id: uuidSchema,
    category: equipmentCategorySchema,
    title: z.string().nullable(),
    version: strictPositiveIntSchema,
    status: listingStatusSchema.optional().default('draft'),
    photo_count: nonNegativeIntSchema.optional().default(0),
  }),
);

const listingRejectionDecisionSchema = z.object({
  decision: z.literal('rejected'),
  reason: z.string(),
  decided_at: z.string().nullable(),
});

export function parseCreateListingCategory(
  raw: FormDataEntryValue | null,
): EquipmentCategory | null {
  if (typeof raw !== 'string') return null;
  const parsed = equipmentCategorySchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function isLifecycleAction(intent: ListingFormIntent): intent is ListingLifecycleAction {
  return (LISTING_LIFECYCLE_ACTIONS as readonly string[]).includes(intent);
}

export function parseListingActionHeader(
  values: Record<string, string>,
): { ok: true; id: string; version: number; intent: ListingFormIntent } | { ok: false } {
  const id = uuidSchema.safeParse(values.id);
  const version = positiveVersionSchema.safeParse(values.version);
  const intent = listingFormIntentSchema.safeParse(values.intent);
  if (!id.success || !version.success || !intent.success) {
    return { ok: false };
  }
  return { ok: true, id: id.data, version: version.data, intent: intent.data };
}

function parseOptionalChoice<T extends z.ZodType>(
  schema: T,
  raw: string | undefined,
): { ok: true; value: z.infer<T> | null } | { ok: false } {
  if (!raw) {
    return { ok: true, value: null };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false };
  }
  return { ok: true, value: parsed.data };
}

function parseOptionalPrice(raw: string | undefined): { ok: true; value: number | null } | { ok: false } {
  if (!raw) {
    return { ok: true, value: null };
  }
  const parsed = listingPriceSchema.safeParse(Number(raw));
  if (!parsed.success) {
    return { ok: false };
  }
  return { ok: true, value: parsed.data };
}

export function getListingFieldErrors(
  category: EquipmentCategory,
  values: Record<string, string>,
  options?: { allowCategoryChange?: boolean },
): ListingFieldErrors {
  const errors: ListingFieldErrors = {};

  let effectiveCategory = category;
  if (values.category) {
    if (!options?.allowCategoryChange) {
      if (values.category !== category) {
        errors.category = 'fieldInvalidChoice';
      }
    } else {
      const parsedCat = equipmentCategorySchema.safeParse(values.category);
      if (!parsedCat.success) {
        errors.category = 'fieldInvalidChoice';
      } else {
        effectiveCategory = parsedCat.data;
      }
    }
  }

  for (const [key, limit] of Object.entries(LISTING_TEXT_LIMITS) as [ListingTextFieldKey, number][]) {
    const trimmed = (values[key] ?? '').trim();
    if (trimmed.length > limit) {
      errors[key] = 'fieldTooLong';
    }
  }

  const parsedBrand = parseOptionalChoice(brandSlugSchema, values.brand_slug);
  if (
    !parsedBrand.ok ||
    (parsedBrand.value !== null && !isBrandSupportedForCategory(effectiveCategory, parsedBrand.value))
  ) {
    errors.brand_slug = 'fieldInvalidChoice';
  }
  if (!parseOptionalChoice(governorateSlugSchema, values.governorate_slug).ok) {
    errors.governorate_slug = 'fieldInvalidChoice';
  }
  if (!parseOptionalChoice(zoneSlugSchema, values.zone_slug).ok) {
    errors.zone_slug = 'fieldInvalidChoice';
  }
  if (!parseOptionalChoice(listingConditionSchema, values.condition).ok) {
    errors.condition = 'fieldInvalidChoice';
  }
  if (!parseOptionalChoice(offerTypeSchema, values.offer_type).ok) {
    errors.offer_type = 'fieldInvalidChoice';
  }
  if (!parseOptionalPrice(values.price_egp).ok) {
    errors.price_egp = 'fieldInvalidPrice';
  }

  const config = getCategoryConfig(effectiveCategory);
  if (config.hasShoeSize && !parseShoeSizeEuInput(values.shoe_size_eu ?? '').ok) {
    errors.shoe_size_eu = 'fieldInvalidShoeSize';
  }
  if (config.hasRacketSpecs) {
    if (!parseOptionalBoundedInt(values.racket_year, racketYearSchema).ok) {
      errors.racket_year = 'fieldInvalidRacketYear';
    }
    if (!parseOptionalBoundedInt(values.racket_weight_grams, racketWeightGramsSchema).ok) {
      errors.racket_weight_grams = 'fieldInvalidRacketWeight';
    }
    if (!parseOptionalChoice(racketShapeSchema, values.racket_shape).ok) {
      errors.racket_shape = 'fieldInvalidChoice';
    }
  }

  return errors;
}

export function getListingSubmissionReadiness(
  listing: Pick<Listing, 'category' | 'media_ids'> & Partial<Omit<ListingDraftPatch, 'category'>>,
  profile: Pick<Profile, 'is_public' | 'public_contact_consent' | 'whatsapp_e164' | 'account_status'> | null,
): {
  items: ListingReadinessItem[];
  readyToSubmit: boolean;
  readyForOffer: boolean;
  detailsDone: boolean;
  missingPhotosCount: number;
  exceedsMaxPhotos: boolean;
} {
  const titleLen = (listing.title ?? '').trim().length;
  const modelLen = (listing.model ?? '').trim().length;
  const modelOk = !getCategoryConfig(listing.category).requiresModel || modelLen >= 1;
  const brandOk =
    listing.brand_slug != null &&
    isBrandSupportedForCategory(listing.category, listing.brand_slug) &&
    (listing.brand_slug !== 'other' || (listing.brand_custom ?? '').trim().length >= 1);

  let categorySpecificOk = true;
  if (listing.category === 'balls') {
    categorySpecificOk = (listing.balls_quantity_packaging ?? '').trim().length >= 2;
  } else if (listing.category === 'shoes') {
    categorySpecificOk = listing.shoe_size_eu !== null;
  }

  const detailsDone = titleLen >= 3 && modelOk && brandOk && categorySpecificOk;
  const basicsDone = detailsDone && listing.governorate_slug !== null;

  const condDisclosureOk =
    listing.condition === 'new' || (listing.condition_disclosure ?? '').trim().length >= 3;
  const conditionDone = listing.condition !== null && condDisclosureOk;

  const effectiveOffer = listing.category === 'rackets' ? listing.offer_type : 'sale';
  const priceNeeded = effectiveOffer === 'sale' || effectiveOffer === 'both';
  const swapNeeded = effectiveOffer === 'swap' || effectiveOffer === 'both';
  const offerDone =
    effectiveOffer !== null &&
    (!priceNeeded || listing.price_egp !== null) &&
    (!swapNeeded || (listing.swap_preference ?? '').trim().length >= 3);

  const photoCount = listing.media_ids.length;
  const photosDone = photoCount >= MIN_LISTING_PHOTOS && photoCount <= MAX_LISTING_PHOTOS;
  const missingPhotosCount = Math.max(0, MIN_LISTING_PHOTOS - photoCount);
  const exceedsMaxPhotos = photoCount > MAX_LISTING_PHOTOS;

  const accountDone = Boolean(
    profile &&
      profile.account_status === 'active' &&
      profile.is_public &&
      profile.public_contact_consent &&
      profile.whatsapp_e164,
  );

  const items: ListingReadinessItem[] = [
    { key: 'basics', done: basicsDone },
    { key: 'condition', done: conditionDone },
    { key: 'offer', done: offerDone },
    { key: 'photos', done: photosDone },
    { key: 'account', done: accountDone },
  ];

  return {
    items,
    readyToSubmit: items.every((item) => item.done),
    readyForOffer: detailsDone && conditionDone && photosDone,
    detailsDone,
    missingPhotosCount,
    exceedsMaxPhotos,
  };
}

export function buildListingDraftPatch(
  category: EquipmentCategory,
  values: Record<string, string>,
  options?: { allowCategoryChange?: boolean },
): { ok: true; patch: ListingDraftPatch } | { ok: false; error: 'invalid' } {
  let effectiveCategory = category;
  if (values.category) {
    if (!options?.allowCategoryChange) {
      if (values.category !== category) {
        return { ok: false, error: 'invalid' };
      }
    } else {
      const parsedCat = equipmentCategorySchema.safeParse(values.category);
      if (!parsedCat.success) {
        return { ok: false, error: 'invalid' };
      }
      effectiveCategory = parsedCat.data;
    }
  }

  const textValues = {} as Record<ListingTextFieldKey, string | null>;
  for (const [key, limit] of Object.entries(LISTING_TEXT_LIMITS) as [ListingTextFieldKey, number][]) {
    const trimmed = (values[key] ?? '').trim();
    if (trimmed.length > limit) {
      return { ok: false, error: 'invalid' };
    }
    textValues[key] = trimmed || null;
  }

  const brand = parseOptionalChoice(brandSlugSchema, values.brand_slug);
  const governorate = parseOptionalChoice(governorateSlugSchema, values.governorate_slug);
  const zone = parseOptionalChoice(zoneSlugSchema, values.zone_slug);
  const condition = parseOptionalChoice(listingConditionSchema, values.condition);
  const offer = parseOptionalChoice(offerTypeSchema, values.offer_type);
  const price = parseOptionalPrice(values.price_egp);

  if (!brand.ok || !governorate.ok || !zone.ok || !condition.ok || !offer.ok || !price.ok) {
    return { ok: false, error: 'invalid' };
  }

  const config = getCategoryConfig(effectiveCategory);
  let normalizedBrand = brand.value;
  if (normalizedBrand !== null && !isBrandSupportedForCategory(effectiveCategory, normalizedBrand)) {
    if (effectiveCategory !== category) {
      normalizedBrand = null;
    } else {
      return { ok: false, error: 'invalid' };
    }
  }
  const shoeSize = config.hasShoeSize
    ? parseShoeSizeEuInput(values.shoe_size_eu ?? '')
    : { ok: true as const, value: null };
  const racketYear = config.hasRacketSpecs
    ? parseOptionalBoundedInt(values.racket_year, racketYearSchema)
    : { ok: true as const, value: null };
  const racketWeight = config.hasRacketSpecs
    ? parseOptionalBoundedInt(values.racket_weight_grams, racketWeightGramsSchema)
    : { ok: true as const, value: null };
  const racketShape = config.hasRacketSpecs
    ? parseOptionalChoice(racketShapeSchema, values.racket_shape)
    : { ok: true as const, value: null };

  if (!shoeSize.ok || !racketYear.ok || !racketWeight.ok || !racketShape.ok) {
    return { ok: false, error: 'invalid' };
  }

  const allowedCategoryFields = new Set(config.extraTextFields.map((field) => field.key));
  for (const fieldKey of CATEGORY_SPECIFIC_TEXT_FIELDS) {
    if (!allowedCategoryFields.has(fieldKey)) {
      textValues[fieldKey] = null;
    }
  }

  if (condition.value === 'new') {
    textValues.condition_disclosure = null;
    textValues.racket_damage_repair_disclosure = null;
  }

  const normalizedOfferType: OfferType | null = config.supportsSwap
    ? offer.value
    : config.defaultOfferType;

  let normalizedPrice = price.value;
  let normalizedNegotiable = values.is_negotiable === 'on';
  let normalizedSwapPreference = textValues.swap_preference;

  if (normalizedOfferType === 'sale') {
    normalizedSwapPreference = null;
  }
  if (normalizedOfferType === 'swap') {
    normalizedPrice = null;
    normalizedNegotiable = false;
  }

  const normalizedZone = isZoneValidForGovernorate(zone.value, governorate.value)
    ? zone.value
    : null;
  const isUsedRacket = effectiveCategory === 'rackets' && condition.value === 'used';

  const patch: ListingDraftPatch = {
    ...(effectiveCategory !== category ? { category: effectiveCategory } : {}),
    title: textValues.title,
    brand_slug: normalizedBrand,
    brand_custom: normalizedBrand === 'other' ? textValues.brand_custom : null,
    model: textValues.model,
    description: textValues.description,
    governorate_slug: governorate.value,
    zone_slug: normalizedZone,
    district_text: textValues.district_text,
    condition: condition.value,
    condition_disclosure: textValues.condition_disclosure,
    offer_type: normalizedOfferType,
    price_egp: normalizedPrice,
    is_negotiable: normalizedNegotiable,
    has_original_receipt: isUsedRacket && values.has_original_receipt === 'on',
    has_original_cover: isUsedRacket && values.has_original_cover === 'on',
    meetup_inspect_ok: values.meetup_inspect_ok === 'on',
    swap_preference: normalizedSwapPreference,
    racket_damage_repair_disclosure: textValues.racket_damage_repair_disclosure,
    racket_year: racketYear.value,
    racket_weight_grams: racketWeight.value,
    racket_shape: racketShape.value,
    shoe_size_eu: shoeSize.value,
    balls_quantity_packaging: textValues.balls_quantity_packaging,
    balls_availability_note: textValues.balls_availability_note,
  };

  return { ok: true, patch };
}

export function isDraftPatchUnchanged(listing: Listing, patch: ListingDraftPatch): boolean {
  if (patch.category !== undefined && patch.category !== listing.category) return false;
  return (
    listing.title === patch.title &&
    listing.brand_slug === patch.brand_slug &&
    listing.brand_custom === patch.brand_custom &&
    listing.model === patch.model &&
    listing.description === patch.description &&
    listing.governorate_slug === patch.governorate_slug &&
    listing.zone_slug === patch.zone_slug &&
    listing.district_text === patch.district_text &&
    listing.condition === patch.condition &&
    listing.condition_disclosure === patch.condition_disclosure &&
    listing.offer_type === patch.offer_type &&
    listing.price_egp === patch.price_egp &&
    listing.is_negotiable === patch.is_negotiable &&
    listing.has_original_receipt === patch.has_original_receipt &&
    listing.has_original_cover === patch.has_original_cover &&
    listing.meetup_inspect_ok === patch.meetup_inspect_ok &&
    listing.swap_preference === patch.swap_preference &&
    listing.racket_damage_repair_disclosure === patch.racket_damage_repair_disclosure &&
    listing.racket_year === patch.racket_year &&
    listing.racket_weight_grams === patch.racket_weight_grams &&
    listing.racket_shape === patch.racket_shape &&
    listing.shoe_size_eu === patch.shoe_size_eu &&
    listing.balls_quantity_packaging === patch.balls_quantity_packaging &&
    listing.balls_availability_note === patch.balls_availability_note
  );
}

export function mapListingRpcError(
  error: RpcErrorLike,
  operation: 'save' | 'transition',
): ListingEditorMessage {
  const kind = classifyRpcError(error);
  if (operation === 'save') {
    return kind === 'conflict' ? 'conflict' : 'invalid';
  }
  if (kind === 'limit_reached') return 'limitReached';
  if (kind === 'conflict') return 'conflictOrLimit';
  if (kind === 'requirements_unmet') return 'requirements';
  return 'unavailable';
}

export function parseOwnerListing(raw: unknown): Listing | null {
  const parsed = ownerListingSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseOwnerListingSummaries(raw: unknown): OwnerListingSummary[] | null {
  const parsed = ownerListingSummaryListSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parsePhotoDraftSummaries(raw: unknown): PhotoDraftSummary[] | null {
  const parsed = photoDraftSummaryListSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseListingDecision(raw: unknown): ListingRejectionDecision | null {
  if (raw === null || raw === undefined) return null;
  const parsed = listingRejectionDecisionSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function formatBrandTitleWord(slug: string): string {
  return formatBrandLabel(slug as BrandSlug).replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function stripLeadingBrand(brand: string, model: string): string {
  if (!brand || !model) return model;
  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const prefixPattern = new RegExp(`^${escaped}(?:[\\s\\-–—]+|$)`, 'i');
  if (!prefixPattern.test(model)) return model;
  return model.replace(prefixPattern, '').trim();
}

export function computeAutoTitle(
  category: EquipmentCategory,
  brandSlug: string,
  brandCustom: string,
  modelStr: string,
  shoeSizeStr = '',
): string {
  const brandPart =
    brandSlug === 'other'
      ? brandCustom.trim()
      : brandSlug
        ? formatBrandTitleWord(brandSlug)
        : '';
  const modelPart = stripLeadingBrand(brandPart, modelStr.trim());
  const base = [brandPart, modelPart].filter(Boolean).join(' ').trim();
  const cleanSize = shoeSizeStr.trim();
  if (category === 'shoes' && base && cleanSize) {
    return `${base} · EU ${cleanSize}`;
  }
  return base;
}
