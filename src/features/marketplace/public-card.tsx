import { getLocale, getTranslations } from 'next-intl/server';
import { Handshake, MapPin } from 'lucide-react';
import { SellerAvatar } from '@/components/ui/seller-avatar';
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

  const relativePosted = formatRelativeTime(listing.published_at, locale);

  return (
    <article className="listing-card">
      <div className="listing-visual public-photo">
        <div className="card-photo-badges">
          <span className="card-overlay-pill is-primary">
            {e(listing.condition)}
          </span>
          {listing.offer_type === 'both' ? (
            <span
              className="card-overlay-pill is-secondary is-swappable"
              title={e('both')}
              aria-label={e('both')}
            >
              <span>{e('sale')}</span>
              <Handshake size={13} strokeWidth={2.25} className="card-swap-icon" aria-hidden />
            </span>
          ) : listing.offer_type === 'swap' ? (
            <span
              className="card-overlay-pill is-secondary is-swappable"
              title={e('swap')}
              aria-label={e('swap')}
            >
              <span>{e('swap')}</span>
              <Handshake size={13} strokeWidth={2.25} className="card-swap-icon" aria-hidden />
            </span>
          ) : (
            <span className="card-overlay-pill is-secondary">
              {e('sale')}
            </span>
          )}
        </div>
        <ListingCardPhoto
          src={`/api/media/${listing.media_ids[0]}?listing=${listing.id}&variant=card`}
          alt={listing.title}
        />
      </div>

      <div className="listing-content">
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
          {relativePosted ? (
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
            <span>{a(`governorates.${listing.governorate_slug}`)}</span>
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
