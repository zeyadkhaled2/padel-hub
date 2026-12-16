import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildListingDraftPatch,
  computeAutoTitle,
  getListingFieldErrors,
  getListingSubmissionReadiness,
  isDraftPatchUnchanged,
  mapListingRpcError,
  parseCreateListingCategory,
  parseListingActionHeader,
  parseOwnerListing,
  parseOwnerListingSummaries,
  parsePhotoDraftSummaries,
} from '@/features/listings/validation';
import {
  EQUIPMENT_CATEGORIES,
  RACKET_SHAPES,
  getBrandsForCategory,
  isBrandSupportedForCategory,
  isListingArchivable,
  isListingDeletable,
  isListingWithdrawable,
} from '@/lib/domain/equipment';

const VALID_ID = '11111111-1111-4111-8111-111111111111';

test('isListingWithdrawable allows withdrawing pending, active, and reserved listings only', () => {
  assert.equal(isListingWithdrawable('pending'), true);
  assert.equal(isListingWithdrawable('active'), true);
  assert.equal(isListingWithdrawable('reserved'), true);
  assert.equal(isListingWithdrawable('draft'), false);
  assert.equal(isListingWithdrawable('rejected'), false);
  assert.equal(isListingWithdrawable('sold'), false);
  assert.equal(isListingWithdrawable('traded'), false);
  assert.equal(isListingWithdrawable('archived'), false);
  assert.equal(isListingWithdrawable('removed'), false);
});

test('parseCreateListingCategory accepts only supported equipment categories', () => {
  assert.equal(parseCreateListingCategory('rackets'), 'rackets');
  assert.equal(parseCreateListingCategory('balls'), 'balls');
  assert.equal(parseCreateListingCategory('shoes'), 'shoes');
  assert.equal(parseCreateListingCategory('accessories'), 'accessories');
  assert.equal(parseCreateListingCategory('bags'), null);
  assert.equal(parseCreateListingCategory('grips'), null);
  assert.equal(parseCreateListingCategory(null), null);
});

test('parseListingActionHeader validates UUID, positive version and known intents', () => {
  assert.deepEqual(
    parseListingActionHeader({ id: VALID_ID, version: '3', intent: 'relist' }),
    { ok: true, id: VALID_ID, version: 3, intent: 'relist' },
  );
  assert.deepEqual(
    parseListingActionHeader({ id: VALID_ID, version: '4', intent: 'reopen' }),
    { ok: true, id: VALID_ID, version: 4, intent: 'reopen' },
  );
  assert.deepEqual(
    parseListingActionHeader({ id: VALID_ID, version: '2', intent: 'delete' }),
    { ok: true, id: VALID_ID, version: 2, intent: 'delete' },
  );
  assert.equal(isListingDeletable('draft'), true);
  assert.equal(isListingDeletable('pending'), true);
  assert.equal(isListingDeletable('rejected'), true);
  assert.equal(isListingDeletable('active'), true);
  assert.equal(isListingDeletable('archived'), true);
  assert.equal(isListingDeletable('removed'), false);
  assert.equal(isListingArchivable('active'), true);
  assert.equal(isListingArchivable('pending'), false);
  assert.deepEqual(
    parseListingActionHeader({ id: 'not-a-uuid', version: '1', intent: 'save' }),
    { ok: false },
  );
  assert.deepEqual(
    parseListingActionHeader({ id: VALID_ID, version: '0', intent: 'save' }),
    { ok: false },
  );
  assert.deepEqual(
    parseListingActionHeader({ id: VALID_ID, version: '1', intent: 'reserved' }),
    { ok: false },
  );
});

