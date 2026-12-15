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
  UserCog,
  Users,
  XCircle,
} from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import {
  Card,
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
  AdminDailyEngagementPoint,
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

  const work = [
    {
      label: t('attentionPending'), count: attention.pending_listings, link: t('goPendingQueue'),
      description: oldestPending ? t('oldestWaiting', { date: oldestPending }) : t('noPendingWaiting'),
      href: '/admin/listings?status=pending&sort=pending', Icon: Clock,
      tone: 'bg-status-warn-bg text-status-warn',
    },
    {
      label: t('attentionReports'), count: attention.open_reports, link: t('goReportsQueue'),
      description: oldestReport ? t('oldestReport', { date: oldestReport }) : t('noOpenReports'),
      href: '/admin/reports', Icon: Flag, tone: 'bg-status-danger-bg text-status-danger',
    },
    {
      label: t('attentionSuspended'), count: attention.suspended_sellers, link: t('goSuspendedSellers'),
      description: t('suspendedHint'), href: '/admin/sellers?status=suspended',
      Icon: ShieldAlert, tone: 'bg-status-violet-bg text-status-violet',
    },
  ];

  return (
    <Card as="section" aria-labelledby="admin-attention-heading" data-admin-triage>
      <CardHeader className="p-4 pb-2 sm:p-5 sm:pb-3">
        <div>
          <CardTitle id="admin-attention-heading">{t('attentionHeading')}</CardTitle>
          <CardDescription>{t('attentionHint')}</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
        {allClear && <Alert variant="success" className="mb-3">{t('allClear')}</Alert>}
        <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 min-[800px]:grid-cols-3">
          {work.map(({ label, description, count, href, link, Icon, tone }) => (
            <li key={href} className="min-w-0">
              <Link href={href} aria-label={`${link}: ${count.toLocaleString(locale)}`} className="group grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2.5 rounded-xl border border-border/60 bg-background p-2.5 transition-colors hover:border-primary/45 hover:bg-secondary/35 focus-visible:outline-2 focus-visible:outline-ring">
                <span aria-hidden="true" className={cn('grid size-8 place-items-center rounded-lg', count ? tone : 'bg-secondary text-muted-foreground')}>
                  <Icon size={16} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground group-hover:text-primary">{label}</span>
                  <span className="block text-xs leading-relaxed text-muted-foreground">{description}</span>
                </span>
                <strong aria-hidden="true" className="pt-0.5 text-lg leading-tight tabular-nums">{count.toLocaleString(locale)}</strong>
              </Link>
            </li>
          ))}
        </ul>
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

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
        <Card
          as="article"
          className="admin-kpi-card flex flex-col gap-1.5 border-t-[3px] border-t-status-warn p-3.5 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2.5">
            <span className="admin-kpi-label text-[13px] font-semibold text-muted-foreground">
              {t('kpiListingsPending')}
            </span>
            <span
              className="hidden size-8.5 shrink-0 sm:inline-flex items-center justify-center rounded-xl bg-status-warn-bg text-status-warn"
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
            className="mt-auto inline-flex min-h-11 items-center text-[13px] font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t('reviewQueueLink')}
          </Link>
        </Card>

        <Card
          as="article"
          className="admin-kpi-card flex flex-col gap-1.5 border-t-[3px] border-t-status-success p-3.5 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2.5">
            <span className="admin-kpi-label text-[13px] font-semibold text-muted-foreground">
              {t('kpiListingsActive')}
            </span>
            <span
              className="hidden size-8.5 shrink-0 sm:inline-flex items-center justify-center rounded-xl bg-status-success-bg text-status-success"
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
          className="admin-kpi-card flex flex-col gap-1.5 border-t-[3px] border-t-status-violet p-3.5 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2.5">
            <span className="admin-kpi-label text-[13px] font-semibold text-muted-foreground">
              {t('kpiSellersTotal')}
            </span>
            <span
              className="hidden size-8.5 shrink-0 sm:inline-flex items-center justify-center rounded-xl bg-status-violet-bg text-status-violet"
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
          className="admin-kpi-card flex flex-col gap-1.5 border-t-[3px] border-t-chart-2 p-3.5 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2.5">
            <span className="admin-kpi-label text-[13px] font-semibold text-muted-foreground">
              {analyticsT('views')}
            </span>
            <span
              className="hidden size-8.5 shrink-0 sm:inline-flex items-center justify-center rounded-xl bg-chart-2/12 text-chart-2"
              aria-hidden
            >
              <Eye size={16} />
            </span>
          </div>
          <strong className="text-[clamp(1.75rem,2.7vw,2.15rem)] font-bold leading-tight tracking-tight tabular-nums text-chart-2">
            {kpis.views_30d.toLocaleString(locale)}
          </strong>
          <span className="text-xs leading-snug text-muted-foreground">{t('kpiWindow30d')}</span>
        </Card>
      </div>
    </section>
  );
}

