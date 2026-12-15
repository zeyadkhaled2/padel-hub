import { Suspense } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Search, SlidersHorizontal } from 'lucide-react';
import styles from './queue.module.css';
import { getTranslations } from 'next-intl/server';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Link } from '@/i18n/navigation';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  EGYPT_GOVERNORATES,
  MAX_PAGE,
  PAGE_SIZE,
} from '@/lib/domain/equipment';
import { cn } from '@/lib/utils';
import { formatCairoDate } from './format';
import { AdminShell } from './shell';
import { requireAdminAccess } from './server';
import {
  parseSellersQuery,
  SELLER_SORTS,
  SELLER_VISIBILITIES,
  sellersHref,
  sellerInventoryPageSchema,
  type SellerQueryParams,
} from './sellers';

function sellerStatusVariant(status: string) {
  if (status === 'active') return 'success';
  if (status === 'hidden') return 'warning';
  return 'destructive';
}

export async function AdminSellersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SellerQueryParams>;
}) {
  const { locale } = await params;
  const raw = await searchParams;
  const gate = await requireAdminAccess(locale, { requireMfa: true });
  const admin = await getTranslations('admin');

  if (gate.status !== 'ok') {
    return (
      <AdminShell compactQueue active="sellers">
        <Alert role="alert" variant="destructive">
          {admin('unavailable')}
        </Alert>
      </AdminShell>
    );
  }

  return (
    <AdminShell compactQueue active="sellers">
      <Suspense
        fallback={
          <div className="flex w-full flex-col gap-5" aria-busy="true">
            <p role="status" className="text-sm text-muted-foreground">{admin('overview.loading')}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="h-24 rounded-2xl bg-card shadow-[0_2px_10px_rgba(20,35,75,0.04)] dark:shadow-none motion-safe:animate-pulse" />
              ))}
            </div>
            <div className="h-24 rounded-[20px] bg-card shadow-[0_2px_14px_rgba(20,35,75,0.045)] dark:shadow-none motion-safe:animate-pulse" aria-hidden="true" />
            <div className="h-80 rounded-[20px] bg-card shadow-[0_2px_14px_rgba(20,35,75,0.045)] dark:shadow-none motion-safe:animate-pulse" aria-hidden="true" />
          </div>
        }
      >
        <AdminSellersContent locale={locale} raw={raw} client={gate.client} />
      </Suspense>
    </AdminShell>
  );
}

