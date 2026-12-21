/* eslint-disable @next/next/no-img-element -- Authorization-checked equipment photos bypass the shared optimizer. */
'use client';

import { useSyncExternalStore } from 'react';
import { History, X } from 'lucide-react';
import { formatAmount } from '@/lib/format';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import {
  clearRecentlyViewed,
  getRecentlyViewedServerSnapshot,
  getRecentlyViewedSnapshot,
  subscribeRecentlyViewed,
} from './recently-viewed-store';

export function RecentlyViewedStrip({ onNavigate }: { onNavigate: () => void }) {
  const t = useTranslations('feed');
  const locale = useLocale();
  const market = useTranslations('market');
  const buyer = useTranslations('buyer');
  const items = useSyncExternalStore(
    subscribeRecentlyViewed,
    getRecentlyViewedSnapshot,
    getRecentlyViewedServerSnapshot,
  );

  if (items.length === 0) return null;

  return (
    <section className="recently-viewed-strip" aria-labelledby="recently-viewed-heading">
      <div className="recently-viewed-head">
        <div className="recently-viewed-title-row">
          <History size={15} aria-hidden className="text-primary" />
          <h2 id="recently-viewed-heading">{t('recentlyViewedTitle')}</h2>
        </div>
        <button
          type="button"
          className="recently-viewed-clear"
          onClick={() => clearRecentlyViewed()}
        >
          <X size={13} aria-hidden />
          <span>{t('recentlyViewedClear')}</span>
        </button>
      </div>
      <div className="recently-viewed-rail">
        {items.map((item) => (
          <Link
            key={item.id}
            href={`/equipment/${item.id}`}
            prefetch={false}
            onClick={onNavigate}
            className="recently-viewed-card"
          >
            {item.mediaId ? (
              <img
                src={`/api/media/${item.mediaId}?listing=${item.id}&variant=thumb`}
                alt=""
                width={56}
                height={56}
                loading="lazy"
                decoding="async"
                className="recently-viewed-thumb"
              />
            ) : (
              <span className="recently-viewed-thumb is-empty" aria-hidden />
            )}
            <span className="recently-viewed-meta">
              <strong className="recently-viewed-name">
                <bdi>{item.title}</bdi>
              </strong>
              <span className="recently-viewed-price">{item.priceEgp === null
                  ? buyer('swapOnlyLabel')
                  : market('price', { amount: formatAmount(item.priceEgp, locale) })}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
