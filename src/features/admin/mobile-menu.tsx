'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import styles from './workspace.module.css';

/** Secondary navigation stays out of the working area until requested. */
export function AdminMobileMenu({ label, currentTool, children }: { label: string; currentTool?: string; children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  useEffect(() => {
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
      <div className={styles.mobileMenuPanel} onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('a') && details.current) {
          details.current.open = false;
        }
      }}>
        {children}
      </div>
    </details>
  );
}
