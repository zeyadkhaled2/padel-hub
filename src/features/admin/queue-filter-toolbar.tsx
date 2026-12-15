'use client';

import { useId, useState, type ReactNode } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import styles from './queue.module.css';

export function QueueFilterToolbar({
  action, query, searchLabel, searchHint, filtersLabel, activeFilters, hiddenFields, children,
}: {
  action: string;
  query: string;
  searchLabel: string;
  searchHint: string;
  filtersLabel: string;
  activeFilters: string | null;
  hiddenFields?: ReactNode;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();

  return (
    <Card className={styles.toolbar}>
      <form action={action} method="get" className={styles.filters} role="search">
        {hiddenFields}
        <div className={styles.searchRow}>
          <Input name="q" defaultValue={query} maxLength={120} type="search" aria-label={searchLabel} placeholder={searchLabel} title={searchHint} />
          <Button type="submit" variant="outline" size="icon" aria-label={searchLabel} title={searchLabel}>
            <Search aria-hidden />
          </Button>
          <Button
            type="button"
            variant={activeFilters ? 'tonal' : 'outline'}
            aria-expanded={expanded}
            aria-controls={id}
            className={styles.filterToggle}
            onClick={() => setExpanded((open) => !open)}
          >
            <SlidersHorizontal aria-hidden />
            {filtersLabel}
            {activeFilters && <strong>{activeFilters}</strong>}
          </Button>
        </div>
        <div id={id} className={styles.fields} hidden={!expanded}>
          {children}
        </div>
      </form>
    </Card>
  );
}
