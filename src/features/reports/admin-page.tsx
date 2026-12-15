import { ChevronDown, ExternalLink, Flag } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatCairoTimestamp } from '@/features/admin/format';
import styles from '@/features/admin/queue.module.css';
import { requireAdminAccess } from '@/features/admin/server';
import { AdminShell } from '@/features/admin/shell';
import { Link } from '@/i18n/navigation';
import { PAGE_SIZE } from '@/lib/domain/equipment';
import { parsePageParam } from '@/lib/validation/shared';
import { ResolveForm } from './forms';
import { parseAdminReportsPage } from './validation';

export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string; done?: string }>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const t = await getTranslations('reports');
  const a = await getTranslations('admin');
  const invT = await getTranslations('admin.inventory');
  const sellersT = await getTranslations('admin.sellers.columns');
  const gate = await requireAdminAccess(locale, { requireMfa: true });

  if (gate.status === 'unavailable') {
    return (
      <main id="main" className="flex min-h-dvh items-center justify-center bg-background p-6">
        <Card className="w-full max-w-[460px] p-6">
          <Alert role="alert" variant="destructive">{t('unavailable')}</Alert>
        </Card>
      </main>
    );
  }

  const parsedPage = parsePageParam(query.page);
  if (!parsedPage.ok) notFound();
  const { page } = parsedPage;

  const result = await gate.client.rpc('admin_reports', { p_page: page });
  const reportsPage = result.error ? null : parseAdminReportsPage(result.data);

  return (
    <AdminShell compactQueue active="reports" openReportsCount={reportsPage?.total}>
      <div className="flex flex-col gap-5">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="mb-1.5 text-[clamp(1.75rem,3vw,2.2rem)] font-bold tracking-tight">{t('queue')}</h1>
            <p className="text-sm text-muted-foreground">{a('reportsSubtitle')}</p>
          </div>
          {reportsPage && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="min-h-9 px-3 text-[13px] font-semibold tabular-nums">
                <Flag size={14} aria-hidden />
                <span>{t('count', { count: reportsPage.total })}</span>
              </Badge>
            </div>
          )}
        </header>

        {query.done === '1' && (
          <Alert role="status" variant="success">
            {t('resolved')}
          </Alert>
        )}

        {!reportsPage ? (
          <Alert role="alert" variant="destructive">
            {t('unavailable')}
          </Alert>
        ) : reportsPage.items.length === 0 ? (
          <Card className="p-6">
            <p className="rounded-xl bg-background p-4 text-sm text-muted-foreground">
              {t('empty')}
            </p>
          </Card>
        ) : (
          <Card className={styles.results}>
            <p className={styles.resultSummary}>{t('oldestFirst')}</p>
            {reportsPage.items.map((item) => (
              <section key={item.id} className={styles.reportItem} data-report-row>
                <details className={styles.reportItem}>
                  <summary className={styles.reportSummary}>
                    <span className={`${styles.reportTarget} flex min-w-0 items-center gap-2.5`}>
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-status-warn-bg text-status-warn"><Flag size={15} aria-hidden /></span>
                      <span className="min-w-0">
                        <span className="block break-words font-bold text-foreground"><bdi>{item.title || `@${item.username}`}</bdi></span>
                        <span className="block text-xs text-muted-foreground">
                          {item.target_type === 'listing' ? invT('listing') : sellersT('seller')}
                        </span>
                      </span>
                    </span>
                    <span className={`${styles.reportReason} min-w-0 break-words text-sm font-semibold`}>
                      {t(item.reason_code)}
                      {item.created_at && (
                        <time className="block text-xs font-normal text-muted-foreground" dateTime={item.created_at}>
                          {formatCairoTimestamp(item.created_at, locale) ?? item.created_at}
                        </time>
                      )}
                    </span>
                    <span className={buttonVariants({ variant: 'tonal', size: 'sm', className: styles.reportOpen })}>
                      {t('openDetails')}
                      <ChevronDown className={styles.reportChevron} size={15} aria-hidden />
                    </span>
                  </summary>

                  <div className={`${styles.reportContent} flex flex-col gap-3`}>
                    {item.details && (
                      <p className="user-copy rounded-xl border border-border bg-card px-3.5 py-3 text-sm">
                        {item.details}
                      </p>
                    )}
                    <Link
                      href={item.target_type === 'listing' ? `/equipment/${item.listing_id}` : `/@${item.username}`}
                      target="_blank"
                      rel="noreferrer"
                      className={buttonVariants({ variant: 'outline', size: 'sm', className: 'self-start' })}
                    >
                      <span>{t('view')}</span>
                      <ExternalLink size={14} aria-hidden />
                    </Link>
                    <ResolveForm
                      id={item.id}
                      version={item.version}
                      targetVersion={item.target_version}
                      type={item.target_type}
                    />
                  </div>
                </details>
              </section>
            ))}
          </Card>
        )}

        {reportsPage && (page > 1 || page * PAGE_SIZE < reportsPage.total) && (
          <nav className="flex flex-wrap gap-2.5" aria-label={t('pages')}>
            {page > 1 && (
              <Link href={`/admin/reports?page=${page - 1}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                {t('previous')}
              </Link>
            )}
            {page * PAGE_SIZE < reportsPage.total && (
              <Link href={`/admin/reports?page=${page + 1}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                {t('next')}
              </Link>
            )}
          </nav>
        )}
      </div>
    </AdminShell>
  );
}
