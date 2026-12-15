import { ArrowLeft, Clock, Upload } from 'lucide-react';
import detailStyles from './detail.module.css';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { SellerAvatar } from '@/components/ui/seller-avatar';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { LISTING_STATUSES } from '@/lib/domain/equipment';
import { cn } from '@/lib/utils';
import { uuidSchema } from '@/lib/validation/shared';
import {
  moderateSellerStatus,
  updateSellerAccountType,
  updateSellerListingLimit,
} from './actions';
import {
  formatCairoGroupDay,
  formatCairoTime,
  formatCairoTimestamp,
  getCairoDayKey,
  getCairoRelativeDayKeys,
} from './format';
import {
  SellerAccountTypeForm,
  SellerAllowanceForm,
  SellerModerationForm,
} from './seller-forms';
import {
  sellerDetailSchema,
  sellersReturnHref,
  type SellerActionState,
  type SellerQueryParams,
} from './sellers';
import { requireAdminAccess } from './server';
import { AdminShell } from './shell';
import { AdminPageHeader } from './workspace-ui';
import { getActivityActionTranslationKey } from './validation';

function formatTimestamp(iso: string, locale: string): string {
  return formatCairoTimestamp(iso, locale) ?? iso;
}

function sellerStatusVariant(status: string) {
  if (status === 'active') return 'success';
  if (status === 'hidden') return 'warning';
  return 'destructive';
}

