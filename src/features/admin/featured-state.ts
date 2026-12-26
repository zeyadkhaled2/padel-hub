import { z } from 'zod';

export const featuredPauseReasonSchema = z.enum([
  'pending_review',
  'rejected',
  'draft',
  'archived',
  'reserved',
  'profile_private',
  'contact_disabled',
  'contact_unavailable',
  'insufficient_inventory',
  'identity_change_unconfirmed',
  'platform_disabled',
]);

export type FeaturedPauseReason = z.infer<typeof featuredPauseReasonSchema>;

export const featuredCloseReasonSchema = z.enum([
  'sold',
  'traded',
  'deleted',
  'removed',
  'suspended',
  'revoked',
  'expired',
  'identity_replaced',
]);

export type FeaturedCloseReason = z.infer<typeof featuredCloseReasonSchema>;

export const featuredIdentitySchema = z.object({
  category: z.string(),
  brand_slug: z.string().nullable(),
  brand_custom: z.string().nullable(),
  model: z.string().nullable(),
});

export type FeaturedProductIdentity = z.infer<typeof featuredIdentitySchema>;

export const featuredIdentityChangeSchema = z.object({
  changed: z.literal(true),
  previous: featuredIdentitySchema,
  proposed: featuredIdentitySchema,
});

export type FeaturedIdentityChange = z.infer<typeof featuredIdentityChangeSchema>;

export const featuredInventorySchema = z.object({
  homepage_count: z.number().int().nonnegative(),
  category_count: z.number().int().nonnegative(),
  homepage_eligible: z.boolean(),
  category_eligible: z.boolean(),
  homepage_only: z.boolean(),
  eligible: z.boolean(),
});

export const adminFeaturedStateSchema = z.object({
  runtime_enabled: z.boolean().default(false),
  runtime_revision: z.number().int().nonnegative().optional(),
  interval: z.number().int(),
  revision: z.number().int().nonnegative(),
  campaign: z.string().uuid().nullable(),
  state: z.enum(['running', 'paused_seller', 'paused_platform', 'closed']).nullable().optional(),
  pause_reason: featuredPauseReasonSchema.nullable().optional(),
  close_reason: featuredCloseReasonSchema.nullable().optional(),
  ends_at: z.string().nullable(),
  pause_until: z.string().nullable(),
  closed_at: z.string().nullable().optional(),
  protected: z.boolean().nullable(),
  pause_exhausted: z.boolean().optional(),
  remaining_minutes: z.number().int().nonnegative().nullable().optional(),
  pause_remaining_minutes: z.number().int().nonnegative().nullable().optional(),
  shared: z.boolean(),
  other_running_count: z.number().int().nonnegative().optional(),
  inventory: featuredInventorySchema.nullable().optional(),
  identity_change: featuredIdentityChangeSchema.nullable().optional(),
});

export type AdminFeaturedState = z.infer<typeof adminFeaturedStateSchema>;

export const ownerFeaturedBoostSchema = z.object({
  id: z.string().uuid(),
  campaign_id: z.string().uuid().optional(),
  source: z
    .enum([
      'admin_pilot',
      'subscription_starter',
      'subscription_pro',
      'standalone',
      'complimentary',
      'replacement',
      'reward_boost',
    ])
    .optional(),
  state: z.enum(['running', 'paused_seller', 'paused_platform', 'closed']).optional(),
  pause_reason: featuredPauseReasonSchema.nullable().optional(),
  close_reason: featuredCloseReasonSchema.nullable().optional(),
  ends_at: z.string().datetime({ offset: true }).nullable(),
  pause_until: z.string().datetime({ offset: true }).nullable(),
  closed_at: z.string().datetime({ offset: true }).nullable().optional(),
  protected: z.boolean().nullable(),
  pause_exhausted: z.boolean().optional(),
  minutes: z.number().int().nonnegative(),
  remaining_minutes: z.number().int().nonnegative().optional(),
  pause_remaining_minutes: z.number().int().nonnegative().optional(),
  transferable: z.boolean().optional(),
  transfer_deadline: z.string().datetime({ offset: true }).nullable().optional(),
  transfer_remaining_minutes: z.number().int().nonnegative().optional(),
  transfer_used: z.boolean().optional(),
  transferred_from_campaign_id: z.string().uuid().nullable().optional(),
  transferred_to_campaign_id: z.string().uuid().nullable().optional(),
});

export type OwnerFeaturedBoost = z.infer<typeof ownerFeaturedBoostSchema>;

export function splitDurationMinutes(totalMinutes: number): {
  days: number;
  hours: number;
  minutes: number;
} {
  const safe = Math.max(0, Math.floor(totalMinutes));
  const days = Math.floor(safe / 1440);
  const hours = Math.floor((safe % 1440) / 60);
  const minutes = safe % 60;
  return { days, hours, minutes };
}

export type FeaturedStatusBadgeKey =
  | 'statusRunning'
  | 'statusPausedPending'
  | 'statusPausedRejected'
  | 'statusPausedDraftArchived'
  | 'statusPausedReserved'
  | 'statusPausedProfilePrivate'
  | 'statusPausedContactUnavailable'
  | 'statusPausedInventory'
  | 'statusPausedPlatformDisabled'
  | 'statusPausedIdentityUnconfirmed'
  | 'statusPauseExhausted'
  | 'statusExpired'
  | 'statusCancelled';

export function resolveFeaturedStatusKey(boost: {
  state?: 'running' | 'paused_seller' | 'paused_platform' | 'closed' | null;
  pause_reason?: FeaturedPauseReason | null;
  close_reason?: FeaturedCloseReason | null;
  pause_exhausted?: boolean;
  protected?: boolean | null;
  pause_until?: string | null;
}): FeaturedStatusBadgeKey | null {
  const state = boost.state ?? (boost.pause_until ? 'paused_seller' : 'running');

  if (state === 'closed') {
    if (boost.close_reason === 'expired') return 'statusExpired';
    if (
      boost.close_reason === 'revoked' ||
      boost.close_reason === 'identity_replaced' ||
      boost.close_reason === 'removed' ||
      boost.close_reason === 'suspended'
    ) {
      return 'statusCancelled';
    }
    return null;
  }

  if (state === 'running') {
    return 'statusRunning';
  }

  if (state === 'paused_platform') {
    if (boost.pause_reason === 'insufficient_inventory') return 'statusPausedInventory';
    if (boost.pause_reason === 'platform_disabled') return 'statusPausedPlatformDisabled';
    return 'statusPausedPending';
  }

  // paused_seller
  if (boost.pause_reason === 'identity_change_unconfirmed') {
    return 'statusPausedIdentityUnconfirmed';
  }
  if (boost.pause_exhausted || (boost.protected === false && state === 'paused_seller')) {
    return 'statusPauseExhausted';
  }
  switch (boost.pause_reason) {
    case 'rejected':
      return 'statusPausedRejected';
    case 'draft':
    case 'archived':
      return 'statusPausedDraftArchived';
    case 'reserved':
      return 'statusPausedReserved';
    case 'profile_private':
      return 'statusPausedProfilePrivate';
    case 'contact_disabled':
    case 'contact_unavailable':
      return 'statusPausedContactUnavailable';
    case 'pending_review':
      return 'statusPausedPending';
    case 'insufficient_inventory':
      return 'statusPausedInventory';
    default:
      return 'statusPausedDraftArchived';
  }
}

export function formatIdentityBrand(identity: FeaturedProductIdentity): string {
  if (identity.brand_slug === 'other' && identity.brand_custom?.trim()) {
    return identity.brand_custom.trim();
  }
  return identity.brand_slug?.trim() || '—';
}
