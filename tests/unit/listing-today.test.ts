import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ListingPlaceTime } from '@/features/marketplace/listing-place-time';
import { isPublishedTodayInCairo } from '@/lib/format';

test('winter Cairo midnight resets Today even for an ad posted one millisecond ago', () => {
  const midnight = Date.parse('2026-12-20T22:00:00.000Z');
  const next = '2026-12-20T22:00:00.000Z';
  const prior = '2026-12-20T21:59:59.999Z';
  assert.equal(isPublishedTodayInCairo(prior, midnight - 1), true);
  assert.equal(isPublishedTodayInCairo(prior, midnight), false);
  assert.equal(isPublishedTodayInCairo(next, midnight), true);
  assert.equal(isPublishedTodayInCairo(next, midnight - 1), false);
});

test('Cairo uses its daylight-saving offset in summer, not a fixed UTC offset', () => {
  const midnight = Date.parse('2026-07-01T21:00:00.000Z');
  assert.equal(isPublishedTodayInCairo('2026-07-01T20:59:59.999Z', midnight), false);
  assert.equal(isPublishedTodayInCairo('2026-07-01T21:00:00.000Z', midnight), true);
  assert.equal(isPublishedTodayInCairo('2026-07-02T00:59:00+03:00', midnight + 3_600_000), true);
});

test('missing, invalid or future dates never produce Today', () => {
  const now = Date.parse('2026-12-21T08:00:00Z');
  for (const value of [null, undefined, '', 'invalid', '2026-12-21T08:00:01Z']) {
    assert.equal(isPublishedTodayInCairo(value, now), false);
  }
  assert.equal(isPublishedTodayInCairo('2026-12-21T07:59:59Z', Number.NaN), false);
});

test('Today is plain bidi-safe metadata and renders a dot only when a place also exists', () => {
  const withPlace = renderToStaticMarkup(createElement(ListingPlaceTime, {
    locationLabel: 'القاهرة', timeLabel: 'اليوم', today: true, showPin: true,
  }));
  assert.match(withPlace, /data-listing-today="true"/);
  assert.match(withPlace, /aria-hidden="true">·/);
  assert.match(withPlace, /<bdi>اليوم<\/bdi>/);
  assert.match(withPlace, /<svg/);
  const noPlace = renderToStaticMarkup(createElement(ListingPlaceTime, {
    locationLabel: '  ', timeLabel: 'Today', today: true, showPin: true,
  }));
  assert.doesNotMatch(noPlace, /separator|<svg/);
  assert.match(noPlace, /<bdi>Today<\/bdi>/);
  const noDate = renderToStaticMarkup(createElement(ListingPlaceTime, {locationLabel: 'Cairo'}));
  assert.doesNotMatch(noDate, /separator|data-listing-today/);
  assert.equal(renderToStaticMarkup(createElement(ListingPlaceTime)), '');
});
