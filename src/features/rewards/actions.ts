'use server';

import { revalidatePath } from 'next/cache';
import { verifiedClient } from '@/server/supabase/server';
import {
  mapRewardsRpcError,
  parseWelcomeGiftClaimResponse,
  SHARE_ACTIONS,
  type RewardActivityItem,
  type ShareActionType,
} from './types';

function revalidateRewardsPaths() {
  revalidatePath('/en/community');
  revalidatePath('/ar/community');
  revalidatePath('/en/account');
  revalidatePath('/ar/account');
}

export type ClaimWelcomeGiftActionResult =
  | {
      ok: true;
      status: 'claimed' | 'already_claimed';
      awarded: boolean;
      alreadyClaimed: boolean;
      pointsAwarded: number;
      spendableBalance: number;
      lifetimeEarned: number;
      ledgerEntry?: RewardActivityItem;
    }
  | {
      ok: false;
      status: 'disabled' | 'profile_required' | 'ineligible' | 'personal_only' | 'error';
      error: string;
    };

export async function claimWelcomeGiftAction(): Promise<ClaimWelcomeGiftActionResult> {
  const client = await verifiedClient();
  if (!client) {
    return { ok: false, status: 'error', error: 'signinRequired' };
  }

  const { data, error } = await client.rpc('claim_welcome_gift');
  if (error) {
    return { ok: false, status: 'error', error: mapRewardsRpcError(error) };
  }

  const parsed = parseWelcomeGiftClaimResponse(data);
  if (!parsed) {
    return { ok: false, status: 'error', error: 'actionFailed' };
  }

  if (!parsed.ok) {
    if (parsed.status === 'disabled') {
      revalidatePath('/en');
      revalidatePath('/ar');
      revalidateRewardsPaths();
      return { ok: false, status: 'disabled', error: 'welcomeGiftDisabled' };
    }
    return {
      ok: false,
      status: parsed.status === 'claimed' || parsed.status === 'already_claimed' ? 'error' : parsed.status,
      error:
        parsed.status === 'personal_only'
          ? 'personalOnly'
          : parsed.status === 'profile_required'
            ? 'profileNotReady'
            : 'notEligible',
    };
  }

  revalidatePath('/en');
  revalidatePath('/ar');
  revalidateRewardsPaths();

  return {
    ok: true,
    status: parsed.already_claimed ? 'already_claimed' : 'claimed',
    awarded: parsed.awarded,
    alreadyClaimed: parsed.already_claimed,
    pointsAwarded: parsed.points_awarded,
    spendableBalance: parsed.spendable_balance,
    lifetimeEarned: parsed.lifetime_earned,
    ledgerEntry: parsed.ledger_entry,
  };
}

export async function dismissRewardsWelcomeAction(): Promise<{ ok: boolean }> {
  const client = await verifiedClient();
  if (!client) return { ok: false };
  const { error } = await client.rpc('dismiss_rewards_welcome_notice');
  if (error) return { ok: false };
  revalidateRewardsPaths();
  return { ok: true };
}

export type ClaimWeeklyShareResult =
  | {
      ok: true;
      awarded: boolean;
      pointsAwarded: number;
      alreadyCollected: boolean;
      eligible: boolean;
      ineligibleReason: string | null;
      spendableBalance: number;
      lifetimeEarned: number;
      nextResetAt: string;
    }
  | { ok: false; error: string };

