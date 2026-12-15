import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ownerFeaturedBoostSchema } from '@/features/admin/featured-state';
import { getActivityActionTranslationKey } from '@/features/admin/validation';
import {
  adminFeaturedSellerSummarySchema,
  getAvailableCredits,
  getCreditSourceTranslationKey,
  getNearestCreditExpiry,
  mapFeaturedRpcError,
  sellerFeaturedDashboardSchema,
  type SellerFeaturedCredit,
} from '@/features/featured/types';

const ID_1 = '11111111-1111-4111-8111-111111111111';
const ID_2 = '22222222-2222-4222-8222-222222222222';
const ID_3 = '33333333-3333-4333-8333-333333333333';
const ISO_NOW = '2026-12-16T12:00:00Z';
const ISO_LATER = '2026-12-31T23:59:59Z';
const ISO_SOONER = '2026-12-20T23:59:59Z';

test('sellerFeaturedDashboardSchema parses full Phase 2 payload including credits and transfers', () => {
  const parsed = sellerFeaturedDashboardSchema.safeParse({
    eligible_business: true,
    profile_ready: true,
    available_3d: 2,
    available_7d: 1,
    running_count: 1,
    paused_count: 0,
    credits: [
      {
        id: ID_1,
        source: 'subscription_pro',
        duration_hours: 168,
        status: 'available',
        entitlement_period: '2026-12',
        issued_at: ISO_NOW,
        expires_at: ISO_LATER,
        redeemed_at: null,
        redeemed_campaign_id: null,
      },
      {
        id: ID_2,
        source: 'standalone',
        duration_hours: 72,
        status: 'available',
        entitlement_period: null,
        issued_at: ISO_NOW,
        expires_at: null,
        redeemed_at: null,
        redeemed_campaign_id: null,
      },
    ],
    transfers: [
      {
        campaign_id: ID_3,
        listing_id: ID_1,
        listing_title: 'Bullpadel Vertex 04',
        listing_category: 'rackets',
        source: 'subscription_starter',
        duration_hours: 72,
        close_reason: 'sold',
        transfer_deadline: ISO_SOONER,
        remaining_minutes: 2880,
        pause_remaining_minutes: 10080,
      },
    ],
    campaigns: [
      {
        campaign_id: ID_2,
        listing_id: ID_2,
        listing_title: 'Head Speed Pro',
        listing_category: 'rackets',
        source: 'complimentary',
        duration_hours: 72,
        state: 'running',
        pause_reason: null,
        ends_at: ISO_SOONER,
        pause_until: null,
        remaining_minutes: 4000,
        pause_remaining_minutes: 10080,
        transfer_used: false,
      },
    ],
    inventory: {
      homepage_count: 18,
      homepage_eligible: true,
      category_counts: { rackets: 12, balls: 2, shoes: 2, accessories: 2 },
    },
  });
  assert.equal(parsed.success, true);
});

test('adminFeaturedSellerSummarySchema parses credits, campaigns, transfers and extensions', () => {
  const parsed = adminFeaturedSellerSummarySchema.safeParse({
    seller_public_id: ID_1,
    account_type: 'business',
    account_status: 'active',
    available_3d: 1,
    available_7d: 2,
    credits: [
      {
        id: ID_1,
        source: 'subscription_pro',
        duration_hours: 168,
        status: 'available',
        entitlement_period: '2026-12',
        period_slot: 'pro_7d_1',
        issued_at: ISO_NOW,
        issued_by: ID_2,
        issue_reason: 'Pilot Pro monthly grant',
        expires_at: ISO_LATER,
        redeemed_at: null,
        redeemed_campaign_id: null,
        revoked_at: null,
        revoke_reason: null,
      },
    ],
    campaigns: [],
    transfers: [],
    extensions: [
      {
        id: ID_3,
        campaign_id: ID_2,
        listing_id: ID_1,
        added_hours: 12,
        reason: 'Verified outage compensation',
        actor: ID_2,
        created_at: ISO_NOW,
      },
    ],
  });
  assert.equal(parsed.success, true);
});

test('ownerFeaturedBoostSchema parses Phase 2 transfer fields', () => {
  const parsed = ownerFeaturedBoostSchema.safeParse({
    id: ID_1,
    campaign_id: ID_2,
    source: 'standalone',
    state: 'closed',
    pause_reason: null,
    close_reason: 'sold',
    ends_at: ISO_NOW,
    pause_until: null,
    closed_at: ISO_NOW,
    protected: false,
    pause_exhausted: false,
    minutes: 2880,
    remaining_minutes: 2880,
    pause_remaining_minutes: 10080,
    transferable: true,
    transfer_deadline: ISO_SOONER,
    transfer_remaining_minutes: 2800,
    transfer_used: false,
    transferred_from_campaign_id: null,
    transferred_to_campaign_id: null,
  });
  assert.equal(parsed.success, true);
});

