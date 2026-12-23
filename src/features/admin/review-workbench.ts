import type { SupabaseClient } from '@supabase/supabase-js';
import { inventoryHref, inventoryPageSchema, inventoryReturnHref, parseInventoryQuery, type InventoryQuery } from './inventory';
import type { ReviewDecisionState, ReviewSnapshot } from './types';
import { mapAdminDecisionRpcError, parseReviewDecision } from './validation';

function queueQuery(returnTo: string): InventoryQuery | null {
  const safeReturn = inventoryReturnHref(returnTo);
  const params = new URLSearchParams(safeReturn.split('?')[1] ?? '');
  const parsed = parseInventoryQuery(Object.fromEntries(params));
  if (!parsed.success) return null;
  return { ...parsed.data, status: 'pending', sort: 'pending', page: 1 };
}

export function isPendingReviewQueue(returnTo: string): boolean {
  return new URLSearchParams(inventoryReturnHref(returnTo).split('?')[1] ?? '').get('status') === 'pending';
}

function savedHref(destination: string): string {
  return `${destination}${destination.includes('?') ? '&' : '?'}done=1`;
}

/** Resolve the oldest remaining candidate in the same filtered queue, only after a successful write. */
async function completedReviewDestination(client: Pick<SupabaseClient, 'rpc'>, returnTo: string, reviewedId: string, advance: boolean): Promise<string> {
  const fallback = savedHref(inventoryReturnHref(returnTo));
  if (!advance) return fallback;
  const query = queueQuery(returnTo);
  if (!query) return fallback;
  const queue = inventoryHref(query);
  try {
    const result = await client.rpc('admin_listing_inventory', {
      p_query: query.q, p_status: query.status, p_category: query.category,
      p_account_type: query.account, p_governorate: query.governorate,
      p_sort: query.sort, p_page: query.page, p_seller_public_id: query.seller || null,
    });
    if (result.error) return fallback;
    const parsed = inventoryPageSchema.safeParse(result.data);
    if (!parsed.success) return fallback;
    const next = parsed.data.items.find(item => item.status === 'pending' && item.id !== reviewedId);
    if (!next) return savedHref(queue);
    const params = new URLSearchParams({ returnTo: queue, done: '1' });
    return `/admin/listings/${next.id}?${params}`;
  } catch {
    // A read failure must never suggest that the already committed mutation failed.
    return fallback;
  }
}

type ReviewOutcome = { state: ReviewDecisionState; destination?: never } | { destination: string; state?: never };

/** Keep the exact existing snapshot/version/manifest contract and mutation authorization. */
export async function persistReviewDecision(
  client: Pick<SupabaseClient, 'rpc'>,
  snapshot: ReviewSnapshot,
  form: FormData,
  returnTo: string,
  requireBoostDecision: boolean,
): Promise<ReviewOutcome> {
  const advance = form.get('advance') === '1';
  const parsed = parseReviewDecision(snapshot, form);
  if (!parsed.ok) return { state: { message: parsed.message, reason: parsed.reason, advance } };
  const rawBoostDecision = form.get('boostDecision');
  const boostDecision = rawBoostDecision === 'keep' || rawBoostDecision === 'revoke' ? rawBoostDecision : undefined;
  if (parsed.intent === 'approve' && requireBoostDecision && !boostDecision) {
    return { state: { message: 'boostDecisionRequired', reason: parsed.reason, advance } };
  }

  const baseArgs = {
    p_listing_id: snapshot.listing.id,
    p_expected_listing_version: snapshot.listing.version,
    p_expected_content_version: snapshot.listing.content_version,
    p_expected_profile_version: snapshot.profile.version,
    p_reviewed_manifest: snapshot.media_manifest,
  };
  const result = parsed.intent === 'approve'
    ? requireBoostDecision && boostDecision
      ? await client.rpc('admin_approve_listing_featured', { ...baseArgs, p_boost_decision: boostDecision })
      : await client.rpc('admin_approve_listing', baseArgs)
    : await client.rpc('admin_reject_listing', { ...baseArgs, p_reason: parsed.reason });

  if (result.error) {
    return { state: { message: mapAdminDecisionRpcError(result.error), reason: parsed.reason, boostDecision, advance } };
  }

  const destination = await completedReviewDestination(client, returnTo, snapshot.listing.id, advance);
  return { destination };
}