export async function AdminSellerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<SellerQueryParams>;
}) {
  const { locale, id } = await params;
  const query = await searchParams;
  if (!uuidSchema.safeParse(id).success) notFound();

  const returnTo = sellersReturnHref(query.returnTo);
  const gate = await requireAdminAccess(locale, { requireMfa: true });
  const a = await getTranslations('admin');
  const t = await getTranslations('admin.sellers');
  const inv = await getTranslations('admin.inventory');
  const ov = await getTranslations('admin.overview');
  const analyticsT = await getTranslations('analytics');
  const p = await getTranslations('account');
  const e = await getTranslations('listingEditor');

  if (gate.status !== 'ok') {
    return (
      <main id="main" className="flex min-h-dvh items-center justify-center bg-background p-6">
        <Card className="w-full max-w-[460px] p-6">
          <Alert role="alert" variant="destructive">{a('unavailable')}</Alert>
        </Card>
      </main>
    );
  }

  const response = await gate.client.rpc('admin_seller_detail', {
    p_seller_public_id: id,
  });

  if (response.error) {
    return (
      <AdminShell active="sellers">
        <Card className="flex flex-col gap-3 p-6">
          <Alert role="alert" variant="destructive">
            {a('unavailable')}
          </Alert>
          <Link href={returnTo} className="inline-flex min-h-9 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline">
            {t('backToSellers')}
          </Link>
        </Card>
      </AdminShell>
    );
  }

  if (response.data === null) {
    notFound();
  }

  const parsed = sellerDetailSchema.safeParse(response.data);
  if (!parsed.success) {
    return (
      <AdminShell active="sellers">
        <Card className="flex flex-col gap-3 p-6">
          <Alert role="alert" variant="destructive">
            {a('unavailable')}
          </Alert>
          <Link href={returnTo} className="inline-flex min-h-9 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline">
            {t('backToSellers')}
          </Link>
        </Card>
      </AdminShell>
    );
  }

  const detail = parsed.data;
  const { profile, allowance, listing_counts, engagement_30d, recent_activity, open_reports_count } = detail;

  const importAccess = profile.account_type === 'business' && profile.account_status === 'active'
    ? await gate.client.rpc('admin_bulk_import_access')
    : null;
  const canImport = importAccess?.data === true && !importAccess.error;

  async function submitAccountType(state: SellerActionState, form: FormData) {
    'use server';
    return updateSellerAccountType(locale, profile.public_id, profile.version, returnTo, state, form);
  }

  async function submitAllowance(state: SellerActionState, form: FormData) {
    'use server';
    return updateSellerListingLimit(locale, profile.public_id, profile.version, returnTo, state, form);
  }

  async function submitModeration(state: SellerActionState, form: FormData) {
    'use server';
    return moderateSellerStatus(locale, profile.public_id, profile.version, returnTo, state, form);
  }

  const doneKey = typeof query.done === 'string' &&
    ['account_type', 'allowance', 'allowance_reset', 'suspended', 'hidden'].includes(query.done)
    ? query.done
    : null;

  const usageRatio =
    allowance.effective_limit > 0
      ? Math.min(100, Math.round((allowance.used_count / allowance.effective_limit) * 100))
      : allowance.used_count > 0
        ? 100
        : 0;

  const statusLabel = (status: string) => (status === 'active' ? inv('active') : e(status));
  const { todayKey, yesterdayKey } = getCairoRelativeDayKeys();

  return (
    <AdminShell active="sellers">
      <div className={detailStyles.page} data-admin-detail="seller">
        <div className={detailStyles.toolbar}>
          <Link
            href={returnTo}
            className={buttonVariants({ variant: 'outline', size: 'sm', className: detailStyles.back })}
          >
            <ArrowLeft aria-hidden className="rtl:rotate-180" />
            {t('backToSellers')}
          </Link>
          <Badge variant="outline" className="min-h-9 px-3 text-xs font-semibold tabular-nums">
            <Clock size={14} aria-hidden />
            <span>{ov('cairoTimeBadge')}</span>
          </Badge>
        </div>

        <AdminPageHeader
          section="sellers"
          title={<bdi>{profile.display_name}</bdi>}
          description={(
            <>
              <bdi dir="ltr">@{profile.username}</bdi> · {p(`governorates.${profile.governorate_slug}`)}
              {profile.district_text ? <> · <bdi>{profile.district_text}</bdi></> : null}
            </>
          )}
          leading={
            <SellerAvatar
              avatarPreset={profile.avatar_preset}
              displayName={profile.display_name || profile.username || '?'}
              size={44}
              className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-accent text-lg font-bold text-accent-foreground"
              priority
            />
          }
          meta={(
            <>
              <Badge variant={sellerStatusVariant(profile.account_status)}>
                {inv(`accounts.${profile.account_status}`)}
              </Badge>
              <Badge variant={profile.account_type === 'business' ? 'violet' : 'info'}>
                {p(profile.account_type)}
              </Badge>
              <Badge variant={profile.public_profile_visible ? 'success' : 'secondary'}>
                {profile.public_profile_visible ? t('storefrontLive') : t('storefrontNotPublic')}
              </Badge>
            </>
          )}
          actions={(
            <>
              {canImport && <Link
                href={`/admin/sellers/${profile.public_id}/bulk-import?returnTo=${encodeURIComponent(returnTo)}`}
                prefetch={false}
                className={buttonVariants({ variant: 'default', size: 'sm', className: detailStyles.action })}
              >
                <Upload aria-hidden />
                {a('bulkImport.title')}
              </Link>}
              <Link
                href={`/admin/listings?seller=${profile.public_id}`}
                className={buttonVariants({ variant: 'tonal', size: 'sm', className: detailStyles.action })}
              >
                {t('viewSellerListings')}
              </Link>
              {profile.public_profile_visible && (
                <Link
                  href={`/@${profile.username}`}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({ variant: 'outline', size: 'sm', className: detailStyles.action })}
                >
                  {t('openPublicStorefront')}
                </Link>
              )}
            </>
          )}
        />

        {doneKey && (
          <Alert role="status" variant="success">
            {t(`savedMessages.${doneKey}`)}
          </Alert>
        )}

        <div className={detailStyles.summaryGrid}>
          <Card as="section" className={detailStyles.panel} aria-labelledby="seller-profile-info-heading">
            <CardHeader>
              <div>
                <CardTitle id="seller-profile-info-heading">{t('profileInfoHeading')}</CardTitle>
                <CardDescription>{t('profilePrivacyNote')}</CardDescription>
              </div>
            </CardHeader>

            <CardContent>
              <dl className={cn('seller-profile-dl', detailStyles.facts)}>
                <div className="min-w-0 border-b border-border/45 pb-2.5">
                  <dt className="mb-0.5 text-[12.5px] font-bold text-muted-foreground">{t('accountTypeFilter')}</dt>
                  <dd className="m-0 text-sm">
                    <Badge variant={profile.account_type === 'business' ? 'violet' : 'info'}>
                      {p(profile.account_type)}
                    </Badge>
                  </dd>
                </div>
                <div className="min-w-0 border-b border-border/45 pb-2.5">
                  <dt className="mb-0.5 text-[12.5px] font-bold text-muted-foreground">{t('statusFilter')}</dt>
                  <dd className="m-0 text-sm">
                    <Badge variant={sellerStatusVariant(profile.account_status)}>
                      {inv(`accounts.${profile.account_status}`)}
                    </Badge>
                  </dd>
                </div>
                <div
                  className={cn(
                    'min-w-0 border-b border-border/45 pb-2.5',
                    profile.public_profile_visible && 'border-s-[3px] border-s-emerald-600 ps-2.5 dark:border-s-emerald-400',
                  )}
                >
                  <dt className="mb-0.5 text-[12.5px] font-bold text-muted-foreground">{t('publicVisibilityLabel')}</dt>
                  <dd className="m-0 text-sm">
                    {profile.is_public ? a('yes') : a('no')} ·{' '}
                    {profile.public_profile_visible ? t('storefrontLive') : t('storefrontNotPublic')}
                  </dd>
                </div>
                <div
                  className={cn(
                    'min-w-0 border-b border-border/45 pb-2.5 border-s-[3px] ps-2.5',
                    profile.public_contact_consent && profile.has_contact
                      ? 'border-s-status-success'
                      : 'border-s-status-warn',
                  )}
                >
                  <dt className="mb-0.5 text-[12.5px] font-bold text-muted-foreground">{t('contactConsentLabel')}</dt>
                  <dd className="m-0 text-sm">
                    {profile.public_contact_consent ? a('yes') : a('no')} ·{' '}
                    {profile.has_contact ? t('contactConfigured') : t('contactMissing')}
                  </dd>
                </div>
                {profile.public_contact_consented_at && (
                  <div className="min-w-0 border-b border-border/45 pb-2.5">
                    <dt className="mb-0.5 text-[12.5px] font-bold text-muted-foreground">{t('contactConsentedAtLabel')}</dt>
                    <dd className="m-0 text-sm tabular-nums">
                      <time dateTime={profile.public_contact_consented_at}>
                        {ov('utcTimestamp', { date: formatTimestamp(profile.public_contact_consented_at, locale) })}
                      </time>
                    </dd>
                  </div>
                )}
                <div className="min-w-0 border-b border-border/45 pb-2.5">
                  <dt className="mb-0.5 text-[12.5px] font-bold text-muted-foreground">{t('createdAtLabel')}</dt>
                  <dd className="m-0 text-sm tabular-nums">
                    <time dateTime={profile.created_at}>
                      {ov('utcTimestamp', { date: formatTimestamp(profile.created_at, locale) })}
                    </time>
                  </dd>
                </div>
                <div className="min-w-0 border-b border-border/45 pb-2.5">
                  <dt className="mb-0.5 text-[12.5px] font-bold text-muted-foreground">{t('updatedAtLabel')}</dt>
                  <dd className="m-0 text-sm tabular-nums">
                    <time dateTime={profile.updated_at}>
                      {ov('utcTimestamp', { date: formatTimestamp(profile.updated_at, locale) })}
                    </time>
                  </dd>
                </div>
                <div
                  className={cn(
                    'min-w-0 border-b border-border/45 pb-2.5',
                    open_reports_count > 0 && 'border-s-[3px] border-s-status-danger ps-2.5',
                  )}
                >
                  <dt className="mb-0.5 text-[12.5px] font-bold text-muted-foreground">{t('openReportsLabel')}</dt>
                  <dd className={cn('m-0 text-sm tabular-nums', open_reports_count > 0 && 'font-bold text-status-danger')}>
                    {open_reports_count.toLocaleString(locale)}
                    {open_reports_count > 0 && (
                      <>
                        {' '}
                        ·{' '}
                        <Link href="/admin/reports" className="text-link">
                          {ov('openReportsLink')}
                        </Link>
                      </>
                    )}
                  </dd>
                </div>
                <div className={cn(detailStyles.wideFact, 'min-w-0 border-b border-border/45 pb-2.5')}>
                  <dt className="mb-0.5 text-[12.5px] font-bold text-muted-foreground">{t('sellerProfileIdLabel')}</dt>
                  <dd className="m-0 text-sm"><code className="break-all text-xs">{profile.public_id}</code></dd>
                </div>
                {profile.favorite_racket && (
                  <div className="min-w-0 border-b border-border/45 pb-2.5">
                    <dt className="mb-0.5 text-[12.5px] font-bold text-muted-foreground">{t('favoriteRacketLabel')}</dt>
                    <dd className="m-0 text-sm">
                      <bdi>{profile.favorite_racket}</bdi>
                    </dd>
                  </div>
                )}
                {profile.bio && (
                  <div className={cn(detailStyles.wideFact, 'min-w-0')}>
                    <dt className="mb-0.5 text-[12.5px] font-bold text-muted-foreground">{t('bioLabel')}</dt>
                    <dd className="m-0 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
                      <bdi>{profile.bio}</bdi>
                    </dd>
                  </div>
                )}
              </dl>
            </CardContent>
          </Card>

          <Card as="section" className={detailStyles.panel} aria-labelledby="seller-capacity-heading">
            <CardHeader>
              <div>
                <CardTitle id="seller-capacity-heading">{t('capacityHeading')}</CardTitle>
                <CardDescription>{t('capacityHint')}</CardDescription>
              </div>
              <CardAction>
                <Link
                  href={`/admin/listings?seller=${profile.public_id}`}
                  className="inline-flex min-h-9 items-center text-[13.5px] font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {t('viewSellerListings')}
                </Link>
              </CardAction>
            </CardHeader>

            <CardContent className="flex flex-col gap-4">
              <div className={detailStyles.metrics}>
                <div className={cn('admin-kpi-card', detailStyles.metric)}>
                  <span className="admin-kpi-label text-[13px] font-semibold text-muted-foreground">{t('effectiveAllowanceLabel')}</span>
                  <strong className="text-xl font-bold tabular-nums text-foreground">{allowance.effective_limit.toLocaleString(locale)}</strong>
                  <span className="text-xs text-muted-foreground">
                    {allowance.override_limit !== null
                      ? t('customAllowanceActive', {
                          defaultLimit: allowance.default_limit.toLocaleString(locale),
                        })
                      : t('defaultAllowanceActive')}
                  </span>
                </div>
                <div className={cn('admin-kpi-card', detailStyles.metric)}>
                  <span className="admin-kpi-label text-[13px] font-semibold text-muted-foreground">{t('currentUsageLabel')}</span>
                  <strong className="text-xl font-bold tabular-nums text-foreground">{allowance.used_count.toLocaleString(locale)}</strong>
                  <span className="text-xs text-muted-foreground">
                    {t('usageBreakdown', {
                      active: allowance.active_count.toLocaleString(locale),
                      pending: allowance.pending_count.toLocaleString(locale),
                    })}
                  </span>
                </div>
                <div
                  className={cn(
                    'admin-kpi-card',
                    detailStyles.metric,
                    allowance.over_limit && 'border-status-danger/35',
                  )}
                >
                  <span className="admin-kpi-label text-[13px] font-semibold text-muted-foreground">{t('remainingCapacityLabel')}</span>
                  <strong
                    className={cn(
                      'text-xl font-bold tabular-nums',
                      allowance.over_limit ? 'text-status-danger' : 'text-status-success',
                    )}
                  >
                    {allowance.remaining_count.toLocaleString(locale)}
                  </strong>
                  <span className="text-xs text-muted-foreground">
                    {allowance.over_limit ? t('overLimitNote') : t('capacityRuleNote')}
                  </span>
                </div>
                <div className={cn('admin-kpi-card', detailStyles.metric)}>
                  <span className="admin-kpi-label text-[13px] font-semibold text-muted-foreground">{t('publicListingsCountLabel')}</span>
                  <strong className="text-xl font-bold tabular-nums text-status-success">
                    {listing_counts.public_visible.toLocaleString(locale)}
                  </strong>
                  <span className="text-xs text-muted-foreground">
                    {t('totalListingsMeta', { total: listing_counts.total.toLocaleString(locale) })}
                  </span>
                </div>
              </div>

              <div className="h-2.5 w-full overflow-hidden rounded-full bg-chart-track" aria-hidden="true">
                <div
                  className={cn(
                    'h-full rounded-full bg-primary transition-[width] duration-300',
                    allowance.over_limit && 'bg-status-danger',
                  )}
                  style={{ width: `${usageRatio}%` }}
                />
              </div>

              <div>
                <h3 className="mb-2.5 text-[13px] font-bold text-muted-foreground">{t('lifecycleCountsHeading')}</h3>
                <div className={detailStyles.chips}>
                  {LISTING_STATUSES.map((status) => (
                    <Link
                      key={status}
                      href={`/admin/listings?seller=${profile.public_id}&status=${status}`}
                      className={detailStyles.chip}
                    >
                      <span>{statusLabel(status)}</span>
                      <strong className="tabular-nums">{listing_counts[status].toLocaleString(locale)}</strong>
                    </Link>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

        </div>

        <Card as="section" className={detailStyles.panel} aria-labelledby="seller-engagement-heading">
          <CardHeader>
            <div>
              <CardTitle id="seller-engagement-heading">{t('engagementHeading')}</CardTitle>
              <CardDescription>
                {t('engagementHint', { endDate: engagement_30d.window_end_utc })}
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-3">
            <div className={detailStyles.metrics}>
              <div className={cn('admin-kpi-card', detailStyles.metric)}>
                <span className="admin-kpi-label text-[13px] font-semibold text-muted-foreground">{analyticsT('views')}</span>
                <strong className="text-xl font-bold tabular-nums text-foreground">{engagement_30d.views.toLocaleString(locale)}</strong>
                <span className="text-xs text-muted-foreground">{ov('kpiWindow30d')}</span>
              </div>
              <div className={cn('admin-kpi-card', detailStyles.metric)}>
                <span className="admin-kpi-label text-[13px] font-semibold text-muted-foreground">{analyticsT('contacts')}</span>
                <strong className="text-xl font-bold tabular-nums text-status-success">{engagement_30d.contacts.toLocaleString(locale)}</strong>
                <span className="text-xs text-muted-foreground">{ov('kpiContactsCaveat')}</span>
              </div>
            </div>
            <p className="text-[12.5px] text-muted-foreground">{t('engagementDisclaimer')}</p>
          </CardContent>
        </Card>

        <div className={detailStyles.summaryGrid}>
          <Card as="section" className={detailStyles.panel} aria-labelledby="seller-account-type-heading">
            <CardHeader>
              <CardTitle id="seller-account-type-heading">{t('accountTypeSectionHeading')}</CardTitle>
            </CardHeader>
            <CardContent>
              <SellerAccountTypeForm
                currentType={profile.account_type}
                individualDefault={allowance.individual_default}
                businessDefault={allowance.business_default}
                overrideLimit={allowance.override_limit}
                usedCount={allowance.used_count}
                action={submitAccountType}
              />
            </CardContent>
          </Card>

          <Card as="section" className={detailStyles.panel} aria-labelledby="seller-allowance-heading">
            <CardHeader>
              <CardTitle id="seller-allowance-heading">{t('allowanceSectionHeading')}</CardTitle>
            </CardHeader>
            <CardContent>
              <SellerAllowanceForm
                defaultLimit={allowance.default_limit}
                overrideLimit={allowance.override_limit}
                effectiveLimit={allowance.effective_limit}
                usedCount={allowance.used_count}
                remainingCount={allowance.remaining_count}
                action={submitAllowance}
              />
            </CardContent>
          </Card>
        </div>

        <Card as="section" className={detailStyles.panel} aria-labelledby="seller-moderation-heading">
          <CardHeader>
            <div>
              <CardTitle id="seller-moderation-heading">{t('moderationSectionHeading')}</CardTitle>
              <CardDescription>{t('moderationSectionHint')}</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <SellerModerationForm currentStatus={profile.account_status} action={submitModeration} />
          </CardContent>
        </Card>

        <Card as="section" className={detailStyles.panel} aria-labelledby="seller-activity-heading">
          <CardHeader>
            <div>
              <CardTitle id="seller-activity-heading">{t('recentActivityHeading')}</CardTitle>
              <CardDescription>{t('recentActivityHint')}</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {recent_activity.length === 0 ? (
              <p className="rounded-xl bg-background p-4 text-sm text-muted-foreground">
                {t('recentActivityEmpty')}
              </p>
            ) : (
              <ul className="m-0 flex list-none flex-col p-0">
                {recent_activity.map((item, index) => {
                  const actionKey = getActivityActionTranslationKey(item.action);
                  const dayKey = getCairoDayKey(item.created_at);
                  const previousDayKey = index > 0 ? getCairoDayKey(recent_activity[index - 1].created_at) : null;
                  const showDayHeader = Boolean(dayKey && dayKey !== previousDayKey);
                  const timeLabel = formatCairoTime(item.created_at, locale) ?? formatTimestamp(item.created_at, locale);
                  const fullTs = formatTimestamp(item.created_at, locale);
                  const groupLabel = dayKey
                    ? formatCairoGroupDay(dayKey, locale, todayKey, yesterdayKey, {
                        today: ov('today'),
                        yesterday: ov('yesterday'),
                      })
                    : null;
                  const roleVariant =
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
                      <div className="flex min-w-0 flex-col gap-1 border-b border-border/40 py-2.5 group-last:border-b-0 group-last:pb-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                          <Badge variant={roleVariant} className="text-[11.5px]">
                            {ov(`roles.${item.actor_role}`)}
                          </Badge>
                          <span className="font-semibold text-foreground">
                            {ov(`actions.${actionKey}`)}
                          </span>
                          <time
                            dateTime={item.created_at}
                            title={fullTs}
                            className="ms-auto w-full text-xs tabular-nums text-muted-foreground sm:w-auto"
                          >
                            {ov('utcTimestamp', { date: timeLabel })}
                          </time>
                        </div>
                        <div className="text-[13.5px] font-semibold text-muted-foreground [overflow-wrap:anywhere]">
                          <bdi>
                            {item.target_label ||
                              (item.target_type === 'listing'
                                ? ov('untitledListing')
                                : ov('sellerProfileTarget'))}
                          </bdi>
                        </div>
                        {item.reason && (
                          <p className="text-[12.5px] text-muted-foreground [overflow-wrap:anywhere]">
                            <bdi>{item.reason}</bdi>
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  );
}
