import 'server-only';
import { serviceClient } from '@/server/supabase/clients';
import { authConfig, serviceConfig } from '@/server/supabase/config';
import { verifiedUserClient } from '@/server/supabase/server';
import { uuidSchema } from '@/lib/validation/shared';
import {
  PRIVATE_NO_STORE_HEADERS,
  PUBLIC_REVALIDATE_HEADERS,
  isPhotoErrorLike,
} from './handlers';
import { processListingPhoto, readBoundedBody } from './processing';
import { defaultDownloadVerifiedVariant, storePhotoVariants } from './server';
import { PHOTO_LIMITS, type PhotoVariant } from './types';
import { formatPhotoEtag, hasSupabaseAuthCookie, matchesIfNoneMatch, parsePhotoManifest } from './validation';

function jsonError(code: string, status: number): Response {
  return Response.json({ error: code }, { status, headers: PRIVATE_NO_STORE_HEADERS });
}

export async function uploadCustomAvatar(request: Request): Promise<Response> {
  const auth = authConfig();
  const service = serviceConfig();
  if (!auth || !service) return jsonError('unavailable', 503);

  const origin = request.headers.get('origin');
  if (origin && origin !== auth.origin) {
    return jsonError('notAllowed', 403);
  }

  const verified = await verifiedUserClient();
  if (!verified) return jsonError('signin', 401);

  const rawVersion = request.headers.get('x-profile-version');
  const expectedVersion = rawVersion ? Number(rawVersion) : Number.NaN;
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    return jsonError('invalidInput', 400);
  }

  const adminClient = serviceClient(PHOTO_LIMITS.storageTimeoutMs);
  if (!adminClient) return jsonError('unavailable', 503);

  const { data: allowed, error: rateError } = await adminClient.rpc('consume_photo_upload', {
    p_owner: verified.user.id,
  });
  if (rateError) return jsonError('unavailable', 503);
  if (!allowed) return jsonError('rateLimited', 429);

  let rawBytes: Buffer;
  try {
    rawBytes = await readBoundedBody(request.body, PHOTO_LIMITS.maxUploadBytes);
  } catch (err) {
    if (isPhotoErrorLike(err)) return jsonError(err.code, err.status);
    return jsonError('invalidFile', 400);
  }

  if (rawBytes.length === 0) {
    return jsonError('invalidFile', 400);
  }

  let processed;
  try {
    processed = await processListingPhoto(rawBytes);
  } catch (err) {
    if (isPhotoErrorLike(err)) return jsonError(err.code, err.status);
    return jsonError('invalidFile', 400);
  }

  try {
    await storePhotoVariants(adminClient, processed.variants);
  } catch {
    return jsonError('unavailable', 503);
  }

  const { data, error } = await adminClient.rpc('save_profile_avatar', {
    p_owner: verified.user.id,
    p_expected_version: expectedVersion,
    p_asset: processed.assetId,
    p_attempt: processed.attemptId,
    p_mime: processed.inputMime,
    p_bytes: processed.storedBytes,
    p_width: processed.width,
    p_height: processed.height,
    p_hash: processed.fullHash,
    p_manifest: processed.manifest,
  });

  if (error) {
    if (error.code === '42501') return jsonError('notAllowed', 403);
    if (error.code === 'PT409') return jsonError('conflict', 409);
    return jsonError('unavailable', 503);
  }

  return Response.json(data ?? { media_id: processed.assetId, moderation_status: 'pending' }, {
    status: 200,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
}

export async function deliverAvatarPhoto(
  request: Request,
  mediaId: string,
): Promise<Response> {
  if (!uuidSchema.safeParse(mediaId).success) {
    return jsonError('notFound', 404);
  }

  const service = serviceConfig();
  const adminClient = serviceClient(PHOTO_LIMITS.storageTimeoutMs);
  if (!service || !adminClient) return jsonError('unavailable', 503);

  const url = new URL(request.url);
  const rawVariant = url.searchParams.get('variant') ?? 'thumb';
  const variant: PhotoVariant =
    rawVariant === 'card' || rawVariant === 'full' ? rawVariant : 'thumb';

  // Anonymous-first lookup for approved public avatars (zero auth overhead for public browsing).
  let delivery: { manifest: unknown; is_public: boolean } | null = null;
  const anonAttempt = await adminClient.rpc('get_avatar_delivery', {
    p_asset: mediaId,
    p_viewer: null,
  });
  if (anonAttempt.error) return jsonError('unavailable', 503);
  if (anonAttempt.data && typeof anonAttempt.data === 'object') {
    delivery = anonAttempt.data as { manifest: unknown; is_public: boolean };
  }

  // Only check verified session if not publicly approved AND auth cookies are present (owner preview).
  if (!delivery && hasSupabaseAuthCookie(request.headers.get('cookie'))) {
    const verified = await verifiedUserClient();
    if (verified) {
      const ownerAttempt = await adminClient.rpc('get_avatar_delivery', {
        p_asset: mediaId,
        p_viewer: verified.user.id,
      });
      if (ownerAttempt.error) return jsonError('unavailable', 503);
      if (ownerAttempt.data && typeof ownerAttempt.data === 'object') {
        delivery = ownerAttempt.data as { manifest: unknown; is_public: boolean };
      }
    }
  }

  if (!delivery) return jsonError('notFound', 404);
  const manifest = parsePhotoManifest(delivery.manifest);
  if (!manifest) return jsonError('notFound', 404);

  const etag = delivery.is_public ? formatPhotoEtag(manifest[variant].sha256) : null;
  if (etag && matchesIfNoneMatch(request.headers.get('if-none-match'), etag)) {
    return new Response(null, {
      status: 304,
      headers: { ...PUBLIC_REVALIDATE_HEADERS, ETag: etag },
    });
  }

  const bytes = await defaultDownloadVerifiedVariant(service.url, service.key, manifest, variant);
  if (!bytes) return jsonError('notFound', 404);

  const headers: Record<string, string> = delivery.is_public
    ? {
        ...PUBLIC_REVALIDATE_HEADERS,
        'Content-Type': 'image/webp',
        'Content-Length': String(bytes.length),
        ...(etag ? { ETag: etag } : {}),
      }
    : {
        ...PRIVATE_NO_STORE_HEADERS,
        'Content-Type': 'image/webp',
        'Content-Length': String(bytes.length),
      };

  return new Response(request.method === 'HEAD' ? null : new Uint8Array(bytes), {
    status: 200,
    headers,
  });
}

export async function deliverAdminAvatarPhoto(
  request: Request,
  mediaId: string,
): Promise<Response> {
  if (!uuidSchema.safeParse(mediaId).success) {
    return jsonError('notFound', 404);
  }
  const verified = await verifiedUserClient();
  const service = serviceConfig();
  if (!verified || !service) return jsonError('notFound', 404);

  const { data, error } = await verified.client.rpc('admin_get_avatar_delivery', {
    p_asset: mediaId,
  });
  if (error || !data) return jsonError('notFound', 404);

  const manifest = parsePhotoManifest(data);
  if (!manifest) return jsonError('notFound', 404);

  const bytes = await defaultDownloadVerifiedVariant(service.url, service.key, manifest, 'card');
  if (!bytes) return jsonError('notFound', 404);

  return new Response(request.method === 'HEAD' ? null : new Uint8Array(bytes), {
    status: 200,
    headers: {
      ...PRIVATE_NO_STORE_HEADERS,
      'Content-Type': 'image/webp',
      'Content-Length': String(bytes.length),
    },
  });
}
