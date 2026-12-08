import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Eye,
  FileEdit,
  Flag,
  Package,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Tag,
  TrendingUp,
  UserCog,
  Users,
  XCircle,
} from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import {
  buildNiceScaleTicks,
  formatAxisTick,
  formatCairoGroupDay,
  formatCairoTime,
  formatCairoTimestamp,
  formatUtcDay,
  getCairoDayKey,
  getCairoRelativeDayKeys,
} from './format';
import type {
  AdminActivityItem,
  AdminNeedsAttention,
  AdminOverviewKpis,
  AdminOverviewTrends,
} from './types';
import {
  buildRecentEngagementSeries,
  getActivityActionTranslationKey,
  type AdminActivityActionKey,
} from './validation';

function getActivityVisual(actionKey: AdminActivityActionKey) {
  switch (actionKey) {
    case 'listingApproved':
      return { Icon: CheckCircle2, chipClass: 'bg-status-success-bg text-status-success' };
    case 'listingRejected':
    case 'listingRemoved':
    case 'reportRemoved':
    case 'reportSuspended':
    case 'profileSuspended':
      return { Icon: XCircle, chipClass: 'bg-status-danger-bg text-status-danger' };
    case 'profileHidden':
    case 'reportDismissed':
    case 'listingWithdrawn':
      return { Icon: AlertTriangle, chipClass: 'bg-status-warn-bg text-status-warn' };
    case 'listingSold':
    case 'listingTraded':
      return { Icon: Tag, chipClass: 'bg-status-success-bg text-status-success' };
    case 'listingArchived':
    case 'listingPhotoDetached':
      return { Icon: Archive, chipClass: 'bg-secondary text-muted-foreground' };
    case 'profileAccountTypeUpdated':
    case 'profileListingLimitUpdated':
    case 'profileListingLimitReset':
      return { Icon: SlidersHorizontal, chipClass: 'bg-status-violet-bg text-status-violet' };
    case 'listingSubmitted':
    case 'listingRelisted':
    case 'listingReopened':
      return { Icon: Sparkles, chipClass: 'bg-accent text-accent-foreground' };
    case 'listingCreated':
    case 'listingUpdated':
      return { Icon: FileEdit, chipClass: 'bg-accent text-accent-foreground' };
    default:
      return { Icon: UserCog, chipClass: 'bg-secondary text-muted-foreground' };
  }
}

