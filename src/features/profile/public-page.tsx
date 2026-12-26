import { Button } from '@/components/ui/button';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { ArrowLeft, CircleDot, Link2, MapPin, Pencil } from 'lucide-react';
import { PadelEmptyMark } from '@/components/ui/padel-empty-mark';
import { SellerAvatar } from '@/components/ui/seller-avatar';
import { MarketplaceScrollRestore } from '@/features/marketplace/marketplace-scroll-restore';
import { PublicCard } from '@/features/marketplace/public-card';
import { ReportForm } from '@/features/reports/forms';
import { Link } from '@/i18n/navigation';
import { PAGE_SIZE } from '@/lib/domain/equipment';
import { buildProfileSeoData, serializeJsonLd } from '@/lib/seo';
import { parsePageParam, parseProfileHandle } from '@/lib/validation/shared';
import { LikeProfileButton } from './like-profile-button';
import { fetchPublicProfile } from './server';
import { ShareProfile } from './share-profile';
import { StorefrontCatalog } from './storefront-catalog';
import { formatBrandLabel } from '@/lib/domain/equipment';
import type { PublicProfile } from './types';
import styles from './public-page.module.css';

async function resolveProfileSeo(profile: PublicProfile, locale: string) {
  const [a, market, shell] = await Promise.all([
    getTranslations({ locale, namespace: 'account' }),
    getTranslations({ locale, namespace: 'market' }),
    getTranslations({ locale, namespace: 'shell' }),
  ]);

  return buildProfileSeoData({
    profile,
    locale,
    governorateLabel: a(`governorates.${profile.governorate_slug}`),
    brandName: shell('brandName'),
    adsSummary: market('count', { count: profile.total }),
  });
}

export async function profileMetadata({
  params,
}: {
  params: Promise<{ locale: string; handle: string }>;
}): Promise<Metadata> {
  const { locale, handle: rawHandle } = await params;
  const username = parseProfileHandle(rawHandle);
  if (!username) {
    return { robots: { index: false, follow: false } };
  }

  const lookup = await fetchPublicProfile(username, 1);
  if (lookup.status !== 'ok') {
    return { robots: { index: false, follow: false } };
  }

  const seo = await resolveProfileSeo(lookup.profile, locale);
  return seo.metadata;
}

