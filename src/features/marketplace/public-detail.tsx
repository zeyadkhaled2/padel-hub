import { WhatsAppContactLink } from './whatsapp-contact-link';
import { Button } from '@/components/ui/button';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  MapPin,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { SellerAvatar } from '@/components/ui/seller-avatar';
import { ViewTracker } from '@/features/analytics/view-tracker';
import { fetchPublicProfile } from '@/features/profile/server';
import { ReportForm } from '@/features/reports/forms';
import { formatBrandLabel } from '@/lib/domain/equipment';
import { formatAmount } from '@/lib/format';
import { buildListingSeoData, serializeJsonLd } from '@/lib/seo';
import { DetailBackLink } from './detail-back-link';
import { MobileContactBar } from './mobile-contact-bar';
import { ProductGallery } from './product-gallery';
import { PublicCard } from './public-card';
import { publicListing, searchPublic, searchValues } from './public-data';
import { RecentlyViewedTracker } from './recently-viewed-tracker';
import { getPublicRacketSpecRows } from './search';
import { ShareListingButton } from './share-listing-button';
import { WhatsAppStarters } from './whatsapp-starters';
import type { PublicListing } from './types';
import styles from './public-detail.module.css';

async function resolveListingSeo(listing: PublicListing, locale: string) {
  const [t, e, market, account, shell] = await Promise.all([
    getTranslations({ locale, namespace: 'buyer' }),
    getTranslations({ locale, namespace: 'listingEditor' }),
    getTranslations({ locale, namespace: 'market' }),
    getTranslations({ locale, namespace: 'account' }),
    getTranslations({ locale, namespace: 'shell' }),
  ]);

  const brandLabel = listing.brand_custom || formatBrandLabel(listing.brand_slug);
  const governorateLabel = account(`governorates.${listing.governorate_slug}`);
  const conditionLabel = e(listing.condition);
  const priceDisplay =
    listing.price_egp === null
      ? t('swapOnlyLabel')
      : market('price', { amount: formatAmount(listing.price_egp, locale) });

  return buildListingSeoData({
    listing,
    locale,
    brandLabel,
    governorateLabel,
    conditionLabel,
    priceDisplay,
    brandName: shell('brandName'),
  });
}

export async function listingMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { locale, id } = await params;
  const lookup = await publicListing(id);
  if (lookup.status !== 'ok') {
    return { robots: { index: false, follow: false } };
  }
  const seo = await resolveListingSeo(lookup.listing, locale);
  return seo.metadata;
}

