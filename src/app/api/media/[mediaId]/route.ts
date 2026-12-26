import { deliverAvatarPhoto } from '@/features/photos/avatar-handlers';
import { deliverPhoto } from '@/features/photos/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ mediaId: string }> }) {
  const { mediaId } = await params;
  const url = new URL(request.url);
  if (url.searchParams.get('avatar') === '1') {
    return deliverAvatarPhoto(request, mediaId);
  }
  return deliverPhoto(request, mediaId);
}

export const HEAD = GET;