test('buildListingDraftPatch enforces racket swap vs sale normalization and clears foreign category fields', () => {
  const swapResult = buildListingDraftPatch('rackets', {
    title: '  Vertex 04  ',
    brand_slug: 'bullpadel',
    brand_custom: 'Should be cleared',
    offer_type: 'swap',
    price_egp: '4500',
    is_negotiable: 'on',
    swap_preference: '  Round control racket  ',
    racket_damage_repair_disclosure: '  No cracks or repairs  ',
    balls_quantity_packaging: 'Should be cleared',
    shoe_size_eu: '42.5',
  });

  assert.equal(swapResult.ok, true);
  if (!swapResult.ok) return;
  assert.equal(swapResult.patch.title, 'Vertex 04');
  assert.equal(swapResult.patch.brand_custom, null);
  assert.equal(swapResult.patch.offer_type, 'swap');
  assert.equal(swapResult.patch.price_egp, null);
  assert.equal(swapResult.patch.is_negotiable, false);
  assert.equal(swapResult.patch.swap_preference, 'Round control racket');
  assert.equal(swapResult.patch.racket_damage_repair_disclosure, 'No cracks or repairs');
  assert.equal(swapResult.patch.balls_quantity_packaging, null);
  assert.equal(swapResult.patch.shoe_size_eu, null);

  const saleResult = buildListingDraftPatch('rackets', {
    brand_slug: 'other',
    brand_custom: '  Custom Lab  ',
    offer_type: 'sale',
    price_egp: '3200',
    is_negotiable: 'on',
    swap_preference: 'Must be cleared for sale-only',
  });

  assert.equal(saleResult.ok, true);
  if (!saleResult.ok) return;
  assert.equal(saleResult.patch.brand_custom, 'Custom Lab');
  assert.equal(saleResult.patch.price_egp, 3200);
  assert.equal(saleResult.patch.is_negotiable, true);
  assert.equal(saleResult.patch.swap_preference, null);

  // Condition = 'new' clears wear/damage disclosures automatically and allows blank optional description
  const newRacketResult = buildListingDraftPatch('rackets', {
    title: 'Brand New Viper',
    brand_slug: 'babolat',
    model: 'Technical Viper',
    description: '   ',
    condition: 'new',
    condition_disclosure: 'Stale wear note from earlier draft',
    racket_damage_repair_disclosure: 'Stale repair note',
    offer_type: 'sale',
    price_egp: '11500',
  });
  assert.equal(newRacketResult.ok, true);
  if (!newRacketResult.ok) return;
  assert.equal(newRacketResult.patch.description, null);
  assert.equal(newRacketResult.patch.condition_disclosure, null);
  assert.equal(newRacketResult.patch.racket_damage_repair_disclosure, null);
});

test('buildListingDraftPatch enforces shoe half-sizes, balls fields, and sale-only accessories', () => {
  const shoeResult = buildListingDraftPatch('shoes', {
    title: 'Court Shoe',
    offer_type: 'swap',
    price_egp: '2100',
    shoe_size_eu: '42.5',
    racket_damage_repair_disclosure: 'Ignored',
    balls_quantity_packaging: 'Ignored',
    swap_preference: 'Ignored',
  });

  assert.equal(shoeResult.ok, true);
  if (!shoeResult.ok) return;
  assert.equal(shoeResult.patch.offer_type, 'sale');
  assert.equal(shoeResult.patch.shoe_size_eu, 42.5);
  assert.equal(shoeResult.patch.racket_damage_repair_disclosure, null);
  assert.equal(shoeResult.patch.balls_quantity_packaging, null);
  assert.equal(shoeResult.patch.swap_preference, null);

  assert.deepEqual(
    buildListingDraftPatch('shoes', { shoe_size_eu: '42.3' }),
    { ok: false, error: 'invalid' },
  );
  assert.deepEqual(
    buildListingDraftPatch('shoes', { shoe_size_eu: '56' }),
    { ok: false, error: 'invalid' },
  );

  const accessoryResult = buildListingDraftPatch('accessories', {
    title: '3x Wilson Overgrips + Wristband',
    model: '   ',
    price_egp: '450',
    shoe_size_eu: '42.5',
  });
  assert.equal(accessoryResult.ok, true);
  if (!accessoryResult.ok) return;
  assert.equal(accessoryResult.patch.offer_type, 'sale');
  assert.equal(accessoryResult.patch.model, null);
  assert.equal(accessoryResult.patch.shoe_size_eu, null);

  const ballsResult = buildListingDraftPatch('balls', {
    balls_quantity_packaging: '3 pressurized balls',
    balls_availability_note: 'Pickup in Maadi',
  });
  assert.equal(ballsResult.ok, true);
  if (!ballsResult.ok) return;
  assert.equal(ballsResult.patch.offer_type, 'sale');
  assert.equal(ballsResult.patch.balls_quantity_packaging, '3 pressurized balls');
  assert.equal(ballsResult.patch.balls_availability_note, 'Pickup in Maadi');
});

