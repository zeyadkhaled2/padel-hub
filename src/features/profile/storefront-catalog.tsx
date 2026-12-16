'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { PadelEmptyMark } from '@/components/ui/padel-empty-mark';
import type { EquipmentCategory } from '@/lib/domain/equipment';

export type StorefrontCatalogEntry = {
  id: string;
  category: EquipmentCategory;
  title: string;
  model: string | null;
  brand: string;
  priceEgp: number | null;
  publishedAt: string | null;
};

type StorefrontSort = 'newest' | 'price_asc' | 'price_desc';

export function StorefrontCatalog({
  items,
  cards,
  isBusiness,
}: {
  items: StorefrontCatalogEntry[];
  cards: ReactNode[];
  isBusiness: boolean;
}) {
  const t = useTranslations('publicProfile');
  const market = useTranslations('market');
  const [category, setCategory] = useState<'' | EquipmentCategory>('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<StorefrontSort>('newest');

  const categoryCounts = useMemo(() => {
    const counts = new Map<EquipmentCategory, number>();
    for (const item of items) {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [items]);

  const showToolbar = items.length >= 2 && (isBusiness || categoryCounts.length > 1 || items.length >= 4);

  const visibleIndices = useMemo(() => {
    const q = query.trim().toLowerCase();
    const indexed = items.map((item, index) => ({ item, index }));
    const filtered = indexed.filter(({ item }) => {
      if (category && item.category !== category) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.model ?? '').toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q)
      );
    });

    if (sort === 'price_asc') {
      filtered.sort((a, b) => {
        const pa = a.item.priceEgp ?? Number.POSITIVE_INFINITY;
        const pb = b.item.priceEgp ?? Number.POSITIVE_INFINITY;
        return pa - pb;
      });
    } else if (sort === 'price_desc') {
      filtered.sort((a, b) => {
        const pa = a.item.priceEgp ?? -1;
        const pb = b.item.priceEgp ?? -1;
        return pb - pa;
      });
    } else if (sort === 'newest') {
      filtered.sort((a, b) => {
        const ta = a.item.publishedAt ? Date.parse(a.item.publishedAt) : 0;
        const tb = b.item.publishedAt ? Date.parse(b.item.publishedAt) : 0;
        return tb - ta;
      });
    }

    return filtered.map((entry) => entry.index);
  }, [items, category, query, sort]);

  return (
    <div className="storefront-catalog">
      {showToolbar && (
        <div className="storefront-toolbar">
          {categoryCounts.length > 1 && (
            <div className="storefront-category-pills" role="group" aria-label={market('category')}>
              <button
                type="button"
                aria-pressed={category === ''}
                className={`storefront-cat-pill${category === '' ? ' is-active' : ''}`}
                onClick={() => setCategory('')}
              >
                {t('catalogAllCategories', { count: items.length })}
              </button>
              {categoryCounts.map(([cat, count]) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={category === cat}
                  className={`storefront-cat-pill${category === cat ? ' is-active' : ''}`}
                  onClick={() => setCategory(cat)}
                >
                  {market(cat)} ({count})
                </button>
              ))}
            </div>
          )}

          <div className="storefront-search-sort">
            <label htmlFor="storefront-search-input" className="sr-only">
              {t('catalogSearchLabel')}
            </label>
            <div className="storefront-search-box">
              <Search size={15} aria-hidden className="storefront-search-icon" />
              <input
                id="storefront-search-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('catalogSearchPlaceholder')}
                className="storefront-search-input"
              />
            </div>

            <label htmlFor="storefront-sort-select" className="sr-only">
              {t('catalogSortLabel')}
            </label>
            <select
              id="storefront-sort-select"
              value={sort}
              onChange={(e) => setSort(e.target.value as StorefrontSort)}
              className="storefront-sort-select"
            >
              <option value="newest">{t('catalogSortNewest')}</option>
              <option value="price_asc">{t('catalogSortPriceAsc')}</option>
              <option value="price_desc">{t('catalogSortPriceDesc')}</option>
            </select>
          </div>
        </div>
      )}

      {visibleIndices.length > 0 ? (
        <div className="listing-grid" data-count={visibleIndices.length}>
          {visibleIndices.map((idx) => cards[idx])}
        </div>
      ) : (
        <div className="empty-state storefront-empty">
          <PadelEmptyMark />
          <p>{t('catalogNoMatches')}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setCategory('');
              setQuery('');
              setSort('newest');
            }}
          >
            {t('catalogReset')}
          </Button>
        </div>
      )}
    </div>
  );
}
