'use client';

import { useState } from 'react';
import { Check, Link2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import styles from './marketplace-home.module.css';

type ShareFeedback = 'copied' | 'copyManually' | null;

export function SellerShareButton({ url }: { url: string }) {
  const t = useTranslations('publicProfile');
  const [feedback, setFeedback] = useState<ShareFeedback>(null);

  async function share() {
    setFeedback(null);
    const payload = { url };
    if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(payload))) {
      try {
        await navigator.share(payload);
        return;
      } catch (error) {
        // Dismissing the share sheet should never write to the clipboard.
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setFeedback('copied');
    } catch {
      setFeedback('copyManually');
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className={styles.sellerShareButton}
        onClick={share}
      >
        {feedback === 'copied' ? <Check aria-hidden /> : <Link2 aria-hidden />}
        <span>{t(feedback === 'copied' ? 'copiedShort' : 'shareMyLink')}</span>
      </Button>
      <span className="sr-only" role="status">{feedback ? t(feedback) : ''}</span>
      {feedback === 'copyManually' && (
        <label className={styles.sellerShareManual}>
          <span>{t('copyManually')}</span>
          <input
            type="url"
            readOnly
            value={url}
            dir="ltr"
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
      )}
    </>
  );
}
