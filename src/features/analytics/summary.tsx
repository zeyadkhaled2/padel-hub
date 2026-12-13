import { getLocale, getTranslations } from 'next-intl/server';
import { BarChart3 } from 'lucide-react';
import { verifiedClient } from '@/server/supabase/server';
import { parseListingMetrics } from './validation';

export async function AnalyticsSummary({
  admin = false,
  compact = false,
}: {
  admin?: boolean;
  compact?: boolean;
}) {
  const t = await getTranslations('analytics');
  const locale = await getLocale();
  const client = await verifiedClient();
  if (!client) return null;

  const { data, error } = await client.rpc('get_listing_metrics', { p_admin: admin });
  const metrics = error ? null : parseListingMetrics(data, admin);

  if (compact && !admin) {
    return (
      <section aria-label={t('title')} className="seller-analytics-summary">
        <div className="seller-analytics-summary-left">
          <span className="seller-analytics-summary-icon" aria-hidden>
            <BarChart3 size={15} />
          </span>
          <h2 className="seller-analytics-summary-title">{t('title')}</h2>
        </div>

        {!metrics ? (
          <p role="status" className="field-hint">
            {t('unavailable')}
          </p>
        ) : (
          <dl className="seller-analytics-summary-metrics">
            <div className="seller-analytics-summary-stat">
              <dd>{metrics.views.toLocaleString(locale)}</dd>
              <dt>{t('views')}</dt>
            </div>
          </dl>
        )}
      </section>
    );
  }

  return (
    <section aria-label={t('title')} className="disclosure seller-analytics-card">
      <div className="seller-analytics-head">
        <div className="detail-panel-head seller-analytics-title-wrap">
          <span className="detail-panel-icon" aria-hidden>
            <BarChart3 size={18} />
          </span>
          <div>
            <h2>{t('title')}</h2>
            <p className="detail-panel-subtitle">{t(admin ? 'adminHint' : 'hint')}</p>
          </div>
        </div>

        {!metrics ? (
          <p role="status" className="field-hint">
            {t('unavailable')}
          </p>
        ) : (
          <dl className="seller-analytics-metrics">
            <div className="seller-metric-pill">
              <dt>{t('views')}</dt>
              <dd>{metrics.views.toLocaleString(locale)}</dd>
            </div>
            {metrics.scope === 'admin' && (
              <div className="seller-metric-pill">
                <dt>{t('contacts')}</dt>
                <dd>{metrics.contacts.toLocaleString(locale)}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
      <p className="field-hint seller-analytics-notice">{t('notice')}</p>
    </section>
  );
}
