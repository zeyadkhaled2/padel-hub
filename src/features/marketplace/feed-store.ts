'use client';

import { DEFAULT_MARKETPLACE_VIEW, MARKETPLACE_VIEW_KEY, marketplaceViewCookie, parseMarketplaceView, type MarketplaceView } from './view-preference';

export type { MarketplaceView } from './view-preference';

export interface FeedPostItem {
  id: string;
  title: string;
  description: string | null;
  category: 'rackets' | 'balls' | 'shoes' | 'accessories';
  categoryLabel: string;
  condition: 'new' | 'used';
  conditionLabel: string;
  offerType: 'sale' | 'swap' | 'both';
  openToSwapLabel: string | null;
  priceLabel: string;
  priceEgp?: number | null;
  isNegotiable: boolean;
  negotiableLabel: string;
  locationLabel: string;
  relativeTime: string | null;
  todayLabel?: string | null;
  mediaIds: string[];
  sellerDisplayName: string;
  sellerUsername: string;
  sellerAccountType: 'individual' | 'business';
  sellerBadgeLabel: string | null;
  sellerAvatarPreset?: string | null;
  sellerAvatarMediaId?: string | null;
  whatsappHref: string;
  brandModel?: string | null;
  racketShape?: string | null;
  racketWeightGrams?: number | null;
  shapeLabel?: string | null;
  weightLabel?: string | null;
  yearLabel?: string | null;
  shoeSizeLabel?: string | null;
  swapPreference?: string | null;
}

export interface SavedPostPreview {
  id: string;
  title: string;
  priceLabel: string;
  locationLabel: string;
  mediaId: string | null;
}

const viewListeners = new Set<() => void>();

let cachedViewRaw: string | null | undefined;
let cachedView: MarketplaceView = DEFAULT_MARKETPLACE_VIEW;

function emitView() {
  for (const listener of viewListeners) listener();
}

export function subscribeMarketplaceView(listener: () => void): () => void {
  viewListeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === MARKETPLACE_VIEW_KEY || event.key === null) {
      cachedViewRaw = undefined;
      listener();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }
  return () => {
    viewListeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}

export function getMarketplaceViewSnapshot(initialView: MarketplaceView): MarketplaceView {
  if (typeof window === 'undefined') return initialView;
  try {
    const raw = window.localStorage.getItem(MARKETPLACE_VIEW_KEY);
    if (raw === cachedViewRaw && raw !== null) return cachedView;
    cachedViewRaw = raw;
    cachedView = parseMarketplaceView(raw) ?? initialView;
    return cachedView;
  } catch {
    return cachedViewRaw === undefined ? initialView : cachedView;
  }
}

export function setMarketplaceView(next: MarketplaceView) {
  cachedView = next;
  cachedViewRaw = next;
  if (typeof window !== 'undefined') {
    delete document.documentElement.dataset.marketplaceViewBoot;
    try {
      window.localStorage.setItem(MARKETPLACE_VIEW_KEY, next);
    } catch {
      // Ignore storage quota/privacy errors.
    }
    try {
      document.cookie = marketplaceViewCookie(next, window.location.protocol === 'https:');
    } catch {
      // The current session can still switch layouts when cookies are blocked.
    }
  }
  emitView();
}
