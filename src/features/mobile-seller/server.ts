import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { authConfig,serviceConfig } from '@/server/supabase/config';
import { isPrivilegedSupabaseKey,isPublishableSupabaseKey } from '@/server/supabase/env';
import { classifySessionAmr,isSignupSessionCandidate } from '@/features/auth/validation';
import { changeOwnerListingStatus,fetchOwnerListing,submitOrWithdrawOwnerListing } from '@/features/listings/server';
import { parseAccountDeletionRequest,parseProfileBundle } from '@/features/profile/validation';
import { createPhotoHandlers,PRIVATE_NO_STORE_HEADERS } from '@/features/photos/handlers';
import { defaultDownloadVerifiedVariant,storePhotoVariants } from '@/features/photos/server';
import { processListingPhoto,readBoundedBody } from '@/features/photos/processing';
import { PHOTO_LIMITS } from '@/features/photos/types';
import { uuidSchema } from '@/lib/validation/shared';
import { mandatoryUploadIntent,nativeBearer,nativeBridgeMode,nativeBridgeRequest,nativeSubmitPhotoCount,readNativeSubmit,scopedNativeFetch } from './validation';

function mobileConfig(){
  const config=authConfig();
  const mode=nativeBridgeMode({
    deployment:process.env.VERCEL_ENV,
    enabled:process.env.PADELHUB_MOBILE_ISOLATED_ENABLED,
    staging:process.env.PADELHUB_MOBILE_INTERNAL_STAGING,
    appOrigin:config?.origin,
    supabaseOrigin:config?.url,
  });
  return config&&mode&&isPublishableSupabaseKey(config.key)?{...config,mode}:null;
}

function mobileServiceConfig(){
  const auth=mobileConfig(),service=serviceConfig();
  if(!auth||!service||service.url!==auth.url||service.origin!==auth.origin)return null;
  if(auth.mode==='production'&&!isPrivilegedSupabaseKey(service.key))return null;
  return service;
}

async function verifiedMobileUser(request:Request){
  const config=mobileConfig();
  if(!config||!nativeBridgeRequest(request,config.origin,config.mode)) return null;
  const token=nativeBearer(request,config.origin);
  if(!token)return null;
  const client=createClient(config.url,config.key,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{headers:{Authorization:'Bearer '+token},fetch:scopedNativeFetch(config.url,10_000)},
  });
  try{
    const user=await client.auth.getUser(token);
    if(user.error||!user.data.user?.email_confirmed_at||!uuidSchema.safeParse(user.data.user.id).success) return null;
    const aal=await client.auth.mfa.getAuthenticatorAssuranceLevel(token);
    if(aal.error||!aal.data)return null;
    const classification=classifySessionAmr(aal.data.currentAuthenticationMethods);
    if(classification !== 'primary' && !isSignupSessionCandidate(classification))return null;
    const active=await client.rpc('is_my_account_session_active');
    if(active.error||active.data!==true)return null;
    const [profile,deletion]=await Promise.all([client.rpc('get_my_profile_bundle'),client.rpc('get_my_account_deletion_request')]);
    if(profile.error||deletion.error)return null;
    const parsedProfile=parseProfileBundle(profile.data);
    if(!parsedProfile||parsedProfile.account_status!=='active')return null;
    const requestState=parseAccountDeletionRequest(deletion.data);
    if(deletion.data!==null && (!requestState||requestState.status!=='cancelled'))return null;
    return {client,user:{id:user.data.user.id}};
  }catch{return null;}
}

function failure(error:string,status:number){return Response.json({error},{status,headers:PRIVATE_NO_STORE_HEADERS});}
const handlers=createPhotoHandlers({
  getAuthConfig:mobileConfig,
  getServiceConfig:mobileServiceConfig,
  getServiceClient:(timeout)=>{
    const config=mobileServiceConfig();
    return config?createClient(config.url,config.key,{
      auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
      global:{fetch:scopedNativeFetch(config.url,timeout)},
    }):null;
  },
  getVerifiedUserClient:verifiedMobileUser,
  loadOwnerListing:fetchOwnerListing,
  readBody:(body,limit)=>readBoundedBody(body,limit),
  processPhoto:processListingPhoto,
  downloadVariant:(url,key,manifest,variant)=>
    defaultDownloadVerifiedVariant(url,key,manifest,variant,scopedNativeFetch(url,PHOTO_LIMITS.storageTimeoutMs)),
  uploadVariants:storePhotoVariants,
  maxConcurrent:PHOTO_LIMITS.maxConcurrent,
});