test('buildListingDraftPatch rejects out-of-range prices, oversized text and unknown choices', () => {
  assert.deepEqual(
    buildListingDraftPatch('rackets', { price_egp: '0' }),
    { ok: false, error: 'invalid' },
  );
  assert.deepEqual(
    buildListingDraftPatch('rackets', { price_egp: '500001' }),
    { ok: false, error: 'invalid' },
  );
  assert.deepEqual(
    buildListingDraftPatch('rackets', { price_egp: '100.5' }),
    { ok: false, error: 'invalid' },
  );
  assert.deepEqual(
    buildListingDraftPatch('rackets', { title: 'x'.repeat(121) }),
    { ok: false, error: 'invalid' },
  );
  assert.deepEqual(
    buildListingDraftPatch('rackets', { brand_slug: 'unknown_brand' }),
    { ok: false, error: 'invalid' },
  );
  assert.deepEqual(
    buildListingDraftPatch('rackets', { governorate_slug: 'atlantis' }),
    { ok: false, error: 'invalid' },
  );
});

test('parseOwnerListing validates category-specific discriminated unions and strips internal seller_id', () => {
  const parsed = parseOwnerListing({
    id: VALID_ID,
    seller_id: '22222222-2222-4222-8222-222222222222',
    category: 'shoes',
    status: 'draft',
    title: 'Asics Gel',
    brand_slug: 'other',
    brand_custom: 'Asics',
    model: 'Padel Pro',
    description: null,
    governorate_slug: 'cairo',
    district_text: null,
    condition: 'new',
    condition_disclosure: null,
    offer_type: 'sale',
    price_egp: 3500,
    is_negotiable: false,
    swap_preference: null,
    racket_damage_repair_disclosure: null,
    racket_year: null,
    racket_shape: null,
    racket_weight_grams: null,
    racket_purchase_date: null,
    shoe_size_eu: 43.5,
    balls_quantity_packaging: null,
    balls_availability_note: null,
    version: 2,
    content_version: 2,
    last_approved_content_version: null,
    media_ids: [],
  });

  assert.ok(parsed);
  assert.equal(parsed.category, 'shoes');
  assert.equal(parsed.shoe_size_eu, 43.5);
  assert.equal('seller_id' in parsed, false);

  // Rejects mismatched category/offer invariant.
  const invalid = parseOwnerListing({
    ...parsed,
    offer_type: 'swap',
  });
  assert.equal(invalid, null);
});

test('mapListingRpcError preserves exact editor message keys for conflicts and requirements', () => {
  assert.equal(mapListingRpcError({ code: 'PT409' }, 'save'), 'conflict');
  assert.equal(mapListingRpcError({ code: '22023' }, 'save'), 'invalid');
  assert.equal(mapListingRpcError({ code: 'PT409' }, 'transition'), 'conflictOrLimit');
  assert.equal(mapListingRpcError({ code: '54000' }, 'transition'), 'limitReached');
  assert.equal(mapListingRpcError({ code: '23514' }, 'transition'), 'requirements');
  assert.equal(mapListingRpcError({ code: '42501' }, 'transition'), 'unavailable');
});

