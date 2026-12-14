'use client';

import { Button } from '@/components/ui/button';
import { useSyncExternalStore } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

export const FEEDBACK_WHATSAPP_GROUP_URL =
  'https://chat.whatsapp.com/DAn5ZPVkCUh7QeDfeqQqGn?s=cl&p=i&iam=2';

export const FEEDBACK_DISMISS_STORAGE_KEY = 'raketna.feedback_group_dismissed.v1';
const DISMISS_EVENT = 'raketna:feedback-dismiss-change';

function subscribeDismiss(onStoreChange: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === FEEDBACK_DISMISS_STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener('storage', handleStorage);
  window.addEventListener(DISMISS_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(DISMISS_EVENT, onStoreChange);
  };
}

function getClientDismissed(): boolean {
  try {
    return window.localStorage.getItem(FEEDBACK_DISMISS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function getServerDismissed(): boolean {
  return false;
}

export function FeedbackGroupCard({
  dismissible = false,
  variant = 'banner',
}: {
  dismissible?: boolean;
  variant?: 'banner' | 'surface';
}) {
  const t = useTranslations('feedbackGroup');
  const dismissed = useSyncExternalStore(
    subscribeDismiss,
    getClientDismissed,
    getServerDismissed,
  );

  if (dismissible && dismissed) {
    return null;
  }

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(FEEDBACK_DISMISS_STORAGE_KEY, '1');
    } catch {
      // Ignore storage restriction cleanly.
    }
    window.dispatchEvent(new Event(DISMISS_EVENT));
  };

  if (variant === 'surface') {
    return (
      <section className="profile-hub-surface" aria-label={t('hubTitle')}>
        <div className="profile-hub-strip">{t('hubTitle')}</div>
        <div className="profile-hub-privacy-rows">
          <div className="seller-privacy-block">
            <h3>
              <MessageCircle size={15} aria-hidden />
              <span>{t('title')}</span>
            </h3>
            <p>{t('body')}</p>
            <div className="feedback-group-actions">
              <Button asChild variant="secondary" className="feedback-group-btn">
                <a
                  href={FEEDBACK_WHATSAPP_GROUP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle size={15} aria-hidden />
                  <span>{t('cta')}</span>
                </a>
              </Button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <aside className="feedback-group-card" aria-label={t('title')}>
      <div className="feedback-group-head">
        <span className="feedback-group-icon" aria-hidden>
          <MessageCircle size={18} />
        </span>
        <div className="feedback-group-copy">
          <h3>{t('title')}</h3>
          <p>{t('body')}</p>
        </div>
        {dismissible && (
          <button
            type="button"
            className="feedback-group-dismiss"
            aria-label={t('dismiss')}
            title={t('dismiss')}
            onClick={handleDismiss}
          >
            <X size={16} aria-hidden />
          </button>
        )}
      </div>
      <div className="feedback-group-actions">
        <Button asChild variant="secondary" className="feedback-group-btn">
          <a
            href={FEEDBACK_WHATSAPP_GROUP_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={15} aria-hidden />
            <span>{t('cta')}</span>
          </a>
        </Button>
      </div>
    </aside>
  );
}
