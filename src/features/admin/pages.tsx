import { Suspense } from 'react';
import { ArrowLeft, ArrowDown, ChevronDown, ShieldCheck } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { BrandLogo } from '@/components/layout/brand-logo';
import { Preferences } from '@/components/layout/preferences';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { PAGE_SIZE } from '@/lib/domain/equipment';
import { cn } from '@/lib/utils';
import { parsePageParam, uuidSchema } from '@/lib/validation/shared';
import { FeaturedControl, fetchAdminFeaturedState } from './featured';
import { formatCairoTimestamp } from './format';
import { inventoryReturnHref, type InventoryParams } from './inventory';
import { isPendingReviewQueue } from './review-workbench';
import { decideListing, removeListing } from './actions';
import { MfaForm, ReviewForm } from './forms';
import {
  KpiSummaryGrid,
  NeedsAttentionPanel,
  RecentActivitySection,
} from './overview-sections';
import {
  fetchAdminOverview,
  fetchListingReviewSnapshot,
  fetchPendingListings,
  requireAdminAccess,
} from './server';
import { AdminShell } from './shell';
import { AdminContentSkeleton, AdminPageHeader } from './workspace-ui';
import workspace from './workspace.module.css';
import { FeaturedEvidence } from './featured-evidence';
import { AdminPhotoPreview } from './photo-preview';
import detailStyles from './detail.module.css';
import type { ReviewDecisionState } from './types';
import { getReviewListingDisplayRows } from './validation';

type OverviewPromise = ReturnType<typeof fetchAdminOverview>;
type PendingPromise = ReturnType<typeof fetchPendingListings>;

