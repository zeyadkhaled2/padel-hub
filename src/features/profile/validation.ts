import { z } from 'zod';
import { publicListingSchema } from '@/features/marketplace/search';
import type { AvatarPresetKey } from '@/lib/avatars';
import { classifyRpcError, type RpcErrorLike } from '@/lib/errors/domain';
import {
  accountStatusSchema,
  accountTypeSchema,
  avatarPresetSchema,
  governorateSlugSchema,
  nonNegativeIntSchema,
  normalizeEgyptWhatsappInput,
  optionalTrimmedText,
  positiveVersionSchema,
  strictPositiveIntSchema,
  usernameSchema,
  uuidSchema,
  whatsappE164Schema,
} from '@/lib/validation/shared';
import {
  PROFILE_TEXT_LIMITS,
  type AccountDeletionRequest,
  type Profile,
  type ProfileFieldErrorKey,
  type ProfileFieldErrors,
  type ProfileFormField,
  type ProfileMessage,
  type PublicProfile,
} from './types';

const baseProfileDetailsSchema = z.object({
  display_name: z.string().trim().min(1).max(PROFILE_TEXT_LIMITS.display_name),
  governorate_slug: governorateSlugSchema,
});

const createProfileSchema = baseProfileDetailsSchema.extend({
  username: usernameSchema,
});

const updateProfileDetailsSchema = baseProfileDetailsSchema.extend({
  bio: z.preprocess((v) => v ?? '', optionalTrimmedText(PROFILE_TEXT_LIMITS.bio)),
  district_text: z.preprocess(
    (v) => v ?? '',
    optionalTrimmedText(PROFILE_TEXT_LIMITS.district_text),
  ),
  favorite_racket: z.preprocess(
    (v) => v ?? '',
    optionalTrimmedText(PROFILE_TEXT_LIMITS.favorite_racket),
  ),
});

const profileBundleSchema = z
  .object({
    public_id: uuidSchema,
    username: usernameSchema,
    display_name: z.string(),
    governorate_slug: governorateSlugSchema,
    account_type: accountTypeSchema,
    bio: z.string().nullable(),
    district_text: z.string().nullable(),
    favorite_racket: z.string().nullable(),
    avatar_preset: avatarPresetSchema.nullable().optional().default(null),
    avatar_media_id: uuidSchema.nullable().optional().default(null),
    pending_avatar_media_id: uuidSchema.nullable().optional().default(null),
    avatar_moderation_status: z
      .enum(['pending', 'approved', 'rejected', 'removed'])
      .nullable()
      .optional()
      .default(null),
    avatar_rejection_reason: z.string().nullable().optional().default(null),
    custom_avatar_unlocked: z.boolean().optional().default(false),
    can_upload_custom_avatar: z.boolean().optional().default(false),
    likes_count: nonNegativeIntSchema.default(0),
    is_public: z.boolean(),
    account_status: accountStatusSchema,
    version: strictPositiveIntSchema,
    contact_version: strictPositiveIntSchema,
    whatsapp_e164: whatsappE164Schema.nullable(),
    public_contact_consent: z.boolean(),
    listing_limit: strictPositiveIntSchema.optional(),
  })
  .transform((data) => ({
    ...data,
    listing_limit: data.listing_limit ?? (data.account_type === 'business' ? 20 : 5),
  }));

const publicProfileSchema = z.object({
  public_id: uuidSchema,
  username: usernameSchema,
  display_name: z.string(),
  account_type: accountTypeSchema,
  bio: z.string().nullable(),
  governorate_slug: governorateSlugSchema,
  district_text: z.string().nullable(),
  favorite_racket: z.string().nullable(),
  avatar_preset: avatarPresetSchema.nullable().optional().default(null),
  avatar_media_id: uuidSchema.nullable().optional().default(null),
  likes_count: nonNegativeIntSchema.default(0),
  viewer_has_liked: z.boolean().default(false),
  is_own_profile: z.boolean().default(false),
  items: z.array(publicListingSchema),
  total: nonNegativeIntSchema,
});

const toggleProfileLikeSchema = z.object({
  public_id: uuidSchema,
  liked: z.boolean(),
  likes_count: nonNegativeIntSchema,
});

export type ProfileDetailsPatch = {
  display_name: string;
  governorate_slug: Profile['governorate_slug'];
  account_type: Profile['account_type'];
  bio: string | null;
  district_text: string | null;
  favorite_racket: string | null;
  avatar_preset?: AvatarPresetKey | null;
  is_public: boolean;
};