export async function NeedsAttentionPanel({
  attention,
}: {
  attention: AdminNeedsAttention;
}) {
  const t = await getTranslations('admin.overview');
  const locale = await getLocale();
  const oldestPending = formatCairoTimestamp(attention.oldest_pending_submitted_at, locale);
  const oldestReport = formatCairoTimestamp(attention.oldest_open_report_at, locale);
  const allClear = attention.pending_listings === 0 && attention.open_reports === 0;

  return (
    <Card as="section" aria-labelledby="admin-attention-heading">
      <CardHeader>
        <div>
          <CardTitle id="admin-attention-heading">{t('attentionHeading')}</CardTitle>
          <CardDescription>{t('attentionHint')}</CardDescription>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {allClear && <Alert variant="success">{t('allClear')}</Alert>}

        <div className="flex flex-col divide-y divide-border/45">
          <article className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="flex min-w-0 items-start gap-3">
              <span
                className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-status-warn-bg text-status-warn"
                aria-hidden
              >
                <Clock size={16} />
              </span>
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-foreground">{t('attentionPending')}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {oldestPending ? t('oldestWaiting', { date: oldestPending }) : t('noPendingWaiting')}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3.5">
              <strong
                className={cn(
                  'text-xl font-bold tabular-nums text-foreground',
                  attention.pending_listings > 0 && 'text-status-warn',
                )}
              >
                {attention.pending_listings.toLocaleString(locale)}
              </strong>
              <Link
                href="/admin/listings?status=pending&sort=pending"
                className="inline-flex min-h-9 items-center text-[13px] font-semibold text-primary underline-offset-4 hover:underline"
              >
                {t('goPendingQueue')}
              </Link>
            </div>
          </article>

          <article className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="flex min-w-0 items-start gap-3">
              <span
                className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-status-danger-bg text-status-danger"
                aria-hidden
              >
                <Flag size={16} />
              </span>
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-foreground">{t('attentionReports')}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {oldestReport ? t('oldestReport', { date: oldestReport }) : t('noOpenReports')}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3.5">
              <strong
                className={cn(
                  'text-xl font-bold tabular-nums text-foreground',
                  attention.open_reports > 0 && 'text-status-danger',
                )}
              >
                {attention.open_reports.toLocaleString(locale)}
              </strong>
              <Link
                href="/admin/reports"
                className="inline-flex min-h-9 items-center text-[13px] font-semibold text-primary underline-offset-4 hover:underline"
              >
                {t('goReportsQueue')}
              </Link>
            </div>
          </article>

          <article className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="flex min-w-0 items-start gap-3">
              <span
                className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-status-violet-bg text-status-violet"
                aria-hidden
              >
                <ShieldAlert size={16} />
              </span>
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-foreground">{t('attentionSuspended')}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">{t('suspendedHint')}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3.5">
              <strong
                className={cn(
                  'text-xl font-bold tabular-nums text-foreground',
                  attention.suspended_sellers > 0 && 'text-status-violet',
                )}
              >
                {attention.suspended_sellers.toLocaleString(locale)}
              </strong>
              <Link
                href="/admin/sellers?status=suspended"
                className="inline-flex min-h-9 items-center text-[13px] font-semibold text-primary underline-offset-4 hover:underline"
              >
                {t('goSuspendedSellers')}
              </Link>
            </div>
          </article>
        </div>
      </CardContent>
    </Card>
  );
}

