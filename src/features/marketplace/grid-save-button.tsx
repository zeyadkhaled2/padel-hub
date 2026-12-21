'use client';

import { createContext, useContext } from 'react';
import { Heart } from 'lucide-react';
import { useTranslations } from 'next-intl';

export const GridSaveContext = createContext<{
  savedIds: ReadonlySet<string>;
  busy: boolean;
  toggle: (id: string) => void;
} | null>(null);

export function GridSaveButton({ listingId }: { listingId: string }) {
  const t = useTranslations('feed');
  const save = useContext(GridSaveContext);
  if (!save) return null;

  const isSaved = save.savedIds.has(listingId);
  const label = t(isSaved ? 'unsavePost' : 'savePost');
  return (
    <button
      type="button"
      className="grid-card-save-btn"
      aria-label={label}
      aria-pressed={isSaved}
      disabled={save.busy}
      onClick={() => save.toggle(listingId)}
    >
      <Heart size={18} fill={isSaved ? 'currentColor' : 'none'} aria-hidden />
    </button>
  );
}