export type ProfileMutationCommand =
  | {
      ok: true;
      rpc: 'create_seller_profile';
      args: {
        p_username: string;
        p_display_name: string;
        p_governorate_slug: Profile['governorate_slug'];
        p_account_type: 'individual';
      };
      avatarPreset: AvatarPresetKey | null;
      contact: {
        p_whatsapp_e164: string | null;
        p_public_contact_consent: boolean;
      };
    }
  | {
      ok: true;
      rpc: 'update_seller_profile';
      args: {
        p_expected_version: number;
        p_patch: ProfileDetailsPatch | { avatar_preset: AvatarPresetKey | null };
      };
    }
  | {
      ok: true;
      rpc: 'update_my_contact';
      args: {
        p_expected_profile_version: number;
        p_expected_contact_version: number;
        p_whatsapp_e164: string | null;
        p_public_contact_consent: boolean;
      };
    }
  | {
      ok: true;
      rpc: 'save_profile_and_contact';
      detailsArgs: {
        p_expected_version: number;
        p_patch: ProfileDetailsPatch;
      };
      contactArgs: {
        p_expected_profile_version: number;
        p_expected_contact_version: number;
        p_whatsapp_e164: string | null;
        p_public_contact_consent: boolean;
      };
    }
  | {
      ok: false;
      message: ProfileMessage;
      errors?: ProfileFieldErrors;
    };

function mapIssuesToFieldErrors(
  issues: z.core.$ZodIssue[],
  override?: Partial<Record<ProfileFormField, ProfileFieldErrorKey>>,
): ProfileFieldErrors {
  const errors: ProfileFieldErrors = {};
  for (const issue of issues) {
    const field = String(issue.path[0]) as ProfileFormField;
    errors[field] = override?.[field] ?? 'invalidField';
  }
  return errors;
}

function parseContactFields(values: Record<string, string>):
  | { ok: true; phone: string | null; consent: boolean }
  | { ok: false; errors: ProfileFieldErrors } {
  const phone = normalizeEgyptWhatsappInput(values.whatsapp_e164 ?? '');
  const consent = values.public_contact_consent === 'on';
  const phoneInvalid = phone !== '' && !whatsappE164Schema.safeParse(phone).success;
  if (phoneInvalid || (!phone && consent)) {
    return {
      ok: false,
      errors: { whatsapp_e164: 'phoneHint' },
    };
  }
  return { ok: true, phone: phone || null, consent };
}

function parseAvatarPresetField(
  values: Record<string, string>,
):
  | { present: false }
  | { present: true; ok: true; value: AvatarPresetKey | null }
  | { present: true; ok: false; errors: ProfileFieldErrors } {
  if (!('avatar_preset' in values)) {
    return { present: false };
  }
  const trimmed = values.avatar_preset.trim();
  if (trimmed === '') {
    return { present: true, ok: true, value: null };
  }
  const parsed = avatarPresetSchema.safeParse(trimmed);
  if (!parsed.success) {
    return { present: true, ok: false, errors: { avatar_preset: 'invalidField' } };
  }
  return { present: true, ok: true, value: parsed.data };
}

export function hasProfileDetailsDiff(current: Profile, next: ProfileDetailsPatch): boolean {
  return (
    current.display_name !== next.display_name ||
    current.governorate_slug !== next.governorate_slug ||
    current.account_type !== next.account_type ||
    current.bio !== next.bio ||
    current.district_text !== next.district_text ||
    current.favorite_racket !== next.favorite_racket ||
    (next.avatar_preset !== undefined &&
      (current.avatar_preset !== next.avatar_preset ||
        Boolean(current.avatar_media_id) ||
        Boolean(current.pending_avatar_media_id))) ||
    current.is_public !== next.is_public
  );
}

export function hasProfileContactDiff(
  current: Profile,
  nextPhone: string | null,
  nextConsent: boolean,
): boolean {
  const effectiveConsent = Boolean(nextPhone && nextConsent);
  return (
    current.whatsapp_e164 !== nextPhone ||
    current.public_contact_consent !== effectiveConsent
  );
}