export async function claimWeeklyShareRewardAction(
  action: ShareActionType,
): Promise<ClaimWeeklyShareResult> {
  if (!SHARE_ACTIONS.includes(action)) return { ok: false, error: 'invalidInput' };

  const client = await verifiedClient();
  if (!client) return { ok: false, error: 'signinRequired' };

  const { data, error } = await client.rpc('claim_weekly_share_reward', {
    p_action: action,
  });
  if (error || !data || typeof data !== 'object') {
    return { ok: false, error: mapRewardsRpcError(error) };
  }

  const r = data as Record<string, unknown>;
  if (r.awarded) {
    revalidateRewardsPaths();
  }
  return {
    ok: true,
    awarded: Boolean(r.awarded),
    pointsAwarded: Number(r.points_awarded) || 0,
    alreadyCollected: Boolean(r.already_collected),
    eligible: Boolean(r.eligible),
    ineligibleReason: typeof r.ineligible_reason === 'string' ? r.ineligible_reason : null,
    spendableBalance: Number(r.spendable_balance) || 0,
    lifetimeEarned: Number(r.lifetime_earned) || 0,
    nextResetAt: typeof r.next_reset_at === 'string' ? r.next_reset_at : '',
  };
}

export type RedeemActionState = {
  ok?: boolean;
  error?: string;
  alreadyUnlocked?: boolean;
  pointsSpent?: number;
  spendableBalance?: number;
};

export async function unlockCustomAvatarAction(
  _prev: RedeemActionState,
  formData: FormData,
): Promise<RedeemActionState> {
  const client = await verifiedClient();
  if (!client) return { ok: false, error: 'signinRequired' };

  const idempotencyKey = String(formData.get('idempotency_key') ?? '').trim() || null;
  const { data, error } = await client.rpc('unlock_custom_avatar', {
    p_idempotency_key: idempotencyKey,
  });

  if (error || !data || typeof data !== 'object') {
    return { ok: false, error: mapRewardsRpcError(error) };
  }

  const r = data as Record<string, unknown>;
  revalidateRewardsPaths();
  return {
    ok: true,
    alreadyUnlocked: Boolean(r.already_unlocked),
    pointsSpent: Number(r.points_spent) || 0,
    spendableBalance:
      typeof r.spendable_balance === 'number' ? r.spendable_balance : undefined,
  };
}

export async function redeemRewardBoostAction(
  _prev: RedeemActionState,
  formData: FormData,
): Promise<RedeemActionState> {
  const client = await verifiedClient();
  if (!client) return { ok: false, error: 'signinRequired' };

  const listingId = String(formData.get('listing_id') ?? '').trim();
  const idempotencyKey = String(formData.get('idempotency_key') ?? '').trim();
  if (!listingId || idempotencyKey.length < 8) {
    return { ok: false, error: 'invalidInput' };
  }

  const { data, error } = await client.rpc('redeem_reward_boost', {
    p_listing_id: listingId,
    p_idempotency_key: idempotencyKey,
  });

  if (error || !data || typeof data !== 'object') {
    return { ok: false, error: mapRewardsRpcError(error) };
  }

  const r = data as Record<string, unknown>;
  revalidateRewardsPaths();
  revalidatePath('/en');
  revalidatePath('/ar');
  revalidatePath('/en/account/listings');
  revalidatePath('/ar/account/listings');
  return {
    ok: true,
    pointsSpent: Number(r.points_spent) || 1000,
    spendableBalance:
      typeof r.spendable_balance === 'number' ? r.spendable_balance : undefined,
  };
}

export type AdminRewardActionState = {
  ok?: boolean;
  error?: string;
  message?: string;
  idempotencyKey?: string;
  idempotentReplay?: boolean;
  spendableBalance?: number;
  lifetimeEarned?: number;
};

export async function awardIdeaRewardAction(
  _prev: AdminRewardActionState,
  formData: FormData,
): Promise<AdminRewardActionState> {
  const client = await verifiedClient();
  if (!client) return { ok: false, error: 'signinRequired' };

  const ideaId = String(formData.get('idea_id') ?? '').trim();
  const reason = String(formData.get('reason') ?? '').trim() || null;
  if (!ideaId) return { ok: false, error: 'invalidInput' };

  const { error } = await client.rpc('admin_award_idea_reward', {
    p_idea_id: ideaId,
    p_reason: reason,
  });
  if (error) return { ok: false, error: mapRewardsRpcError(error) };

  revalidatePath('/en/admin/community');
  revalidatePath('/ar/admin/community');
  revalidateRewardsPaths();
  return { ok: true, message: 'ideaRewarded' };
}

