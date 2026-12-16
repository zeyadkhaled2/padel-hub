import assert from 'node:assert/strict';
import test from 'node:test';
import type { FeedPostItem } from '@/features/marketplace/feed-store';
import { matchRacketsForFinder } from '@/features/marketplace/racket-finder-logic';

function makeItem(overrides: Partial<FeedPostItem>): FeedPostItem {
  return {
    id: 'item-1',
    title: 'Test Racket',
    description: null,
    category: 'rackets',
    categoryLabel: 'Rackets',
    condition: 'used',
    conditionLabel: 'Used',
    offerType: 'sale',
    openToSwapLabel: null,
    priceLabel: '5,000 EGP',
    priceEgp: 5000,
    isNegotiable: false,
    negotiableLabel: 'Negotiable',
    locationLabel: 'Cairo',
    relativeTime: 'Today',
    mediaIds: [],
    sellerDisplayName: 'Seller',
    sellerUsername: 'seller',
    sellerAccountType: 'individual',
    sellerBadgeLabel: null,
    sellerAvatarPreset: null,
    whatsappHref: '/api/whatsapp/item-1',
    brandModel: 'Babolat',
    racketShape: null,
    racketWeightGrams: null,
    shapeLabel: null,
    weightLabel: null,
    yearLabel: null,
    shoeSizeLabel: null,
    swapPreference: null,
    ...overrides,
  };
}

test('matchRacketsForFinder ranks budget + shape + weight matches highest', () => {
  const controlLight = makeItem({
    id: 'r1',
    title: 'Control Light',
    priceEgp: 3500,
    racketShape: 'round',
    racketWeightGrams: 355,
  });
  const powerHeavy = makeItem({
    id: 'r2',
    title: 'Power Heavy',
    priceEgp: 9500,
    racketShape: 'diamond',
    racketWeightGrams: 375,
  });
  const balls = makeItem({
    id: 'b1',
    title: 'Padel Balls',
    category: 'balls',
    priceEgp: 400,
  });

  const result = matchRacketsForFinder(
    [powerHeavy, balls, controlLight],
    'beginner',
    'control',
    'low',
  );

  assert.equal(result.isFallback, false);
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0]?.item.id, 'r1');
  assert.equal(result.matches[0]?.budgetMatched, true);
  assert.equal(result.matches[0]?.shapeMatched, true);
  assert.equal(result.matches[0]?.weightMatched, true);
  assert.equal(result.matches[0]?.missingSpecs, false);
});

test('matchRacketsForFinder falls back honestly when specs are missing', () => {
  const noSpecsLow = makeItem({
    id: 'r3',
    title: 'Unlisted Specs Racket',
    priceEgp: 3200,
    racketShape: null,
    racketWeightGrams: null,
  });
  const noSpecsHigh = makeItem({
    id: 'r4',
    title: 'Expensive Racket',
    priceEgp: 9900,
    racketShape: null,
    racketWeightGrams: null,
  });

  const result = matchRacketsForFinder([noSpecsHigh, noSpecsLow], 'intermediate', 'balanced', 'low');

  assert.equal(result.isFallback, true);
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0]?.item.id, 'r3');
  assert.equal(result.matches[0]?.budgetMatched, true);
  assert.equal(result.matches[0]?.missingSpecs, true);
});

test('matchRacketsForFinder returns empty when no rackets exist', () => {
  const balls = makeItem({ id: 'b2', category: 'balls' });
  const result = matchRacketsForFinder([balls], 'advanced', 'power', 'any');

  assert.equal(result.isFallback, false);
  assert.deepEqual(result.matches, []);
});
