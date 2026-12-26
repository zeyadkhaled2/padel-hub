import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parsePublicCommunityIdeas,
  validateCommunityIdeaInput,
} from '@/features/community/types';
import {
  computeNextRewardProgress,
  mapRewardsRpcError,
  parseRewardsDashboard,
} from '@/features/rewards/types';

test('validateCommunityIdeaInput enforces 10-1000 trimmed character bounds', () => {
  assert.deepEqual(validateCommunityIdeaInput('   short  '), { ok: false, error: 'tooShort' });
  assert.deepEqual(validateCommunityIdeaInput('a'.repeat(1001)), { ok: false, error: 'tooLong' });
  assert.deepEqual(validateCommunityIdeaInput('  Add racket balance filters  '), {
    ok: true,
    body: 'Add racket balance filters',
  });
});

test('parsePublicCommunityIdeas strips unknown author/contact/consent fields', () => {
  const parsed = parsePublicCommunityIdeas({
    total: 1,
    page: 1,
    page_size: 20,
    items: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        body: 'Add court pickup filter in New Cairo',
        upvotes_count: 5,
        downvotes_count: 1,
        published_at: '2026-12-26T10:00:00.000Z',
        created_at: '2026-12-26T09:00:00.000Z',
        viewer_vote: 1,
        // Even if accidentally injected, Zod strips unknown private keys:
        author_user_id: 'secret-id',
        author_whatsapp_e164: '+201000000000',
        consent_whatsapp_contact: true,
      },
    ],
  });
  assert.ok(parsed);
  assert.equal(parsed.items.length, 1);
  const keys = Object.keys(parsed.items[0]);
  assert.equal(keys.includes('author_user_id'), false);
  assert.equal(keys.includes('author_whatsapp_e164'), false);
  assert.equal(keys.includes('consent_whatsapp_contact'), false);
});

test('computeNextRewardProgress targets 500-pt Custom Avatar first, then 1000-pt 72h Boost (no levels)', () => {
  assert.deepEqual(computeNextRewardProgress(0, false), {
    rewardKey: 'customAvatar',
    targetPoints: 500,
    currentPoints: 0,
    remainingPoints: 500,
    percent: 0,
    ready: false,
  });

  assert.deepEqual(computeNextRewardProgress(250, false), {
    rewardKey: 'customAvatar',
    targetPoints: 500,
    currentPoints: 250,
    remainingPoints: 250,
    percent: 50,
    ready: false,
  });

  assert.deepEqual(computeNextRewardProgress(500, false), {
    rewardKey: 'customAvatar',
    targetPoints: 500,
    currentPoints: 500,
    remainingPoints: 0,
    percent: 100,
    ready: true,
  });

  assert.deepEqual(computeNextRewardProgress(600, true), {
    rewardKey: 'boost72h',
    targetPoints: 1000,
    currentPoints: 600,
    remainingPoints: 400,
    percent: 60,
    ready: false,
  });

  assert.deepEqual(computeNextRewardProgress(1400, true), {
    rewardKey: 'boost72h',
    targetPoints: 1000,
    currentPoints: 1000,
    remainingPoints: 0,
    percent: 100,
    ready: true,
  });
});

test('parseRewardsDashboard preserves spendable vs lifetime separation and expired redemption history', () => {
  const parsed = parseRewardsDashboard({
    has_profile: true,
    username: 'omar_padel',
    public_id: '22222222-2222-4222-8222-222222222222',
    eligible_personal: true,
    account_type: 'individual',
    account_status: 'active',
    is_public: true,
    public_contact_consent: true,
    has_whatsapp: true,
    spendable_balance: 100,
    lifetime_earned: 1600,
    custom_avatar_unlocked: true,
    can_upload_custom_avatar: true,
    welcome_grant_enabled: false,
    welcome_grant_points: 250,
    welcome_granted_now: false,
    welcome_notice_dismissed: false,
    featured_enabled: true,
    featured_inventory_eligible: true,
    weekly_share: {
      collected_this_week: true,
      collected_action: 'copy_link',
      eligible: true,
      ineligible_reason: null,
      week_key: '2026-12-26',
      next_reset_at: '2027-01-01T22:00:00.000Z',
      allowance_points: 50,
      has_active_ad: true,
    },
    eligible_boost_listings: [],
    redemptions: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        reward_type: 'boost_72h',
        points_spent: 1000,
        status: 'expired',
        close_reason: 'expired',
        listing_id: '44444444-4444-4444-8444-444444444444',
        listing_title: 'Bullpadel Vertex 04',
        campaign_id: '55555555-5555-4555-8555-555555555555',
        duration_hours: 72,
        ends_at: '2026-12-20T12:00:00.000Z',
        created_at: '2026-12-17T12:00:00.000Z',
      },
    ],
    recent_activity: [],
  });
  assert.ok(parsed);
  assert.equal(parsed.spendable_balance, 100);
  assert.equal(parsed.lifetime_earned, 1600);
  assert.equal(parsed.redemptions[0]?.status, 'expired');
});

