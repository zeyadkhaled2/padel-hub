'use client';

import { useEffect } from 'react';
import { isHistoryScrollDestination } from '@/components/navigation/route-scroll';

export const MARKETPLACE_SCROLL_KEY = 'raketna.scroll_restore.v1';
const MAX_RESTORE_AGE_MS = 10 * 60 * 1000;

export interface SavedMarketplaceScroll {
  url: string;
  scrollY: number;
  listingId?: string;
  savedAt: number;
}

export function readSavedMarketplaceScroll(): SavedMarketplaceScroll | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(MARKETPLACE_SCROLL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedMarketplaceScroll>;
    if (
      typeof parsed.url !== 'string' ||
      typeof parsed.scrollY !== 'number' ||
      typeof parsed.savedAt !== 'number'
    ) {
      return null;
    }
    if (Date.now() - parsed.savedAt > MAX_RESTORE_AGE_MS) {
      window.sessionStorage.removeItem(MARKETPLACE_SCROLL_KEY);
      return null;
    }
    return {
      url: parsed.url,
      scrollY: parsed.scrollY,
      listingId: typeof parsed.listingId === 'string' ? parsed.listingId : undefined,
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

export function saveMarketplaceScroll(listingId?: string) {
  if (typeof window === 'undefined') return;
  try {
    const payload: SavedMarketplaceScroll = {
      url: `${window.location.pathname}${window.location.search}`,
      scrollY: Math.max(0, Math.round(window.scrollY)),
      listingId,
      savedAt: Date.now(),
    };
    window.sessionStorage.setItem(MARKETPLACE_SCROLL_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function MarketplaceScrollRestore() {
  useEffect(() => {
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    const saved = readSavedMarketplaceScroll();

    if (saved && saved.url === currentUrl) {
      try {
        window.sessionStorage.removeItem(MARKETPLACE_SCROLL_KEY);
      } catch {
        // Ignore storage errors.
      }
      if (isHistoryScrollDestination()) {
        requestAnimationFrame(() => {
          if (saved.scrollY > 0) {
            window.scrollTo({ top: saved.scrollY, behavior: 'instant' });
          } else if (saved.listingId) {
            document
              .getElementById(`listing-${saved.listingId}`)
              ?.scrollIntoView({ block: 'center', behavior: 'instant' });
          }
        });
      }
    }

    const handleClickCapture = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      const link = target?.closest('a.listing-card-link, a.card-photo-link, a.feed-post-title-link, a.feed-saved-item-link');
      if (!link) return;
      const card = link.closest('article[data-listing-id]');
      const listingId = card?.getAttribute('data-listing-id') ?? undefined;
      saveMarketplaceScroll(listingId);
    };

    document.addEventListener('click', handleClickCapture, true);
    return () => {
      document.removeEventListener('click', handleClickCapture, true);
    };
  }, []);

  return null;
}
