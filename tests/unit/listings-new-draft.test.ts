import test from 'node:test';
import assert from 'node:assert/strict';
import { getCategoryConfig, type EquipmentCategory } from '@/lib/domain/equipment';
import { blankListing, newDraftHasDetails, newDraftRecoveryKey, parseNewDraftRecovery, recoverableListingValues } from '@/features/listings/new-draft';
import { buildListingDraftPatch } from '@/features/listings/validation';

const profile = { governorate_slug: 'cairo', district_text: 'Nasr City' } as const;
const defaults = (category: EquipmentCategory) => ({
  governorate_slug: profile.governorate_slug,
  district_text: profile.district_text,
  offer_type: getCategoryConfig(category).defaultOfferType,
});

test('new editor uses no database identity and ignores category/profile defaults', () => {
  for (const category of ['rackets', 'balls', 'shoes', 'accessories'] as const) {
    const editor = blankListing(category);
    assert.equal(editor.id, '');
    assert.equal(editor.version, 0);
    const patch = buildListingDraftPatch(category, { category, ...defaults(category), title: '  ' });
    assert.ok(patch.ok);
    assert.equal(newDraftHasDetails(category, patch.patch, profile), false);
  }
});

test('first meaningful detail (including a changed location or offer) warrants draft identity', () => {
  const edits: Record<string, string>[] = [{ model: '  Hack 04  ' }, { offer_type: 'swap' }, { district_text: 'Maadi' }];
  for (const changed of edits) {
    const patch = buildListingDraftPatch('rackets', { ...defaults('rackets'), ...changed });
    assert.ok(patch.ok);
    assert.equal(newDraftHasDetails('rackets', patch.patch, profile), true);
  }
});


test('pre-identity recovery has an owner scope, durable outgoing marker and a safe field allowlist', () => {
  assert.notEqual(newDraftRecoveryKey('owner-a', 'rackets'), newDraftRecoveryKey('owner-b', 'rackets'));
  assert.notEqual(newDraftRecoveryKey('owner-a', 'rackets'), newDraftRecoveryKey('owner-a', 'balls'));
  const values = recoverableListingValues(Object.entries({
    title: 'My gear', category: 'rackets', id: 'a-record', whatsapp: '+201012345678',
    auth_token: 'never-store', bogus: new Blob(), description: 'x'.repeat(4001),
  }));
  assert.deepEqual(values, { title: 'My gear', category: 'rackets' });
  assert.deepEqual(parseNewDraftRecovery(JSON.stringify({ outgoing: true, values })), { outgoing: true, values });
  assert.equal(parseNewDraftRecovery('{"outgoing":"false","values":{}}'), null);
});

test('recovery keeps operation UUID and original category through reload after edits', () => {
  const attempt = { id: '11111111-1111-4111-8111-111111111111', category: 'rackets' };
  const values = { title: 'Later change', category: 'shoes' };
  assert.deepEqual(parseNewDraftRecovery(JSON.stringify({ outgoing: true, values, attempt })), { outgoing: true, values, attempt });
  assert.deepEqual(parseNewDraftRecovery(JSON.stringify({ outgoing: true, values, attempt: { ...attempt, id: 'not-a-uuid' } })), { outgoing: true, values });
  assert.deepEqual(parseNewDraftRecovery(JSON.stringify({ outgoing: false, values, attempt })), { outgoing: false, values });
});
