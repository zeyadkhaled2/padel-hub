import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import {
  adminFeaturedSellerSummarySchema,
  getCreditSourceTranslationKey,
} from '@/features/featured/types';
import { uuidSchema } from '@/lib/validation/shared';
import { resolveFeaturedStatusKey, splitDurationMinutes } from './featured-state';
import {
  AdminExtendCampaignForm,
  AdminGrantCreditForm,
  AdminRevokeCreditForm,
  type AdminFeaturedActionResult,
} from './featured-credits-forms';
import { formatCairoTimestamp } from './format';
import { requireAdminAccess } from './server';

type AdminClient = Extract<
  Awaited<ReturnType<typeof requireAdminAccess>>,
  { status: 'ok' }
>['client'];

export async function AdminFeaturedCreditsSection({
  client,
  locale,
  sellerPublicId,
}: {
  client: AdminClient;
  locale: string;
  sellerPublicId: string;
}) {
  if (process.env.FEATURED_ADS_ENABLED !== '1') return null;

  const { data, error } = await client.rpc('admin_featured_seller_summary', {
    p_seller_public_id: sellerPublicId,
  });

  // Moderators or unauthorized callers receive 42501; hide section cleanly.
  if (error?.code === '42501') return null;

  const t = await getTranslations('featured');
  const parsed = adminFeaturedSellerSummarySchema.safeParse(data);
  if (error || !parsed.success) {
    return (
      <Card as="section" className="p-5">
        <p role="alert" className="text-sm text-destructive">
          {t('error')}
        </p>
      </Card>
    );
  }

  const summary = parsed.data;
  const nowUtc = new Date();
  const defaultPeriod = `${nowUtc.getUTCFullYear()}-${String(nowUtc.getUTCMonth() + 1).padStart(2, '0')}`;

  async function grantCredit(
    _prev: AdminFeaturedActionResult,
    form: FormData,
  ): Promise<AdminFeaturedActionResult> {
    'use server';
    const gate = await requireAdminAccess(locale, { requireMfa: true });
    if (gate.status !== 'ok' || process.env.FEATURED_ADS_ENABLED !== '1') {
      return { status: 'error' };
    }
    const source = String(form.get('source') ?? '');
    const reason = String(form.get('reason') ?? '').trim();
    const durationRaw = Number(form.get('duration_hours') ?? 72);
    const periodRaw = String(form.get('entitlement_period') ?? '').trim() || null;
    const expiresDateRaw = String(form.get('expires_date') ?? '').trim();
    const idempotencyKey = String(form.get('idempotency_key') ?? '').trim() || null;

    if (reason.length < 3) return { status: 'error' };

    const isMonthly =
      source === 'subscription_starter' || source === 'subscription_pro';
    const expiresAt =
      !isMonthly && expiresDateRaw
        ? new Date(`${expiresDateRaw}T23:59:59Z`).toISOString()
        : null;

    const { error: rpcError } = await gate.client.rpc('admin_featured_grant_credit', {
      p_seller_public_id: sellerPublicId,
      p_source: source,
      p_duration_hours: durationRaw === 168 ? 168 : 72,
      p_reason: reason,
      p_entitlement_period: isMonthly ? periodRaw : null,
      p_expires_at: expiresAt,
      p_idempotency_key: idempotencyKey,
    });

    if (rpcError) {
      const errT = await getTranslations('featured');
      if (rpcError.code === '23505') {
        return { status: 'error', message: errT('adminDuplicateMonthlyError') };
      }
      if (rpcError.code === 'PT409') {
        return { status: 'error', message: errT('adminIdempotencyConflictError') };
      }
      return { status: 'error' };
    }

    revalidatePath(`/${locale}/admin/sellers/${sellerPublicId}`);
    return { status: 'success' };
  }

  async function revokeCredit(
    _prev: AdminFeaturedActionResult,
    form: FormData,
  ): Promise<AdminFeaturedActionResult> {
    'use server';
    const gate = await requireAdminAccess(locale, { requireMfa: true });
    if (gate.status !== 'ok' || process.env.FEATURED_ADS_ENABLED !== '1') {
      return { status: 'error' };
    }
    const creditId = String(form.get('credit_id') ?? '');
    const reason = String(form.get('reason') ?? '').trim();
    if (!uuidSchema.safeParse(creditId).success || reason.length < 3) {
      return { status: 'error' };
    }

    const { error: rpcError } = await gate.client.rpc('admin_featured_revoke_credit', {
      p_credit_id: creditId,
      p_reason: reason,
    });
    if (rpcError) return { status: 'error' };

    revalidatePath(`/${locale}/admin/sellers/${sellerPublicId}`);
    return { status: 'success' };
  }

  async function extendCampaign(
    _prev: AdminFeaturedActionResult,
    form: FormData,
  ): Promise<AdminFeaturedActionResult> {
    'use server';
    const gate = await requireAdminAccess(locale, { requireMfa: true });
    if (gate.status !== 'ok' || process.env.FEATURED_ADS_ENABLED !== '1') {
      return { status: 'error' };
    }
    const campaignId = String(form.get('campaign_id') ?? '');
    const addHours = Number(form.get('add_hours') ?? 0);
    const reason = String(form.get('reason') ?? '').trim();
    const idempotencyKey = String(form.get('idempotency_key') ?? '').trim() || null;

    if (
      !uuidSchema.safeParse(campaignId).success ||
      !Number.isInteger(addHours) ||
      addHours < 1 ||
      addHours > 168 ||
      reason.length < 3
    ) {
      return { status: 'error' };
    }

    const { error: rpcError } = await gate.client.rpc('admin_featured_recover', {
      p_campaign_id: campaignId,
      p_start: String(form.get('loss_start') ?? ''),
      p_incident: String(form.get('incident') ?? '').trim(),
      p_hours: addHours,
      p_reason: reason,
      p_key: idempotencyKey,
      p_replace: form.get('replacement') === 'yes',
    });
    if (rpcError) return { status: 'error', message: (await getTranslations('featured'))('recoveryError') };

    revalidatePath(`/${locale}/admin/sellers/${sellerPublicId}`);
    return { status: 'success' };
  }

  return (
    <Card as="section" aria-labelledby="admin-featured-credits-heading" data-admin-featured-credits>
      <CardHeader>
        <div>
          <CardTitle id="admin-featured-credits-heading">
            {t('adminCreditsHeading')}
          </CardTitle>
          <CardDescription>{t('adminCreditsSubtitle')}</CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="info" data-admin-credit-balance-3d>
            {t('metricCredits3d')}: {summary.available_3d.toLocaleString(locale)}
          </Badge>
          <Badge variant="info" data-admin-credit-balance-7d>
            {t('metricCredits7d')}: {summary.available_7d.toLocaleString(locale)}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        {!summary.runtime_enabled && <p role="status">{t('deliveryOff')}</p>}
        {summary.account_type === 'business' && summary.account_status === 'active' &&
          <AdminGrantCreditForm action={grantCredit} defaultPeriod={defaultPeriod} />}

        {/* Credits Ledger */}
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-bold text-foreground">{t('adminCreditsLedgerTitle')}</h3>
          {summary.credits.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('adminNoCredits')}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col divide-y divide-border/50 p-0">
              {summary.credits.map((credit) => {
                const days = credit.duration_hours === 168 ? 7 : 3;
                const badgeVariant =
                  credit.status === 'available'
                    ? 'success'
                    : credit.status === 'future'
                      ? 'warning'
                      : credit.status === 'redeemed'
                        ? 'info'
                        : 'secondary';
                return (
                  <li
                    key={credit.id}
                    className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold">
                          {t('creditDurationLabel', { days })}
                        </span>
                        <Badge variant="outline">
                          {t(getCreditSourceTranslationKey(credit.source))}
                        </Badge>
                        {credit.entitlement_period && (
                          <Badge variant="outline">{credit.entitlement_period}</Badge>
                        )}
                        <Badge variant={badgeVariant}>
                          {t(`creditStatus.${credit.status}`)}
                        </Badge>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {formatCairoTimestamp(credit.issued_at, locale) ?? credit.issued_at}
                      </span>
                    </div>
                    <p className="m-0 text-xs text-muted-foreground">
                      <bdi>{credit.issue_reason}</bdi>
                      {credit.valid_from &&
                        credit.entitlement_period &&
                        ` · ${t('creditValidFromMeta', {
                          date:
                            formatCairoTimestamp(credit.valid_from, locale) ??
                            credit.valid_from,
                        })}`}
                      {credit.expires_at &&
                        ` · ${t('creditExpiresMeta', {
                          date:
                            formatCairoTimestamp(credit.expires_at, locale) ??
                            credit.expires_at,
                        })}`}
                    </p>
                    {credit.status === 'available' && (
                      <AdminRevokeCreditForm creditId={credit.id} action={revokeCredit} />
                    )}
                    {credit.revoke_reason && (
                      <p className="m-0 text-xs text-muted-foreground">
                        {t('adminRevokedReason', { reason: credit.revoke_reason })}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Campaigns History + Downtime Extension */}
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-bold text-foreground">{t('adminCampaignsTitle')}</h3>
          {summary.campaigns.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('adminNoCampaigns')}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col divide-y divide-border/50 p-0">
              {summary.campaigns.map((camp) => {
                const statusKey = resolveFeaturedStatusKey(camp);
                const rem = splitDurationMinutes(camp.remaining_minutes);
                return (
                  <li
                    key={camp.id}
                    className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link
                        href={`/admin/listings/${camp.listing_id}`}
                        prefetch={false}
                        className="text-sm font-semibold text-primary hover:underline"
                      >
                        <bdi>{camp.listing_title || camp.listing_id.slice(0, 8)}</bdi>
                      </Link>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">
                          {t(getCreditSourceTranslationKey(camp.source))}
                        </Badge>
                        {camp.transferred_to_campaign_id && (
                          <Badge variant="secondary">{t('statusTransferred')}</Badge>
                        )}
                        {statusKey && <Badge variant="info">{t(statusKey)}</Badge>}
                      </div>
                    </div>
                    <p className="m-0 text-xs text-muted-foreground">
                      {t('remainingDuration', {
                        days: rem.days,
                        hours: rem.hours,
                        minutes: rem.minutes,
                      })}
                      {camp.state !== 'closed' && camp.ends_at &&
                        ` · ${t('ends', {
                          date:
                            formatCairoTimestamp(camp.ends_at, locale) ?? camp.ends_at,
                        })}`}
                      {camp.downtime_extended_hours > 0 &&
                        ` · +${camp.downtime_extended_hours}h`}
                    </p>
                    {camp.source !== 'reward_boost' && camp.transferable && camp.transfer_deadline && (
                      <p className="text-xs">{camp.outage_paused
                        ? t('frozenTransfer', splitDurationMinutes(camp.transfer_remaining_minutes))
                        : t('transferAvailableMeta', {
                            ...splitDurationMinutes(camp.transfer_remaining_minutes),
                            date: formatCairoTimestamp(camp.transfer_deadline, locale) ?? camp.transfer_deadline,
                          })}</p>
                    )}
                    {summary.account_status === 'active' &&
                      (camp.state !== 'closed' ||
                        (camp.close_reason === 'expired' &&
                          summary.account_type === 'business' &&
                          camp.source !== 'reward_boost')) && (
                      <AdminExtendCampaignForm
                        campaignId={camp.id}
                        replacement={camp.state === 'closed'}
                        action={extendCampaign}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Transfer History */}
        {summary.transfers.length > 0 && (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-bold text-foreground">{t('adminTransfersTitle')}</h3>
            <ul className="m-0 flex list-none flex-col divide-y divide-border/50 p-0 text-xs text-muted-foreground">
              {summary.transfers.map((tr) => (
                <li key={tr.source_campaign_id} className="py-2 first:pt-0 last:pb-0">
                  <bdi>{tr.source_listing_title || tr.source_listing_id.slice(0, 8)}</bdi>
                  {' → '}
                  <bdi>
                    {tr.destination_listing_title || tr.destination_listing_id.slice(0, 8)}
                  </bdi>
                  {' · '}
                  {formatCairoTimestamp(tr.transferred_at, locale) ?? tr.transferred_at}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
