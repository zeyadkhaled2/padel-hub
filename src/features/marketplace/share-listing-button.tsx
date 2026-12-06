'use client';

import { useEffect, useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

interface ShareListingButtonProps {
  title: string;
}

export function ShareListingButton({ title }: ShareListingButtonProps) {
  const t = useTranslations('buyer');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const handleShare = async () => {
    if (typeof window === 'undefined') return;
    const url = window.location.href;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      } catch {
        // Ignore clipboard denial cleanly.
      }
    }
  };

  return (
    <div className="detail-share-wrap">
      <button
        type="button"
        className="button secondary share-listing-btn"
        onClick={handleShare}
      >
        {copied ? <Check size={16} aria-hidden /> : <Share2 size={16} aria-hidden />}
        <span>{copied ? t('linkCopied') : t('shareListing')}</span>
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? t('linkCopied') : ''}
      </span>
    </div>
  );
}