function DailyTrendChart({
  points,
  metric,
  label,
  rangeLabel,
  locale,
}: {
  points: readonly AdminDailyEngagementPoint[];
  metric: 'views' | 'contacts' | 'whatsapp_clicks';
  label: string;
  rangeLabel: string;
  locale: string;
}) {
  const values = points.map((point) => point[metric] ?? 0);
  const { scaleTop } = buildNiceScaleTicks(Math.max(0, ...values));
  const rtl = locale.startsWith('ar');
  const coordinates = values.map((value, index) => {
    const fraction = index / Math.max(values.length - 1, 1);
    return {
      x: 6 + 228 * (rtl ? 1 - fraction : fraction),
      y: 72 - (64 * value) / scaleTop,
    };
  });
  const graph = coordinates.map(({ x, y }) => `${x},${y}`).join(' ');
  const total = values.reduce((sum, value) => sum + value, 0);
  const tone = metric === 'views' ? 'text-chart-1' : metric === 'contacts' ? 'text-chart-2' : 'text-muted-foreground';
  const dates = [points.at(0), points.at(3), points.at(-1)];

  return (
    <figure className="m-0 min-w-0 rounded-2xl border border-border/60 bg-background px-3.5 py-3.5">
      <figcaption className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 xl:min-h-16 xl:flex-col xl:items-start xl:justify-start">
        <span className="inline-flex items-center gap-2 text-sm font-semibold">
          <span className={cn('size-2 rounded-full bg-current', tone)} aria-hidden="true" />
          {label}
        </span>
        <strong className="text-xl font-bold tabular-nums">{total.toLocaleString(locale)}</strong>
      </figcaption>
      <div data-engagement-series={metric} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2" aria-hidden="true">
        <div className="flex h-24 flex-col justify-between py-1.5 text-[11px] tabular-nums text-muted-foreground">
          <span>{formatAxisTick(scaleTop, locale)}</span>
          <span>{formatAxisTick(0, locale)}</span>
        </div>
        <svg viewBox="0 0 240 80" preserveAspectRatio="none" className={cn('block h-24 w-full overflow-visible', tone)}>
          {[8, 40, 72].map((y) => (
            <line key={y} x1="6" x2="234" y1={y} y2={y} className="stroke-border" vectorEffect="non-scaling-stroke" />
          ))}
          <polyline points={graph} fill="none" stroke="currentColor" strokeWidth="2.25"
            strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {coordinates.map(({ x, y }, index) => (
            <circle key={points[index].day} cx={x} cy={y} r="2.4" fill="currentColor" />
          ))}
        </svg>
        <div className="col-start-2 mt-1 flex justify-between gap-1 text-[11px] tabular-nums text-muted-foreground">
          {dates.map((point) => point && <span key={point.day}>{formatUtcDay(point.day, locale)}</span>)}
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{rangeLabel}</p>
    </figure>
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

  const hasButtonMetric = trends.period_7d.whatsapp_clicks !== undefined;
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
    ...(hasButtonMetric ? [{
      key: 'whatsapp_clicks',
      label: t('dailyLegendWhatsAppClicks'),
      d7: trends.period_7d.whatsapp_clicks ?? 0,
      d30: trends.period_30d.whatsapp_clicks ?? 0,
    }] : []),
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
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        <div className="min-w-0">
          <h3 className="mb-1 text-base font-bold text-foreground">{t('dailyEngagementTitle')}</h3>
          <p className="mb-3 text-xs leading-relaxed text-muted-foreground">{t('trendSeparateScales')}</p>
          {hasButtonMetric && (
            <p className="mb-3 max-w-prose text-xs leading-relaxed text-muted-foreground">
              {t('whatsappMetricHint')}
            </p>
          )}
          {!daily7d.hasActivity ? (
            <p className="rounded-xl bg-background p-4 text-sm text-muted-foreground">
              {t('dailyEngagementEmpty')}
            </p>
          ) : (
            <>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <DailyTrendChart points={daily7d.points} metric="views" label={t('dailyLegendViews')}
                  rangeLabel={t('dailySeriesWindow')} locale={locale} />
                <DailyTrendChart points={daily7d.points} metric="contacts" label={t('dailyLegendContacts')}
                  rangeLabel={t('dailySeriesWindow')} locale={locale} />
                {hasButtonMetric && (
                  <DailyTrendChart points={daily7d.points} metric="whatsapp_clicks" label={t('dailyLegendWhatsAppClicks')}
                    rangeLabel={t('dailySeriesWindow')} locale={locale} />
                )}
              </div>
              <details className="mt-3 min-w-0 rounded-xl border border-border/55 px-3">
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-primary">
                  {t('showDailyValues')}
                </summary>
                <Table className="mb-2 text-sm">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('trendDateCol')}</TableHead>
                      <TableHead className="text-end">{t('dailyLegendViews')}</TableHead>
                      <TableHead className="text-end whitespace-normal">{t('dailyLegendContacts')}</TableHead>
                      {hasButtonMetric && <TableHead className="text-end whitespace-normal">{t('dailyLegendWhatsAppClicks')}</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {daily7d.points.map((point) => (
                      <TableRow key={point.day}>
                        <th scope="row" className="px-2 py-2 text-start font-medium">{formatUtcDay(point.day, locale)}</th>
                        <TableCell className="text-end tabular-nums">{point.views.toLocaleString(locale)}</TableCell>
                        <TableCell className="text-end tabular-nums">{point.contacts.toLocaleString(locale)}</TableCell>
                        {hasButtonMetric && <TableCell className="text-end tabular-nums">{(point.whatsapp_clicks ?? 0).toLocaleString(locale)}</TableCell>}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </details>
            </>
          )}
        </div>

        <div className="min-w-0 border-t border-border/45 pt-4">
          <h3 className="mb-2.5 text-base font-bold text-foreground">{t('trendsComparisonTitle')}</h3>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="whitespace-normal">{t('trendMetricCol')}</TableHead>
                <TableHead className="whitespace-normal text-end">{t('trend7dCol')}</TableHead>
                <TableHead className="whitespace-normal text-end">{t('trend30dCol')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {trendRows.map((row) => (
                <TableRow key={row.key} className="hover:bg-transparent">
                  <th scope="row" className="px-2 py-2.5 text-start text-sm font-medium break-words text-foreground">
                    {row.label}
                  </th>
                  <TableCell className="text-end font-bold tabular-nums">{row.d7.toLocaleString(locale)}</TableCell>
                  <TableCell className="text-end tabular-nums">{row.d30.toLocaleString(locale)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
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
      dotClass: 'bg-primary',
    },
    {
      key: 'pending',
      label: t('kpiListingsPending'),
      value: kpis.listings_pending,
      dotClass: 'bg-chart-2',
    },
    {
      key: 'sold',
      label: t('kpiListingsSoldTraded'),
      value: soldOrTraded,
      dotClass: 'bg-chart-1',
    },
    {
      key: 'rejected',
      label: t('kpiListingsRejected'),
      value: kpis.listings_rejected,
      dotClass: 'bg-status-danger',
    },
    {
      key: 'other',
      label: t('inventoryOther'),
      value: Math.max(
        0,
        total - kpis.listings_active - kpis.listings_pending - soldOrTraded - kpis.listings_rejected,
      ),
      dotClass: 'bg-muted-foreground/45',
    },
  ];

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
        <div className="min-w-0">
          <div className="mb-4 flex items-baseline justify-between gap-2 rounded-xl bg-background px-3.5 py-2.5">
            <span className="text-sm font-semibold">{t('kpiListingsTotal')}</span>
            <strong className="text-2xl font-bold tabular-nums">{total.toLocaleString(locale)}</strong>
          </div>
          {total === 0 ? (
            <p className="text-sm text-muted-foreground">{t('emptyMix')}</p>
          ) : (
            <ul data-inventory-status-bars className="m-0 flex list-none flex-col gap-3 p-0">
              {segments.map((seg) => {
                const share = Math.min(1, seg.value / total);
                return (
                  <li key={seg.key} className="min-w-0">
                    <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                      <span className="min-w-0 font-medium">{seg.label}</span>
                      <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                        <strong>{seg.value.toLocaleString(locale)}</strong>
                        <small className="text-xs text-muted-foreground">
                          {share.toLocaleString(locale, { style: 'percent' })}
                        </small>
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-chart-track" aria-hidden="true">
                      <div className={cn('h-full rounded-full', seg.dotClass)} style={{ width: `${share * 100}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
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

          <details data-admin-extra-metrics className="rounded-xl border border-border/55 px-3">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-primary">{t('moreMetricsTitle')}</summary>
            <div className="grid grid-cols-1 gap-2.5 pb-3 sm:grid-cols-2">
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
          </details>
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