export async function PublicProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { handle: rawHandle } = await params;
  const username = parseProfileHandle(rawHandle);
  if (!username) notFound();

  const query = await searchParams;
  const parsedPage = parsePageParam(query.page);
  if (!parsedPage.ok) notFound();
  const { page } = parsedPage;

  const [locale, t, a, market, buyer] = await Promise.all([
    getLocale(),
    getTranslations('publicProfile'),
    getTranslations('account'),
    getTranslations('market'),
    getTranslations('buyer'),
  ]);
  const lookup = await fetchPublicProfile(username, page);

  if (lookup.status === 'unavailable') {
    return (
      <main id="main" className="container storefront-page">
        <div className="empty-state">
          <p role="alert">{t('unavailable')}</p>
          <Button asChild variant="secondary">
            <Link href="/">
              {market('back')}
            </Link>
          </Button>
        </div>
      </main>
    );
  }
  if (lookup.status === 'not_found') notFound();

  const { profile, isAuthenticated } = lookup;
  const seo = await resolveProfileSeo(profile, locale);
  const href = `/@${profile.username}`;
  const totalPages = Math.max(1, Math.ceil(profile.total / PAGE_SIZE));
  const hasPagination = profile.total > PAGE_SIZE;

  return (
    <main id="main" className="container storefront-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(seo.jsonLd) }}
      />
      <div className="detail-breadcrumb">
        <Link href="/" className="detail-back-link">
          <ArrowLeft size={16} className="icon-directional" aria-hidden />
          <span>{market('back')}</span>
        </Link>
      </div>

      <header
        className={`storefront-header is-compact ${profile.account_type === 'business' ? 'is-business ' : ''}${styles.header}`}
      >
        <div className="storefront-identity">
          <div className="storefront-avatar-wrap">
            <SellerAvatar
              avatarPreset={profile.avatar_preset}
              avatarMediaId={profile.avatar_media_id}
              displayName={profile.display_name}
              size={64}
              className="avatar storefront-avatar"
              priority
            />
            {profile.is_own_profile && (
              <Link
                href="/account"
                prefetch={false}
                className="avatar-edit-badge storefront-avatar-edit"
                aria-label={t('editProfile')}
                title={t('editProfile')}
              >
                <Pencil size={13} strokeWidth={2.25} aria-hidden />
              </Link>
            )}
          </div>

          <div className="storefront-copy">
            <div className="storefront-eyebrow-row">
              <span className="storefront-handle">
                <bdi>@{profile.username}</bdi>
              </span>
              <span className="storefront-account-pill">
                {profile.account_type === 'business'
                  ? buyer('sellerAccountBusiness')
                  : buyer('sellerAccountPersonal')}
              </span>
              {profile.account_type === 'business' && (
                <span className="storefront-business-tag">{t('businessStorefrontEyebrow')}</span>
              )}
            </div>

            <h1>
              <bdi>{profile.display_name}</bdi>
            </h1>

            <div className="storefront-meta-row">
              <span className="storefront-meta-item">
                <MapPin size={14} aria-hidden />
                <span>
                  {a(`governorates.${profile.governorate_slug}`)}
                  {profile.district_text && (
                    <>
                      {' · '}
                      <bdi>{profile.district_text}</bdi>
                    </>
                  )}
                </span>
              </span>
              {profile.favorite_racket && (
                <span className="storefront-meta-item">
                  <CircleDot size={14} aria-hidden />
                  <span>
                    {t('favoriteRacket')}: <bdi>{profile.favorite_racket}</bdi>
                  </span>
                </span>
              )}
              {!profile.is_own_profile && (
                <span className="storefront-link-preview" dir="ltr">
                  <Link2 size={13} aria-hidden />
                  <span>raketna.com/@{profile.username}</span>
                </span>
              )}
            </div>

            {profile.bio && (
              <p className="user-copy storefront-bio">
                <bdi>{profile.bio}</bdi>
              </p>
            )}
          </div>
        </div>

        <div className="storefront-controls">
          <LikeProfileButton
            publicId={profile.public_id}
            username={profile.username}
            initialLikesCount={profile.likes_count}
            initialLiked={profile.viewer_has_liked}
            isOwnProfile={profile.is_own_profile}
            isAuthenticated={isAuthenticated}
          />
          <ShareProfile username={profile.username} publicId={profile.public_id} />
          <div className="storefront-report-wrap">
            <ReportForm type="profile" target={profile.public_id} />
          </div>
        </div>
      </header>

      <section className="storefront-listings" aria-labelledby="storefront-listings-heading">
        <MarketplaceScrollRestore />
        <div className="section-heading">
          <div>
            <h2 id="storefront-listings-heading">{t('listings')}</h2>
          </div>
          <span className="result-count">
            {market('count', { count: profile.total })}
          </span>
        </div>

        {profile.items.length ? (
          <StorefrontCatalog
            isBusiness={profile.account_type === 'business'}
            items={profile.items.map((listing) => ({
              id: listing.id,
              category: listing.category,
              title: listing.title,
              model: listing.model,
              brand: listing.brand_custom || formatBrandLabel(listing.brand_slug),
              priceEgp: listing.price_egp,
              publishedAt: listing.published_at ?? null,
            }))}
            cards={profile.items.map((listing) => (
              <PublicCard key={listing.id} listing={listing} />
            ))}
          />
        ) : (
          <div className="empty-state storefront-empty">
            <PadelEmptyMark />
            <h3>{t('empty')}</h3>
            <Button asChild variant="secondary">
              <Link href="/">
                {t('browseAll')}
              </Link>
            </Button>
          </div>
        )}

        {hasPagination && (
          <nav className="storefront-pagination" aria-label={t('pages')}>
            {page > 1 && (
              <Button asChild variant="secondary">
                <Link href={`${href}?page=${page - 1}`}>
                  {t('previous')}
                </Link>
              </Button>
            )}
            <span className="storefront-page-indicator">
              {t('page', { page, pages: totalPages })}
            </span>
            {page * PAGE_SIZE < profile.total && (
              <Button asChild variant="secondary">
                <Link href={`${href}?page=${page + 1}`}>
                  {t('next')}
                </Link>
              </Button>
            )}
          </nav>
        )}
      </section>
    </main>
  );
}
