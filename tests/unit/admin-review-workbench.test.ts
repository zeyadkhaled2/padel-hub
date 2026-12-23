import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ReviewSnapshot } from '../../src/features/admin/types';
import { persistReviewDecision, isPendingReviewQueue } from '../../src/features/admin/review-workbench';

const current = '11111111-1111-4111-8111-111111111111';
const next = '22222222-2222-4222-8222-222222222222';
const snapshot = { listing: { id: current, version: 9, content_version: 3 }, profile: { version: 4 }, media_manifest: [] } as unknown as ReviewSnapshot;
const queue = '/admin/listings?q=Vertex&status=pending&category=rackets&account=business&governorate=cairo&sort=pending&page=2';
const item = (id: string, status = 'pending') => ({
  id, status, category: 'rackets', title: 'Synthetic racket', offer_type: 'sale',
  price_egp: 1000, swap_preference: null, display_name: 'Seller', username: 'test',
  created_at: '2026-12-12', updated_at: '2026-12-12', submitted_at: '2026-12-12',
  public_visible: status === 'active', cover_media_id: null,
});
function form(intent: string, advance = true, reason = '') {
  const result = new FormData();
  result.set('intent', intent);
  result.set('reason', reason);
  if (advance) result.set('advance', '1');
  return result;
}
function stub(responses: unknown[]) {
  const calls: { name: string; args: unknown }[] = [];
  const rpc = async (name: string, args: unknown) => {
    calls.push({ name, args });
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return response;
  };
  return { client: { rpc } as unknown as Pick<SupabaseClient, 'rpc'>, calls };
}
const saved = { data: null, error: null };
const page = (items: ReturnType<typeof item>[]) => ({ error: null, data: { total: items.length, counts: null, items } });

test('approve advances to a fresh pending ad within the same filtered queue; snapshot contract unchanged', async () => {
  const { client, calls } = stub([saved, page([item(current), item('33333333-3333-4333-8333-333333333333', 'active'), item(next)])]);
  const outcome = await persistReviewDecision(client, snapshot, form('approve'), queue, false);
  assert.equal(calls[0].name, 'admin_approve_listing');
  assert.deepEqual(calls[0].args, { p_listing_id: current, p_expected_listing_version: 9, p_expected_content_version: 3, p_expected_profile_version: 4, p_reviewed_manifest: [] });
  assert.equal(calls[1].name, 'admin_listing_inventory');
  assert.deepEqual(calls[1].args, { p_query: 'Vertex', p_status: 'pending', p_category: 'rackets', p_account_type: 'business', p_governorate: 'cairo', p_sort: 'pending', p_page: 1, p_seller_public_id: null });
  assert.ok(outcome.destination);
  assert.ok(outcome.destination.startsWith('/admin/listings/' + next + '?'));
  const params = new URLSearchParams(outcome.destination.split('?')[1]);
  assert.equal(params.get('done'), '1');
  assert.equal(params.get('returnTo'), queue.replace('&page=2', ''));
});

test('reject advances only after saving its required reason', async () => {
  const { client, calls } = stub([saved, page([item(next)])]);
  const missing = await persistReviewDecision(client, snapshot, form('reject'), queue, false);
  assert.equal(missing.state?.message, 'reasonRequired');
  assert.equal(calls.length, 0);
  const outcome = await persistReviewDecision(client, snapshot, form('reject', true, 'Needs clearer photo'), queue, false);
  assert.equal(calls[0].name, 'admin_reject_listing');
  assert.equal((calls[0].args as {p_reason: string}).p_reason, 'Needs clearer photo');
  assert.ok(outcome.destination?.startsWith('/admin/listings/' + next + '?'));
});

test('stale, unauthorized, and failed writes keep the current review and never query the next queue', async () => {
  for (const code of ['40001', '42501', 'XX000']) {
    const { client, calls } = stub([{ data: null, error: { code, message: 'Failed' } }]);
    const outcome = await persistReviewDecision(client, snapshot, form('reject', true, 'Reason'), queue, false);
    assert.equal(calls.length, 1);
    assert.equal(outcome.destination, undefined);
    assert.equal(outcome.state?.reason, 'Reason');
    assert.equal(outcome.state?.advance, true);
    assert.ok(outcome.state?.message);
  }
});

test('empty queue returns to first filtered page with saved confirmation; failed read returns to queue without retrying write', async () => {
  for (const response of [page([]), { error: {code: '42501'}, data: null }, {error: null, data: { items: [{ id: 'unsafe' }] }}, new Error('network unavailable')]) {
    const { client, calls } = stub([saved, response]);
    const outcome = await persistReviewDecision(client, snapshot, form('approve'), queue, false);
    assert.equal(calls.length, 2);
    assert.ok(outcome.destination?.startsWith('/admin/listings?'));
    assert.ok(outcome.destination?.includes('done=1'));
    assert.equal(outcome.state, undefined);
  }
});

test('unchecking advance retains the original return path; featured identity still requires a decision', async () => {
  const { client, calls } = stub([saved]);
  const incomplete = await persistReviewDecision(client, snapshot, form('approve'), queue, true);
  assert.equal(incomplete.state?.message, 'boostDecisionRequired');
  assert.equal(calls.length, 0);
  const value = form('approve', false);
  value.set('boostDecision', 'keep');
  const result = await persistReviewDecision(client, snapshot, value, queue, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'admin_approve_listing_featured');
  assert.equal(result.destination, queue + '&done=1');
  assert.equal(isPendingReviewQueue(queue), true);
  assert.equal(isPendingReviewQueue('/admin/listings'), false);
  assert.equal(isPendingReviewQueue('https://evil.example?status=pending'), false);
});

