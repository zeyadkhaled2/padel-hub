export type RecentlyViewedItem = {
  id: string;
  title: string;
  priceEgp: number | null;
  mediaId: string | null;
};

const STORAGE_KEY = 'raketna_recently_viewed_v1';
const MAX_ITEMS = 6;
const EMPTY: RecentlyViewedItem[] = [];

let cachedRaw: string | null | undefined;
let cachedParsed: RecentlyViewedItem[] = EMPTY;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function getRecentlyViewedServerSnapshot(): RecentlyViewedItem[] {
  return EMPTY;
}

export function getRecentlyViewedSnapshot(): RecentlyViewedItem[] {
  if (typeof window === 'undefined') return EMPTY;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = EMPTY;
      return EMPTY;
    }
    cachedParsed = EMPTY;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      cachedParsed = EMPTY;
      return EMPTY;
    }
    cachedParsed = parsed.filter(
      (entry): entry is RecentlyViewedItem =>
        Boolean(entry && typeof entry.id === 'string' && typeof entry.title === 'string' &&
          (entry.priceEgp === null || Number.isFinite(entry.priceEgp)) &&
          (entry.mediaId === null || typeof entry.mediaId === 'string')),
    ).slice(0, MAX_ITEMS);
    return cachedParsed;
  } catch {
    return EMPTY;
  }
}

export function subscribeRecentlyViewed(listener: () => void): () => void {
  listeners.add(listener);
  const sync = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) listener();
  };
  window.addEventListener('storage', sync);
  return () => {
    window.removeEventListener('storage', sync);
    listeners.delete(listener);
  };
}

export function recordRecentlyViewed(item: RecentlyViewedItem): void {
  if (typeof window === 'undefined') return;
  try {
    const current = getRecentlyViewedSnapshot().filter((entry) => entry.id !== item.id);
    const next = [item, ...current].slice(0, MAX_ITEMS);
    const raw = JSON.stringify(next);
    window.localStorage.setItem(STORAGE_KEY, raw);
    cachedRaw = raw;
    cachedParsed = next;
    notify();
  } catch {
    // Ignore private-browsing storage quota errors.
  }
}

export function clearRecentlyViewed(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    cachedRaw = null;
    cachedParsed = EMPTY;
    notify();
  } catch {
    // Ignore storage errors.
  }
}
