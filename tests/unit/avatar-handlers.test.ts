import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createAvatarHandlers,
  type AvatarHandlerDeps,
} from '@/features/photos/avatar-handlers-core';
import type { ProcessedPhotoOutputLike } from '@/features/photos/handlers';

const CONFIGURED_ORIGIN = 'https://raketna.example';
const ASSET_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ATTEMPT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OWNER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function sampleProcessed(): ProcessedPhotoOutputLike {
  const hash = 'a'.repeat(64);
  return {
    assetId: ASSET_ID,
    attemptId: ATTEMPT_ID,
    inputMime: 'image/png',
    width: 512,
    height: 512,
    storedBytes: 12345,
    fullHash: hash,
    manifest: {
      thumb: { key: `processed/${ASSET_ID}/${ATTEMPT_ID}/thumb.webp`, bytes: 1000, sha256: hash },
      card: { key: `processed/${ASSET_ID}/${ATTEMPT_ID}/card.webp`, bytes: 3000, sha256: hash },
      full: { key: `processed/${ASSET_ID}/${ATTEMPT_ID}/full.webp`, bytes: 8345, sha256: hash },
    },
    variants: [
      { key: `processed/${ASSET_ID}/${ATTEMPT_ID}/thumb.webp`, bytes: Buffer.from('thumb') },
      { key: `processed/${ASSET_ID}/${ATTEMPT_ID}/card.webp`, bytes: Buffer.from('card') },
      { key: `processed/${ASSET_ID}/${ATTEMPT_ID}/full.webp`, bytes: Buffer.from('full') },
    ],
  };
}

function makeFakeSupabase(rpcImpl: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>): SupabaseClient {
  return {
    rpc: rpcImpl,
  } as unknown as SupabaseClient;
}

function makeDeps(overrides: Partial<AvatarHandlerDeps> = {}) {
  const calls = {
    verifiedAuth: 0,
    loadProfile: 0,
    rateLimit: 0,
    processPhoto: 0,
    uploadVariants: 0,
    removedKeys: [] as string[][],
    unreferencedChecks: [] as string[],
  };

  const defaultRpc = async (fn: string) => {
    if (fn === 'consume_photo_upload') {
      calls.rateLimit += 1;
      return { data: true, error: null };
    }
    if (fn === 'save_profile_avatar') {
      return {
        data: { media_id: ASSET_ID, version: 3, moderation_status: 'pending' },
        error: null,
      };
    }
    return { data: null, error: null };
  };

  const fakeAdmin = makeFakeSupabase(defaultRpc);
  const fakeUser = makeFakeSupabase(defaultRpc);

  const deps: AvatarHandlerDeps = {
    getAuthConfig: () => ({ origin: CONFIGURED_ORIGIN }),
    getServiceConfig: () => ({ url: 'http://127.0.0.1:54321', key: 'service-key' }),
    getServiceClient: () => fakeAdmin,
    getVerifiedUserClient: async () => {
      calls.verifiedAuth += 1;
      return { client: fakeUser, user: { id: OWNER_ID } };
    },
    loadOwnerProfile: async () => {
      calls.loadProfile += 1;
      return {
        profile: { version: 2, account_status: 'active', can_upload_custom_avatar: true },
        error: false,
      };
    },
    readBody: async () => Buffer.from('fake-png-bytes'),
    processPhoto: async () => {
      calls.processPhoto += 1;
      return sampleProcessed();
    },
    uploadVariantsTracked: async (_client, variants) => {
      calls.uploadVariants += 1;
      return { ok: true, uploadedKeys: variants.map((v) => v.key) };
    },
    removeVariants: async (_client, keys) => {
      calls.removedKeys.push([...keys]);
    },
    isAssetUnreferenced: async (_client, assetId) => {
      calls.unreferencedChecks.push(assetId);
      return true;
    },
    downloadVariant: async () => Buffer.from('webp'),
    ...overrides,
  };

  return { handlers: createAvatarHandlers(deps), calls };
}

function makeUploadRequest(headers: Record<string, string> = {}) {
  return new Request(`${CONFIGURED_ORIGIN}/api/account/avatar`, {
    method: 'POST',
    headers,
    body: new Uint8Array([1, 2, 3, 4]),
  });
}

test('H3: avatar upload rejects missing, "null", and mismatched Origin before auth, Sharp, or storage', async () => {
  for (const originHeader of [undefined, 'null', 'https://evil.example', 'http://raketna.example']) {
    const { handlers, calls } = makeDeps();
    const headers: Record<string, string> = { 'x-profile-version': '2' };
    if (originHeader !== undefined) headers.origin = originHeader;

    const res = await handlers.uploadCustomAvatar(makeUploadRequest(headers));
    assert.equal(res.status, 403, `Expected 403 for Origin=${String(originHeader)}`);
    const json = (await res.json()) as { error: string };
    assert.equal(json.error, 'notAllowed');
    assert.equal(calls.verifiedAuth, 0);
    assert.equal(calls.loadProfile, 0);
    assert.equal(calls.processPhoto, 0);
    assert.equal(calls.uploadVariants, 0);
  }
});

test('H3: avatar upload succeeds on configured browser origin', async () => {
  const { handlers, calls } = makeDeps();
  const res = await handlers.uploadCustomAvatar(
    makeUploadRequest({ origin: CONFIGURED_ORIGIN, 'x-profile-version': '2' }),
  );
  assert.equal(res.status, 200);
  assert.equal(calls.processPhoto, 1);
  assert.equal(calls.uploadVariants, 1);
  assert.equal(calls.removedKeys.length, 0);
});

