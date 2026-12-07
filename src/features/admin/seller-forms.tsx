'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { MODERATION_NOTE_MAX_LENGTH, type AccountStatus, type AccountType } from '@/lib/domain/equipment';
import {
  SELLER_LIMIT_OVERRIDE_MAX,
  SELLER_LIMIT_OVERRIDE_MIN,
  type SellerActionState,
} from './sellers';

type BoundSellerAction = (state: SellerActionState, form: FormData) => Promise<SellerActionState>;

export function SellerAccountTypeForm({
  currentType,
  individualDefault,
  businessDefault,
  overrideLimit,
  usedCount,
  action,
}: {
  currentType: AccountType;
  individualDefault: number;
  businessDefault: number;
  overrideLimit: number | null;
  usedCount: number;
  action: BoundSellerAction;
}) {
  const t = useTranslations('admin.sellers');
  const p = useTranslations('account');
  const [state, submit, busy] = useActionState(action, {});
  const targetType: AccountType = currentType === 'individual' ? 'business' : 'individual';
  const resultingDefault = targetType === 'business' ? businessDefault : individualDefault;
  const resultingEffective = overrideLimit ?? resultingDefault;
  const stale = state.message === 'conflict';

  return (
    <form action={submit} className="flex min-w-0 flex-col gap-3">
      <input type="hidden" name="accountType" value={targetType} />
      {state.message && (
        <Alert role="alert" variant="destructive">
          {t(`errors.${state.message}`)}
        </Alert>
      )}
      {stale && (
        <a href="" className="text-link">
          {t('reloadSeller')}
        </a>
      )}
      <p className="text-sm text-muted-foreground">
        {t('accountTypeSummary', {
          current: p(currentType),
          target: p(targetType),
          resultingLimit: resultingEffective,
          used: usedCount,
        })}
      </p>
      <Alert variant="info" className="font-medium">
        {t('businessDisclaimer')}
      </Alert>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="seller-account-type-reason">{t('reasonLabel')}</Label>
        <Textarea
          id="seller-account-type-reason"
          name="reason"
          defaultValue={state.reason}
          maxLength={MODERATION_NOTE_MAX_LENGTH}
          rows={2}
          required
        />
      </div>
      <div className="mt-1 flex flex-wrap gap-2.5">
        <Button type="submit" disabled={busy || stale}>
          {targetType === 'business' ? t('switchToBusiness') : t('switchToPersonal')}
        </Button>
      </div>
    </form>
  );
}

