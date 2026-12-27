import { z } from 'zod';
import {
  accountStatusSchema,
  accountTypeSchema,
  equipmentCategorySchema,
  offerTypeSchema,
  uuidSchema,
} from '@/lib/validation/shared';

export const REWARD_COSTS = {
  customAvatar: 500,
  boost72h: 1000,
} as const;

export const REWARD_EARN_AMOUNTS = {
  welcomeGrant: 250,
  weeklyShare: 50,
  ideaReward: 150,
} as const;

export const SHARE_ACTIONS = ['share_profile', 'copy_link', 'copy_qr'] as const;
export type ShareActionType = (typeof SHARE_ACTIONS)[number];

export const rewardEntryTypeSchema = z.enum([
  'welcome_grant',
  'weekly_share',
  'idea_reward',
  'redeem_custom_avatar',
  'redeem_boost_72h',
  'admin_adjustment',
]);
export type RewardEntryType = z.infer<typeof rewardEntryTypeSchema>;

export const rewardRedemptionItemSchema = z.object({
  id: uuidSchema,
  reward_type: z.enum(['custom_avatar', 'boost_72h']),
  points_spent: z.number().int().positive(),
  status: z.enum(['completed', 'active', 'paused', 'expired', 'closed']),
  close_reason: z.string().nullable().optional().default(null),
  listing_id: uuidSchema.nullable(),
  listing_title: z.string().nullable(),
  campaign_id: uuidSchema.nullable().optional().default(null),
  duration_hours: z.number().int().positive().nullable(),
  ends_at: z.string().nullable().optional().default(null),
  created_at: z.string(),
});
export type RewardRedemptionItem = z.infer<typeof rewardRedemptionItemSchema>;

export const rewardActivityItemSchema = z.object({
  id: uuidSchema,
  entry_type: rewardEntryTypeSchema,
  points_delta: z.number().int(),
  counts_toward_lifetime: z.boolean(),
  share_action: z.enum(SHARE_ACTIONS).nullable().optional().default(null),
  week_key: z.string().nullable().optional().default(null),
  idea_id: uuidSchema.nullable().optional().default(null),
  reason: z.string().nullable().optional().default(null),
  created_at: z.string(),
});
export type RewardActivityItem = z.infer<typeof rewardActivityItemSchema>;

export const eligibleBoostListingSchema = z.object({
  id: uuidSchema,
  title: z.string().nullable(),
  category: equipmentCategorySchema,
  offer_type: offerTypeSchema.nullable(),
  price_egp: z.number().int().nullable(),
});
export type EligibleBoostListing = z.infer<typeof eligibleBoostListingSchema>;

export const weeklyShareStatusSchema = z.object({
  collected_this_week: z.boolean(),
  collected_action: z.enum(SHARE_ACTIONS).nullable(),
  eligible: z.boolean(),
  ineligible_reason: z
    .enum(['profile_required', 'business_account', 'account_unavailable', 'profile_private', 'active_ad_required'])
    .nullable(),
  week_key: z.string(),
  next_reset_at: z.string(),
  allowance_points: z.number().int().positive().default(50),
  has_active_ad: z.boolean(),
});
export type WeeklyShareStatus = z.infer<typeof weeklyShareStatusSchema>;

export const rewardsDashboardSchema = z.object({
  has_profile: z.boolean(),
  username: z.string().optional(),
  public_id: uuidSchema.optional(),
  eligible_personal: z.boolean(),
  account_type: accountTypeSchema.nullable(),
  account_status: accountStatusSchema.nullable(),
  is_public: z.boolean(),
  public_contact_consent: z.boolean().optional().default(false),
  has_whatsapp: z.boolean().optional().default(false),
  spendable_balance: z.number().int().nonnegative(),
  lifetime_earned: z.number().int().nonnegative(),
  custom_avatar_unlocked: z.boolean(),
  can_upload_custom_avatar: z.boolean(),
  welcome_grant_enabled: z.boolean(),
  welcome_grant_points: z.number().int().nonnegative(),
  welcome_granted_now: z.boolean(),
  welcome_claimed: z.boolean().optional().default(false),
  welcome_eligible: z.boolean().optional().default(false),
  welcome_notice_dismissed: z.boolean(),
  featured_enabled: z.boolean(),
  featured_inventory_eligible: z.boolean(),
  weekly_share: weeklyShareStatusSchema,
  eligible_boost_listings: z.array(eligibleBoostListingSchema),
  redemptions: z.array(rewardRedemptionItemSchema),
  recent_activity: z.array(rewardActivityItemSchema),
});
export type RewardsDashboard = z.infer<typeof rewardsDashboardSchema>;

