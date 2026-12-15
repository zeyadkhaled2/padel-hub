import { Button } from '@/components/ui/button';
import Image from 'next/image';
import { z } from 'zod';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  EyeOff,
  Layers,
  Plus,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { SellerAvatar } from '@/components/ui/seller-avatar';
import { AnalyticsSummary } from '@/features/analytics/summary';
import { localeValue } from '@/features/auth/types';
import {
  sellerFeaturedDashboardSchema,
  type SellerFeaturedDashboard,
} from '@/features/featured/types';
import {
  buildSupportContactApiHref,
  isSupportWhatsAppConfigured,
} from '@/features/legal/support-whatsapp';
import { MutationNotice } from '@/features/profile/mutation-notice';
import { fetchMyAccountDeletionRequest, fetchMyProfileBundle } from '@/features/profile/server';
import { Link } from '@/i18n/navigation';
import {
  ownerFeaturedBoostSchema,
  resolveFeaturedStatusKey,
  splitDurationMinutes,
} from '@/features/admin/featured-state';
import { type EquipmentCategory } from '@/lib/domain/equipment';
import { verifiedClient } from '@/server/supabase/server';
import { createListing } from './actions';
import { SellerListingsBoard, type OwnerFeaturedSummary } from './seller-listings-board';
import { fetchOwnerListings } from './server';

const CATEGORY_LAUNCHER_ITEMS: readonly {
  category: EquipmentCategory;
  image: string;
}[] = [
  { category: 'rackets', image: '/images/category-preview/racket.webp' },
  { category: 'balls', image: '/images/category-preview/balls.webp' },
  { category: 'shoes', image: '/images/category-preview/shoes.webp' },
  { category: 'accessories', image: '/images/category-preview/bags.webp' },
];

const boosts = z.array(ownerFeaturedBoostSchema);

