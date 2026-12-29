'use server';

import { revalidatePath } from 'next/cache';
import { verifiedClient } from '@/server/supabase/server';
import { mapRewardsRpcError } from '@/features/rewards/types';
import { validateCommunityIdeaInput } from './types';

export type SubmitIdeaActionState = {
  ok?: boolean;
  error?: string;
  submittedId?: string;
  published?: boolean;
};

export async function submitCommunityIdeaAction(
  _prev: SubmitIdeaActionState,
  formData: FormData,
): Promise<SubmitIdeaActionState> {
  const client = await verifiedClient();
  if (!client) return { ok: false, error: 'signinRequired' };

  const rawBody = String(formData.get('body') ?? '');
  const valid = validateCommunityIdeaInput(rawBody);
  if (!valid.ok) {
    return { ok: false, error: valid.error };
  }

  const consentWhatsapp = formData.get('consent_whatsapp_contact') === 'on';
  const consentSocial = formData.get('consent_social_credit') === 'on';

  const { data, error } = await client.rpc('submit_community_idea', {
    p_body: valid.body,
    p_consent_whatsapp_contact: consentWhatsapp,
    p_consent_social_credit: consentSocial,
  });

  if (error) {
    return { ok: false, error: mapRewardsRpcError(error) };
  }

  revalidatePath('/en/community');
  revalidatePath('/ar/community');
  const submittedId =
    data && typeof data === 'object' && 'id' in data && typeof (data as { id?: unknown }).id === 'string'
      ? (data as { id: string }).id
      : undefined;

  const published = !!data && typeof data === 'object' && 'status' in data && data.status === 'public';
  return { ok: true, submittedId, published };
}

export type VoteIdeaResult =
  | { ok: true; ideaId: string; viewerVote: -1 | 0 | 1; upvotes: number; downvotes: number }
  | { ok: false; error: string };

export async function voteCommunityIdeaAction(
  ideaId: string,
  vote: -1 | 0 | 1,
): Promise<VoteIdeaResult> {
  const client = await verifiedClient();
  if (!client) return { ok: false, error: 'signinRequired' };

  if (![-1, 0, 1].includes(vote)) return { ok: false, error: 'invalidInput' };

  const { data, error } = await client.rpc('vote_community_idea', {
    p_idea_id: ideaId,
    p_vote: vote,
  });

  if (error || !data || typeof data !== 'object') {
    return { ok: false, error: mapRewardsRpcError(error) };
  }

  const record = data as Record<string, unknown>;
  return {
    ok: true,
    ideaId,
    viewerVote: (Number(record.viewer_vote) || 0) as -1 | 0 | 1,
    upvotes: Number(record.upvotes_count) || 0,
    downvotes: Number(record.downvotes_count) || 0,
  };
}

export type ModerateIdeaState = {
  ok?: boolean;
  error?: string;
  decision?: string;
};

export async function moderateCommunityIdeaAction(
  _prev: ModerateIdeaState,
  formData: FormData,
): Promise<ModerateIdeaState> {
  const client = await verifiedClient();
  if (!client) return { ok: false, error: 'signinRequired' };

  const ideaId = String(formData.get('idea_id') ?? '').trim();
  const decision = String(formData.get('decision') ?? '').trim();
  const note = String(formData.get('note') ?? '').trim();

  if (!ideaId || !['publish', 'decline', 'remove'].includes(decision)) {
    return { ok: false, error: 'invalidInput' };
  }
  if (decision === 'remove' && note.length < 3) {
    return { ok: false, error: 'reasonRequired' };
  }

  const { error } = await client.rpc('admin_moderate_community_idea', {
    p_idea_id: ideaId,
    p_decision: decision,
    p_note: note || null,
  });

  if (error) {
    return { ok: false, error: mapRewardsRpcError(error) };
  }

  revalidatePath('/en/admin/community');
  revalidatePath('/ar/admin/community');
  revalidatePath('/en/community');
  revalidatePath('/ar/community');
  return { ok: true, decision };
}
