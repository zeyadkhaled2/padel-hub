/* eslint-disable @next/next/no-img-element -- Protected photos must not enter the shared optimizer. */
'use client';

import { Button } from '@/components/ui/button';

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type TouchEvent,
} from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useTranslations } from 'next-intl';
import {
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Maximize2,
  RefreshCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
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
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const [loadedMain, setLoadedMain] = useState<Record<string, boolean>>({});
  const [loadedThumbs, setLoadedThumbs] = useState<Record<string, boolean>>({});
  const [retries, setRetries] = useState<Record<string, number>>({});
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const slideImgRefs = useRef<(HTMLImageElement | null)[]>([]);
  const thumbImgRefs = useRef<(HTMLImageElement | null)[]>([]);
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const programmaticUntilRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);
  const lightboxTouchStartX = useRef<number | null>(null);

  const total = mediaIds.length;
  const safeIndex = total > 0 ? Math.min(activeIndex, total - 1) : 0;
  const activeMediaId = mediaIds[safeIndex];
  const activeRetryToken = activeMediaId ? (retries[activeMediaId] ?? 0) : 0;
  const activeKey = activeMediaId ? `${activeMediaId}:${activeRetryToken}` : '';
  const activeSrc = activeMediaId
    ? `/api/media/${activeMediaId}?listing=${listingId}&variant=full`
    : '';

  useEffect(() => {
    const readyKeys: string[] = [];
    const failedKeys: string[] = [];
    mediaIds.forEach((mediaId, index) => {
      const img = slideImgRefs.current[index];
      const slideKey = `${mediaId}:${retries[mediaId] ?? 0}`;
      if (!img?.complete) return;
      if (img.naturalWidth > 0) readyKeys.push(slideKey);
      else failedKeys.push(slideKey);
    });
    if (readyKeys.length === 0 && failedKeys.length === 0) return;
    const frame = requestAnimationFrame(() => {
      if (readyKeys.length > 0) {
        setLoadedMain((prev) => {
          if (readyKeys.every((key) => prev[key])) return prev;
          const next = { ...prev };
          for (const key of readyKeys) next[key] = true;
          return next;
        });
      }
      if (failedKeys.length > 0) {
        setFailed((prev) => {
          if (failedKeys.every((key) => prev[key])) return prev;
          const next = { ...prev };
          for (const key of failedKeys) next[key] = true;
          return next;
        });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [mediaIds, retries]);

  useEffect(() => {
    const readyIds: string[] = [];
    const failedIds: string[] = [];
    mediaIds.forEach((mediaId, index) => {
      const img = thumbImgRefs.current[index];
      if (!img?.complete) return;
      if (img.naturalWidth > 0) readyIds.push(mediaId);
      else failedIds.push(mediaId);
    });
    if (readyIds.length === 0 && failedIds.length === 0) return;
    const frame = requestAnimationFrame(() => {
      if (readyIds.length > 0) {
        setLoadedThumbs((prev) => {
          if (readyIds.every((id) => prev[id])) return prev;
          const next = { ...prev };
          for (const id of readyIds) next[id] = true;
          return next;
        });
      }
      if (failedIds.length > 0) {
        setFailedThumbs((prev) => {
          if (failedIds.every((id) => prev[id])) return prev;
          const next = { ...prev };
          for (const id of failedIds) next[id] = true;
          return next;
        });
      }
    });
    return () => cancelAnimationFrame(frame);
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
    setZoomed(false);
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
      event.stopPropagation();
      if (isRtl) goPrevious();
      else goNext();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      event.stopPropagation();
      if (isRtl) goNext();
      else goPrevious();
    } else if (event.key === 'Home') {
      event.preventDefault();
      event.stopPropagation();
      scrollToIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      event.stopPropagation();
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

  function openLightbox() {
    if (failed[activeKey]) return;
    setZoomed(false);
    setLightboxOpen(true);
  }

  function handleLightboxOpenChange(nextOpen: boolean) {
    setZoomed(false);
    setLightboxOpen(nextOpen);
  }

  function handleLightboxTouchStart(event: TouchEvent<HTMLDivElement>) {
    if (zoomed || total <= 1 || event.touches.length !== 1) return;
    lightboxTouchStartX.current = event.touches[0].clientX;
  }

  function handleLightboxTouchEnd(event: TouchEvent<HTMLDivElement>) {
    if (
      zoomed ||
      total <= 1 ||
      lightboxTouchStartX.current === null ||
      event.changedTouches.length === 0
    ) {
      return;
    }
    const deltaX = event.changedTouches[0].clientX - lightboxTouchStartX.current;
    lightboxTouchStartX.current = null;
    if (Math.abs(deltaX) < 42) return;
    const isRtl =
      typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
    if (deltaX < 0) {
      if (isRtl) goPrevious();
      else goNext();
    } else {
      if (isRtl) goNext();
      else goPrevious();
    }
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
          tabIndex={total > 1 ? 0 : undefined}
          role={total > 1 ? 'region' : undefined}
          aria-label={total > 1 ? t('gallery') : undefined}
          onScroll={handleTrackScroll}
        >
          {mediaIds.map((mediaId, index) => {
            const retryToken = retries[mediaId] ?? 0;
            const slideKey = `${mediaId}:${retryToken}`;
            const isSlideFailed = Boolean(failed[slideKey]);
            // Never gate the SSR LCP hero image (index 0, initial attempt) behind opacity: 0 waiting for client hydration.
            const isSlideLoaded =
              (index === 0 && retryToken === 0 && !isSlideFailed) ||
              Boolean(loadedMain[slideKey]);
            const isSlideLoading = !isSlideLoaded && !isSlideFailed;
            const isActiveSlide = index === safeIndex;

            return (
              <div
                key={mediaId}
                ref={(node) => {
                  slideRefs.current[index] = node;
                }}
                role="group"
                aria-roledescription="slide"
                aria-label={t('photoCount', { current: index + 1, total })}
                data-active={isActiveSlide ? 'true' : undefined}
                className="gallery-slide"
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
                    <Button variant="secondary" className="gallery-retry"
                      type="button"
                      tabIndex={isActiveSlide ? undefined : -1}
                      onClick={() => retryPhoto(mediaId, slideKey)}
                    >
                      <RefreshCw size={15} aria-hidden />
                      <span>{t('photoRetry')}</span>
                    </Button>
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
                    loading={index === 0 ? 'eager' : 'lazy'}
                    decoding="async"
                    fetchPriority={index === 0 ? 'high' : 'low'}
                    className={`gallery-main-image${isSlideLoaded ? ' is-loaded' : ' is-loading'}`}
                    style={{ cursor: isSlideLoaded ? 'zoom-in' : undefined }}
                    onClick={() => {
                      if (isSlideLoaded) {
                        setActiveIndex(index);
                        setZoomed(false);
                        setLightboxOpen(true);
                      }
                    }}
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

        {!isActiveFailed && (
          <button
            type="button"
            className="gallery-expand-btn"
            ref={expandButtonRef}
            onClick={openLightbox}
            aria-label={t('openFullscreen')}
          >
            <Maximize2 size={16} aria-hidden />
          </button>
        )}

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
            const isThumbFailed = Boolean(failedThumbs[mediaId]);
            const isThumbLoaded = Boolean(loadedThumbs[mediaId]) && !isThumbFailed;
            const isThumbLoading = !isThumbLoaded && !isThumbFailed;
            return (
              <button
                key={mediaId}
                ref={(node) => {
                  thumbRefs.current[index] = node;
                }}
                type="button"
                className={`gallery-thumb${isSelected ? ' is-active' : ''}${isThumbLoading ? ' is-loading' : ''}${isThumbFailed ? ' is-error' : ''}`}
                onClick={() => scrollToIndex(index)}
                aria-pressed={isSelected}
                aria-current={isSelected ? 'true' : undefined}
                aria-label={t('selectPhoto', { number: index + 1, total })}
              >
                {isThumbFailed ? (
                  <span className="gallery-thumb-fallback" aria-hidden="true">
                    <ImageOff size={16} />
                  </span>
                ) : (
                  <img
                    ref={(node) => {
                      thumbImgRefs.current[index] = node;
                    }}
                    src={`/api/media/${mediaId}?listing=${listingId}&variant=thumb`}
                    alt=""
                    width={160}
                    height={120}
                    loading={index === 0 ? 'eager' : 'lazy'}
                    decoding="async"
                    className={isThumbLoaded ? 'is-loaded' : 'is-loading'}
                    onLoad={() => setLoadedThumbs((prev) => ({ ...prev, [mediaId]: true }))}
                    onError={() => setFailedThumbs((prev) => ({ ...prev, [mediaId]: true }))}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      <DialogPrimitive.Root open={lightboxOpen} onOpenChange={handleLightboxOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="gallery-lightbox-overlay" />
          <DialogPrimitive.Content
            className="gallery-lightbox-content"
            onKeyDown={handleKeyDown}
            onCloseAutoFocus={(event) => {
              if (expandButtonRef.current) {
                event.preventDefault();
                expandButtonRef.current.focus();
              }
            }}
          >
            <DialogPrimitive.Title className="sr-only">
              {t('photo', { title, number: safeIndex + 1 })}
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">
              {t('openFullscreen')}
            </DialogPrimitive.Description>

            <div className="gallery-lightbox-bar">
              {total > 1 ? (
                <span className="gallery-lightbox-count" dir="ltr" aria-live="polite">
                  {t('photoCount', { current: safeIndex + 1, total })}
                </span>
              ) : (
                <span />
              )}

              <div className="gallery-lightbox-actions">
                <button
                  type="button"
                  className="gallery-lightbox-btn"
                  onClick={() => setZoomed((current) => !current)}
                  aria-label={zoomed ? t('zoomOut') : t('zoomIn')}
                  aria-pressed={zoomed}
                >
                  {zoomed ? <ZoomOut size={18} aria-hidden /> : <ZoomIn size={18} aria-hidden />}
                </button>
                <DialogPrimitive.Close
                  className="gallery-lightbox-btn"
                  aria-label={t('closeFullscreen')}
                >
                  <X size={18} aria-hidden />
                </DialogPrimitive.Close>
              </div>
            </div>

            <div
              className={`gallery-lightbox-stage${zoomed ? ' is-zoomed' : ''}`}
              onTouchStart={handleLightboxTouchStart}
              onTouchEnd={handleLightboxTouchEnd}
              onDoubleClick={() => setZoomed((current) => !current)}
            >
              {activeSrc && (
                <img
                  src={activeSrc}
                  alt={t('photo', { title, number: safeIndex + 1 })}
                  className={`gallery-lightbox-img${zoomed ? ' is-zoomed' : ''}`}
                  onClick={() => setZoomed((current) => !current)}
                />
              )}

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
                </>
              )}
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </section>
  );
}