test('buildListingDraftPatch validates, clears, and bounds optional racket specifications without touching purchase date', () => {
  // Valid boundary values and all four shapes.
  for (const [year, weight, shape] of [
    ['2010', '300', 'round'],
    ['2026', '365', 'teardrop'],
    ['2035', '420', 'diamond'],
    [' 2024 ', ' 375 ', 'hybrid'],
  ] as const) {
    const result = buildListingDraftPatch('rackets', {
      racket_year: year,
      racket_weight_grams: weight,
      racket_shape: shape,
    });
    assert.equal(result.ok, true, `${year}/${weight}/${shape}`);
    if (!result.ok) continue;
    assert.equal(result.patch.racket_year, Number(year.trim()));
    assert.equal(result.patch.racket_weight_grams, Number(weight.trim()));
    assert.equal(result.patch.racket_shape, shape);
    // Purchase date must stay omitted from the patch so existing DB values are never cleared.
    assert.equal('racket_purchase_date' in result.patch, false);
  }

  // Blank or whitespace-only optional fields become null, never 0.
  const cleared = buildListingDraftPatch('rackets', {
    racket_year: '   ',
    racket_weight_grams: '',
    racket_shape: '',
  });
  assert.equal(cleared.ok, true);
  if (cleared.ok) {
    assert.equal(cleared.patch.racket_year, null);
    assert.equal(cleared.patch.racket_weight_grams, null);
    assert.equal(cleared.patch.racket_shape, null);
  }

  // Partial update: keep weight while clearing year and shape.
  const partial = buildListingDraftPatch('rackets', {
    racket_year: '',
    racket_weight_grams: '365',
    racket_shape: '',
  });
  assert.equal(partial.ok, true);
  if (partial.ok) {
    assert.equal(partial.patch.racket_year, null);
    assert.equal(partial.patch.racket_weight_grams, 365);
    assert.equal(partial.patch.racket_shape, null);
  }

  // Invalid years, weights, decimals, hex, and unknown shapes are rejected.
  const invalidCases: Record<string, string>[] = [
    { racket_year: '2009' },
    { racket_year: '2036' },
    { racket_year: '2026.5' },
    { racket_year: '2026.0' },
    { racket_year: '0' },
    { racket_year: 'abc' },
    { racket_weight_grams: '299' },
    { racket_weight_grams: '421' },
    { racket_weight_grams: '365.5' },
    { racket_weight_grams: '0' },
    { racket_weight_grams: '0x16d' },
    { racket_weight_grams: '365g' },
    { racket_shape: 'oval' },
  ];
  for (const invalidValues of invalidCases) {
    assert.deepEqual(
      buildListingDraftPatch('rackets', invalidValues),
      { ok: false, error: 'invalid' },
      JSON.stringify(invalidValues),
    );
  }

  // Non-racket categories always clear racket specification fields to null.
  for (const category of ['balls', 'shoes', 'accessories'] as const) {
    const nonRacket = buildListingDraftPatch(category, {
      racket_year: '2026',
      racket_weight_grams: '365',
      racket_shape: RACKET_SHAPES[0],
    });
    assert.equal(nonRacket.ok, true, category);
    if (!nonRacket.ok) continue;
    assert.equal(nonRacket.patch.racket_year, null);
    assert.equal(nonRacket.patch.racket_weight_grams, null);
    assert.equal(nonRacket.patch.racket_shape, null);
  }
});

