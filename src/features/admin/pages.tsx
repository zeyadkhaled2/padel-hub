import { Suspense } from 'react';
import { Calendar, Clock, ShieldCheck } from 'lucide-react';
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
import { formatCairoTimestamp } from './format';
import { inventoryReturnHref, type InventoryParams } from './inventory';
import { decideListing, removeListing } from './actions';
import { MfaForm, ReviewForm } from './forms';
import {
  InventoryMixCard,
  KpiSummaryGrid,
  MarketplaceTrendsSection,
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
import { AdminPhotoPreview } from './photo-preview';
import type { ReviewDecisionState } from './types';
import { getReviewListingDisplayRows } from './validation';

function AdminOverviewFallback({ label }: { label: string }) {
  return (
    <div className="flex w-full flex-col gap-5" aria-busy="true">
      <p role="status" className="text-sm text-muted-foreground">{label}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="h-28 rounded-[20px] bg-card shadow-[0_2px_14px_rgba(20,35,75,0.045)] dark:shadow-none motion-safe:animate-pulse"
          />
        ))}
      </div>
      <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-[minmax(0,1.42fr)_minmax(0,1fr)]" aria-hidden="true">
        <div className="h-72 rounded-[20px] bg-card shadow-[0_2px_14px_rgba(20,35,75,0.045)] dark:shadow-none motion-safe:animate-pulse" />
        <div className="h-72 rounded-[20px] bg-card shadow-[0_2px_14px_rgba(20,35,75,0.045)] dark:shadow-none motion-safe:animate-pulse" />
      </div>
    </div>
  );
}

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
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="mb-1.5 text-[clamp(1.75rem,3vw,2.2rem)] font-bold tracking-tight text-foreground">
            {t('overview.title')}
          </h1>
          <p className="text-sm text-muted-foreground">{t('overview.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="min-h-9 px-3 text-[13px] font-semibold tabular-nums">
            <Clock size={14} aria-hidden />
            <span>{t('overview.cairoTimeBadge')}</span>
          </Badge>
          {overview && (
            <Badge variant="outline" className="min-h-9 px-3 text-[13px] font-semibold tabular-nums">
              <Calendar size={14} aria-hidden />
              <span>{t('overview.windowPill', { endDate: overview.window_end_utc })}</span>
            </Badge>
          )}
        </div>
      </header>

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
          <KpiSummaryGrid kpis={overview.kpis} />

          <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-[minmax(0,1.42fr)_minmax(0,1fr)]">
            <MarketplaceTrendsSection
              trends={overview.trends}
              windowEndUtc={overview.window_end_utc}
            />
            <RecentActivitySection items={overview.recent_activity} />
          </div>

          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.02fr)_minmax(0,1.18fr)]">
            <InventoryMixCard kpis={overview.kpis} />

            <div className="flex min-w-0 flex-col gap-5">
              <NeedsAttentionPanel attention={overview.needs_attention} />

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
                      className="inline-flex min-h-9 items-center text-[13.5px] font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {t('overview.goPendingQueue')}
                    </Link>
                  </CardAction>
                </CardHeader>

                <CardContent>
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
                                  href={`/admin/listings/${item.id}`}
                                  prefetch={false}
                                  className="inline-flex min-h-9 items-center gap-2 font-semibold text-primary underline-offset-4 hover:underline"
                                >
                                  <span
                                    className="size-2 shrink-0 rounded-full bg-amber-500 dark:bg-amber-400"
                                    aria-hidden
                                  />
                                  <bdi>{item.title || t('overview.untitledListing')}</bdi>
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
            </div>
          </div>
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
      <div className="flex min-h-dvh flex-col bg-background">
        <header className="flex flex-wrap items-center justify-between gap-3.5 bg-card/85 px-4 py-3 backdrop-blur-md sm:px-7 sm:py-4">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2.5"
            aria-label={t('backToMarketplace')}
          >
            <BrandLogo variant="horizontal" size="sm" decorative />
            <Badge variant="info" className="text-[11px]">
              {t('adminBadge')}
            </Badge>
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
          <Card className="flex w-full max-w-[460px] flex-col gap-3 p-7">
            <div
              className="grid size-11 place-items-center rounded-xl bg-accent text-accent-foreground"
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
      <Suspense fallback={<AdminOverviewFallback label={t('overview.loading')} />}>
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
  const returnTo = inventoryReturnHref((await searchParams).returnTo);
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

  const { snapshot, inspection, incompleteMedia, error } = await fetchListingReviewSnapshot(gate.client, id);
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
            {inventory('title')}
          </Link>
        </Card>
      </AdminShell>
    );
  }

  // Capture the reviewed snapshot in Next's encrypted action closure, rather
  // than serialize storage manifest keys as ordinary bound client arguments.
  async function submitReview(state: ReviewDecisionState, form: FormData) {
    'use server';
    return decideListing(locale, snapshot!, state, form, returnTo);
  }

  async function submitRemoval(state: ReviewDecisionState, form: FormData) {
    'use server';
    return removeListing(locale, snapshot!, state, form, returnTo);
  }

  const profileText = await getTranslations('account');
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
      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={returnTo}
            className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'rounded-full text-primary')}
          >
            {inventory('title')}
          </Link>
          <Badge variant="outline" className="min-h-9 px-3 text-[13px] font-semibold tabular-nums">
            <Clock size={14} aria-hidden />
            <span>{t('overview.cairoTimeBadge')}</span>
          </Badge>
        </div>

        <header>
          <div className="mb-2 flex flex-wrap gap-2">
            <Badge variant={statusBadgeVariant}>
              {snapshot.listing.status === 'active' ? inventory('active') : e(snapshot.listing.status)}
            </Badge>
            <Badge variant={inspection.public_visible ? 'success' : 'secondary'}>
              {inventory(inspection.public_visible ? 'visible' : 'private')}
            </Badge>
          </div>
          <h1 className="mb-1.5 text-[clamp(1.75rem,3vw,2.2rem)] font-bold tracking-tight">
            {snapshot.listing.status === 'pending' ? t('review') : inventory('inspect')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {snapshot.listing.status === 'pending' ? t('reviewHint') : inventory('inspectionHint')}
          </p>
        </header>

        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.9fr)]">
          <div className="flex min-w-0 flex-col gap-5">
            <Card as="section" className="p-5 sm:p-6">
              {incompleteMedia && (
                <Alert role="status" variant="success" className="mb-4">
                  {inventory('unavailablePhotos')}
                </Alert>
              )}
              <div className="photo-grid my-0">
                {snapshot.media_manifest.map((item, index) => (
                  <figure key={item.media_id} className="m-0 flex flex-col gap-1.5">
                    <a
                      href={`/api/admin/listings/${id}/photos/${item.media_id}?variant=full`}
                      target="_blank"
                      rel="noreferrer"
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

            <Card as="section" className="p-5 sm:p-6">
              <dl className="listing-detail-fields m-0 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {detailRows.map(({ key, value }) => {
                  const isDisclosure =
                    key === 'condition_disclosure' || key === 'racket_damage_repair_disclosure';
                  const tileClass =
                    key === 'price_egp'
                      ? 'bg-status-success-bg'
                      : key === 'condition'
                        ? value === 'new'
                          ? 'bg-status-success-bg'
                          : 'bg-status-warn-bg'
                        : key === 'offer_type'
                          ? 'bg-status-violet-bg'
                          : isDisclosure
                            ? 'sm:col-span-2 border-s-4 border-s-amber-500 bg-status-warn-bg dark:border-s-amber-400'
                            : key === 'description'
                              ? 'sm:col-span-2 bg-background'
                              : 'bg-background';
                  const dtClass = isDisclosure
                    ? 'mb-0.5 text-[12.5px] font-bold text-status-warn'
                    : 'mb-0.5 text-[12.5px] font-bold text-muted-foreground';
                  const ddClass =
                    key === 'price_egp'
                      ? 'm-0 text-base font-extrabold tabular-nums text-status-success whitespace-pre-wrap [overflow-wrap:anywhere]'
                      : key === 'condition'
                        ? cn(
                            'm-0 text-sm font-bold whitespace-pre-wrap [overflow-wrap:anywhere]',
                            value === 'new' ? 'text-status-success' : 'text-status-warn',
                          )
                        : key === 'offer_type'
                          ? 'm-0 text-sm font-bold text-status-violet whitespace-pre-wrap [overflow-wrap:anywhere]'
                          : 'm-0 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]';
                  return (
                    <div key={key} className={cn('rounded-xl px-3.5 py-2.5', tileClass)}>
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
          </div>

          <aside className="flex min-w-0 flex-col gap-5">
            <Card as="section" className="border-s-4 border-s-sky-600 p-5 dark:border-s-sky-400 sm:p-6">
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
                    {profileText(snapshot.profile.is_public ? 'public' : 'private')}
                  </Badge>
                </div>
                <p className="text-[15px] font-bold">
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
                </p>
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
            </Card>

            {inspection.decision && (
              <Card as="section" className="bg-secondary p-5 sm:p-6">
                <h2 className="mb-1.5 text-base font-bold">{inventory('decision')}</h2>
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

            <Card as="section" className="p-5 sm:p-6">
              {snapshot.listing.status === 'pending' ? (
                <ReviewForm action={submitReview} />
              ) : inspection.public_visible ? (
                <ReviewForm action={submitRemoval} removal />
              ) : (
                <p
                  role="status"
                  className="rounded-xl bg-background p-4 text-sm text-muted-foreground"
                >
                  {inventory('noActions')}
                </p>
              )}
            </Card>
          </aside>
        </div>
      </div>
    </AdminShell>
  );
}
