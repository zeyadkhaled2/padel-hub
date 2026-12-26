import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCategoryPillQuery,
  buildWhatsAppDestination,
  extractSearchValues,
  getPublicListingDetailSections,
  getPublicRacketSpecRows,
  parseMarketplaceSearch,
  parsePublicListing,
  parsePublicSearchResponse,
  resolveFreshnessPublishedAt,
} from '@/features/marketplace/search';
import { parseListingMetrics } from '@/features/analytics/validation';
import { getPaginationItems } from '@/lib/utils';

const LISTING_ID = '11111111-1111-4111-8111-111111111111';
const MEDIA_ID = '22222222-2222-4222-8222-222222222222';

test('parseMarketplaceSearch validates filters, price bounds, and exact EU half shoe sizes', () => {
  const values = extractSearchValues({
    q: 'Head',
    category: 'shoes',
    governorate: 'cairo',
    zone: '',
    brand: 'head',
    condition: 'used',
    offer: 'sale',
    min: '1000',
    max: '5000',
    sort: 'low',
    page: '2',
    size: '45.5',
  });

  const parsed = parseMarketplaceSearch(values);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.deepEqual(parsed.params, {
    q: 'Head',
    category: 'shoes',
    governorate: 'cairo',
    zone: '',
    brand: 'head',
    condition: 'used',
    offer: 'sale',
    min: 1000,
    max: 5000,
    sort: 'low',
    page: 2,
    shoeSize: 45.5,
  });

  // Invalid fractional shoe size, reversed price range, oversized max price, unknown category.
  assert.equal(
    parseMarketplaceSearch(extractSearchValues({ size: '42.3' })).ok,
    false,
  );
  assert.equal(
    parseMarketplaceSearch(extractSearchValues({ min: '3000', max: '1000' })).ok,
    false,
  );
  assert.equal(
    parseMarketplaceSearch(extractSearchValues({ max: '500001' })).ok,
    false,
  );
  assert.equal(
    parseMarketplaceSearch(extractSearchValues({ category: 'helmets' })).ok,
    false,
  );
  // Legacy ?category=bags URLs normalize cleanly to 'accessories'
  const legacyBags = parseMarketplaceSearch(extractSearchValues({ category: 'bags' }));
  assert.equal(legacyBags.ok, true);
  if (legacyBags.ok) {
    assert.equal(legacyBags.params.category, 'accessories');
  }
  assert.equal(
    parseMarketplaceSearch(extractSearchValues({ q: 'a'.repeat(121) })).ok,
    false,
  );
  const explicitNewest = parseMarketplaceSearch(extractSearchValues({ sort: 'newest' }));
  assert.equal(explicitNewest.ok, true);
  if (explicitNewest.ok) {
    assert.equal(explicitNewest.params.sort, 'newest');
  }
  assert.equal(
    parseMarketplaceSearch(extractSearchValues({ sort: 'random' })).ok,
    false,
  );
  assert.equal(
    extractSearchValues({ snapshot: '1798249473000' }).snapshot,
    '1798249473000',
  );
  assert.equal(extractSearchValues({ snapshot: 'not-a-timestamp' }).snapshot, undefined);
});

test('buildCategoryPillQuery clears shoe size only on non-shoe category shortcuts', () => {
  const baseValues = extractSearchValues({ category: 'shoes', size: '45.5', min: '100', page: '3' });

  const accessoriesQuery = buildCategoryPillQuery('accessories', '', '', baseValues);
  assert.equal(accessoriesQuery.category, 'accessories');
  assert.equal(accessoriesQuery.size, undefined);
  assert.equal(accessoriesQuery.min, '100');
  assert.equal(accessoriesQuery.page, undefined);

  const shoesQuery = buildCategoryPillQuery('shoes', '', '', baseValues);
  assert.equal(shoesQuery.size, '45.5');

  const allQuery = buildCategoryPillQuery('', 'Head', 'low', baseValues);
  assert.equal(allQuery.category, undefined);
  assert.equal(allQuery.size, '45.5');
  assert.equal(allQuery.q, 'Head');
  assert.equal(allQuery.sort, 'low');
  assert.equal('page' in allQuery, false);
  assert.equal('governorate' in allQuery, false);
  assert.deepEqual(buildCategoryPillQuery('rackets', '', '', extractSearchValues({})), {
    category: 'rackets',
  });
  assert.deepEqual(buildCategoryPillQuery('', '', '', extractSearchValues({})), {});
  assert.deepEqual(
    buildCategoryPillQuery(
      'rackets',
      '',
      'newest',
      extractSearchValues({ snapshot: '1798249473000', page: '2' }),
    ),
    { category: 'rackets', sort: 'newest' },
  );
});

