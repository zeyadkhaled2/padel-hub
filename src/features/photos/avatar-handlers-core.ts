import type { SupabaseClient } from '@supabase/supabase-js';
import { uuidSchema } from '@/lib/validation/shared';
import {
  PRIVATE_NO_STORE_HEADERS,
  PUBLIC_REVALIDATE_HEADERS,
  isPhotoErrorLike,
  type ProcessedPhotoOutputLike,
} from './handlers';
import { PHOTO_LIMITS, type PhotoManifest, type PhotoVariant } from './types';
import {
  formatPhotoEtag,
  hasSupabaseAuthCookie,
  matchesIfNoneMatch,
  parsePhotoManifest,
} from './validation';

function jsonError(code: string, status: number): Response {
  return Response.json({ error: code }, { status, headers: PRIVATE_NO_STORE_HEADERS });
}

export type AvatarOwnerProfileLike = {
  version: number;
  account_status: 'active' | 'hidden' | 'suspended';
  can_upload_custom_avatar: boolean;
};

export type AvatarHandlerDeps = {
  getAuthConfig: () => { origin: string } | null;
  getServiceConfig: () => { url: string; key: string } | null;
  getServiceClient: (timeoutMs: number) => SupabaseClient | null;
  getVerifiedUserClient: (request: Request) => Promise<{
    client: SupabaseClient;
    user: { id: string };
  } | null>;
  loadOwnerProfile: (
    userClient: SupabaseClient,
  ) => Promise<{ profile: AvatarOwnerProfileLike | null; error: boolean }>;
  readBody: (
    stream: ReadableStream<Uint8Array> | null,
    maxBytes?: number,
  ) => Promise<Buffer>;
  processPhoto: (bytes: Buffer) => Promise<ProcessedPhotoOutputLike>;
  uploadVariantsTracked: (
    adminClient: SupabaseClient,
    variants: ProcessedPhotoOutputLike['variants'],
  ) => Promise<{ ok: true; uploadedKeys: string[] } | { ok: false; uploadedKeys: string[] }>;
  removeVariants: (adminClient: SupabaseClient, keys: readonly string[]) => Promise<void>;
  isAssetUnreferenced: (adminClient: SupabaseClient, assetId: string) => Promise<boolean>;
  downloadVariant: (
    supabaseUrl: string,
    serviceKey: string,
    manifest: PhotoManifest,
    variant: PhotoVariant,
  ) => Promise<Buffer | null>;
};

// Postgres SQLSTATEs that guarantee save_profile_avatar rolled back cleanly and
// never committed the new media asset. Any other error (timeout, network drop,
// 5xx, unknown code) is ambiguous and must NOT trigger storage deletion.
function classifyDeterministicSaveRejection(
  code: string | undefined,
): { code: string; status: number } | null {
  switch (code) {
    case '42501':
      return { code: 'notAllowed', status: 403 };
    case 'PT409':
      return { code: 'conflict', status: 409 };
    case '22023':
    case '23514':
      return { code: 'invalidInput', status: 400 };
    default:
      return null;
  }
}

