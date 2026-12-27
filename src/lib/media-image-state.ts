export type MediaImageStatus = 'empty' | 'loading' | 'loaded' | 'error';

export interface MediaImageRecord {
  src: string;
  status: 'loaded' | 'error';
}

/**
 * Resolves the current render state for an image source without leaking stale
 * loaded/error state when `src` changes (e.g. switching carousel/gallery photos).
 */
export function resolveMediaImageStatus(
  src: string | null | undefined,
  record: MediaImageRecord | null,
): MediaImageStatus {
  if (!src) return 'empty';
  if (record && record.src === src) return record.status;
  return 'loading';
}

/**
 * Inspects a DOM <img> element after hydration or mount to detect images that
 * already settled from browser cache or failed before React attached listeners.
 */
export function resolveDomImageStatus(
  complete: boolean,
  naturalWidth: number,
): 'loaded' | 'error' | null {
  if (!complete) return null;
  return naturalWidth > 0 ? 'loaded' : 'error';
}
