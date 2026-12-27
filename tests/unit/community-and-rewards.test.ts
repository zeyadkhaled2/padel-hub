import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyOptimisticVote,
  parsePublicCommunityIdeas,
  validateCommunityIdeaInput,
} from '@/features/community/types';
import {
  computeNextRewardProgress,
  formatCairoWeekdayDate,
  getWelcomeGiftDismissKey,
  isWelcomeGiftDismissed,
  mapRewardsRpcError,
  parseRewardsDashboard,
  parseWelcomeGiftClaimResponse,
  parseWelcomeGiftState,
  resolveAdminRewardErrorKey,
  resolveAdminSuccessMessageKey,
  WELCOME_GIFT_DISMISS_TTL_MS,
} from '@/features/rewards/types';
import {
  isWelcomeGiftIntent,
  parseAuthBannerNotice,
} from '@/features/auth/validation';
import {
  ownerFeaturedBoostSchema,
  resolveFeaturedStatusKey,
} from '@/features/admin/featured-state';
import {
  getCreditSourceTranslationKey,
} from '@/features/featured/types';
import {
  hasProfileDetailsDiff,
  parseProfileBundle,
} from '@/features/profile/validation';

test('validateCommunityIdeaInput enforces 10-1000 trimmed character bounds', () => {
  assert.deepEqual(validateCommunityIdeaInput('   short  '), { ok: false, error: 'tooShort' });
  assert.deepEqual(validateCommunityIdeaInput('a'.repeat(1001)), { ok: false, error: 'tooLong' });
  assert.deepEqual(validateCommunityIdeaInput('  Add racket balance filters  '), {
    ok: true,
    body: 'Add racket balance filters',
  });
});