test('parsePublicSearchResponse preserves optional homepage metadata', () => {
  const withSnapshot = parsePublicSearchResponse({
    total: 0,
    items: [],
    snapshot: 1798249473000,
    latest_published_at: '2026-12-26T00:00:00Z',
    today_pinned_count: 2,
  });
  assert.deepEqual(withSnapshot, {
    total: 0,
    items: [],
    snapshot: 1798249473000,
    latestPublishedAt: '2026-12-26T00:00:00Z',
    todayPinnedCount: 2,
  });

  const withoutSnapshot = parsePublicSearchResponse({ total: 0, items: [] });
  assert.deepEqual(withoutSnapshot, { total: 0, items: [] });
  assert.equal('snapshot' in withoutSnapshot!, false);
  assert.equal('todayPinnedCount' in withoutSnapshot!, false);

  assert.equal(
    parsePublicSearchResponse({ total: 0, items: [], snapshot: 'bad' }),
    null,
  );
  assert.equal(
    parsePublicSearchResponse({ total: 0, items: [], today_pinned_count: 4 }),
    null,
  );
});

test('resolveFreshnessPublishedAt enforces Page 1, 24h freshness window, and global latest preference', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  const twoHoursAgo = '2026-12-26T10:00:00Z';
  const twoDaysAgo = '2026-12-24T11:59:00Z';

  // Uses global latestPublishedAt even when Page 1 items are older (e.g. shuffled onto Page 2).
  assert.equal(
    resolveFreshnessPublishedAt({
      currentPage: 1,
      latestPublishedAt: twoHoursAgo,
      items: [{ published_at: twoDaysAgo }],
      referenceTime: now,
    }),
    twoHoursAgo,
  );

  // Hides freshness pill on Page 2+.
  assert.equal(
    resolveFreshnessPublishedAt({
      currentPage: 2,
      latestPublishedAt: twoHoursAgo,
      items: [{ published_at: twoHoursAgo }],
      referenceTime: now,
    }),
    null,
  );

  // Hides freshness pill when newest matching ad is older than 24 hours.
  assert.equal(
    resolveFreshnessPublishedAt({
      currentPage: 1,
      latestPublishedAt: twoDaysAgo,
      items: [{ published_at: twoDaysAgo }],
      referenceTime: now,
    }),
    null,
  );

  // Falls back to max published_at across items when latestPublishedAt is omitted.
  assert.equal(
    resolveFreshnessPublishedAt({
      currentPage: 1,
      items: [{ published_at: twoDaysAgo }, { published_at: twoHoursAgo }],
      referenceTime: now,
    }),
    twoHoursAgo,
  );
});

test('buildWhatsAppDestination enforces fixed wa.me host and valid E.164 phone', () => {
  const url = buildWhatsAppDestination('+201000000000', 'Hi from PadelHub');
  assert.ok(url);
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://wa.me');
  assert.equal(parsed.pathname, '/201000000000');
  assert.equal(parsed.searchParams.get('text'), 'Hi from PadelHub');

  assert.equal(buildWhatsAppDestination('https://evil.example', 'Hi'), null);
  assert.equal(buildWhatsAppDestination('01000000000', 'Hi'), null);
});