test('#10: stale version and ineligible profile reject before rate-limit, Sharp, or Storage', async () => {
  // Stale version (client sends 1, profile is at 2)
  const stale = makeDeps();
  const staleRes = await stale.handlers.uploadCustomAvatar(
    makeUploadRequest({ origin: CONFIGURED_ORIGIN, 'x-profile-version': '1' }),
  );
  assert.equal(staleRes.status, 409);
  assert.equal(stale.calls.rateLimit, 0);
  assert.equal(stale.calls.processPhoto, 0);
  assert.equal(stale.calls.uploadVariants, 0);

  // Ineligible Personal account (not unlocked)
  const locked = makeDeps({
    loadOwnerProfile: async () => ({
      profile: { version: 2, account_status: 'active', can_upload_custom_avatar: false },
      error: false,
    }),
  });
  const lockedRes = await locked.handlers.uploadCustomAvatar(
    makeUploadRequest({ origin: CONFIGURED_ORIGIN, 'x-profile-version': '2' }),
  );
  assert.equal(lockedRes.status, 403);
  assert.equal(locked.calls.rateLimit, 0);
  assert.equal(locked.calls.processPhoto, 0);
  assert.equal(locked.calls.uploadVariants, 0);

  // Suspended account
  const suspended = makeDeps({
    loadOwnerProfile: async () => ({
      profile: { version: 2, account_status: 'suspended', can_upload_custom_avatar: true },
      error: false,
    }),
  });
  const suspendedRes = await suspended.handlers.uploadCustomAvatar(
    makeUploadRequest({ origin: CONFIGURED_ORIGIN, 'x-profile-version': '2' }),
  );
  assert.equal(suspendedRes.status, 403);
  assert.equal(suspended.calls.processPhoto, 0);
  assert.equal(suspended.calls.uploadVariants, 0);
});

test('#10: partial storage upload cleans up only keys uploaded by that failed attempt', async () => {
  const partialKeys = [`processed/${ASSET_ID}/${ATTEMPT_ID}/thumb.webp`];
  const { handlers, calls } = makeDeps({
    uploadVariantsTracked: async () => ({ ok: false, uploadedKeys: partialKeys }),
  });

  const res = await handlers.uploadCustomAvatar(
    makeUploadRequest({ origin: CONFIGURED_ORIGIN, 'x-profile-version': '2' }),
  );
  assert.equal(res.status, 503);
  assert.deepEqual(calls.removedKeys, [partialKeys]);
});

test('#10: deterministic DB rejection cleans up attempt keys ONLY when confirmed unreferenced', async () => {
  const adminRejecting = makeFakeSupabase(async (fn) => {
    if (fn === 'consume_photo_upload') return { data: true, error: null };
    return { data: null, error: { code: 'PT409', message: 'Profile changed concurrently' } };
  });

  // Case A: Confirmed unreferenced -> remove this attempt's 3 keys
  const unref = makeDeps({
    getServiceClient: () => adminRejecting,
    isAssetUnreferenced: async (_c, id) => {
      assert.equal(id, ASSET_ID);
      return true;
    },
  });
  const unrefRes = await unref.handlers.uploadCustomAvatar(
    makeUploadRequest({ origin: CONFIGURED_ORIGIN, 'x-profile-version': '2' }),
  );
  assert.equal(unrefRes.status, 409);
  assert.equal(unref.calls.removedKeys.length, 1);
  assert.equal(unref.calls.removedKeys[0].length, 3);

  // Case B: Referenced (e.g., race/check returns false) -> MUST NOT delete storage
  const ref = makeDeps({
    getServiceClient: () => adminRejecting,
    isAssetUnreferenced: async () => false,
  });
  const refRes = await ref.handlers.uploadCustomAvatar(
    makeUploadRequest({ origin: CONFIGURED_ORIGIN, 'x-profile-version': '2' }),
  );
  assert.equal(refRes.status, 409);
  assert.equal(ref.calls.removedKeys.length, 0);
});

test('#10: ambiguous/uncertain DB commit error NEVER deletes uploaded storage variants', async () => {
  // Case A: Thrown network/timeout error from RPC
  const adminThrows = makeFakeSupabase(async (fn) => {
    if (fn === 'consume_photo_upload') return { data: true, error: null };
    throw new Error('AbortError: socket closed after commit');
  });
  const thrown = makeDeps({ getServiceClient: () => adminThrows });
  const thrownRes = await thrown.handlers.uploadCustomAvatar(
    makeUploadRequest({ origin: CONFIGURED_ORIGIN, 'x-profile-version': '2' }),
  );
  assert.equal(thrownRes.status, 503);
  assert.equal(thrown.calls.removedKeys.length, 0);
  assert.equal(thrown.calls.unreferencedChecks.length, 0);

  // Case B: Non-deterministic 5xx/unknown Postgres error
  const admin5xx = makeFakeSupabase(async (fn) => {
    if (fn === 'consume_photo_upload') return { data: true, error: null };
    return { data: null, error: { code: '57014', message: 'statement_timeout' } };
  });
  const timeout = makeDeps({ getServiceClient: () => admin5xx });
  const timeoutRes = await timeout.handlers.uploadCustomAvatar(
    makeUploadRequest({ origin: CONFIGURED_ORIGIN, 'x-profile-version': '2' }),
  );
  assert.equal(timeoutRes.status, 503);
  assert.equal(timeout.calls.removedKeys.length, 0);
  assert.equal(timeout.calls.unreferencedChecks.length, 0);
});
