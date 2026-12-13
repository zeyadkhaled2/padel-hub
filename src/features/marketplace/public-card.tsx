import { getLocale, getTranslations } from 'next-intl/server';
import { MapPin } from 'lucide-react';
import { SellerAvatar } from '@/components/ui/seller-avatar';
import { Link } from '@/i18n/navigation';
import { formatAmount, formatRelativeTime, isPublishedWithinHours } from '@/lib/format';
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

  const relativePosted = formatRelativeTime(listing.published_at, locale);
  const isNewToday = isPublishedWithinHours(listing.published_at, 24);

  const specLabel =
    listing.category === 'shoes'
      ? t('euSizeShort', { size: listing.shoe_size_eu })
      : listing.category === 'rackets' && listing.racket_weight_grams
        ? t('weightGramsShort', { weight: listing.racket_weight_grams })
        : null;

  return (
    <article id={`listing-${listing.id}`} data-listing-id={listing.id} className="listing-card">
      <div className="listing-visual public-photo">
        <div className="card-photo-badges">
          <span className={`card-overlay-pill is-condition-${listing.condition}`}>
            {e(listing.condition)}
          </span>
          <span className={`card-overlay-pill is-offer-${listing.offer_type}`}>
            {e(listing.offer_type)}
          </span>
        </div>
        {isNewToday && relativePosted ? (
          <span
            className="card-photo-fresh-badge"
            title={b('postedAgo', { time: relativePosted })}
          >
            <span className="card-new-today-dot" aria-hidden="true" />
            <span>{b('newToday')}</span>
          </span>
        ) : null}
        <ListingCardPhoto
          listingId={listing.id}
          mediaIds={listing.media_ids}
          alt={listing.title}
          href={`/equipment/${listing.id}`}
        />
      </div>

      <div className="listing-content">
        <div className="card-topline">
          <p className="card-meta-line">
            <span>{t(listing.category)}</span>
            {specLabel ? (
              <>
                <span aria-hidden="true"> · </span>
                <span>{specLabel}</span>
              </>
            ) : null}
          </p>
          {relativePosted && !isNewToday ? (
            <p className="card-posted-time">
              {b('postedAgo', { time: relativePosted })}
            </p>
          ) : null}
        </div>

        <h3>
          <Link href={`/equipment/${listing.id}`} prefetch={false} className="listing-card-link">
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
            <span>
              {listing.zone_slug && listing.zone_slug !== 'other'
                ? a(`zones.${listing.zone_slug}`)
                : a(`governorates.${listing.governorate_slug}`)}
            </span>
          </p>

          <Link
            href={`/@${listing.seller.username}`}
            prefetch={false}
            className="seller-link"
          >
            <SellerAvatar
              avatarPreset={listing.seller.avatar_preset}
              displayName={listing.seller.display_name}
              size={22}
              className="avatar small"
            />
            <span className="seller-name">
              <bdi>{listing.seller.display_name}</bdi>
            </span>
          </Link>
        </div>
      </div>
    </article>
  );
}
