import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeTelegramHtml,
  formatNewUserAlert,
  formatPendingListingAlert,
  isRecentAccountCreation,
  parseTelegramConfig,
} from '@/server/notifications/telegram-format';

test('parseTelegramConfig validates bot token format, numeric chat IDs, and missing env vars', () => {
  assert.deepEqual(
    parseTelegramConfig({
      PADELHUB_TELEGRAM_BOT_TOKEN: ' 123456789:AAExample_BotToken1234567890 ',
      PADELHUB_TELEGRAM_ADMIN_CHAT_ID: ' 987654321 ',
    }),
    {
      botToken: '123456789:AAExample_BotToken1234567890',
      chatId: '987654321',
    },
  );

  // Negative group/channel chat IDs are valid.
  assert.deepEqual(
    parseTelegramConfig({
      PADELHUB_TELEGRAM_BOT_TOKEN: '123456789:AAExample_BotToken1234567890',
      PADELHUB_TELEGRAM_ADMIN_CHAT_ID: '-1001234567890',
    }),
    {
      botToken: '123456789:AAExample_BotToken1234567890',
      chatId: '-1001234567890',
    },
  );

  assert.equal(parseTelegramConfig({}), null);
  assert.equal(
    parseTelegramConfig({
      PADELHUB_TELEGRAM_BOT_TOKEN: 'not-a-valid-token',
      PADELHUB_TELEGRAM_ADMIN_CHAT_ID: '987654321',
    }),
    null,
  );
  assert.equal(
    parseTelegramConfig({
      PADELHUB_TELEGRAM_BOT_TOKEN: '123456789:AAExample_BotToken1234567890',
      PADELHUB_TELEGRAM_ADMIN_CHAT_ID: '@channel_name',
    }),
    null,
  );
});

test('escapeTelegramHtml escapes unsafe HTML entities safely', () => {
  assert.equal(
    escapeTelegramHtml('Nox <AT10> & "18k"'),
    'Nox &lt;AT10&gt; &amp; &quot;18k&quot;',
  );
});

test('isRecentAccountCreation matches newly minted users within bounded window only', () => {
  const now = Date.parse('2026-12-09T14:00:00Z');
  assert.equal(isRecentAccountCreation('2026-12-09T13:59:10Z', now), true);
  assert.equal(isRecentAccountCreation('2026-12-09T13:55:00Z', now), false);
  assert.equal(isRecentAccountCreation('2026-12-09T14:00:30Z', now), false);
  assert.equal(isRecentAccountCreation('not-a-date', now), false);
  assert.equal(isRecentAccountCreation(null, now), false);
});

test('formatPendingListingAlert formats sale/swap/relist alerts with escaped titles and admin URL', () => {
  const saleAlert = formatPendingListingAlert({
    id: 'cf02fa1e-8d17-400a-bd30-965a8de64112',
    title: 'Nox <AT10> & Pro',
    category: 'rackets',
    condition: 'used',
    priceEgp: 3850,
    offerType: 'sale',
    governorate: 'cairo',
    origin: 'https://raketna.com/',
  });
  assert.equal(saleAlert.includes('New ad pending review'), true);
  assert.equal(saleAlert.includes('Nox &lt;AT10&gt; &amp; Pro'), true);
  assert.equal(saleAlert.includes('rackets · used · 3,850 EGP · cairo'), true);
  assert.equal(
    saleAlert.includes('https://raketna.com/en/admin/listings/cf02fa1e-8d17-400a-bd30-965a8de64112'),
    true,
  );

  const relistSwapAlert = formatPendingListingAlert({
    id: 'cf02fa1e-8d17-400a-bd30-965a8de64112',
    title: 'Bullpadel Vertex',
    category: 'rackets',
    condition: 'used',
    priceEgp: null,
    offerType: 'swap',
    governorate: 'giza',
    origin: 'https://raketna.com',
    isRelist: true,
  });
  assert.equal(relistSwapAlert.includes('Relisted ad pending review'), true);
  assert.equal(relistSwapAlert.includes('Swap only'), true);
});

test('formatNewUserAlert formats signup and profile creation alerts without leaking PII', () => {
  const googleSignup = formatNewUserAlert({
    kind: 'signup',
    provider: 'google',
    origin: 'https://raketna.com',
  });
  assert.equal(googleSignup.includes('New Raketna user'), true);
  assert.equal(googleSignup.includes('Google OAuth'), true);
  assert.equal(googleSignup.includes('https://raketna.com/en/admin/sellers'), true);

  const emailSignup = formatNewUserAlert({
    kind: 'signup',
    provider: 'email',
    origin: 'https://raketna.com',
  });
  assert.equal(emailSignup.includes('Email confirmation'), true);

  const profileAlert = formatNewUserAlert({
    kind: 'profile',
    displayName: 'Coach <Ziad>',
    username: 'zouza',
    accountType: 'business',
    governorate: 'giza',
    origin: 'https://raketna.com',
  });
  assert.equal(profileAlert.includes('New seller profile created'), true);
  assert.equal(profileAlert.includes('Coach &lt;Ziad&gt; (@zouza)'), true);
  assert.equal(profileAlert.includes('Business · giza'), true);
  assert.equal(profileAlert.includes('https://raketna.com/en/admin/sellers'), true);
});