export async function adjustRewardPointsAction(
  _prev: AdminRewardActionState,
  formData: FormData,
): Promise<AdminRewardActionState> {
  const client = await verifiedClient();
  const idempotencyKey = String(formData.get('idempotency_key') ?? '').trim();
  if (!client) return { ok: false, error: 'signinRequired', idempotencyKey };

  const sellerPublicId = String(formData.get('seller_public_id') ?? '').trim();
  const delta = Number(formData.get('delta'));
  const reason = String(formData.get('reason') ?? '').trim();

  if (
    !sellerPublicId ||
    !Number.isInteger(delta) ||
    delta === 0 ||
    reason.length < 5 ||
    reason.length > 500 ||
    idempotencyKey.length < 8 ||
    idempotencyKey.length > 128
  ) {
    return { ok: false, error: 'invalidInput', idempotencyKey };
  }

  const { data, error } = await client.rpc('admin_adjust_reward_points', {
    p_seller_public_id: sellerPublicId,
    p_delta: delta,
    p_reason: reason,
    p_idempotency_key: idempotencyKey,
  });
  if (error) return { ok: false, error: mapRewardsRpcError(error), idempotencyKey };

  const r = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const idempotentReplay = Boolean(r.idempotent_replay);
  const spendableBalance =
    typeof r.spendable_balance === 'number' ? r.spendable_balance : undefined;
  const lifetimeEarned =
    typeof r.lifetime_earned === 'number' ? r.lifetime_earned : undefined;

  revalidatePath('/en/admin/community');
  revalidatePath('/ar/admin/community');
  revalidateRewardsPaths();
  return {
    ok: true,
    message: idempotentReplay ? 'pointsAdjustedReplay' : 'pointsAdjusted',
    idempotencyKey,
    idempotentReplay,
    spendableBalance,
    lifetimeEarned,
  };
}

export async function toggleWelcomeGrantAction(
  _prev: AdminRewardActionState,
  formData: FormData,
): Promise<AdminRewardActionState> {
  const client = await verifiedClient();
  if (!client) return { ok: false, error: 'signinRequired' };

  const enabled = formData.get('enabled') === 'true';
  const reason = String(formData.get('reason') ?? '').trim();
  if (reason.length < 3) return { ok: false, error: 'reasonRequired' };

  const { error } = await client.rpc('admin_set_rewards_welcome_grant', {
    p_enabled: enabled,
    p_reason: reason,
  });
  if (error) return { ok: false, error: mapRewardsRpcError(error) };

  revalidatePath('/en');
  revalidatePath('/ar');
  revalidatePath('/en/admin/community');
  revalidatePath('/ar/admin/community');
  revalidateRewardsPaths();
  return { ok: true, message: 'settingUpdated' };
}

export async function moderateAvatarAction(
  _prev: AdminRewardActionState,
  formData: FormData,
): Promise<AdminRewardActionState> {
  const client = await verifiedClient();
  if (!client) return { ok: false, error: 'signinRequired' };

  const mediaId = String(formData.get('media_id') ?? '').trim();
  const decision = String(formData.get('decision') ?? '').trim();
  const reason = String(formData.get('reason') ?? '').trim() || null;

  if (!mediaId || !['approve', 'reject', 'remove'].includes(decision)) {
    return { ok: false, error: 'invalidInput' };
  }
  if ((decision === 'reject' || decision === 'remove') && (!reason || reason.length < 3)) {
    return { ok: false, error: 'reasonRequired' };
  }

  const { error } = await client.rpc('admin_moderate_avatar', {
    p_media_id: mediaId,
    p_decision: decision,
    p_reason: reason,
  });
  if (error) return { ok: false, error: mapRewardsRpcError(error) };

  revalidatePath('/en/admin/community');
  revalidatePath('/ar/admin/community');
  revalidateRewardsPaths();
  return { ok: true, message: `avatar_${decision}` };
}
