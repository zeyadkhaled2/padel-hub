'use client';

import { Heart, MessageCircle, Star } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { FeedPostItem } from './feed-store';
import { WhatsAppContactLink } from './whatsapp-contact-link';
import styles from './featured-row.module.css';

export function FeaturedRow({ items, savedIds, busy, onSave }: {
  items: FeedPostItem[];
  savedIds: ReadonlySet<string>;
  busy: boolean;
  onSave: (id: string) => void;
}) {
  const t = useTranslations('featured');
  const feed = useTranslations('feed');
  const buyer = useTranslations('buyer');
  return (
    <section className={styles.section} aria-label={t('heading')} data-featured>
      <div className={styles.heading}>
        <h2>{t('heading')}</h2>
        <span>{t('rotation')}</span>
      </div>
      <div className={styles.row}>
        {items.map(item => {
          const saved = savedIds.has(item.id);
          return (
            <article key={item.id} id={`listing-${item.id}`} data-listing-id={item.id} className={styles.card}>
              <Link className={`listing-card-link ${styles.link}`} href={`/equipment/${item.id}`} prefetch={false}>
                <div className={styles.cover}>
                  {item.mediaIds[0] && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/media/${item.mediaIds[0]}?listing=${item.id}&variant=card`} alt="" />
                  )}
                  <span><Star size={12} fill="currentColor" aria-hidden />{t('badge')}</span>
                </div>
                <strong dir="auto">{item.priceLabel}</strong>
                <b dir="auto" title={item.title}>{item.title}</b>
                <small>{item.locationLabel}</small>
              </Link>
              <div className={styles.actions}>
                <button type="button" disabled={busy} aria-pressed={saved}
                  aria-label={feed(saved ? 'unsavePost' : 'savePost')} onClick={() => onSave(item.id)}>
                  <Heart size={18} fill={saved ? 'currentColor' : 'none'} aria-hidden />
                </button>
                <WhatsAppContactLink href={item.whatsappHref} listingId={item.id} aria-label={buyer('whatsapp')}>
                  <MessageCircle size={16} aria-hidden />{t('contact')}
                </WhatsAppContactLink>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
