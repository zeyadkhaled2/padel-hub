'use client';

import { useActionState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { MODERATION_NOTE_MAX_LENGTH } from '@/lib/domain/equipment';
import { verifyAdmin } from './actions';
import type { ReviewDecisionState } from './types';

export function MfaForm({ factor }: { factor?: string }) {
  const t = useTranslations('admin');
  const locale = useLocale();
  const [state, action, busy] = useActionState(verifyAdmin.bind(null, locale), {});

  return (
    <form action={action} className="flex flex-col gap-3.5">
      {state.message && (
        <Alert role="alert" variant="destructive">
          {t(state.message)}
        </Alert>
      )}
      {state.secret && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">{t('setupHint')}</p>
          <code
            className="select-all rounded-xl border border-border bg-background px-3.5 py-3 text-sm [overflow-wrap:anywhere]"
            data-testid="mfa-secret"
          >
            {state.secret}
          </code>
        </div>
      )}
      {factor || state.factor ? (
        <>
          <input name="factor" type="hidden" value={factor || state.factor} />
          <div className="flex flex-col gap-2">
            <Label htmlFor="mfa-code">{t('code')}</Label>
            <Input
              id="mfa-code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
            />
          </div>
          <Button type="submit" name="intent" value="verify" disabled={busy} className="self-start">
            {t('verify')}
          </Button>
        </>
      ) : (
        <Button type="submit" name="intent" value="enroll" disabled={busy} className="self-start">
          {t('enroll')}
        </Button>
      )}
    </form>
  );
}

export function ReviewForm({
  action,
  removal = false,
}: {
  action: (state: ReviewDecisionState, form: FormData) => Promise<ReviewDecisionState>;
  removal?: boolean;
}) {
  const t = useTranslations('admin');
  const [state, submit, busy] = useActionState(action, {});

  return (
    <form action={submit} className="flex flex-col gap-3">
      {state.message && (
        <Alert role="alert" variant="destructive">
          {t(state.message)}
        </Alert>
      )}
      {state.message === 'conflict' && (
        <a href="" className="text-sm font-semibold text-primary underline underline-offset-4">
          {t('reload')}
        </a>
      )}
      {removal && (
        <Alert variant="warning">{t('inventory.removeHint')}</Alert>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor="reason">{t(removal ? 'inventory.removeReason' : 'reason')}</Label>
        <Textarea
          id="reason"
          name="reason"
          defaultValue={state.reason}
          maxLength={MODERATION_NOTE_MAX_LENGTH}
          rows={3}
          required={removal}
        />
      </div>
      <div className="mt-1 flex flex-wrap gap-2.5">
        {!removal && (
          <Button
            type="submit"
            name="intent"
            value="approve"
            disabled={busy || state.message === 'conflict'}
            className="bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {t('approve')}
          </Button>
        )}
        <Button
          type="submit"
          name="intent"
          value={removal ? 'remove' : 'reject'}
          disabled={busy || state.message === 'conflict'}
          variant="destructive"
        >
          {t(removal ? 'inventory.remove' : 'reject')}
        </Button>
      </div>
    </form>
  );
}