export function parseProfileMutation(
  values: Record<string, string>,
  hasProfile: boolean,
  currentAccountType: Profile['account_type'] = 'individual',
): ProfileMutationCommand {
  const intent = values.intent ?? '';

  if (intent === 'create') {
    const parsed = createProfileSchema.safeParse(values);
    const parsedContact = parseContactFields(values);
    const parsedAvatar = parseAvatarPresetField(values);
    if (!parsed.success || !parsedContact.ok || (parsedAvatar.present && !parsedAvatar.ok)) {
      return {
        ok: false,
        message: 'invalidFields',
        errors: {
          ...(parsed.success
            ? {}
            : mapIssuesToFieldErrors(parsed.error.issues, { username: 'usernameHint' })),
          ...(parsedContact.ok ? {} : parsedContact.errors),
          ...(parsedAvatar.present && !parsedAvatar.ok ? parsedAvatar.errors : {}),
        },
      };
    }
    return {
      ok: true,
      rpc: 'create_seller_profile',
      args: {
        p_username: parsed.data.username,
        p_display_name: parsed.data.display_name,
        p_governorate_slug: parsed.data.governorate_slug,
        p_account_type: 'individual',
      },
      avatarPreset: parsedAvatar.present && parsedAvatar.ok ? parsedAvatar.value : null,
      contact: {
        p_whatsapp_e164: parsedContact.phone,
        p_public_contact_consent: parsedContact.consent,
      },
    };
  }

  const expectedVersion = positiveVersionSchema.safeParse(values.version);
  if (!hasProfile || !expectedVersion.success) {
    return { ok: false, message: 'conflict' };
  }

  if (intent === 'save') {
    const contactVersion = positiveVersionSchema.safeParse(values.contact_version);
    if (!contactVersion.success) {
      return { ok: false, message: 'conflict' };
    }
    const parsedDetails = updateProfileDetailsSchema.safeParse(values);
    const parsedContact = parseContactFields(values);
    const parsedAvatar = parseAvatarPresetField(values);
    if (!parsedDetails.success || !parsedContact.ok || (parsedAvatar.present && !parsedAvatar.ok)) {
      return {
        ok: false,
        message: 'invalidFields',
        errors: {
          ...(parsedDetails.success ? {} : mapIssuesToFieldErrors(parsedDetails.error.issues)),
          ...(parsedContact.ok ? {} : parsedContact.errors),
          ...(parsedAvatar.present && !parsedAvatar.ok ? parsedAvatar.errors : {}),
        },
      };
    }
    return {
      ok: true,
      rpc: 'save_profile_and_contact',
      detailsArgs: {
        p_expected_version: expectedVersion.data,
        p_patch: {
          ...parsedDetails.data,
          account_type: currentAccountType,
          ...(parsedAvatar.present && parsedAvatar.ok
            ? { avatar_preset: parsedAvatar.value }
            : {}),
          is_public: values.is_public === 'on',
        },
      },
      contactArgs: {
        p_expected_profile_version: expectedVersion.data,
        p_expected_contact_version: contactVersion.data,
        p_whatsapp_e164: parsedContact.phone,
        p_public_contact_consent: parsedContact.consent,
      },
    };
  }

  if (intent === 'details') {
    const parsed = updateProfileDetailsSchema.safeParse(values);
    const parsedAvatar = parseAvatarPresetField(values);
    if (!parsed.success || (parsedAvatar.present && !parsedAvatar.ok)) {
      return {
        ok: false,
        message: 'invalidFields',
        errors: {
          ...(parsed.success ? {} : mapIssuesToFieldErrors(parsed.error.issues)),
          ...(parsedAvatar.present && !parsedAvatar.ok ? parsedAvatar.errors : {}),
        },
      };
    }
    return {
      ok: true,
      rpc: 'update_seller_profile',
      args: {
        p_expected_version: expectedVersion.data,
        p_patch: {
          ...parsed.data,
          account_type: currentAccountType,
          ...(parsedAvatar.present && parsedAvatar.ok
            ? { avatar_preset: parsedAvatar.value }
            : {}),
          is_public: values.is_public === 'on',
        },
      },
    };
  }

  if (intent === 'contact') {
    const contactVersion = positiveVersionSchema.safeParse(values.contact_version);
    if (!contactVersion.success) {
      return { ok: false, message: 'conflict' };
    }
    const parsedContact = parseContactFields(values);
    if (!parsedContact.ok) {
      return {
        ok: false,
        message: 'invalidFields',
        errors: parsedContact.errors,
      };
    }
    return {
      ok: true,
      rpc: 'update_my_contact',
      args: {
        p_expected_profile_version: expectedVersion.data,
        p_expected_contact_version: contactVersion.data,
        p_whatsapp_e164: parsedContact.phone,
        p_public_contact_consent: parsedContact.consent,
      },
    };
  }

  if (intent === 'avatar') {
    const parsedAvatar = parseAvatarPresetField(values);
    if (!parsedAvatar.present || !parsedAvatar.ok) {
      return {
        ok: false,
        message: 'invalidFields',
        errors: parsedAvatar.present && !parsedAvatar.ok ? parsedAvatar.errors : { avatar_preset: 'invalidField' },
      };
    }
    return {
      ok: true,
      rpc: 'update_seller_profile',
      args: {
        p_expected_version: expectedVersion.data,
        p_patch: {
          avatar_preset: parsedAvatar.value,
        },
      },
    };
  }

  return { ok: false, message: 'invalidFields' };
}

