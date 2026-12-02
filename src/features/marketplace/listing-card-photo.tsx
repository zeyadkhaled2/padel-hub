/* eslint-disable @next/next/no-img-element -- Authorization-checked photos bypass the shared optimizer. */
'use client';

import { useEffect, useRef, useState } from 'react';
import { SkeletonPhotoIcon } from '@/components/ui/skeleton-photo-icon';

interface ListingCardPhotoProps {
  src: string;
  alt: string;
}

export function ListingCardPhoto({ src, alt }: ListingCardPhotoProps) {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const isLoaded = loadedSrc === src;

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoadedSrc(src);
    }
  }, [src]);

  return (
    <>
      {!isLoaded && (
        <span className="card-photo-skeleton" aria-hidden="true">
          <SkeletonPhotoIcon size={36} />
        </span>
      )}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        width={640}
        height={480}
        loading="lazy"
        decoding="async"
        className={`card-photo-img${isLoaded ? ' is-loaded' : ' is-loading'}`}
        onLoad={() => setLoadedSrc(src)}
        onError={() => setLoadedSrc(src)}
      />
    </>
  );
}
