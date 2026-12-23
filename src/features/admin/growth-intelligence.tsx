import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getTranslations } from 'next-intl/server';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { formatCairoTimestamp, formatUtcDay } from './format';
import {
  formatGrowthClickRatio,
  GROWTH_CATEGORIES,
  GROWTH_LIMIT,
  GROWTH_MIN_VIEWS,
  GROWTH_STALE_DAYS,
  GROWTH_THIN_SUPPLY_MAX,
  growthCategoryHref,
  normalizeGrowthCategory,
  parseGrowthSnapshot,
  type GrowthListing,
} from './growth-model';

function ListingLinks({ item, sellerLabel }: { item: GrowthListing; sellerLabel: string }) {
  return (
    <div className="min-w-0">
      <Link
        href={'/admin/listings/' + item.id}
        prefetch={false}
        className="flex min-h-11 items-center py-1 text-sm font-semibold text-foreground [overflow-wrap:anywhere] hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      >
        <bdi>{item.title}</bdi>
      </Link>
      <Link
        href={'/admin/sellers/' + item.seller_public_id}
        aria-label={sellerLabel}
        prefetch={false}
        className="inline-flex min-h-11 max-w-full items-center py-1 text-xs font-medium text-muted-foreground [overflow-wrap:anywhere] hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      >
        <bdi dir="ltr">@{item.seller_username}</bdi>
      </Link>
    </div>
  );
}

