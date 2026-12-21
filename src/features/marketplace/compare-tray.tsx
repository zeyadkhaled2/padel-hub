/* eslint-disable @next/next/no-img-element -- Authorization-checked equipment photos bypass the shared optimizer. */
'use client';

import { useState, useSyncExternalStore } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { MessageCircle, Scale, Trash2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import {
  clearCompareItems,
  getCompareServerSnapshot,
  getCompareSnapshot,
  getCompareLimitSnapshot,
  removeCompareItem,
  subscribeCompare,
} from './compare-store';
import { WhatsAppContactLink } from './whatsapp-contact-link';
import styles from './comparison-finder.module.css';

export function CompareTray() {
  const t = useTranslations('feed');
  const tBuyer = useTranslations('buyer');
  const items = useSyncExternalStore(
    subscribeCompare,
    getCompareSnapshot,
    getCompareServerSnapshot,
  );
  const atLimit = useSyncExternalStore(subscribeCompare, getCompareLimitSnapshot, () => false);
  const [open, setOpen] = useState(false);
  const [highlightDiffs, setHighlightDiffs] = useState(true);

  if (items.length === 0) return null;

  function handleRemove(id: string) {
    if (items.length === 1) setOpen(false);
    removeCompareItem(id);
  }

  const rows: { label: string; getValue: (item: (typeof items)[number]) => string | null }[] = [
    { label: t('comparePrice'), getValue: (item) => item.priceLabel },
    { label: t('compareCondition'), getValue: (item) => item.conditionLabel },
    { label: t('compareBrandModel'), getValue: (item) => item.brandModel },
    { label: t('compareShape'), getValue: (item) => item.shapeLabel },
    { label: t('compareWeight'), getValue: (item) => item.weightLabel },
    { label: t('compareYear'), getValue: (item) => item.yearLabel },
    { label: t('compareSize'), getValue: (item) => item.shoeSizeLabel },
    { label: t('compareOffer'), getValue: (item) => item.offerLabel },
    { label: t('compareSwap'), getValue: (item) => item.swapPreference },
    { label: t('compareLocation'), getValue: (item) => item.locationLabel },
  ];

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <aside className={`compare-tray ${styles.tray}`} aria-label={t('compareTitle')}>
        {atLimit && (
          <p role="status" className={styles.limitNote}>{t('compareMaxNote')}</p>
        )}
        <div className="compare-tray-info">
          <Scale size={16} aria-hidden className="shrink-0 text-primary" />
          <span className="compare-tray-count">{t('compareCount', { count: items.length })}</span>
          <div className={`compare-tray-chips ${styles.trayChips}`}>
            {items.map((item) => (
              <span key={item.id} className="compare-tray-chip">
                <bdi className="truncate max-w-28">{item.title}</bdi>
                <button
                  type="button"
                  className="compare-tray-chip-remove"
                  aria-label={t('compareAdded', { title: item.title })}
                  onClick={() => handleRemove(item.id)}
                >
                  <X size={12} aria-hidden />
                </button>
              </span>
            ))}
          </div>
        </div>
        <div className="compare-tray-actions">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => clearCompareItems()}
          >
            {t('compareClear')}
          </Button>
          <DialogPrimitive.Trigger asChild>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={items.length < 2}
            >
              {t('compareOpen')}
            </Button>
          </DialogPrimitive.Trigger>
        </div>
      </aside>

      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="compare-dialog-overlay" />
        <DialogPrimitive.Content className={`compare-dialog-content ${styles.comparison}`}>
          <div className="compare-dialog-header">
            <div>
              <DialogPrimitive.Title className="compare-dialog-title">
                {t('compareTitle')}
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="compare-dialog-desc">
                {t('compareSubtitle')}
              </DialogPrimitive.Description>
            </div>
            <div className="compare-dialog-header-actions">
              {items.length > 1 && (
                <button
                  type="button"
                  className={`compare-diff-toggle ${highlightDiffs ? 'is-active' : ''}`}
                  aria-pressed={highlightDiffs}
                  onClick={() => setHighlightDiffs((prev) => !prev)}
                >
                  {t('compareHighlightDiffs')}
                </button>
              )}
              <DialogPrimitive.Close asChild>
                <button
                  type="button"
                  className="compare-dialog-close"
                  aria-label={t('compareClose')}
                >
                  <X size={18} aria-hidden />
                </button>
              </DialogPrimitive.Close>
            </div>
          </div>

          <p className={styles.scrollHint}>{t('compareScrollHint')}</p>
          <div
            className={`compare-table-wrap ${styles.tableScroll}`}
            role="region"
            aria-label={t('compareTitle')}
            tabIndex={0}
          >
            <table className="compare-table">
              <thead>
                <tr>
                  <th scope="col" className="compare-spec-col" />
                  {items.map((item) => (
                    <th key={item.id} scope="col" className="compare-item-col">
                      <div className="compare-item-head">
                        {item.mediaId && (
                          <img
                            src={`/api/media/${item.mediaId}?listing=${item.id}&variant=thumb`}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="compare-item-thumb"
                          />
                        )}
                        <Link
                          href={`/equipment/${item.id}`}
                          className="compare-item-title"
                          onClick={() => setOpen(false)}
                        >
                          <bdi>{item.title}</bdi>
                        </Link>
                        <button
                          type="button"
                          className="compare-item-remove"
                          aria-label={t('compareAdded', { title: item.title })}
                          onClick={() => handleRemove(item.id)}
                        >
                          <Trash2 size={14} aria-hidden />
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const values = items.map((item) => row.getValue(item));
                  if (values.every((v) => !v)) return null;
                  const isDiff =
                    highlightDiffs &&
                    items.length > 1 &&
                    new Set(values.map((v) => v ?? '')).size > 1;
                  return (
                    <tr key={row.label} className={isDiff ? 'is-diff' : undefined}>
                      <th scope="row">{row.label}</th>
                      {values.map((val, idx) => (
                        <td key={`${row.label}-${items[idx].id}`}>
                          {val ? <bdi>{val}</bdi> : <span className="compare-unknown">{t('compareUnknown')}</span>}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                <tr>
                  <th scope="row" />
                  {items.map((item) => (
                    <td key={`actions-${item.id}`}>
                      <div className={`compare-item-ctas ${styles.itemActions}`}>
                        <WhatsAppContactLink
                          listingId={item.id}
                          href={item.whatsappHref}
                          rel="nofollow"
                          className="button primary is-whatsapp compare-wa-btn"
                        >
                          <MessageCircle size={15} aria-hidden />
                          <span>{tBuyer('whatsapp')}</span>
                        </WhatsAppContactLink>
                        <Button asChild variant="secondary" size="sm">
                          <Link href={`/equipment/${item.id}`} onClick={() => setOpen(false)}>
                            {t('compareViewListing')}
                          </Link>
                        </Button>
                      </div>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
