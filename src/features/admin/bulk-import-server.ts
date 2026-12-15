import 'server-only';
import { z } from 'zod';
import { isPhotoErrorLike, PRIVATE_NO_STORE_HEADERS } from '@/features/photos/handlers';
import { processListingPhoto, readBoundedBody } from '@/features/photos/processing';
import { storePhotoVariants } from '@/features/photos/server';
import { PHOTO_LIMITS } from '@/features/photos/types';
import { parsePhotoUploadReceipt } from '@/features/photos/validation';
import { LISTING_TEXT_LIMITS, MAX_LISTING_PHOTOS } from '@/lib/domain/equipment';
import {
  equipmentCategorySchema,
  listingConditionSchema,
  listingPriceSchema,
  shoeSizeEuSchema,
  uuidSchema,
} from '@/lib/validation/shared';
import { serviceClient } from '@/server/supabase/clients';
import { authConfig } from '@/server/supabase/config';
import { verifiedUserClient } from '@/server/supabase/server';

const text = (field: keyof typeof LISTING_TEXT_LIMITS) =>
  z.string().trim().max(LISTING_TEXT_LIMITS[field]);

const importRow = z.strictObject({
  sku: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/),
  category: equipmentCategorySchema,
  title: text('title').min(3),
  brand: text('brand_custom').min(1),
  model: text('model'),
  condition: listingConditionSchema,
  price_egp: listingPriceSchema,
  description: text('description'),
  shoe_size_eu: shoeSizeEuSchema.nullable(),
  balls_quantity_packaging: text('balls_quantity_packaging').nullable(),
  condition_disclosure: text('condition_disclosure').nullable(),
  racket_damage_repair_disclosure: text('racket_damage_repair_disclosure').nullable(),
}).refine(row => row.category === 'shoes' ? row.shoe_size_eu !== null : row.shoe_size_eu === null)
  .refine(row => row.category === 'balls' ? (row.balls_quantity_packaging?.length ?? 0) >= 2 : row.balls_quantity_packaging === null)
  .refine(row => row.category === 'rackets' || row.racket_damage_repair_disclosure === null)
  .refine(row => row.category === 'accessories' || row.model.length > 0)
  .refine(row => row.condition === 'new' || (row.condition_disclosure?.length ?? 0) >= 3);

const listingResult = z.object({
  status: z.enum(['created', 'duplicate']),
  listingId: uuidSchema,
});

const photoContext = z.object({
  ownerId: uuidSchema,
  version: z.number().int().positive(),
  mediaCount: z.number().int().nonnegative(),
});

function reply(data: { status: 'created' | 'duplicate' | 'error'; code?: string; listingId?: string }, status = 200) {
  return Response.json(data, { status, headers: PRIVATE_NO_STORE_HEADERS });
}

function reject(code: string, http: number) {
  return reply({ status: 'error', code }, http);
}

function rpcError(code: string | undefined, phase: 'draft' | 'submit' | 'photo') {
  switch (code) {
    case '42501': return reject('forbidden', 403);
    case '54000': return reject('limit', 409);
    case 'PT409': return reject('conflict', 409);
    case 'PT429': return reject('limit', 429);
    case '23514': return reject(phase === 'submit' ? 'profile' : phase === 'photo' ? 'photo' : 'invalid', 422);
    case '22023':
    case '22P02':
    case '22001': return reject('invalid', 400);
    default: return reject('unavailable', 503);
  }
}

const maxBody = PHOTO_LIMITS.maxUploadBytes + 24_000;
let uploadsInFlight = 0;

