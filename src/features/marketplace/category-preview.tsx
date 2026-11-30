'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { ArrowUpRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import styles from './category-preview.module.css';

const categories = ['racket', 'balls', 'shoes', 'accessories'] as const;

export function CategoryPreview() {
  const t = useTranslations('categoryPreview');
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const mobile = matchMedia('(hover: none), (max-width: 1023px)');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    if (!mobile.matches || reduced.matches) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const element = entry.target as HTMLElement;
        element.dataset.reveal = 'true';
        timers.push(setTimeout(() => { delete element.dataset.reveal; }, 1400));
        observer.unobserve(element);
      });
    }, { threshold: 0.65 });
    root.current?.querySelectorAll('button').forEach(card => observer.observe(card));
    return () => { observer.disconnect(); timers.forEach(clearTimeout); };
  }, []);

  return (
    <main id="main" className={`container ${styles.preview}`}>
      <h1>{t('title')}</h1>
      <p className={styles.intro}>{t('intro')}</p>
      <div ref={root} className={styles.row} onMouseLeave={() => setActive(null)}>
        {categories.map((category, index) => (
          <button key={category} type="button" className={styles.card}
            data-active={active === category || undefined}
            onMouseEnter={() => {
              if (matchMedia('(hover: hover) and (min-width: 1024px)').matches) setActive(category);
            }}
            onFocus={() => setActive(category)} onBlur={() => setActive(null)}
            onClick={() => setSelected(category)}>
            <span className={styles.surface} aria-hidden="true" />
            <span className={styles.art} aria-hidden="true">
              <span className={`${styles.view} ${styles.still}`}>
                <Image src={`/images/category-preview/${category === 'accessories' ? 'bags' : category}.webp`} alt="" width={1200} height={800}
                  loading={index === 0 ? 'eager' : 'lazy'} unoptimized draggable={false} />
              </span>
              <span className={`${styles.view} ${styles.alternate}`}>
                <Image src={`/images/category-preview/${category === 'accessories' ? 'bags' : category}.webp`} alt="" width={1200} height={800}
                  loading={index === 0 ? 'eager' : 'lazy'} unoptimized draggable={false} />
              </span>
            </span>
            <span className={styles.label}>{t(category)}<ArrowUpRight size={24} aria-hidden="true" /></span>
          </button>
        ))}
      </div>
      <p className={styles.note}>{t('note')}</p>
      <p className={styles.selection} role="status">{selected ? t('selected', { category: t(selected) }) : '\u00a0'}</p>
    </main>
  );
}
