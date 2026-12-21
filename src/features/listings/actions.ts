'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { localeValue } from '@/features/auth/types';
import { fetchMyProfileBundle } from '@/features/profile/server';
import { parseProfileBundle } from '@/features/profile/validation';
import { LISTING_TEXT_LIMITS, isListingEditable } from '@/lib/domain/equipment';
import { classifyRpcError } from '@/lib/errors/domain';
import { getSiteOrigin } from '@/lib/seo';
import {
  normalizeEgyptWhatsappInput,
  readFormStrings,
  uuidSchema,
  whatsappE164Schema,
} from '@/lib/validation/shared';
import { scheduleAdminTelegramAlert } from '@/server/notifications/telegram';
import { formatPendingListingAlert } from '@/server/notifications/telegram-format';
import { verifiedClient, verifiedUserClient } from '@/server/supabase/server';
import { newDraftHasDetails, type DraftCreationAttempt } from './new-draft';
import type {
  DashboardActionResult,
  InlineSellerVisibilityResult,
  Listing,
  ListingEditorMessage,
  ListingFieldErrors,
  ListingState,
} from './types';
import {
  buildListingDraftPatch,
  getListingFieldErrors,
  isDraftPatchUnchanged,
  isLifecycleAction,
  mapListingRpcError,
  parseCreateListingCategory,
  parseListingActionHeader,
} from './validation';
import {
  changeOwnerListingStatus,
  createOwnerListingDraft,
  deleteOwnerListing,
  fetchOwnerListing,
  saveOwnerListingDraft,
  startOwnerListingDraftRequest,
  submitOrWithdrawOwnerListing,
} from './server';

function notifyIfPending(listing: Listing, isRelist: boolean): void {
  if (listing.status !== 'pending') return;
  scheduleAdminTelegramAlert(
    formatPendingListingAlert({
      id: listing.id,
      title: listing.title,
      category: listing.category,
      condition: listing.condition,
      priceEgp: listing.price_egp,
      offerType: listing.offer_type,
      governorate: listing.governorate_slug,
      origin: getSiteOrigin(),
      isRelist,
    }),
  );
}

export async function createListing(locale: string, form: FormData) {
  const safeLocale = localeValue(locale);
  const client = await verifiedClient();
  if (!client) redirect(`/${safeLocale}/auth/signin`);

  const category = parseCreateListingCategory(form.get('category'));
  if (!category) return;

  redirect(`/${safeLocale}/account/listings/new?category=${category}`);
}

export async function startListingDraft(
  expectedOwner: string,
  mode: 'details' | 'photo',
  form: FormData,
  attempt: DraftCreationAttempt,
  replaying: boolean,
): Promise<{ ok: true; listing: Listing | null } | { ok: false; reason: ListingEditorMessage; ambiguous?: boolean }> {
  const requestId = uuidSchema.safeParse(attempt?.id);
  const creationCategory = parseCreateListingCategory(attempt?.category ?? null);
  if (!requestId.success || !creationCategory || typeof replaying !== 'boolean' ||
      !uuidSchema.safeParse(expectedOwner).success || (mode !== 'details' && mode !== 'photo')) {
    return { ok: false, reason: 'invalid' };
  }
  const verified = await verifiedUserClient();
  if (!verified || verified.user.id !== expectedOwner) return { ok: false, reason: 'session' };
  const values = readFormStrings(form);
  const category = parseCreateListingCategory(form.get('category'));
  if (!category) return { ok: false, reason: 'invalid' };

  let allowCreate = mode === 'photo';
  if (mode === 'details') {
    const built = buildListingDraftPatch(category, values);
    if (!built.ok && !replaying) return { ok: false, reason: 'invalid' };
    if (built.ok) {
      const { profile, error } = await fetchMyProfileBundle(verified.client);
      if (error || !profile) return { ok: false, reason: 'unavailable' };
      allowCreate = newDraftHasDetails(category, built.patch, profile);
    }
    // No empty draft on category selection. An unsettled identity may still be looked up.
    if (!allowCreate && !replaying) return { ok: true, listing: null };
  }

  const created = await startOwnerListingDraftRequest(verified.client, creationCategory, requestId.data, allowCreate);
  return created.ok
    ? { ok: true, listing: created.listing }
    : { ok: false, reason: mapListingRpcError(created.error, 'save'), ambiguous: classifyRpcError(created.error) === 'unavailable' };
}

