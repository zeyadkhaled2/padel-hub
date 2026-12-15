import { Suspense } from 'react';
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
import { ACCOUNT_TYPES, EGYPT_GOVERNORATES, EQUIPMENT_CATEGORIES, LISTING_STATUSES, MAX_PAGE, PAGE_SIZE } from '@/lib/domain/equipment';
import { cn } from '@/lib/utils';
import { formatCairoTimestamp } from './format';
import { AdminShell } from './shell';
import { AdminPhotoPreview } from './photo-preview';
import { requireAdminAccess } from './server';
import { INVENTORY_SORTS, inventoryHref, inventoryPageSchema, parseInventoryQuery, type InventoryParams } from './inventory';

function statusBadgeVariant(status: string) {
  if (status === 'active') return 'success';
  if (status === 'pending') return 'warning';
  if (status === 'rejected' || status === 'removed') return 'destructive';
  if (status === 'sold' || status === 'traded') return 'violet';
  if (status === 'reserved') return 'info';
  return 'secondary';
}

export async function AdminInventoryPage({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<InventoryParams>;
}) {
  const { locale } = await params;
  const raw = await searchParams;
  const gate = await requireAdminAccess(locale, { requireMfa: true });
  const admin = await getTranslations('admin');
  if (gate.status !== 'ok') {
    return (
      <AdminShell compactQueue active="listings">
        <Alert role="alert" variant="destructive">{admin('unavailable')}</Alert>
      </AdminShell>
    );
  }
  const t = await getTranslations('admin.inventory');
  const parsed = parseInventoryQuery(raw);
  if (!parsed.success) {
    return (
      <AdminShell compactQueue active="listings">
        <Card className="flex flex-col gap-3 p-6">
          <Alert role="alert" variant="destructive">{t('invalid')}</Alert>
          <Link href="/admin/listings" className="inline-flex min-h-9 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline">{t('clear')}</Link>
        </Card>
      </AdminShell>
    );
  }
  const query = parsed.data;
  const inventoryPromise: Promise<InventoryData> = (async () => {
    const result = await gate.client.rpc('admin_listing_inventory', {
      p_query: query.q, p_status: query.status, p_category: query.category,
      p_account_type: query.account, p_governorate: query.governorate, p_sort: query.sort, p_page: query.page,
      p_seller_public_id: query.seller || null,
    });
    const data = result.error ? null : inventoryPageSchema.safeParse(result.data);
    return data?.success ? data.data : null;
  })();
  const pendingCountPromise = inventoryPromise.then((inv) => inv?.counts?.pending ?? 0);

  return (
    <AdminShell compactQueue active="listings" pendingCount={pendingCountPromise}>
      <Suspense
        fallback={
          <div className="flex w-full flex-col gap-5" aria-busy="true">
            <p role="status" className="text-sm text-muted-foreground">{admin('overview.loading')}</p>
            <div className="flex flex-wrap gap-2.5" aria-hidden="true">
              {Array.from({ length: 5 }, (_, index) => (
                <div key={index} className="h-10 w-24 rounded-full bg-card shadow-[0_2px_10px_rgba(20,35,75,0.04)] dark:shadow-none motion-safe:animate-pulse" />
              ))}
            </div>
            <div className="h-24 rounded-[20px] bg-card shadow-[0_2px_14px_rgba(20,35,75,0.045)] dark:shadow-none motion-safe:animate-pulse" aria-hidden="true" />
            <div className="h-80 rounded-[20px] bg-card shadow-[0_2px_14px_rgba(20,35,75,0.045)] dark:shadow-none motion-safe:animate-pulse" aria-hidden="true" />
          </div>
        }
      >
        <AdminInventoryContent locale={locale} raw={raw} query={query} inventoryPromise={inventoryPromise} />
      </Suspense>
    </AdminShell>
  );
}

type InventoryData = Extract<ReturnType<typeof inventoryPageSchema.safeParse>, { success: true }>['data'] | null;
type InventoryQuery = Extract<ReturnType<typeof parseInventoryQuery>, { success: true }>['data'];

