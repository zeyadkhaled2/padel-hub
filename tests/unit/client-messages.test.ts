import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  pickPrivateClientMessages,
  pickPublicClientMessages,
  pickShellClientMessages,
} from '@/i18n/client-messages';

for (const locale of ['en', 'ar'] as const) {
  test(`pickPublicClientMessages strips admin/legal/editor bulk for ${locale} while keeping public keys`, () => {
    const raw = readFileSync(`messages/${locale}.json`, 'utf8');
    const all = JSON.parse(raw) as Record<string, unknown>;
    const pub = pickPublicClientMessages(all);

    // Server-only and private namespaces must not leak into public HTML payloads.
    for (const excluded of ['admin', 'legal', 'plans', 'marketing', 'photos', 'analytics', 'notFoundPage', 'community', 'rewards']) {
      assert.equal(excluded in pub, false, `${excluded} should be excluded from public client messages`);
    }

    // Required public slices remain intact.
    assert.ok(pub.shell && pub.market && pub.buyer && pub.feed && pub.publicProfile && pub.welcomeGift);
    assert.deepEqual(Object.keys(pub.featured as Record<string, unknown>).sort(), [
      'badge',
      'contact',
      'heading',
      'rotation',
    ]);
    assert.deepEqual(Object.keys(pub.account as Record<string, unknown>).sort(), [
      'business',
      'governorates',
      'zones',
    ]);
    assert.deepEqual(Object.keys(pub.listingEditor as Record<string, unknown>).sort(), [
      'both',
      'new',
      'sale',
      'shapes',
      'swap',
      'used',
    ]);

    const fullBytes = Buffer.byteLength(JSON.stringify(all), 'utf8');
    const pubBytes = Buffer.byteLength(JSON.stringify(pub), 'utf8');
    assert.ok(
      pubBytes < fullBytes * 0.35,
      `Expected >65% public client message reduction for ${locale}: ${pubBytes} vs ${fullBytes}`,
    );

    // Private scopes retain full required namespaces plus public shell/market keys.
    const authMsgs = pickPrivateClientMessages(all, 'auth');
    assert.equal('saveRequiresSignIn' in (authMsgs.account as Record<string, unknown>), true);
    assert.equal('admin' in authMsgs, false);

    const accountMsgs = pickPrivateClientMessages(all, 'account');
    assert.equal('admin' in accountMsgs, true);
    assert.equal('photos' in accountMsgs, true);
    assert.equal('listingEditor' in accountMsgs, true);
    assert.equal('featured' in accountMsgs, true);

    const adminMsgs = pickPrivateClientMessages(all, 'admin');
    assert.equal('admin' in adminMsgs, true);
    assert.equal('photos' in adminMsgs, true);
    assert.equal('reports' in adminMsgs, true);

    const shellMsgs = pickShellClientMessages(all);
    assert.deepEqual(Object.keys(shellMsgs), ['shell']);
  });
}
