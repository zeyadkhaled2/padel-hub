import { fetchViewerActiveShareState } from '@/features/profile/server';
import { getSiteOrigin } from '@/lib/seo';
import { SellerShareButton } from './seller-share-button';

export async function SellerShareAction() {
  const seller = await fetchViewerActiveShareState();
  if (!seller) return null;
  const url = new URL(`/@${encodeURIComponent(seller.username)}`, getSiteOrigin()).href;
  return <SellerShareButton url={url} />;
}