test('parseOwnerListing validates racket specification bounds and preserves purchase date', () => {
  const baseRacket = {
    id: VALID_ID,
    category: 'rackets',
    status: 'draft',
    title: 'Vertex 04',
    brand_slug: 'bullpadel',
    brand_custom: null,
    model: 'Vertex',
    description: null,
    governorate_slug: 'cairo',
    district_text: null,
    condition: 'used',
    condition_disclosure: null,
    offer_type: 'sale',
    price_egp: 5000,
    is_negotiable: false,
    swap_preference: null,
    racket_damage_repair_disclosure: 'No cracks',
    racket_year: 2026,
    racket_shape: 'diamond',
    racket_weight_grams: 365,
    racket_purchase_date: '2025-05-01',
    shoe_size_eu: null,
    balls_quantity_packaging: null,
    balls_availability_note: null,
    version: 3,
    content_version: 3,
    last_approved_content_version: null,
    media_ids: [],
  };

  const parsed = parseOwnerListing(baseRacket);
  assert.ok(parsed);
  assert.equal(parsed.category, 'rackets');
  if (parsed.category === 'rackets') {
    assert.equal(parsed.racket_year, 2026);
    assert.equal(parsed.racket_weight_grams, 365);
    assert.equal(parsed.racket_shape, 'diamond');
    assert.equal(parsed.racket_purchase_date, '2025-05-01');
  }

  assert.equal(parseOwnerListing({ ...baseRacket, racket_year: 2009 }), null);
  assert.equal(parseOwnerListing({ ...baseRacket, racket_weight_grams: 421 }), null);
  assert.equal(parseOwnerListing({ ...baseRacket, racket_shape: 'square' }), null);
});


test('getListingFieldErrors reports specific invalid fields across categories', () => {
  assert.deepEqual(
    getListingFieldErrors('rackets', {
      title: 'x'.repeat(121),
      price_egp: '0',
      racket_year: '2009',
      racket_weight_grams: '450',
      racket_shape: 'oval',
      brand_slug: 'unknown',
    }),
    {
      title: 'fieldTooLong',
      price_egp: 'fieldInvalidPrice',
      racket_year: 'fieldInvalidRacketYear',
      racket_weight_grams: 'fieldInvalidRacketWeight',
      racket_shape: 'fieldInvalidChoice',
      brand_slug: 'fieldInvalidChoice',
    },
  );

  assert.deepEqual(
    getListingFieldErrors('shoes', {
      shoe_size_eu: '42.3',
      price_egp: '500001',
    }),
    {
      shoe_size_eu: 'fieldInvalidShoeSize',
      price_egp: 'fieldInvalidPrice',
    },
  );
});

