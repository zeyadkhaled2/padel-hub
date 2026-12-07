import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildModerationDecisionEmail,
  escapeHtml,
  parseModerationEmailConfig,
  sendResendEmail,
} from '@/lib/notifications/moderation-email';
import { isListingWithdrawable } from '@/lib/domain/equipment';

const LISTING_ID = '22222222-2222-4222-8222-222222222222';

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

test('parseModerationEmailConfig requires valid API key and rejects header control chars', () => {
  assert.equal(parseModerationEmailConfig({}), null);
  assert.equal(parseModerationEmailConfig({ PADELHUB_RESEND_API_KEY: '   ' }), null);
  assert.equal(parseModerationEmailConfig({ PADELHUB_RESEND_API_KEY: 're_bad key' }), null);
  assert.equal(
    parseModerationEmailConfig({
      PADELHUB_RESEND_API_KEY: 're_test_123',
      PADELHUB_EMAIL_FROM: "Raketna <hi@raketna.com>\r\nBcc: attacker@example.com",
    }),
    null,
  );

  assert.deepEqual(parseModerationEmailConfig({ RESEND_API_KEY: 're_fallback_456' }), {
    apiKey: 're_fallback_456',
    from: 'Raketna <notifications@raketna.com>',
    replyTo: 'support@raketna.com',
  });

  assert.deepEqual(
    parseModerationEmailConfig({
      PADELHUB_RESEND_API_KEY: ' re_primary_789 ',
      PADELHUB_EMAIL_FROM: 'Raketna <hello@raketna.com>',
      PADELHUB_EMAIL_REPLY_TO: 'ops@raketna.com',
    }),
    {
      apiKey: 're_primary_789',
      from: 'Raketna <hello@raketna.com>',
      replyTo: 'ops@raketna.com',
    },
  );
});

test('escapeHtml neutralizes HTML tags and quotes', () => {
  assert.equal(
    escapeHtml(`<script>alert("xss")</script> & 'quoted'`),
    '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;quoted&#39;',
  );
});

test('buildModerationDecisionEmail generates bilingual approve & reject emails with strict escaping', () => {
  const approved = buildModerationDecisionEmail({
    decision: 'approve',
    appOrigin: 'https://raketna.com/',
    listingId: LISTING_ID,
    listingVersion: 4,
    listingTitle: 'Head <Delta> "Motion"',
    sellerDisplayName: 'Nadia <Courtside>',
  });

  assert.equal(approved.idempotencyKey, `moderation-${LISTING_ID}-v4-approve`);
  assert.match(approved.subject, /Your listing is live on Raketna/);
  assert.match(approved.subject, /إعلانك منشور الآن على راكتنا/);
  assert.ok(approved.html.includes(`https://raketna.com/en/equipment/${LISTING_ID}`));
  assert.ok(approved.html.includes(`https://raketna.com/ar/equipment/${LISTING_ID}`));
  assert.ok(approved.html.includes('https://raketna.com/en/account/listings'));
  assert.ok(approved.html.includes('Head &lt;Delta&gt; &quot;Motion&quot;'));
  assert.ok(approved.html.includes('Nadia &lt;Courtside&gt;'));
  assert.equal(approved.html.includes('<Delta>'), false);

  const rejected = buildModerationDecisionEmail({
    decision: 'reject',
    appOrigin: 'https://raketna.com',
    listingId: LISTING_ID,
    listingVersion: 5,
    listingTitle: 'Bullpadel Vertex 04',
    sellerDisplayName: 'Ziad',
    reason: 'Show frame bumper clearly <img src=x onerror=alert(1)>',
  });

  assert.equal(rejected.idempotencyKey, `moderation-${LISTING_ID}-v5-reject`);
  assert.match(rejected.subject, /Changes requested/);
  assert.match(rejected.subject, /مطلوب تعديل/);
  assert.ok(rejected.html.includes(`https://raketna.com/en/account/listings/${LISTING_ID}`));
  assert.ok(rejected.html.includes(`https://raketna.com/ar/account/listings/${LISTING_ID}`));
  assert.ok(rejected.html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.equal(rejected.html.includes('<img'), false);
});

test('sendResendEmail posts expected headers/body and fails open on errors', async () => {
  const config = {
    apiKey: 're_test_key',
    from: 'Raketna <notifications@raketna.com>',
    replyTo: 'support@raketna.com',
  };
  const payload = buildModerationDecisionEmail({
    decision: 'approve',
    appOrigin: 'https://raketna.com',
    listingId: LISTING_ID,
    listingVersion: 2,
    listingTitle: 'Nox AT10',
    sellerDisplayName: 'Omar',
  });

  let capturedUrl = '';
  let capturedInit: RequestInit | undefined;
  const okResult = await sendResendEmail(
    config,
    'seller@example.com',
    payload,
    (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response('{"id":"email_1"}', { status: 200 });
    }) as typeof fetch,
  );

  assert.deepEqual(okResult, { ok: true, httpStatus: 200 });
  assert.equal(capturedUrl, 'https://api.resend.com/emails');
  assert.equal(capturedInit?.method, 'POST');
  const headers = capturedInit?.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Bearer re_test_key');
  assert.equal(headers['Idempotency-Key'], payload.idempotencyKey);
  const parsedBody = JSON.parse(String(capturedInit?.body));
  assert.deepEqual(parsedBody.to, ['seller@example.com']);
  assert.equal(parsedBody.reply_to, 'support@raketna.com');

  const httpFailResult = await sendResendEmail(
    config,
    'seller@example.com',
    payload,
    (async () => new Response('rate limited', { status: 429 })) as typeof fetch,
  );
  assert.deepEqual(httpFailResult, { ok: false, httpStatus: 429 });

  const networkFailResult = await sendResendEmail(
    config,
    'seller@example.com',
    payload,
    (async () => {
      throw new Error('ECONNRESET');
    }) as typeof fetch,
  );
  assert.deepEqual(networkFailResult, { ok: false, httpStatus: null });
});
