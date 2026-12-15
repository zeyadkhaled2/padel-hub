'use client';

import { startTransition, useActionState, useRef, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export type AdminFeaturedActionResult = {
  status: 'idle' | 'success' | 'error';
  message?: string;
  requestKey?: string;
};

const INITIAL: AdminFeaturedActionResult = { status: 'idle' };

// Native React form actions also reset fields after handled errors. Preserve the
// exact payload for a retry and clear it only after the server confirms success.
function useRetryForm(action: (prev: AdminFeaturedActionResult, data: FormData) => Promise<AdminFeaturedActionResult>) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, dispatch, pending] = useActionState(async (prev: AdminFeaturedActionResult, data: FormData) => {
    try {
      const result = await action(prev, data);
      if (result.status === 'success') ref.current?.reset();
      return result;
    } catch {
      return { status: 'error' as const };
    }
  }, INITIAL);
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const payload = new FormData(event.currentTarget);
    startTransition(() => dispatch(payload));
  }
  return { state, pending, ref, onSubmit };
}

function makeKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}`;
}

export function AdminGrantCreditForm({
  action,
  defaultPeriod,
}: {
  action: (
    state: AdminFeaturedActionResult,
    form: FormData,
  ) => Promise<AdminFeaturedActionResult>;
  defaultPeriod: string;
}) {
  const t = useTranslations('featured');
  const [source, setSource] = useState<string>('complimentary');
  const [idemKey, setIdemKey] = useState<string>(() => makeKey('grant'));

  // Keep the SAME idempotency key across retries and ambiguous/error responses.
  // Rotate ONLY after a confirmed success or when the admin changes inputs (new intent).
  const { state, pending, ref, onSubmit } = useRetryForm(
    async (prev: AdminFeaturedActionResult, form: FormData) => {
      const result = await action(prev, form);
      if (result.status === 'success') {
        setIdemKey(makeKey('grant'));
      }
      return result;
    },
  );

  const isSubscription =
    source === 'subscription_starter' || source === 'subscription_pro';

  function resetKeyForNewIntent() {
    setIdemKey(makeKey('grant'));
  }

  return (
    <form
      ref={ref} onSubmit={onSubmit}
      className="flex flex-col gap-3 rounded-xl border border-border/70 bg-background p-4"
      data-admin-grant-credit-form
    >
      <input type="hidden" name="idempotency_key" value={idemKey} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
          <span>{t('adminCreditSourceLabel')}</span>
          <select
            name="source"
            value={source}
            onChange={(e) => {
              setSource(e.target.value);
              resetKeyForNewIntent();
            }}
            disabled={pending}
            className="min-h-11 rounded-lg border border-border bg-card px-3 text-sm text-foreground"
          >
            <option value="complimentary">{t('sourceComplimentary')}</option>
            <option value="standalone">{t('sourceStandalone')}</option>
            <option value="subscription_starter">{t('sourceSubscriptionStarter')}</option>
            <option value="subscription_pro">{t('sourceSubscriptionPro')}</option>
          </select>
        </label>

        {isSubscription ? (
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
            <span>{t('adminEntitlementPeriodLabel')}</span>
            <input
              type="text"
              name="entitlement_period"
              defaultValue={defaultPeriod}
              pattern="[0-9]{4}-[0-9]{2}"
              placeholder="2026-12"
              required
              disabled={pending}
              onChange={resetKeyForNewIntent}
              className="min-h-11 rounded-lg border border-border bg-card px-3 text-sm text-foreground"
            />
          </label>
        ) : (
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
            <span>{t('adminDurationLabel')}</span>
            <select
              name="duration_hours"
              defaultValue="72"
              disabled={pending}
              onChange={resetKeyForNewIntent}
              className="min-h-11 rounded-lg border border-border bg-card px-3 text-sm text-foreground"
            >
              <option value="72">{t('creditDurationLabel', { days: 3 })}</option>
              <option value="168">{t('creditDurationLabel', { days: 7 })}</option>
            </select>
          </label>
        )}

        {isSubscription ? (
          <p className="m-0 flex items-center rounded-lg border border-border/60 bg-card px-3 py-2 text-xs text-muted-foreground">
            {t('adminMonthlyCalendarHint')}
          </p>
        ) : (
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
            <span>{t('adminExpiresAtLabel')}</span>
            <input
              type="date"
              name="expires_date"
              disabled={pending}
              onChange={resetKeyForNewIntent}
              className="min-h-11 rounded-lg border border-border bg-card px-3 text-sm text-foreground"
            />
          </label>
        )}

        <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
          <span>{t('adminReasonLabel')}</span>
          <input
            type="text"
            name="reason"
            required
            minLength={3}
            maxLength={500}
            placeholder={t('adminReasonPlaceholder')}
            disabled={pending}
            onChange={resetKeyForNewIntent}
            className="min-h-11 rounded-lg border border-border bg-card px-3 text-sm text-foreground"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? t('adminSaving') : t('adminGrantCreditButton')}
        </Button>
        {!pending && state.status !== 'idle' && (
          <p
            role="status"
            className={`text-sm font-medium ${
              state.status === 'error' ? 'text-destructive' : 'text-status-success'
            }`}
          >
            {state.message ?? t(state.status === 'success' ? 'success' : 'error')}
          </p>
        )}
      </div>
    </form>
  );
}

export function AdminRevokeCreditForm({
  creditId,
  action,
}: {
  creditId: string;
  action: (
    state: AdminFeaturedActionResult,
    form: FormData,
  ) => Promise<AdminFeaturedActionResult>;
}) {
  const t = useTranslations('featured');
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState(action, INITIAL);

  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        data-admin-revoke-trigger={creditId}
      >
        {t('adminRevokeCredit')}
      </Button>
    );
  }

  return (
    <form action={submit} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="credit_id" value={creditId} />
      <input
        type="text"
        name="reason"
        required
        minLength={3}
        maxLength={500}
        placeholder={t('adminRevokeReasonPlaceholder')}
        aria-label={t('adminReasonLabel')}
        disabled={pending}
        className="min-h-10 min-w-[180px] flex-1 rounded-lg border border-border bg-card px-2.5 text-xs text-foreground"
      />
      <Button type="submit" variant="danger" size="sm" disabled={pending}>
        {t('adminConfirmRevoke')}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => setOpen(false)}
      >
        {t('cancel')}
      </Button>
      {!pending && state.status === 'error' && (
        <span role="alert" className="text-xs text-destructive">
          {state.message ?? t('error')}
        </span>
      )}
    </form>
  );
}

export function AdminExtendCampaignForm({
  campaignId,
  replacement,
  action,
}: {
  campaignId: string;
  replacement: boolean;
  action: (
    state: AdminFeaturedActionResult,
    form: FormData,
  ) => Promise<AdminFeaturedActionResult>;
}) {
  const t = useTranslations('featured');
  const [open, setOpen] = useState(false);
  const [idemKey, setIdemKey] = useState<string>(() => makeKey('extend'));

  // Keep the SAME idempotency key across retries/errors; rotate ONLY on confirmed success or input change.
  const { state, pending, ref, onSubmit } = useRetryForm(
    async (prev: AdminFeaturedActionResult, form: FormData) => {
      const result = await action(prev, form);
      if (result.status === 'success') {
        setIdemKey(makeKey('extend'));
      }
      return result;
    },
  );

  function resetKeyForNewIntent() {
    setIdemKey(makeKey('extend'));
  }

  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        data-admin-extend-trigger={campaignId}
      >
        {t(replacement ? 'replaceExpired' : 'adminExtendDowntime')}
      </Button>
    );
  }

  return (
    <form
      ref={ref} onSubmit={onSubmit}
      className="flex flex-wrap items-center gap-2"
      data-admin-extend-form={campaignId}
    >
      <p className="w-full text-xs text-muted-foreground">{t('recoveryHint')}</p>
      <input type="hidden" name="replacement" value={replacement ? 'yes' : 'no'} />
      <input name="incident" required minLength={3} maxLength={80} disabled={pending}
        onChange={resetKeyForNewIntent} aria-label={t('incident')} placeholder={t('incident')}
        className="min-h-10 min-w-0 rounded-lg border bg-card px-2 text-xs" />
      <label className="flex flex-wrap items-center gap-1 text-xs">{t('lossStart')}
        <input type="datetime-local" name="loss_start" required disabled={pending}
          onChange={resetKeyForNewIntent} className="min-h-10 rounded-lg border bg-card px-2" />
      </label>
      <input type="hidden" name="campaign_id" value={campaignId} />
      <input type="hidden" name="idempotency_key" value={idemKey} />
      <label className="flex items-center gap-1 text-xs">{t('lostHours')}
      <input
        type="number"
        name="add_hours"
        min={1}
        max={168}
        defaultValue={1}
        required
        disabled={pending}
        onChange={resetKeyForNewIntent}
        aria-label={t('adminExtendHoursLabel')}
        className="min-h-10 w-20 rounded-lg border border-border bg-card px-2 text-xs text-foreground"
      />
      </label>
      <input
        type="text"
        name="reason"
        required
        minLength={3}
        maxLength={500}
        placeholder={t('adminExtendReasonPlaceholder')}
        aria-label={t('adminReasonLabel')}
        disabled={pending}
        onChange={resetKeyForNewIntent}
        className="min-h-10 min-w-[180px] flex-1 rounded-lg border border-border bg-card px-2.5 text-xs text-foreground"
      />
      <Button type="submit" size="sm" disabled={pending}>
        {t(replacement ? 'replaceExpired' : 'adminConfirmExtend')}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => setOpen(false)}
      >
        {t('cancel')}
      </Button>
      {!pending && state.status !== 'idle' && (
        <span
          role="status"
          className={`text-xs ${
            state.status === 'error' ? 'text-destructive' : 'text-status-success'
          }`}
        >
          {state.message ?? t(state.status === 'success' ? 'success' : 'error')}
        </span>
      )}
    </form>
  );
}
