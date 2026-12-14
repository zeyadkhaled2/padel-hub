'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

let pendingHistoryHref: string | null = null;
let committedHistoryHref: string | null = null;

export function isHistoryScrollDestination() {
  if (typeof window === 'undefined') return false;
  const href = window.location.href;
  return pendingHistoryHref === href || committedHistoryHref === href;
}

function scrollToIncomingFragment(href: string) {
  const encodedId = window.location.hash.slice(1);
  let id = encodedId;
  try { id = decodeURIComponent(encodedId); } catch { /* Keep the literal ID. */ }

  let frame = 0;
  const findAndScroll = () => {
    if (window.location.href !== href) {
      observer.disconnect();
      return;
    }
    const target = document.getElementById(id) ?? document.getElementsByName(id)[0];
    if (!target?.getClientRects().length) return;
    observer.disconnect();
    const align = () => {
      if (window.location.href === href) {
        target.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
      }
    };
    align();
    frame = window.requestAnimationFrame(align);
  };
  // A destination section may arrive after the streamed route shell.
  const observer = new MutationObserver(findAndScroll);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['hidden'],
  });
  findAndScroll();
  return () => {
    observer.disconnect();
    window.cancelAnimationFrame(frame);
  };
}

export function RouteScroll() {
  const pathname = usePathname();
  const previousPath = useRef(pathname);

  useIsomorphicLayoutEffect(() => {
    const markHistoryDestination = () => {
      pendingHistoryHref = window.location.href;
    };
    window.addEventListener('popstate', markHistoryDestination, { capture: true });
    return () => window.removeEventListener('popstate', markHistoryDestination, { capture: true });
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;

    const href = window.location.href;
    const fromHistory = pendingHistoryHref === href;
    committedHistoryHref = fromHistory ? href : null;
    pendingHistoryHref = null;

    // Query-only changes never reach this effect; browser history keeps its scroll.
    if (fromHistory) return;
    if (window.location.hash) return scrollToIncomingFragment(href);

    const scrollTop = () => window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    scrollTop();
    // Run after Next's viewport/segment heuristic has had a chance to settle.
    const frame = window.requestAnimationFrame(() => {
      if (window.location.href === href && !isHistoryScrollDestination() && window.scrollY > 0) {
        scrollTop();
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pathname]);

  return null;
}
