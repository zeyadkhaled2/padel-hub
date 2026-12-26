import { z } from 'zod';
import {
  featuredCloseReasonSchema,
  featuredPauseReasonSchema,
} from '@/features/admin/featured-state';
import { equipmentCategorySchema, uuidSchema } from '@/lib/validation/shared';

export const featuredCreditSourceSchema = z.enum([
  'subscription_starter',
  'subscription_pro',
  'standalone',
  'complimentary',
  'replacement',
]);

export type FeaturedCreditSource = z.infer<typeof featuredCreditSourceSchema>;

export const featuredCampaignSourceSchema = z.enum([
  'admin_pilot',
  'subscription_starter',
  'subscription_pro',
  'standalone',
  'complimentary',
  'replacement',
  'reward_boost',
]);

export type FeaturedCampaignSource = z.infer<typeof featuredCampaignSourceSchema>;

export const featuredCreditStatusSchema = z.enum([
  'available',
  'future',
  'redeemed',
  'revoked',
  'expired',
]);

export type FeaturedCreditStatus = z.infer<typeof featuredCreditStatusSchema>;

export const sellerFeaturedCreditSchema = z.object({
  id: uuidSchema,
  source: featuredCreditSourceSchema,
  duration_hours: z.union([z.literal(72), z.literal(168)]),
  status: featuredCreditStatusSchema,
  entitlement_period: z.string().nullable(),
  issued_at: z.string(),
  valid_from: z.string().optional(),
  expires_at: z.string().nullable(),
  redeemed_at: z.string().nullable(),
  redeemed_campaign_id: uuidSchema.nullable(),
});

export type SellerFeaturedCredit = z.infer<typeof sellerFeaturedCreditSchema>;

export const sellerFeaturedTransferSchema = z.object({
  campaign_id: uuidSchema,
  listing_id: uuidSchema,
  listing_title: z.string().nullable(),
  listing_category: equipmentCategorySchema,
  source: featuredCampaignSourceSchema,
  duration_hours: z.union([z.literal(72), z.literal(168)]),
  close_reason: z.enum(['sold', 'traded']),
  outage_paused: z.boolean().default(false),
  transfer_deadline: z.string(),
  remaining_minutes: z.number().int().nonnegative(),
  pause_remaining_minutes: z.number().int().nonnegative(),
});

export type SellerFeaturedTransfer = z.infer<typeof sellerFeaturedTransferSchema>;

export const sellerFeaturedCampaignSchema = z.object({
  campaign_id: uuidSchema,
  listing_id: uuidSchema,
  listing_title: z.string().nullable(),
  listing_category: equipmentCategorySchema,
  source: featuredCampaignSourceSchema,
  duration_hours: z.union([z.literal(72), z.literal(168)]),
  state: z.enum(['running', 'paused_seller', 'paused_platform']),
  pause_reason: featuredPauseReasonSchema.nullable(),
  ends_at: z.string().nullable(),
  pause_until: z.string().nullable(),
  remaining_minutes: z.number().int().nonnegative(),
  pause_remaining_minutes: z.number().int().nonnegative(),
  transfer_used: z.boolean(),
});

export type SellerFeaturedCampaign = z.infer<typeof sellerFeaturedCampaignSchema>;

export const sellerFeaturedDashboardSchema = z.object({
  runtime_enabled: z.boolean().default(false),
  account_conversion_hold: z.boolean().default(false),
  eligible_business: z.boolean(),
  profile_ready: z.boolean(),
  available_3d: z.number().int().nonnegative(),
  available_7d: z.number().int().nonnegative(),
  future_3d: z.number().int().nonnegative().optional().default(0),
  future_7d: z.number().int().nonnegative().optional().default(0),
  running_count: z.number().int().nonnegative(),
  paused_count: z.number().int().nonnegative(),
  credits: z.array(sellerFeaturedCreditSchema),
  transfers: z.array(sellerFeaturedTransferSchema),
  campaigns: z.array(sellerFeaturedCampaignSchema),
  inventory: z.object({
    homepage_count: z.number().int().nonnegative(),
    homepage_eligible: z.boolean(),
    category_counts: z.record(z.string(), z.number().int().nonnegative()),
  }),
});

