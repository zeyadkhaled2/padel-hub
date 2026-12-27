'use client';

import { useSyncExternalStore } from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

const STORAGE_KEY = 'raketna:pdp-safety-tip-dismissed:v1';
const CHANGE_EVENT = 'raketna:pdp-safety-tip-change';

let dismissedInMemory = false;

function subscribe(onStoreChange: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) onStoreChange();
  };
  window.addEventListener('storage', handleStorage);
  window.addEventListener(CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(CHANGE_EVENT, onStoreChange);
  };
}

function getClientSnapshot(): boolean {
  if (dismissedInMemory) return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

// Default to hidden on SSR so returning visitors never see a layout flash;
// first-time visitors reveal the one-time card cleanly upon hydration.
function getServerSnapshot(): boolean {
  return true;
}

export function DismissibleSafetyTip({
  heading,
  tips,
  disclaimer,
  gotItLabel,
  learnMoreLabel,
}: {
  heading: string;
  tips: readonly string[];
  disclaimer: string;
  gotItLabel: string;
  learnMoreLabel: string;
}) {
  const dismissed = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    getServerSnapshot,
  );

  if (dismissed) return null;

  function handleDismiss() {
    dismissedInMemory = true;
    try {
      window.localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Ignore storage failures in restricted browsing modes.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  return (
    <section
      className="detail-panel detail-safety-panel"
      aria-labelledby="safety-heading"
      data-dismissible-safety-tip
    >
      <div className="detail-panel-head">
        <span className="detail-panel-icon" aria-hidden>
          <ShieldCheck size={18} />
        </span>
        <div>
          <h2 id="safety-heading">{heading}</h2>
          <p className="detail-panel-subtitle">{disclaimer}</p>
        </div>
      </div>

      <ul className="detail-safety-list">
        {tips.map((tip) => (
          <li key={tip}>
            <CheckCircle2 size={15} aria-hidden />
            <span>{tip}</span>
          </li>
        ))}
      </ul>

      <div className="detail-safety-actions">
        <Button type="button" variant="secondary" onClick={handleDismiss}>
          {gotItLabel}
        </Button>
        <Link href="/about#safety-tips" className="text-link">
          {learnMoreLabel}
        </Link>
      </div>
    </section>
  );
}