export function SellerAllowanceForm({
  defaultLimit,
  overrideLimit,
  effectiveLimit,
  usedCount,
  remainingCount,
  action,
}: {
  defaultLimit: number;
  overrideLimit: number | null;
  effectiveLimit: number;
  usedCount: number;
  remainingCount: number;
  action: BoundSellerAction;
}) {
  const t = useTranslations('admin.sellers');
  const [state, submit, busy] = useActionState(action, {});
  const stale = state.message === 'conflict';

  return (
    <form action={submit} className="flex min-w-0 flex-col gap-3">
      {state.message && (
        <Alert role="alert" variant="destructive">
          {t(`errors.${state.message}`)}
        </Alert>
      )}
      {stale && (
        <a href="" className="text-link">
          {t('reloadSeller')}
        </a>
      )}
      <p className="text-sm text-muted-foreground">
        {t('allowanceHint', {
          defaultLimit,
          effectiveLimit,
          used: usedCount,
          remaining: remainingCount,
          min: SELLER_LIMIT_OVERRIDE_MIN,
          max: SELLER_LIMIT_OVERRIDE_MAX,
        })}
      </p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="seller-limit-override">{t('customAllowanceLabel')}</Label>
        <Input
          id="seller-limit-override"
          name="limitOverride"
          type="number"
          inputMode="numeric"
          min={SELLER_LIMIT_OVERRIDE_MIN}
          max={SELLER_LIMIT_OVERRIDE_MAX}
          step={1}
          defaultValue={state.limitInput ?? (overrideLimit === null ? '' : String(overrideLimit))}
          placeholder={t('customAllowancePlaceholder', { min: SELLER_LIMIT_OVERRIDE_MIN, max: SELLER_LIMIT_OVERRIDE_MAX })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="seller-allowance-reason">{t('reasonLabel')}</Label>
        <Textarea
          id="seller-allowance-reason"
          name="reason"
          defaultValue={state.reason}
          maxLength={MODERATION_NOTE_MAX_LENGTH}
          rows={2}
          required
        />
      </div>
      <div className="mt-1 flex flex-wrap gap-2.5">
        <Button
          type="submit"
          name="intent"
          value="set"
          disabled={busy || stale}
        >
          {t('saveAllowance')}
        </Button>
        {overrideLimit !== null && (
          <Button
            type="submit"
            name="intent"
            value="reset"
            variant="outline"
            disabled={busy || stale}
          >
            {t('resetAllowance', { defaultLimit })}
          </Button>
        )}
      </div>
    </form>
  );
}

export function SellerModerationForm({
  currentStatus,
  action,
}: {
  currentStatus: AccountStatus;
  action: BoundSellerAction;
}) {
  const t = useTranslations('admin.sellers');
  const [state, submit, busy] = useActionState(action, {});
  const stale = state.message === 'conflict';

  if (currentStatus === 'suspended') {
    return (
      <div className="flex flex-col gap-2.5">
        <Alert variant="warning">{t('suspendedLockedNotice')}</Alert>
        <p className="text-sm text-muted-foreground">{t('restorationDeferredNotice')}</p>
      </div>
    );
  }

  return (
    <form action={submit} className="flex min-w-0 flex-col gap-3.5">
      {state.message && (
        <Alert role="alert" variant="destructive">
          {t(`errors.${state.message}`)}
        </Alert>
      )}
      {stale && (
        <a href="" className="text-link">
          {t('reloadSeller')}
        </a>
      )}
      <div className="flex min-w-0 flex-col gap-1.5 rounded-xl bg-status-warn-bg p-4 text-[13.5px] text-status-warn [overflow-wrap:anywhere]">
        <p><strong>{t('moderationConsequencesTitle')}</strong></p>
        <p>{t('moderationConsequencesBody')}</p>
        <p className="text-xs opacity-90">{t('restorationDeferredNotice')}</p>
      </div>

      {currentStatus === 'active' ? (
        <fieldset className="m-0 flex max-w-full min-w-0 flex-col gap-2.5 rounded-xl border border-border p-3.5">
          <legend className="px-1.5 text-[13.5px] font-semibold">{t('moderationActionLegend')}</legend>
          <label className="flex min-h-11 min-w-0 cursor-pointer items-start gap-2.5 py-1">
            <input
              type="radio"
              name="targetStatus"
              value="hidden"
              defaultChecked={state.targetStatus !== 'suspended'}
              className="mt-1 shrink-0"
            />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <strong>{t('hideSellerAction')}</strong>
              <small className="mt-0.5 block text-[12.5px] text-muted-foreground">{t('hideSellerHint')}</small>
            </span>
          </label>
          <label className="flex min-h-11 min-w-0 cursor-pointer items-start gap-2.5 py-1">
            <input
              type="radio"
              name="targetStatus"
              value="suspended"
              defaultChecked={state.targetStatus === 'suspended'}
              className="mt-1 shrink-0"
            />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <strong>{t('suspendSellerAction')}</strong>
              <small className="mt-0.5 block text-[12.5px] text-muted-foreground">{t('suspendSellerHint')}</small>
            </span>
          </label>
        </fieldset>
      ) : (
        <>
          <Alert variant="warning">{t('hiddenEscalateNotice')}</Alert>
          <input type="hidden" name="targetStatus" value="suspended" />
        </>
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="seller-moderation-reason">{t('moderationReasonLabel')}</Label>
        <Textarea
          id="seller-moderation-reason"
          name="reason"
          defaultValue={state.reason}
          maxLength={MODERATION_NOTE_MAX_LENGTH}
          rows={3}
          required
        />
      </div>

      <label className="flex min-h-11 min-w-0 cursor-pointer items-start gap-2.5 py-1.5 text-[13.5px]">
        <input type="checkbox" name="confirmModeration" value="yes" required className="mt-1 shrink-0" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{t('moderationConfirmCheckbox')}</span>
      </label>

      <div className="flex flex-wrap gap-2.5">
        <Button type="submit" variant="destructive" disabled={busy || stale}>
          {currentStatus === 'hidden' ? t('confirmSuspendAction') : t('confirmModerationAction')}
        </Button>
      </div>
    </form>
  );
}
