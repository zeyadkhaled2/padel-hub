'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { ArrowUpRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { EquipmentCategory } from '@/lib/domain/equipment';
import { buildCategoryPillQuery } from './search';
import type { MarketplaceSearchValues } from './types';
import styles from './category-showcase.module.css';

const SHOWCASE_CATEGORIES: readonly {
  key: EquipmentCategory;
  image: string;
}[] = [
  { key: 'rackets', image: '/images/category-preview/racket.webp' },
  { key: 'balls', image: '/images/category-preview/balls.webp' },
  { key: 'shoes', image: '/images/category-preview/shoes.webp' },
  { key: 'accessories', image: '/images/category-preview/bags.webp' },
];

export interface CategoryShowcaseProps {
  query: string;
  category: string;
  sort: string;
  base?: '/' | '/demo';
  values?: Partial<MarketplaceSearchValues>;
}

export function CategoryShowcase({
  query,
  category,
  sort,
  base = '/',
  values = {},
}: CategoryShowcaseProps) {
  const t = useTranslations('categoryShowcase');
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<EquipmentCategory | null>(null);

  useEffect(() => {
    const mobile = matchMedia('(hover: none), (max-width: 1023px)');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    if (!mobile.matches || reduced.matches) return;

    const timers: ReturnType<typeof setTimeout>[] = [];
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const element = entry.target as HTMLElement;
          element.dataset.reveal = 'true';
          timers.push(
            setTimeout(() => {
              delete element.dataset.reveal;
            }, 1400),
          );
          observer.unobserve(element);
        });
      },
      { threshold: 0.65 },
    );

    root.current?.querySelectorAll('a').forEach((card) => observer.observe(card));
    return () => {
      observer.disconnect();
      timers.forEach(clearTimeout);
    };
  }, []);

  return (
    <section
      className={styles.showcase}
      aria-labelledby="shop-by-category-heading"
    >
      <div className={styles.header}>
        <div>
          <h2 id="shop-by-category-heading">{t('title')}</h2>
          <p className={styles.subtitle}>{t('subtitle')}</p>
        </div>
      </div>

      <div
        ref={root}
        className={styles.row}
        onMouseLeave={() => setActive(null)}
      >
        {SHOWCASE_CATEGORIES.map((item, index) => {
          const isSelected = category === item.key;

          return (
            <Link
              key={item.key}
              prefetch={false}
              href={{
                pathname: base,
                query: buildCategoryPillQuery(isSelected ? '' : item.key, query, sort, values),
                hash: 'equipment-heading',
              }}
              className={styles.card}
              data-category={item.key}
              data-active={active === item.key || undefined}
              data-selected={isSelected || undefined}
              aria-current={isSelected ? 'true' : undefined}
              onMouseEnter={() => {
                if (matchMedia('(hover: hover) and (min-width: 1024px)').matches) {
                  setActive(item.key);
                }
              }}
              onFocus={() => setActive(item.key)}
              onBlur={() => setActive(null)}
            >
              <span className={styles.surface} aria-hidden="true" />
              <span className={styles.art} aria-hidden="true">
                <span className={`${styles.view} ${styles.still}`}>
                  <Image
                    src={item.image}
                    alt=""
                    width={1200}
                    height={800}
                    loading={index === 0 ? 'eager' : 'lazy'}
                    unoptimized
                    draggable={false}
                  />
                </span>
                <span className={`${styles.view} ${styles.alternate}`}>
                  <Image
                    src={item.image}
                    alt=""
                    width={1200}
                    height={800}
                    loading={index === 0 ? 'eager' : 'lazy'}
                    unoptimized
                    draggable={false}
                  />
                </span>
              </span>
              <span className={styles.label}>
                <span>{t(item.key)}</span>
                <ArrowUpRight size={24} aria-hidden="true" />
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
