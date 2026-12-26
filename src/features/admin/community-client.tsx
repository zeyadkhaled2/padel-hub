'use client';

import { useActionState, useId, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Award, CheckCircle2, Search, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { moderateCommunityIdeaAction, type ModerateIdeaState } from '@/features/community/actions';
import type { AdminCommunityIdea } from '@/features/community/types';
import {
  adjustRewardPointsAction,
  awardIdeaRewardAction,
  moderateAvatarAction,
  toggleWelcomeGrantAction,
  type AdminRewardActionState,
} from '@/features/rewards/actions';
import {
  formatCairoDateShort,
  formatCairoDateTime,
  resolveAdminRewardErrorKey,
  resolveAdminSuccessMessageKey,
  type AdminPendingAvatarItem,
  type AdminRewardLookup,
} from '@/features/rewards/types';

function createAdjustmentIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `adm-adj-${crypto.randomUUID()}`;
  }
  return `adm-adj-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function AdminIdeaRowClient({ item }: { item: AdminCommunityIdea }) {
  const t = useTranslations('rewards');
  const tc = useTranslations('community');
  const locale = useLocale();
  const noteInputId = useId();
  const [note, setNote] = useState(item.moderation_note ?? '');
  const [modState, modAction, modPending] = useActionState<ModerateIdeaState, FormData>(
    moderateCommunityIdeaAction,
    {},
  );
  const [awardState, awardAction, awardPending] = useActionState<AdminRewardActionState, FormData>(
    awardIdeaRewardAction,
    {},
  );

  const canAward =
    !item.rewarded &&
    !awardState.ok &&
    item.status !== 'declined' &&
    !item.removed_at &&
    item.author_account_type === 'individual' &&
    item.author_account_status === 'active';

  return (
    <Card className="grid gap-3 p-4" data-admin-idea-row>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant={
              item.status === 'public'
                ? 'success'
                : item.status === 'declined'
                  ? 'destructive'
                  : 'warning'
            }
          >
            {item.status === 'public'
              ? tc('statusPublic')
              : item.status === 'declined'
                ? tc('statusDeclined')
                : tc('statusUnderReview')}
          </Badge>
          {(item.rewarded || awardState.ok) && (
            <Badge variant="info">
              <Award size={12} aria-hidden className="me-1" />
              {t('adminAwardedLabel')}
            </Badge>
          )}
          <span className="text-xs text-muted-foreground tabular-nums">
            {formatCairoDateTime(item.created_at, locale)}
          </span>
        </div>
        <span className="text-xs font-semibold text-muted-foreground">
          {item.author_username
            ? t('adminAuthorMeta', {
                username: item.author_username,
                type: item.author_account_type ?? 'individual',
              })
            : t('adminAuthorNoProfile')}
        </span>
      </div>

      <p className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
        {item.body}
      </p>

      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">
          {item.consent_whatsapp_contact && item.author_whatsapp_e164
            ? t('adminConsentWhatsappYes', { phone: item.author_whatsapp_e164 })
            : t('adminConsentWhatsappNo')}
        </Badge>
        <Badge variant="outline">
          {item.consent_social_credit ? t('adminConsentSocialYes') : t('adminConsentSocialNo')}
        </Badge>
      </div>

      {modState.error && (
        <Alert role="alert" variant="destructive">
          {t(resolveAdminRewardErrorKey(modState.error))}
        </Alert>
      )}
      {modState.ok && (
        <Alert role="status" variant="success">
          {t(resolveAdminSuccessMessageKey(modState.decision))}
        </Alert>
      )}
      {awardState.error && (
        <Alert role="alert" variant="destructive">
          {t(resolveAdminRewardErrorKey(awardState.error))}
        </Alert>
      )}
      {awardState.ok && (
        <Alert role="status" variant="success">
          {t('adminAwardedLabel')}
        </Alert>
      )}

      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <label htmlFor={noteInputId} className="sr-only">
          {t('adminNoteLabel')}
        </label>
        <Input
          id={noteInputId}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t('adminNotePlaceholder')}
          aria-label={t('adminNoteLabel')}
        />
        <div className="flex flex-wrap gap-2">
          <form action={modAction}>
            <input type="hidden" name="idea_id" value={item.id} />
            <input type="hidden" name="decision" value="publish" />
            <input type="hidden" name="note" value={note} />
            <Button type="submit" variant="primary" disabled={modPending || item.status === 'public'}>
              <CheckCircle2 size={14} aria-hidden />
              <span>{t('adminPublishBtn')}</span>
            </Button>
          </form>

          <form action={modAction}>
            <input type="hidden" name="idea_id" value={item.id} />
            <input type="hidden" name="decision" value="decline" />
            <input type="hidden" name="note" value={note} />
            <Button type="submit" variant="secondary" disabled={modPending || item.status === 'declined'}>
              <XCircle size={14} aria-hidden />
              <span>{t('adminDeclineBtn')}</span>
            </Button>
          </form>

          <form action={modAction}>
            <input type="hidden" name="idea_id" value={item.id} />
            <input type="hidden" name="decision" value="remove" />
            <input type="hidden" name="note" value={note} />
            <Button type="submit" variant="danger" disabled={modPending}>
              <Trash2 size={14} aria-hidden />
              <span>{t('adminRemoveBtn')}</span>
            </Button>
          </form>

          <form action={awardAction}>
            <input type="hidden" name="idea_id" value={item.id} />
            <input type="hidden" name="reason" value={note || 'Selected original community idea'} />
            <Button type="submit" variant="tonal" disabled={awardPending || !canAward}>
              <Award size={14} aria-hidden />
              <span>{t('adminAwardBtn')}</span>
            </Button>
          </form>
        </div>
      </div>
    </Card>
  );
}

export function AdminRewardAdjustmentClient({
  lookup,
}: {
  lookup: AdminRewardLookup;
}) {
  const t = useTranslations('rewards');
  const locale = useLocale();
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [idemKey, setIdemKey] = useState<string>(() => createAdjustmentIdempotencyKey());
  const [state, action, pending] = useActionState<AdminRewardActionState, FormData>(
    async (prev, formData) => {
      const res = await adjustRewardPointsAction(prev, formData);
      if (res.ok) {
        // Rotate key only after a confirmed success so retries on uncertain outcomes
        // reuse the same logical key, while the next intentional adjustment gets a fresh key.
        setIdemKey(createAdjustmentIdempotencyKey());
        setDelta('');
        setReason('');
      }
      return res;
    },
    {},
  );

  const displayedBalance =
    state.ok && typeof state.spendableBalance === 'number'
      ? state.spendableBalance
      : lookup.spendable_balance;
  const displayedLifetime =
    state.ok && typeof state.lifetimeEarned === 'number'
      ? state.lifetimeEarned
      : lookup.lifetime_earned;

  function handleInputEdit(setter: (value: string) => void, nextValue: string) {
    setter(nextValue);
    // If the previous attempt hit a conflict on an already-consumed key, starting
    // a new edit rotates to a fresh key for the new logical adjustment.
    if (state.error === 'conflict') {
      setIdemKey(createAdjustmentIdempotencyKey());
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-secondary/40 p-4">
        <div>
          <strong className="text-base text-foreground">
            <bdi>{lookup.profile.display_name}</bdi> (@{lookup.profile.username})
          </strong>
          <p className="m-0 text-xs text-muted-foreground">
            {lookup.profile.account_type} · {lookup.profile.account_status}
          </p>
        </div>
        <div className="flex flex-wrap gap-3 tabular-nums">
          <Badge variant="info" data-admin-lookup-balance>
            {t('balanceLabel')}: {displayedBalance.toLocaleString(locale)}
          </Badge>
          <Badge variant="outline" data-admin-lookup-lifetime>
            {t('lifetimeLabel')}: {displayedLifetime.toLocaleString(locale)}
          </Badge>
        </div>
      </div>

      {state.error && (
        <Alert role="alert" variant="destructive">
          {t(resolveAdminRewardErrorKey(state.error))}
        </Alert>
      )}
      {state.ok && (
        <Alert role="status" variant="success">
          {t(resolveAdminSuccessMessageKey(state.message))}
        </Alert>
      )}

      <form action={action} className="grid gap-3 sm:grid-cols-[160px_1fr_auto] sm:items-end">
        <input type="hidden" name="seller_public_id" value={lookup.profile.public_id} />
        <input type="hidden" name="idempotency_key" value={idemKey} />
        <div>
          <label htmlFor="admin-adjust-delta" className="mb-1 block text-xs font-semibold text-muted-foreground">
            {t('adminAdjustDeltaLabel')}
          </label>
          <Input
            id="admin-adjust-delta"
            name="delta"
            type="number"
            value={delta}
            onChange={(e) => handleInputEdit(setDelta, e.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor="admin-adjust-reason" className="mb-1 block text-xs font-semibold text-muted-foreground">
            {t('adminAdjustReasonLabel')}
          </label>
          <Input
            id="admin-adjust-reason"
            name="reason"
            value={reason}
            onChange={(e) => handleInputEdit(setReason, e.target.value)}
            minLength={5}
            maxLength={500}
            required
          />
        </div>
        <Button type="submit" variant="primary" disabled={pending}>
          {t('adminAdjustBtn')}
        </Button>
      </form>

      {lookup.activity.length > 0 && (
        <div className="grid gap-1.5">
          {lookup.activity.slice(0, 12).map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 px-3 py-2 text-xs"
            >
              <span className="font-semibold text-foreground">
                {row.entry_type}
                {row.reason ? ` · ${row.reason}` : ''}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {row.points_delta > 0 ? `+${row.points_delta}` : row.points_delta} ·{' '}
                {formatCairoDateShort(row.created_at, locale)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminWelcomeGrantToggleClient({
  enabled,
  points = 250,
  unavailable = false,
}: {
  enabled: boolean | null;
  points?: number;
  unavailable?: boolean;
}) {
  const t = useTranslations('rewards');
  const reasonInputId = useId();
  const [reason, setReason] = useState('');
  const [state, action, pending] = useActionState<AdminRewardActionState, FormData>(
    async (prev, formData) => {
      const res = await toggleWelcomeGrantAction(prev, formData);
      if (res.ok) {
        setReason('');
      }
      return res;
    },
    {},
  );

  const isUnavailable = unavailable || enabled === null;

  return (
    <Card className="grid gap-3 p-4" data-admin-welcome-toggle>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="m-0 text-sm font-bold text-foreground">{t('adminWelcomeToggleHeading')}</h3>
          <p className="m-0 text-xs text-muted-foreground">{t('adminWelcomeToggleNote')}</p>
        </div>
        <Badge
          variant={isUnavailable ? 'destructive' : enabled ? 'success' : 'outline'}
          data-welcome-status={isUnavailable ? 'unavailable' : enabled ? 'on' : 'off'}
        >
          {isUnavailable
            ? t('adminWelcomeStatusUnavailable')
            : enabled
              ? t('adminWelcomeStatusOn', { points })
              : t('adminWelcomeStatusOff')}
        </Badge>
      </div>
      {isUnavailable && (
        <Alert role="alert" variant="destructive">
          {t('welcomeSettingsUnavailable')}
        </Alert>
      )}
      {state.error && (
        <Alert role="alert" variant="destructive">
          {t(resolveAdminRewardErrorKey(state.error))}
        </Alert>
      )}
      {state.ok && (
        <Alert role="status" variant="success">
          {t(resolveAdminSuccessMessageKey(state.message))}
        </Alert>
      )}
      <form action={action} className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <input type="hidden" name="enabled" value={enabled ? 'false' : 'true'} />
        <label htmlFor={reasonInputId} className="sr-only">
          {t('adminWelcomeReasonLabel')}
        </label>
        <Input
          id={reasonInputId}
          name="reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t('adminAdjustReasonLabel')}
          aria-label={t('adminWelcomeReasonLabel')}
          minLength={3}
          disabled={isUnavailable || pending}
          required
        />
        <Button
          type="submit"
          variant={enabled ? 'secondary' : 'primary'}
          disabled={isUnavailable || pending}
        >
          <ShieldCheck size={14} aria-hidden />
          <span>{enabled ? t('adminWelcomeDisableBtn') : t('adminWelcomeEnableBtn')}</span>
        </Button>
      </form>
    </Card>
  );
}

export function AdminAvatarModerationRowClient({ item }: { item: AdminPendingAvatarItem }) {
  const t = useTranslations('rewards');
  const reasonInputId = useId();
  const [reason, setReason] = useState('');
  const [state, action, pending] = useActionState<AdminRewardActionState, FormData>(
    moderateAvatarAction,
    {},
  );

  return (
    <Card className="grid gap-3 p-4 sm:grid-cols-[72px_1fr] sm:items-center" data-admin-avatar-row>
      {/* eslint-disable-next-line @next/next/no-img-element -- MFA-protected admin preview proxy */}
      <img
        src={`/api/admin/avatars/${encodeURIComponent(item.media_id)}`}
        alt={`@${item.username}`}
        width={72}
        height={72}
        className="size-[72px] rounded-full object-cover"
      />
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-sm text-foreground">
            <bdi>{item.display_name}</bdi> (@{item.username})
          </strong>
          <Badge variant="outline">{item.account_type}</Badge>
          <Badge variant="warning">{item.status}</Badge>
        </div>
        {state.error && (
          <Alert role="alert" variant="destructive">
            {t(resolveAdminRewardErrorKey(state.error))}
          </Alert>
        )}
        {state.ok && (
          <Alert role="status" variant="success">
            {t(resolveAdminSuccessMessageKey(state.message))}
          </Alert>
        )}
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <label htmlFor={reasonInputId} className="sr-only">
            {t('adminAvatarReasonLabel')}
          </label>
          <Input
            id={reasonInputId}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t('adminNotePlaceholder')}
            aria-label={t('adminAvatarReasonLabel')}
          />
          <div className="flex flex-wrap gap-2">
            <form action={action}>
              <input type="hidden" name="media_id" value={item.media_id} />
              <input type="hidden" name="decision" value="approve" />
              <Button type="submit" variant="primary" disabled={pending}>
                {t('adminApproveAvatar')}
              </Button>
            </form>
            <form action={action}>
              <input type="hidden" name="media_id" value={item.media_id} />
              <input type="hidden" name="decision" value="reject" />
              <input type="hidden" name="reason" value={reason} />
              <Button type="submit" variant="secondary" disabled={pending}>
                {t('adminRejectAvatar')}
              </Button>
            </form>
            <form action={action}>
              <input type="hidden" name="media_id" value={item.media_id} />
              <input type="hidden" name="decision" value="remove" />
              <input type="hidden" name="reason" value={reason} />
              <Button type="submit" variant="danger" disabled={pending}>
                {t('adminRemoveAvatar')}
              </Button>
            </form>
          </div>
        </div>
      </div>
    </Card>
  );
}

export function AdminRewardLookupForm({
  initialQuery,
  statusFilter,
}: {
  initialQuery: string;
  statusFilter?: string;
}) {
  const t = useTranslations('rewards');
  const lookupInputId = useId();
  return (
    <form method="get" className="flex flex-wrap gap-2">
      {statusFilter && <input type="hidden" name="status" value={statusFilter} />}
      <label htmlFor={lookupInputId} className="sr-only">
        {t('adminLookupInputLabel')}
      </label>
      <Input
        id={lookupInputId}
        name="lookup"
        defaultValue={initialQuery}
        placeholder={t('adminLookupPlaceholder')}
        aria-label={t('adminLookupInputLabel')}
        className="max-w-sm"
      />
      <Button type="submit" variant="secondary">
        <Search size={15} aria-hidden />
        <span>{t('adminLookupBtn')}</span>
      </Button>
    </form>
  );
}
