'use client';

import { useSyncExternalStore } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePathname } from '@/i18n/navigation';

const DISMISS_KEY = 'raketna:install-tip-dismissed';
const STATE_EVENT = 'raketna:install-state';

type InstallMode = 'android' | 'ios' | 'none';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const iosStandalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return (
    iosStandalone ||
    window.matchMedia('(display-mode: standalone)').matches
  );
}

function isIosSafariBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return (
    /(iphone|ipad|ipod)/i.test(ua) &&
    /safari/i.test(ua) &&
    !/crios|fxios|edgios|opios/i.test(ua)
  );
}

function isTipDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function persistDismissal() {
  try {
    window.localStorage.setItem(DISMISS_KEY, '1');
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function getSnapshot(): InstallMode {
  if (typeof window === 'undefined') return 'none';
  if (isStandaloneMode() || isTipDismissed()) return 'none';
  if (deferredPrompt !== null) return 'android';
  if (isIosSafariBrowser()) return 'ios';
  return 'none';
}

function getServerSnapshot(): InstallMode {
  return 'none';
}

function subscribe(onStoreChange: () => void) {
  if (typeof window === 'undefined') return () => {};

  const handleBeforeInstallPrompt = (event: Event) => {
    if (isStandaloneMode() || isTipDismissed()) return;
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    onStoreChange();
  };

  const handleAppInstalled = () => {
    deferredPrompt = null;
    persistDismissal();
    onStoreChange();
  };

  const handleStateEvent = () => {
    onStoreChange();
  };

  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);
  window.addEventListener(STATE_EVENT, handleStateEvent);

  return () => {
    window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.removeEventListener('appinstalled', handleAppInstalled);
    window.removeEventListener(STATE_EVENT, handleStateEvent);
  };
}

export function InstallAppTip() {
  const t = useTranslations('shell');
  const pathname = usePathname();
  const mode = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  if (
    mode === 'none' ||
    pathname.startsWith('/equipment/') ||
    pathname.startsWith('/demo/equipment/')
  ) {
    return null;
  }

  function handleDismiss() {
    deferredPrompt = null;
    persistDismissal();
    window.dispatchEvent(new Event(STATE_EVENT));
  }

  async function handleInstall() {
    if (!deferredPrompt) return;
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      persistDismissal();
    }
    window.dispatchEvent(new Event(STATE_EVENT));
  }

  return (
    <aside
      className="install-app-tip"
      role="region"
      aria-label={t('installTitle')}
    >
      <span className="install-app-icon" aria-hidden>
        {mode === 'android' ? <Download size={16} /> : <Share size={16} />}
      </span>

      <div className="install-app-copy">
        {mode === 'android' ? (
          <>
            <strong>{t('installTitle')}</strong>
            <button
              type="button"
              className="button primary install-app-action"
              onClick={handleInstall}
            >
              {t('installCta')}
            </button>
          </>
        ) : (
          <p>{t('installIosTip')}</p>
        )}
      </div>

      <button
        type="button"
        className="install-app-dismiss"
        onClick={handleDismiss}
        aria-label={t('installDismiss')}
      >
        <X size={16} aria-hidden />
      </button>
    </aside>
  );
}
