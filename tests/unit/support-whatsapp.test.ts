import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSupportContactApiHref,
  buildSupportWhatsAppMessage,
  buildSupportWhatsAppUrl,
  getSupportWhatsAppPhone,
  isSupportWhatsAppConfigured,
  normalizeOptionalUsername,
  parseSupportTopic,
} from '@/features/legal/support-whatsapp';

test('parseSupportTopic normalizes allowed topics and defaults safely', () => {
  assert.equal(parseSupportTopic('starter'), 'starter');
  assert.equal(parseSupportTopic('pro'), 'pro');
  assert.equal(parseSupportTopic('request'), 'request');
  assert.equal(parseSupportTopic('general'), 'general');
  assert.equal(parseSupportTopic('unknown'), 'general');
  assert.equal(parseSupportTopic(null), 'general');
});

test('getSupportWhatsAppPhone validates E.164 format and fails closed', () => {
  assert.equal(getSupportWhatsAppPhone({}), null);
  assert.equal(getSupportWhatsAppPhone({ PADELHUB_SUPPORT_WHATSAPP_E164: '' }), null);
  assert.equal(getSupportWhatsAppPhone({ PADELHUB_SUPPORT_WHATSAPP_E164: '01001234567' }), null);
  assert.equal(
    getSupportWhatsAppPhone({ PADELHUB_SUPPORT_WHATSAPP_E164: ' +201001234567 ' }),
    '+201001234567',
  );
  assert.equal(isSupportWhatsAppConfigured({}), false);
  assert.equal(isSupportWhatsAppConfigured({ PADELHUB_SUPPORT_WHATSAPP_E164: '+201001234567' }), true);
});

test('buildSupportWhatsAppUrl and buildSupportContactApiHref build structured EN/AR links', () => {
  const enStarter = buildSupportWhatsAppUrl({
    phone: '+201001234567',
    topic: 'starter',
    locale: 'en',
  });
  assert.ok(enStarter?.startsWith('https://wa.me/201001234567?text='));
  const enText = new URL(enStarter!).searchParams.get('text') ?? '';
  assert.ok(enText.includes('30-day free Starter trial (up to 40 ads)'));
  assert.ok(enText.includes('Account: @ (or "not signed up yet")'));
  assert.ok(enText.includes('Coach / shop name:'));
  assert.ok(enText.includes('Approx. items to list:'));

  const enStarterSignedIn = buildSupportWhatsAppUrl({
    phone: '+201001234567',
    topic: 'starter',
    locale: 'en',
    username: '@Coach_Ziad',
  });
  const enSignedInText = new URL(enStarterSignedIn!).searchParams.get('text') ?? '';
  assert.ok(enSignedInText.includes('Account: @coach_ziad'));

  const arPro = buildSupportWhatsAppUrl({
    phone: '+201001234567',
    topic: 'pro',
    locale: 'ar',
    username: 'bad handle!!',
  });
  assert.ok(arPro?.startsWith('https://wa.me/201001234567?text='));
  const arText = new URL(arPro!).searchParams.get('text') ?? '';
  assert.ok(arText.includes('Pro'));
  assert.ok(arText.includes('٣٠ يوم'));
  assert.ok(arText.includes('١٠٠ إعلان'));
  assert.ok(arText.includes('الحساب: @ (أو "لسه مسجلتش")'));

  const enRequest = buildSupportWhatsAppMessage('request', 'en', null, 'Nox AT10');
  assert.ok(enRequest.includes('Nox AT10'));
  const arRequest = buildSupportWhatsAppMessage('request', 'ar', null, 'Padel shoes · EU 44');
  assert.ok(arRequest.includes('Padel shoes · EU 44'));

  const arGeneralSignedIn = buildSupportWhatsAppMessage('general', 'ar', 'padel_club');
  assert.ok(arGeneralSignedIn.includes('@padel_club'));
  const enGeneralGuest = buildSupportWhatsAppMessage('general', 'en');
  assert.ok(!enGeneralGuest.includes('@'));

  assert.equal(normalizeOptionalUsername('  @My_Shop_1  '), 'my_shop_1');
  assert.equal(normalizeOptionalUsername('ab'), null);

  assert.equal(
    buildSupportWhatsAppUrl({ phone: 'invalid', topic: 'general', locale: 'en' }),
    null,
  );
  assert.equal(
    buildSupportContactApiHref('starter', 'ar'),
    '/api/support-contact?plan=starter&locale=ar',
  );
});