async function boostLabels(
  client: NonNullable<Awaited<ReturnType<typeof verifiedClient>>>,
  locale: string,
): Promise<Record<string, OwnerFeaturedSummary>> {
  if (process.env.FEATURED_ADS_ENABLED !== '1') return {};
  const { data } = await client.rpc('my_featured_boosts');
  const parsed = boosts.safeParse(data);
  if (!parsed.success) return {};
  const t = await getTranslations('featured');
  const cairo = new Intl.DateTimeFormat(locale, {
    timeZone: 'Africa/Cairo',
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const entries: [string, OwnerFeaturedSummary][] = [];
  for (const boost of parsed.data) {
    const statusKey = resolveFeaturedStatusKey(boost);
    if (!statusKey) continue;

    const remainingMinutes = boost.remaining_minutes ?? boost.minutes;
    const rem = splitDurationMinutes(remainingMinutes);
    const pauseRem =
      typeof boost.pause_remaining_minutes === 'number'
        ? splitDurationMinutes(boost.pause_remaining_minutes)
        : null;

    let detail: string | null = null;
    let tone: OwnerFeaturedSummary['tone'] = 'paused';

    if (statusKey === 'statusRunning') {
      tone = 'running';
      const endsLabel = boost.ends_at ? cairo.format(new Date(boost.ends_at)) : null;
      detail = endsLabel
        ? t('sellerRunningDetail', {
            days: rem.days,
            hours: rem.hours,
            minutes: rem.minutes,
            date: endsLabel,
          })
        : t('remainingDuration', { days: rem.days, hours: rem.hours, minutes: rem.minutes });
    } else if (statusKey === 'statusPausedPending') {
      tone = 'paused';
      detail = t('sellerPlatformPendingDetail', {
        days: rem.days,
        hours: rem.hours,
        minutes: rem.minutes,
      });
    } else if (statusKey === 'statusPausedInventory' || statusKey === 'statusPausedPlatformDisabled') {
      tone = 'paused';
      detail = t(
        statusKey === 'statusPausedPlatformDisabled'
          ? 'platformPauseFrozen'
          : 'sellerPlatformInventoryDetail',
        {
          days: rem.days,
          hours: rem.hours,
          minutes: rem.minutes,
        },
      );
    } else if (statusKey === 'statusPausedIdentityUnconfirmed') {
      tone = 'warning';
      detail = t('sellerIdentityUnconfirmedDetail', {
        days: rem.days,
        hours: rem.hours,
        minutes: rem.minutes,
      });
    } else if (statusKey === 'statusPauseExhausted') {
      tone = 'warning';
      const endsLabel = boost.ends_at ? cairo.format(new Date(boost.ends_at)) : '';
      detail = t('exhausted', { date: endsLabel });
    } else if (statusKey === 'statusExpired' || statusKey === 'statusCancelled') {
      tone = 'muted';
      const endedDate = boost.closed_at ?? boost.ends_at;
      detail = endedDate ? t('endedAt', { date: cairo.format(new Date(endedDate)) }) : null;
    } else {
      // Seller-controlled pause with remaining allowance
      tone = 'paused';
      const deadlineLabel = boost.pause_until ? cairo.format(new Date(boost.pause_until)) : null;
      if (pauseRem && deadlineLabel) {
        detail = t('sellerPausedDetail', {
          days: rem.days,
          hours: rem.hours,
          minutes: rem.minutes,
          pauseDays: pauseRem.days,
          pauseHours: pauseRem.hours,
          date: deadlineLabel,
        });
      } else if (deadlineLabel) {
        detail = t('paused', {
          hours: Math.floor(remainingMinutes / 60),
          minutes: remainingMinutes % 60,
          date: deadlineLabel,
        });
      } else {
        detail = t('remainingDuration', { days: rem.days, hours: rem.hours, minutes: rem.minutes });
      }
    }

    entries.push([
      boost.id,
      {
        statusLabel: t(statusKey),
        detail,
        tone,
      },
    ]);
  }
  return Object.fromEntries(entries);
}

async function fetchFeaturedDashboard(
  client: NonNullable<Awaited<ReturnType<typeof verifiedClient>>>,
): Promise<SellerFeaturedDashboard | null> {
  if (process.env.FEATURED_ADS_ENABLED !== '1') return null;
  const { data, error } = await client.rpc('my_featured_dashboard');
  if (error || !data) return null;
  const parsed = sellerFeaturedDashboardSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export default async function ListingIndex({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string; deleted?: string; welcome?: string }>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const client = await verifiedClient();
  if (!client) redirect(`/${localeValue(locale)}/auth/signin`);

  const [t, account, publicProfile, listingsResult, profileBundle, deletion, featured, featuredDashboard] =
    await Promise.all([
      getTranslations('listingEditor'),
      getTranslations('account'),
      getTranslations('publicProfile'),
      fetchOwnerListings(client),
      fetchMyProfileBundle(client),
      fetchMyAccountDeletionRequest(client),
      boostLabels(client, locale),
      fetchFeaturedDashboard(client),
    ]);

  const safeLocale = localeValue(locale);
  const supportHref = isSupportWhatsAppConfigured()
    ? buildSupportContactApiHref('general', safeLocale)
    : null;

  const profile = profileBundle.profile;
  const profileReadyForPublic = Boolean(
    profile &&
      profile.account_status === 'active' &&
      profile.is_public &&
      profile.public_contact_consent &&
      profile.whatsapp_e164,
  );

  const readOnly = deletion.error || deletion.request?.status === 'pending';
  const activePendingCount = listingsResult.error
    ? 0
    : listingsResult.items.filter(
        (item) => item.status === 'active' || item.status === 'pending',
      ).length;
  const listingLimit = profile?.listing_limit ?? 5;
  const atListingLimit = Boolean(
    profile && !listingsResult.error && activePendingCount >= listingLimit,
  );

  return (
    <main id="main" className="container seller-page">
      <div className="detail-breadcrumb seller-top-bar">
        <Link href="/account" className="detail-back-link">
          <ArrowLeft size={16} className="icon-directional" aria-hidden />
          <span>{t('account')}</span>
        </Link>
        <div className="seller-top-links">
          {profile && profile.is_public && profile.account_status === 'active' && (
            <Button asChild variant="secondary" className="seller-compact-btn">
              <Link
                href={`/@${profile.username}`}
                prefetch={false}
              >
                <ExternalLink size={15} aria-hidden />
                <span>{publicProfile('view')}</span>
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Seller Dashboard Header + Prominent Create Listing Action */}
      <div className="seller-hero">
        <div className="seller-hero-identity">
          <div className="seller-hero-title-row">
            {profile ? (
              <SellerAvatar
                avatarPreset={profile.avatar_preset}
                displayName={profile.display_name}
                size={60}
                className="avatar seller-hero-avatar"
                priority
              />
            ) : (
              <span className="avatar seller-hero-avatar" aria-hidden>
                <UserRound size={24} />
              </span>
            )}
            <div className="seller-hero-copy">
              <p className="eyebrow">{t('dashboardEyebrow')}</p>
              <h1>{t('myListings')}</h1>
            </div>
          </div>

          {profile ? (
            <div className="seller-identity-summary">
              <div className="seller-identity-row">
                <strong className="seller-identity-name">
                  <bdi>{profile.display_name}</bdi>
                </strong>
                <span className="storefront-handle">
                  <bdi>@{profile.username}</bdi>
                </span>
              </div>
              <div className="seller-readiness-pills">
                <span className={`seller-pill ${profile.is_public ? 'is-ready' : 'is-muted'}`}>
                  {profile.is_public ? (
                    <CheckCircle2 size={13} aria-hidden />
                  ) : (
                    <EyeOff size={13} aria-hidden />
                  )}
                  <span>{account(profile.is_public ? 'publicSelected' : 'privateSelected')}</span>
                </span>
                <span
                  className={`seller-pill ${
                    profile.public_contact_consent && profile.whatsapp_e164
                      ? 'is-ready'
                      : 'is-warn'
                  }`}
                >
                  {profile.public_contact_consent && profile.whatsapp_e164 ? (
                    <CheckCircle2 size={13} aria-hidden />
                  ) : (
                    <AlertTriangle size={13} aria-hidden />
                  )}
                  <span>
                    {profile.public_contact_consent && profile.whatsapp_e164
                      ? t('dashboardContactOn')
                      : t('dashboardContactOff')}
                  </span>
                </span>
                {!listingsResult.error && (
                  <span className={`seller-pill ${atListingLimit ? 'is-warn' : 'is-muted'}`}>
                    {atListingLimit ? (
                      <AlertTriangle size={13} aria-hidden />
                    ) : (
                      <Layers size={13} aria-hidden />
                    )}
                    <span>
                      {t('quotaSlots', { used: activePendingCount, limit: listingLimit })}
                    </span>
                  </span>
                )}
              </div>
              {!profileReadyForPublic && !readOnly && (
                <p className="seller-inline-hint">
                  <Link href="/account" className="text-link seller-inline-link">
                    {t('dashboardEnableProfileLink')}
                  </Link>
                </p>
              )}
            </div>
          ) : !readOnly ? (
            <div className="seller-profile-needed">
              <p>{t('dashboardCreateProfileFirst')}</p>
              <Button asChild variant="primary" className="seller-compact-btn">
                <Link href="/account">
                  {account('createProfile')}
                </Link>
              </Button>
            </div>
          ) : null}
        </div>

        {!readOnly && (
          <form action={createListing.bind(null, locale)} className="seller-create-card">
            <h2 className="seller-launcher-heading">{t('launcherHeading')}</h2>
            <div className="seller-launcher-grid">
              {CATEGORY_LAUNCHER_ITEMS.map((item) => (
                <button
                  key={item.category}
                  type="submit"
                  name="category"
                  value={item.category}
                  disabled={!profile}
                  aria-label={t(`launcherAria.${item.category}`)}
                  data-category={item.category}
                  className="seller-launcher-card"
                >
                  <span className="seller-launcher-plus" aria-hidden="true">
                    <Plus size={20} strokeWidth={2.75} />
                  </span>
                  <span className="seller-launcher-art" aria-hidden="true">
                    <Image
                      src={item.image}
                      alt=""
                      width={1200}
                      height={800}
                      unoptimized
                      draggable={false}
                    />
                  </span>
                  <span className="seller-launcher-label">
                    {t(`launcherTitle.${item.category}`)}
                  </span>
                </button>
              ))}
            </div>
          </form>
        )}
      </div>

      {atListingLimit && !readOnly && (
        <section role="status" aria-live="polite" className="seller-quota-banner">
          <div className="seller-quota-banner-copy">
            <span className="seller-quota-banner-icon" aria-hidden>
              <AlertTriangle size={18} />
            </span>
            <div>
              <h2 className="seller-quota-banner-title">
                {t('quotaLimitBannerTitle', { limit: listingLimit })}
              </h2>
              <p className="seller-quota-banner-body">{t('quotaLimitBannerBody')}</p>
            </div>
          </div>
          <Button asChild variant="primary" className="seller-quota-cta">
            <Link href="/plans">
              <Sparkles size={15} aria-hidden />
              <span>{t('quotaViewPlans')}</span>
              <ArrowRight size={15} className="icon-directional" aria-hidden />
            </Link>
          </Button>
        </section>
      )}

      {query.welcome === '1' && profile && listingsResult.items.length === 0 && (
        <div role="status" className="seller-feedback-banner is-success">
          <CheckCircle2 size={16} aria-hidden />
          <span>{t('dashboardWelcomeFirstAd')}</span>
        </div>
      )}

      {query.deleted === '1' && (
        <div role="status" className="seller-feedback-banner is-success">
          <CheckCircle2 size={16} aria-hidden />
          <span>{t('deleted')}</span>
        </div>
      )}

      {query.error === 'createFailed' && (
        <div role="alert" className="seller-feedback-banner is-error">
          <AlertTriangle size={16} aria-hidden />
          <span>{t('dashboardCreateFailed')}</span>
        </div>
      )}

      {readOnly && <MutationNotice error={deletion.error} />}

      {listingsResult.error ? (
        <div role="alert" className="seller-feedback-banner is-error">
          <AlertTriangle size={16} aria-hidden />
          <span>{t('unavailable')}</span>
        </div>
      ) : (
        <SellerListingsBoard
          readOnly={readOnly}
          initialItems={listingsResult.items}
          featured={featured}
          featuredDashboard={featuredDashboard}
          supportHref={supportHref}
          hasProfile={profile !== null}
          profileReadyForPublic={profileReadyForPublic}
        />
      )}

      {!listingsResult.error && listingsResult.items.length > 0 && (
        <AnalyticsSummary compact />
      )}
    </main>
  );
}