test('getListingSubmissionReadiness enforces 1-4 photos across all equipment categories', () => {
  const readyProfile = {
    is_public: true,
    public_contact_consent: true,
    whatsapp_e164: '+201000000000',
    account_status: 'active' as const,
  };
  const makePhotoIds = (count: number) =>
    Array.from({ length: count }, (_, i) => `11111111-1111-4111-8111-11111111110${i}`);

  const baseComplete = {
    id: VALID_ID,
    status: 'draft' as const,
    title: 'Complete Listing',
    brand_slug: 'head' as const,
    brand_custom: null,
    model: 'Pro Model',
    description: null,
    governorate_slug: 'cairo' as const,
    district_text: null,
    condition: 'new' as const,
    condition_disclosure: null,
    offer_type: 'sale' as const,
    price_egp: 2500,
    is_negotiable: false,
    swap_preference: null,
    racket_damage_repair_disclosure: null,
    racket_year: null,
    racket_shape: null,
    racket_weight_grams: null,
    racket_purchase_date: null,
    shoe_size_eu: null,
    balls_quantity_packaging: null,
    balls_availability_note: null,
    version: 1,
    content_version: 1,
    last_approved_content_version: null,
  };

  const categoryListings = [
    { ...baseComplete, category: 'rackets' as const },
    { ...baseComplete, category: 'balls' as const, balls_quantity_packaging: '3 pressurized balls' },
    { ...baseComplete, category: 'shoes' as const, shoe_size_eu: 42.5 },
    { ...baseComplete, category: 'accessories' as const, model: null },
  ];

  // Used items require condition_disclosure >= 3 chars, while unified used rackets do NOT require racket_damage_repair_disclosure
  assert.equal(
    getListingSubmissionReadiness(
      { ...baseComplete, category: 'rackets', condition: 'used', condition_disclosure: null, media_ids: makePhotoIds(3) },
      readyProfile,
    ).readyToSubmit,
    false,
  );
  assert.equal(
    getListingSubmissionReadiness(
      {
        ...baseComplete,
        category: 'rackets',
        condition: 'used',
        condition_disclosure: 'Minor scuffs, zero cracks',
        racket_damage_repair_disclosure: null,
        media_ids: makePhotoIds(3),
      },
      readyProfile,
    ).readyToSubmit,
    true,
  );

  // Rackets/balls/shoes still require model, while accessories allows null model
  assert.equal(
    getListingSubmissionReadiness(
      { ...baseComplete, category: 'shoes', shoe_size_eu: 42.5, model: null, media_ids: makePhotoIds(3) },
      readyProfile,
    ).readyToSubmit,
    false,
  );

  for (const item of categoryListings) {
    const emptyPhotos = getListingSubmissionReadiness(
      { ...item, media_ids: makePhotoIds(0) },
      readyProfile,
    );
    assert.equal(emptyPhotos.readyToSubmit, false, `${item.category} with 0 photos`);
    assert.equal(emptyPhotos.missingPhotosCount, 1);
    assert.equal(emptyPhotos.exceedsMaxPhotos, false);

    for (const count of [1, 2, 3, 4]) {
      const readiness = getListingSubmissionReadiness(
        { ...item, media_ids: makePhotoIds(count) },
        readyProfile,
      );
      assert.equal(readiness.readyToSubmit, true, `${item.category} with ${count} photos`);
      assert.equal(readiness.missingPhotosCount, 0);
      assert.equal(readiness.exceedsMaxPhotos, false);
    }
    const overLimit = getListingSubmissionReadiness(
      { ...item, media_ids: makePhotoIds(5) },
      readyProfile,
    );
    assert.equal(overLimit.readyToSubmit, false, `${item.category} with 5 photos`);
    assert.equal(overLimit.exceedsMaxPhotos, true);
  }
});

test('draft advances once details, condition and photos are ready, without step-two fields', () => {
  const details = {
    category: 'rackets' as const,
    title: 'Vertex 04',
    brand_slug: 'bullpadel' as const,
    model: 'Vertex 04',
    condition: 'new' as const,
    governorate_slug: null,
    offer_type: null,
    price_egp: null,
    media_ids: [VALID_ID],
  };
  const ready = (overrides = {}) => getListingSubmissionReadiness({ ...details, ...overrides }, null);
  assert.equal(ready().readyForOffer, true);
  assert.equal(ready().readyToSubmit, false);
  for (const incomplete of [
    { media_ids: [] }, { brand_slug: null }, { model: null }, { title: '  ' },
    { brand_slug: 'other', brand_custom: null },
    { condition: null }, { condition: 'used', condition_disclosure: '' },
    { category: 'shoes', shoe_size_eu: null },
    { category: 'balls', balls_quantity_packaging: null },
  ]) {
    assert.equal(ready(incomplete).readyForOffer, false, JSON.stringify(incomplete));
  }
  assert.equal(ready({ condition: 'used', condition_disclosure: 'Light wear' }).readyForOffer, true);
});

test('parseOwnerListingSummaries and parsePhotoDraftSummaries parse enriched dashboard payloads safely', () => {
  const summaries = parseOwnerListingSummaries([
    {
      id: VALID_ID,
      category: 'shoes',
      title: 'Court Shoes',
      status: 'rejected',
      offer_type: 'sale',
      price_egp: 3200,
      is_negotiable: true,
      condition: 'used',
      version: 4,
      updated_at: '2026-11-25T10:00:00Z',
      cover_media_id: '22222222-2222-4222-8222-222222222222',
      photo_count: 3,
      rejection_reason: 'Add a clearer sole photo.',
    },
  ]);
  assert.ok(summaries);
  assert.equal(summaries[0].photo_count, 3);
  assert.equal(summaries[0].rejection_reason, 'Add a clearer sole photo.');

  const drafts = parsePhotoDraftSummaries([
    {
      id: VALID_ID,
      category: 'accessories',
      title: 'Overgrip Pack',
      version: 2,
      status: 'draft',
      photo_count: 2,
    },
  ]);
  assert.ok(drafts);
  assert.equal(drafts[0].photo_count, 2);
  assert.equal(drafts[0].status, 'draft');
});

