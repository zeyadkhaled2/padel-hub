import test from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_SIZE } from '@/lib/domain/equipment';
import { loadFinderInventory } from '@/features/marketplace/finder-inventory';
import type { PublicListing } from '@/features/marketplace/types';
import {
  getCompareSnapshot, getCompareLimitSnapshot, toggleCompareItem, clearCompareItems,
  type CompareEquipmentItem,
} from '@/features/marketplace/compare-store';

test('fourth selection preserves the original three until a user removes one', () => {
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { sessionStorage: {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  } } });
  try {
    const select = (id: string) => toggleCompareItem({ id } as CompareEquipmentItem);
    ['one', 'two', 'three', 'four'].forEach(select);
    assert.deepEqual(getCompareSnapshot().map(a => a.id), ['one', 'two', 'three']);
    assert.equal(getCompareLimitSnapshot(), true);
    select('two');
    assert.equal(getCompareLimitSnapshot(), false);
    select('four');
    assert.deepEqual(getCompareSnapshot().map(a => a.id), ['one', 'three', 'four']);
  } finally {
    clearCompareItems();
    Reflect.deleteProperty(globalThis, 'window');
  }
});

test('finder scans later pages, excludes unavailable gear and returns only public matching fields', async () => {
  const ad = (id: string, status = 'active', category = 'rackets') =>
    ({ id, status, category, title: id, media_ids: ['cover', 'extra'], description: 'not needed' } as PublicListing);
  const calls: number[] = [];
  const result = await loadFinderInventory(async page => {
    calls.push(page);
    return { status: 'ok', total: PAGE_SIZE + 3, items: page === 1
      ? [ad('one'), ad('sold', 'sold'), ad('other', 'active', 'balls'),
        ...Array.from({ length: PAGE_SIZE - 3 }, (_, i) => ad(String(i), 'reserved'))]
      : [ad('one'), ad('new'), ad('traded', 'traded')] };
  });
  assert.deepEqual(calls, [1, 2]);
  assert.deepEqual(result.map(ad => ad.id), ['one', 'new']);
  assert.deepEqual(result[1].media_ids, ['cover']);
  assert.equal('description' in result[0], false);
});

test('finder distinguishes empty from incomplete inventory', async () => {
  assert.deepEqual(await loadFinderInventory(async () => ({ status: 'ok', total: 0, items: [] })), []);
  await assert.rejects(loadFinderInventory(async page => page === 1
    ? { status: 'ok', total: PAGE_SIZE + 1, items: [{ status: 'sold' } as PublicListing] }
    : { status: 'unavailable', total: 0, items: [] }), /unavailable/);
});