export async function PublicDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lookup = await publicListing(id);
  const t = await getTranslations('buyer');
  const e = await getTranslations('listingEditor');
  const market = await getTranslations('market');
  const account = await getTranslations('account');
  const reports = await getTranslations('reports');
  const locale = await getLocale();

  if (lookup.status === 'unavailable') {
    return (
      <main id="main" className="container detail-page">
        <div className="empty-state">
          <p role="alert">{t('unavailable')}</p>
          <p className="empty-state-hint">{t('unavailableHint')}</p>
          <div className="empty-state-actions">
            <Button asChild variant="primary">
              <Link href="/">
                {market('back')}
              </Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/?category=rackets#equipment-heading">
                {t('browseRackets')}
              </Link>
            </Button>
          </div>
        </div>
      </main>
    );
  }
  if (lookup.status === 'not_found') notFound();

  const { listing } = lookup;
  const [seo, similarResult, sellerProfileLookup] = await Promise.all([
    resolveListingSeo(listing, locale),
    searchPublic(searchValues({ category: listing.category, page: '1' })),
    fetchPublicProfile(listing.seller.username, 1).catch(() => null),
  ]);
  const moreFromSellerItems =
    sellerProfileLookup?.status === 'ok'
      ? sellerProfileLookup.profile.items
          .filter((item) => item.id !== listing.id)
          .slice(0, 3)
      : [];
  const similarItems =
    similarResult.status === 'ok'
      ? similarResult.items
          .filter((item) => item.id !== listing.id)
          .sort((aItem, bItem) => {
            const aSame = aItem.governorate_slug === listing.governorate_slug ? 0 : 1;
            const bSame = bItem.governorate_slug === listing.governorate_slug ? 0 : 1;
            return aSame - bSame;
          })
          .slice(0, 4)
      : [];
  const racketSpecRows = getPublicRacketSpecRows(listing);
  const isActive = listing.status === 'active';
  const brandLabel = listing.brand_custom || formatBrandLabel(listing.brand_slug);
  const isCuratedBrand = !listing.brand_custom;
  const governorateLabel = account(`governorates.${listing.governorate_slug}`);
  const zoneLabel = listing.zone_slug ? account(`zones.${listing.zone_slug}`) : null;

  const priceDisplay =
    listing.price_egp === null
      ? t('swapOnlyLabel')
      : market('price', { amount: formatAmount(listing.price_egp, locale) });

  const mobileSublabel =
    listing.price_egp !== null && listing.is_negotiable
      ? market('negotiable')
      : e(listing.offer_type);

  const statusHeadingKey =
    listing.status === 'sold'
      ? 'statusSoldTitle'
      : listing.status === 'traded'
        ? 'statusTradedTitle'
        : 'statusReservedTitle';

  const confirmedText = isActive
    ? listing.last_confirmed_available_at
      ? t('confirmed', {
          date: new Intl.DateTimeFormat(locale, {
            dateStyle: 'medium',
            timeZone: 'Africa/Cairo',
          }).format(new Date(listing.last_confirmed_available_at)),
        })
      : t('confirmHint')
    : null;

  const postedDateText = listing.published_at
    ? t('postedOn', {
        date: new Intl.DateTimeFormat(locale, {
          dateStyle: 'medium',
          timeZone: 'Africa/Cairo',
        }).format(new Date(listing.published_at)),
      })
    : null;

  const locationParts = [governorateLabel, zoneLabel, listing.district_text?.trim()].filter(Boolean);
  const locationLabel = locationParts.join(' · ');
  const storyPriceLabel =
    listing.price_egp === null
      ? t('swapOnlyLabel')
      : market('price', { amount: formatAmount(listing.price_egp, locale) });

  return (
    <main
      id="main"
      className={`container detail-page detail-storefront-v2 ${styles.layout}${isActive ? ' has-mobile-bar' : ''}`}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(seo.jsonLd) }}
      />
      <ViewTracker id={id} />
      {isActive && (
        <RecentlyViewedTracker
          item={{
            id,
            title: listing.title,
            priceEgp: listing.price_egp,
            mediaId: listing.media_ids[0] ?? null,
          }}
        />
      )}

      <div className="detail-breadcrumb">
        <DetailBackLink fallbackHref="/" label={market('back')} listingId={id} />
        <ShareListingButton
          title={listing.title}
          storyCard={
            isActive
              ? {
                  listingId: id,
                  photoUrl: listing.media_ids[0]
                    ? `/api/media/${listing.media_ids[0]}?listing=${id}&variant=card`
                    : null,
                  priceLabel: storyPriceLabel,
                  conditionLabel: e(listing.condition),
                  offerLabel: e(listing.offer_type),
                  locationLabel,
                  sellerHandle: listing.seller.username,
                }
              : undefined
          }
        />
      </div>

      <div className="detail-pdp-grid">
        <div className="detail-pdp-media">
          <ProductGallery
            listingId={id}
            title={listing.title}
            mediaIds={listing.media_ids}
          />
        </div>

        <aside className="detail-buy-box-col">
          <section className="detail-summary detail-buy-box">
            <div className="detail-passport-head">
              <span className="detail-passport-badge">{t('equipmentPassport')}</span>
              <div className="detail-badges">
                {isActive ? (
                  <span className={`condition is-${listing.condition}`}>
                    {e(listing.condition)}
                  </span>
                ) : (
                  <>
                    <span className={`condition detail-status-pill is-status-${listing.status}`}>
                      {e(listing.status)}
                    </span>
                    <span className={`detail-condition-pill is-${listing.condition}`}>
                      {e(listing.condition)}
                    </span>
                  </>
                )}
                <span className="card-meta-tag">{market(listing.category)}</span>
                <span className={`detail-offer-pill is-offer-${listing.offer_type}`}>
                  {e(listing.offer_type)}
                </span>
              </div>
            </div>

            <h1>
              <bdi>{listing.title}</bdi>
            </h1>

            <div className="detail-price-card">
              <div className="detail-price-row">
                <p className="price detail-price">{priceDisplay}</p>
                {listing.is_negotiable && listing.price_egp !== null && (
                  <span className="card-negotiable-tag">{market('negotiable')}</span>
                )}
              </div>

              {listing.price_egp === null && (
                <p className="detail-price-note">{t('swapOnlySublabel')}</p>
              )}
              {listing.category === 'balls' && (
                <p className="detail-price-note">{t('wholeOfferHint')}</p>
              )}
            </div>

            <div className="detail-submeta">
              <span className="detail-brand-model">
                <strong className={isCuratedBrand ? 'is-curated-brand' : undefined}>
                  <bdi>{brandLabel}</bdi>
                </strong>
                {listing.model && (
                  <>
                    <span aria-hidden>·</span>
                    <bdi>{listing.model}</bdi>
                  </>
                )}
              </span>
              <span className="detail-location">
                <MapPin size={15} aria-hidden />
                <span>
                  {governorateLabel}
                  {zoneLabel && ` · ${zoneLabel}`}
                  {listing.district_text && (
                    <>
                      {' · '}
                      <bdi>{listing.district_text}</bdi>
                    </>
                  )}
                </span>
              </span>
              {postedDateText && (
                <span className="detail-posted-date">{postedDateText}</span>
              )}
            </div>

            {!isActive && (
              <div className={`detail-status-banner is-status-${listing.status}`}>
                <AlertCircle size={19} aria-hidden />
                <div>
                  <p className="detail-status-title">{t(statusHeadingKey)}</p>
                  <p className="detail-status-copy">{t('noContact')}</p>
                  <div className="detail-status-actions">
                    <Link
                      href={`/?category=${listing.category}#equipment-heading`}
                      className="btn-inline-recovery"
                    >
                      {t('browseSimilarCategory', { category: market(listing.category) })}
                    </Link>
                  </div>
                </div>
              </div>
            )}

            <div className="detail-seller-card">
              <Link
                href={`/@${listing.seller.username}`}
                prefetch={false}
                className="detail-seller-link"
              >
                <SellerAvatar
                  avatarPreset={listing.seller.avatar_preset}
                  avatarMediaId={listing.seller.avatar_media_id}
                  displayName={listing.seller.display_name}
                  size={44}
                  className="avatar"
                />
                <div className="detail-seller-info">
                  <span className="detail-seller-eyebrow">
                    {listing.seller.account_type === 'business' ? t('sellerAccountBusiness') : t('seller')}
                  </span>
                  <strong className="detail-seller-name">
                    <bdi>{listing.seller.display_name}</bdi>
                  </strong>
                  <span className="detail-seller-meta">
                    <span className="detail-seller-handle">
                      <bdi>@{listing.seller.username}</bdi>
                    </span>
                  </span>
                </div>
                <span className="detail-seller-cta">
                  <span>{t('viewSellerProfile')}</span>
                  <ChevronRight size={16} className="icon-directional" aria-hidden />
                </span>
              </Link>
            </div>
            {isActive && (
              <div id="detail-primary-cta" className="detail-cta-wrap">
                <Button asChild variant="whatsapp" className="detail-whatsapp-cta">
                  <WhatsAppContactLink
                    listingId={id}
                    href={`/api/contact/${id}?locale=${locale}`}
                    rel="nofollow"
                  >
                    <MessageCircle size={18} aria-hidden />
                    <span>{t('whatsapp')}</span>
                  </WhatsAppContactLink>
                </Button>
                <WhatsAppStarters
                  title={listing.title}
                  isNegotiable={listing.is_negotiable && listing.price_egp !== null}
                  supportsSwap={listing.offer_type === 'swap' || listing.offer_type === 'both'}
                />
                {confirmedText && (
                  <p className="detail-availability-note">
                    <CalendarCheck size={15} aria-hidden />
                    <span>{confirmedText}</span>
                  </p>
                )}
                <p className="detail-contact-safety">{t('inspectBeforePayment')}</p>
              </div>
            )}
          </section>
        </aside>

        <div className="detail-pdp-details">
          {(listing.condition_disclosure ||
            (listing.category === 'rackets' && listing.racket_damage_repair_disclosure) ||
            listing.has_original_receipt ||
            listing.has_original_cover ||
            listing.meetup_inspect_ok) && (
            <section
              className={`detail-panel detail-disclosures-panel${
                listing.category === 'rackets' ? ' is-racket' : ''
              }`}
              aria-labelledby="disclosures-heading"
            >
              <div className="detail-panel-head">
                <span className="detail-panel-icon" aria-hidden>
                  <ClipboardCheck size={18} />
                </span>
                <div>
                  <h2 id="disclosures-heading">{t('disclosuresHeading')}</h2>
                  {listing.category === 'rackets' && (
                    <p className="detail-panel-subtitle">{t('racketDisclosureNotice')}</p>
                  )}
                </div>
              </div>

              <div className="detail-disclosure-stack">
                {(listing.has_original_receipt ||
                  listing.has_original_cover ||
                  listing.meetup_inspect_ok) && (
                  <div className="detail-trust-notes">
                    <p className="detail-trust-eyebrow">{t('sellerDeclaredNotes')}</p>
                    <div className="detail-trust-pills">
                      {listing.has_original_receipt && (
                        <span className="detail-trust-pill">
                          <CheckCircle2 size={14} aria-hidden />
                          <span>{e('has_original_receipt')}</span>
                        </span>
                      )}
                      {listing.has_original_cover && (
                        <span className="detail-trust-pill">
                          <CheckCircle2 size={14} aria-hidden />
                          <span>{e('has_original_cover')}</span>
                        </span>
                      )}
                      {listing.meetup_inspect_ok && (
                        <span className="detail-trust-pill">
                          <ShieldCheck size={14} aria-hidden />
                          <span>{e('meetup_inspect_ok')}</span>
                        </span>
                      )}
                    </div>
                    {listing.meetup_inspect_ok && (
                      <p className="field-hint">{e('meetup_inspect_hint')}</p>
                    )}
                  </div>
                )}

                {listing.condition_disclosure && (
                  <div className="detail-disclosure-item">
                    <h3>{e('condition_disclosure')}</h3>
                    <p className="user-copy">
                      <bdi>{listing.condition_disclosure}</bdi>
                    </p>
                  </div>
                )}

                {listing.category === 'rackets' && listing.racket_damage_repair_disclosure && (
                  <div className="detail-disclosure-item is-racket-damage">
                    <div className="detail-disclosure-label">
                      <AlertTriangle size={16} aria-hidden />
                      <h3>{t('racketDamageDisclosure')}</h3>
                    </div>
                    <p className="user-copy">
                      <bdi>{listing.racket_damage_repair_disclosure}</bdi>
                    </p>
                  </div>
                )}
              </div>
            </section>
          )}

          {listing.category === 'rackets' && listing.swap_preference && (
            <section className="detail-panel detail-swap-panel" aria-labelledby="swap-heading">
              <div className="detail-panel-head">
                <span className="detail-panel-icon" aria-hidden>
                  <ArrowLeftRight size={18} />
                </span>
                <h2 id="swap-heading">{e('swap_preference')}</h2>
              </div>
              <p className="user-copy">
                <bdi>{listing.swap_preference}</bdi>
              </p>
            </section>
          )}

          <section className="detail-panel" aria-labelledby="specs-heading">
            <h2 id="specs-heading">{t('specsHeading')}</h2>
            <div className="spec-grid">
              <div className="spec-tile">
                <h3>{e('brand_slug')}</h3>
                <p className={isCuratedBrand ? 'is-curated-brand' : undefined}>
                  <bdi>{brandLabel}</bdi>
                </p>
              </div>

              {listing.model && (
                <div className="spec-tile">
                  <h3>{e('model')}</h3>
                  <p>
                    <bdi>{listing.model}</bdi>
                  </p>
                </div>
              )}

              <div className="spec-tile">
                <h3>{t('category')}</h3>
                <p>{market(listing.category)}</p>
              </div>

              <div className="spec-tile">
                <h3>{e('condition')}</h3>
                <p>
                  <span className={`spec-value-pill is-condition-${listing.condition}`}>
                    {e(listing.condition)}
                  </span>
                </p>
              </div>

              <div className="spec-tile">
                <h3>{e('offer_type')}</h3>
                <p>
                  <span className="spec-value-pill is-offer">{e(listing.offer_type)}</span>
                </p>
              </div>

              <div className="spec-tile">
                <h3>{t('location')}</h3>
                <p>
                  {governorateLabel}
                  {listing.district_text && (
                    <>
                      {' · '}
                      <bdi>{listing.district_text}</bdi>
                    </>
                  )}
                </p>
              </div>

              {listing.category === 'shoes' && (
                <div className="spec-tile is-highlighted">
                  <h3>{e('shoe_size_eu')}</h3>
                  <p className="spec-tabular">{listing.shoe_size_eu}</p>
                </div>
              )}

              {listing.category === 'balls' && (
                <>
                  <div className="spec-tile is-highlighted">
                    <h3>{e('balls_quantity_packaging')}</h3>
                    <p>
                      <bdi>{listing.balls_quantity_packaging}</bdi>
                    </p>
                  </div>
                  {listing.balls_availability_note && (
                    <div className="spec-tile">
                      <h3>{e('balls_availability_note')}</h3>
                      <p>
                        <bdi>{listing.balls_availability_note}</bdi>
                      </p>
                    </div>
                  )}
                </>
              )}

              {racketSpecRows.map((spec) => (
                <div className="spec-tile is-highlighted" key={spec.key}>
                  <h3>{e(spec.key)}</h3>
                  <p className="spec-tabular">
                    <bdi>
                      {spec.kind === 'shape'
                        ? e(`shapes.${spec.value}`)
                        : spec.value.toLocaleString(locale, { useGrouping: false })}
                    </bdi>
                  </p>
                </div>
              ))}
            </div>
          </section>

          {listing.description && (
            <section className="detail-panel" aria-labelledby="description-heading">
              <h2 id="description-heading">{e('description')}</h2>
              <p className="user-copy detail-description">
                <bdi>{listing.description}</bdi>
              </p>
            </section>
          )}

          <section className="detail-panel detail-safety-panel" aria-labelledby="safety-heading">
            <div className="detail-panel-head">
              <span className="detail-panel-icon" aria-hidden>
                <ShieldCheck size={18} />
              </span>
              <h2 id="safety-heading">{t('safetyHeading')}</h2>
            </div>
            {isActive && (
              <details className="detail-safety-details">
                <summary>{t('safetyToggleLabel')}</summary>
                <ul className="detail-safety-list">
                  <li>
                    <CheckCircle2 size={15} aria-hidden />
                    <span>{t('safetyTip1')}</span>
                  </li>
                  <li>
                    <CheckCircle2 size={15} aria-hidden />
                    <span>{t('safetyTip2')}</span>
                  </li>
                  <li>
                    <CheckCircle2 size={15} aria-hidden />
                    <span>{t('safetyTip3')}</span>
                  </li>
                </ul>
              </details>
            )}
            <p className={`detail-safety-disclaimer${isActive ? '' : ' is-standalone'}`}>
              {t('safety')}
            </p>
          </section>

          <div className="detail-report-box">
            <p className="detail-report-hint">{reports('sectionHint')}</p>
            <ReportForm type="listing" target={id} />
          </div>
        </div>
      </div>

      {moreFromSellerItems.length > 0 && (
        <section className="detail-similar-section" aria-labelledby="more-from-seller-heading">
          <div className="detail-similar-head">
            <h2 id="more-from-seller-heading">{t('moreFromSeller', { seller: listing.seller.display_name })}</h2>
            <Link
              href={`/@${listing.seller.username}`}
              prefetch={false}
              className="profile-inline-ads-manage"
            >
              {t('viewAllFromSeller')}
            </Link>
          </div>
          <div className="listing-grid">
            {moreFromSellerItems.map((item) => (
              <PublicCard key={item.id} listing={item} />
            ))}
          </div>
        </section>
      )}

      {similarItems.length > 0 && (
        <section className="detail-similar-section" aria-labelledby="similar-heading">
          <div className="detail-similar-head">
            <h2 id="similar-heading">{t('similarHeading')}</h2>
            <Link
              href={{ pathname: '/', query: { category: listing.category }, hash: 'equipment-heading' }}
              prefetch={false}
              className="profile-inline-ads-manage"
            >
              {t('browseMoreCategory')}
            </Link>
          </div>
          <div className="listing-grid">
            {similarItems.map((item) => (
              <PublicCard key={item.id} listing={item} />
            ))}
          </div>
        </section>
      )}

      {isActive && (
        <MobileContactBar
          listingId={id}
          locale={locale}
          priceLabel={priceDisplay}
          sublabel={mobileSublabel}
          targetId="detail-primary-cta"
        />
      )}
    </main>
  );
}