export const adminRewardLookupSchema = z.object({
  profile: z.object({
    public_id: uuidSchema,
    username: z.string(),
    display_name: z.string(),
    account_type: accountTypeSchema,
    account_status: accountStatusSchema,
    is_public: z.boolean(),
  }),
  spendable_balance: z.number().int().nonnegative(),
  lifetime_earned: z.number().int().nonnegative(),
  custom_avatar_unlocked: z.boolean(),
  activity: z.array(rewardActivityItemSchema),
  redemptions: z.array(rewardRedemptionItemSchema),
});
export type AdminRewardLookup = z.infer<typeof adminRewardLookupSchema>;

export const adminPendingAvatarItemSchema = z.object({
  media_id: uuidSchema,
  status: z.enum(['pending', 'approved', 'rejected', 'removed', 'superseded']),
  reason: z.string().nullable(),
  created_at: z.string(),
  reviewed_at: z.string().nullable(),
  seller_public_id: uuidSchema,
  username: z.string(),
  display_name: z.string(),
  account_type: accountTypeSchema,
  is_current: z.boolean(),
});
export type AdminPendingAvatarItem = z.infer<typeof adminPendingAvatarItemSchema>;

export const adminPendingAvatarsPageSchema = z.object({
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  items: z.array(adminPendingAvatarItemSchema),
});
export type AdminPendingAvatarsPage = z.infer<typeof adminPendingAvatarsPageSchema>;

export const welcomeGiftStateSchema = z.object({
  enabled: z.boolean(),
  points: z.number().int().nonnegative(),
  audience: z.enum(['none', 'guest', 'member', 'needs_profile', 'ineligible']),
  eligible: z.boolean(),
  claimed: z.boolean(),
  account_key: uuidSchema.nullable(),
});
export type WelcomeGiftState = z.infer<typeof welcomeGiftStateSchema>;

export const welcomeGiftClaimResponseSchema = z.object({
  ok: z.boolean(),
  status: z.enum(['claimed', 'already_claimed', 'disabled', 'profile_required', 'ineligible', 'personal_only']),
  awarded: z.boolean(),
  already_claimed: z.boolean(),
  points_awarded: z.number().int().nonnegative(),
  spendable_balance: z.number().int().nonnegative(),
  lifetime_earned: z.number().int().nonnegative(),
  ledger_entry: rewardActivityItemSchema.optional(),
});
export type WelcomeGiftClaimResponse = z.infer<typeof welcomeGiftClaimResponseSchema>;