export type SellerFeaturedDashboard = z.infer<typeof sellerFeaturedDashboardSchema>;

export type OwnerFeaturedSummary = {
  statusLabel: string;
  detail: string | null;
  tone: 'running' | 'paused' | 'warning' | 'muted';
};

export function getOpenFeaturedListingIds(
  dashboard: SellerFeaturedDashboard | null,
  summaries: Readonly<Record<string, OwnerFeaturedSummary>>,
): ReadonlySet<string> {
  const ids = new Set(dashboard?.campaigns.map(({ listing_id }) => listing_id));
  for (const [id, summary] of Object.entries(summaries)) {
    if (summary.tone !== 'muted') ids.add(id);
  }
  return ids;
}

export function canRedeemFeatured(dashboard: SellerFeaturedDashboard | null, readOnly: boolean) {
  return Boolean(dashboard?.runtime_enabled && dashboard.eligible_business && !readOnly);
}

export const adminFeaturedCreditRowSchema = z.object({
  id: uuidSchema,
  source: featuredCreditSourceSchema,
  duration_hours: z.union([z.literal(72), z.literal(168)]),
  status: featuredCreditStatusSchema,
  entitlement_period: z.string().nullable(),
  period_slot: z.string().nullable(),
  issued_at: z.string(),
  valid_from: z.string().optional(),
  issued_by: uuidSchema,
  issue_reason: z.string(),
  expires_at: z.string().nullable(),
  redeemed_at: z.string().nullable(),
  redeemed_campaign_id: uuidSchema.nullable(),
  revoked_at: z.string().nullable(),
  revoke_reason: z.string().nullable(),
});

export type AdminFeaturedCreditRow = z.infer<typeof adminFeaturedCreditRowSchema>;

export const adminFeaturedCampaignRowSchema = z.object({
  id: uuidSchema,
  listing_id: uuidSchema,
  listing_title: z.string().nullable(),
  listing_category: equipmentCategorySchema,
  source: featuredCampaignSourceSchema,
  credit_id: uuidSchema.nullable(),
  duration_hours: z.union([z.literal(72), z.literal(168)]),
  starts_at: z.string(),
  state: z.enum(['running', 'paused_seller', 'paused_platform', 'closed']),
  pause_reason: featuredPauseReasonSchema.nullable(),
  close_reason: featuredCloseReasonSchema.nullable(),
  ends_at: z.string().nullable(),
  pause_until: z.string().nullable(),
  closed_at: z.string().nullable(),
  remaining_minutes: z.number().int().nonnegative(),
  pause_remaining_minutes: z.number().int().nonnegative(),
  transfer_remaining_minutes: z.number().int().nonnegative().default(0),
  transferable: z.boolean(),
  outage_paused: z.boolean().default(false),
  transfer_deadline: z.string().nullable(),
  transfer_used: z.boolean(),
  transferred_from_campaign_id: uuidSchema.nullable(),
  transferred_to_campaign_id: uuidSchema.nullable(),
  transferred_at: z.string().nullable(),
  downtime_extended_hours: z.number().int().nonnegative(),
});

export type AdminFeaturedCampaignRow = z.infer<typeof adminFeaturedCampaignRowSchema>;

export const adminFeaturedTransferRowSchema = z.object({
  source_campaign_id: uuidSchema,
  destination_campaign_id: uuidSchema,
  source_listing_id: uuidSchema,
  source_listing_title: z.string().nullable(),
  destination_listing_id: uuidSchema,
  destination_listing_title: z.string().nullable(),
  transferred_at: z.string(),
  ends_at: z.string().nullable(),
});

export const adminFeaturedExtensionRowSchema = z.object({
  id: uuidSchema,
  campaign_id: uuidSchema,
  listing_id: uuidSchema,
  added_hours: z.number().int().positive(),
  reason: z.string(),
  actor: uuidSchema,
  created_at: z.string(),
});

