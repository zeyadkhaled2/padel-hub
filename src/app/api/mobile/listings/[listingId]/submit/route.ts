import { mobileSubmitListing } from '@/features/mobile-seller/server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request:Request,{params}:{params:Promise<{listingId:string}>}){
  return mobileSubmitListing(request,(await params).listingId);
}
