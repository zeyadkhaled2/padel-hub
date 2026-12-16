'use client';

import { useSyncExternalStore, type MouseEvent } from 'react';
import { Check, Scale } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  getCompareServerSnapshot,
  getCompareSnapshot,
  subscribeCompare,
  toggleCompareItem,
  type CompareEquipmentItem,
} from './compare-store';

export function CompareToggleButton({
  item,
  className = '',
}: {
  item: CompareEquipmentItem;
  className?: string;
}) {
  const t = useTranslations('feed');
  const items = useSyncExternalStore(
    subscribeCompare,
    getCompareSnapshot,
    getCompareServerSnapshot,
  );
  const selected = items.some((entry) => entry.id === item.id);

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    toggleCompareItem(item);
  }

  return (
    <button
      type="button"
      className={`compare-toggle-btn${selected ? ' is-selected' : ''}${className ? ` ${className}` : ''}`}
      aria-pressed={selected}
      aria-label={selected ? t('compareAdded', { title: item.title }) : t('compareAdd', { title: item.title })}
      title={t('compare')}
      onClick={handleClick}
    >
      {selected ? <Check size={14} aria-hidden /> : <Scale size={14} aria-hidden />}
      <span>{t('compare')}</span>
    </button>
  );
}