test('parsePublicListing validates discriminated category payloads', () => {
  const parsed = parsePublicListing({
    id: LISTING_ID,
    title: 'Padel Shoes',
    category: 'shoes',
    status: 'active',
    brand_slug: 'adidas',
    brand_custom: null,
    model: 'Barricade',
    description: 'Clean court shoes used twice.',
    governorate_slug: 'giza',
    district_text: null,
    condition: 'used',
    condition_disclosure: 'Light outsole wear',
    offer_type: 'sale',
    price_egp: 3200,
    is_negotiable: false,
    swap_preference: null,
    racket_damage_repair_disclosure: null,
    racket_year: null,
    racket_shape: null,
    racket_weight_grams: null,
    racket_purchase_date: null,
    shoe_size_eu: 44.5,
    balls_quantity_packaging: null,
    balls_availability_note: null,
    last_confirmed_available_at: null,
    media_ids: [MEDIA_ID],
    seller: {
      display_name: 'Omar',
      username: 'omar_padel',
      account_type: 'individual',
    },
  });

  assert.ok(parsed);
  assert.equal(parsed.category, 'shoes');
  assert.equal(parsed.shoe_size_eu, 44.5);

  // Public shoe listing without shoe_size_eu fails boundary validation.
  assert.equal(parsePublicListing({ ...parsed, shoe_size_eu: null }), null);
  assert.deepEqual(getPublicRacketSpecRows(parsed), []);

  const racket = parsePublicListing({
    id: LISTING_ID,
    title: 'Head Extreme Pro',
    category: 'rackets',
    status: 'active',
    brand_slug: 'head',
    brand_custom: null,
    model: 'Extreme Pro',
    description: 'Clean racket with minimal scuffs.',
    governorate_slug: 'cairo',
    district_text: null,
    condition: 'used',
    condition_disclosure: 'Minor bumper marks',
    offer_type: 'sale',
    price_egp: 6500,
    is_negotiable: true,
    swap_preference: null,
    racket_damage_repair_disclosure: 'No structural damage',
    racket_year: 2026,
    racket_shape: 'teardrop',
    racket_weight_grams: 365,
    racket_purchase_date: null,
    shoe_size_eu: null,
    balls_quantity_packaging: null,
    balls_availability_note: null,
    last_confirmed_available_at: null,
    media_ids: [MEDIA_ID],
    seller: {
      display_name: 'Omar',
      username: 'omar_padel',
      account_type: 'individual',
    },
  });
  assert.ok(racket);
  assert.deepEqual(getPublicRacketSpecRows(racket), [
    { key: 'racket_year', kind: 'number', value: 2026 },
    { key: 'racket_weight_grams', kind: 'number', value: 365 },
    { key: 'racket_shape', kind: 'shape', value: 'teardrop' },
  ]);

  // Blank optional racket specs are omitted from public detail rows.
  const sparseRacket = parsePublicListing({
    ...racket,
    racket_year: null,
    racket_shape: null,
  });
  assert.ok(sparseRacket);
  assert.deepEqual(getPublicRacketSpecRows(sparseRacket), [
    { key: 'racket_weight_grams', kind: 'number', value: 365 },
  ]);

  // Out-of-bounds racket specs fail boundary parsing.
  assert.equal(parsePublicListing({ ...racket, racket_weight_grams: 299 }), null);
  assert.equal(parsePublicListing({ ...racket, racket_year: 2036 }), null);

  // Brand-new racket with null description and null disclosures parses cleanly and omits empty sections.
  const brandNewRacket = parsePublicListing({
    ...racket,
    condition: 'new',
    description: null,
    condition_disclosure: null,
    racket_damage_repair_disclosure: null,
  });
  assert.ok(brandNewRacket);
  assert.deepEqual(getPublicListingDetailSections(brandNewRacket), [
    { key: 'model', value: 'Extreme Pro' },
  ]);
});

test('parseListingMetrics keeps WhatsApp contacts strictly admin-only', () => {
  const ownerSummary = parseListingMetrics({ views: 14, contacts: 9 }, false);
  assert.deepEqual(ownerSummary, { scope: 'owner', views: 14 });
  assert.equal('contacts' in ownerSummary!, false);

  const adminSummary = parseListingMetrics({ views: 14, contacts: 9 }, true);
  assert.deepEqual(adminSummary, { scope: 'admin', views: 14, contacts: 9 });

  assert.equal(parseListingMetrics({ views: 14 }, true), null);
  assert.equal(parseListingMetrics({ views: -1 }, false), null);
});

test('getPaginationItems computes clean numbered ranges, ellipses, and boundary clamps', () => {
  assert.deepEqual(getPaginationItems(1, 0), []);
  assert.deepEqual(getPaginationItems(1, 1), []);
  assert.deepEqual(getPaginationItems(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(getPaginationItems(1, 10), [1, 2, 3, 4, 'ellipsis', 10]);
  assert.deepEqual(getPaginationItems(3, 10), [1, 2, 3, 4, 'ellipsis', 10]);
  assert.deepEqual(getPaginationItems(5, 10), [1, 'ellipsis', 4, 5, 6, 'ellipsis', 10]);
  assert.deepEqual(getPaginationItems(9, 10), [1, 'ellipsis', 7, 8, 9, 10]);
  assert.deepEqual(getPaginationItems(0, 10), [1, 2, 3, 4, 'ellipsis', 10]);
  assert.deepEqual(getPaginationItems(99, 10), [1, 'ellipsis', 7, 8, 9, 10]);
});