async function AdminOverviewContent({
  locale,
  overviewPromise,
  pendingPromise,
  current,
  done,
}: {
  locale: string;
  overviewPromise: OverviewPromise;
  pendingPromise: PendingPromise;
  current: number;
  done?: string;
}) {
  const t = await getTranslations('admin');
  const photos = await getTranslations('photos');
  const [overviewResult, pending] = await Promise.all([overviewPromise, pendingPromise]);

  const overview = overviewResult.overview;

  return (
    <>
      <AdminPageHeader
        section="overview"
        title={t('overview.title')}
        description={t('overview.subtitle')}
      />

      {['approve', 'reject'].includes(done ?? '') && (
        <Alert role="status" variant="success">
          {t('saved')}
        </Alert>
      )}

      {overviewResult.error || !overview ? (
        <Alert role="alert" variant="destructive">
          {t('overview.overviewUnavailable')}
        </Alert>
      ) : (
        <>
          <NeedsAttentionPanel attention={overview.needs_attention} />
          <div className="grid grid-cols-1 items-start gap-[var(--admin-gap)] xl:grid-cols-2">
            <Card
              as="section"
              id="pending-queue"
              aria-labelledby="admin-pending-heading"
            >
              <CardHeader>
                <div>
                  <CardTitle id="admin-pending-heading">{t('queue')}</CardTitle>
                  {pending.page && (
                    <CardDescription>{t('count', { count: pending.page.total })}</CardDescription>
                  )}
                </div>
                <CardAction>
                  <Link
                    href="/admin/listings?status=pending&sort=pending"
                    className={buttonVariants({ variant: 'tonal', size: 'sm' })}
                  >
                    {t('overview.goPendingQueue')}
                  </Link>
                </CardAction>
              </CardHeader>

              <CardContent className="px-4 sm:px-6">
                {pending.error || !pending.page ? (
                  <Alert role="alert" variant="destructive">
                    {t('unavailable')}
                  </Alert>
                ) : pending.page.total === 0 ? (
                  <p className="rounded-xl bg-background p-4 text-sm text-muted-foreground">
                    {t('overview.pendingEmpty')}
                  </p>
                ) : (
                  <>
                    <ul className="m-0 flex list-none flex-col divide-y divide-border/45 p-0">
                      {pending.page.items.map((item) => {
                        const submittedLabel = formatCairoTimestamp(item.submitted_at, locale);
                        return (
                          <li
                            key={item.id}
                            className="py-3 first:pt-0 last:pb-0"
                          >
                            <div className="flex min-w-0 flex-col gap-1">
                              <Link
                                href={`/admin/listings/${item.id}?returnTo=${encodeURIComponent('/admin/listings?status=pending&sort=pending')}`}
                                prefetch={false}
                                className="inline-flex min-h-10 min-w-0 items-center gap-2 font-semibold text-primary underline-offset-4 hover:underline"
                              >
                                <span
                                  className="size-2 shrink-0 rounded-full bg-status-warn"
                                  aria-hidden
                                />
                                <bdi className="break-words [overflow-wrap:anywhere]">{item.title || t('overview.untitledListing')}</bdi>
                              </Link>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] text-muted-foreground">
                                <span className="font-semibold text-foreground">
                                  <bdi>{item.display_name}</bdi>
                                </span>
                                <Badge variant="info" className="font-semibold">
                                  {photos(item.category)}
                                </Badge>
                                {submittedLabel && (
                                  <time dateTime={item.submitted_at ?? undefined} className="tabular-nums">
                                    {submittedLabel}
                                  </time>
                                )}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    {(current > 1 || current * PAGE_SIZE < pending.page.total) && (
                      <nav className="mt-4 flex flex-wrap gap-2.5" aria-label={t('pages')}>
                        {current > 1 && (
                          <Link
                            href={`/admin?page=${current - 1}#pending-queue`}
                            className={buttonVariants({ variant: 'outline', size: 'sm' })}
                          >
                            {t('previous')}
                          </Link>
                        )}
                        {current * PAGE_SIZE < pending.page.total && (
                          <Link
                            href={`/admin?page=${current + 1}#pending-queue`}
                            className={buttonVariants({ variant: 'outline', size: 'sm' })}
                          >
                            {t('next')}
                          </Link>
                        )}
                      </nav>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
            <RecentActivitySection items={overview.recent_activity.slice(0, 4)} headerAction={<Link href="/admin/audit" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">{t('nav.audit')}</Link>} />
          </div>
          <KpiSummaryGrid kpis={overview.kpis} />
        </>
      )}
    </>
  );
}

export async function AdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string; done?: string }>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const gate = await requireAdminAccess(locale);
  const t = await getTranslations('admin');

  if (gate.status === 'unavailable') {
    return (
      <main id="main" className="flex min-h-dvh items-center justify-center bg-background p-6">
        <Card className="w-full max-w-[460px] p-6">
          <Alert role="alert" variant="destructive">
            {t('unavailable')}
          </Alert>
        </Card>
      </main>
    );
  }

  if (!gate.access.mfa_verified) {
    const factors = await gate.client.auth.mfa.listFactors();
    return (
      <div className="admin-root flex min-h-dvh flex-col bg-background">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-3 sm:px-7 sm:py-4">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2.5"
          >
            <BrandLogo variant="horizontal" size="sm" decorative />
            <Badge variant="info" className="text-[11px]">
              {t('adminBadge')}
            </Badge>
            <span className="sr-only">{t('backToMarketplace')}</span>
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <Suspense fallback={null}>
              <Preferences />
            </Suspense>
            <Link
              href="/account"
              className="inline-flex min-h-10 items-center rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-muted-foreground hover:bg-secondary hover:text-primary"
            >
              {t('account')}
            </Link>
          </div>
        </header>
        <main id="main" className="flex flex-1 items-center justify-center px-5 py-8">
          <Card className="flex w-full max-w-[460px] flex-col gap-3 border border-border p-5 sm:p-7">
            <div
              className={workspace.headerIcon}
              aria-hidden
            >
              <ShieldCheck size={22} />
            </div>
            <h1 className="text-2xl font-bold tracking-tight">{t('mfaTitle')}</h1>
            <p className="text-sm text-muted-foreground">{t('mfaHint')}</p>
            {factors.error ? (
              <Alert role="alert" variant="destructive">
                {t('unavailable')}
              </Alert>
            ) : (
              <MfaForm factor={factors.data.totp[0]?.id} />
            )}
          </Card>
        </main>
      </div>
    );
  }

  const parsedPage = parsePageParam(query.page);
  const current = parsedPage.ok ? parsedPage.page : 1;
  const overviewPromise = fetchAdminOverview(gate.client);
  const pendingPromise = fetchPendingListings(gate.client, current);
  const pendingCountPromise = Promise.all([overviewPromise, pendingPromise]).then(
    ([ov, pend]) => ov.overview?.needs_attention.pending_listings ?? pend.page?.total,
  );
  const openReportsCountPromise = overviewPromise.then(
    (ov) => ov.overview?.needs_attention.open_reports,
  );

  return (
    <AdminShell
      active="overview"
      pendingCount={pendingCountPromise}
      openReportsCount={openReportsCountPromise}
    >
      <Suspense fallback={<AdminContentSkeleton label={t('overview.loading')} />}>
        <AdminOverviewContent
          locale={locale}
          overviewPromise={overviewPromise}
          pendingPromise={pendingPromise}
          current={current}
          done={query.done}
        />
      </Suspense>
    </AdminShell>
  );
}

export async function AdminReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<InventoryParams>;
}) {
  const { locale, id } = await params;
  const query = await searchParams;
  const returnTo = inventoryReturnHref(query.returnTo);
  const inventory = await getTranslations('admin.inventory');
  if (!uuidSchema.safeParse(id).success) notFound();

  const gate = await requireAdminAccess(locale, { requireMfa: true });
  const t = await getTranslations('admin');
  const e = await getTranslations('listingEditor');

  if (gate.status === 'unavailable') {
    return (
      <main id="main" className="flex min-h-dvh items-center justify-center bg-background p-6">
        <Card className="w-full max-w-[460px] p-6">
          <Alert role="alert" variant="destructive">
            {t('unavailable')}
          </Alert>
        </Card>
      </main>
    );
  }

  const [{ snapshot, inspection, incompleteMedia, error }, featuredState] = await Promise.all([
    fetchListingReviewSnapshot(gate.client, id),
    fetchAdminFeaturedState(gate.client, id),
  ]);
  if (error || !snapshot || !inspection) {
    return (
      <AdminShell active="listings">
        <Card className="flex flex-col gap-3 p-6">
          <Alert role="alert" variant="destructive">
            {t('unavailable')}
          </Alert>
          <Link
            href={returnTo}
            className="inline-flex min-h-9 items-center text-[13.5px] font-semibold text-primary underline-offset-4 hover:underline"
          >
            <ArrowLeft aria-hidden className="rtl:rotate-180" />
            {inventory('title')}
          </Link>
        </Card>
      </AdminShell>
    );
  }

  const pendingIdentityChange =
    snapshot.listing.status === 'pending' &&
    featuredState.status === 'ok' &&
    featuredState.data.campaign &&
    featuredState.data.identity_change
      ? featuredState.data.identity_change
      : null;

  // Capture the reviewed snapshot in Next's encrypted action closure, rather
  // than serialize storage manifest keys as ordinary bound client arguments.
  async function submitReview(state: ReviewDecisionState, form: FormData) {
    'use server';
    return decideListing(locale, snapshot!, state, form, returnTo, Boolean(pendingIdentityChange));
  }

  async function submitRemoval(state: ReviewDecisionState, form: FormData) {
    'use server';
    return removeListing(locale, snapshot!, state, form, returnTo);
  }

  const profileText = await getTranslations('account');
  const sellerText = await getTranslations('admin.sellers');
  const photoText = await getTranslations('photos');
  const detailRows = getReviewListingDisplayRows(snapshot.listing);
  const decisionDate = inspection.decision
    ? formatCairoTimestamp(inspection.decision.created_at, locale)
    : null;
  const submittedDate = formatCairoTimestamp(snapshot.listing.submitted_at, locale);

  const statusBadgeVariant =
    snapshot.listing.status === 'active'
      ? 'success'
      : snapshot.listing.status === 'pending'
        ? 'warning'
        : snapshot.listing.status === 'rejected' || snapshot.listing.status === 'removed'
          ? 'destructive'
          : snapshot.listing.status === 'sold' || snapshot.listing.status === 'traded'
            ? 'violet'
            : snapshot.listing.status === 'reserved'
              ? 'info'
              : 'secondary';

  return (
    <AdminShell active="listings">
      <div className={detailStyles.page} data-admin-detail="listing">
        <div className={detailStyles.toolbar}>
          <Link
            href={returnTo}
            className={buttonVariants({ variant: 'outline', size: 'sm', className: detailStyles.back })}
          >
            <ArrowLeft aria-hidden className="rtl:rotate-180" />
            {inventory('title')}
          </Link>
          {inspection.seller_public_id && snapshot.listing.status === 'pending' && (
            <Link href={`/admin/sellers/${inspection.seller_public_id}`} prefetch={false} className={buttonVariants({ variant: 'outline', size: 'sm', className: detailStyles.back })}>
              {t('workbench.sellerHistory')}
            </Link>
          )}
        </div>

        <AdminPageHeader
          section="listings"
          title={<bdi>{snapshot.listing.title || t('overview.untitledListing')}</bdi>}
          actions={snapshot.listing.status === 'pending' ? (
            <a href="#listing-decision" className={buttonVariants({ variant: 'outline', size: 'sm', className: 'min-h-11' })}>
              {t('review')} <ArrowDown size={14} aria-hidden />
            </a>
          ) : undefined}
          meta={(
            <>
              <Badge variant={statusBadgeVariant}>
                {snapshot.listing.status === 'active' ? inventory('active') : e(snapshot.listing.status)}
              </Badge>
              <Badge variant={inspection.public_visible ? 'success' : 'secondary'}>
                {inventory(inspection.public_visible ? 'visible' : 'private')}
              </Badge>
            </>
          )}
        />

        {query.done === '1' && (
          <Alert role="status" variant="success">{t('saved')}</Alert>
        )}
        {query.done === '1' && snapshot.listing.status !== 'pending' && (
          <Alert role="status" variant="info">{t('notPending')}</Alert>
        )}
        {snapshot.listing.status === 'pending' && (
          <section aria-label={t('workbench.quickFacts')} className={detailStyles.reviewSummary} data-review-summary>
            <div><span>{e('price_egp')}</span><strong><bdi>{snapshot.listing.price_egp === null ? t('workbench.notPriced') : new Intl.NumberFormat(locale, { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 }).format(snapshot.listing.price_egp)}</bdi></strong></div>
            <div><span>{e('offer_type')}</span><strong>{snapshot.listing.offer_type ? e(snapshot.listing.offer_type) : '—'}</strong></div>
            <div><span>{e('condition')}</span><strong>{snapshot.listing.condition ? e(snapshot.listing.condition) : '—'}</strong></div>
            <div><span>{photoText('title')}</span><strong>{snapshot.media_manifest.length.toLocaleString(locale)}</strong></div>
          </section>
        )}
        <div className={detailStyles.detailGrid}>
          <div className={detailStyles.stack}>
            <Card as="section" aria-labelledby="review-media" className={cn(detailStyles.panel, detailStyles.panelBody)}>
              <h2 id="review-media" className={cn(detailStyles.heading, 'mb-2.5')}>{photoText('title')}</h2>
              {incompleteMedia && (
                <Alert role="status" variant="info" className="mb-3">
                  {inventory('unavailablePhotos')}
                </Alert>
              )}
              <div className={detailStyles.gallery}>
                {snapshot.media_manifest.map((item, index) => (
                  <figure key={item.media_id} className="m-0 flex flex-col gap-1.5">
                    <a
                      href={`/api/admin/listings/${id}/photos/${item.media_id}?variant=full`}
                      target="_blank"
                      rel="noreferrer"
                      className="block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <AdminPhotoPreview
                        fallback={inventory('noPhoto')}
                        src={`/api/admin/listings/${id}/photos/${item.media_id}?variant=card`}
                        alt={t('photo', { number: index + 1 })}
                      />
                    </a>
                    <figcaption className="text-xs text-muted-foreground">
                      {t('photo', { number: index + 1 })}
                    </figcaption>
                  </figure>
                ))}
              </div>
              {snapshot.media_manifest.length === 0 && (
                <p className="rounded-xl bg-background p-4 text-sm text-muted-foreground">
                  {inventory('noPhoto')}
                </p>
              )}
            </Card>

            <Card as="section" aria-labelledby="review-listing-details" className={cn(detailStyles.panel, detailStyles.panelBody)}>
              <h2 id="review-listing-details" className={cn(detailStyles.heading, 'mb-2.5')}>{inventory('listing')}</h2>
              <dl className={cn('listing-detail-fields', detailStyles.facts)}>
                {detailRows.map(({ key, value }) => {
                  const isDisclosure =
                    key === 'condition_disclosure' || key === 'racket_damage_repair_disclosure';
                  const tileClass = isDisclosure
                    ? cn(detailStyles.wideFact, 'border-s-2 border-s-status-warn bg-status-warn-bg rounded-lg ps-3')
                    : key === 'description' ? detailStyles.wideFact : undefined;
                  const dtClass = cn('mb-1 text-xs font-semibold', isDisclosure ? 'text-status-warn' : 'text-muted-foreground');
                  const ddClass = cn('m-0 whitespace-pre-wrap text-sm text-foreground [overflow-wrap:anywhere]', key === 'price_egp' && 'text-base font-bold tabular-nums');
                  return (
                    <div key={key} className={cn('min-w-0 border-b border-border/45 py-2.5', tileClass)}>
                      <dt className={dtClass}>{e.has(key) ? e(key) : t(key)}</dt>
                      <dd className={ddClass}>
                        <bdi>
                          {key === 'category'
                            ? photoText(String(value))
                            : key === 'governorate_slug'
                              ? profileText(`governorates.${value}`)
                              : key === 'condition' || key === 'offer_type'
                                ? e(String(value))
                                : key === 'racket_shape'
                                  ? e(`shapes.${String(value)}`)
                                  : typeof value === 'boolean'
                                    ? t(value ? 'yes' : 'no')
                                    : key === 'price_egp' && typeof value === 'number'
                                      ? new Intl.NumberFormat(locale, {
                                          style: 'currency',
                                          currency: 'EGP',
                                          maximumFractionDigits: 0,
                                        }).format(value)
                                      : String(value)}
                        </bdi>
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </Card>
            <FeaturedEvidence client={gate.client} id={id} />
          </div>

          <aside className={detailStyles.stack}>
            <Card as="section" className={cn(detailStyles.panel, detailStyles.panelBody)}>
              <div className="mb-3 flex flex-col gap-1.5 border-b border-border/45 pb-3.5">
                <div className="flex flex-wrap gap-1.5">
                  <Badge
                    variant={
                      snapshot.profile.account_status === 'active'
                        ? 'success'
                        : snapshot.profile.account_status === 'suspended'
                          ? 'destructive'
                          : 'warning'
                    }
                  >
                    {inventory(`accounts.${snapshot.profile.account_status}`)}
                  </Badge>
                  <Badge variant={snapshot.profile.is_public ? 'success' : 'secondary'}>
                    {sellerText(snapshot.profile.is_public ? 'visibilityOptions.public' : 'visibilityOptions.private')}
                  </Badge>
                </div>
                <h2 className={detailStyles.heading}>
                  {inspection.seller_public_id ? (
                    <Link href={`/admin/sellers/${inspection.seller_public_id}`} className="text-link">
                      <bdi>
                        {snapshot.profile.display_name} · @{snapshot.profile.username}
                      </bdi>
                    </Link>
                  ) : (
                    <bdi>
                      {snapshot.profile.display_name} · @{snapshot.profile.username}
                    </bdi>
                  )}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {t('eligibility', {
                    visibility: snapshot.profile.is_public ? t('yes') : t('no'),
                    contact:
                      snapshot.profile.public_contact_consent && snapshot.profile.has_contact
                        ? t('yes')
                        : t('no'),
                    status: inventory(`accounts.${snapshot.profile.account_status}`),
                  })}
                </p>
              </div>

              <details className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
                  {t('workbench.listingHistory')}
                  <ChevronDown size={16} className="shrink-0 group-open:rotate-180" aria-hidden />
                </summary>
              <dl className="m-0 divide-y divide-border/45">
                {(['created_at', 'updated_at', 'approved_at', 'published_at'] as const).map((key) => {
                  const rawTs = inspection[key];
                  const formatted = formatCairoTimestamp(rawTs, locale);
                  if (!rawTs || !formatted) return null;
                  return (
                    <div key={key} className="py-2.5 first:pt-0 last:pb-0">
                      <dt className="mb-0.5 text-[12.5px] font-bold text-muted-foreground">
                        {inventory(key)}
                      </dt>
                      <dd className="m-0 text-sm tabular-nums">
                        <time dateTime={rawTs}>{formatted}</time>
                      </dd>
                    </div>
                  );
                })}
                {snapshot.listing.submitted_at && submittedDate && (
                  <div className="py-2.5 last:pb-0">
                    <dt className="mb-0.5 text-[12.5px] font-bold text-muted-foreground">
                      {inventory('submitted')}
                    </dt>
                    <dd className="m-0 text-sm tabular-nums">
                      <time dateTime={snapshot.listing.submitted_at}>{submittedDate}</time>
                    </dd>
                  </div>
                )}
              </dl>
              </details>
            </Card>

            {snapshot.listing.status === 'pending' ? (
              <Card as="section" id="listing-decision" aria-labelledby="listing-decision-heading" className={cn(detailStyles.panel, detailStyles.panelBody, 'scroll-mt-4')}>
                <h2 id="listing-decision-heading" className={cn(detailStyles.heading, 'mb-3')}>{t('review')}</h2>
                <p className="mb-3 text-sm text-muted-foreground">{t('reviewHint')}</p>
                <ReviewForm action={submitReview} identityChange={pendingIdentityChange} advanceByDefault={isPendingReviewQueue(returnTo)} />
              </Card>
            ) : inspection.public_visible ? (
              <Card as="section" className={cn(detailStyles.panel, detailStyles.panelBody)}>
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-semibold text-status-danger [&::-webkit-details-marker]:hidden">
                    {t('inventory.remove')}
                    <ChevronDown size={16} className="shrink-0 group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="pt-2"><ReviewForm action={submitRemoval} removal /></div>
                </details>
              </Card>
            ) : (
              <p role="status" className="px-1 text-sm text-muted-foreground">{inventory('noActions')}</p>
            )}

            <FeaturedControl
              client={gate.client}
              locale={locale}
              id={id}
              version={snapshot.listing.version}
              allowStart={snapshot.listing.status === 'active' && inspection.public_visible}
              initialState={featuredState}
            />

            {inspection.decision && (
              <Card as="section" className={cn(detailStyles.panel, detailStyles.panelBody)}>
                <h2 className={cn(detailStyles.heading, 'mb-1.5')}>{inventory('decision')}</h2>
                <p className="mb-1.5 text-[13px] font-semibold text-primary">
                  {inventory(`decisions.${inspection.decision.action}`)}
                  {decisionDate ? ` · ${decisionDate}` : ''}
                </p>
                {inspection.decision.reason && (
                  <p className="text-[13.5px] [overflow-wrap:anywhere]">
                    <bdi>{inspection.decision.reason}</bdi>
                  </p>
                )}
              </Card>
            )}

          </aside>
        </div>
      </div>
    </AdminShell>
  );
}