export async function mobileListingPhotos(request:Request, listingId:string){
  const config=mobileConfig();
  if(!config)return failure('unavailable',503);
  if(!nativeBridgeRequest(request,config.origin,config.mode))return failure('notAllowed',403);
  if(!uuidSchema.safeParse(listingId).success)return failure('notFound',404);
  if(!mandatoryUploadIntent(request))return failure('invalidFile',400);
  return request.method==='POST'?handlers.uploadPhoto(request,listingId):handlers.reconcileListingPhotos(request,listingId);
}

export async function mobileOwnerMedia(request:Request,listingId:string, mediaId:string){
  const config=mobileConfig();
  if(!config)return failure('unavailable',503);
  if(!nativeBridgeRequest(request,config.origin,config.mode))return failure('notAllowed',403);
  if(!uuidSchema.safeParse(listingId).success||!uuidSchema.safeParse(mediaId).success)return failure('notFound',404);
  const verified=await verifiedMobileUser(request);
  if(!verified)return failure('notFound',404);
  const listing=await fetchOwnerListing(verified.client,listingId);
  if(listing.error)return failure('unavailable',503);
  if(!listing.listing?.media_ids.includes(mediaId))return failure('notFound',404);
  const incoming=new URL(request.url);
  const variants=incoming.searchParams.getAll('variant');
  if(variants.length!==1 || !['thumb','card','full'].includes(variants[0]??'') ||
    [...incoming.searchParams.keys()].some((key)=>key!=='variant')) return failure('notFound',404);
  // Only the verified owner delivery branch: never supply the public listing query.
  const output=await handlers.deliverPhoto(new Request(incoming,{headers:request.headers,method:request.method}),mediaId);
  if(!output.ok)return output;
  const after=await fetchOwnerListing(verified.client,listingId);
  if(after.error)return failure('unavailable',503);
  if(!after.listing?.media_ids.includes(mediaId))return failure('notFound',404);
  return output;
}

export async function mobileSubmitListing(request:Request,listingId:string){
  const config=mobileConfig();
  if(!config)return failure('unavailable',503);
  if(!nativeBridgeRequest(request,config.origin,config.mode))return failure('notAllowed',403);
  if(!uuidSchema.safeParse(listingId).success)return failure('notFound',404);
  const verified=await verifiedMobileUser(request);
  if(!verified) return failure('signin',401);
  const input=await readNativeSubmit(request);
  if(!input)return failure('invalidFile',400);
  const read=await fetchOwnerListing(verified.client,listingId);
  if(read.error)return failure('unavailable',503);
  if(!read.listing)return failure('notFound',404);
  if(read.listing.version!==input.version)return failure('conflict',409);
  if(!nativeSubmitPhotoCount(read.listing.media_ids.length))return failure('notReady',422);
  // The same caller and optimistic version reach the existing atomic moderation RPC.
  const result=input.intent==='submit'
    ? await submitOrWithdrawOwnerListing(verified.client,listingId,input.version,'submit')
    : await changeOwnerListingStatus(verified.client,listingId,input.version,'relist');
  if(!result.ok){
    const code=result.error?.code;
    if(code==='PT409'||code==='40001') return failure('conflict',409);
    if(code==='42501')return failure('notAllowed',403);
    if(code==='54000')return failure('quota',409);
    if(code==='23514')return failure('notReady',422);
    if(code==='PT429')return failure('rateLimited',429);
    return failure('unavailable',503);
  }
  return result.listing.status==='pending'||result.listing.status==='active'
    ? Response.json(result.listing,{headers:PRIVATE_NO_STORE_HEADERS})
    : failure('unavailable',503);
}
