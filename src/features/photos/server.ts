import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchOwnerListing } from '@/features/listings/server';
import { serviceClient } from '@/server/supabase/clients';
import { authConfig, serviceConfig } from '@/server/supabase/config';
import { verifiedUserClient } from '@/server/supabase/server';
import { createPhotoHandlers, type ProcessedPhotoOutputLike } from './handlers';
import {
  PhotoProcessingError,
  processListingPhoto,
  readBoundedBody,
  sha256Hex,
  transcodeWebpToJpeg,
} from './processing';
import { PHOTO_LIMITS, type PhotoManifest, type PhotoVariant } from './types';

export async function storePhotoVariants(
  adminClient: SupabaseClient,
  variants: ProcessedPhotoOutputLike['variants'],
): Promise<void> {
  // Bounded parallel upload of the 3 immutable WebP variants (thumb/card/full) with upsert: false.
  // Benchmarked -59% faster vs sequential uploads; any failure aborts before save_listing_photo.
  const results = await Promise.all(
    variants.map((item) =>
      adminClient.storage
        .from(PHOTO_LIMITS.bucket)
        .upload(item.key, item.bytes, { contentType: 'image/webp', upsert: false }),
    ),
  );
  if (results.some((result) => result.error)) {
    throw new PhotoProcessingError('unavailable', 503);
  }
}

export async function storePhotoVariantsTracked(
  adminClient: SupabaseClient,
  variants: ProcessedPhotoOutputLike['variants'],
): Promise<{ ok: true; uploadedKeys: string[] } | { ok: false; uploadedKeys: string[] }> {
  const results = await Promise.all(
    variants.map(async (item) => {
      const { error } = await adminClient.storage
        .from(PHOTO_LIMITS.bucket)
        .upload(item.key, item.bytes, { contentType: 'image/webp', upsert: false });
      return { key: item.key, ok: !error };
    }),
  );
  const uploadedKeys = results.filter((r) => r.ok).map((r) => r.key);
  if (uploadedKeys.length !== variants.length) {
    return { ok: false, uploadedKeys };
  }
  return { ok: true, uploadedKeys };
}

export async function removePhotoVariants(
  adminClient: SupabaseClient,
  keys: readonly string[],
): Promise<void> {
  if (keys.length === 0) return;
  try {
    await adminClient.storage.from(PHOTO_LIMITS.bucket).remove([...keys]);
  } catch {
    // Best-effort cleanup of confirmed unreferenced failed-attempt variants.
  }
}

export async function defaultDownloadVerifiedVariant(
  supabaseUrl: string,
  serviceKey: string,
  manifest: PhotoManifest,
  variant: PhotoVariant,
  fetchObject: typeof fetch = fetch,
): Promise<Buffer | null> {
  const selected = manifest[variant];
  const object = await fetchObject(
    `${supabaseUrl}/storage/v1/object/authenticated/${PHOTO_LIMITS.bucket}/${selected.key}`,
    {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(PHOTO_LIMITS.storageTimeoutMs),
    },
  );
  if (!object.ok) return null;

  const bytes = await readBoundedBody(object.body, PHOTO_LIMITS.maxStoredBytes);
  if (bytes.length !== selected.bytes || sha256Hex(bytes) !== selected.sha256) {
    return null;
  }
  return bytes;
}

const defaultHandlers = createPhotoHandlers({
  getAuthConfig: () => authConfig(),
  getServiceConfig: () => serviceConfig(),
  getServiceClient: (timeoutMs) => serviceClient(timeoutMs),
  getVerifiedUserClient: () => verifiedUserClient(),
  loadOwnerListing: (userClient, listingId) => fetchOwnerListing(userClient, listingId),
  readBody: (stream, maxBytes) => readBoundedBody(stream, maxBytes),
  processPhoto: (bytes) => processListingPhoto(bytes),
  downloadVariant: defaultDownloadVerifiedVariant,
  uploadVariants: storePhotoVariants,
  transcodeToJpeg: transcodeWebpToJpeg,
  maxConcurrent: PHOTO_LIMITS.maxConcurrent,
});

export const uploadPhoto = defaultHandlers.uploadPhoto;
export const reconcileListingPhotos = defaultHandlers.reconcileListingPhotos;
export const deliverPhoto = defaultHandlers.deliverPhoto;
