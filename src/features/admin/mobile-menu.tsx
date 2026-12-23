'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import styles from './workspace.module.css';

/** Secondary navigation stays out of the working area until requested. */
export function AdminMobileMenu({ label, currentTool, children }: { label: string; currentTool?: string; children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = details.current;
    const menu = panel.current;
    if (!node || !menu) return;
    const viewport = window.visualViewport;

    // Use the actual anchor and visual viewport. A fixed allowance can overflow
    // when header height changes, the browser chrome moves, or the user zooms.
    const fitPanel = () => {
      if (!node.open) return;
      const anchor = node.getBoundingClientRect();
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportBottom = Math.min(window.innerHeight, viewportTop + (viewport?.height ?? window.innerHeight));
      const below = viewportBottom - anchor.bottom - 8;
      const above = anchor.top - viewportTop - 8;
      const openAbove = below < 88 && above > below;
      menu.dataset.placement = openAbove ? 'above' : 'below';
      menu.style.setProperty('--admin-menu-available-height', `${Math.max(0, Math.floor(openAbove ? above : below))}px`);
      // A viewport-relative CSS cap also takes effect immediately during resize,
      // before the event handler runs (and prevents stale size on short screens).
      menu.style.setProperty('--admin-menu-anchor-offset', `${Math.max(0, Math.ceil(openAbove ? window.innerHeight - anchor.top : anchor.bottom))}px`);
    };
    node.addEventListener('toggle', fitPanel);
    window.addEventListener('resize', fitPanel);
    window.addEventListener('scroll', fitPanel, { passive: true });
    viewport?.addEventListener('resize', fitPanel);
    viewport?.addEventListener('scroll', fitPanel);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fitPanel);
    observer?.observe(node);
    fitPanel();

    const closeOutside = (event: PointerEvent) => {
      const node = details.current;
      if (node?.open && event.target instanceof Node && !node.contains(event.target)) node.open = false;
    };
    const closeWithEscape = (event: KeyboardEvent) => {
      const node = details.current;
      if (event.key !== 'Escape' || !node?.open) return;
      event.preventDefault();
      node.open = false;
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeWithEscape);
    return () => {
      node.removeEventListener('toggle', fitPanel);
      window.removeEventListener('resize', fitPanel);
      window.removeEventListener('scroll', fitPanel);
      viewport?.removeEventListener('resize', fitPanel);
      viewport?.removeEventListener('scroll', fitPanel);
      observer?.disconnect();
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeWithEscape);
    };
  }, []);

  return (
    <details
      ref={details}
      className={styles.mobileMenu}
      data-current-tool={currentTool || undefined}
      onBlur={event => {
        const target = event.relatedTarget;
        if (target instanceof Node && !event.currentTarget.contains(target)) event.currentTarget.open = false;
      }}
    >
      <summary ref={trigger} aria-label={currentTool ? `${label}: ${currentTool}` : label} title={currentTool || label} className={styles.mobileMenuTrigger}>
        <Menu size={19} aria-hidden="true" />
      </summary>
      <div ref={panel} className={styles.mobileMenuPanel} onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('a') && details.current) {
          details.current.open = false;
        }
      }}>
        {children}
      </div>
    </details>
  );
}
