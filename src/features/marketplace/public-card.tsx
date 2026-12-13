import { getLocale, getTranslations } from 'next-intl/server';
import { MapPin } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { formatAmount } from '@/lib/format';
import { ListingCardPhoto } from './listing-card-photo';
import type { PublicListing } from './public-data';

export async function PublicCard({ listing }: { listing: PublicListing }) {
  const [t, e, a, locale] = await Promise.all([
    getTranslations('market'),
    getTranslations('listingEditor'),
    getTranslations('account'),
    getLocale(),
  ]);

  const showNewBadge = listing.condition === 'new';
  const showSwapBadge = listing.offer_type === 'swap';
  const hasPhotoBadge = showNewBadge || showSwapBadge;

  const specLabel =
    listing.category === 'shoes'
      ? t('euSizeShort', { size: listing.shoe_size_eu })
      : listing.category === 'rackets' && listing.racket_weight_grams
        ? t('weightGramsShort', { weight: listing.racket_weight_grams })
        : null;

  const locationLabel =
    listing.zone_slug && listing.zone_slug !== 'other'
      ? a(`zones.${listing.zone_slug}`)
      : a(`governorates.${listing.governorate_slug}`);

  return (
    <article id={`listing-${listing.id}`} data-listing-id={listing.id} className="listing-card">
      <div className="listing-visual public-photo">
        {hasPhotoBadge ? (
          <div className="card-photo-badges">
            {showNewBadge ? (
              <span className="card-overlay-pill is-condition-new">
                {e('new')}
              </span>
            ) : null}
            {showSwapBadge ? (
              <span className="card-overlay-pill is-offer-swap">
                {e('swap')}
              </span>
            ) : null}
          </div>
        ) : null}
        <ListingCardPhoto
          listingId={listing.id}
          mediaIds={listing.media_ids}
          alt={listing.title}
          href={`/equipment/${listing.id}`}
        />
      </div>

      <div className="listing-content">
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

        <h3>
          <Link href={`/equipment/${listing.id}`} prefetch={false} className="listing-card-link">
            <bdi>{listing.title}</bdi>
          </Link>
        </h3>

        <div className="card-footer">
          <p className="location">
            <MapPin size={13} aria-hidden />
            <span className="card-location-text">
              {locationLabel}
              {specLabel ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{specLabel}</span>
                </>
              ) : null}
            </span>
          </p>
        </div>
      </div>
    </article>
  );
}
