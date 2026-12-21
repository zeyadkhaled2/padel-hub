/* eslint-disable @next/next/no-img-element -- Authorization-checked equipment photos bypass the shared optimizer. */
'use client';

import { useMemo, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Check, Compass, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import type { FeedPostItem } from './feed-store';
import {
  matchRacketsForFinder,
  type FinderBudget,
  type FinderExperience,
  type FinderMatch,
  type FinderStyle,
} from './racket-finder-logic';
import { WhatsAppContactLink } from './whatsapp-contact-link';
import styles from './comparison-finder.module.css';

export {
  matchRacketsForFinder,
  type FinderBudget,
  type FinderExperience,
  type FinderMatch,
  type FinderStyle,
};

export function FindMyRacketDialog({ items }: { items: FeedPostItem[] }) {
  const t = useTranslations('feed');
  const tBuyer = useTranslations('buyer');
  const [open, setOpen] = useState(false);
  const [experience, setExperience] = useState<FinderExperience>('intermediate');
  const [style, setStyle] = useState<FinderStyle>('balanced');
  const [budget, setBudget] = useState<FinderBudget>('any');

  const { matches, isFallback } = useMemo(
    () => matchRacketsForFinder(items, experience, style, budget),
    [items, experience, style, budget],
  );

  const expLabel =
    experience === 'beginner'
      ? t('finderExpBeginner')
      : experience === 'advanced'
        ? t('finderExpAdvanced')
        : t('finderExpIntermediate');
  const styleLabel =
    style === 'control'
      ? t('finderStyleControl')
      : style === 'power'
        ? t('finderStylePower')
        : t('finderStyleBalanced');

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger asChild>
        <button type="button" className="finder-trigger-btn">
          <Compass size={15} aria-hidden />
          <span>{t('finderTrigger')}</span>
        </button>
      </DialogPrimitive.Trigger>

      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="compare-dialog-overlay" />
        <DialogPrimitive.Content className="compare-dialog-content finder-dialog-content">
          <div className="compare-dialog-header">
            <div>
              <DialogPrimitive.Title className="compare-dialog-title">
                {t('finderTitle')}
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="compare-dialog-desc">
                {t('finderSubtitle')}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                className="compare-dialog-close"
                aria-label={t('finderClose')}
              >
                <X size={18} aria-hidden />
              </button>
            </DialogPrimitive.Close>
          </div>

          <div className="finder-questions">
            <div className="finder-group">
              <span className="finder-group-label">{t('finderExpLabel')}</span>
              <div className="finder-pills" role="group" aria-label={t('finderExpLabel')}>
                {(
                  [
                    ['beginner', t('finderExpBeginner')],
                    ['intermediate', t('finderExpIntermediate')],
                    ['advanced', t('finderExpAdvanced')],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={experience === val}
                    className={`finder-pill ${styles.finderPill}`}
                    onClick={() => setExperience(val)}
                  >
                    {experience === val && <Check size={14} aria-hidden />}
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="finder-group">
              <span className="finder-group-label">{t('finderStyleLabel')}</span>
              <div className="finder-pills" role="group" aria-label={t('finderStyleLabel')}>
                {(
                  [
                    ['control', t('finderStyleControl')],
                    ['balanced', t('finderStyleBalanced')],
                    ['power', t('finderStylePower')],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={style === val}
                    className={`finder-pill ${styles.finderPill}`}
                    onClick={() => setStyle(val)}
                  >
                    {style === val && <Check size={14} aria-hidden />}
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="finder-group">
              <span className="finder-group-label">{t('finderBudgetLabel')}</span>
              <div className="finder-pills" role="group" aria-label={t('finderBudgetLabel')}>
                {(
                  [
                    ['low', t('finderBudgetLow')],
                    ['mid', t('finderBudgetMid')],
                    ['high', t('finderBudgetHigh')],
                    ['any', t('finderBudgetAny')],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={budget === val}
                    className={`finder-pill ${styles.finderPill}`}
                    onClick={() => setBudget(val)}
                  >
                    {budget === val && <Check size={14} aria-hidden />}
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="finder-results">
            <h3 className="finder-results-heading">
              {isFallback ? t('finderAlternativesHeading') : t('finderMatchesHeading')}
            </h3>
            {isFallback && matches.length > 0 && (
              <p className="finder-insufficient-note">{t('finderInsufficientNote')}</p>
            )}
            {matches.length === 0 ? (
              <div className={styles.finderEmpty}>
                <p className="finder-empty-note">{t('finderEmpty')}</p>
                <Button asChild variant="secondary" size="sm">
                  <Link
                    href={{ pathname: '/', query: { category: 'rackets' }, hash: 'equipment-heading' }}
                    prefetch={false}
                    onClick={() => setOpen(false)}
                  >
                    {t('finderBrowseRackets')}
                  </Link>
                </Button>
              </div>
            ) : (
              <ul className="finder-match-list">
                {matches.map(({ item, budgetMatched, shapeMatched, weightMatched, missingSpecs }) => {
                  const reasons: string[] = [];
                  if (budgetMatched && budget !== 'any') reasons.push(t('finderReasonBudget'));
                  if (shapeMatched && item.shapeLabel) {
                    reasons.push(t('finderReasonShape', { shape: item.shapeLabel, style: styleLabel }));
                  }
                  if (weightMatched && item.weightLabel) {
                    reasons.push(t('finderReasonWeight', { weight: item.weightLabel, exp: expLabel }));
                  }
                  if (missingSpecs) reasons.push(t('finderReasonNoSpecs'));

                  return (
                    <li key={item.id} className="finder-match-card">
                      {item.mediaIds[0] ? (
                        <img
                          src={`/api/media/${item.mediaIds[0]}?listing=${item.id}&variant=thumb`}
                          alt=""
                          width={56}
                          height={56}
                          loading="lazy"
                          decoding="async"
                          className="finder-match-thumb"
                        />
                      ) : (
                        <span className="finder-match-thumb is-empty" aria-hidden />
                      )}
                      <div className="finder-match-body">
                        <Link
                          href={`/equipment/${item.id}`}
                          className="finder-match-title"
                          onClick={() => setOpen(false)}
                        >
                          <bdi>{item.title}</bdi>
                        </Link>
                        <div className="finder-match-meta">
                          <strong>{item.priceLabel}</strong>
                          <span> · {item.conditionLabel}</span>
                          <span> · {item.locationLabel}</span>
                        </div>
                        {reasons.length > 0 && (
                          <p className="finder-match-reasons">{reasons.join(' · ')}</p>
                        )}
                      </div>
                      <div className="finder-match-actions">
                        <Button asChild variant="secondary" size="sm">
                          <Link href={`/equipment/${item.id}`} onClick={() => setOpen(false)}>
                            {t('compareViewListing')}
                          </Link>
                        </Button>
                        <WhatsAppContactLink
                          listingId={item.id}
                          href={item.whatsappHref}
                          className="finder-wa-btn"
                        >
                          {tBuyer('whatsapp')}
                        </WhatsAppContactLink>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
