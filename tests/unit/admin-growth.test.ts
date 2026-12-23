import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatGrowthClickRatio, growthCategoryHref, normalizeGrowthCategory, parseGrowthSnapshot } from '../../src/features/admin/growth-model';

const base = {
  generated_at: '2026-12-23T00:00:00+00:00',
  window_start_utc: '2026-12-16',
  window_end_utc: '2026-12-22',
  category: '',
  high_views: [],
  stale: [],
  supply: ['rackets', 'balls', 'shoes', 'accessories'].map(category => ({ category, active_count: 0 })),
};
const listing = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  seller_public_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  seller_username: 'test_seller',
  category: 'rackets',
  title: 'Synthetic racket',
};

test('growth filter safely normalizes malformed and repeated query values', () => {
  for (const input of [null, ['rackets', 'balls'], 'bags', 'other', 'rackets&x=hidden', 'https://example.test']) {
    assert.equal(normalizeGrowthCategory(input), '');
  }
  assert.equal(normalizeGrowthCategory('rackets'), 'rackets');
  assert.equal(growthCategoryHref('accessories'), '/admin/analytics?growthCategory=accessories');
  assert.equal(growthCategoryHref(''), '/admin/analytics');
});

test('growth accepts real empty periods and exact complete UTC boundaries', () => {
  assert.ok(parseGrowthSnapshot(base, ''));
  assert.equal(parseGrowthSnapshot({ ...base, window_start_utc: '2026-12-15' }, ''), null);
  assert.equal(parseGrowthSnapshot({ ...base, window_end_utc: '2026-12-23' }, ''), null);
  assert.equal(parseGrowthSnapshot(base, 'balls'), null);
  assert.equal(parseGrowthSnapshot({ ...base, supply: [...base.supply.slice(0, 3), base.supply[0]] }, ''), null);
});

test('growth rejects small sample, wrong metric and high click rate', () => {
  assert.ok(parseGrowthSnapshot({ ...base, high_views: [{ ...listing, views: 20, clicks: 1 }] }, ''));
  assert.equal(parseGrowthSnapshot({ ...base, high_views: [{ ...listing, views: 19, clicks: 0 }] }, ''), null);
  assert.equal(parseGrowthSnapshot({ ...base, high_views: [{ ...listing, views: 20, clicks: 2 }] }, ''), null);
  assert.equal(parseGrowthSnapshot({ ...base, high_views: [{ ...listing, views: 20, contacts: 0 }] }, ''), null);
  assert.equal(parseGrowthSnapshot({ ...base, high_views: [{ ...listing, views: 20, clicks: 0, phone: '+201000000000' }] }, ''), null);
  assert.equal(formatGrowthClickRatio(0, 0, 'en'), null);
  assert.equal(formatGrowthClickRatio(1, 20, 'en'), '5%');
});

test('growth stale boundary is inclusive, filtered and bounded', () => {
  const stale = { ...listing, last_activity_at: '2026-12-09T00:00:00Z' };
  assert.ok(parseGrowthSnapshot({ ...base, stale: [stale] }, ''));
  assert.equal(parseGrowthSnapshot({ ...base, stale: [{ ...stale, last_activity_at: '2026-12-09T00:00:00.001Z' }] }, ''), null);
  assert.equal(parseGrowthSnapshot({ ...base, category: 'balls', stale: [stale] }, 'balls'), null);
  assert.equal(parseGrowthSnapshot({ ...base, stale: [stale, stale] }, ''), null);
  assert.equal(parseGrowthSnapshot({ ...base, stale: Array(9).fill(stale) }, ''), null);
});

test('growth strict validation rejects unexpected private seller data and invalid IDs', () => {
  assert.equal(parseGrowthSnapshot({ ...base, stale: [{ ...listing, seller_public_id: 'not-a-uuid', last_activity_at: '2026-12-08T00:00:00Z' }] }, ''), null);
  assert.equal(parseGrowthSnapshot({ ...base, stale: [{ ...listing, seller_id: listing.seller_public_id, last_activity_at: '2026-12-08T00:00:00Z' }] }, ''), null);
});