test('mapRewardsRpcError maps SQLSTATE codes cleanly', () => {
  assert.equal(mapRewardsRpcError({ code: '54000', message: 'Weekly limit' }), 'weeklyLimitReached');
  assert.equal(mapRewardsRpcError({ code: 'PT409', message: 'Insufficient points' }), 'insufficientPoints');
  assert.equal(mapRewardsRpcError({ code: 'PT409', message: 'Already featured' }), 'alreadyFeatured');
  assert.equal(mapRewardsRpcError({ code: '42501', message: 'Personal account required' }), 'personalOnly');
});

test('weighted 3:1 rotation ring gives exact 3:1 ratio and zero duplicate placements under contention', () => {
  function runRing(ads: { id: string; weight: number }[], slotCap: number, turns: number) {
    const n = ads.length;
    const tickets: { id: string; key: number }[] = [];
    ads.forEach((ad, adOrd) => {
      for (let k = 0; k < ad.weight; k++) {
        tickets.push({ id: ad.id, key: (k + (adOrd + 0.5) / n) / ad.weight });
      }
    });
    tickets.sort((a, b) => a.key - b.key || a.id.localeCompare(b.id));
    const ringSize = tickets.length;
    const counts = new Map<string, number>();

    for (let turn = 0; turn < turns; turn++) {
      const start = turn % ringSize;
      const bestDist = new Map<string, number>();
      tickets.forEach((t, ringPos) => {
        const dist = (ringPos - start + ringSize) % ringSize;
        const prev = bestDist.get(t.id);
        if (prev === undefined || dist < prev) bestDist.set(t.id, dist);
      });
      const winners = [...bestDist.entries()]
        .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
        .slice(0, slotCap)
        .map(([id]) => id);
      // Zero duplicate placements in any turn:
      assert.equal(new Set(winners).size, winners.length);
      for (const id of winners) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }

  // Case 1: 1 paid (w=3) + 3 reward (w=1), 1 slot across 6 turns -> Paid 3, each Reward 1.
  const c1 = runRing(
    [
      { id: 'P1', weight: 3 },
      { id: 'R1', weight: 1 },
      { id: 'R2', weight: 1 },
      { id: 'R3', weight: 1 },
    ],
    1,
    6,
  );
  assert.equal(c1.get('P1'), 3);
  assert.equal(c1.get('R1'), 1);
  assert.equal(c1.get('R2'), 1);
  assert.equal(c1.get('R3'), 1);

  // Case 2: 4 paid (w=3) + 4 reward (w=1), 3 slots across full 16-turn cycle -> Paid 9 each, Reward 3 each (3:1 exact!).
  const c2 = runRing(
    [
      { id: 'P1', weight: 3 },
      { id: 'P2', weight: 3 },
      { id: 'P3', weight: 3 },
      { id: 'P4', weight: 3 },
      { id: 'R1', weight: 1 },
      { id: 'R2', weight: 1 },
      { id: 'R3', weight: 1 },
      { id: 'R4', weight: 1 },
    ],
    3,
    16,
  );
  for (const p of ['P1', 'P2', 'P3', 'P4']) assert.equal(c2.get(p), 9);
  for (const r of ['R1', 'R2', 'R3', 'R4']) assert.equal(c2.get(r), 3);
});

test('EN and AR community/rewards messages have exact parity and exclude banned future features', () => {
  const en = JSON.parse(readFileSync('messages/en.json', 'utf8')) as Record<string, unknown>;
  const ar = JSON.parse(readFileSync('messages/ar.json', 'utf8')) as Record<string, unknown>;

  for (const ns of ['community', 'rewards'] as const) {
    const enKeys = Object.keys(en[ns] as Record<string, unknown>).sort();
    const arKeys = Object.keys(ar[ns] as Record<string, unknown>).sort();
    assert.deepEqual(enKeys, arKeys, `${ns} EN/AR key parity mismatch`);

    const blob = JSON.stringify(en[ns]) + JSON.stringify(ar[ns]);
    for (const banned of [
      'Saturday Challenge',
      'Token Pass',
      'Scout',
      'Level 1',
      'Level 2',
      'Level 3',
      'Level 4',
      'Level 5',
    ]) {
      assert.equal(
        blob.toLowerCase().includes(banned.toLowerCase()),
        false,
        `Banned future concept "${banned}" must not appear in live ${ns} copy`,
      );
    }
  }
});
