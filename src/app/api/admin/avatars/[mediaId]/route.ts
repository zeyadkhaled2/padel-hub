import { deliverAdminAvatarPhoto } from '@/features/photos/avatar-handlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ mediaId: string }> },
) {
  return deliverAdminAvatarPhoto(request, (await params).mediaId);
}

export const HEAD = GET;
