import { Button } from '@/components/ui/button';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { localeValue } from '@/features/auth/types';
import { MutationNotice } from '@/features/profile/mutation-notice';
import { fetchMyAccountDeletionRequest, fetchMyProfileBundle } from '@/features/profile/server';
import { Link } from '@/i18n/navigation';
import { uuidSchema } from '@/lib/validation/shared';
import { verifiedUserClient } from '@/server/supabase/server';
import { blankListing } from './new-draft';
import { parseCreateListingCategory } from './validation';
import { ListingForm } from './listing-form';
import styles from './editor-page.module.css';
import {
  fetchOwnerListing,
  fetchOwnerListingDecision,
  fetchOwnerListings,
} from './server';

export default async function EditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ category?: string | string[] }>;
}) {
  const { locale, id } = await params;
  const rawCategory = id === 'new' ? (await searchParams).category : undefined;
  const category = parseCreateListingCategory(typeof rawCategory === 'string' ? rawCategory : null);
  if (!category && !uuidSchema.safeParse(id).success) notFound();

  const verified = await verifiedUserClient();
  if (!verified) redirect(`/${localeValue(locale)}/auth/signin`);
  const { client, user } = verified;

  const [t, listingResult, listingsResult, profileBundle, deletion] = await Promise.all([
    getTranslations('listingEditor'),
    category ? { listing: blankListing(category), error: false } : fetchOwnerListing(client, id),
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
  if (category && !profileBundle.profile && !readOnly) redirect(`/${localeValue(locale)}/account`);
  const activePendingCount = listingsResult.error
    ? 0
    : listingsResult.items.filter(
        (item) => item.status === 'active' || item.status === 'pending',
      ).length;

  const decisionResult =
    listing.status === 'rejected' ? await fetchOwnerListingDecision(client, id) : null;

  return (
    <main id="main" className={`container seller-page editor-page ${styles.editorPage}`}>
      {readOnly && <MutationNotice error={deletion.error} />}
      <ListingForm
        initial={listing}
        draftOwner={user.id}
        profile={profileBundle.profile}
        readOnly={readOnly}
        activePendingCount={activePendingCount}
        decision={decisionResult?.decision ?? null}
        decisionError={Boolean(decisionResult?.error)}
      />
    </main>
  );
}