export async function importBusinessListingRow(request: Request, sellerId: string): Promise<Response> {
  const config = authConfig();
  if (!config) return reject('unavailable', 503);
  if (request.headers.get('origin') !== config.origin) return reject('forbidden', 403);
  const seller = uuidSchema.safeParse(sellerId);
  if (!seller.success) return reject('invalid', 400);
  const contentType = request.headers.get('content-type');
  if (!contentType?.toLowerCase().startsWith('multipart/form-data;')) return reject('invalid', 400);
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > maxBody) return reject('photo', 413);

  const verified = await verifiedUserClient();
  if (!verified) return reject('forbidden', 403);
  const { client, user } = verified;
  const access = await client.rpc('admin_bulk_import_access');
  if (access.error || access.data !== true) {
    return access.error ? rpcError(access.error.code, 'draft') : reject('forbidden', 403);
  }

  let fields: FormData;
  try {
    const bytes = await readBoundedBody(request.body, maxBody);
    fields = await new Response(new Uint8Array(bytes), { headers: { 'Content-Type': contentType } }).formData();
  } catch (error) {
    return isPhotoErrorLike(error) && error.status === 413 ? reject('photo', 413) : reject('invalid', 400);
  }
  for (const key of fields.keys()) {
    if (!['confirmed', 'attemptId', 'row', 'listingId', 'intent', 'photoKey', 'photo'].includes(key) ||
        fields.getAll(key).length !== 1) return reject('invalid', 400);
  }

  const attempt = uuidSchema.safeParse(fields.get('attemptId'));
  if (fields.get('confirmed') !== 'yes' || !attempt.success) return reject('invalid', 400);
  const args = { p_seller: seller.data, p_attempt: attempt.data };
  const rawRow = fields.get('row');
  if (rawRow !== null) {
    if (typeof rawRow !== 'string' || rawRow.length > 10_000 ||
        fields.has('listingId') || fields.has('intent') || fields.has('photoKey') || fields.has('photo')) {
      return reject('invalid', 400);
    }
    let input: unknown;
    try { input = JSON.parse(rawRow); } catch { return reject('invalid', 400); }
    const row = importRow.safeParse(input);
    if (!row.success) return reject('invalid', 400);
    const created = await client.rpc('admin_bulk_create_draft', { ...args, p_row: row.data });
    if (created.error) return rpcError(created.error.code, 'draft');
    const parsed = listingResult.safeParse(created.data);
    return parsed.success ? reply(parsed.data) : reject('unavailable', 503);
  }

  const listing = uuidSchema.safeParse(fields.get('listingId'));
  if (!listing.success) return reject('invalid', 400);
  const listingArgs = { ...args, p_listing: listing.data };
  if (fields.get('intent') === 'submit') {
    if (fields.has('photo') || fields.has('photoKey')) return reject('invalid', 400);
    const pending = await client.rpc('admin_bulk_submit_draft', listingArgs);
    if (pending.error) return rpcError(pending.error.code, 'submit');
    const parsed = listingResult.safeParse(pending.data);
    return parsed.success ? reply(parsed.data) : reject('unavailable', 503);
  }

  if (fields.has('intent')) return reject('invalid', 400);
  const photo = fields.get('photo');
  const photoKey = uuidSchema.safeParse(fields.get('photoKey'));
  if (!(photo instanceof File) || !photo.size || !photoKey.success) return reject('invalid', 400);
  if (photo.size > PHOTO_LIMITS.maxUploadBytes) return reject('photo', 413);
  if (uploadsInFlight >= PHOTO_LIMITS.maxConcurrent) return reject('unavailable', 429);
  uploadsInFlight++;
  try {
    const auth = await client.rpc('admin_bulk_draft_context', listingArgs);
    if (auth.error) return rpcError(auth.error.code, 'photo');
    const draft = photoContext.safeParse(auth.data);
    if (!draft.success) return reject('unavailable', 503);
    const storage = serviceClient(PHOTO_LIMITS.storageTimeoutMs);
    if (!storage) return reject('unavailable', 503);

    const receipt = await storage.rpc('get_photo_upload_receipt', {
      p_owner: draft.data.ownerId,
      p_listing: listing.data,
      p_upload_key: photoKey.data,
    });
    if (receipt.error) return reject('unavailable', 503);
    if (parsePhotoUploadReceipt(receipt.data)) return reply({ status: 'created', listingId: listing.data });
    if (draft.data.mediaCount >= MAX_LISTING_PHOTOS) return reject('photo', 409);

    const processed = await processListingPhoto(Buffer.from(await photo.arrayBuffer()));
    await storePhotoVariants(storage, processed.variants);
    const saved = await storage.rpc('admin_bulk_save_photo', {
      p_actor: user.id,
      ...listingArgs,
      p_version: draft.data.version,
      p_asset: processed.assetId,
      p_storage_attempt: processed.attemptId,
      p_mime: processed.inputMime,
      p_bytes: processed.storedBytes,
      p_width: processed.width,
      p_height: processed.height,
      p_hash: processed.fullHash,
      p_manifest: processed.manifest,
      p_upload_key: photoKey.data,
    });
    if (saved.error) return rpcError(saved.error.code, 'photo');
    if (!uuidSchema.safeParse(saved.data?.id).success) return reject('unavailable', 503);
    return reply({ status: 'created', listingId: listing.data });
  } catch (error) {
    return isPhotoErrorLike(error) && error.status < 500 ? reject('photo', 422) : reject('unavailable', 503);
  } finally {
    uploadsInFlight--;
  }
}