export async function AdminGrowthIntelligence({
  client, locale, category: rawCategory,
}: {
  client: SupabaseClient;
  locale: string;
  category?: unknown;
}) {
  const t = await getTranslations({ locale, namespace: 'admin.growth' });
  const category = normalizeGrowthCategory(rawCategory);
  const { data, error } = await client.rpc('admin_growth_intelligence', { p_category: category });
  const snapshot = error ? null : parseGrowthSnapshot(data, category);
  const format = (value: number) => value.toLocaleString(locale);
  const categoryLabel = (value: string) => t('categories.' + value);

  return (
    <section aria-labelledby="growth-intelligence-heading" className="grid min-w-0 items-start gap-[var(--admin-gap)]" data-admin-growth>
      <div className="min-w-0">
        <h2 id="growth-intelligence-heading" className="text-lg font-bold text-foreground">{t('heading')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('description')}</p>
      </div>
      {!snapshot ? (
        <Alert role="alert" variant="destructive" data-admin-growth-unavailable>{t('unavailable')}</Alert>
      ) : (
        <>
          <nav aria-label={t('filterLabel')} className="flex flex-wrap items-center gap-2">
            {GROWTH_CATEGORIES.map(value => (
              <Link
                key={value}
                href={growthCategoryHref(value)}
                prefetch={false}
                aria-current={value === category ? 'page' : undefined}
                className={buttonVariants({ variant: value === category ? 'tonal' : 'outline', className: 'min-h-11' })}
              >{value ? categoryLabel(value) : t('allCategories')}</Link>
            ))}
          </nav>
          <div className="grid min-w-0 items-start gap-[var(--admin-gap)] xl:grid-cols-2">
            <Card as="section" aria-labelledby="growth-engagement-heading" data-admin-growth-engagement>
              <CardHeader className="p-4 pb-2 sm:p-5 sm:pb-3">
                <div className="min-w-0">
                  <h3 id="growth-engagement-heading" className="text-base font-bold text-foreground">{t('engagementTitle')}</h3>
                  <CardDescription className="mt-1">{t('engagementHint', { minViews: format(GROWTH_MIN_VIEWS), limit: format(GROWTH_LIMIT) })}</CardDescription>
                  <p className="mt-1 text-xs text-muted-foreground">{t('window', {
                    from: formatUtcDay(snapshot.window_start_utc, locale),
                    to: formatUtcDay(snapshot.window_end_utc, locale),
                  })}</p>
                </div>
              </CardHeader>
              <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
                {snapshot.high_views.length === 0 ? (
                  <p className="rounded-xl border border-border/60 bg-background p-3 text-sm text-muted-foreground" data-admin-growth-empty="engagement">{t('engagementEmpty')}</p>
                ) : (
                  <ul className="m-0 list-none divide-y divide-border/60 p-0">
                    {snapshot.high_views.map(item => (
                      <li key={item.id} className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center" data-admin-growth-listing={item.id}>
                        <div className="min-w-0">
                          <Badge variant="outline" className="text-xs">{categoryLabel(item.category)}</Badge>
                          <ListingLinks item={item} sellerLabel={t('sellerLink', { username: item.seller_username })} />
                        </div>
                        <dl className="m-0 grid grid-cols-3 gap-2 rounded-xl bg-secondary/50 p-2.5 text-xs sm:min-w-44">
                          {[
                            { label: t('views'), value: format(item.views) },
                            { label: t('clicks'), value: format(item.clicks) },
                            { label: t('ratio'), value: formatGrowthClickRatio(item.clicks, item.views, locale) },
                          ].map(metric => (
                            <div key={metric.label} className="min-w-0 [overflow-wrap:anywhere]">
                              <dt className="text-muted-foreground">{metric.label}</dt>
                              <dd className="mt-1 font-bold tabular-nums text-foreground">{metric.value}</dd>
                            </div>
                          ))}
                        </dl>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{t('engagementCaution')}</p>
              </CardContent>
            </Card>
            <Card as="section" aria-labelledby="growth-stale-heading" data-admin-growth-stale>
              <CardHeader className="p-4 pb-2 sm:p-5 sm:pb-3">
                <div className="min-w-0">
                  <h3 id="growth-stale-heading" className="text-base font-bold text-foreground">{t('staleTitle')}</h3>
                  <CardDescription className="mt-1">{t('staleHint', { days: format(GROWTH_STALE_DAYS), limit: format(GROWTH_LIMIT) })}</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
                {snapshot.stale.length === 0 ? (
                  <p className="rounded-xl border border-border/60 bg-background p-3 text-sm text-muted-foreground" data-admin-growth-empty="stale">{t('staleEmpty')}</p>
                ) : (
                  <ul className="m-0 list-none divide-y divide-border/60 p-0">
                    {snapshot.stale.map(item => (
                      <li key={item.id} className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center" data-admin-growth-stale-listing={item.id}>
                        <div className="min-w-0">
                          <Badge variant="outline" className="text-xs">{categoryLabel(item.category)}</Badge>
                          <ListingLinks item={item} sellerLabel={t('sellerLink', { username: item.seller_username })} />
                        </div>
                        <dl className="m-0 min-w-0 rounded-xl bg-secondary/50 p-2.5 text-xs">
                          <dt className="text-muted-foreground">{t('lastActivity')}</dt>
                          <dd className="mt-1 font-semibold tabular-nums text-foreground [overflow-wrap:anywhere]">{formatCairoTimestamp(item.last_activity_at, locale)}</dd>
                        </dl>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{t('staleCaution')}</p>
              </CardContent>
            </Card>
          </div>
          <Card as="section" aria-labelledby="growth-supply-heading" data-admin-growth-supply>
            <CardHeader className="p-4 pb-2 sm:p-5 sm:pb-3">
              <div className="min-w-0">
                <h3 id="growth-supply-heading" className="text-base font-bold text-foreground">{t('supplyTitle')}</h3>
                <CardDescription className="mt-1">{t('supplyHint', { maximum: format(GROWTH_THIN_SUPPLY_MAX) })}</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
              <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 lg:grid-cols-4">
                {snapshot.supply.map(item => (
                  <li key={item.category} className="min-w-0">
                    <Link
                      href={'/admin/listings?status=active&category=' + item.category}
                      prefetch={false}
                      aria-label={t('supplyLink', { category: categoryLabel(item.category), count: format(item.active_count) })}
                      className="flex min-h-24 flex-col gap-1 rounded-xl border border-border/60 bg-background p-3 [overflow-wrap:anywhere] hover:border-primary/45 hover:bg-secondary/35 focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span className="text-sm font-semibold text-muted-foreground">{categoryLabel(item.category)}</span>
                      <strong className="text-2xl font-bold tabular-nums text-foreground">{format(item.active_count)}</strong>
                      {item.active_count <= GROWTH_THIN_SUPPLY_MAX && <span className="text-xs font-semibold text-status-warn">{t('thinSupply')}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{t('supplyCaution')}</p>
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
}
