import { mobileListingPhotos } from '@/features/mobile-seller/server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function GET(request:Request,{params}:{params:Promise<{listingId:string}>}){
  return mobileListingPhotos(request,(await params).listingId);
}
export const POST=GET;
