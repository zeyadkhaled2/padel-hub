import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { AlertTriangle } from 'lucide-react';
import { localeValue } from '@/features/auth/types';
import { MutationNotice } from '@/features/profile/mutation-notice';
import { fetchMyAccountDeletionRequest, fetchMyProfileBundle } from '@/features/profile/server';
import { uuidSchema } from '@/lib/validation/shared';
import { verifiedClient } from '@/server/supabase/server';
import { ListingForm } from './listing-form';
import { fetchOwnerListing, fetchOwnerListingDecision } from './server';

export default async function EditorPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();

  const client = await verifiedClient();
  if (!client) redirect(`/${localeValue(locale)}/auth/signin`);

  const [t, listingResult, profileBundle, deletion] = await Promise.all([
    getTranslations('listingEditor'),
    fetchOwnerListing(client, id),
    fetchMyProfileBundle(client),
    fetchMyAccountDeletionRequest(client),
  ]);

  if (listingResult.error) {
    return (
      <main id="main" className="container seller-page">
        <div role="alert" className="seller-feedback-banner is-error">
          <AlertTriangle size={16} aria-hidden />
          <span>{t('unavailable')}</span>
        </div>
      </main>
    );
  }
  const listing = listingResult.listing;
  if (!listing) notFound();

  const readOnly = deletion.error || deletion.request?.status === 'pending';

  const decisionResult =
    listing.status === 'rejected' ? await fetchOwnerListingDecision(client, id) : null;

  return (
    <main id="main" className="container seller-page editor-page">
      {readOnly && <MutationNotice error={deletion.error} />}
      <ListingForm
        initial={listing}
        profile={profileBundle.profile}
        readOnly={readOnly}
        decision={decisionResult?.decision ?? null}
        decisionError={Boolean(decisionResult?.error)}
      />
    </main>
  );
}
