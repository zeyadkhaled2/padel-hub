import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSupportContactApiHref,
  buildSupportWhatsAppUrl,
  getSupportWhatsAppPhone,
  isSupportWhatsAppConfigured,
  parseSupportTopic,
} from '@/features/legal/support-whatsapp';

test('parseSupportTopic normalizes allowed topics and defaults safely', () => {
  assert.equal(parseSupportTopic('starter'), 'starter');
  assert.equal(parseSupportTopic('pro'), 'pro');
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

test('buildSupportWhatsAppUrl and buildSupportContactApiHref build safe EN/AR links', () => {
  const enStarter = buildSupportWhatsAppUrl({
    phone: '+201001234567',
    topic: 'starter',
    locale: 'en',
  });
  assert.ok(enStarter?.startsWith('https://wa.me/201001234567?text='));
  const enText = new URL(enStarter!).searchParams.get('text') ?? '';
  assert.ok(enText.includes('Starter plan'));
  assert.ok(enText.includes('14-day free trial'));

  const arPro = buildSupportWhatsAppUrl({
    phone: '+201001234567',
    topic: 'pro',
    locale: 'ar',
  });
  assert.ok(arPro?.startsWith('https://wa.me/201001234567?text='));
  const arText = new URL(arPro!).searchParams.get('text') ?? '';
  assert.ok(arText.includes('Pro'));
  assert.ok(arText.includes('١٤ يومًا'));

  assert.equal(
    buildSupportWhatsAppUrl({ phone: 'invalid', topic: 'general', locale: 'en' }),
    null,
  );
  assert.equal(
    buildSupportContactApiHref('starter', 'ar'),
    '/api/support-contact?plan=starter&locale=ar',
  );
});
