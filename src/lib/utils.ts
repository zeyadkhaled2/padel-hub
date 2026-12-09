import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export type PaginationToken = number | 'ellipsis';

export function getPaginationItems(
  currentPage: number,
  totalPages: number,
): readonly PaginationToken[] {
  if (!Number.isFinite(totalPages) || totalPages <= 1) return [];
  const total = Math.floor(totalPages);
  const current = Math.max(1, Math.min(Math.floor(currentPage) || 1, total));

  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }

  if (current <= 3) {
    return [1, 2, 3, 4, 'ellipsis', total];
  }

  if (current >= total - 2) {
    return [1, 'ellipsis', total - 3, total - 2, total - 1, total];
  }

  return [1, 'ellipsis', current - 1, current, current + 1, 'ellipsis', total];
}
