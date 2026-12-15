import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adminFeaturedStateSchema,
  formatIdentityBrand,
  ownerFeaturedBoostSchema,
  resolveFeaturedStatusKey,
  splitDurationMinutes,
} from '@/features/admin/featured-state';
import { getActivityActionTranslationKey } from '@/features/admin/validation';

const LISTING_ID = '11111111-1111-4111-8111-111111111111';
const CAMPAIGN_ID = '22222222-2222-4222-8222-222222222222';
const ISO = '2026-12-16T12:00:00Z';

test('splitDurationMinutes converts minutes to days, hours and minutes safely', () => {
  assert.deepEqual(splitDurationMinutes(0), { days: 0, hours: 0, minutes: 0 });
  assert.deepEqual(splitDurationMinutes(-15), { days: 0, hours: 0, minutes: 0 });
  assert.deepEqual(splitDurationMinutes(65), { days: 0, hours: 1, minutes: 5 });
  assert.deepEqual(splitDurationMinutes(4320), { days: 3, hours: 0, minutes: 0 });
  assert.deepEqual(splitDurationMinutes(10080), { days: 7, hours: 0, minutes: 0 });
  assert.deepEqual(splitDurationMinutes(1505), { days: 1, hours: 1, minutes: 5 });
});

test('formatIdentityBrand resolves curated, custom and missing brands', () => {
  assert.equal(
    formatIdentityBrand({ category: 'rackets', brand_slug: 'bullpadel', brand_custom: null, model: 'Vertex' }),
    'bullpadel',
  );
  assert.equal(
    formatIdentityBrand({ category: 'rackets', brand_slug: 'other', brand_custom: 'Local Brand', model: 'X1' }),
    'Local Brand',
  );
  assert.equal(
    formatIdentityBrand({ category: 'accessories', brand_slug: null, brand_custom: null, model: null }),
    '—',
  );
});

test('resolveFeaturedStatusKey covers every required Seller My Ads state', () => {
  assert.equal(resolveFeaturedStatusKey({ state: 'running' }), 'statusRunning');
  assert.equal(
    resolveFeaturedStatusKey({ state: 'paused_platform', pause_reason: 'pending_review' }),
    'statusPausedPending',
  );
  assert.equal(
    resolveFeaturedStatusKey({ state: 'paused_platform', pause_reason: 'insufficient_inventory' }),
    'statusPausedInventory',
  );
  assert.equal(
    resolveFeaturedStatusKey({ state: 'paused_seller', pause_reason: 'rejected', protected: true }),
    'statusPausedRejected',
  );
  assert.equal(
    resolveFeaturedStatusKey({ state: 'paused_seller', pause_reason: 'draft', protected: true }),
    'statusPausedDraftArchived',
  );
  assert.equal(
    resolveFeaturedStatusKey({ state: 'paused_seller', pause_reason: 'archived', protected: true }),
    'statusPausedDraftArchived',
  );
  assert.equal(
    resolveFeaturedStatusKey({ state: 'paused_seller', pause_reason: 'reserved', protected: true }),
    'statusPausedReserved',
  );
  assert.equal(
    resolveFeaturedStatusKey({ state: 'paused_seller', pause_reason: 'profile_private', protected: true }),
    'statusPausedProfilePrivate',
  );
  assert.equal(
    resolveFeaturedStatusKey({ state: 'paused_seller', pause_reason: 'contact_disabled', protected: true }),
    'statusPausedContactUnavailable',
  );
  assert.equal(
    resolveFeaturedStatusKey({ state: 'paused_seller', pause_reason: 'contact_unavailable', protected: true }),
    'statusPausedContactUnavailable',
  );
  assert.equal(
    resolveFeaturedStatusKey({
      state: 'paused_seller',
      pause_reason: 'identity_change_unconfirmed',
      protected: true,
    }),
    'statusPausedIdentityUnconfirmed',
  );
  assert.equal(
    resolveFeaturedStatusKey({
      state: 'paused_seller',
      pause_reason: 'archived',
      pause_exhausted: true,
      protected: false,
    }),
    'statusPauseExhausted',
  );
  assert.equal(
    resolveFeaturedStatusKey({ state: 'closed', close_reason: 'expired' }),
    'statusExpired',
  );
  assert.equal(
    resolveFeaturedStatusKey({ state: 'closed', close_reason: 'revoked' }),
    'statusCancelled',
  );
  assert.equal(
    resolveFeaturedStatusKey({ state: 'closed', close_reason: 'identity_replaced' }),
    'statusCancelled',
  );
  assert.equal(
    resolveFeaturedStatusKey({ state: 'closed', close_reason: 'sold' }),
    null,
  );
  assert.equal(
    resolveFeaturedStatusKey({ state: 'closed', close_reason: 'traded' }),
    null,
  );
});

test('adminFeaturedStateSchema parses full lifecycle payload including inventory and identity change', () => {
  const parsed = adminFeaturedStateSchema.safeParse({
    interval: 10,
    revision: 2,
    campaign: CAMPAIGN_ID,
    state: 'paused_platform',
    pause_reason: 'pending_review',
    close_reason: null,
    ends_at: null,
    pause_until: null,
    closed_at: null,
    protected: true,
    pause_exhausted: false,
    remaining_minutes: 4320,
    pause_remaining_minutes: 10080,
    shared: true,
    other_running_count: 1,
    inventory: {
      homepage_count: 14,
      category_count: 2,
      homepage_eligible: true,
      category_eligible: false,
      homepage_only: true,
      eligible: true,
    },
    identity_change: {
      changed: true,
      previous: { category: 'rackets', brand_slug: 'head', brand_custom: null, model: 'Delta Pro' },
      proposed: { category: 'shoes', brand_slug: 'asics', brand_custom: null, model: 'Gel Resolution' },
    },
  });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.inventory?.homepage_only, true);
    assert.equal(parsed.data.identity_change?.proposed.category, 'shoes');
  }
});

test('ownerFeaturedBoostSchema accepts running, platform-paused and expired payloads', () => {
  for (const sample of [
    {
      id: LISTING_ID,
      state: 'paused_platform',
      pause_reason: 'pending_review',
      close_reason: null,
      ends_at: null,
      pause_until: null,
      closed_at: null,
      protected: true,
      pause_exhausted: false,
      minutes: 4320,
      remaining_minutes: 4320,
      pause_remaining_minutes: 10080,
    },
    {
      id: LISTING_ID,
      state: 'closed',
      pause_reason: null,
      close_reason: 'expired',
      ends_at: ISO,
      pause_until: null,
      closed_at: ISO,
      protected: false,
      pause_exhausted: false,
      minutes: 0,
      remaining_minutes: 0,
      pause_remaining_minutes: 0,
    },
  ]) {
    assert.equal(ownerFeaturedBoostSchema.safeParse(sample).success, true);
  }
});

test('admin audit action map includes Featured Ads lifecycle actions', () => {
  assert.equal(getActivityActionTranslationKey('featured.start'), 'featuredStarted');
  assert.equal(getActivityActionTranslationKey('featured.revoke'), 'featuredRevoked');
  assert.equal(getActivityActionTranslationKey('featured.identity_confirmed'), 'featuredIdentityConfirmed');
  assert.equal(getActivityActionTranslationKey('featured.identity_revoked'), 'featuredIdentityRevoked');
  assert.equal(getActivityActionTranslationKey('featured.interval'), 'featuredIntervalUpdated');
});