test('buildListingDraftPatch supports safe category switching in drafts and blocks category changes when disallowed', () => {
  // Switching a draft from rackets -> shoes normalizes offer_type to sale, keeps shoe_size_eu, and clears racket specs
  const switchedToShoes = buildListingDraftPatch(
    'rackets',
    {
      category: 'shoes',
      title: 'Adidas Barricade Padel',
      brand_slug: 'adidas',
      model: 'Barricade Padel',
      condition: 'new',
      offer_type: 'swap',
      price_egp: '5400',
      shoe_size_eu: '43.5',
      racket_year: '2024',
      racket_weight_grams: '365',
      racket_shape: 'diamond',
    },
    { allowCategoryChange: true },
  );
  assert.equal(switchedToShoes.ok, true);
  if (switchedToShoes.ok) {
    assert.equal(switchedToShoes.patch.category, 'shoes');
    assert.equal(switchedToShoes.patch.offer_type, 'sale');
    assert.equal(switchedToShoes.patch.shoe_size_eu, 43.5);
    assert.equal(switchedToShoes.patch.racket_year, null);
    assert.equal(switchedToShoes.patch.racket_weight_grams, null);
    assert.equal(switchedToShoes.patch.racket_shape, null);
  }

  // Same category omits redundant category field in patch
  const unchangedCategory = buildListingDraftPatch(
    'rackets',
    { category: 'rackets', title: 'Bullpadel Vertex 04' },
    { allowCategoryChange: true },
  );
  assert.equal(unchangedCategory.ok, true);
  if (unchangedCategory.ok) {
    assert.equal('category' in unchangedCategory.patch, false);
  }

  // Rejected listings disallow changing category
  const disallowedSwitch = buildListingDraftPatch(
    'rackets',
    { category: 'balls', title: 'Head Pro S+' },
    { allowCategoryChange: false },
  );
  assert.deepEqual(disallowedSwitch, { ok: false, error: 'invalid' });
  assert.equal(
    getListingFieldErrors('rackets', { category: 'balls' }, { allowCategoryChange: false }).category,
    'fieldInvalidChoice',
  );

  // Field-level errors validate against the newly selected draft category
  const shoeErrorOnSwitchedDraft = getListingFieldErrors(
    'rackets',
    { category: 'shoes', shoe_size_eu: '99' },
    { allowCategoryChange: true },
  );
  assert.equal(shoeErrorOnSwitchedDraft.shoe_size_eu, 'fieldInvalidShoeSize');
});

