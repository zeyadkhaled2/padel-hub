'use client';

import { useEffect } from 'react';
import { Check } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import styles from './welcome-gift.module.css';

export function WelcomeGiftToast({
  message,
  actionLabel,
  actionHref = '/community?tab=rewards',
  showAction = true,
  durationMs = 4500,
  onDismiss,
}: {
  message: string;
  actionLabel?: string;
  actionHref?: string;
  showAction?: boolean;
  durationMs?: number;
  onDismiss: () => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [durationMs, onDismiss]);

  return (
    <div className={styles.toastViewport}>
      <div
        className={styles.toast}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-welcome-gift-toast
      >
        <span className={styles.toastIcon} aria-hidden="true">
          <Check size={16} strokeWidth={3} />
        </span>
        <span className={styles.toastMessage}>{message}</span>
        {showAction && actionLabel && (
          <Link
            href={actionHref}
            className={styles.toastAction}
            data-welcome-gift-toast-action
          >
            {actionLabel}
          </Link>
        )}
      </div>
    </div>
  );
}
