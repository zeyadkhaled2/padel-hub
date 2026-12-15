import { ShoppingBag } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { fetchViewerActiveShareState } from '@/features/profile/server';
import { getSiteOrigin } from '@/lib/seo';
import { SellerShareButton } from './seller-share-button';
import styles from './marketplace-home.module.css';

export async function SellerShareRow() {
  const seller = await fetchViewerActiveShareState();
  if (!seller) return null;

  const t = await getTranslations('publicProfile');
  const url = new URL(`/@${encodeURIComponent(seller.username)}`, getSiteOrigin()).href;

  return (
    <aside className={styles.sellerShareRow} aria-label={t('myStorefront')} data-seller-share-row>
      <div className={styles.sellerShareIdentity}>
        <span className={styles.sellerShareIcon} aria-hidden>
          <ShoppingBag size={17} />
        </span>
        <div>
          <strong>{t('myStorefront')}</strong>
          <bdi>@{seller.username}</bdi>
        </div>
      </div>
      <SellerShareButton url={url} />
    </aside>
  );
}
