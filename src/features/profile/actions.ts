'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { localeValue } from '@/features/auth/types';
import { WELCOME_GIFT_INTENT_COOKIE } from '@/features/auth/validation';
import { getSiteOrigin } from '@/lib/seo';
import { readFormStrings, usernameSchema, uuidSchema } from '@/lib/validation/shared';
import { scheduleAdminTelegramAlert } from '@/server/notifications/telegram';
import { formatNewUserAlert } from '@/server/notifications/telegram-format';
import { verifiedClient } from '@/server/supabase/server';
import type {
  AccountDeletionState,
  ProfileFieldErrors,
  ProfileMessage,
  ProfileState,
  ToggleProfileLikeResult,
} from './types';
import { fetchMyProfileBundle } from './server';
import {
  hasProfileContactDiff,
  hasProfileDetailsDiff,
  mapProfileRpcError,
  mapToggleLikeRpcError,
  parseAccountDeletionInput,
  parseAccountDeletionRequest,
  parseProfileBundle,
  parseProfileMutation,
  parseToggleProfileLikeResponse,
} from './validation';

export async function saveProfile(
  _previous: ProfileState,
  form: FormData,
): Promise<ProfileState> {
  // Never authorize using previous state, hidden owner IDs, or browser metadata.
  const client = await verifiedClient();
  if (!client) return { profile: null, message: 'sessionExpired' };

  const current = await fetchMyProfileBundle(client);
  if (current.error) return { profile: null, message: 'loadFailed' };

  const profile = current.profile;
  const values = readFormStrings(form);
  const intent = values.intent ?? '';
  const nextSavedAt = Math.max(Date.now(), (_previous.savedAt ?? 0) + 1);
  const fail = (message: ProfileMessage, errors?: ProfileFieldErrors): ProfileState => ({
    profile,
    message,
    errors,
    values,
    intent,
    savedAt: _previous.savedAt,
  });

  const command = parseProfileMutation(
    values,
    profile !== null,
    profile?.account_type ?? 'individual',
  );
  if (!command.ok) return fail(command.message, command.errors);

  if (command.rpc === 'save_profile_and_contact') {
    if (!profile) return fail('conflict');
    if (
      profile.version !== command.detailsArgs.p_expected_version ||
      profile.contact_version !== command.contactArgs.p_expected_contact_version
    ) {
      return fail('conflict');
    }

    const detailsChanged = hasProfileDetailsDiff(profile, command.detailsArgs.p_patch);
    const contactChanged = hasProfileContactDiff(
      profile,
      command.contactArgs.p_whatsapp_e164,
      command.contactArgs.p_public_contact_consent,
    );

    let latestProfile = profile;

    if (detailsChanged || !contactChanged) {
      const { data: detailsData, error: detailsError } = await client.rpc(
        'update_seller_profile',
        command.detailsArgs,
      );
      if (detailsError) {
        const mapped = mapProfileRpcError(detailsError);
        return fail(mapped.message, mapped.errors);
      }
      const parsedDetailsProfile = parseProfileBundle(detailsData);
      if (!parsedDetailsProfile) return fail('saveFailed');
      latestProfile = parsedDetailsProfile;
    }

    if (contactChanged) {
      const { data: contactData, error: contactError } = await client.rpc('update_my_contact', {
        p_expected_profile_version: latestProfile.version,
        p_expected_contact_version: command.contactArgs.p_expected_contact_version,
        p_whatsapp_e164: command.contactArgs.p_whatsapp_e164,
        p_public_contact_consent: command.contactArgs.p_public_contact_consent,
      });
      if (contactError) {
        const mapped = mapProfileRpcError(contactError);
        return {
          profile: latestProfile,
          message: mapped.message,
          errors: mapped.errors,
          values,
          intent,
          savedAt: _previous.savedAt,
        };
      }
      const parsedContactProfile = parseProfileBundle(contactData);
      if (!parsedContactProfile) {
        return {
          profile: latestProfile,
          message: 'saveFailed',
          values,
          intent,
          savedAt: _previous.savedAt,
        };
      }
      latestProfile = parsedContactProfile;
    }

    revalidatePath('/', 'layout');
    return {
      profile: latestProfile,
      message: 'saved',
      intent,
      savedAt: nextSavedAt,
    };
  }

  const { data, error } = await client.rpc(command.rpc, command.args);
  if (error) {
    const mapped = mapProfileRpcError(error);
    return fail(mapped.message, mapped.errors);
  }

  let savedProfile = parseProfileBundle(data);
  if (!savedProfile) return fail('saveFailed');

  if (command.rpc === 'create_seller_profile') {
    scheduleAdminTelegramAlert(
      formatNewUserAlert({
        kind: 'profile',
        displayName: savedProfile.display_name,
        username: savedProfile.username,
        accountType: savedProfile.account_type,
        governorate: savedProfile.governorate_slug,
        origin: getSiteOrigin(),
      }),
    );

    const makePublic =
      command.contact.p_whatsapp_e164 !== null && command.contact.p_public_contact_consent;
    if (command.avatarPreset !== null || makePublic) {
      const { data: pubData, error: pubError } = await client.rpc('update_seller_profile', {
        p_expected_version: savedProfile.version,
        p_patch: {
          display_name: savedProfile.display_name,
          governorate_slug: savedProfile.governorate_slug,
          account_type: savedProfile.account_type,
          bio: savedProfile.bio,
          district_text: savedProfile.district_text,
          favorite_racket: savedProfile.favorite_racket,
          ...(command.avatarPreset !== null ? { avatar_preset: command.avatarPreset } : {}),
          is_public: makePublic,
        },
      });
      if (pubError) {
        revalidatePath('/', 'layout');
        const mapped = mapProfileRpcError(pubError);
        return {
          profile: savedProfile,
          message: mapped.message,
          errors: mapped.errors,
          values,
          intent,
          savedAt: _previous.savedAt,
        };
      }
      const parsedPubProfile = parseProfileBundle(pubData);
      if (!parsedPubProfile) {
        revalidatePath('/', 'layout');
        return {
          profile: savedProfile,
          message: 'saveFailed',
          values,
          intent,
          savedAt: _previous.savedAt,
        };
      }
      savedProfile = parsedPubProfile;
    }

    if (command.contact.p_whatsapp_e164 !== null || command.contact.p_public_contact_consent) {
      const { data: contactData, error: contactError } = await client.rpc('update_my_contact', {
        p_expected_profile_version: savedProfile.version,
        p_expected_contact_version: savedProfile.contact_version,
        p_whatsapp_e164: command.contact.p_whatsapp_e164,
        p_public_contact_consent: command.contact.p_public_contact_consent,
      });
      if (contactError) {
        revalidatePath('/', 'layout');
        const mapped = mapProfileRpcError(contactError);
        return {
          profile: savedProfile,
          message: mapped.message,
          errors: mapped.errors,
          values,
          intent,
          savedAt: _previous.savedAt,
        };
      }
      const parsedContactProfile = parseProfileBundle(contactData);
      if (!parsedContactProfile) {
        revalidatePath('/', 'layout');
        return {
          profile: savedProfile,
          message: 'saveFailed',
          values,
          intent,
          savedAt: _previous.savedAt,
        };
      }
      savedProfile = parsedContactProfile;
    }
  }

  if (command.rpc === 'create_seller_profile' || command.rpc === 'update_seller_profile') {
    revalidatePath('/', 'layout');
  }
  if (command.rpc === 'create_seller_profile') {
    const targetLocale = localeValue(await getLocale());
    const cookieJar = await cookies();
    const hasWelcomeGiftIntent = cookieJar.get(WELCOME_GIFT_INTENT_COOKIE)?.value === '1';
    if (hasWelcomeGiftIntent) {
      cookieJar.delete(WELCOME_GIFT_INTENT_COOKIE);
      redirect(`/${targetLocale}?welcome_gift=1`);
    }
    redirect(`/${targetLocale}/account/listings?welcome=1`);
  }
  return {
    profile: savedProfile,
    message: 'saved',
    intent,
    savedAt: nextSavedAt,
  };
}

