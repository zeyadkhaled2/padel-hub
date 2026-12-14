'use client';

import { Button } from '@/components/ui/button';
import { useEffect, useState } from 'react';
import { Check, ImageDown, Share2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  buildListingStoryCardDataUrl,
  shareOrDownloadListingStoryCard,
} from './story-card';

export interface ListingStoryCardPayload {
  listingId: string;
  photoUrl: string | null;
  priceLabel: string;
  conditionLabel: string | null;
  offerLabel: string | null;
  locationLabel: string | null;
  sellerHandle: string | null;
}

interface ShareListingButtonProps {
  title: string;
  storyCard?: ListingStoryCardPayload;
}

export function ShareListingButton({ title, storyCard }: ShareListingButtonProps) {
  const t = useTranslations('buyer');
  const locale = useLocale();
  const [copied, setCopied] = useState(false);
  const [storyBusy, setStoryBusy] = useState(false);
  const [storyStatus, setStoryStatus] = useState<'shared' | 'downloaded' | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    if (!storyStatus) return;
    const timer = window.setTimeout(() => setStoryStatus(null), 2800);
    return () => window.clearTimeout(timer);
  }, [storyStatus]);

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

  const handleStoryCard = async () => {
    if (!storyCard || storyBusy || typeof window === 'undefined') return;
    setStoryBusy(true);
    try {
      const origin = window.location.origin;
      const listingUrl = `${origin}/${locale}/equipment/${storyCard.listingId}`;
      const storyDataUrl = await buildListingStoryCardDataUrl({
        listingId: storyCard.listingId,
        origin,
        listingUrl,
        title,
        photoUrl: storyCard.photoUrl,
        priceLabel: storyCard.priceLabel,
        conditionLabel: storyCard.conditionLabel,
        offerLabel: storyCard.offerLabel,
        locationLabel: storyCard.locationLabel,
        sellerHandle: storyCard.sellerHandle,
        scanHint: t('storyCardScanHint'),
        isRtl: locale === 'ar',
      });
      const outcome = await shareOrDownloadListingStoryCard({
        storyDataUrl,
        listingId: storyCard.listingId,
        shareTitle: title,
        listingUrl,
      });
      if (outcome.kind === 'shared' || outcome.kind === 'downloaded') {
        setStoryStatus(outcome.kind);
      }
    } finally {
      setStoryBusy(false);
    }
  };

  const storyButtonLabel = storyBusy
    ? t('storyCardBuilding')
    : storyStatus === 'shared'
      ? t('storyCardShared')
      : storyStatus === 'downloaded'
        ? t('storyCardDownloaded')
        : t('storyCard');

  return (
    <div className="detail-share-wrap">
      {storyCard && (
        <Button variant="secondary" className="share-listing-btn"
          type="button"
          onClick={handleStoryCard}
          disabled={storyBusy}
        >
          {storyStatus ? <Check size={16} aria-hidden /> : <ImageDown size={16} aria-hidden />}
          <span>{storyButtonLabel}</span>
        </Button>
      )}
      <Button variant="secondary" className="share-listing-btn"
        type="button"
        onClick={handleShare}
      >
        {copied ? <Check size={16} aria-hidden /> : <Share2 size={16} aria-hidden />}
        <span>{copied ? t('linkCopied') : t('shareListing')}</span>
      </Button>
      <span className="sr-only" role="status" aria-live="polite">
        {copied
          ? t('linkCopied')
          : storyStatus === 'shared'
            ? t('storyCardShared')
            : storyStatus === 'downloaded'
              ? t('storyCardDownloaded')
              : ''}
      </span>
    </div>
  );
}
