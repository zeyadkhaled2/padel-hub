/* eslint-disable @next/next/no-img-element -- Authorization-checked equipment photos bypass the shared image optimizer. */
'use client';

import { ListingPlaceTime } from './listing-place-time';
import { CompareToggleButton } from './compare-toggle-button';
import { WhatsAppContactLink } from './whatsapp-contact-link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type TouchEvent,
} from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Image as ImageIcon,
  ImageOff,
  MessageCircle,
  Share2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SellerAvatar } from '@/components/ui/seller-avatar';
import { SkeletonPhotoIcon } from '@/components/ui/skeleton-photo-icon';
import { Link, useRouter } from '@/i18n/navigation';
import type { FeedPostItem } from './feed-store';
import { saveMarketplaceScroll } from './marketplace-scroll-restore';

interface FeedPostCardProps {
  item: FeedPostItem;
  isSaved: boolean;
  busy: boolean;
  onSave: () => void;
  priority?: boolean;
}

const BACKDROP_HEIGHT = 48;

export function FeedPostCard({ item, isSaved, busy, onSave, priority = false }: FeedPostCardProps) {
  const router = useRouter();
  const tFeed = useTranslations('feed');
  const tBuyer = useTranslations('buyer');

  const [activeIndex, setActiveIndex] = useState(0);
  const [photo, setPhoto] = useState<{ src: string; backdrop: boolean; failed: boolean } | null>(null);
  const [copied, setCopied] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const backdropRef = useRef<HTMLCanvasElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressCardClickRef = useRef(false);

  const count = item.mediaIds.length;
  const safeIndex = count > 0 ? Math.min(activeIndex, count - 1) : 0;
  const activeMediaId = item.mediaIds[safeIndex] ?? item.mediaIds[0] ?? '';
  const src = activeMediaId
    ? `/api/media/${activeMediaId}?listing=${item.id}&variant=card`
    : '';
  const isLoaded = photo?.src === src && !photo.failed;
  const isBroken = photo?.src === src && photo.failed;
  const showBackdrop = isLoaded && photo.backdrop;
  const detailHref = `/equipment/${item.id}`;

  const revealPhoto = useCallback((img: HTMLImageElement) => {
    if (!src || img !== imgRef.current || !img.naturalWidth) return;
    const canvas = backdropRef.current;
    let backdrop = false;

    // Photo URLs intentionally revalidate for authorization. Reuse the decoded
    // image, not a second img/CSS URL that could hit the media endpoint again.
    if (canvas && img.naturalWidth < img.naturalHeight) {
      const context = canvas.getContext('2d');
      if (context) {
        canvas.width = Math.max(1, Math.round(BACKDROP_HEIGHT * img.naturalWidth / img.naturalHeight));
        canvas.height = BACKDROP_HEIGHT;
        context.drawImage(img, 0, 0, canvas.width, canvas.height);
        backdrop = true;
      }
    }
    setPhoto({ src, backdrop, failed: false });
  }, [src]);

  useEffect(() => {
    const img = imgRef.current;
    // The eager image can finish before hydration attaches the load listener.
    if (!img?.complete) return;
    const frame = requestAnimationFrame(() => {
      if (img.naturalWidth) revealPhoto(img);
      else if (img === imgRef.current) setPhoto({ src, backdrop: false, failed: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [revealPhoto, src]);

  function stepPhoto(delta: number) {
    if (count <= 1) return;
    setActiveIndex((prev) => (prev + delta + count) % count);
  }

  function handleGalleryKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (count <= 1) return;
    const isRtl =
      typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      stepPhoto(isRtl ? -1 : 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      event.stopPropagation();
      stepPhoto(isRtl ? 1 : -1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex(count - 1);
    }
  }

  function handleCardClick(event: MouseEvent<HTMLElement>) {
    if (suppressCardClickRef.current) {
      suppressCardClickRef.current = false;
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest('a, button, input, select')) return;
    saveMarketplaceScroll(item.id);
    router.push(detailHref);
  }

  function handleCardKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      saveMarketplaceScroll(item.id);
      router.push(detailHref);
    }
  }

  function handleTouchStart(event: TouchEvent<HTMLDivElement>) {
    if (count <= 1 || event.touches.length !== 1) return;
    const touch = event.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleTouchEnd(event: TouchEvent<HTMLDivElement>) {
    if (count <= 1 || !touchStartRef.current || event.changedTouches.length === 0) return;
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;

    if (Math.abs(dx) >= 24 && Math.abs(dx) > Math.abs(dy) * 1.1) {
      const isRtl =
        typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
      const moveNext = isRtl ? dx > 0 : dx < 0;
      stepPhoto(moveNext ? 1 : -1);
      suppressCardClickRef.current = true;
      window.setTimeout(() => {
        suppressCardClickRef.current = false;
      }, 320);
    }
  }

  async function handleShare(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (typeof window === 'undefined') return;
    const localePrefix = window.location.pathname.split('/')[1] || 'en';
    const url = `${window.location.origin}/${localePrefix}/equipment/${item.id}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: item.title, url });
        return;
      } catch {
        // User cancelled or Web Share unavailable; fall back to clipboard.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors.
    }
  }

  function handleToggleSave(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    onSave();
  }

  return (
    <article
      id={`listing-${item.id}`}
      data-listing-id={item.id}
      className="feed-post-card"
      onClick={handleCardClick}
      onKeyDown={handleCardKeyDown}
    >
      {/* A. Seller Header */}
      <header className="feed-post-header">
        <Link
          href={`/@${item.sellerUsername}`}
          prefetch={false}
          className="feed-post-author"
          onClick={(event) => event.stopPropagation()}
        >
          <SellerAvatar
            avatarPreset={item.sellerAvatarPreset}
            avatarMediaId={item.sellerAvatarMediaId}
            displayName={item.sellerDisplayName}
            size={40}
            className="avatar feed-post-avatar"
          />
          <div className="feed-post-author-copy">
            <div className="feed-post-author-row">
              <strong className="feed-post-author-name">
                <bdi>{item.sellerDisplayName}</bdi>
              </strong>
              {item.sellerBadgeLabel && (
                <span className="feed-post-seller-badge">{item.sellerBadgeLabel}</span>
              )}
            </div>
            <p className="feed-post-meta">
              <ListingPlaceTime
                locationLabel={item.locationLabel}
                timeLabel={item.todayLabel ?? item.relativeTime}
                today={Boolean(item.todayLabel)}
                tooltip={item.todayLabel ? item.relativeTime ?? undefined : undefined}
              />
            </p>
          </div>
        </Link>

        <div className="feed-post-header-actions">
          <button
            type="button"
            className={`feed-post-icon-btn${copied ? ' is-copied' : ''}`}
            aria-label={copied ? tFeed('linkCopied') : tFeed('sharePost')}
            title={copied ? tFeed('linkCopied') : tFeed('sharePost')}
            onClick={handleShare}
          >
            {copied ? <Check size={18} aria-hidden /> : <Share2 size={18} aria-hidden />}
          </button>

          <button
            type="button"
            className={`feed-post-icon-btn feed-post-heart-btn${isSaved ? ' is-saved' : ''}`}
            aria-label={isSaved ? tFeed('unsavePost') : tFeed('savePost')}
            title={isSaved ? tFeed('unsavePost') : tFeed('savePost')}
            disabled={busy}
            aria-pressed={isSaved}
            onClick={handleToggleSave}
          >
            <Heart size={19} aria-hidden />
          </button>
        </div>
      </header>

      {/* B. Equipment Gallery */}
      {src && (
        <div
          className="feed-post-gallery"
          onKeyDown={count > 1 ? handleGalleryKeyDown : undefined}
          onTouchStart={count > 1 ? handleTouchStart : undefined}
          onTouchEnd={count > 1 ? handleTouchEnd : undefined}
          onTouchCancel={count > 1 ? () => { touchStartRef.current = null; } : undefined}
        >
          <canvas
            ref={backdropRef}
            aria-hidden="true"
            className="feed-post-backdrop"
            hidden={!showBackdrop}
            width={1}
            height={1}
          />
          {!isLoaded && (
            <span className={isBroken ? 'feed-post-photo-unavailable' : 'card-photo-skeleton'} aria-hidden="true">
              {isBroken ? <ImageOff size={30} /> : <SkeletonPhotoIcon size={40} />}
            </span>
          )}
          {!isBroken && (
            <img
              key={src}
              ref={imgRef}
              src={src}
              alt={item.title}
              width={800}
              height={600}
              loading={priority ? 'eager' : 'lazy'}
              fetchPriority={priority ? 'high' : 'auto'}
              decoding="async"
              draggable={false}
              className={`feed-post-img${isLoaded ? ' is-loaded' : ' is-loading'}`}
              onLoad={(event) => revealPhoto(event.currentTarget)}
              onError={() => setPhoto({ src, backdrop: false, failed: true })}
            />
          )}

          {count > 1 && (
            <>
              <span className="feed-post-counter" dir="ltr">
                <ImageIcon size={13} aria-hidden />
                <span>
                  {safeIndex + 1} / {count}
                </span>
              </span>

              <button
                type="button"
                className="feed-post-nav is-prev"
                aria-label={tBuyer('prevPhoto')}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  stepPhoto(-1);
                }}
              >
                <ChevronLeft size={18} className="icon-directional" aria-hidden />
              </button>

              <button
                type="button"
                className="feed-post-nav is-next"
                aria-label={tBuyer('nextPhoto')}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  stepPhoto(1);
                }}
              >
                <ChevronRight size={18} className="icon-directional" aria-hidden />
              </button>

              <div
                className="feed-post-dots"
                role="group"
                aria-label={tBuyer('photoCounter', { current: safeIndex + 1, total: count })}
              >
                {item.mediaIds.map((mediaId, index) => (
                  <button
                    key={mediaId}
                    type="button"
                    className={`feed-post-dot${index === safeIndex ? ' is-active' : ''}`}
                    aria-label={tBuyer('photoCounter', { current: index + 1, total: count })}
                    aria-pressed={index === safeIndex}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setActiveIndex(index);
                    }}
                  >
                    <span className="feed-post-dot-visual" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* C. Listing and pricing */}
      <h2 className="feed-post-title">
        <Link href={detailHref} prefetch={false} className="feed-post-title-link">
          <bdi>{item.title}</bdi>
        </Link>
      </h2>

      <div className="feed-post-pricing">
        <div className="feed-post-price-group">
          <strong className="feed-post-price">{item.priceLabel}</strong>
          {item.isNegotiable && item.offerType !== 'swap' && (
            <span className="feed-post-negotiable">{item.negotiableLabel}</span>
          )}
        </div>

        <div className="feed-post-chips">
          <span className={`feed-post-chip is-condition-${item.condition}`}>
            {item.conditionLabel}
          </span>
          {item.openToSwapLabel && (
            <span className="feed-post-chip is-swap">
              <ArrowLeftRight size={13} aria-hidden />
              <span>{item.openToSwapLabel}</span>
            </span>
          )}
          <CompareToggleButton
            item={{
              id: item.id,
              title: item.title,
              priceLabel: item.priceLabel,
              conditionLabel: item.conditionLabel,
              locationLabel: item.locationLabel,
              offerLabel: item.openToSwapLabel ?? '',
              brandModel: item.brandModel ?? null,
              shapeLabel: item.shapeLabel ?? null,
              weightLabel: item.weightLabel ?? null,
              yearLabel: item.yearLabel ?? null,
              shoeSizeLabel: item.shoeSizeLabel ?? null,
              swapPreference: item.swapPreference ?? null,
              mediaId: item.mediaIds[0] ?? null,
              whatsappHref: item.whatsappHref,
            }}
          />
        </div>
      </div>

      {(item.offerType === 'swap' || item.offerType === 'both') && item.swapPreference && (
        <p className="feed-post-swap-note" title={item.swapPreference}>
          <ArrowLeftRight size={13} className="shrink-0" aria-hidden />
          <span className="truncate"><bdi>{tFeed('swapWants', { preference: item.swapPreference })}</bdi></span>
        </p>
      )}

      {/* D. Primary Action */}
      <WhatsAppContactLink
        listingId={item.id}
        href={item.whatsappHref}
        rel="nofollow"
        className="button primary is-whatsapp feed-post-whatsapp"
      >
        <MessageCircle size={18} aria-hidden />
        <span>{tBuyer('whatsapp')}</span>
      </WhatsAppContactLink>
    </article>
  );
}