test('credit helpers filter available credits, pick nearest expiry, and map sources', () => {
  const credits: SellerFeaturedCredit[] = [
    {
      id: ID_1,
      source: 'subscription_pro',
      duration_hours: 168,
      status: 'available',
      entitlement_period: '2026-12',
      issued_at: ISO_NOW,
      expires_at: ISO_LATER,
      redeemed_at: null,
      redeemed_campaign_id: null,
    },
    {
      id: ID_2,
      source: 'subscription_starter',
      duration_hours: 72,
      status: 'available',
      entitlement_period: '2026-12',
      issued_at: ISO_NOW,
      expires_at: ISO_SOONER,
      redeemed_at: null,
      redeemed_campaign_id: null,
    },
    {
      id: ID_3,
      source: 'standalone',
      duration_hours: 72,
      status: 'future',
      entitlement_period: '2027-01',
      issued_at: ISO_NOW,
      valid_from: ISO_LATER,
      expires_at: ISO_LATER,
      redeemed_at: null,
      redeemed_campaign_id: null,
    },
  ];

  assert.equal(getAvailableCredits(credits).length, 2);
  assert.equal(getAvailableCredits(credits, 72).length, 1);
  assert.equal(getAvailableCredits(credits, 168).length, 1);
  assert.equal(getNearestCreditExpiry(credits), ISO_SOONER);
  assert.equal(getCreditSourceTranslationKey('subscription_starter'), 'sourceSubscriptionStarter');
  assert.equal(getCreditSourceTranslationKey('subscription_pro'), 'sourceSubscriptionPro');
  assert.equal(getCreditSourceTranslationKey('standalone'), 'sourceStandalone');
  assert.equal(getCreditSourceTranslationKey('complimentary'), 'sourceComplimentary');
  assert.equal(getCreditSourceTranslationKey('replacement'), 'sourceReplacement');
});

test('mapFeaturedRpcError maps Postgres and domain conflicts accurately', () => {
  assert.equal(mapFeaturedRpcError({ code: '42501', message: 'Forbidden' }), 'notEligible');
  assert.equal(mapFeaturedRpcError({ code: '22023', message: 'Invalid' }), 'invalid');
  assert.equal(mapFeaturedRpcError({ code: 'PT409', message: 'Credit not yet active' }), 'creditNotYetActive');
  assert.equal(mapFeaturedRpcError({ code: 'PT409', message: 'Credit expired' }), 'creditExpired');
  assert.equal(mapFeaturedRpcError({ code: 'PT409', message: 'Credit unavailable' }), 'creditUnavailable');
  assert.equal(mapFeaturedRpcError({ code: 'PT409', message: 'Already featured' }), 'alreadyFeatured');
  assert.equal(mapFeaturedRpcError({ code: 'PT409', message: 'Insufficient inventory' }), 'insufficientInventory');
  assert.equal(mapFeaturedRpcError({ code: 'PT409', message: 'Transfer deadline expired' }), 'transferExpired');
  assert.equal(mapFeaturedRpcError({ code: 'PT409', message: 'Campaign is not transferable' }), 'transferUsed');
  assert.equal(mapFeaturedRpcError({ code: 'PT409', message: 'WhatsApp contact required' }), 'profileNotReady');
  assert.equal(mapFeaturedRpcError({ code: 'PT409', message: 'Other conflict' }), 'conflict');
  assert.equal(mapFeaturedRpcError(null), 'unavailable');
});

test('admin audit action map includes all Phase 2 Featured credit and transfer actions', () => {
  assert.equal(getActivityActionTranslationKey('featured.redeem'), 'featuredRedeemed');
  assert.equal(getActivityActionTranslationKey('featured.transfer'), 'featuredTransferred');
  assert.equal(getActivityActionTranslationKey('featured.credit_grant'), 'featuredCreditGranted');
  assert.equal(getActivityActionTranslationKey('featured.credit_revoke'), 'featuredCreditRevoked');
  assert.equal(getActivityActionTranslationKey('featured.extend'), 'featuredExtended');
});

test('EN and AR featured translation namespaces have identical key trees', () => {
  const en = JSON.parse(readFileSync(join(process.cwd(), 'messages/en.json'), 'utf8'));
  const ar = JSON.parse(readFileSync(join(process.cwd(), 'messages/ar.json'), 'utf8'));

  function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
    const out: string[] = [];
    for (const [k, v] of Object.entries(obj)) {
      const path = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        out.push(...collectKeys(v as Record<string, unknown>, path));
      } else {
        out.push(path);
      }
    }
    return out.sort();
  }

  assert.deepEqual(collectKeys(en.featured), collectKeys(ar.featured));
  assert.deepEqual(collectKeys(en.admin.overview.actions), collectKeys(ar.admin.overview.actions));
});
