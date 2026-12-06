import { getLocale, getTranslations } from 'next-intl/server';
import { MapPin } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { formatAmount, formatRelativeTime } from '@/lib/format';
import { ListingCardPhoto } from './listing-card-photo';
import type { PublicListing } from './public-data';

export async function PublicCard({ listing }: { listing: PublicListing }) {
  const [t, b, e, a, locale] = await Promise.all([
    getTranslations('market'),
    getTranslations('buyer'),
    getTranslations('listingEditor'),
    getTranslations('account'),
    getLocale(),
  ]);

  const sellerInitial =
    listing.seller.display_name.trim().charAt(0).toUpperCase() || '@';
  const relativePosted = formatRelativeTime(listing.published_at, locale);

  return (
    <article className="listing-card">
      <Link
        href={`/equipment/${listing.id}`}
        prefetch={false}
        className="listing-visual public-photo"
      >
        <div className="card-photo-badges">
          <span className="card-overlay-pill is-primary">
            {e(listing.condition)}
          </span>
          <span className="card-overlay-pill is-secondary">
            {e(listing.offer_type)}
          </span>
        </div>
        <ListingCardPhoto
          src={`/api/media/${listing.media_ids[0]}?listing=${listing.id}&variant=card`}
          alt={listing.title}
        />
      </Link>

      <div className="listing-content">
        {relativePosted ? (
          <p className="card-posted-time">
            {b('postedAgo', { time: relativePosted })}
          </p>
        ) : null}

        <div className="card-topline">
          <div className="card-tags">
            <span className="card-meta-tag">{t(listing.category)}</span>
            {listing.category === 'shoes' ? (
              <span className="card-meta-tag is-spec">
                {t('euSizeShort', { size: listing.shoe_size_eu })}
              </span>
            ) : listing.category === 'rackets' && listing.racket_weight_grams ? (
              <span className="card-meta-tag is-spec">
                {t('weightGramsShort', { weight: listing.racket_weight_grams })}
              </span>
            ) : null}
          </div>
        </div>

        <h3>
          <Link href={`/equipment/${listing.id}`} prefetch={false}>
            <bdi>{listing.title}</bdi>
          </Link>
        </h3>

        <div className="card-price-row">
          <p className="price">
            {listing.price_egp === null
              ? e('swap')
              : t('price', { amount: formatAmount(listing.price_egp, locale) })}
          </p>
          {listing.is_negotiable && listing.price_egp !== null ? (
            <span className="card-negotiable-tag">{t('negotiable')}</span>
          ) : null}
        </div>

        <div className="card-footer">
          <p className="location">
            <MapPin size={14} aria-hidden />
            <span>{a(`governorates.${listing.governorate_slug}`)}</span>
          </p>

          <Link
            href={`/@${listing.seller.username}`}
            prefetch={false}
            className="seller-link"
          >
            <span className="avatar small" aria-hidden>
              {sellerInitial}
            </span>
            <span className="seller-name">
              <bdi>{listing.seller.display_name}</bdi>
            </span>
          </Link>
        </div>
      </div>
    </article>
  );
}
