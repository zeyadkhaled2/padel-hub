'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import styles from './clarity-controls.module.css';

const key = 'raketna:clarity-consent:v1';
const event = 'raketna:clarity-consent';
type Choice = 'allow' | 'deny' | null;
let memoryChoice: Choice = null;
let started = false;

function read(): Choice {
  if (memoryChoice) return memoryChoice;
  try {
    const value = localStorage.getItem(key);
    return value === 'allow' || value === 'deny' ? value : null;
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === key || e.key === null) {
      memoryChoice = null;
      onChange();
    }
  };
  const onRestore = () => { memoryChoice = null; onChange(); };
  window.addEventListener('storage', onStorage);
  window.addEventListener('pageshow', onRestore);
  window.addEventListener(event, onChange);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('pageshow', onRestore);
    window.removeEventListener(event, onChange);
  };
}

const serverChoice = (): Choice => null;
const deny = { ad_Storage: 'denied', analytics_Storage: 'denied' } as const;
const allow = { ad_Storage: 'denied', analytics_Storage: 'granted' } as const;

export function ClarityControls({ projectId, allowedOrigin }: { projectId: string; allowedOrigin: string }) {
  const t = useTranslations('clarityConsent');
  const choice = useSyncExternalStore(subscribe, read, serverChoice);

  useEffect(() => {
    if (choice !== 'allow' || window.location.origin !== allowedOrigin || window.location.search ||
      navigator.doNotTrack === '1') {
      if (started) {
        started = false;
        // Cookie denial alone can leave Clarity running in limited mode.
        // Discard the whole document before allowing further browsing.
        void import('@microsoft/clarity').then(({ default: clarity }) => {
          clarity.consentV2(deny);
        }).catch(() => {}).finally(() => window.location.reload());
      }
      return;
    }
    if (started) return;
    let cancelled = false;
    void import('@microsoft/clarity').then(({ default: clarity }) => {
      if (cancelled || started || read() !== 'allow') return;
      clarity.init(projectId);
      started = true;
      clarity.consentV2(allow);
    }).catch(() => {
      // Script blocking or SDK unavailability never breaks browsing.
    });
    return () => { cancelled = true; };
  }, [allowedOrigin, choice, projectId]);

  function choose(value: Exclude<Choice, null>) {
    try {
      localStorage.setItem(key, value);
      memoryChoice = null;
    } catch {
      // Never start the recorder if revocation could not survive a reload.
      memoryChoice = 'deny';
      if (value === 'deny' && started) {
        void import('@microsoft/clarity').then(({ default: clarity }) => clarity.consentV2(deny))
          .catch(() => {}).finally(() => window.location.replace('/' + document.documentElement.lang));
        started = false;
      }
    }
    window.dispatchEvent(new Event(event));
  }

  return (
    <div className={[ 'container', styles.wrap ].join(' ')} data-clarity-consent="">
      <details className={styles.panel} open={choice === null}>
        <summary>{t('heading')}</summary>
        <p>{t('body')} <Link href="/privacy" prefetch={false}>{t('privacy')}</Link></p>
        <div className={styles.actions}>
          <Button type="button" variant="secondary" aria-pressed={choice === 'allow'} onClick={() => choose('allow')}>
            {t('allow')}
          </Button>
          <Button type="button" variant="secondary" aria-pressed={choice === 'deny'} onClick={() => choose('deny')}>
            {t('deny')}
          </Button>
        </div>
      </details>
    </div>
  );
}