export function parseWelcomeGiftState(raw: unknown): WelcomeGiftState | null {
  const parsed = welcomeGiftStateSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseWelcomeGiftClaimResponse(raw: unknown): WelcomeGiftClaimResponse | null {
  const parsed = welcomeGiftClaimResponseSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export const WELCOME_GIFT_DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const WELCOME_GIFT_REWARDS_SYNC_EVENT = 'raketna:rewards-balance-sync';

export function getWelcomeGiftDismissKey(
  audience: 'guest' | 'member',
  accountKey: string | null,
): string | null {
  if (audience === 'guest') return 'raketna:welcome-gift:dismissed:guest';
  if (!accountKey) return null;
  return `raketna:welcome-gift:dismissed:member:${accountKey}`;
}

export function isWelcomeGiftDismissed(
  storedValue: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!storedValue) return false;
  const parsed = Number(storedValue);
  if (!Number.isFinite(parsed) || parsed <= 0) return false;
  return nowMs - parsed < WELCOME_GIFT_DISMISS_TTL_MS;
}

export function parseRewardsDashboard(raw: unknown): RewardsDashboard | null {
  const parsed = rewardsDashboardSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseAdminRewardLookup(raw: unknown): AdminRewardLookup | null {
  if (raw === null || raw === undefined) return null;
  const parsed = adminRewardLookupSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseAdminPendingAvatars(raw: unknown): AdminPendingAvatarsPage | null {
  const parsed = adminPendingAvatarsPageSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export type RewardProgressTarget = {
  rewardKey: 'customAvatar' | 'boost72h';
  targetPoints: number;
  currentPoints: number;
  remainingPoints: number;
  percent: number;
  ready: boolean;
};

/**
 * Computes progress strictly toward the next available spendable reward
 * (500 pts Custom Profile Picture if still locked, otherwise 1,000 pts 72-hour Ad Boost).
 * Never models levels, tiers, or level thresholds.
 */
export function computeNextRewardProgress(
  spendableBalance: number,
  customAvatarUnlocked: boolean,
): RewardProgressTarget {
  const safeBalance = Math.max(0, Math.floor(spendableBalance));
  const rewardKey: 'customAvatar' | 'boost72h' = customAvatarUnlocked
    ? 'boost72h'
    : 'customAvatar';
  const targetPoints = customAvatarUnlocked
    ? REWARD_COSTS.boost72h
    : REWARD_COSTS.customAvatar;
  const remainingPoints = Math.max(0, targetPoints - safeBalance);
  const ready = safeBalance >= targetPoints;
  const percent = ready
    ? 100
    : Math.min(99, Math.floor((safeBalance / targetPoints) * 100));
  return {
    rewardKey,
    targetPoints,
    currentPoints: Math.min(safeBalance, targetPoints),
    remainingPoints,
    percent,
    ready,
  };
}

export function formatCairoDateTime(iso: string, locale: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', {
    timeZone: 'Africa/Cairo',
    numberingSystem: 'latn',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatCairoDateShort(iso: string, locale: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', {
    timeZone: 'Africa/Cairo',
    numberingSystem: 'latn',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatCairoWeekdayDate(iso: string, locale: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', {
    timeZone: 'Africa/Cairo',
    numberingSystem: 'latn',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  }).format(date);
}

export function mapRewardsRpcError(error: { code?: string; message?: string } | null | undefined): string {
  if (!error) return 'actionFailed';
  const msg = (error.message ?? '').toLowerCase();
  if (error.code === '42501') {
    if (msg.includes('personal')) return 'personalOnly';
    if (msg.includes('listing')) return 'listingUnavailable';
    return 'notAllowed';
  }
  if (error.code === '54000') return 'weeklyLimitReached';
  if (error.code === 'PT404') return 'notFound';
  if (error.code === 'PT409') {
    if (msg.includes('insufficient points') || msg.includes('insufficient balance')) return 'insufficientPoints';
    if (msg.includes('already featured')) return 'alreadyFeatured';
    if (msg.includes('already rewarded')) return 'alreadyRewarded';
    if (msg.includes('paused')) return 'featuredPaused';
    if (msg.includes('inventory')) return 'insufficientInventory';
    if (msg.includes('whatsapp') || msg.includes('public profile')) return 'profileNotReady';
    if (msg.includes('eligible')) return 'notEligible';
    return 'conflict';
  }
  if (error.code === '22023') return 'invalidInput';
  return 'actionFailed';
}

export function resolveAdminRewardErrorKey(code: string | undefined): string {
  switch (code) {
    case 'reasonRequired':
      return 'errReasonRequired';
    case 'alreadyRewarded':
      return 'errAlreadyRewarded';
    case 'conflict':
      return 'errConflict';
    case 'invalidInput':
      return 'errInvalidInput';
    case 'notAllowed':
      return 'errNotAllowed';
    case 'notEligible':
      return 'errNotEligible';
    case 'notFound':
      return 'errNotFound';
    case 'signinRequired':
      return 'errSigninRequired';
    case 'insufficientPoints':
      return 'errInsufficientPoints';
    case 'personalOnly':
      return 'errPersonalOnly';
    case 'alreadyFeatured':
      return 'errAlreadyFeatured';
    case 'profileNotReady':
      return 'errProfileNotReady';
    case 'insufficientInventory':
      return 'errInsufficientInventory';
    case 'featuredPaused':
      return 'errFeaturedPaused';
    default:
      return 'errGeneric';
  }
}

export function resolveAdminSuccessMessageKey(code: string | undefined): string {
  switch (code) {
    case 'publish':
      return 'adminModPublished';
    case 'decline':
      return 'adminModDeclined';
    case 'remove':
      return 'adminModRemoved';
    case 'ideaRewarded':
      return 'adminAwardedLabel';
    case 'pointsAdjusted':
      return 'adminPointsAdjusted';
    case 'pointsAdjustedReplay':
      return 'adminPointsAdjustedReplay';
    case 'settingUpdated':
      return 'adminWelcomeUpdated';
    case 'avatar_approve':
      return 'adminAvatarApproved';
    case 'avatar_reject':
      return 'adminAvatarRejected';
    case 'avatar_remove':
      return 'adminAvatarRemoved';
    default:
      return 'adminPointsAdjusted';
  }
}
