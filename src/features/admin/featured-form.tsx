'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export function FeaturedForm({
  action,
  active,
  interval,
  disabledStart = false,
  identityUnconfirmed = false,
}: {
  action: (state: string, form: FormData) => Promise<string>;
  active: boolean;
  interval?: number;
  disabledStart?: boolean;
  identityUnconfirmed?: boolean;
}) {
  const [result, submit, pending] = useActionState(action, '');
  const t = useTranslations('featured');
  return (
    <form action={submit} className="flex flex-wrap items-center gap-2">
      {interval ? (
        <>
          <select
            key={interval}
            className="min-h-11 rounded-lg border bg-background p-2"
            name="value"
            defaultValue={interval}
            aria-label={t('settings')}
            disabled={pending}
          >
            {[5, 10, 15, 30, 60].map((n) => (
              <option key={n} value={n}>
                {t('minutes', { n })}
              </option>
            ))}
          </select>
          <Button type="submit" disabled={pending}>
            {t('apply')}
          </Button>
        </>
      ) : identityUnconfirmed ? (
        <>
          <Button type="submit" name="value" value="identity_keep" disabled={pending}>
            {t('keepBoost')}
          </Button>
          <Button type="submit" variant="outline" name="value" value="identity_revoke" disabled={pending}>
            {t('endBoost')}
          </Button>
        </>
      ) : active ? (
        <Button type="submit" variant="outline" name="value" value="0" disabled={pending}>
          {t('stop')}
        </Button>
      ) : (
        [3, 7].map((n) => (
          <Button key={n} type="submit" name="value" value={n} disabled={pending || disabledStart}>
            {t('start', { n })}
          </Button>
        ))
      )}
      {!pending && result && (
        <p className="w-full text-sm" role="status">
          {t(result === 'success' ? 'success' : 'error')}
        </p>
      )}
    </form>
  );
}

export function RuntimeForm({ action, enabled }: {
  action: (state: string, form: FormData) => Promise<string>;
  enabled: boolean;
}) {
  const [result, submit, pending] = useActionState(action, '');
  const t = useTranslations('featured');
  return (
    <form action={submit} className="flex flex-wrap items-center gap-2 border-t pt-3" data-runtime-form>
      <input type="hidden" name="value" value="toggle" />
      <input name="reason" required minLength={3} maxLength={500} disabled={pending}
        className="min-h-11 min-w-0 flex-1 rounded-lg border bg-background p-2"
        placeholder={t('adminReasonLabel')} aria-label={t('adminReasonLabel')} />
      <Button type="submit" disabled={pending}>{t(enabled ? 'stopDelivery' : 'startDelivery')}</Button>
      {result && <span role="status">{t(result === 'stale' ? 'runtimeStale' : result === 'success' ? 'success' : 'error')}</span>}
    </form>
  );
}
