import assert from 'node:assert/strict';
import test from 'node:test';
import { getRecentSearchesServerSnapshot } from '@/features/marketplace/search-autocomplete';

test('server recent-search snapshot is stable across hydration reads', () => {
  const snapshot = getRecentSearchesServerSnapshot();
  assert.deepEqual(snapshot, []);
  assert.equal(getRecentSearchesServerSnapshot(), snapshot);
});