test('applyOptimisticVote toggles, switches, and clamps vote counts immediately', () => {
  const base = { id: 'idea-1', viewer_vote: 0 as -1 | 0 | 1, upvotes_count: 3, downvotes_count: 1 };

  // Neutral -> Upvote
  const up = applyOptimisticVote(base, 1);
  assert.equal(up.nextVote, 1);
  assert.deepEqual(up.nextIdea, { id: 'idea-1', viewer_vote: 1, upvotes_count: 4, downvotes_count: 1 });

  // Upvote -> Switch to Downvote
  const switched = applyOptimisticVote(up.nextIdea, -1);
  assert.equal(switched.nextVote, -1);
  assert.deepEqual(switched.nextIdea, { id: 'idea-1', viewer_vote: -1, upvotes_count: 3, downvotes_count: 2 });

  // Downvote -> Toggle off back to Neutral
  const cleared = applyOptimisticVote(switched.nextIdea, -1);
  assert.equal(cleared.nextVote, 0);
  assert.deepEqual(cleared.nextIdea, { id: 'idea-1', viewer_vote: 0, upvotes_count: 3, downvotes_count: 1 });

  // Clamps at 0 even if counts were already zero
  const zeroClamped = applyOptimisticVote(
    { id: 'idea-2', viewer_vote: 1 as const, upvotes_count: 0, downvotes_count: 0 },
    1,
  );
  assert.equal(zeroClamped.nextVote, 0);
  assert.equal(zeroClamped.nextIdea.upvotes_count, 0);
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

  assert.deepEqual(computeNextRewardProgress(498, false), {
    rewardKey: 'customAvatar',
    targetPoints: 500,
    currentPoints: 498,
    remainingPoints: 2,
    percent: 99,
    ready: false,
  });

  assert.deepEqual(computeNextRewardProgress(499, false), {
    rewardKey: 'customAvatar',
    targetPoints: 500,
    currentPoints: 499,
    remainingPoints: 1,
    percent: 99,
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

  assert.deepEqual(computeNextRewardProgress(995, true), {
    rewardKey: 'boost72h',
    targetPoints: 1000,
    currentPoints: 995,
    remainingPoints: 5,
    percent: 99,
    ready: false,
  });

  assert.deepEqual(computeNextRewardProgress(999, true), {
    rewardKey: 'boost72h',
    targetPoints: 1000,
    currentPoints: 999,
    remainingPoints: 1,
    percent: 99,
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

  for (const ns of ['community', 'rewards', 'featured', 'welcomeGift'] as const) {
    const enKeys = Object.keys(en[ns] as Record<string, unknown>).sort();
    const arKeys = Object.keys(ar[ns] as Record<string, unknown>).sort();
    assert.deepEqual(enKeys, arKeys, `${ns} EN/AR key parity mismatch`);

    if (ns === 'featured') continue;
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

test('H2: mixed my_featured_boosts payload parses both paid and reward_boost cleanly with localized source labels', () => {
  const enFeatured = (JSON.parse(readFileSync('messages/en.json', 'utf8')) as { featured: Record<string, unknown> }).featured;
  const arFeatured = (JSON.parse(readFileSync('messages/ar.json', 'utf8')) as { featured: Record<string, unknown> }).featured;

  const mixedPayload = [
    {
      id: '11111111-1111-4111-8111-111111111111',
      campaign_id: '22222222-2222-4222-8222-222222222222',
      source: 'standalone',
      state: 'running',
      pause_reason: null,
      close_reason: null,
      ends_at: '2026-12-30T12:00:00+00:00',
      pause_until: null,
      closed_at: null,
      protected: true,
      minutes: 4320,
      remaining_minutes: 4200,
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      campaign_id: '44444444-4444-4444-8444-444444444444',
      source: 'reward_boost',
      state: 'running',
      pause_reason: null,
      close_reason: null,
      ends_at: '2026-12-29T12:00:00+00:00',
      pause_until: null,
      closed_at: null,
      protected: true,
      minutes: 4320,
      remaining_minutes: 3900,
      transferable: false,
    },
    {
      id: '55555555-5555-4555-8555-555555555555',
      campaign_id: '66666666-6666-4666-8666-666666666666',
      source: 'reward_boost',
      state: 'closed',
      pause_reason: null,
      close_reason: 'expired',
      ends_at: '2026-12-20T12:00:00+00:00',
      pause_until: null,
      closed_at: '2026-12-20T12:00:00+00:00',
      protected: false,
      minutes: 0,
      remaining_minutes: 0,
      transferable: false,
    },
  ];

  const parsed = mixedPayload.map((row) => ownerFeaturedBoostSchema.parse(row));
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].source, 'standalone');
  assert.equal(parsed[1].source, 'reward_boost');
  assert.equal(resolveFeaturedStatusKey(parsed[0]), 'statusRunning');
  assert.equal(resolveFeaturedStatusKey(parsed[1]), 'statusRunning');
  assert.equal(resolveFeaturedStatusKey(parsed[2]), 'statusExpired');

  const paidSourceKey = getCreditSourceTranslationKey('standalone');
  const rewardSourceKey = getCreditSourceTranslationKey('reward_boost');
  assert.equal(paidSourceKey, 'sourceStandalone');
  assert.equal(rewardSourceKey, 'sourceRewardBoost');
  assert.equal(typeof enFeatured[rewardSourceKey], 'string');
  assert.equal(typeof arFeatured[rewardSourceKey], 'string');
});

test('L1: admin reward error and success resolvers always map to existing EN/AR keys', () => {
  const enRewards = (JSON.parse(readFileSync('messages/en.json', 'utf8')) as { rewards: Record<string, unknown> }).rewards;
  const arRewards = (JSON.parse(readFileSync('messages/ar.json', 'utf8')) as { rewards: Record<string, unknown> }).rewards;

  const errorCodes = [
    'reasonRequired',
    'alreadyRewarded',
    'conflict',
    'invalidInput',
    'notAllowed',
    'notEligible',
    'notFound',
    'signinRequired',
    'insufficientPoints',
    'personalOnly',
    'alreadyFeatured',
    'profileNotReady',
    'insufficientInventory',
    'featuredPaused',
    'totally_unknown_code',
    undefined,
  ];
  for (const code of errorCodes) {
    const key = resolveAdminRewardErrorKey(code);
    assert.equal(typeof enRewards[key], 'string', `Missing EN rewards key "${key}" for error "${String(code)}"`);
    assert.equal(typeof arRewards[key], 'string', `Missing AR rewards key "${key}" for error "${String(code)}"`);
  }
  assert.equal(resolveAdminRewardErrorKey('totally_unknown_code'), 'errGeneric');

  const successCodes = [
    'publish',
    'decline',
    'remove',
    'ideaRewarded',
    'pointsAdjusted',
    'pointsAdjustedReplay',
    'settingUpdated',
    'avatar_approve',
    'avatar_reject',
    'avatar_remove',
  ];
  for (const code of successCodes) {
    const key = resolveAdminSuccessMessageKey(code);
    assert.equal(typeof enRewards[key], 'string', `Missing EN rewards key "${key}" for success "${code}"`);
    assert.equal(typeof arRewards[key], 'string', `Missing AR rewards key "${key}" for success "${code}"`);
  }
});

test('H4+M1: profile bundle parses pending_avatar_media_id and detects clearing custom photo back to same preset', () => {
  const profile = parseProfileBundle({
    public_id: '11111111-1111-4111-8111-111111111111',
    username: 'player_one',
    display_name: 'Player One',
    governorate_slug: 'cairo',
    account_type: 'individual',
    bio: null,
    district_text: null,
    favorite_racket: null,
    avatar_preset: 'tariq',
    avatar_media_id: '22222222-2222-4222-8222-222222222222',
    pending_avatar_media_id: '33333333-3333-4333-8333-333333333333',
    avatar_moderation_status: 'pending',
    avatar_rejection_reason: null,
    custom_avatar_unlocked: true,
    can_upload_custom_avatar: true,
    likes_count: 0,
    is_public: true,
    account_status: 'active',
    version: 3,
    contact_version: 1,
    whatsapp_e164: '+201000000001',
    public_contact_consent: true,
    listing_limit: 5,
  });
  assert.ok(profile);
  assert.equal(profile.avatar_media_id, '22222222-2222-4222-8222-222222222222');
  assert.equal(profile.pending_avatar_media_id, '33333333-3333-4333-8333-333333333333');
  assert.equal(
    hasProfileDetailsDiff(profile, {
      display_name: profile.display_name,
      governorate_slug: profile.governorate_slug,
      account_type: profile.account_type,
      bio: profile.bio,
      district_text: profile.district_text,
      favorite_racket: profile.favorite_racket,
      avatar_preset: 'tariq',
      is_public: profile.is_public,
    }),
    true,
  );
});

test('formatCairoWeekdayDate formats Africa/Cairo Saturday reset date cleanly in EN and AR', () => {
  // 2027-01-01T22:00:00Z is Saturday, 2 Jan 2027 00:00:00 Africa/Cairo (UTC+2).
  const enDate = formatCairoWeekdayDate('2027-01-01T22:00:00.000Z', 'en');
  const arDate = formatCairoWeekdayDate('2027-01-01T22:00:00.000Z', 'ar');
  assert.match(enDate, /Saturday/i);
  assert.match(enDate, /2/);
  assert.match(enDate, /Jan/i);
  assert.ok(arDate.includes('السبت'));
  assert.ok(arDate.includes('2'));
  assert.ok(arDate.includes('يناير'));
});

test('Welcome Gift state and claim parsers handle all server outcomes safely', () => {
  assert.equal(parseWelcomeGiftState(null), null);

  const guest = parseWelcomeGiftState({
    enabled: true,
    points: 250,
    audience: 'guest',
    eligible: true,
    claimed: false,
    account_key: null,
  });
  assert.ok(guest);
  assert.equal(guest.audience, 'guest');
  assert.equal(guest.points, 250);
  assert.equal(guest.eligible, true);

  const member = parseWelcomeGiftState({
    enabled: true,
    points: 250,
    audience: 'member',
    eligible: true,
    claimed: false,
    account_key: '11111111-1111-4111-8111-111111111111',
  });
  assert.ok(member);
  assert.equal(member.audience, 'member');
  assert.equal(member.account_key, '11111111-1111-4111-8111-111111111111');

  const claimed = parseWelcomeGiftClaimResponse({
    ok: true,
    status: 'claimed',
    awarded: true,
    already_claimed: false,
    points_awarded: 250,
    spendable_balance: 400,
    lifetime_earned: 400,
    ledger_entry: {
      id: '22222222-2222-4222-8222-222222222222',
      entry_type: 'welcome_grant',
      points_delta: 250,
      counts_toward_lifetime: true,
      share_action: null,
      week_key: null,
      reason: 'Welcome gift claimed',
      created_at: '2026-12-27T12:00:00Z',
    },
  });
  assert.ok(claimed && claimed.ok && claimed.awarded);
  assert.equal(claimed.points_awarded, 250);
  assert.equal(claimed.ledger_entry?.entry_type, 'welcome_grant');

  const already = parseWelcomeGiftClaimResponse({
    ok: true,
    status: 'already_claimed',
    awarded: false,
    already_claimed: true,
    points_awarded: 0,
    spendable_balance: 400,
    lifetime_earned: 400,
  });
  assert.ok(already && already.already_claimed && !already.awarded);

  const disabled = parseWelcomeGiftClaimResponse({
    ok: false,
    status: 'disabled',
    awarded: false,
    already_claimed: false,
    points_awarded: 0,
    spendable_balance: 0,
    lifetime_earned: 0,
  });
  assert.ok(disabled && !disabled.ok && disabled.status === 'disabled');
});

test('Welcome Gift 7-day dismissal keys isolate guest vs member and expire cleanly', () => {
  const guestKey = getWelcomeGiftDismissKey('guest', null);
  const memberA = getWelcomeGiftDismissKey('member', '11111111-1111-4111-8111-111111111111');
  const memberB = getWelcomeGiftDismissKey('member', '22222222-2222-4222-8222-222222222222');
  assert.equal(guestKey, 'raketna:welcome-gift:dismissed:guest');
  assert.notEqual(guestKey, memberA);
  assert.notEqual(memberA, memberB);
  assert.equal(getWelcomeGiftDismissKey('member', null), null);

  const now = 1_800_000_000_000;
  assert.equal(isWelcomeGiftDismissed(null, now), false);
  assert.equal(isWelcomeGiftDismissed('not-a-timestamp', now), false);
  assert.equal(isWelcomeGiftDismissed(String(now - WELCOME_GIFT_DISMISS_TTL_MS + 1000), now), true);
  assert.equal(isWelcomeGiftDismissed(String(now - WELCOME_GIFT_DISMISS_TTL_MS), now), false);
});

test('Welcome Gift auth intent uses strict allowlist and contextual signup/signin notices', () => {
  assert.equal(isWelcomeGiftIntent('welcome'), true);
  assert.equal(isWelcomeGiftIntent('https://evil.example'), false);
  assert.equal(isWelcomeGiftIntent(''), false);

  assert.deepEqual(parseAuthBannerNotice({ gift: 'welcome' }, 'signup'), {
    kind: 'status',
    message: 'welcomeGiftSignUpNotice',
  });
  assert.deepEqual(parseAuthBannerNotice({ gift: 'welcome' }, 'signin'), {
    kind: 'status',
    message: 'welcomeGiftSignInNotice',
  });
  assert.equal(parseAuthBannerNotice({ gift: 'other' }, 'signup'), null);
  assert.deepEqual(parseAuthBannerNotice({ error: 'oauth', gift: 'welcome' }, 'signin'), {
    kind: 'alert',
    message: 'oauthFailed',
  });
});