async function handleDraftSave(
  client: SupabaseClient,
  listing: Listing,
  version: number,
  values: Record<string, string>,
  fail: (message: ListingEditorMessage, fieldErrors?: ListingFieldErrors) => ListingState,
): Promise<ListingState> {
  const allowCategoryChange = listing.status === 'draft';
  const built = buildListingDraftPatch(listing.category, values, { allowCategoryChange });
  if (!built.ok) {
    return fail(built.error, getListingFieldErrors(listing.category, values, { allowCategoryChange }));
  }

  const saved = await saveOwnerListingDraft(client, listing.id, version, built.patch);
  if (!saved.ok) return fail(mapListingRpcError(saved.error, 'save'));
  return { listing: saved.listing, message: 'saved' };
}

export async function saveListing(
  previous: ListingState,
  form: FormData,
): Promise<ListingState> {
  const values = readFormStrings(form);
  const fail = (
    message: ListingEditorMessage,
    fieldErrors?: ListingFieldErrors,
  ): ListingState => ({
    listing: previous.listing,
    values,
    message,
    fieldErrors,
  });

  const client = await verifiedClient();
  if (!client) return fail('session');

  const header = parseListingActionHeader(values);
  if (!header.ok) {
    const category = !values.id ? parseCreateListingCategory(form.get('category')) : null;
    return fail('invalid', category ? getListingFieldErrors(category, values) : undefined);
  }

  // Previous client state is display-only; identity, category and version come from the database.
  const current = await fetchOwnerListing(client, header.id);
  if (current.error || !current.listing) return fail('unavailable');
  if (current.listing.version !== header.version) return fail('conflict');

  if (header.intent === 'delete') {
    const safeLocale = localeValue(values.locale);
    const deleted = await deleteOwnerListing(client, header.id, header.version);
    if (!deleted.ok) return fail(mapListingRpcError(deleted.error, 'transition'));
    revalidatePath('/', 'layout');
    revalidatePath(`/${safeLocale}/account/listings`);
    redirect(`/${safeLocale}/account/listings?deleted=1`);
  }

  if (isLifecycleAction(header.intent)) {
    const result = await changeOwnerListingStatus(
      client,
      header.id,
      header.version,
      header.intent,
    );
    if (!result.ok) return fail(mapListingRpcError(result.error, 'transition'));
    if (header.intent === 'relist') {
      notifyIfPending(result.listing, true);
    }
    return {
      listing: result.listing,
      message:
        header.intent === 'relist'
          ? 'submitted'
          : header.intent === 'reopen'
            ? 'reopened'
            : 'statusUpdated',
    };
  }

  if (header.intent === 'save') {
    return handleDraftSave(client, current.listing, header.version, values, fail);
  }

  // 1-tap Save & Submit: when submitting from an editable form, persist any unsaved draft edits
  // first so sellers never have to click "Save draft" before "Submit for approval".
  let targetListing = current.listing;
  let targetVersion = header.version;
  if (header.intent === 'submit' && isListingEditable(current.listing.status) && 'title' in values) {
    const allowCategoryChange = current.listing.status === 'draft';
    const built = buildListingDraftPatch(current.listing.category, values, { allowCategoryChange });
    if (!built.ok) {
      return fail(
        built.error,
        getListingFieldErrors(current.listing.category, values, { allowCategoryChange }),
      );
    }

    if (!isDraftPatchUnchanged(current.listing, built.patch)) {
      const saved = await saveOwnerListingDraft(client, header.id, header.version, built.patch);
      if (!saved.ok) return fail(mapListingRpcError(saved.error, 'save'));
      targetListing = saved.listing;
      targetVersion = saved.listing.version;
    }
  }

  const result = await submitOrWithdrawOwnerListing(
    client,
    header.id,
    targetVersion,
    header.intent,
  );
  if (!result.ok) {
    return {
      listing: targetListing,
      message: mapListingRpcError(result.error, 'transition'),
    };
  }
  if (header.intent === 'submit') {
    notifyIfPending(result.listing, false);
  }
  return {
    listing: result.listing,
    message: header.intent === 'submit' ? 'submitted' : 'withdrawn',
  };
}