async function AdminSellersContent({
  locale,
  raw,
  client,
}: {
  locale: string;
  raw: SellerQueryParams;
  client: SupabaseClient;
}) {
  const t = await getTranslations('admin.sellers');
  const a = await getTranslations('admin');
  const inv = await getTranslations('admin.inventory');
  const p = await getTranslations('account');

  const parsed = parseSellersQuery(raw);
  if (!parsed.success) {
    return (
      <>
        <header>
          <h1 className="text-[clamp(1.75rem,3vw,2.2rem)] font-bold tracking-tight">{t('title')}</h1>
        </header>
        <Card className="flex flex-col gap-3 p-6">
          <Alert role="alert" variant="destructive">
            {t('invalidFilters')}
          </Alert>
          <Link href="/admin/sellers" className="inline-flex min-h-9 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline">
            {t('clearFilters')}
          </Link>
        </Card>
      </>
    );
  }

  const query = parsed.data;
  const result = await client.rpc('admin_seller_inventory', {
    p_query: query.q,
    p_account_type: query.account,
    p_account_status: query.status,
    p_governorate: query.governorate,
    p_visibility: query.visibility,
    p_sort: query.sort,
    p_page: query.page,
  });
  const validated = result.error ? null : sellerInventoryPageSchema.safeParse(result.data);
  const data = validated?.success ? validated.data : null;

  const formatDate = (value: string) => formatCairoDate(value, locale) ?? value;

  const returnToHref = sellersHref(query);
  const currentTotal = data?.counts.total ?? 0;
  const filterCount = [query.account, query.governorate, query.visibility, query.status].filter(Boolean).length;

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="mb-1.5 text-[clamp(1.75rem,3vw,2.2rem)] font-bold tracking-tight">{t('title')}</h1>
          <p className="text-sm text-muted-foreground">{t('description')}</p>
        </div>
        {data && <Badge variant="outline" className="tabular-nums" title={t('profileCountCaveat')}>{t('counts.total')} · {data.counts.total.toLocaleString(locale)}</Badge>}
      </header>

      <Card className={styles.toolbar}>
        <form action={`/${locale}/admin/sellers`} method="get" className={styles.filters}>
          <div className={styles.searchRow}>
            <Input name="q" type="search" defaultValue={query.q} maxLength={120} aria-label={t('searchLabel')} placeholder={t('searchPlaceholder')} />
            <Button type="submit" aria-label={t('searchLabel')} title={t('searchLabel')} size="icon"><Search aria-hidden /></Button>
          </div>
          <details className={styles.disclosure} open={Boolean(query.account || query.governorate || query.visibility || query.sort !== 'newest') || undefined}>
            <summary className={buttonVariants({ variant: 'outline', className: styles.filterToggle })}>
              <SlidersHorizontal aria-hidden />
              {a('queueControls.filters')}
              {filterCount > 0 && <span className="tabular-nums">{filterCount}</span>}
            </summary>
            <div className={styles.fields}>
              <label className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-muted-foreground">
                {t('accountTypeFilter')}
                <NativeSelect name="account" defaultValue={query.account}>
                  <option value="">{inv('all')}</option>
                  {ACCOUNT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {p(type)}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <label className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-muted-foreground">
                {t('statusFilter')}
                <NativeSelect name="status" defaultValue={query.status}>
                  <option value="">{inv('all')}</option>
                  {ACCOUNT_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {inv(`accounts.${status}`)}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <label className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-muted-foreground">
                {t('governorateFilter')}
                <NativeSelect name="governorate" defaultValue={query.governorate}>
                  <option value="">{inv('all')}</option>
                  {EGYPT_GOVERNORATES.map((gov) => (
                    <option key={gov} value={gov}>
                      {p(`governorates.${gov}`)}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <label className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-muted-foreground">
                {t('visibilityFilter')}
                <NativeSelect name="visibility" defaultValue={query.visibility}>
                  <option value="">{inv('all')}</option>
                  {SELLER_VISIBILITIES.map((vis) => (
                    <option key={vis} value={vis}>
                      {t(`visibilityOptions.${vis}`)}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <label className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-muted-foreground">
                {t('sortLabel')}
                <NativeSelect name="sort" defaultValue={query.sort}>
                  {SELLER_SORTS.map((sort) => (
                    <option key={sort} value={sort}>
                      {t(`sorts.${sort}`)}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <div className="flex flex-wrap items-end gap-2.5">
                <Button type="submit">{inv('apply')}</Button>
                <Link href="/admin/sellers" className={buttonVariants({ variant: 'outline' })}>{t('clearFilters')}</Link>
              </div>
            </div>
          </details>
        </form>
      </Card>

      {data && (
        <nav className={styles.chips} aria-label={t('summaryHeading')}>
          {(['', 'active', 'hidden', 'suspended'] as const).map(status => (
            <Link
              key={status}
              href={sellersHref({ ...query, status }, 1)}
              aria-current={query.status === status ? 'page' : undefined}
              className={styles.chip}
            >
              {status ? t(`counts.${status}`) : inv('all')}
              {status && <strong>{data.counts[status].toLocaleString(locale)}</strong>}
            </Link>
          ))}
        </nav>
      )}

      {!data ? (
        <Alert role="alert" variant="destructive">
          {a('unavailable')}
        </Alert>
      ) : (
        <Card as="section" className={styles.results}>
          <p className={styles.resultSummary}>
            {t('resultsSummary', {
              count: data.total.toLocaleString(locale),
              page: query.page.toLocaleString(locale),
            })}
          </p>

          {data.items.length === 0 ? (
            <div className="rounded-xl bg-background p-4 text-sm text-muted-foreground">
              <p>{currentTotal > 0 ? t('noResults') : t('empty')}</p>
              {currentTotal > 0 && (
                <Link href="/admin/sellers" className="mt-2 inline-flex min-h-9 items-center font-semibold text-primary underline-offset-4 hover:underline">
                  {t('clearFilters')}
                </Link>
              )}
            </div>
          ) : (
            <Table className={cn('sellers-table', styles.table, styles.sellers)}>
              <TableCaption className="sr-only">{t('title')}</TableCaption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-[27%]">{t('columns.seller')}</TableHead>
                  <TableHead>{t('columns.account')}</TableHead>
                  <TableHead>{t('columns.visibility')}</TableHead>
                  <TableHead>{t('columns.capacity')}</TableHead>
                  <TableHead>{t('columns.created')}</TableHead>
                  <TableHead>{t('columns.action')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((seller) => {
                  const used = seller.active_listings + seller.pending_listings;
                  const usagePct =
                    seller.effective_listing_limit > 0
                      ? Math.min(100, Math.round((used / seller.effective_listing_limit) * 100))
                      : used > 0
                        ? 100
                        : 0;
                  const meterTone =
                    used > seller.effective_listing_limit || usagePct >= 100
                      ? 'bg-status-danger'
                      : usagePct >= 75
                        ? 'bg-status-warn'
                        : 'bg-status-success';
                  const detailHref = `/admin/sellers/${seller.public_id}?returnTo=${encodeURIComponent(returnToHref)}`;
                  return (
                    <TableRow key={seller.public_id}>
                      <TableCell>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <strong className="font-semibold text-foreground">
                            <bdi>{seller.display_name}</bdi>
                          </strong>
                          <small className="text-xs text-muted-foreground">
                            <bdi dir="ltr">@{seller.username}</bdi> · {p(`governorates.${seller.governorate_slug}`)}
                          </small>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={sellerStatusVariant(seller.account_status)}>
                          {inv(`accounts.${seller.account_status}`)}
                        </Badge>
                        <small className="mt-1.5 hidden min-[1001px]:block">
                          <Badge
                            variant={seller.account_type === 'business' ? 'violet' : 'info'}
                            className="rounded-md px-2 py-0.5 text-[11px]"
                          >
                            {p(seller.account_type)}
                          </Badge>
                        </small>
                      </TableCell>
                      <TableCell>
                        <Badge variant={seller.public_profile_visible ? 'success' : 'secondary'}>
                          {seller.is_public ? t('visibilityOptions.public') : t('visibilityOptions.private')}
                        </Badge>
                        {seller.is_public && !seller.public_profile_visible && (
                          <small className="mt-1 block text-xs font-semibold text-status-warn">{t('visibilityBlockedByStatus')}</small>
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        <div className="flex flex-col gap-0.5">
                          <span className="hidden min-[1001px]:inline">
                            {t('rowUsageSummary', {
                              active: seller.active_listings.toLocaleString(locale),
                              pending: seller.pending_listings.toLocaleString(locale),
                            })}
                          </span>
                          <div className="my-1 h-1.5 w-full max-w-[140px] overflow-hidden rounded-full bg-chart-track" aria-hidden="true">
                            <span
                              className={cn('block h-full rounded-full', meterTone)}
                              style={{ width: `${usagePct}%` }}
                            />
                          </div>
                          <small className="text-xs font-semibold text-foreground">
                            {t('rowAllowanceSummary', {
                              used: used.toLocaleString(locale),
                              limit: seller.effective_listing_limit.toLocaleString(locale),
                            })}
                            {seller.listing_limit_override !== null
                              ? ` · ${t('customOverrideTag')}`
                              : ''}
                          </small>
                        </div>
                      </TableCell>
                      <TableCell className="tabular-nums">
                        <time dateTime={seller.created_at}>{formatDate(seller.created_at)}</time>
                      </TableCell>
                      <TableCell>
                        <Link
                          prefetch={false}
                          className={buttonVariants({ variant: 'outline', size: 'sm', className: styles.rowAction })}
                          href={detailHref}
                        >
                          {t('inspectSeller')}
                        </Link>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}

          {(query.page > 1 || (query.page < MAX_PAGE && query.page * PAGE_SIZE < data.total)) && (
            <nav className="mt-2 flex flex-wrap gap-2.5" aria-label={t('pages')}>
              {query.page > 1 && (
                <Link className={buttonVariants({ variant: 'outline', size: 'sm' })} href={sellersHref(query, query.page - 1)}>
                  {a('previous')}
                </Link>
              )}
              {query.page < MAX_PAGE && query.page * PAGE_SIZE < data.total && (
                <Link className={buttonVariants({ variant: 'outline', size: 'sm' })} href={sellersHref(query, query.page + 1)}>
                  {a('next')}
                </Link>
              )}
            </nav>
          )}
        </Card>
      )}
    </>
  );
}
