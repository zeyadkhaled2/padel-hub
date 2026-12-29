import { Button } from '@/components/ui/button';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import {
  AlertTriangle,
  LayoutGrid,
  LogOut,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { SellerAvatar } from '@/components/ui/seller-avatar';
import { parseAdminAccess } from '@/features/admin/validation';
import { signOut } from '@/features/auth/actions';
import { localeValue } from '@/features/auth/types';
import { fetchOwnerFeaturedLabels, fetchSellerFeaturedDashboard } from '@/features/featured/seller-server';
import { buildSupportContactApiHref, isSupportWhatsAppConfigured } from '@/features/legal/support-whatsapp';
import { fetchOwnerListings } from '@/features/listings/server';
import { fetchMyRewardsDashboard } from '@/features/rewards/server';
import { Link } from '@/i18n/navigation';
import { verifiedClient } from '@/server/supabase/server';
import { ProfileForm, type ProfileAdCardItem } from './profile-form';
import { MutationNotice } from './mutation-notice';
import { AccountDeletionCard } from './account-deletion-card';
import {
  fetchMyAccountDeletionRequest,
  fetchMyProfileBundle,
  fetchPublicProfile,
} from './server';

export async function ProfilePage({ locale }: { locale: string }) {
  const safeLocale = localeValue(locale);
  const client = await verifiedClient();
  if (!client) redirect(`/${safeLocale}/auth/signin`);

  const [t, listings, admin, accessResponse, bundle, deletion, ownerListingsResult, featured, featuredDashboard, rewardsResult] =
    await Promise.all([
      getTranslations('account'),
      getTranslations('listingEditor'),
      getTranslations('admin'),
      client.rpc('get_my_admin_access'),
      fetchMyProfileBundle(client),
      fetchMyAccountDeletionRequest(client),
      fetchOwnerListings(client),
      fetchOwnerFeaturedLabels(client, safeLocale),
      fetchSellerFeaturedDashboard(client),
      fetchMyRewardsDashboard(client),
    ]);
  const adminAccess = accessResponse.error ? null : parseAdminAccess(accessResponse.data);
  const profile = bundle.profile;
  const isPendingDeletion = deletion.request?.status === 'pending';
  const hasLoadError = Boolean(bundle.error || deletion.error);
  const showHub = Boolean(profile && !isPendingDeletion && !hasLoadError);

  if (showHub && profile) {
    const publicMediaById = new Map<string, string[]>();
    if (profile.is_public && profile.account_status === 'active') {
      const publicLookup = await fetchPublicProfile(profile.username, 1);
      if (publicLookup.status === 'ok') {
        for (const item of publicLookup.profile.items) {
          if (item.media_ids.length > 0) {
            publicMediaById.set(item.id, item.media_ids);
          }
        }
      }
    }

    const ownerListings: ProfileAdCardItem[] = ownerListingsResult.error
      ? []
      : ownerListingsResult.items
          .filter((item) => item.status === 'active')
          .map((item) => ({
            id: item.id,
            title: item.title,
            category: item.category,
            condition: item.condition,
            status: item.status,
            offerType: item.offer_type,
            priceEgp: item.price_egp,
            photoCount: item.photo_count,
            mediaIds:
              publicMediaById.get(item.id) ??
              (item.cover_media_id ? [item.cover_media_id] : []),
          }));

    return (
      <main id="main" className="container seller-page seller-profile-page profile-hub-page">
        <ProfileForm
          initial={profile}
          isAdmin={Boolean(adminAccess?.is_admin)}
          signOutAction={signOut.bind(null, locale)}
          listingsLabel={listings('myListings')}
          adminQueueLabel={admin('queue')}
          ownerListings={ownerListings}
          featured={featured}
          featuredDashboard={featuredDashboard}
          featuredSupportHref={isSupportWhatsAppConfigured() ? buildSupportContactApiHref('general', safeLocale) : null}
          ownerListingsUnavailable={ownerListingsResult.error}
          initialRewards={rewardsResult.data}
          deletionSlot={
            <AccountDeletionCard initial={deletion.request} loadError={deletion.error} />
          }
        />
      </main>
    );
  }

  const showHeroSignOut = Boolean(profile || isPendingDeletion);

  return (
    <main id="main" className="container seller-page seller-profile-page">
      <div className="seller-profile-hero">
        <div className="seller-profile-hero-main">
          {profile ? (
            <SellerAvatar
              avatarPreset={profile.avatar_preset}
              avatarMediaId={profile.pending_avatar_media_id ?? profile.avatar_media_id}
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
          <div className="seller-profile-hero-copy">
            <div className="storefront-eyebrow-row">
              {profile ? (
                <>
                  <span className="storefront-handle">
                    <bdi>@{profile.username}</bdi>
                  </span>
                </>
              ) : (
                <span className="eyebrow">{t('profileEyebrow')}</span>
              )}
            </div>
            <h1>{t('title')}</h1>
            {!profile && <p className="seller-hero-subtitle">{t('profileIntro')}</p>}
          </div>
        </div>

        <div className="seller-profile-hero-actions">
          {profile && (
            <Button asChild variant="primary" className="seller-compact-btn">
              <Link href="/account/listings">
                <LayoutGrid size={16} aria-hidden />
                <span>{listings('myListings')}</span>
              </Link>
            </Button>
          )}
          {adminAccess?.is_admin && (
            <Button asChild variant="secondary" className="seller-compact-btn">
              <Link href="/admin">
                <ShieldCheck size={16} aria-hidden />
                <span>{admin('queue')}</span>
              </Link>
            </Button>
          )}
          {showHeroSignOut && (
            <form action={signOut.bind(null, locale)}>
              <Button variant="secondary" type="submit" className="seller-compact-btn">
                <LogOut size={15} aria-hidden />
                <span>{t('signout')}</span>
              </Button>
            </form>
          )}
        </div>
      </div>

      {hasLoadError ? (
        <div role="alert" className="seller-feedback-banner is-error">
          <AlertTriangle size={16} aria-hidden />
          <div>
            <p>{t('loadFailed')}</p>
            <a href={`/${safeLocale}/account`} className="text-link">
              {t('reload')}
            </a>
          </div>
        </div>
      ) : !isPendingDeletion ? (
        <>
          <ProfileForm initial={bundle.profile} />
          {!profile && (
            <div className="profile-create-signout">
              <span>{t('wrongEmailSignOutPrompt')}</span>
              <form action={signOut.bind(null, locale)} className="inline-signout-form">
                <button type="submit" className="text-link inline-signout-button">
                  {t('signout')}
                </button>
              </form>
            </div>
          )}
        </>
      ) : null}

      {isPendingDeletion && <MutationNotice showLink={false} />}
      <AccountDeletionCard initial={deletion.request} loadError={deletion.error} />
    </main>
  );
}
