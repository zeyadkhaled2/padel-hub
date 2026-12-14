import { Button } from '@/components/ui/button';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { localeValue } from '@/features/auth/types';
import { MutationNotice } from '@/features/profile/mutation-notice';
import { fetchMyAccountDeletionRequest, fetchMyProfileBundle } from '@/features/profile/server';
import { Link } from '@/i18n/navigation';
import { uuidSchema } from '@/lib/validation/shared';
import { verifiedClient } from '@/server/supabase/server';
import { ListingForm } from './listing-form';
import {
  fetchOwnerListing,
  fetchOwnerListingDecision,
  fetchOwnerListings,
} from './server';

export default async function EditorPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();

  const client = await verifiedClient();
  if (!client) redirect(`/${localeValue(locale)}/auth/signin`);

  const [t, listingResult, listingsResult, profileBundle, deletion] = await Promise.all([
    getTranslations('listingEditor'),
    fetchOwnerListing(client, id),
    fetchOwnerListings(client),
    fetchMyProfileBundle(client),
    fetchMyAccountDeletionRequest(client),
  ]);

  if (listingResult.error) {
    return (
      <main id="main" className="container seller-page editor-error-state">
        <div role="alert" className="seller-feedback-banner is-error">
          <AlertTriangle size={16} aria-hidden />
          <span>{t('unavailable')}</span>
        </div>
        <div>
          <Button asChild variant="secondary" className="editor-error-back">
            <Link href="/account/listings">
              <ArrowLeft size={16} className="icon-directional" aria-hidden />
              <span>{t('myListings')}</span>
            </Link>
          </Button>
        </div>
      </main>
    );
  }
  const listing = listingResult.listing;
  if (!listing) notFound();

  const readOnly = deletion.error || deletion.request?.status === 'pending';
  const hasActiveAds =
    !listingsResult.error &&
    listingsResult.items.some((item) => item.status === 'active');
  const activePendingCount = listingsResult.error
    ? 0
    : listingsResult.items.filter(
        (item) => item.status === 'active' || item.status === 'pending',
      ).length;

  const decisionResult =
    listing.status === 'rejected' ? await fetchOwnerListingDecision(client, id) : null;

  return (
    <main id="main" className="container seller-page editor-page">
      {readOnly && <MutationNotice error={deletion.error} />}
      <ListingForm
        initial={listing}
        profile={profileBundle.profile}
        readOnly={readOnly}
        hasActiveAds={hasActiveAds}
        activePendingCount={activePendingCount}
        decision={decisionResult?.decision ?? null}
        decisionError={Boolean(decisionResult?.error)}
      />
    </main>
  );
}
