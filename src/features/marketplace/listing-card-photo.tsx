/* eslint-disable @next/next/no-img-element -- Authorization-checked photos bypass the shared optimizer. */
'use client';

import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type TouchEvent,
} from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SkeletonPhotoIcon } from '@/components/ui/skeleton-photo-icon';
import { Link } from '@/i18n/navigation';

interface ListingCardPhotoProps {
  listingId: string;
  mediaIds: string[];
  alt: string;
  href?: string;
}

export function ListingCardPhoto({ listingId, mediaIds, alt, href }: ListingCardPhotoProps) {
  const t = useTranslations('buyer');
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);

  const count = mediaIds.length;
  const safeIndex = count > 0 ? Math.min(activeIndex, count - 1) : 0;
  const activeMediaId = mediaIds[safeIndex] ?? mediaIds[0] ?? '';
  const src = `/api/media/${activeMediaId}?listing=${listingId}&variant=card`;
  const isLoaded = loadedSrc === src;

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoadedSrc(src);
    }
  }, [src]);

  function stepPhoto(delta: number) {
    if (count <= 1) return;
    setActiveIndex((prev) => (prev + delta + count) % count);
  }

  function handleNavClick(event: MouseEvent<HTMLButtonElement>, delta: number) {
    event.preventDefault();
    event.stopPropagation();
    stepPhoto(delta);
  }

  function handleDotClick(event: MouseEvent<HTMLButtonElement>, index: number) {
    event.preventDefault();
    event.stopPropagation();
    setActiveIndex(index);
  }

  function handleTouchStart(event: TouchEvent<HTMLDivElement>) {
    if (count <= 1 || event.touches.length !== 1) return;
    const touch = event.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    suppressClickRef.current = false;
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
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 300);
    }
  }

  function handleStageClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (suppressClickRef.current) {
      event.preventDefault();
      event.stopPropagation();
      suppressClickRef.current = false;
    }
  }

  const photoImg = (
    <img
      ref={imgRef}
      src={src}
      alt={alt}
      width={640}
      height={480}
      loading="lazy"
      decoding="async"
      draggable={false}
      className={`card-photo-img${isLoaded ? ' is-loaded' : ' is-loading'}`}
      onLoad={() => setLoadedSrc(src)}
      onError={() => setLoadedSrc(src)}
    />
  );

  return (
    <div
      className="card-photo-stage"
      onTouchStart={count > 1 ? handleTouchStart : undefined}
      onTouchEnd={count > 1 ? handleTouchEnd : undefined}
      onTouchCancel={count > 1 ? () => { touchStartRef.current = null; } : undefined}
      onClickCapture={count > 1 ? handleStageClickCapture : undefined}
    >
      {!isLoaded && (
        <span className="card-photo-skeleton" aria-hidden="true">
          <SkeletonPhotoIcon size={36} />
        </span>
      )}
      {href ? (
        <Link href={href} prefetch={false} className="card-photo-link" tabIndex={-1} aria-hidden="true">
          {photoImg}
        </Link>
      ) : (
        photoImg
      )}

      {count > 1 && (
        <>
          <button
            type="button"
            className="card-photo-nav is-prev"
            aria-label={t('prevPhoto')}
            onClick={(event) => handleNavClick(event, -1)}
          >
            <ChevronLeft size={15} className="icon-directional" aria-hidden />
          </button>
          <button
            type="button"
            className="card-photo-nav is-next"
            aria-label={t('nextPhoto')}
            onClick={(event) => handleNavClick(event, 1)}
          >
            <ChevronRight size={15} className="icon-directional" aria-hidden />
          </button>

          <div
            className="card-photo-dots"
            role="group"
            aria-label={t('photoCounter', { current: safeIndex + 1, total: count })}
          >
            {mediaIds.map((mediaId, index) => (
              <button
                key={mediaId}
                type="button"
                className={`card-photo-dot${index === safeIndex ? ' is-active' : ''}`}
                aria-label={t('photoCounter', { current: index + 1, total: count })}
                aria-pressed={index === safeIndex}
                onClick={(event) => handleDotClick(event, index)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
