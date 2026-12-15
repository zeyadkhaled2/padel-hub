'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Check, Share, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import styles from './marketplace-home.module.css';

type ShareFeedback = 'copied' | 'copyManually' | null;

export function SellerShareButton({ url }: { url: string }) {
  const t = useTranslations('publicProfile');
  const [feedback, setFeedback] = useState<ShareFeedback>(null);
  const [sharing, setSharing] = useState(false);
  const nativeShareLock = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const manualInput = useRef<HTMLInputElement>(null);
  const manualId = useId();
  const expanded = feedback === 'copyManually';

  useEffect(() => {
    if (!expanded) return;
    manualInput.current?.focus({ preventScroll: true });
    manualInput.current?.select();
  }, [expanded]);

  useEffect(() => {
    if (feedback !== 'copied') return;
    const id = window.setTimeout(() => setFeedback(null), 2400);
    return () => window.clearTimeout(id);
  }, [feedback]);

  function closeManual() {
    setFeedback(null);
    trigger.current?.focus({ preventScroll: true });
  }

  async function share() {
    if (nativeShareLock.current) return;
    if (expanded) return closeManual();
    nativeShareLock.current = true;
    setSharing(true);
    setFeedback(null);
    try {
      const payload = { url };
      if (typeof navigator.share === 'function') {
        try {
          if (!navigator.canShare || navigator.canShare(payload)) {
            await navigator.share(payload);
            return;
          }
        } catch (error) {
          // Native cancellation should never overwrite the clipboard.
          if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') return;
        }
      }

      try {
        if (!navigator.clipboard) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(url);
        setFeedback('copied');
      } catch {
        setFeedback('copyManually');
      }
    } finally {
      nativeShareLock.current = false;
      setSharing(false);
    }
  }

  return (
    <div data-seller-share-row className="inline-flex items-center">
      <Button
        ref={trigger}
        type="button"
        variant="ghost"
        className={styles.sellerShareButton}
        aria-label={t('shareStorefrontLabel')}
        aria-expanded={expanded}
        aria-controls={expanded ? manualId : undefined}
        aria-disabled={sharing || undefined}
        title={t('shareStorefrontLabel')}
        data-copied={feedback === 'copied'}
        onClick={share}
      >
        {feedback === 'copied' ? <Check aria-hidden /> : <Share aria-hidden />}
        <span className={styles.sellerShareLabel}>{t(feedback === 'copied' ? 'copiedShort' : 'shareStorefrontShort')}</span>
      </Button>
      <span className="sr-only" role="status">{feedback === 'copied' ? t('copied') : ''}</span>
      {expanded && (
        <div id={manualId} className={styles.sellerShareManual} onKeyDown={event => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          closeManual();
        }}>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`${manualId}-link`} className="font-semibold">{t('copyManually')}</label>
            <Button type="button" variant="ghost" size="icon" aria-label={t('shareClose')} onClick={closeManual}>
              <X aria-hidden />
            </Button>
          </div>
          <input id={`${manualId}-link`} ref={manualInput} type="text" inputMode="url" readOnly value={url} dir="ltr"
            onFocus={event => event.currentTarget.select()} />
        </div>
      )}
    </div>
  );
}
