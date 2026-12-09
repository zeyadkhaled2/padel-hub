export type TelegramAdminConfig = {
  botToken: string;
  chatId: string;
};

const BOT_TOKEN_RE = /^\d+:[A-Za-z0-9_-]{20,}$/;
const CHAT_ID_RE = /^-?\d+$/;

export function parseTelegramConfig(
  env: Record<string, string | undefined>,
): TelegramAdminConfig | null {
  const botToken = env.PADELHUB_TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.PADELHUB_TELEGRAM_ADMIN_CHAT_ID?.trim();
  if (!botToken || !chatId) return null;
  if (!BOT_TOKEN_RE.test(botToken) || !CHAT_ID_RE.test(chatId)) return null;
  return { botToken, chatId };
}

export function escapeTelegramHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function isRecentAccountCreation(
  createdAt: string | null | undefined,
  nowMs: number = Date.now(),
  windowMs = 90_000,
): boolean {
  if (!createdAt) return false;
  const createdMs = Date.parse(createdAt);
  if (!Number.isFinite(createdMs)) return false;
  const ageMs = nowMs - createdMs;
  return ageMs >= -5_000 && ageMs <= windowMs;
}

function normalizeOrigin(rawOrigin: string): string {
  return rawOrigin.replace(/\/+$/, '');
}

export function formatPendingListingAlert(input: {
  id: string;
  title: string | null;
  category: string;
  condition: string | null;
  priceEgp: number | null;
  offerType: string | null;
  governorate: string | null;
  origin: string;
  isRelist?: boolean;
}): string {
  const safeOrigin = normalizeOrigin(input.origin);
  const heading = input.isRelist
    ? '🔁 <b>Relisted ad pending review</b>'
    : '⏳ <b>New ad pending review</b>';
  const safeTitle = escapeTelegramHtml(input.title?.trim() || 'Untitled ad');
  const priceText =
    input.priceEgp !== null
      ? `${input.priceEgp.toLocaleString('en-US')} EGP`
      : input.offerType === 'swap'
        ? 'Swap only'
        : 'Price not set';
  const metaParts = [
    input.category,
    input.condition,
    priceText,
    input.governorate,
  ]
    .filter((part): part is string => Boolean(part && part.trim().length > 0))
    .map((part) => escapeTelegramHtml(part.trim()));

  const reviewUrl = `${safeOrigin}/en/admin/listings/${encodeURIComponent(input.id)}`;
  return [
    heading,
    `<b>Title:</b> ${safeTitle}`,
    metaParts.length > 0 ? metaParts.join(' · ') : null,
    `<a href="${escapeTelegramHtml(reviewUrl)}">Review in Admin</a>`,
  ]
    .filter(Boolean)
    .join('\n');
}

export type NewUserAlertInput =
  | {
      kind: 'signup';
      provider: 'google' | 'email';
      origin: string;
    }
  | {
      kind: 'profile';
      displayName: string;
      username: string;
      accountType: string;
      governorate: string;
      origin: string;
    };

export function formatNewUserAlert(input: NewUserAlertInput): string {
  const safeOrigin = normalizeOrigin(input.origin);
  const sellersUrl = `${safeOrigin}/en/admin/sellers`;

  if (input.kind === 'signup') {
    const methodLabel =
      input.provider === 'google' ? 'Google OAuth' : 'Email confirmation';
    return [
      '🆕 <b>New Raketna user</b>',
      `<b>Method:</b> ${escapeTelegramHtml(methodLabel)}`,
      `<a href="${escapeTelegramHtml(sellersUrl)}">Open Admin Sellers</a>`,
    ].join('\n');
  }

  const accountLabel = input.accountType === 'business' ? 'Business' : 'Personal';
  return [
    '👤 <b>New seller profile created</b>',
    `<b>Seller:</b> ${escapeTelegramHtml(input.displayName)} (@${escapeTelegramHtml(input.username)})`,
    `${escapeTelegramHtml(accountLabel)} · ${escapeTelegramHtml(input.governorate)}`,
    `<a href="${escapeTelegramHtml(sellersUrl)}">Open Admin Sellers</a>`,
  ].join('\n');
}
