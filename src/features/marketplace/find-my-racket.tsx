'use client';

import { useEffect, useMemo, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Compass, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { MediaImage } from '@/components/ui/media-image';
import { Link } from '@/i18n/navigation';
import { formatAmount } from '@/lib/format';
import type { FinderListing } from './finder-inventory';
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

export function FindMyRacketDialog() {
  const locale = useLocale();
  const market = useTranslations('market');
  const editor = useTranslations('listingEditor');
  const account = useTranslations('account');
  const t = useTranslations('feed');
  const tBuyer = useTranslations('buyer');
  const [open, setOpen] = useState(false);
  const [experience, setExperience] = useState<FinderExperience>('intermediate');
  const [style, setStyle] = useState<FinderStyle>('balanced');
  const [budget, setBudget] = useState<FinderBudget>('any');

  const [inventory, setInventory] = useState<FinderListing[] | 'error' | null>(null);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let disposed = false;
    async function load() {
      try {
        const response = await fetch('/api/racket-finder', { signal: controller.signal });
        if (!response.ok) throw new Error('Unavailable');
        const rows: FinderListing[] = await response.json();
        if (!Array.isArray(rows)) throw new Error('Invalid response');
        if (!disposed) setInventory(rows);
      } catch {
        if (!disposed) setInventory('error');
      } finally {
        clearTimeout(timeout);
      }
    }
    void load();
    return () => {
      disposed = true;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [open]);

  const items = useMemo(() => Array.isArray(inventory) ? inventory.map((ad) => ({
    id: ad.id,
    title: ad.title,
    category: ad.category,
    priceEgp: ad.price_egp,
    priceLabel: ad.price_egp === null ? editor('swap') : market('price', { amount: formatAmount(ad.price_egp, locale) }),
    conditionLabel: editor(ad.condition),
    locationLabel: ad.zone_slug && ad.zone_slug !== 'other'
      ? account(`zones.${ad.zone_slug}`) : account(`governorates.${ad.governorate_slug}`),
    racketShape: ad.racket_shape,
    racketWeightGrams: ad.racket_weight_grams,
    shapeLabel: ad.racket_shape ? editor(`shapes.${ad.racket_shape}`) : null,
    weightLabel: ad.racket_weight_grams ? `${ad.racket_weight_grams} g` : null,
    mediaIds: ad.media_ids,
    whatsappHref: `/api/contact/${ad.id}?locale=${locale}`,
  })) : [], [inventory, account, editor, market, locale]);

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
    <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (next) setInventory(null); setOpen(next); }}>
      <DialogPrimitive.Trigger asChild>
        <button type="button" className="finder-trigger-btn">
          <Compass size={18} aria-hidden />
          <span>{t('finderTrigger')}</span>
        </button>
      </DialogPrimitive.Trigger>

      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="compare-dialog-overlay" />
        <DialogPrimitive.Content className="compare-dialog-content finder-dialog-content">
          <div className={`compare-dialog-header ${styles.finderHeader}`}>
            <div className={styles.finderTitleRow}>
              <DialogPrimitive.Title className="compare-dialog-title">
                {t('finderTitle')}
              </DialogPrimitive.Title>
              <DialogPrimitive.Close asChild>
                <button
                  type="button"
                  className={`compare-dialog-close ${styles.finderClose}`}
                  aria-label={t('finderClose')}
                >
                  <X size={18} aria-hidden />
                </button>
              </DialogPrimitive.Close>
            </div>
            <DialogPrimitive.Description className={`compare-dialog-desc ${styles.finderDesc}`}>
              {t('finderSubtitle')}
            </DialogPrimitive.Description>
          </div>

          <div className="finder-questions">
            <div className="finder-group">
              <span className="finder-group-label">{t('finderExpLabel')}</span>
              <div className={`finder-pills ${styles.finderGrid3}`} role="group" aria-label={t('finderExpLabel')}>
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
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="finder-group">
              <span className="finder-group-label">{t('finderStyleLabel')}</span>
              <div className={`finder-pills ${styles.finderGrid3}`} role="group" aria-label={t('finderStyleLabel')}>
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
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="finder-group">
              <span className="finder-group-label">{t('finderBudgetLabel')}</span>
              <div className={`finder-pills ${styles.finderGrid4}`} role="group" aria-label={t('finderBudgetLabel')}>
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
                    <span>{label}</span>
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
            {inventory === null ? (
              <p role="status">{t('finderLoading')}</p>
            ) : matches.length === 0 ? (
              <div className={styles.finderEmpty}>
                <p className="finder-empty-note">{inventory === 'error' ? t('finderUnavailable') : t('finderEmpty')}</p>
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
                      <Link
                        href={`/equipment/${item.id}`}
                        className="finder-match-thumb-link"
                        tabIndex={-1}
                        aria-hidden="true"
                        onClick={() => setOpen(false)}
                      >
                        {item.mediaIds[0] ? (
                          <MediaImage
                            src={`/api/media/${item.mediaIds[0]}?listing=${item.id}&variant=thumb`}
                            alt=""
                            width={52}
                            height={52}
                            iconSize={18}
                            className="finder-match-thumb"
                          />
                        ) : (
                          <span className="finder-match-thumb is-empty" />
                        )}
                      </Link>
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
                        <WhatsAppContactLink
                          listingId={item.id}
                          href={item.whatsappHref}
                          className="finder-wa-btn"
                        >
                          {tBuyer('whatsapp')}
                        </WhatsAppContactLink>
                        <Link
                          href={`/equipment/${item.id}`}
                          className={styles.finderViewLink}
                          onClick={() => setOpen(false)}
                        >
                          {t('compareViewListing')}
                        </Link>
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
