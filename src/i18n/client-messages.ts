type MessageMap = Record<string, unknown>;

const PUBLIC_FULL_NAMESPACES = [
  'shell',
  'market',
  'buyer',
  'feed',
  'publicProfile',
  'reports',
  'clarityConsent',
  'feedbackGroup',
  'iosInterest',
  'welcomeGift',
  'categoryPreview',
  'categoryShowcase',
] as const;

function pickKeys(source: unknown, keys: readonly string[]): MessageMap {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return {};
  const record = source as MessageMap;
  const picked: MessageMap = {};
  for (const key of keys) {
    if (key in record) picked[key] = record[key];
  }
  return picked;
}

/**
 * Returns only the translation namespaces actually consumed by Client Components
 * on public pages (/, /equipment/[id], /@handle, /about, /plans, legal pages).
 * Excludes server-only namespaces (legal, plans, marketing, analytics, notFoundPage)
 * and private/admin/editor strings (~110-150 KB saved per public HTML response).
 */
export function pickPublicClientMessages(allMessages: MessageMap): MessageMap {
  const result = pickKeys(allMessages, PUBLIC_FULL_NAMESPACES);
  result.featured = pickKeys(allMessages.featured, ['heading', 'rotation', 'badge', 'contact']);
  result.account = pickKeys(allMessages.account, ['governorates', 'zones', 'business']);
  result.listingEditor = pickKeys(allMessages.listingEditor, [
    'new',
    'used',
    'sale',
    'swap',
    'both',
    'shapes',
  ]);
  return result;
}

export function pickShellClientMessages(allMessages: MessageMap): MessageMap {
  return pickKeys(allMessages, ['shell']);
}

export type PrivateClientMessageScope = 'auth' | 'account' | 'admin' | 'community';

export function pickPrivateClientMessages(
  allMessages: MessageMap,
  scope: PrivateClientMessageScope,
): MessageMap {
  const base = pickPublicClientMessages(allMessages);
  if (scope === 'auth') {
    return { ...base, ...pickKeys(allMessages, ['account']) };
  }
  if (scope === 'community') {
    return { ...base, ...pickKeys(allMessages, ['community', 'rewards']) };
  }
  if (scope === 'account') {
    return {
      ...base,
      ...pickKeys(allMessages, ['account', 'listingEditor', 'photos', 'featured', 'admin', 'rewards']),
    };
  }
  return {
    ...base,
    ...pickKeys(allMessages, ['admin', 'account', 'featured', 'photos', 'reports', 'community', 'rewards']),
  };
}
