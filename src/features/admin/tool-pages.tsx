import { ArrowRight, BadgeCheck, BarChart3, CircleHelp, ScrollText, Settings, Store, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { strictPositiveIntSchema } from '@/lib/validation/shared';
import { z } from 'zod';
import { cn } from '@/lib/utils';
import { formatUtcDay } from './format';
import { InventoryMixCard, MarketplaceTrendsSection, NeedsAttentionPanel, RecentActivitySection } from './overview-sections';
import { fetchAdminOverview, requireAdminAccess } from './server';
import { AdminShell } from './shell';
import { AdminPageHeader } from './workspace-ui';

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

export async function AdminAnalyticsPage({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations('admin');
  return <AdminToolPage section="analytics" locale={locale} read={async client => {
    const { overview } = await fetchAdminOverview(client);
    if (!overview) return <Alert role="alert" variant="destructive">{t('overview.overviewUnavailable')}</Alert>;
    const { period_30d: period } = overview.trends;
    const end = formatUtcDay(overview.window_end_utc, locale);
    const metrics = [
      { key: 'views', label: t('overview.dailyLegendViews'), value: period.views, hint: t('tools.analytics.viewsHint') },
      { key: 'clicks', label: t('overview.dailyLegendWhatsAppClicks'), value: period.whatsapp_clicks, hint: t('tools.analytics.clicksHint') },
      { key: 'redirects', label: t('overview.dailyLegendContacts'), value: period.contacts, hint: t('tools.analytics.redirectsHint') },
    ];
    return <>
      <section aria-labelledby="admin-analytics-summary">
        <h2 id="admin-analytics-summary" className="mb-2.5 text-base font-bold text-foreground">{t('tools.analytics.through', { date: end })}</h2>
        <dl className="m-0 grid grid-cols-2 gap-2.5 min-[480px]:grid-cols-3">
          {metrics.map(({ key, label, value, hint }) => (
            <div data-slot="card" className={cn("flex min-w-0 flex-col bg-card p-3.5 sm:p-4", key === "views" && "col-span-2 min-[480px]:col-span-1")} key={key}>
              <dt className="grow text-sm font-semibold text-muted-foreground">{label}</dt>
              <dd className="my-1.5 text-2xl font-bold tabular-nums text-foreground" data-admin-analytics-metric={key}>
                {value === undefined ? t('tools.notAvailable') : value.toLocaleString(locale)}
              </dd>
              <dd className="text-xs leading-relaxed text-muted-foreground">{hint}</dd>
            </div>
          ))}
        </dl>
      </section>
      <div className="grid items-start gap-[var(--admin-gap)] xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <MarketplaceTrendsSection trends={overview.trends} windowEndUtc={overview.window_end_utc} />
        <InventoryMixCard kpis={overview.kpis} />
      </div>
    </>;
  }} />;
}

const auditFilters = ['all', 'listing', 'profile'] as const;

export async function AdminAuditPage({ params, searchParams }: PageProps & {
  searchParams: Promise<{ target?: string | string[] }>;
}) {
  const [{ locale }, { target: raw }] = await Promise.all([params, searchParams]);
  const t = await getTranslations('admin');
  const filter = raw === 'listing' || raw === 'profile' ? raw : 'all';
  return <AdminToolPage section="audit" locale={locale} read={async client => {
    const { overview } = await fetchAdminOverview(client);
    if (!overview) return <Alert role="alert" variant="destructive">{t('overview.overviewUnavailable')}</Alert>;
    const items = filter === 'all' ? overview.recent_activity : overview.recent_activity.filter(item => item.target_type === filter);
    return <>
      <Card className="gap-2 p-3 sm:p-4">
        <nav aria-label={t('tools.audit.filterLabel')} className="flex flex-wrap gap-2">
          {auditFilters.map(value => <Link
            key={value}
            href={value === 'all' ? '/admin/audit' : `/admin/audit?target=${value}`}
            prefetch={false}
            aria-current={filter === value ? 'true' : undefined}
            className={buttonVariants({ variant: filter === value ? 'tonal' : 'outline', className: 'min-h-11' })}
          >{t(`tools.audit.filters.${value}`)}</Link>)}
        </nav>
      </Card>
      <RecentActivitySection items={items} linkTargets emptyText={filter === 'all' ? undefined : t('tools.audit.noMatches')} />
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
    return <Card as="section" aria-labelledby="admin-settings-allowance">
      <CardHeader>
        <div>
          <CardTitle id="admin-settings-allowance">{t('tools.settings.allowance')}</CardTitle>
          <CardDescription>{t('tools.settings.allowanceHint')}</CardDescription>
        </div>
        <Badge variant="outline">{t('tools.settings.readOnly')}</Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!result.success ? <Alert role="alert" variant="destructive">{t('unavailable')}</Alert> :
          <dl className="m-0 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {([
              ['individual', UserRound],
              ['business', Store],
            ] as const).map(([key, Icon]) => <div key={key} className="rounded-xl bg-background px-4 py-3">
              <dt className="flex items-center gap-2 text-sm font-semibold text-muted-foreground"><Icon size={16} aria-hidden />{t(`tools.settings.${key}`)}</dt>
              <dd data-admin-allowance={key} className="mt-1.5 text-2xl font-bold tabular-nums">{result.data.defaults[key].toLocaleString(locale)}</dd>
            </div>)}
          </dl>}
        <Link href="/admin/sellers" prefetch={false} className={buttonVariants({ variant: 'tonal', className: 'min-h-11 self-start' })}>{t('tools.settings.manage')}</Link>
      </CardContent>
    </Card>;
  }} />;
}