export async function enableSellerVisibilityFromEditor(
  locale: string,
  form: FormData,
): Promise<InlineSellerVisibilityResult> {
  const safeLocale = localeValue(locale);
  const client = await verifiedClient();
  if (!client) return { ok: false, reason: 'session' };

  const values = readFormStrings(form);
  if (values.consent !== 'on') {
    return { ok: false, reason: 'invalid' };
  }

  const parsedWhatsapp = whatsappE164Schema.safeParse(
    normalizeEgyptWhatsappInput(values.whatsapp_e164 ?? ''),
  );
  if (!parsedWhatsapp.success) {
    return { ok: false, reason: 'invalid' };
  }

  const bundle = await fetchMyProfileBundle(client);
  if (bundle.error || !bundle.profile) {
    return { ok: false, reason: 'unavailable' };
  }

  let latestProfile = bundle.profile;
  if (!latestProfile.is_public) {
    const { data: pubData, error: pubError } = await client.rpc('update_seller_profile', {
      p_expected_version: latestProfile.version,
      p_patch: {
        display_name: latestProfile.display_name,
        governorate_slug: latestProfile.governorate_slug,
        account_type: latestProfile.account_type,
        bio: latestProfile.bio,
        district_text: latestProfile.district_text,
        favorite_racket: latestProfile.favorite_racket,
        is_public: true,
      },
    });
    if (pubError) {
      return {
        ok: false,
        reason: classifyRpcError(pubError) === 'conflict' ? 'conflict' : 'unavailable',
      };
    }
    const parsedPub = parseProfileBundle(pubData);
    if (!parsedPub) return { ok: false, reason: 'unavailable' };
    latestProfile = parsedPub;
  }

  const { data: contactData, error: contactError } = await client.rpc('update_my_contact', {
    p_expected_profile_version: latestProfile.version,
    p_expected_contact_version: latestProfile.contact_version,
    p_whatsapp_e164: parsedWhatsapp.data,
    p_public_contact_consent: true,
  });
  if (contactError) {
    return {
      ok: false,
      reason: classifyRpcError(contactError) === 'conflict' ? 'conflict' : 'unavailable',
    };
  }

  const finalProfile = parseProfileBundle(contactData);
  if (!finalProfile) return { ok: false, reason: 'unavailable' };

  revalidatePath('/', 'layout');
  revalidatePath(`/${safeLocale}/account`);
  revalidatePath(`/${safeLocale}/account/listings`);
  return { ok: true, profile: finalProfile };
}

export async function runDashboardListingAction(
  locale: string,
  form: FormData,
): Promise<DashboardActionResult> {
  const safeLocale = localeValue(locale);
  const client = await verifiedClient();
  if (!client) return { ok: false, message: 'session' };

  const values = readFormStrings(form);
  const header = parseListingActionHeader(values);
  if (!header.ok || header.intent === 'save' || header.intent === 'submit') {
    return { ok: false, message: 'invalid' };
  }

  const current = await fetchOwnerListing(client, header.id);
  if (current.error || !current.listing) return { ok: false, message: 'unavailable' };
  if (current.listing.version !== header.version) return { ok: false, message: 'conflict' };

  if (header.intent === 'delete') {
    const deleted = await deleteOwnerListing(client, header.id, header.version);
    if (!deleted.ok) {
      return { ok: false, message: mapListingRpcError(deleted.error, 'transition') };
    }
    revalidatePath('/', 'layout');
    revalidatePath(`/${safeLocale}/account/listings`);
    return { ok: true, deletedId: header.id, message: 'deleted' };
  }

  if (isLifecycleAction(header.intent)) {
    const result = await changeOwnerListingStatus(
      client,
      header.id,
      header.version,
      header.intent,
    );
    if (!result.ok) {
      return { ok: false, message: mapListingRpcError(result.error, 'transition') };
    }
    if (header.intent === 'relist') {
      notifyIfPending(result.listing, true);
    }
    revalidatePath(`/${safeLocale}/account/listings`);
    revalidatePath(`/${safeLocale}/account/listings/${header.id}`);
    return {
      ok: true,
      listing: result.listing,
      message:
        header.intent === 'relist'
          ? 'submitted'
          : header.intent === 'reopen'
            ? 'reopened'
            : 'statusUpdated',
    };
  }

  const result = await submitOrWithdrawOwnerListing(
    client,
    header.id,
    header.version,
    header.intent,
  );
  if (!result.ok) {
    return { ok: false, message: mapListingRpcError(result.error, 'transition') };
  }
  revalidatePath('/', 'layout');
  revalidatePath(`/${safeLocale}/account/listings`);
  revalidatePath(`/${safeLocale}/account/listings/${header.id}`);
  return { ok: true, listing: result.listing, message: 'withdrawn' };
}

export async function autosaveListingDraft(
  form: FormData,
): Promise<
  | { ok: true; listing: Listing }
  | { ok: false; reason: ListingEditorMessage; fieldErrors?: ListingFieldErrors }