export const adminFeaturedSellerSummarySchema = z.object({
  seller_public_id: uuidSchema,
  runtime_enabled: z.boolean().default(false),
  account_type: z.enum(['individual', 'business']),
  account_status: z.enum(['active', 'hidden', 'suspended']),
  available_3d: z.number().int().nonnegative(),
  available_7d: z.number().int().nonnegative(),
  future_3d: z.number().int().nonnegative().optional().default(0),
  future_7d: z.number().int().nonnegative().optional().default(0),
  running_count: z.number().int().nonnegative().optional(),
  paused_count: z.number().int().nonnegative().optional(),
  credits: z.array(adminFeaturedCreditRowSchema),
  campaigns: z.array(adminFeaturedCampaignRowSchema),
  transfers: z.array(adminFeaturedTransferRowSchema),
  extensions: z.array(adminFeaturedExtensionRowSchema),
});

export type AdminFeaturedSellerSummary = z.infer<typeof adminFeaturedSellerSummarySchema>;

export type FeaturedCreditActionError =
  | 'session'
  | 'invalid'
  | 'notEligible'
  | 'profileNotReady'
  | 'creditUnavailable'
  | 'creditNotYetActive'
  | 'creditExpired'
  | 'alreadyFeatured'
  | 'insufficientInventory'
  | 'transferExpired'
  | 'transferUsed'
  | 'conflict'
  | 'unavailable';

export function mapFeaturedRpcError(error: { code?: string; message?: string } | null): FeaturedCreditActionError {
  if (!error) return 'unavailable';
  const msg = (error.message ?? '').toLowerCase();
  if (error.code === '42501') return 'notEligible';
  if (error.code === '22023') return 'invalid';
  if (msg.includes('public profile') || msg.includes('whatsapp')) return 'profileNotReady';
  if (msg.includes('credit not yet active')) return 'creditNotYetActive';
  if (msg.includes('credit expired')) return 'creditExpired';
  if (msg.includes('credit unavailable')) return 'creditUnavailable';
  if (msg.includes('already featured')) return 'alreadyFeatured';
  if (msg.includes('insufficient inventory')) return 'insufficientInventory';
  if (msg.includes('transfer deadline expired')) return 'transferExpired';
  if (msg.includes('not transferable')) return 'transferUsed';
  if (error.code === 'PT409') return 'conflict';
  return 'unavailable';
}

export function getAvailableCredits(
  credits: readonly SellerFeaturedCredit[],
  durationHours?: 72 | 168,
): SellerFeaturedCredit[] {
  return credits.filter(
    (credit) =>
      credit.status === 'available' &&
      (durationHours === undefined || credit.duration_hours === durationHours),
  );
}

export function getCreditSourceTranslationKey(
  source: FeaturedCampaignSource,
):
  | 'sourceAdminPilot'
  | 'sourceSubscriptionStarter'
  | 'sourceSubscriptionPro'
  | 'sourceStandalone'
  | 'sourceComplimentary'
  | 'sourceReplacement'
  | 'sourceRewardBoost' {
  switch (source) {
    case 'subscription_starter':
      return 'sourceSubscriptionStarter';
    case 'subscription_pro':
      return 'sourceSubscriptionPro';
    case 'standalone':
      return 'sourceStandalone';
    case 'complimentary':
      return 'sourceComplimentary';
    case 'replacement':
      return 'sourceReplacement';
    case 'reward_boost':
      return 'sourceRewardBoost';
    case 'admin_pilot':
    default:
      return 'sourceAdminPilot';
  }
}

export function getNearestCreditExpiry(
  credits: readonly SellerFeaturedCredit[],
): string | null {
  let nearest: string | null = null;
  let nearestMs = Number.POSITIVE_INFINITY;
  for (const credit of credits) {
    if (credit.status !== 'available' || !credit.expires_at) continue;
    const ms = Date.parse(credit.expires_at);
    if (!Number.isNaN(ms) && ms < nearestMs) {
      nearestMs = ms;
      nearest = credit.expires_at;
    }
  }
  return nearest;
}