export async function KpiSummaryGrid({ kpis }: { kpis: AdminOverviewKpis }) {
  const t = await getTranslations('admin.overview');
  const analyticsT = await getTranslations('analytics');
  const locale = await getLocale();

  return (
    <section className="flex flex-col gap-3" aria-labelledby="admin-kpi-heading">
      <div>
        <h2 id="admin-kpi-heading" className="text-lg font-bold tracking-tight sm:text-xl">
          {t('kpiHeading')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('kpiHint')}</p>
      </div>

      {/* Primary 4-card Bento KPI strip matching reference dashboard */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card
          as="article"
          className="admin-kpi-card flex flex-col gap-1.5 border-t-[3px] border-t-amber-500 p-5 dark:border-t-amber-400"
        >
          <div className="flex items-center justify-between gap-2.5">
            <span className="admin-kpi-label text-[13px] font-semibold text-muted-foreground">
              {t('kpiListingsPending')}
            </span>
            <span
              className="inline-flex size-8.5 shrink-0 items-center justify-center rounded-xl bg-status-warn-bg text-status-warn"
              aria-hidden
            >
              <Clock size={16} />
            </span>
          </div>
          <strong
            className={cn(
              'text-[clamp(1.75rem,2.7vw,2.15rem)] font-bold leading-tight tracking-tight tabular-nums text-foreground',
              kpis.listings_pending > 0 && 'text-status-warn',
            )}
          >
            {kpis.listings_pending.toLocaleString(locale)}
          </strong>
          <Link
            href="/admin/listings?status=pending&sort=pending"
            className="mt-auto inline-flex min-h-8 items-center text-[13px] font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t('reviewQueueLink')}
          </Link>
        </Card>

        <Card
          as="article"
          className="admin-kpi-card flex flex-col gap-1.5 border-t-[3px] border-t-emerald-600 p-5 dark:border-t-emerald-400"
        >
          <div className="flex items-center justify-between gap-2.5">
            <span className="admin-kpi-label text-[13px] font-semibold text-muted-foreground">
              {t('kpiListingsActive')}
            </span>
            <span
              className="inline-flex size-8.5 shrink-0 items-center justify-center rounded-xl bg-status-success-bg text-status-success"
              aria-hidden
            >
              <CheckCircle2 size={16} />
            </span>
          </div>
          <strong className="text-[clamp(1.75rem,2.7vw,2.15rem)] font-bold leading-tight tracking-tight tabular-nums text-status-success">
            {kpis.listings_active.toLocaleString(locale)}
          </strong>
          <span className="text-xs leading-snug text-muted-foreground">
            {t('kpiListingsTotal')}: {kpis.listings_total.toLocaleString(locale)}
          </span>
        </Card>

        <Card
          as="article"
          className="admin-kpi-card flex flex-col gap-1.5 border-t-[3px] border-t-violet-600 p-5 dark:border-t-violet-400"
        >
          <div className="flex items-center justify-between gap-2.5">
            <span className="admin-kpi-label text-[13px] font-semibold text-muted-foreground">
              {t('kpiSellersTotal')}
            </span>
            <span
              className="inline-flex size-8.5 shrink-0 items-center justify-center rounded-xl bg-status-violet-bg text-status-violet"
              aria-hidden
            >
              <Users size={16} />
            </span>
          </div>
          <strong className="text-[clamp(1.75rem,2.7vw,2.15rem)] font-bold leading-tight tracking-tight tabular-nums text-status-violet">
            {kpis.sellers_total.toLocaleString(locale)}
          </strong>
          <span className="text-xs leading-snug text-muted-foreground">
            {kpis.sellers_hidden > 0
              ? t('kpiSellersHiddenMeta', {
                  count: kpis.sellers_hidden.toLocaleString(locale),
                })
              : `${t('kpiSellersActive')}: ${kpis.sellers_active.toLocaleString(locale)}`}
          </span>
        </Card>

        <Card
          as="article"
          className="admin-kpi-card flex flex-col gap-1.5 border-t-[3px] border-t-sky-600 p-5 dark:border-t-sky-400"
        >
          <div className="flex items-center justify-between gap-2.5">
            <span className="admin-kpi-label text-[13px] font-semibold text-muted-foreground">
              {analyticsT('views')}
            </span>
            <span
              className="inline-flex size-8.5 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300"
              aria-hidden
            >
              <Eye size={16} />
            </span>
          </div>
          <strong className="text-[clamp(1.75rem,2.7vw,2.15rem)] font-bold leading-tight tracking-tight tabular-nums text-sky-700 dark:text-sky-300">
            {kpis.views_30d.toLocaleString(locale)}
          </strong>
          <span className="text-xs leading-snug text-muted-foreground">{t('kpiWindow30d')}</span>
        </Card>
      </div>
    </section>
  );
}

export async function MarketplaceTrendsSection({
  trends,
  windowEndUtc,
}: {
  trends: AdminOverviewTrends;
  windowEndUtc: string;
}) {
  const t = await getTranslations('admin.overview');
  const locale = await getLocale();

  const daily7d = buildRecentEngagementSeries(trends.daily_engagement, windowEndUtc, 7);
  const { scaleTop, ticks } = buildNiceScaleTicks(Math.max(daily7d.maxViews, daily7d.maxContacts));

  const trendRows = [
    {
      key: 'views',
      label: t('trendViews'),
      d7: trends.period_7d.views,
      d30: trends.period_30d.views,
    },
    {
      key: 'contacts',
      label: t('trendContacts'),
      d7: trends.period_7d.contacts,
      d30: trends.period_30d.contacts,
    },
    {
      key: 'new_sellers',
      label: t('trendNewSellers'),
      d7: trends.period_7d.new_sellers,
      d30: trends.period_30d.new_sellers,
    },
    {
      key: 'new_listings',
      label: t('trendNewListings'),
      d7: trends.period_7d.new_listings,
      d30: trends.period_30d.new_listings,
    },
    {
      key: 'submitted_listings',
      label: t('trendSubmittedListings'),
      d7: trends.period_7d.submitted_listings,
      d30: trends.period_30d.submitted_listings,
    },
    {
      key: 'new_reports',
      label: t('trendNewReports'),
      d7: trends.period_7d.new_reports,
      d30: trends.period_30d.new_reports,
    },
  ];

  return (
    <Card as="section" className="flex flex-col" aria-labelledby="admin-trends-heading">
      <CardHeader>
        <div>
          <CardTitle id="admin-trends-heading">{t('trendsHeading')}</CardTitle>
          <CardDescription>{t('trendsHint', { endDate: windowEndUtc })}</CardDescription>
        </div>
        {daily7d.hasActivity && (
          <CardAction>
            <div className="inline-flex items-center gap-3.5 text-xs font-semibold text-muted-foreground" aria-hidden="true">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-full bg-chart-1" />
                {t('dailyLegendViews')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-full bg-chart-2" />
                {t('dailyLegendContacts')}
              </span>
            </div>
          </CardAction>
        )}
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        {/* Reference-style grouped capsule Performance bar chart directly on borderless card */}
        <div className="min-w-0">
          <h3 className="mb-4 inline-flex items-center gap-2 text-[14.5px] font-bold">
            <TrendingUp size={15} className="text-primary" aria-hidden />
            <span>{t('dailyEngagementTitle')}</span>
          </h3>

          {!daily7d.hasActivity ? (
            <p className="rounded-xl bg-background p-4 text-sm text-muted-foreground">
              {t('dailyEngagementEmpty')}
            </p>
          ) : (
            <div className="flex items-stretch gap-3">
              {/* Y-axis scale ticks aligned to the 176px bar stage */}
              <div
                className="flex h-[176px] w-9 shrink-0 flex-col justify-between text-end text-[11px] font-semibold tabular-nums text-muted-foreground"
                aria-hidden="true"
              >
                {ticks.map((tick) => (
                  <span key={tick} className="leading-none">
                    {formatAxisTick(tick, locale)}
                  </span>
                ))}
              </div>

              <div className="relative min-w-0 flex-1">
                {/* Subtle horizontal gridlines across the 176px bar stage */}
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 flex h-[176px] flex-col justify-between"
                  aria-hidden="true"
                >
                  {ticks.map((tick) => (
                    <span
                      key={tick}
                      className="block w-full border-t border-border/40"
                    />
                  ))}
                </div>

                <ul
                  className="relative z-10 m-0 grid list-none grid-cols-7 items-end gap-1.5 p-0 sm:gap-2.5"
                  aria-label={t('dailyEngagementTitle')}
                >
                  {daily7d.points.map((point) => {
                    const viewPct = Math.round((point.views / scaleTop) * 100);
                    const contactPct = Math.round((point.contacts / scaleTop) * 100);
                    return (
                      <li key={point.day} className="flex min-w-0 flex-col items-center gap-1.5">
                        <div className="flex h-[176px] w-full items-end justify-center gap-1 sm:gap-1.5" aria-hidden="true">
                          <div className="flex h-full w-[12px] items-end overflow-hidden rounded-full bg-chart-track sm:w-[15px]">
                            <span
                              className="block w-full rounded-full bg-chart-1 transition-[height] duration-300"
                              style={{
                                height: point.views > 0 ? `${Math.max(viewPct, 5)}%` : '0%',
                                minHeight: point.views > 0 ? '6px' : undefined,
                              }}
                            />
                          </div>
                          <div className="flex h-full w-[12px] items-end overflow-hidden rounded-full bg-chart-track sm:w-[15px]">
                            <span
                              className="block w-full rounded-full bg-chart-2 transition-[height] duration-300"
                              style={{
                                height: point.contacts > 0 ? `${Math.max(contactPct, 5)}%` : '0%',
                                minHeight: point.contacts > 0 ? '6px' : undefined,
                              }}
                            />
                          </div>
                        </div>
                        <span className="whitespace-nowrap text-[10.5px] font-semibold tabular-nums text-muted-foreground sm:text-[11.5px]">
                          {formatUtcDay(point.day, locale)}
                        </span>
                        <span
                          className="whitespace-nowrap text-[10px] font-semibold tabular-nums text-foreground sm:text-[11px]"
                          aria-hidden="true"
                        >
                          {point.views.toLocaleString(locale)}/{point.contacts.toLocaleString(locale)}
                        </span>
                        <span className="sr-only">
                          {formatUtcDay(point.day, locale)}:{' '}
                          {t('dailyBarSummary', {
                            views: point.views.toLocaleString(locale),
                            contacts: point.contacts.toLocaleString(locale),
                          })}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Clean borderless 7-day vs 30-day comparison table with inline share meter */}
        <div className="min-w-0 border-t border-border/45 pt-4.5">
          <h3 className="mb-2.5 text-[14.5px] font-bold">{t('trendsComparisonTitle')}</h3>
          <div className="w-full overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t('trendMetricCol')}</TableHead>
                  <TableHead className="hidden w-24 sm:table-cell" aria-hidden="true" />
                  <TableHead className="text-end">{t('trend7dCol')}</TableHead>
                  <TableHead className="text-end">{t('trend30dCol')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {trendRows.map((row) => {
                  const sharePct = row.d30 > 0 ? Math.min(100, Math.round((row.d7 / row.d30) * 100)) : 0;
                  return (
                    <TableRow key={row.key} className="hover:bg-transparent">
                      <th scope="row" className="px-2 py-2.5 text-start font-medium text-foreground">
                        {row.label}
                      </th>
                      <TableCell className="hidden w-24 py-2.5 align-middle sm:table-cell" aria-hidden="true">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-chart-track">
                          <div
                            className="h-full rounded-full bg-chart-2"
                            style={{ width: `${row.d7 > 0 ? Math.max(sharePct, 6) : 0}%` }}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="py-2.5 text-end font-bold tabular-nums whitespace-nowrap">
                        {row.d7.toLocaleString(locale)}
                      </TableCell>
                      <TableCell className="py-2.5 text-end font-bold tabular-nums whitespace-nowrap">
                        {row.d30.toLocaleString(locale)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <p className="mt-2.5 text-xs text-muted-foreground">{t('trendsLimitationNote')}</p>
        </div>
      </CardContent>
    </Card>
  );
}

export async function InventoryMixCard({ kpis }: { kpis: AdminOverviewKpis }) {
  const t = await getTranslations('admin.overview');
  const analyticsT = await getTranslations('analytics');
  const locale = await getLocale();

  const soldOrTraded = kpis.listings_sold + kpis.listings_traded;
  const nonPublicListings =
    kpis.listings_draft + kpis.listings_archived + kpis.listings_removed;
  const total = kpis.listings_total;

  const segments = [
    {
      key: 'active',
      label: t('kpiListingsActive'),
      value: kpis.listings_active,
      arcClass: 'stroke-[var(--primary)]',
      dotClass: 'bg-primary',
    },
    {
      key: 'pending',
      label: t('kpiListingsPending'),
      value: kpis.listings_pending,
      arcClass: 'stroke-[var(--chart-2)]',
      dotClass: 'bg-chart-2',
    },
    {
      key: 'sold',
      label: t('kpiListingsSoldTraded'),
      value: soldOrTraded,
      arcClass: 'stroke-[var(--chart-1)]',
      dotClass: 'bg-chart-1',
    },
    {
      key: 'rejected',
      label: t('kpiListingsRejected'),
      value: kpis.listings_rejected,
      arcClass: 'stroke-[var(--status-danger-text)]',
      dotClass: 'bg-status-danger',
    },
    {
      key: 'other',
      label: t('inventoryOther'),
      value: Math.max(
        0,
        total - kpis.listings_active - kpis.listings_pending - soldOrTraded - kpis.listings_rejected,
      ),
      arcClass: 'stroke-[var(--ui-input)]',
      dotClass: 'bg-input',
    },
  ];

  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const arcs = segments.reduce<{
    offset: number;
    items: Array<(typeof segments)[number] & { dashArray: string; dashOffset: number }>;
  }>(
    (acc, seg) => {
      if (seg.value <= 0 || total <= 0) return acc;
      const length = (seg.value / total) * circumference;
      acc.items.push({
        ...seg,
        dashArray: `${length} ${circumference - length}`,
        dashOffset: -acc.offset,
      });
      acc.offset += length;
      return acc;
    },
    { offset: 0, items: [] },
  );

  const sellersTotal = Math.max(0, kpis.sellers_total);
  const sellerBars = [
    {
      key: 'active',
      value: kpis.sellers_active,
      className: 'bg-status-success',
    },
    {
      key: 'hidden',
      value: kpis.sellers_hidden,
      className: 'bg-status-warn',
    },
    {
      key: 'suspended',
      value: kpis.sellers_suspended,
      className: 'bg-status-danger',
    },
  ];

  return (
    <Card as="section" className="flex flex-col" aria-labelledby="admin-mix-heading">
      <CardHeader>
        <div>
          <CardTitle id="admin-mix-heading">{t('inventoryMixTitle')}</CardTitle>
          <CardDescription>{t('inventoryMixHint')}</CardDescription>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        {/* Cycle Progress-style enlarged SVG donut + share legend */}
        <div className="flex flex-wrap items-center gap-6">
          <div className="relative mx-auto size-[172px] shrink-0">
            <svg
              viewBox="0 0 160 160"
              className="block size-full"
              role="img"
              aria-label={`${t('inventoryMixTitle')}: ${total.toLocaleString(locale)}`}
            >
              <circle
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                className="stroke-[var(--chart-track)]"
                strokeWidth="18"
              />
              {arcs.items.map((seg) => (
                <circle
                  key={seg.key}
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  className={seg.arcClass}
                  strokeWidth="18"
                  strokeDasharray={seg.dashArray}
                  strokeDashoffset={seg.dashOffset}
                  transform="rotate(-90 80 80)"
                />
              ))}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <strong className="text-[28px] font-bold leading-tight tabular-nums">
                {total.toLocaleString(locale)}
              </strong>
              <span className="text-xs font-semibold text-muted-foreground">
                {total === 0 ? t('emptyMix') : t('groupListings')}
              </span>
            </div>
          </div>

          <ul className="m-0 flex min-w-0 flex-[1_1_200px] list-none flex-col gap-2.5 p-0">
            {segments.map((seg) => {
              const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
              return (
                <li key={seg.key} className="flex items-center justify-between gap-3 text-[13.5px]">
                  <span className="inline-flex min-w-0 items-center gap-2 font-medium text-foreground">
                    <span className={cn('size-2.5 shrink-0 rounded-full', seg.dotClass)} aria-hidden />
                    <span>{seg.label}</span>
                  </span>
                  <span className="inline-flex items-baseline gap-2 tabular-nums">
                    <strong>{seg.value.toLocaleString(locale)}</strong>
                    <small className="text-xs text-muted-foreground">{pct.toLocaleString(locale)}%</small>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Seller breakdown visual bar + remaining 7 preserved KPIs on borderless calm tiles */}
        <div className="flex flex-col gap-4 border-t border-border/45 pt-4.5">
          {sellersTotal > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-muted-foreground">
                <span>{t('groupSellers')}</span>
                <span className="tabular-nums">
                  {kpis.sellers_active.toLocaleString(locale)} / {sellersTotal.toLocaleString(locale)}
                </span>
              </div>
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-chart-track" aria-hidden="true">
                {sellerBars.map((bar) =>
                  bar.value > 0 ? (
                    <span
                      key={bar.key}
                      className={cn('h-full', bar.className)}
                      style={{ width: `${(bar.value / sellersTotal) * 100}%` }}
                    />
                  ) : null,
                )}
              </div>
            </div>
          )}

          <div
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
            aria-label={t('moreMetricsTitle')}
          >
            <div className="admin-kpi-card flex flex-col gap-1 rounded-2xl bg-background px-4 py-3.5">
              <span className="admin-kpi-label text-xs font-semibold text-muted-foreground">
                {t('kpiListingsTotal')}
              </span>
              <strong className="text-xl font-bold leading-tight tabular-nums text-foreground">
                {kpis.listings_total.toLocaleString(locale)}
              </strong>
              <span className="text-xs text-muted-foreground">
                {t('kpiListingsOtherMeta', { count: nonPublicListings.toLocaleString(locale) })}
              </span>
            </div>

            <div className="admin-kpi-card flex flex-col gap-1 rounded-2xl bg-background px-4 py-3.5">
              <span className="admin-kpi-label text-xs font-semibold text-muted-foreground">
                {t('kpiListingsSoldTraded')}
              </span>
              <strong className="text-xl font-bold leading-tight tabular-nums text-status-violet">
                {soldOrTraded.toLocaleString(locale)}
              </strong>
              <span className="text-xs text-muted-foreground">
                {t('kpiSoldTradedSplit', {
                  sold: kpis.listings_sold.toLocaleString(locale),
                  traded: kpis.listings_traded.toLocaleString(locale),
                })}
              </span>
            </div>

            <div className="admin-kpi-card flex flex-col gap-1 rounded-2xl bg-background px-4 py-3.5">
              <span className="admin-kpi-label text-xs font-semibold text-muted-foreground">
                {t('kpiListingsRejected')}
              </span>
              <strong
                className={cn(
                  'text-xl font-bold leading-tight tabular-nums text-foreground',
                  kpis.listings_rejected > 0 && 'text-status-danger',
                )}
              >
                {kpis.listings_rejected.toLocaleString(locale)}
              </strong>
            </div>

            <div className="admin-kpi-card flex flex-col gap-1 rounded-2xl bg-background px-4 py-3.5">
              <span className="admin-kpi-label text-xs font-semibold text-muted-foreground">
                {t('kpiSellersActive')}
              </span>
              <strong className="text-xl font-bold leading-tight tabular-nums text-status-success">
                {kpis.sellers_active.toLocaleString(locale)}
              </strong>
            </div>

            <div className="admin-kpi-card flex flex-col gap-1 rounded-2xl bg-background px-4 py-3.5">
              <span className="admin-kpi-label text-xs font-semibold text-muted-foreground">
                {t('kpiSellersSuspended')}
              </span>
              <strong
                className={cn(
                  'text-xl font-bold leading-tight tabular-nums text-foreground',
                  kpis.sellers_suspended > 0 && 'text-status-danger',
                )}
              >
                {kpis.sellers_suspended.toLocaleString(locale)}
              </strong>
            </div>

            <div className="admin-kpi-card flex flex-col gap-1 rounded-2xl bg-background px-4 py-3.5">
              <span className="admin-kpi-label text-xs font-semibold text-muted-foreground">
                {t('kpiOpenReports')}
              </span>
              <div className="flex items-baseline justify-between gap-2">
                <strong
                  className={cn(
                    'text-xl font-bold leading-tight tabular-nums text-foreground',
                    kpis.open_reports > 0 && 'text-status-danger',
                  )}
                >
                  {kpis.open_reports.toLocaleString(locale)}
                </strong>
                <Link
                  href="/admin/reports"
                  className="text-xs font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {t('openReportsLink')}
                </Link>
              </div>
            </div>

            <div className="admin-kpi-card flex flex-col gap-1 rounded-2xl bg-background px-4 py-3.5 sm:col-span-2">
              <span className="admin-kpi-label text-xs font-semibold text-muted-foreground">
                {analyticsT('contacts')}
              </span>
              <strong className="text-xl font-bold leading-tight tabular-nums text-status-success">
                {kpis.contacts_30d.toLocaleString(locale)}
              </strong>
              <span className="text-xs text-muted-foreground">{t('kpiContactsCaveat')}</span>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">{analyticsT('notice')}</p>
        </div>
      </CardContent>
    </Card>
  );
}

export async function RecentActivitySection({
  items,
}: {
  items: readonly AdminActivityItem[];
}) {
  const t = await getTranslations('admin.overview');
  const locale = await getLocale();
  const { todayKey, yesterdayKey } = getCairoRelativeDayKeys();

  return (
    <Card as="section" className="flex flex-col" aria-labelledby="admin-activity-heading">
      <CardHeader>
        <div>
          <CardTitle id="admin-activity-heading">{t('activityHeading')}</CardTitle>
          <CardDescription>{t('activityHint')}</CardDescription>
        </div>
      </CardHeader>

      <CardContent>
        {items.length === 0 ? (
          <p className="rounded-xl bg-background p-4 text-sm text-muted-foreground">
            {t('activityEmpty')}
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            {items.map((item, index) => {
              const actionKey = getActivityActionTranslationKey(item.action);
              const { Icon, chipClass } = getActivityVisual(actionKey);
              const dayKey = getCairoDayKey(item.created_at);
              const previousDayKey = index > 0 ? getCairoDayKey(items[index - 1].created_at) : null;
              const showDayHeader = Boolean(dayKey && dayKey !== previousDayKey);

              const timeLabel = formatCairoTime(item.created_at, locale);
              const fullTimestamp = formatCairoTimestamp(item.created_at, locale);
              const groupLabel = dayKey
                ? formatCairoGroupDay(dayKey, locale, todayKey, yesterdayKey, {
                    today: t('today'),
                    yesterday: t('yesterday'),
                  })
                : null;

              const roleBadgeVariant =
                item.actor_role === 'admin'
                  ? 'info'
                  : item.actor_role === 'moderator'
                    ? 'violet'
                    : 'outline';

              return (
                <li key={item.id} className="group flex flex-col">
                  {showDayHeader && groupLabel && (
                    <p
                      className={cn(
                        'pb-1.5 text-[11.5px] font-bold text-muted-foreground',
                        index === 0 ? 'pt-0' : 'mt-1.5 pt-2.5',
                      )}
                    >
                      {groupLabel}
                    </p>
                  )}
                  <div className="flex min-w-0 items-start gap-3 border-b border-border/40 py-2.5 group-last:border-b-0 group-last:pb-0">
                    <span
                      className={cn(
                        'mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full',
                        chipClass,
                      )}
                      aria-hidden
                    >
                      <Icon size={15} />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                        <span className="font-semibold text-foreground">
                          {t(`actions.${actionKey}`)}
                        </span>
                        <Badge variant={roleBadgeVariant} className="text-[11.5px]">
                          {t(`roles.${item.actor_role}`)}
                        </Badge>
                        {timeLabel && (
                          <time
                            dateTime={item.created_at}
                            title={fullTimestamp ?? undefined}
                            className="ms-auto w-full text-xs tabular-nums text-muted-foreground sm:w-auto"
                          >
                            {t('utcTimestamp', { date: timeLabel })}
                          </time>
                        )}
                      </div>

                      <div className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-muted-foreground [overflow-wrap:anywhere]">
                        <Package size={13} className="shrink-0 opacity-75" aria-hidden />
                        <bdi>
                          {item.target_label ||
                            (item.target_type === 'listing'
                              ? t('untitledListing')
                              : t('sellerProfileTarget'))}
                        </bdi>
                      </div>

                      {item.reason && (
                        <p className="text-[12.5px] text-muted-foreground [overflow-wrap:anywhere]">
                          <bdi>{item.reason}</bdi>
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
