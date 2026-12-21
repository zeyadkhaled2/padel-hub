'use client';

const RECENT_KEY = 'raketna_recent_searches';
const MAX_RECENT = 5;
const EMPTY_RECENT: readonly string[] = [];
const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedList: readonly string[] = EMPTY_RECENT;

export interface BilingualSuggestion {
  query: string;
  labelEn: string;
  labelAr: string;
  aliases: readonly string[];
}

export const BILINGUAL_SEARCH_SUGGESTIONS: readonly BilingualSuggestion[] = [
  { query: 'Babolat', labelEn: 'Babolat', labelAr: 'بابولات (Babolat)', aliases: ['babolat', 'بابولات', 'بابولا', 'viper', 'فايبر'] },
  { query: 'Bullpadel', labelEn: 'Bullpadel', labelAr: 'بولبادل (Bullpadel)', aliases: ['bullpadel', 'بولبادل', 'بول بادل', 'vertex', 'فيرتكس', 'hack', 'هاك'] },
  { query: 'Adidas', labelEn: 'Adidas Metalbone', labelAr: 'أديداس ميتالبون (Adidas)', aliases: ['adidas', 'اديداس', 'أديداس', 'metalbone', 'ميتالبون', 'adipower'] },
  { query: 'Head', labelEn: 'Head', labelAr: 'هيد (Head)', aliases: ['head', 'هيد', 'extreme', 'speed', 'delta', 'اكستريم'] },
  { query: 'NOX', labelEn: 'NOX AT10', labelAr: 'نوكس AT10 (NOX)', aliases: ['nox', 'نوكس', 'at10', 'ml10', 'tapia'] },
  { query: 'Asics', labelEn: 'Asics shoes', labelAr: 'أحذية أسيكس (Asics)', aliases: ['asics', 'اسيكس', 'أسيكس', 'shoes', 'حذاء', 'كوتشي'] },
  { query: 'Balls', labelEn: 'Padel balls', labelAr: 'كور بادل', aliases: ['balls', 'كور', 'كرات', 'pro s'] },
];

export function getRecentSearchesSnapshot(): readonly string[] {
  if (typeof window === 'undefined') return cachedList;
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (raw === cachedRaw) return cachedList;
    cachedRaw = raw;
    if (!raw) {
      cachedList = [];
      return cachedList;
    }
    const parsed = JSON.parse(raw);
    cachedList = Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, MAX_RECENT)
      : [];
    return cachedList;
  } catch {
    return cachedList;
  }
}

export function getRecentSearchesServerSnapshot(): readonly string[] {
  return EMPTY_RECENT;
}

export function subscribeRecentSearches(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emitRecent() {
  for (const listener of listeners) listener();
}

export function saveRecentSearch(term: string) {
  if (typeof window === 'undefined') return;
  const normalized = term.trim();
  if (!normalized) return;
  try {
    const current = getRecentSearchesSnapshot().filter(
      (item) => item.toLowerCase() !== normalized.toLowerCase(),
    );
    const next = [normalized, ...current].slice(0, MAX_RECENT);
    const raw = JSON.stringify(next);
    window.localStorage.setItem(RECENT_KEY, raw);
    cachedRaw = raw;
    cachedList = next;
    emitRecent();
  } catch {
    // Ignore storage errors in private mode.
  }
}

export function removeRecentSearch(term: string) {
  if (typeof window === 'undefined') return;
  try {
    const next = getRecentSearchesSnapshot().filter((item) => item !== term);
    const raw = JSON.stringify(next);
    window.localStorage.setItem(RECENT_KEY, raw);
    cachedRaw = raw;
    cachedList = next;
    emitRecent();
  } catch {
    // Ignore storage errors.
  }
}

export function clearRecentSearches() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(RECENT_KEY);
    cachedRaw = null;
    cachedList = [];
    emitRecent();
  } catch {
    // Ignore storage errors.
  }
}

export function filterBilingualSuggestions(query: string): readonly BilingualSuggestion[] {
  const q = query.trim().toLowerCase();
  if (!q) return BILINGUAL_SEARCH_SUGGESTIONS.slice(0, 5);
  return BILINGUAL_SEARCH_SUGGESTIONS.filter(
    (item) =>
      item.query.toLowerCase().includes(q) ||
      item.labelEn.toLowerCase().includes(q) ||
      item.labelAr.toLowerCase().includes(q) ||
      item.aliases.some((alias) => alias.includes(q) || q.includes(alias)),
  ).slice(0, 5);
}
