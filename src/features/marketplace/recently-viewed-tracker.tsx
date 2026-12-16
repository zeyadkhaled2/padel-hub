'use client';

import { useEffect } from 'react';
import { recordRecentlyViewed, type RecentlyViewedItem } from './recently-viewed-store';

export function RecentlyViewedTracker({ item }: { item: RecentlyViewedItem }) {
  useEffect(() => {
    recordRecentlyViewed(item);
  }, [item]);

  return null;
}
