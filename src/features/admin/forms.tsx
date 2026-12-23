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
import { formatIdentityBrand, type FeaturedIdentityChange } from './featured-state';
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
  identityChange = null,
  advanceByDefault = false,
}: {
  action: (state: ReviewDecisionState, form: FormData) => Promise<ReviewDecisionState>;
  removal?: boolean;
  identityChange?: FeaturedIdentityChange | null;
  advanceByDefault?: boolean;
}) {
  const t = useTranslations('admin');
  const featured = useTranslations('featured');
  const photos = useTranslations('photos');
  const [state, submit, busy] = useActionState(action, {});

  const prevCategory = identityChange
    ? photos.has(identityChange.previous.category)
      ? photos(identityChange.previous.category)
      : identityChange.previous.category
    : '';
  const nextCategory = identityChange
    ? photos.has(identityChange.proposed.category)
      ? photos(identityChange.proposed.category)
      : identityChange.proposed.category
    : '';

  return (
    <form action={submit} className="flex flex-col gap-3" aria-busy={busy} data-review-form>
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
      {!removal && identityChange && (
        <fieldset
          className="flex flex-col gap-2 rounded-xl border border-status-warn/50 bg-status-warn-bg p-3.5 text-sm"
          data-featured-identity-review
        >
          <legend className="px-1 font-bold text-foreground">
            {featured('identityChangeHeading')}
          </legend>
          <p className="text-muted-foreground">{featured('identityChangeHint')}</p>
          <div className="flex flex-col gap-1 rounded-lg bg-background/80 p-2.5 text-xs">
            <p>
              {featured('identityPrevious', {
                category: prevCategory,
                brand: formatIdentityBrand(identityChange.previous),
                model: identityChange.previous.model || '—',
              })}
            </p>
            <p className="font-semibold text-foreground">
              {featured('identityProposed', {
                category: nextCategory,
                brand: formatIdentityBrand(identityChange.proposed),
                model: identityChange.proposed.model || '—',
              })}
            </p>
          </div>
          <div className="flex flex-col gap-1.5 pt-1">
            <label className="flex min-h-9 cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="boostDecision"
                value="keep"
                defaultChecked={state.boostDecision === 'keep'}
                disabled={busy || state.message === 'conflict'}
              />
              <span>{featured('identityDecisionKeep')}</span>
            </label>
            <label className="flex min-h-9 cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="boostDecision"
                value="revoke"
                defaultChecked={state.boostDecision === 'revoke'}
                disabled={busy || state.message === 'conflict'}
              />
              <span>{featured('identityDecisionRevoke')}</span>
            </label>
          </div>
        </fieldset>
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
      {!removal && (
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-background px-3 py-2 text-sm">
          <input type="checkbox" name="advance" value="1" defaultChecked={state.advance ?? advanceByDefault} disabled={busy || state.message === 'conflict'} className="size-4 shrink-0 accent-primary" />
          <span className="flex flex-col gap-0.5">
            <span className="font-semibold">{t('workbench.advance')}</span>
            <span className="text-xs text-muted-foreground">{t('workbench.advanceHint')}</span>
          </span>
        </label>
      )}
      <div className="mt-1 flex flex-wrap gap-2.5">
        {!removal && (
          <Button
            type="submit"
            name="intent"
            value="approve"
            disabled={busy || state.message === 'conflict'}
          >
            {t('approve')}
          </Button>
        )}
        <Button
          type="submit"
          name="intent"
          value={removal ? 'remove' : 'reject'}
          disabled={busy || state.message === 'conflict'}
          variant={removal ? 'destructive' : 'outline'}
          className={removal ? undefined : 'text-status-danger'}
        >
          {t(removal ? 'inventory.remove' : 'reject')}
        </Button>
      </div>
    </form>
  );
}