test('isDraftPatchUnchanged detects identical vs modified draft patches for 1-tap submit', () => {
  const sampleListing = parseOwnerListing({
    id: VALID_ID,
    status: 'draft',
    category: 'rackets',
    title: 'Bullpadel Vertex 04',
    brand_slug: 'bullpadel',
    brand_custom: null,
    model: 'Vertex 04',
    description: null,
    governorate_slug: 'cairo',
    district_text: 'New Cairo',
    condition: 'new',
    condition_disclosure: null,
    offer_type: 'sale',
    price_egp: 7500,
    is_negotiable: true,
    swap_preference: null,
    racket_damage_repair_disclosure: null,
    racket_year: null,
    racket_shape: null,
    racket_weight_grams: null,
    racket_purchase_date: null,
    shoe_size_eu: null,
    balls_quantity_packaging: null,
    balls_availability_note: null,
    version: 2,
    content_version: 2,
    last_approved_content_version: null,
    media_ids: [],
  });
  assert.ok(sampleListing);

  const matching = buildListingDraftPatch('rackets', {
    title: 'Bullpadel Vertex 04',
    brand_slug: 'bullpadel',
    model: 'Vertex 04',
    governorate_slug: 'cairo',
    district_text: 'New Cairo',
    condition: 'new',
    offer_type: 'sale',
    price_egp: '7500',
    is_negotiable: 'on',
  });
  assert.equal(matching.ok, true);
  if (matching.ok) {
    assert.equal(isDraftPatchUnchanged(sampleListing, matching.patch), true);
    assert.equal(
      isDraftPatchUnchanged(sampleListing, { ...matching.patch, price_egp: 7200 }),
      false,
    );
    assert.equal(
      isDraftPatchUnchanged(sampleListing, { ...matching.patch, category: 'accessories' }),
      false,
    );
  }
});

test('category-curated brand lists preserve other in every category and enforce category-brand alignment', () => {
  for (const cat of EQUIPMENT_CATEGORIES) {
    const brands = getBrandsForCategory(cat);
    assert.equal(brands.at(-1), 'other', `${cat} must keep 'other' as final brand option`);
    assert.equal(isBrandSupportedForCategory(cat, 'other'), true);
  }

  assert.equal(isBrandSupportedForCategory('shoes', 'asics'), true);
  assert.equal(isBrandSupportedForCategory('shoes', 'joma'), true);
  assert.equal(isBrandSupportedForCategory('shoes', 'mizuno'), true);
  assert.equal(isBrandSupportedForCategory('rackets', 'mizuno'), false);
  assert.equal(isBrandSupportedForCategory('balls', 'starvie'), false);

  // Unsupported brand for category reports field error and rejects direct non-switching patch
  assert.equal(
    getListingFieldErrors('balls', { brand_slug: 'starvie' }).brand_slug,
    'fieldInvalidChoice',
  );
  assert.deepEqual(
    buildListingDraftPatch('balls', { brand_slug: 'starvie' }),
    { ok: false, error: 'invalid' },
  );

  // Switching draft category clears an incompatible brand cleanly instead of failing draft save
  const switched = buildListingDraftPatch(
    'rackets',
    { category: 'balls', brand_slug: 'starvie', title: 'Switched Draft' },
    { allowCategoryChange: true },
  );
  assert.equal(switched.ok, true);
  if (switched.ok) {
    assert.equal(switched.patch.category, 'balls');
    assert.equal(switched.patch.brand_slug, null);
  }
});

test('computeAutoTitle avoids duplicating a leading brand prefix across curated and custom brands', () => {
  assert.equal(computeAutoTitle('rackets', 'nox', '', 'Nox AT10 18k'), 'Nox AT10 18k');
  assert.equal(computeAutoTitle('rackets', 'nox', '', 'nox at10 18k'), 'Nox at10 18k');
  assert.equal(computeAutoTitle('rackets', 'nox', '', 'Nox'), 'Nox');
  assert.equal(computeAutoTitle('rackets', 'bullpadel', '', 'Vertex 04'), 'Bullpadel Vertex 04');
  assert.equal(
    computeAutoTitle('rackets', 'black_crown', '', 'Black Crown Piton 11'),
    'Black Crown Piton 11',
  );
  assert.equal(
    computeAutoTitle('rackets', 'other', 'StarVie', 'StarVie Metheora'),
    'StarVie Metheora',
  );
  // Word boundary keeps non-prefix words intact.
  assert.equal(
    computeAutoTitle('accessories', 'head', '', 'Headband Pro'),
    'Head Headband Pro',
  );
  assert.equal(
    computeAutoTitle('shoes', 'adidas', '', 'Adidas Crazyquick', '42'),
    'Adidas Crazyquick · EU 42',
  );
});