async function AdminInventoryContent({
  locale,
  raw,
  query,
  inventoryPromise,
}: {
  locale: string;
  raw: InventoryParams;
  query: InventoryQuery;
  inventoryPromise: Promise<InventoryData>;
}) {
  const t = await getTranslations('admin.inventory');
  const a = await getTranslations('admin');
  const e = await getTranslations('listingEditor');
  const p = await getTranslations('account');
  const photos = await getTranslations('photos');
  const inventory = await inventoryPromise;
  const statusLabel = (status: string) => status === 'active' ? t('active') : e(status);
  const date = (value: string) => formatCairoTimestamp(value, locale) ?? value;
  const filterCount = [query.status, query.category, query.account, query.governorate].filter(Boolean).length;
  const fields = [
    { name: 'status', values: LISTING_STATUSES, label: statusLabel },
    { name: 'category', values: EQUIPMENT_CATEGORIES, label: (v: string) => photos(v) },
    { name: 'account', values: ACCOUNT_TYPES, label: (v: string) => p(v) },
    { name: 'governorate', values: EGYPT_GOVERNORATES, label: (v: string) => p(`governorates.${v}`) },
  ] as const;

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="mb-1.5 text-[clamp(1.75rem,3vw,2.2rem)] font-bold tracking-tight">{t('title')}</h1>
          <p className="text-sm text-muted-foreground">{t('description')}</p>
        </div>
        {inventory && <Badge variant="outline" className="tabular-nums">{inventory.total.toLocaleString(locale)} · {a('queueControls.adTotal')}</Badge>}
      </header>

      {raw.done === '1' && <Alert role="status" variant="success">{a('saved')}</Alert>}

      {query.seller && (
        <Alert variant="info" className="flex-wrap items-center justify-between">
          <span>
            {inventory?.filtered_seller
              ? t('filteredSeller', { name: inventory.filtered_seller.display_name, username: inventory.filtered_seller.username })
              : t('filteredSellerId', { id: query.seller })}
          </span>
          <span className="flex flex-wrap gap-3.5">
            <Link href={`/admin/sellers/${query.seller}`} className="text-link">{t('openSellerDetails')}</Link>
            <Link href={inventoryHref({ ...query, seller: '' }, 1)} className="text-link">{t('clearSellerFilter')}</Link>
          </span>
        </Alert>
      )}

      <Card className={styles.toolbar}>
        <form action={`/${locale}/admin/listings`} method="get" className={styles.filters}>
          {query.seller && <input type="hidden" name="seller" value={query.seller} />}
          <div className={styles.searchRow}>
            <Input name="q" defaultValue={query.q} maxLength={120} type="search" aria-label={t('search')} placeholder={t('searchHint')} />
            <Button type="submit" aria-label={t('search')} title={t('search')} size="icon"><Search aria-hidden /></Button>
          </div>
          <details className={styles.disclosure} open={Boolean(query.category || query.account || query.governorate || query.sort !== 'created') || undefined}>
            <summary className={buttonVariants({ variant: 'outline', className: styles.filterToggle })}>
              <SlidersHorizontal aria-hidden />
              {a('queueControls.filters')}
              {filterCount > 0 && <span className="tabular-nums">{filterCount}</span>}
            </summary>
            <div className={styles.fields}>
              {fields.map(field => (
                <label key={field.name} className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-muted-foreground">
                  {t(field.name)}
                  <NativeSelect name={field.name} defaultValue={query[field.name]}>
                    <option value="">{t('all')}</option>
                    {field.values.map(value => <option key={value} value={value}>{field.label(value)}</option>)}
                  </NativeSelect>
                </label>
              ))}
              <label className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-muted-foreground">
                {t('sort')}
                <NativeSelect name="sort" defaultValue={query.sort}>
                  {INVENTORY_SORTS.map(sort => <option key={sort} value={sort}>{t(`sorts.${sort}`)}</option>)}
                </NativeSelect>
              </label>
              <div className="flex flex-wrap items-end gap-2.5">
                <Button type="submit">{t('apply')}</Button>
                <Link href={inventoryHref({ ...query, q: '', status: '', category: '', account: '', governorate: '', sort: 'created' }, 1)} className={buttonVariants({ variant: 'outline' })}>{t('clear')}</Link>
              </div>
            </div>
          </details>
        </form>
      </Card>

      {inventory && (
        <nav className={styles.chips} aria-label={t('counts')}>
          {(['', 'pending', 'active', 'draft', 'sold'] as const).map(status => {
            const isCurrent = query.status === status;
            return (
              <Link
                key={status}
                href={inventoryHref({ ...query, status }, 1)}
                aria-current={isCurrent ? 'page' : undefined}
                className={styles.chip}
              >
                <span>{status ? statusLabel(status) : t('all')}</span>
                {status && <strong>{(inventory.counts?.[status] ?? 0).toLocaleString(locale)}</strong>}
              </Link>
            );
          })}
        </nav>
      )}

      {!inventory ? (
        <Alert role="alert" variant="destructive">{a('unavailable')}</Alert>
      ) : (
        <Card as="section" className={styles.results}>
          <p className={styles.resultSummary}>
            {t('results', { count: inventory.total, page: query.page })}
          </p>
          {inventory.items.length === 0 ? (
            <div className="rounded-xl bg-background p-4 text-sm text-muted-foreground">
              <p>{Object.values(inventory.counts ?? {}).some(Boolean) ? t('noResults') : t('empty')}</p>
              <Link href="/admin/listings" className="mt-2 inline-flex min-h-9 items-center font-semibold text-primary underline-offset-4 hover:underline">{t('clear')}</Link>
            </div>
          ) : (
            <Table className={cn('inventory-table', styles.table, styles.listings)}>
              <TableCaption className="sr-only">{t('title')}</TableCaption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {['listing', 'seller', 'price', 'status', 'dates', 'action'].map((key, idx) => (
                    <TableHead
                      key={key}
                      className={cn(idx === 0 && 'w-[27%]', idx === 3 && 'w-[16%]')}
                    >
                      {t(key)}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {inventory.items.map(item => (
                  <TableRow
                    key={item.id}
                  >
                    <TableCell>
                      <div className="flex items-start gap-2.5">
                        {item.cover_media_id ? (
                          <AdminPhotoPreview thumbnail fallback={t('noPhoto')} src={`/api/admin/listings/${item.id}/photos/${item.cover_media_id}?variant=thumb`} alt="" />
                        ) : (
                          <span className="w-[60px] shrink-0 rounded-[10px] bg-secondary p-1.5 text-center text-[11px] text-muted-foreground">
                            {t('noPhoto')}
                          </span>
                        )}
                        <div className="min-w-0">
                          <bdi className="font-medium text-foreground">{item.title || a('overview.untitledListing')}</bdi>
                          <small className="mt-1 block">
                            <Badge variant="info" className="rounded-md px-2 py-0.5 text-[11px]">
                              {photos(item.category)}
                            </Badge>
                          </small>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      {item.seller_public_id ? (
                        <Link href={`/admin/sellers/${item.seller_public_id}`} className="text-link">
                          <bdi>{item.display_name || t('unknownSeller')}</bdi>
                        </Link>
                      ) : (
                        <bdi>{item.display_name || t('unknownSeller')}</bdi>
                      )}
                      {item.username && <small className="mt-1 block text-xs text-muted-foreground"><bdi dir="ltr">@{item.username}</bdi></small>}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'font-semibold tabular-nums',
                        item.price_egp === null && item.offer_type === 'swap'
                          ? 'text-status-violet'
                          : 'text-foreground',
                      )}
                    >
                      {item.price_egp === null
                        ? (item.offer_type === 'swap' ? e('swap') : '—')
                        : new Intl.NumberFormat(locale, { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 }).format(item.price_egp)}
                      {item.offer_type === 'both' && <small className="mt-1 block text-xs font-normal text-muted-foreground">{e('both')}</small>}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusBadgeVariant(item.status)} className="sm:whitespace-nowrap">
                        {statusLabel(item.status)}
                      </Badge>
                      <small
                        className={cn(
                          'mt-1 block text-xs font-semibold',
                          item.public_visible ? 'text-status-success' : 'text-muted-foreground',
                        )}
                      >
                        {t(item.public_visible ? 'visible' : 'private')}
                      </small>
                    </TableCell>
                    <TableCell>
                      <small className="hidden text-xs text-muted-foreground min-[1001px]:block">
                        {t(item.submitted_at ? 'submitted' : 'created')}: <time dateTime={item.submitted_at || item.created_at}>{date(item.submitted_at || item.created_at)}</time>
                      </small>
                      <small className="mt-1 block text-xs text-muted-foreground">
                        {t('updated')}: <time dateTime={item.updated_at}>{date(item.updated_at)}</time>
                      </small>
                    </TableCell>
                    <TableCell>
                      <Link
                        prefetch={false}
                        className={cn(
                          buttonVariants({ variant: item.status === 'pending' ? 'tonal' : 'outline', size: 'sm' }),
                          styles.rowAction,
                        )}
                        href={`/admin/listings/${item.id}?returnTo=${encodeURIComponent(inventoryHref(query))}`}
                      >
                        {item.status === 'pending' ? a('review') : t('inspect')}
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {(query.page > 1 || (query.page < MAX_PAGE && query.page * PAGE_SIZE < inventory.total)) && (
            <nav className={styles.pagination} aria-label={t('pages')}>
              {query.page > 1 && <Link className={buttonVariants({ variant: 'outline', size: 'sm' })} href={inventoryHref(query, query.page - 1)}>{a('previous')}</Link>}
              {query.page < MAX_PAGE && query.page * PAGE_SIZE < inventory.total && <Link className={buttonVariants({ variant: 'outline', size: 'sm' })} href={inventoryHref(query, query.page + 1)}>{a('next')}</Link>}
            </nav>
          )}
        </Card>
      )}
    </>
  );
}
