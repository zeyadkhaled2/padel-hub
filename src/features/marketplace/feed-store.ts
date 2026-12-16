'use client';

export type MarketplaceView = 'feed' | 'grid';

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
  mediaIds: string[];
  sellerDisplayName: string;
  sellerUsername: string;
  sellerAccountType: 'individual' | 'business';
  sellerBadgeLabel: string | null;
  sellerAvatarPreset?: string | null;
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

const VIEW_STORAGE_KEY = 'raketna_marketplace_view';

const viewListeners = new Set<() => void>();

let cachedViewRaw: string | null | undefined;
let cachedView: MarketplaceView = 'feed';

function emitView() {
  for (const listener of viewListeners) listener();
}

export function subscribeMarketplaceView(listener: () => void): () => void {
  viewListeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === VIEW_STORAGE_KEY) {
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

export function getMarketplaceViewSnapshot(): MarketplaceView {
  if (typeof window === 'undefined') return 'feed';
  try {
    const raw = window.localStorage.getItem(VIEW_STORAGE_KEY);
    if (raw === cachedViewRaw) return cachedView;
    cachedViewRaw = raw;
    cachedView = raw === 'grid' ? 'grid' : 'feed';
    return cachedView;
  } catch {
    return cachedView;
  }
}

export function getMarketplaceViewServerSnapshot(): MarketplaceView {
  return 'feed';
}

export function setMarketplaceView(next: MarketplaceView) {
  cachedView = next;
  cachedViewRaw = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota/privacy errors.
    }
  }
  emitView();
}
