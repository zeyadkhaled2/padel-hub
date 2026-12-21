import { mobileOwnerMedia } from '@/features/mobile-seller/server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{listingId:string;mediaId:string}>}){
  const resolved=await params;
  return mobileOwnerMedia(request,resolved.listingId,resolved.mediaId);
}