export function createAvatarHandlers(deps: AvatarHandlerDeps) {
  async function uploadCustomAvatar(request: Request): Promise<Response> {
    const auth = deps.getAuthConfig();
    const service = deps.getServiceConfig();
    if (!auth || !service) return jsonError('unavailable', 503);

    // H3: Follow the listing-upload origin policy strictly — missing, "null",
    // or mismatched Origin must fail before auth, processing, or storage.
    const origin = request.headers.get('origin');
    if (!origin || origin === 'null' || origin !== auth.origin) {
      return jsonError('notAllowed', 403);
    }

    const verified = await deps.getVerifiedUserClient(request);
    if (!verified) return jsonError('signin', 401);

    const rawVersion = request.headers.get('x-profile-version');
    const expectedVersion = rawVersion ? Number(rawVersion) : Number.NaN;
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
      return jsonError('invalidInput', 400);
    }

    // #10: Pre-check eligibility and optimistic version before rate-limiting,
    // Sharp processing, or uploading variants to Storage. Final transactional
    // enforcement still runs inside save_profile_avatar under row lock.
    const precheck = await deps.loadOwnerProfile(verified.client);
    if (precheck.error) return jsonError('unavailable', 503);
    if (
      !precheck.profile ||
      precheck.profile.account_status !== 'active' ||
      !precheck.profile.can_upload_custom_avatar
    ) {
      return jsonError('notAllowed', 403);
    }
    if (precheck.profile.version !== expectedVersion) {
      return jsonError('conflict', 409);
    }

    const adminClient = deps.getServiceClient(PHOTO_LIMITS.storageTimeoutMs);
    if (!adminClient) return jsonError('unavailable', 503);

    const { data: allowed, error: rateError } = await adminClient.rpc('consume_photo_upload', {
      p_owner: verified.user.id,
    });
    if (rateError) return jsonError('unavailable', 503);
    if (!allowed) return jsonError('rateLimited', 429);

    let rawBytes: Buffer;
    try {
      rawBytes = await deps.readBody(request.body, PHOTO_LIMITS.maxUploadBytes);
    } catch (err) {
      if (isPhotoErrorLike(err)) return jsonError(err.code, err.status);
      return jsonError('invalidFile', 400);
    }

    if (rawBytes.length === 0) {
      return jsonError('invalidFile', 400);
    }

    let processed: ProcessedPhotoOutputLike;
    try {
      processed = await deps.processPhoto(rawBytes);
    } catch (err) {
      if (isPhotoErrorLike(err)) return jsonError(err.code, err.status);
      return jsonError('invalidFile', 400);
    }

    let uploadedKeys: string[] = [];
    try {
      const stored = await deps.uploadVariantsTracked(adminClient, processed.variants);
      uploadedKeys = stored.uploadedKeys;
      if (!stored.ok) {
        // Partial storage failure: DB was never called, so only clean up the
        // keys uploaded by this specific failed attempt.
        if (uploadedKeys.length > 0) {
          await deps.removeVariants(adminClient, uploadedKeys);
        }
        return jsonError('unavailable', 503);
      }
    } catch {
      return jsonError('unavailable', 503);
    }

    let rpcResult: { data: unknown; error: { code?: string; message?: string } | null };
    try {
      rpcResult = await adminClient.rpc('save_profile_avatar', {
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
    } catch {
      // Uncertain commit outcome (network drop/timeout): NEVER delete storage.
      return jsonError('unavailable', 503);
    }

    if (rpcResult.error) {
      const deterministic = classifyDeterministicSaveRejection(rpcResult.error.code);
      if (deterministic) {
        // Only remove this attempt's uploaded keys after DB confirms the asset
        // is completely unreferenced (never touching approved or attached assets).
        try {
          const unreferenced = await deps.isAssetUnreferenced(adminClient, processed.assetId);
          if (unreferenced && uploadedKeys.length > 0) {
            await deps.removeVariants(adminClient, uploadedKeys);
          }
        } catch {
          // Do not mask the deterministic rejection or delete without confirmation.
        }
        return jsonError(deterministic.code, deterministic.status);
      }
      // Ambiguous DB error (5xx, timeout, unknown code): NEVER delete storage.
      return jsonError('unavailable', 503);
    }

    return Response.json(
      rpcResult.data ?? { media_id: processed.assetId, moderation_status: 'pending' },
      {
        status: 200,
        headers: PRIVATE_NO_STORE_HEADERS,
      },
    );
  }

  async function deliverAvatarPhoto(
    request: Request,
    mediaId: string,
  ): Promise<Response> {
    if (!uuidSchema.safeParse(mediaId).success) {
      return jsonError('notFound', 404);
    }

    const service = deps.getServiceConfig();
    const adminClient = deps.getServiceClient(PHOTO_LIMITS.storageTimeoutMs);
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
      const verified = await deps.getVerifiedUserClient(request);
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

    const bytes = await deps.downloadVariant(service.url, service.key, manifest, variant);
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

  async function deliverAdminAvatarPhoto(
    request: Request,
    mediaId: string,
  ): Promise<Response> {
    if (!uuidSchema.safeParse(mediaId).success) {
      return jsonError('notFound', 404);
    }
    const verified = await deps.getVerifiedUserClient(request);
    const service = deps.getServiceConfig();
    if (!verified || !service) return jsonError('notFound', 404);

    const { data, error } = await verified.client.rpc('admin_get_avatar_delivery', {
      p_asset: mediaId,
    });
    if (error || !data) return jsonError('notFound', 404);

    const manifest = parsePhotoManifest(data);
    if (!manifest) return jsonError('notFound', 404);

    const bytes = await deps.downloadVariant(service.url, service.key, manifest, 'card');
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

  return {
    uploadCustomAvatar,
    deliverAvatarPhoto,
    deliverAdminAvatarPhoto,
  };
}
