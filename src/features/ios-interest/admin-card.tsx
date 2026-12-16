import 'server-only';

import { Smartphone } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { fetchSurveyTotals, surveyConfig } from './server';

// Render this only inside the existing MFA + admin authorization gate.
export async function IosInterestAdminCard({ locale }: { locale: string }) {
  if (!surveyConfig()) return null;
  const [t, totals] = await Promise.all([getTranslations('iosInterest'), fetchSurveyTotals()]);
  const count = totals ? totals.yes + totals.web + totals.no_iphone : null;
  const formatter = new Intl.NumberFormat(locale);
  return (
    <Card as="section" aria-labelledby="ios-interest-results" data-ios-interest-results>
      <CardHeader>
        <div>
          <CardTitle id="ios-interest-results" className="flex items-center gap-2">
            <Smartphone size={17} aria-hidden />{t('adminTitle')}
          </CardTitle>
          <CardDescription>{count === null ? t('adminUnavailable') : t('adminResponses', { count })}</CardDescription>
        </div>
      </CardHeader>
      {totals && count !== 0 && (
        <CardContent>
          <dl className="m-0 grid gap-x-5 gap-y-1 sm:grid-cols-3">
            {(['yes', 'web', 'no_iphone'] as const).map(choice => (
              <div key={choice} className="flex items-center justify-between gap-3 border-t border-border/60 py-2.5">
                <dt className="min-w-0 text-sm text-muted-foreground">{t(choice)}</dt>
                <dd data-ios-tally={choice} className="m-0 shrink-0 tabular-nums font-semibold">{formatter.format(totals[choice])}</dd>
              </div>
            ))}
          </dl>
          <p className="m-0 text-xs text-muted-foreground">
            {t('adminSample', { accounts: totals.account_responses, browsers: totals.browser_responses })}
          </p>
        </CardContent>
      )}
    </Card>
  );
}
