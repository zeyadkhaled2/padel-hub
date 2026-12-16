import { getLocale, getTranslations } from 'next-intl/server';
import { ArrowLeftRight, MapPin } from 'lucide-react';
import { SellerAvatar } from '@/components/ui/seller-avatar';
import { Link } from '@/i18n/navigation';
import { formatAmount, formatRelativeTime, isPublishedWithinHours } from '@/lib/format';
import { CompareToggleButton } from './compare-toggle-button';
import { ListingCardPhoto } from './listing-card-photo';
import type { PublicListing } from './public-data';

export async function PublicCard({
  listing,
  showUsedCondition = false,
}: {
  listing: PublicListing;
  showUsedCondition?: boolean;
}) {
  const [t, b, e, a, f, locale] = await Promise.all([
    getTranslations('market'),
    getTranslations('buyer'),
    getTranslations('listingEditor'),
    getTranslations('account'),
    getTranslations('feed'),
    getLocale(),
  ]);

  const relativePosted = formatRelativeTime(listing.published_at, locale);
  const isToday = isPublishedWithinHours(listing.published_at, 24);

  const showSwapBadge = listing.offer_type === 'swap';
  const showConditionBadge = listing.condition === 'new' || showUsedCondition;

  const locationLabel =
    listing.zone_slug && listing.zone_slug !== 'other'
      ? a(`zones.${listing.zone_slug}`)
      : a(`governorates.${listing.governorate_slug}`);

  return (
    <article id={`listing-${listing.id}`} data-listing-id={listing.id} className="listing-card">
      <div className="listing-visual public-photo">
        {(showConditionBadge || showSwapBadge) && (
          <div className="card-photo-badges">
            {showConditionBadge && (
              <span className={`card-overlay-pill is-condition-${listing.condition}`}>
                {e(listing.condition)}
              </span>
            )}
            {showSwapBadge && <span className="card-overlay-pill is-offer-swap">{e('swap')}</span>}
          </div>
        )}
        {isToday ? (
          <span
            className="card-photo-fresh-badge"
            title={relativePosted ? b('postedAgo', { time: relativePosted }) : undefined}
          >
            <span className="card-new-today-dot" aria-hidden="true" />
            <span>{b('today')}</span>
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
        <div className="card-price-row">
          <p className="price">
            {listing.price_egp === null
              ? e('swap')
              : t('price', { amount: formatAmount(listing.price_egp, locale) })}
          </p>
          {listing.is_negotiable && listing.price_egp !== null ? (
            <span className="card-negotiable-tag">{t('negotiable')}</span>
          ) : null}
          <CompareToggleButton
            className="ms-auto"
            item={{
              id: listing.id,
              title: listing.title,
              priceLabel:
                listing.price_egp === null
                  ? e('swap')
                  : t('price', { amount: formatAmount(listing.price_egp, locale) }),
              conditionLabel: e(listing.condition),
              locationLabel,
              offerLabel: e(listing.offer_type),
              brandModel: [listing.brand_custom ?? listing.brand_slug, listing.model].filter(Boolean).join(' ') || null,
              shapeLabel: listing.racket_shape ? e(`shapes.${listing.racket_shape}`) : null,
              weightLabel: listing.racket_weight_grams ? `${listing.racket_weight_grams} g` : null,
              yearLabel: listing.racket_year ? String(listing.racket_year) : null,
              shoeSizeLabel: listing.shoe_size_eu ? `EU ${listing.shoe_size_eu}` : null,
              swapPreference: listing.swap_preference ?? null,
              mediaId: listing.media_ids[0] ?? null,
              whatsappHref: `/api/contact/${listing.id}?locale=${locale}`,
            }}
          />
        </div>

        <h3>
          <Link href={`/equipment/${listing.id}`} prefetch={false} className="listing-card-link">
            <bdi>{listing.title}</bdi>
          </Link>
        </h3>

        {(listing.offer_type === 'swap' || listing.offer_type === 'both') && listing.swap_preference ? (
          <p className="card-swap-note" title={listing.swap_preference}>
            <ArrowLeftRight size={12} className="shrink-0" aria-hidden />
            <span className="truncate"><bdi>{f('swapWants', { preference: listing.swap_preference })}</bdi></span>
          </p>
        ) : null}

        <div className="card-footer">
          <Link
            href={`/@${listing.seller.username}`}
            prefetch={false}
            className="card-seller-chip"
            title={listing.seller.display_name}
          >
            <SellerAvatar
              avatarPreset={listing.seller.avatar_preset}
              displayName={listing.seller.display_name}
              size={22}
              className="avatar small"
            />
            <span className="card-seller-name">
              <bdi>{listing.seller.display_name}</bdi>
            </span>
          </Link>

          <p className="location">
            <MapPin size={13} aria-hidden />
            <span className="card-location-text">{locationLabel}</span>
          </p>
        </div>
      </div>
    </article>
  );
}
