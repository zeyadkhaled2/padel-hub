/**
 * Formats a numeric price using the active locale's number formatting rules.
 */
export function formatAmount(amount: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(amount);
}

/**
 * Formats an integer number of hours ago as a localized relative time string.
 */
export function formatRelativeHoursAgo(hoursAgo: number, locale: string): string {
  const safeHours = Math.max(1, Math.floor(hoursAgo));
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });

  if (safeHours < 24) {
    return rtf.format(-safeHours, 'hour');
  }
  if (safeHours < 168) {
    return rtf.format(-Math.floor(safeHours / 24), 'day');
  }
  if (safeHours < 720) {
    return rtf.format(-Math.floor(safeHours / 168), 'week');
  }
  return rtf.format(-Math.floor(safeHours / 720), 'month');
}

/**
 * Formats an ISO timestamp as a localized relative time string (e.g. "3 hours ago").
 */
export function formatRelativeTime(
  isoDate: string | null | undefined,
  locale: string,
  nowMs: number = Date.now(),
): string | null {
  if (!isoDate) return null;
  const parsed = Date.parse(isoDate);
  if (!Number.isFinite(parsed)) return null;

  const diffSeconds = Math.round((nowMs - parsed) / 1000);
  const absSeconds = Math.max(60, Math.abs(diffSeconds));
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });

  if (absSeconds < 3600) {
    const minutes = Math.max(1, Math.floor(absSeconds / 60));
    return rtf.format(-minutes, 'minute');
  }
  return formatRelativeHoursAgo(Math.floor(absSeconds / 3600), locale);
}

const cairoCalendarDate = new Intl.DateTimeFormat('en-CA', {
  calendar: 'gregory',
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today means the publication date in Cairo, not the previous 24 hours. */
export function isPublishedTodayInCairo(
  isoDate: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!isoDate || !Number.isFinite(nowMs)) return false;
  const publishedMs = Date.parse(isoDate);
  return Number.isFinite(publishedMs) && publishedMs <= nowMs
    && cairoCalendarDate.format(publishedMs) === cairoCalendarDate.format(nowMs);
}