> {
  const values = readFormStrings(form);
  const client = await verifiedClient();
  if (!client) return { ok: false, reason: 'session' };

  const header = parseListingActionHeader(values);
  if (!header.ok || header.intent !== 'save') {
    return { ok: false, reason: 'invalid' };
  }

  const current = await fetchOwnerListing(client, header.id);
  if (current.error || !current.listing) return { ok: false, reason: 'unavailable' };
  if (current.listing.version !== header.version) return { ok: false, reason: 'conflict' };
  if (!isListingEditable(current.listing.status)) return { ok: false, reason: 'unavailable' };

  const allowCategoryChange = current.listing.status === 'draft';
  const built = buildListingDraftPatch(current.listing.category, values, { allowCategoryChange });
  if (!built.ok) {
    return {
      ok: false,
      reason: built.error,
      fieldErrors: getListingFieldErrors(current.listing.category, values, { allowCategoryChange }),
    };
  }

  if (isDraftPatchUnchanged(current.listing, built.patch)) {
    return { ok: true, listing: current.listing };
  }

  const saved = await saveOwnerListingDraft(client, header.id, header.version, built.patch);
  if (!saved.ok) {
    return { ok: false, reason: mapListingRpcError(saved.error, 'save') };
  }
  return { ok: true, listing: saved.listing };
}

export async function duplicateListingAsDraft(
  locale: string,
  sourceId: string,
): Promise<
  | { ok: true; newListingId: string }
  | { ok: false; message: ListingEditorMessage }
> {
  const safeLocale = localeValue(locale);
  const client = await verifiedClient();
  if (!client) return { ok: false, message: 'session' };

  if (!uuidSchema.safeParse(sourceId).success) {
    return { ok: false, message: 'invalid' };
  }

  const current = await fetchOwnerListing(client, sourceId);
  if (current.error || !current.listing) {
    return { ok: false, message: 'unavailable' };
  }

  const source = current.listing;
  const baseTitle = (source.title ?? '').trim();
  const t = await getTranslations({ locale: safeLocale, namespace: 'listingEditor' });
  const safeSuffix = t('duplicateSuffix');
  const nextTitle = baseTitle
    ? `${baseTitle.slice(0, Math.max(1, LISTING_TEXT_LIMITS.title - safeSuffix.length - 1))} ${safeSuffix}`
    : '';

  const values: Record<string, string> = {
    category: source.category,
    title: nextTitle,
    brand_slug: source.brand_slug ?? '',
    brand_custom: source.brand_custom ?? '',
    model: source.model ?? '',
    description: source.description ?? '',
    governorate_slug: source.governorate_slug ?? '',
    zone_slug: source.zone_slug ?? '',
    district_text: source.district_text ?? '',
    condition: source.condition ?? '',
    condition_disclosure: source.condition_disclosure ?? '',
    offer_type: source.offer_type ?? '',
    price_egp: source.price_egp !== null ? String(source.price_egp) : '',
    is_negotiable: source.is_negotiable ? 'on' : '',
    has_original_receipt: source.has_original_receipt ? 'on' : '',
    has_original_cover: source.has_original_cover ? 'on' : '',
    meetup_inspect_ok: source.meetup_inspect_ok ? 'on' : '',
    swap_preference: source.swap_preference ?? '',
    racket_damage_repair_disclosure: source.racket_damage_repair_disclosure ?? '',
    racket_year: source.racket_year !== null ? String(source.racket_year) : '',
    racket_shape: source.racket_shape ?? '',
    racket_weight_grams: source.racket_weight_grams !== null ? String(source.racket_weight_grams) : '',
    shoe_size_eu: source.shoe_size_eu !== null ? String(source.shoe_size_eu) : '',
    balls_quantity_packaging: source.balls_quantity_packaging ?? '',
    balls_availability_note: source.balls_availability_note ?? '',
  };

  const built = buildListingDraftPatch(source.category, values, { allowCategoryChange: false });
  if (!built.ok) return { ok: false, message: built.error };
  const created = await createOwnerListingDraft(client, source.category);
  if (!created.ok) {
    return { ok: false, message: mapListingRpcError(created.error, 'transition') };
  }
  const saved = await saveOwnerListingDraft(client, created.listing.id, created.listing.version, built.patch);
  revalidatePath(`/${safeLocale}/account/listings`);
  if (!saved.ok) return { ok: false, message: 'copyIncomplete' };
  return { ok: true, newListingId: created.listing.id };
}
