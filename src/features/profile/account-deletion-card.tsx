'use client';

import { useActionState, useState, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, CheckCircle2, ChevronDown, Trash2 } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { requestAccountDeletion } from './actions';
import type { AccountDeletionRequest } from './types';
import { ACCOUNT_DELETION_REASON_MAX } from './validation';

function formatRequestDate(iso: string, locale: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(parsed);
}

function subscribeHash(onStoreChange: () => void) {
  window.addEventListener('hashchange', onStoreChange);
  return () => window.removeEventListener('hashchange', onStoreChange);
}

function getHashSnapshot(): boolean {
  return window.location.hash === '#account-deletion';
}

function getServerHashSnapshot(): boolean {
  return false;
}

export function AccountDeletionCard({
  initial,
  loadError = false,
}: {
  initial: AccountDeletionRequest | null;
  loadError?: boolean;
}) {
  const t = useTranslations('account.deletion');
  const locale = useLocale();
  const [state, action, pending] = useActionState(
    requestAccountDeletion.bind(null, locale),
    { request: initial, reason: '' },
  );
  const hashTargeted = useSyncExternalStore(
    subscribeHash,
    getHashSnapshot,
    getServerHashSnapshot,
  );
  const [manualExpanded, setManualExpanded] = useState<boolean | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [reason, setReason] = useState('');

  const activeRequest = state.request?.status === 'pending' ? state.request : null;
  const hasError = Boolean(state.message && state.message !== 'requested');
  const isExpanded = hasError || (manualExpanded ?? hashTargeted);
  const showStaticExpanded = loadError || Boolean(activeRequest);

  function toggleExpanded() {
    const next = !isExpanded;
    setManualExpanded(next);
    if (!next) {
      setConfirmed(false);
      setReason('');
    }
  }

  function collapsePanel() {
    setManualExpanded(false);
    setConfirmed(false);
    setReason('');
  }

  return (
    <section
      id="account-deletion"
      aria-labelledby="account-deletion-heading"
      className={`seller-card account-deletion-card${
        isExpanded || showStaticExpanded ? ' is-expanded' : ''
      }`}
    >
      {showStaticExpanded ? (
        <>
          <div className="account-deletion-header">
            <span className="account-deletion-icon" aria-hidden>
              <Trash2 size={16} />
            </span>
            <div>
              <h2 id="account-deletion-heading">{t('title')}</h2>
              <p className="field-hint">{t('subtitle')}</p>
            </div>
          </div>

          <div className="account-deletion-static-body">
            {loadError ? (
              <p role="alert" className="form-notice">
                {t('loadFailed')}
              </p>
            ) : (
              activeRequest && (
                <div
                  role="status"
                  className="seller-feedback-banner is-success account-deletion-status"
                >
                  <CheckCircle2 size={18} aria-hidden />
                  <div>
                    <p>
                      <strong>{t('pendingHeading')}</strong>
                    </p>
                    <p className="field-hint">
                      {t('pendingBody', {
                        date: `${formatRequestDate(activeRequest.requested_at, locale)} UTC`,
                      })}
                    </p>
                    <p className="field-hint">{t('pendingNextSteps')}</p>
                  </div>
                </div>
              )
            )}
          </div>
        </>
      ) : (
        <>
          <h2 id="account-deletion-heading" className="account-deletion-heading">
            <button
              type="button"
              className="account-deletion-trigger"
              aria-expanded={isExpanded}
              aria-controls="account-deletion-panel"
              onClick={toggleExpanded}
            >
              <span className="account-deletion-icon" aria-hidden>
                <Trash2 size={16} />
              </span>
              <span className="account-deletion-trigger-copy">
                <span className="account-deletion-title">{t('title')}</span>
                <span className="account-deletion-hint">{t('collapsedHint')}</span>
              </span>
              <ChevronDown
                size={18}
                className="account-deletion-chevron"
                aria-hidden
              />
            </button>
          </h2>

          {isExpanded && (
            <div id="account-deletion-panel" className="account-deletion-body">
              <div className="account-deletion-consequences">
                <p className="account-deletion-consequences-title">
                  {t('consequenceHeading')}
                </p>
                <ul>
                  <li>{t('consequenceOffline')}</li>
                  <li>{t('consequenceManual')}</li>
                  <li>{t('consequenceRetention')}</li>
                </ul>
                <Link href="/privacy" className="text-link account-deletion-privacy-link">
                  {t('privacyLink')}
                </Link>
              </div>

              <form action={action} className="account-form account-deletion-form">
                <label htmlFor="deletion-reason">
                  {t('reasonLabel')}{' '}
                  <span className="field-counter" dir="ltr">
                    {reason.length} / {ACCOUNT_DELETION_REASON_MAX}
                  </span>
                </label>
                <textarea
                  id="deletion-reason"
                  name="reason"
                  rows={2}
                  maxLength={ACCOUNT_DELETION_REASON_MAX}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder={t('reasonPlaceholder')}
                />

                <label className="account-deletion-confirm" htmlFor="deletion-confirm">
                  <input
                    id="deletion-confirm"
                    name="confirm"
                    type="checkbox"
                    value="on"
                    checked={confirmed}
                    onChange={(event) => setConfirmed(event.target.checked)}
                    required
                  />
                  <span>{t('confirmLabel')}</span>
                </label>

                <div aria-live="polite" aria-atomic="true">
                  {hasError && (
                    <p role="alert" className="seller-feedback-banner is-error">
                      <AlertTriangle size={16} aria-hidden />
                      <span>{t(`errors.${state.message}`)}</span>
                    </p>
                  )}
                </div>

                <div className="account-deletion-actions">
                  <button
                    type="submit"
                    className="button seller-danger-button"
                    disabled={pending || !confirmed}
                  >
                    {t(pending ? 'submitting' : 'submit')}
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={collapsePanel}
                    disabled={pending}
                  >
                    {t('cancel')}
                  </button>
                </div>
              </form>
            </div>
          )}
        </>
      )}
    </section>
  );
}
