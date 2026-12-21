'use client';

export interface CompareEquipmentItem {
  id: string;
  title: string;
  priceLabel: string;
  conditionLabel: string;
  locationLabel: string;
  offerLabel: string;
  brandModel: string | null;
  shapeLabel: string | null;
  weightLabel: string | null;
  yearLabel: string | null;
  shoeSizeLabel: string | null;
  swapPreference: string | null;
  mediaId: string | null;
  whatsappHref: string;
}

const COMPARE_KEY = 'raketna_compare_items';
const MAX_COMPARE = 3;
const EMPTY_ITEMS: readonly CompareEquipmentItem[] = [];
const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedItems = EMPTY_ITEMS;
let limitReached = false;

export function getCompareLimitSnapshot() {
  return limitReached;
}

function notify(limit = false) {
  limitReached = limit;
  for (const listener of listeners) listener();
}

export function getCompareSnapshot(): readonly CompareEquipmentItem[] {
  if (typeof window === 'undefined') return cachedItems;
  try {
    const raw = window.sessionStorage.getItem(COMPARE_KEY);
    if (raw === cachedRaw) return cachedItems;
    cachedRaw = raw;
    if (!raw) {
      cachedItems = EMPTY_ITEMS;
      return cachedItems;
    }
    const parsed = JSON.parse(raw);
    cachedItems = Array.isArray(parsed) ? parsed.slice(0, MAX_COMPARE) : [];
    return cachedItems;
  } catch {
    return cachedItems;
  }
}

export function getCompareServerSnapshot(): readonly CompareEquipmentItem[] {
  return EMPTY_ITEMS;
}

export function subscribeCompare(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function writeCompare(next: readonly CompareEquipmentItem[]) {
  if (typeof window === 'undefined') return;
  try {
    const raw = JSON.stringify(next);
    window.sessionStorage.setItem(COMPARE_KEY, raw);
    cachedRaw = raw;
    cachedItems = next;
    notify();
  } catch {
    // Ignore storage errors.
  }
}

export function toggleCompareItem(item: CompareEquipmentItem) {
  const current = getCompareSnapshot();
  const exists = current.some((entry) => entry.id === item.id);
  if (exists) {
    writeCompare(current.filter((entry) => entry.id !== item.id));
    return;
  }
  if (current.length >= MAX_COMPARE) {
    notify(true);
    return;
  }
  writeCompare([...current, item]);
}

export function removeCompareItem(id: string) {
  const current = getCompareSnapshot();
  writeCompare(current.filter((entry) => entry.id !== id));
}

export function clearCompareItems() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(COMPARE_KEY);
    cachedRaw = null;
    cachedItems = EMPTY_ITEMS;
    notify();
  } catch {
    // Ignore storage errors.
  }
}
