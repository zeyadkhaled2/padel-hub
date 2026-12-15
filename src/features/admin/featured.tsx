import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { formatCairoTimestamp } from './format';
import { requireAdminAccess } from './server';
import { FeaturedForm, RuntimeForm } from './featured-form';
import {
  adminFeaturedStateSchema,
  formatIdentityBrand,
  resolveFeaturedStatusKey,
  splitDurationMinutes,
  type AdminFeaturedState,
} from './featured-state';

export async function fetchAdminFeaturedState(
  client: Extract<Awaited<ReturnType<typeof requireAdminAccess>>, { status: 'ok' }>['client'],
  listingId?: string,
): Promise<{ status: 'disabled' | 'denied' | 'error' } | { status: 'ok'; data: AdminFeaturedState }> {
  if (process.env.FEATURED_ADS_ENABLED !== '1') return { status: 'disabled' };
  const { data, error } = await client.rpc('admin_featured_state', { p_listing: listingId ?? null });
  if (error?.code === '42501') return { status: 'denied' };
  const parsed = adminFeaturedStateSchema.safeParse(data);
  if (error || !parsed.success) return { status: 'error' };
  return { status: 'ok', data: parsed.data };
}

export async function FeaturedControl({
  client,
  locale,
  id,
  version,
  allowStart = true,
  initialState,
}: {
  client: Extract<Awaited<ReturnType<typeof requireAdminAccess>>, { status: 'ok' }>['client'];
  locale: string;
  id?: string;
  version?: number;
  allowStart?: boolean;
  initialState?: Awaited<ReturnType<typeof fetchAdminFeaturedState>>;
}) {
  if (process.env.FEATURED_ADS_ENABLED !== '1') return null;
  const loaded = initialState ?? (await fetchAdminFeaturedState(client, id));
  if (loaded.status === 'disabled' || loaded.status === 'denied') return null;

  const t = await getTranslations('featured');
  const photos = await getTranslations('photos');
  if (loaded.status !== 'ok') return <p role="alert">{t('error')}</p>;

  const state = loaded.data;
  const { campaign, ends_at, interval, revision, shared, inventory, identity_change } = state;
  const statusKey = id ? resolveFeaturedStatusKey(state) : null;
  const hasClosedDisplay = !campaign && (statusKey === 'statusExpired' || statusKey === 'statusCancelled');
  if (!allowStart && !campaign && !hasClosedDisplay) return null;

  const deadline = state.pause_until;
  const token = campaign ?? randomUUID();
  const isIdentityUnconfirmed =
    Boolean(campaign) && state.pause_reason === 'identity_change_unconfirmed';
  const inventoryBlocked = Boolean(id && !campaign && inventory && !inventory.eligible);
  const homepageOnly = Boolean(id && !campaign && inventory && inventory.homepage_only);

  const remDuration =
    typeof state.remaining_minutes === 'number'
      ? splitDurationMinutes(state.remaining_minutes)
      : null;
  const pauseDuration =
    typeof state.pause_remaining_minutes === 'number'
      ? splitDurationMinutes(state.pause_remaining_minutes)
      : null;

  async function submit(_previous: string, form: FormData) {
    'use server';
    const gate = await requireAdminAccess(locale, { requireMfa: true });
    if (gate.status !== 'ok' || process.env.FEATURED_ADS_ENABLED !== '1') return 'error';
    const value = form.get('value');
    if (typeof value !== 'string') return 'error';

    if (!id && value === 'toggle') {
      if (state.runtime_revision === undefined) return 'error';
      const result = await gate.client.rpc('admin_featured_set_enabled', {
        p_expected_revision: state.runtime_revision,
        p_enabled: !state.runtime_enabled, p_reason: String(form.get('reason') ?? '').trim(),
      });
      if (result.error?.code === 'PT409') return 'stale';
      if (result.error) return 'error';
      revalidatePath(`/${locale}/admin/settings`);
      return 'success';
    }
    if (id && (value === 'identity_keep' || value === 'identity_revoke')) {
      if (!campaign) return 'error';
      const result = await gate.client.rpc('admin_featured_identity_decide', {
        p_listing: id,
        p_version: version,
        p_campaign: campaign,
        p_decision: value === 'identity_keep' ? 'keep' : 'revoke',
      });
      if (result.error) return 'error';
      revalidatePath(`/${locale}/admin/listings/${id}`);
      return 'success';
    }

    if (!(id ? (campaign ? ['0'] : ['3', '7']) : ['5', '10', '15', '30', '60']).includes(value)) {
      return 'error';
    }
    const result = id
      ? await gate.client.rpc('admin_featured_change', {
          p_listing: id,
          p_version: version,
          p_campaign: token,
          p_days: Number(value),
        })
      : await gate.client.rpc('admin_featured_interval', {
          p_minutes: Number(value),
          p_revision: revision,
        });
    if (result.error) return 'error';
    revalidatePath(id ? `/${locale}/admin/listings/${id}` : `/${locale}/admin/settings`);
    return 'success';
  }

  const badgeVariant =
    statusKey === 'statusRunning'
      ? 'success'
      : statusKey === 'statusExpired' || statusKey === 'statusCancelled'
        ? 'secondary'
        : statusKey === 'statusPauseExhausted' || statusKey === 'statusPausedIdentityUnconfirmed'
          ? 'destructive'
          : 'warning';

  return (
    <Card as="section" className="flex flex-col gap-3 p-5" data-admin-featured-card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">{t(id ? 'heading' : 'settings')}</h2>
        {statusKey && (
          <Badge variant={badgeVariant} data-admin-featured-state={statusKey}>
            {t(statusKey)}
          </Badge>
        )}
      </div>

      {id ? (
        <>
          {campaign ? (
            <div className="flex flex-col gap-1.5 text-sm text-muted-foreground">
              {remDuration && (
                <p>
                  {t('remainingDuration', {
                    days: remDuration.days,
                    hours: remDuration.hours,
                    minutes: remDuration.minutes,
                  })}
                </p>
              )}
              {pauseDuration && (
                <p>
                  {t('pauseAllowanceRemaining', {
                    days: pauseDuration.days,
                    hours: pauseDuration.hours,
                    minutes: pauseDuration.minutes,
                  })}
                </p>
              )}
              {state.state === 'paused_platform' ? (
                <p>{t('platformPauseFrozen')}</p>
              ) : deadline && state.protected ? (
                <p>
                  {t('protectedUntil', {
                    date: formatCairoTimestamp(deadline, locale) ?? deadline,
                  })}
                </p>
              ) : state.pause_exhausted && ends_at ? (
                <p>
                  {t('exhausted', {
                    date: formatCairoTimestamp(ends_at, locale) ?? ends_at,
                  })}
                </p>
              ) : ends_at ? (
                <p>
                  {t('ends', {
                    date: formatCairoTimestamp(ends_at, locale) ?? ends_at,
                  })}
                </p>
              ) : null}
            </div>
          ) : hasClosedDisplay ? (
            <p className="text-sm text-muted-foreground">
              {state.closed_at
                ? t('endedAt', {
                    date: formatCairoTimestamp(state.closed_at, locale) ?? state.closed_at,
                  })
                : t('pilot')}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">{t('pilot')}</p>
          )}

          {isIdentityUnconfirmed && identity_change && (
            <Alert variant="warning" className="flex flex-col gap-1.5 text-sm">
              <p className="font-semibold">{t('identityChangeHeading')}</p>
              <p>
                {t('identityPrevious', {
                  category: photos.has(identity_change.previous.category)
                    ? photos(identity_change.previous.category)
                    : identity_change.previous.category,
                  brand: formatIdentityBrand(identity_change.previous),
                  model: identity_change.previous.model || '—',
                })}
              </p>
              <p>
                {t('identityProposed', {
                  category: photos.has(identity_change.proposed.category)
                    ? photos(identity_change.proposed.category)
                    : identity_change.proposed.category,
                  brand: formatIdentityBrand(identity_change.proposed),
                  model: identity_change.proposed.model || '—',
                })}
              </p>
            </Alert>
          )}

          {inventoryBlocked && (
            <Alert variant="warning" data-featured-inventory-blocked>
              {t('inventoryBlocked', {
                homepage: inventory?.homepage_count ?? 0,
                category: inventory?.category_count ?? 0,
              })}
            </Alert>
          )}

          {homepageOnly && (
            <Alert variant="info" data-featured-homepage-only>
              {t('homepageOnlyNotice', {
                category: inventory?.category_count ?? 0,
                homepage: inventory?.homepage_count ?? 0,
              })}
            </Alert>
          )}

          {shared && (
            <Alert variant="warning" data-featured-shared-warning>
              {t('sharedWarning')}
            </Alert>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{t('timing')}</p>
      )}

      {!state.runtime_enabled && <Alert variant="warning">{t('deliveryOff')}</Alert>}
      {!id && <RuntimeForm action={submit} enabled={state.runtime_enabled} />}
      {(allowStart || Boolean(campaign) || !id) && (
        <FeaturedForm
          action={submit}
          interval={id ? undefined : interval}
          active={Boolean(campaign)}
          disabledStart={inventoryBlocked || !state.runtime_enabled}
          identityUnconfirmed={isIdentityUnconfirmed}
        />
      )}
    </Card>
  );
}