export async function toggleProfileLike(
  locale: string,
  publicId: string,
  username: string,
): Promise<ToggleProfileLikeResult> {
  const safeLocale = localeValue(locale);
  const parsedId = uuidSchema.safeParse(publicId);
  const parsedUsername = usernameSchema.safeParse(username);
  if (!parsedId.success || !parsedUsername.success) {
    return { ok: false, reason: 'unavailable' };
  }

  const client = await verifiedClient();
  if (!client) {
    return { ok: false, reason: 'session' };
  }

  const { data, error } = await client.rpc('toggle_profile_like', {
    p_public_id: parsedId.data,
  });
  if (error) {
    return { ok: false, reason: mapToggleLikeRpcError(error) };
  }

  const parsed = parseToggleProfileLikeResponse(data);
  if (!parsed) {
    return { ok: false, reason: 'unavailable' };
  }

  revalidatePath(`/${safeLocale}/@${parsedUsername.data}`);
  revalidatePath(`/${safeLocale}/account`);
  return {
    ok: true,
    liked: parsed.liked,
    likesCount: parsed.likesCount,
  };
}

export async function requestAccountDeletion(
  locale: string,
  previous: AccountDeletionState,
  form: FormData,
): Promise<AccountDeletionState> {
  const parsed = parseAccountDeletionInput(form);
  if (!parsed.ok) {
    return {
      request: previous.request,
      message: parsed.message,
      reason: parsed.reason,
    };
  }

  const client = await verifiedClient();
  if (!client) {
    return {
      request: previous.request,
      message: 'sessionExpired',
      reason: parsed.reason,
    };
  }

  const { data, error } = await client.rpc('request_account_deletion', {
    p_reason: parsed.reason,
  });
  if (error) {
    return {
      request: previous.request,
      message: 'failed',
      reason: parsed.reason,
    };
  }

  const saved = parseAccountDeletionRequest(data);
  if (!saved) {
    return {
      request: previous.request,
      message: 'failed',
      reason: parsed.reason,
    };
  }

  revalidatePath(`/${localeValue(locale)}/account`, 'layout');
  return {
    request: saved,
    message: 'requested',
    reason: '',
  };
}
