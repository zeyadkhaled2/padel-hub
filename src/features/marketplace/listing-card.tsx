import { getTranslations, getLocale } from 'next-intl/server';
import { MapPin } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { formatAmount, formatRelativeHoursAgo } from '@/lib/format';
import { EquipmentArt } from './equipment-art';
import type { DemoListing } from './demo-data';

interface ListingCardProps {
  listing: DemoListing;
}

export async function ListingCard({ listing }: ListingCardProps) {
  const [t, b, locale] = await Promise.all([
    getTranslations('market'),
    getTranslations('buyer'),
    getLocale(),
  ]);

  const relativePosted = formatRelativeHoursAgo(listing.postedHoursAgo, locale);

  return (
    <article className="listing-card">
      <div className="listing-visual">
        <div className="card-photo-badges">
          <span className="card-overlay-pill is-primary">
            {t(listing.condition)}
          </span>
          <span className="card-overlay-pill is-secondary">{t('sale')}</span>
        </div>
        <EquipmentArt listing={listing} label={t('illustration')} />
      </div>

      <div className="listing-content">
        <div className="card-topline">
          <div className="card-tags">
            <span className="card-meta-tag">{t(listing.category)}</span>
          </div>
          {relativePosted ? (
            <p className="card-posted-time">
              {b('postedAgo', { time: relativePosted })}
            </p>
          ) : null}
        </div>

        <h3>
          <Link href={`/demo/equipment/${listing.id}`} className="listing-card-link">
            <bdi>{listing.name}</bdi>
          </Link>
        </h3>

        <div className="card-price-row">
          <p className="price">
            {t('price', { amount: formatAmount(listing.price, locale) })}
          </p>
        </div>

        <div className="card-footer">
          <p className="location">
            <MapPin size={14} aria-hidden />
            <span>{t('location')}</span>
          </p>

          <Link href="/demo/sellers/omar_padel" className="seller-link">
            <span className="avatar small" aria-hidden>
              O
            </span>
            <span className="seller-name">{t('seller')}</span>
          </Link>
        </div>
      </div>
    </article>
  );
}
