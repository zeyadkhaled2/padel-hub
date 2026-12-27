/* eslint-disable @next/next/no-img-element -- Authorization-checked media bypasses the shared image optimizer. */
'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ImageOff } from 'lucide-react';
import { SkeletonPhotoIcon } from '@/components/ui/skeleton-photo-icon';
import {
  resolveDomImageStatus,
  resolveMediaImageStatus,
  type MediaImageRecord,
} from '@/lib/media-image-state';

export interface MediaImageProps {
  src?: string | null;
  alt: string;
  width: number;
  height: number;
  className?: string;
  imgClassName?: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
  iconSize?: number;
  emptyFallback?: ReactNode;
}

/**
 * Lightweight, authorization-safe equipment photo wrapper.
 * Explicitly separates empty, loading, loaded, and error states so broken
 * browser image icons, overflowing alt text, and infinite skeletons never appear.
 */
export function MediaImage({
  src,
  alt,
  width,
  height,
  className = '',
  imgClassName = '',
  loading = 'lazy',
  fetchPriority,
  iconSize = 20,
  emptyFallback,
}: MediaImageProps) {
  const [record, setRecord] = useState<MediaImageRecord | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const normalizedSrc = src?.trim() ? src : null;
  const status = resolveMediaImageStatus(normalizedSrc, record);

  useEffect(() => {
    if (!normalizedSrc) return;
    const img = imgRef.current;
    if (!img) return;
    const settled = resolveDomImageStatus(img.complete, img.naturalWidth);
    if (!settled) return;
    const frame = requestAnimationFrame(() => {
      setRecord((prev) =>
        prev && prev.src === normalizedSrc && prev.status === settled
          ? prev
          : { src: normalizedSrc, status: settled },
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [normalizedSrc]);

  return (
    <span
      className={`media-img-wrap${className ? ` ${className}` : ''}`}
      data-img-state={status}
    >
      {status === 'empty' ? (
        emptyFallback ?? (
          <span className="media-img-fallback is-empty" aria-hidden="true">
            <SkeletonPhotoIcon size={iconSize} />
          </span>
        )
      ) : status === 'error' ? (
        <span className="media-img-fallback is-error" aria-hidden="true">
          <ImageOff size={iconSize} />
        </span>
      ) : (
        <>
          {status === 'loading' && (
            <span className="media-img-skeleton" aria-hidden="true">
              <SkeletonPhotoIcon size={iconSize} />
            </span>
          )}
          <img
            key={normalizedSrc}
            ref={imgRef}
            src={normalizedSrc!}
            alt={alt}
            width={width}
            height={height}
            loading={loading}
            fetchPriority={fetchPriority}
            decoding="async"
            draggable={false}
            className={`media-img-el${status === 'loaded' ? ' is-loaded' : ' is-loading'}${imgClassName ? ` ${imgClassName}` : ''}`}
            onLoad={() => setRecord({ src: normalizedSrc!, status: 'loaded' })}
            onError={() => setRecord({ src: normalizedSrc!, status: 'error' })}
          />
        </>
      )}
    </span>
  );
}
