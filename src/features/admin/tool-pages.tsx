import { BadgeCheck, Store, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { IosInterestAdminCard } from '@/features/ios-interest/admin-card';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { strictPositiveIntSchema } from '@/lib/validation/shared';
import { z } from 'zod';
import { cn } from '@/lib/utils';
import { FeaturedControl } from './featured';
import { formatUtcDay } from './format';
import { InventoryMixCard, MarketplaceTrendsSection, NeedsAttentionPanel, RecentActivitySection } from './overview-sections';
import { fetchAdminAnalytics, fetchAdminAudit, fetchAdminOperations, requireAdminAccess } from './server';
import { auditFilters, auditPageHref, parseAuditCursor, parseAuditFilter } from './audit-pagination';
import { AdminShell } from './shell';
import { AdminPageHeader } from './workspace-ui';
import { AdminGrowthIntelligence } from './growth-intelligence';

type PageProps = { params: Promise<{ locale: string }> };
type Tool = 'analytics' | 'audit' | 'settings' | 'operations';
type AdminClient = Extract<Awaited<ReturnType<typeof requireAdminAccess>>, { status: 'ok' }>['client'];

async function AdminToolPage({ section, locale, read }: {
  section: Tool;
  locale: string;
  read: (client: AdminClient) => ReactNode | Promise<ReactNode>;
}) {
  const gate = await requireAdminAccess(locale, { requireMfa: true });
  const t = await getTranslations('admin');
  return (
    <AdminShell active={section}>
      <AdminPageHeader section={section} title={t(`nav.${section}`)} description={t(`tools.${section}.description`)} />
      {gate.status === 'ok' ? await read(gate.client) : <Alert role="alert" variant="destructive">{t('unavailable')}</Alert>}
    </AdminShell>
  );
}

export async function AdminAnalyticsPage({ params, searchParams }: PageProps & {
  searchParams: Promise<{ growthCategory?: string | string[] }>;
}) {
  const [{ locale }, { growthCategory }] = await Promise.all([params, searchParams]);
  const t = await getTranslations('admin');
  return <AdminToolPage section="analytics" locale={locale} read={async client => {
    const overview = await fetchAdminAnalytics(client);
    if (!overview) return <>
      <Alert role="alert" variant="destructive">{t('overview.overviewUnavailable')}</Alert>
      <IosInterestAdminCard locale={locale} />
    </>;
    const { period_30d: period } = overview.trends;
    const end = formatUtcDay(overview.window_end_utc, locale);
    const metrics = [
      { key: 'views', label: t('overview.dailyLegendViews'), value: period.views },
      { key: 'clicks', label: t('overview.dailyLegendWhatsAppClicks'), value: period.whatsapp_clicks },
      { key: 'redirects', label: t('overview.dailyLegendContacts'), value: period.contacts },
    ];
    return <>
      <section aria-labelledby="admin-analytics-summary">
        <h2 id="admin-analytics-summary" className="mb-2.5 text-base font-bold text-foreground">{t('tools.analytics.through', { date: end })}</h2>
        <dl className="m-0 grid grid-cols-2 gap-2.5 min-[480px]:grid-cols-3">
          {metrics.map(({ key, label, value }) => (
            <div data-slot="card" className={cn("flex min-w-0 flex-col bg-card p-3.5 sm:p-4", key === "views" && "col-span-2 min-[480px]:col-span-1")} key={key}>
              <dt className="grow text-sm font-semibold text-muted-foreground">{label}</dt>
              <dd className="my-1.5 text-2xl font-bold tabular-nums text-foreground" data-admin-analytics-metric={key}>
                {value === undefined ? t('tools.notAvailable') : value.toLocaleString(locale)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <AdminGrowthIntelligence client={client} locale={locale} category={growthCategory} />
      <IosInterestAdminCard locale={locale} />
      <div className="grid items-start gap-[var(--admin-gap)]">
        <MarketplaceTrendsSection trends={overview.trends} windowEndUtc={overview.window_end_utc} />
        <InventoryMixCard kpis={overview.kpis} />
      </div>
    </>;
  }} />;
}

export async function AdminAuditPage({ params, searchParams }: PageProps & {
  searchParams: Promise<{ target?: string | string[]; before?: string | string[]; id?: string | string[] }>;
}) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const t = await getTranslations('admin');
  const filter = parseAuditFilter(query.target);
  const cursor = parseAuditCursor(query.before, query.id);
  return <AdminToolPage section="audit" locale={locale} read={async client => {
    const page = await fetchAdminAudit(client, filter, cursor);
    if (!page) return <Alert role="alert" variant="destructive">{t('overview.overviewUnavailable')}</Alert>;
    const lastItem = page.items.at(-1);
    const next = page.hasMore && lastItem ? parseAuditCursor(lastItem.created_at, String(lastItem.id)) : null;
    return <>
      <RecentActivitySection items={page.items} linkTargets emptyText={filter === 'all' ? undefined : t('tools.audit.noMatches')} controls={
        <nav aria-label={t('tools.audit.filterLabel')} className="mb-4 flex flex-wrap gap-1.5 border-b border-border/50 pb-3">
          {auditFilters.map(value => <Link
            key={value}
            href={auditPageHref(value)}
            prefetch={false}
            aria-current={filter === value ? 'true' : undefined}
            className={buttonVariants({ variant: filter === value ? 'tonal' : 'outline', className: 'min-h-11' })}
          >{t(`tools.audit.filters.${value}`)}</Link>)}
        </nav>
      } />
      {(cursor || next) && <nav aria-label={t('tools.audit.paginationLabel')} className="flex flex-wrap justify-end gap-2">
        {cursor && <Link href={auditPageHref(filter)} prefetch={false} className={buttonVariants({ variant: 'outline', className: 'min-h-11' })}>{t('tools.audit.newest')}</Link>}
        {next && <Link href={auditPageHref(filter, next)} prefetch={false} className={buttonVariants({ variant: 'tonal', className: 'min-h-11' })}>{t('tools.audit.older')}</Link>}
      </nav>}
    </>;
  }} />;
}

const allowanceDefaults = z.object({
  defaults: z.object({ individual: strictPositiveIntSchema, business: strictPositiveIntSchema }),
});

export async function AdminSettingsPage({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations('admin');
  return <AdminToolPage section="settings" locale={locale} read={async client => {
    const { data, error } = await client.rpc('admin_seller_inventory', { p_page: 1 });
    const result = allowanceDefaults.safeParse(error ? null : data);
    return <><FeaturedControl client={client} locale={locale} />
    <Card as="section" aria-labelledby="admin-settings-allowance">
      <CardHeader>
        <div>
          <CardTitle id="admin-settings-allowance">{t('tools.settings.allowance')}</CardTitle>
          <CardDescription>{t('tools.settings.allowanceHint')}</CardDescription>
        </div>
        <Badge variant="outline">{t('tools.settings.readOnly')}</Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!result.success ? <Alert role="alert" variant="destructive">{t('unavailable')}</Alert> :
          <dl className="m-0 divide-y divide-border/50">
            {([
              ['individual', UserRound],
              ['business', Store],
            ] as const).map(([key, Icon]) => <div key={key} className="flex items-center justify-between gap-4 py-3">
              <dt className="flex items-center gap-2 text-sm font-semibold text-muted-foreground"><Icon size={16} aria-hidden />{t(`tools.settings.${key}`)}</dt>
              <dd data-admin-allowance={key} className="m-0 text-2xl font-bold tabular-nums">{result.data.defaults[key].toLocaleString(locale)}</dd>
            </div>)}
          </dl>}
        <Link href="/admin/sellers" prefetch={false} className={buttonVariants({ variant: 'tonal', className: 'min-h-11 self-start' })}>{t('tools.settings.manage')}</Link>
      </CardContent>
    </Card></>;
  }} />;
}

export async function AdminOperationsPage({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations('admin');
  return <AdminToolPage section="operations" locale={locale} read={async client => {
    const attention = await fetchAdminOperations(client);
    return <>
      {attention ? <NeedsAttentionPanel attention={attention} /> :
        <Alert role="alert" variant="destructive">{t('overview.overviewUnavailable')}</Alert>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-sm">
        <span className="inline-flex items-center gap-2 font-semibold">
          <BadgeCheck size={18} className="text-status-success" aria-hidden />
          {t('tools.operations.sessionTitle')}
        </span>
        <span className="text-muted-foreground">{t('tools.operations.scope')}</span>
      </div>
    </>;
  }} />;
}