export function mapProfileRpcError(error: RpcErrorLike): {
  message: ProfileMessage;
  errors?: ProfileFieldErrors;
} {
  switch (classifyRpcError(error)) {
    case 'conflict':
      return { message: 'conflict' };
    case 'duplicate':
      return {
        message: 'usernameUnavailable',
        errors: { username: 'usernameUnavailable' },
      };
    case 'forbidden':
      return { message: 'notAllowed' };
    default:
      return { message: 'saveFailed' };
  }
}

export function mapToggleLikeRpcError(
  error: RpcErrorLike,
): 'rateLimited' | 'self' | 'unavailable' {
  switch (classifyRpcError(error)) {
    case 'rate_limited':
      return 'rateLimited';
    case 'invalid_input':
      return 'self';
    default:
      return 'unavailable';
  }
}

export function parseToggleProfileLikeResponse(
  raw: unknown,
): { liked: boolean; likesCount: number } | null {
  if (raw === null || raw === undefined) return null;
  const parsed = toggleProfileLikeSchema.safeParse(raw);
  if (!parsed.success) return null;
  return {
    liked: parsed.data.liked,
    likesCount: parsed.data.likes_count,
  };
}

export function parseProfileBundle(raw: unknown): Profile | null {
  if (raw === null || raw === undefined) return null;
  const parsed = profileBundleSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function suggestUsernameFromDisplayName(displayName: string): string {
  const normalized = displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, PROFILE_TEXT_LIMITS.username);
  return normalized.length >= 3 ? normalized : '';
}

export function computeProfileReadiness(profile: Profile): {
  completed: number;
  total: 5;
  percent: number;
  isComplete: boolean;
} {
  const checks = [
    Boolean(profile.display_name.trim() && profile.governorate_slug),
    profile.avatar_preset !== null || Boolean(profile.avatar_media_id) || Boolean(profile.pending_avatar_media_id),
    Boolean(profile.bio?.trim() || profile.favorite_racket?.trim()),
    profile.is_public,
    Boolean(profile.whatsapp_e164 && profile.public_contact_consent),
  ];
  const completed = checks.filter(Boolean).length;
  const percent = completed * 20;
  return {
    completed,
    total: 5,
    percent,
    isComplete: completed === 5,
  };
}

export function resolveViewerDisplayName(
  profile: Pick<Profile, 'display_name'> | null | undefined,
): string | null {
  const trimmed = profile?.display_name.trim() ?? '';
  if (!trimmed || trimmed.length > PROFILE_TEXT_LIMITS.display_name) return null;
  return trimmed;
}

const accountDeletionRequestSchema = z.object({
  status: z.enum(['pending', 'completed', 'cancelled']),
  requested_at: z.string().min(1),
  updated_at: z.string().min(1),
});

export const ACCOUNT_DELETION_REASON_MAX = 500;

export function parsePublicProfile(raw: unknown): PublicProfile | null {
  if (raw === null || raw === undefined) return null;
  const parsed = publicProfileSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseAccountDeletionRequest(raw: unknown): AccountDeletionRequest | null {
  if (raw === null || raw === undefined) return null;
  const parsed = accountDeletionRequestSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseAccountDeletionInput(
  form: FormData,
):
  | { ok: true; reason: string }
  | { ok: false; message: 'confirmRequired' | 'reasonTooLong'; reason: string } {
  const reason = String(form.get('reason') ?? '').trim();
  const confirmed = form.get('confirm') === 'on';
  if (!confirmed) {
    return { ok: false, message: 'confirmRequired', reason };
  }
  if (reason.length > ACCOUNT_DELETION_REASON_MAX) {
    return { ok: false, message: 'reasonTooLong', reason };
  }
  return { ok: true, reason };
}