export async function AdminOperationsPage({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations('admin');
  const shortcuts = [
    { href: '/admin/analytics', id: 'analytics', Icon: BarChart3 },
    { href: '/admin/audit', id: 'audit', Icon: ScrollText },
    { href: '/admin/settings', id: 'settings', Icon: Settings },
  ] as const;
  return <AdminToolPage section="operations" locale={locale} read={async client => {
    const { overview } = await fetchAdminOverview(client);
    return <>
      {overview ? <NeedsAttentionPanel attention={overview.needs_attention} /> :
        <Alert role="alert" variant="destructive">{t('overview.overviewUnavailable')}</Alert>}
      <Card as="section" aria-labelledby="admin-ops-shortcuts">
        <CardHeader><CardTitle id="admin-ops-shortcuts">{t('tools.operations.shortcutTitle')}</CardTitle></CardHeader>
        <CardContent>
          <ul className="m-0 grid list-none gap-2.5 p-0 min-[820px]:grid-cols-3">
            {shortcuts.map(({ href, id, Icon }) => <li key={id} className="min-w-0">
              <Link href={href} prefetch={false} className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-border/60 bg-background p-3 hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-ring">
                <Icon size={17} className="text-primary" aria-hidden />
                <span className="text-sm font-semibold">{t(`nav.${id}`)}</span>
                <ArrowRight size={16} className="text-muted-foreground rtl:rotate-180" aria-hidden />
              </Link>
            </li>)}
          </ul>
        </CardContent>
      </Card>
      <Card as="section" aria-labelledby="admin-ops-session">
        <CardContent className="flex items-start gap-3 p-4 sm:p-5">
          <BadgeCheck size={23} className="shrink-0 text-status-success" aria-hidden />
          <div className="min-w-0">
            <CardTitle id="admin-ops-session">{t('tools.operations.sessionTitle')}</CardTitle>
            <CardDescription className="mt-1">{t('tools.operations.sessionHint')}</CardDescription>
          </div>
        </CardContent>
      </Card>
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <CircleHelp size={15} className="shrink-0" aria-hidden />{t('tools.operations.scope')}
      </p>
    </>;
  }} />;
}
