/* eslint-disable @next/next/no-img-element -- Protected photos must not enter the shared optimizer. */
'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight, ImageOff, RefreshCw } from 'lucide-react';
import { SkeletonPhotoIcon } from '@/components/ui/skeleton-photo-icon';

interface ProductGalleryProps {
  listingId: string;
  title: string;
  mediaIds: string[];
}

export function ProductGallery({ listingId, title, mediaIds }: ProductGalleryProps) {
  const t = useTranslations('buyer');
  const [activeIndex, setActiveIndex] = useState(0);
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [loadedMain, setLoadedMain] = useState<Record<string, boolean>>({});
  const [loadedThumbs, setLoadedThumbs] = useState<Record<string, boolean>>({});
  const [retries, setRetries] = useState<Record<string, number>>({});
  const trackRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const slideImgRefs = useRef<(HTMLImageElement | null)[]>([]);
  const thumbImgRefs = useRef<(HTMLImageElement | null)[]>([]);
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const programmaticUntilRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);

  const total = mediaIds.length;
  const safeIndex = total > 0 ? Math.min(activeIndex, total - 1) : 0;
  const activeMediaId = mediaIds[safeIndex];
  const activeRetryToken = activeMediaId ? (retries[activeMediaId] ?? 0) : 0;
  const activeKey = activeMediaId ? `${activeMediaId}:${activeRetryToken}` : '';

  useEffect(() => {
    const readyKeys: string[] = [];
    mediaIds.forEach((mediaId, index) => {
      const img = slideImgRefs.current[index];
      const slideKey = `${mediaId}:${retries[mediaId] ?? 0}`;
      if (img && img.complete && img.naturalWidth > 0) {
        readyKeys.push(slideKey);
      }
    });
    if (readyKeys.length > 0) {
      setLoadedMain((prev) => {
        if (readyKeys.every((key) => prev[key])) return prev;
        const next = { ...prev };
        for (const key of readyKeys) next[key] = true;
        return next;
      });
    }
  }, [mediaIds, retries]);

  useEffect(() => {
    const readyIds: string[] = [];
    mediaIds.forEach((mediaId, index) => {
      const img = thumbImgRefs.current[index];
      if (img && img.complete && img.naturalWidth > 0) {
        readyIds.push(mediaId);
      }
    });
    if (readyIds.length > 0) {
      setLoadedThumbs((prev) => {
        if (readyIds.every((id) => prev[id])) return prev;
        const next = { ...prev };
        for (const id of readyIds) next[id] = true;
        return next;
      });
    }
  }, [mediaIds]);

  useEffect(() => {
    const activeThumb = thumbRefs.current[safeIndex];
    if (!activeThumb) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    activeThumb.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'nearest',
      inline: 'nearest',
    });
  }, [safeIndex]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  if (total === 0) {
    return (
      <section aria-label={t('gallery')} className="product-gallery">
        <div className="gallery-stage gallery-fallback">
          <ImageOff size={28} aria-hidden />
          <p>{t('noPhotos')}</p>
        </div>
      </section>
    );
  }

  function scrollToIndex(nextIndex: number) {
    const normalized = ((nextIndex % total) + total) % total;
    setActiveIndex(normalized);
    const track = trackRef.current;
    const slide = slideRefs.current[normalized];
    if (!track || !slide) return;
    programmaticUntilRef.current = Date.now() + 450;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const delta = slide.getBoundingClientRect().left - track.getBoundingClientRect().left;
    track.scrollBy({
      left: delta,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  }

  const goPrevious = () => scrollToIndex(safeIndex - 1);
  const goNext = () => scrollToIndex(safeIndex + 1);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (total <= 1) return;
    const isRtl =
      typeof document !== 'undefined' && document.documentElement.dir === 'rtl';

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (isRtl) goPrevious();
      else goNext();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (isRtl) goNext();
      else goPrevious();
    } else if (event.key === 'Home') {
      event.preventDefault();
      scrollToIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      scrollToIndex(total - 1);
    }
  }

  function handleTrackScroll() {
    if (total <= 1 || Date.now() < programmaticUntilRef.current) return;
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const track = trackRef.current;
      if (!track) return;
      const trackLeft = track.getBoundingClientRect().left;
      let closestIndex = safeIndex;
      let smallestDistance = Number.POSITIVE_INFINITY;
      for (let i = 0; i < total; i += 1) {
        const slide = slideRefs.current[i];
        if (!slide) continue;
        const dist = Math.abs(slide.getBoundingClientRect().left - trackLeft);
        if (dist < smallestDistance) {
          smallestDistance = dist;
          closestIndex = i;
        }
      }
      setActiveIndex((current) => (current === closestIndex ? current : closestIndex));
    });
  }

  function retryPhoto(mediaId: string, slideKey: string) {
    setFailed((prev) => ({ ...prev, [slideKey]: false }));
    setRetries((prev) => ({ ...prev, [mediaId]: (prev[mediaId] ?? 0) + 1 }));
  }

  const isActiveFailed = Boolean(failed[activeKey]);
  const isActiveLoaded = Boolean(loadedMain[activeKey]);
  const isActiveLoading = !isActiveLoaded && !isActiveFailed;

  return (
    <section
      aria-label={t('gallery')}
      aria-roledescription={total > 1 ? 'carousel' : undefined}
      className="product-gallery"
      onKeyDown={handleKeyDown}
    >
      <div className="gallery-stage" aria-busy={isActiveLoading}>
        <div
          ref={trackRef}
          className="gallery-track"
          onScroll={handleTrackScroll}
        >
          {mediaIds.map((mediaId, index) => {
            const retryToken = retries[mediaId] ?? 0;
            const slideKey = `${mediaId}:${retryToken}`;
            const isSlideFailed = Boolean(failed[slideKey]);
            const isSlideLoaded = Boolean(loadedMain[slideKey]);
            const isSlideLoading = !isSlideLoaded && !isSlideFailed;
            const isActiveSlide = index === safeIndex;

            return (
              <div
                key={mediaId}
                ref={(node) => {
                  slideRefs.current[index] = node;
                }}
                className="gallery-slide"
                aria-hidden={!isActiveSlide}
              >
                {isSlideLoading && (
                  <div className="gallery-skeleton-overlay" aria-hidden="true">
                    <SkeletonPhotoIcon size={52} />
                  </div>
                )}
                {isSlideFailed ? (
                  <div className="gallery-fallback" role="status">
                    <ImageOff size={28} aria-hidden />
                    <p>{t('photoError')}</p>
                    <button
                      type="button"
                      className="button secondary gallery-retry"
                      tabIndex={isActiveSlide ? undefined : -1}
                      onClick={() => retryPhoto(mediaId, slideKey)}
                    >
                      <RefreshCw size={15} aria-hidden />
                      <span>{t('photoRetry')}</span>
                    </button>
                  </div>
                ) : (
                  <img
                    ref={(node) => {
                      slideImgRefs.current[index] = node;
                    }}
                    key={slideKey}
                    src={`/api/media/${mediaId}?listing=${listingId}&variant=full`}
                    alt={t('photo', { title, number: index + 1 })}
                    width={800}
                    height={600}
                    loading={index <= 1 ? 'eager' : 'lazy'}
                    decoding="async"
                    fetchPriority={index === 0 ? 'high' : 'auto'}
                    className={`gallery-main-image${isSlideLoaded ? ' is-loaded' : ' is-loading'}`}
                    onLoad={() =>
                      setLoadedMain((prev) => ({ ...prev, [slideKey]: true }))
                    }
                    onError={() =>
                      setFailed((prev) => ({ ...prev, [slideKey]: true }))
                    }
                  />
                )}
              </div>
            );
          })}
        </div>

        {total > 1 && (
          <>
            <button
              type="button"
              className="gallery-nav-btn is-prev"
              onClick={goPrevious}
              aria-label={t('prevPhoto')}
            >
              <ChevronLeft size={20} className="icon-directional" aria-hidden />
            </button>
            <button
              type="button"
              className="gallery-nav-btn is-next"
              onClick={goNext}
              aria-label={t('nextPhoto')}
            >
              <ChevronRight size={20} className="icon-directional" aria-hidden />
            </button>
            <div className="gallery-dots" aria-hidden="true">
              {mediaIds.map((mediaId, index) => (
                <span
                  key={`dot-${mediaId}`}
                  className={`gallery-dot${index === safeIndex ? ' is-active' : ''}`}
                />
              ))}
            </div>
            <span className="gallery-counter" dir="ltr" aria-live="polite">
              {t('photoCount', { current: safeIndex + 1, total })}
            </span>
          </>
        )}
      </div>

      {total > 1 && (
        <div className="gallery-thumbs" role="group" aria-label={t('gallery')}>
          {mediaIds.map((mediaId, index) => {
            const isSelected = index === safeIndex;
            const isThumbLoaded = Boolean(loadedThumbs[mediaId]);
            return (
              <button
                key={mediaId}
                ref={(node) => {
                  thumbRefs.current[index] = node;
                }}
                type="button"
                className={`gallery-thumb${isSelected ? ' is-active' : ''}${isThumbLoaded ? '' : ' is-loading'}`}
                onClick={() => scrollToIndex(index)}
                aria-pressed={isSelected}
                aria-current={isSelected ? 'true' : undefined}
                aria-label={t('selectPhoto', { number: index + 1, total })}
              >
                <img
                  ref={(node) => {
                    thumbImgRefs.current[index] = node;
                  }}
                  src={`/api/media/${mediaId}?listing=${listingId}&variant=thumb`}
                  alt=""
                  width={160}
                  height={120}
                  loading={index < 4 ? 'eager' : 'lazy'}
                  decoding="async"
                  className={isThumbLoaded ? 'is-loaded' : 'is-loading'}
                  onLoad={() => setLoadedThumbs((prev) => ({ ...prev, [mediaId]: true }))}
                  onError={() => setLoadedThumbs((prev) => ({ ...prev, [mediaId]: true }))}
                />
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
