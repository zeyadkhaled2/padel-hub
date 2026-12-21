'use client';

import { useEffect, useRef } from 'react';
import { isHistoryScrollDestination } from '@/components/navigation/route-scroll';

export const MARKETPLACE_SCROLL_KEY = 'raketna.scroll_restore.v1';
const MAX_RESTORE_AGE_MS = 10 * 60 * 1000;
const RESTORE_TIMEOUT_MS = 2_500;
const POSITION_EPSILON = 1;
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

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

let usedInitialDocumentBack = false;

function isInitialDocumentBack(saved: SavedMarketplaceScroll) {
  if (usedInitialDocumentBack || saved.savedAt >= performance.timeOrigin) return false;
  const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (entry?.type !== 'back_forward') return false;
  const initial = new URL(entry.name, window.location.origin);
  return initial.origin === window.location.origin && initial.pathname + initial.search === saved.url;
}

// Next can mount the marketplace before the streamed Grid/Feed has enough
// height; a premature scrollTo would clamp and permanently consume the record.
function restoreWhenReady(
  saved: SavedMarketplaceScroll,
  section: HTMLElement,
  initialDocumentBack: boolean,
): () => void {
  const href = window.location.href;
  const root = document.documentElement;
  const isMarketplace = section.matches('.market-section');
  let workspace: Element | null = null;
  let frame = 0;
  let deadline = 0;
  let disposed = false;

  function stop(consume: boolean) {
    if (disposed) return;
    disposed = true;
    window.cancelAnimationFrame(frame);
    window.clearTimeout(deadline);
    resize.disconnect();
    mutation.disconnect();
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('popstate', navigation);
    window.removeEventListener('wheel', userScroll, true);
    window.removeEventListener('touchmove', userScroll, true);
    window.removeEventListener('keydown', keyboardScroll);
    window.removeEventListener('pointerdown', scrollbarPointer, true);
    if (!consume) return;

    // Don't remove a newer click's return position during navigation.
    const current = readSavedMarketplaceScroll();
    if (
      current?.savedAt === saved.savedAt &&
      current.url === saved.url &&
      current.scrollY === saved.scrollY &&
      current.listingId === saved.listingId
    ) {
      try { sessionStorage.removeItem(MARKETPLACE_SCROLL_KEY); } catch { /* Storage is optional. */ }
    }
  }

  function navigation() {
    if (window.location.href !== href) stop(false);
  }

  function userScroll(event: Event) {
    if (event.isTrusted) stop(true);
  }

  function keyboardScroll(event: KeyboardEvent) {
    if (!SCROLL_KEYS.has(event.key) || event.defaultPrevented) return;
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, select, button, [contenteditable]:not([contenteditable="false"])')) return;
    userScroll(event);
  }

  function scrollbarPointer(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const gutter = window.innerWidth - root.clientWidth;
    if (gutter <= 0) return;
    const left = root.clientLeft >= gutter;
    if (left ? event.clientX < gutter : event.clientX >= root.clientWidth) userScroll(event);
  }

  function targetPosition(): number | null {
    const active = isMarketplace ? section.querySelector('[data-marketplace-view]') : section;
    if (active !== workspace) {
      if (workspace) resize.unobserve(workspace);
      if (active) resize.observe(active);
      workspace = active;
    }
    if (!active || !active.getClientRects().length || getComputedStyle(active).visibility !== 'visible') return null;

    const scroller = document.scrollingElement ?? root;
    const max = scroller.scrollHeight - scroller.clientHeight;
    if (saved.scrollY > max) return null;
    return saved.scrollY;
  }

  function schedule() {
    if (disposed || frame) return;
    frame = window.requestAnimationFrame(attempt);
  }

  function attempt() {
    frame = 0;
    if (disposed || window.location.href !== href) return stop(false);
    if (initialDocumentBack) usedInitialDocumentBack = true;
    const position = targetPosition();
    if (position === null) return;
    if (Math.abs(window.scrollY - position) > POSITION_EPSILON) {
      window.scrollTo({ top: position, behavior: 'instant' });
    }

    // Allow browser/Next history scrolling and one more rendering pass to
    // settle. There is no interval; retries are driven by actual layout events.
    function verify(remaining: number, allowRetry: boolean) {
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (disposed || window.location.href !== href) return stop(false);
        const currentTarget = targetPosition();
        if (currentTarget === null) return;
        if (Math.abs(window.scrollY - currentTarget) > POSITION_EPSILON) {
          if (allowRetry) {
            window.scrollTo({ top: currentTarget, behavior: 'instant' });
            verify(2, false);
          }
          return;
        }
        if (remaining > 1) verify(remaining - 1, allowRetry);
        else stop(true);
      });
    }
    verify(2, true);
  }

  const resize = new ResizeObserver(schedule);
  const mutation = new MutationObserver(schedule);
  resize.observe(root);
  resize.observe(document.body);
  mutation.observe(section, { childList: true, subtree: true });
  mutation.observe(root, { attributes: true, attributeFilter: ['data-marketplace-view-boot'] });
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('popstate', navigation);
  window.addEventListener('wheel', userScroll, { capture: true, passive: true });
  window.addEventListener('touchmove', userScroll, { capture: true, passive: true });
  window.addEventListener('keydown', keyboardScroll);
  window.addEventListener('pointerdown', scrollbarPointer, { capture: true, passive: true });

  deadline = window.setTimeout(() => stop(window.location.href === href), RESTORE_TIMEOUT_MS);
  schedule();
  return () => stop(false);
}

export function MarketplaceScrollRestore() {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    const saved = readSavedMarketplaceScroll();

    const section = marker.current?.closest<HTMLElement>('.market-section, .storefront-listings');
    const initialDocumentBack = saved?.url === currentUrl && isInitialDocumentBack(saved);
    const cancelRestore = section && saved?.url === currentUrl && (isHistoryScrollDestination() || initialDocumentBack)
      ? restoreWhenReady(saved, section, initialDocumentBack)
      : undefined;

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
      cancelRestore?.();
    };
  }, []);

  return <span ref={marker} hidden />;
}
