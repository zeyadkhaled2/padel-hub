import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchMyProfileBundle } from '@/features/profile/server';
import { serviceClient } from '@/server/supabase/clients';
import { authConfig, serviceConfig } from '@/server/supabase/config';
import { verifiedUserClient } from '@/server/supabase/server';
import { createAvatarHandlers } from './avatar-handlers-core';
import { processListingPhoto, readBoundedBody } from './processing';
import {
  defaultDownloadVerifiedVariant,
  removePhotoVariants,
  storePhotoVariantsTracked,
} from './server';

async function checkAssetUnreferenced(
  adminClient: SupabaseClient,
  assetId: string,
): Promise<boolean> {
  const { data, error } = await adminClient.rpc('is_media_asset_unreferenced', {
    p_asset: assetId,
  });
  return !error && data === true;
}

const defaultAvatarHandlers = createAvatarHandlers({
  getAuthConfig: () => authConfig(),
  getServiceConfig: () => serviceConfig(),
  getServiceClient: (timeoutMs) => serviceClient(timeoutMs),
  getVerifiedUserClient: () => verifiedUserClient(),
  loadOwnerProfile: async (userClient) => {
    const res = await fetchMyProfileBundle(userClient);
    if (res.error) return { profile: null, error: true };
    if (!res.profile) return { profile: null, error: false };
    return {
      profile: {
        version: res.profile.version,
        account_status: res.profile.account_status,
        can_upload_custom_avatar: Boolean(res.profile.can_upload_custom_avatar),
      },
      error: false,
    };
  },
  readBody: (stream, maxBytes) => readBoundedBody(stream, maxBytes),
  processPhoto: (bytes) => processListingPhoto(bytes),
  uploadVariantsTracked: storePhotoVariantsTracked,
  removeVariants: removePhotoVariants,
  isAssetUnreferenced: checkAssetUnreferenced,
  downloadVariant: defaultDownloadVerifiedVariant,
});

export const uploadCustomAvatar = defaultAvatarHandlers.uploadCustomAvatar;
export const deliverAvatarPhoto = defaultAvatarHandlers.deliverAvatarPhoto;
export const deliverAdminAvatarPhoto = defaultAvatarHandlers.deliverAdminAvatarPhoto;
