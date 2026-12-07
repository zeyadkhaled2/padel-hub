export const ADMIN_TIMEZONE = 'Africa/Cairo';

function parseDate(iso: string | null): Date | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatCairoTimestamp(iso: string | null, locale: string): string | null {
  const parsed = parseDate(iso);
  if (!parsed) return null;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: ADMIN_TIMEZONE,
  }).format(parsed);
}

export function formatCairoTime(iso: string | null, locale: string): string | null {
  const parsed = parseDate(iso);
  if (!parsed) return null;
  return new Intl.DateTimeFormat(locale, {
    timeStyle: 'short',
    timeZone: ADMIN_TIMEZONE,
  }).format(parsed);
}

export function formatCairoDate(iso: string | null, locale: string): string | null {
  const parsed = parseDate(iso);
  if (!parsed) return null;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeZone: ADMIN_TIMEZONE,
  }).format(parsed);
}

export function getCairoDayKey(iso: string | null): string | null {
  const parsed = parseDate(iso);
  if (!parsed) return null;
  // en-CA produces ISO YYYY-MM-DD in the target timezone.
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: ADMIN_TIMEZONE,
  }).format(parsed);
}

export function getCairoRelativeDayKeys(reference: Date = new Date()): {
  todayKey: string;
  yesterdayKey: string;
} {
  const todayKey = getCairoDayKey(reference.toISOString()) ?? '';
  const yesterdayRef = new Date(reference.getTime() - 86_400_000);
  const yesterdayKey = getCairoDayKey(yesterdayRef.toISOString()) ?? '';
  return { todayKey, yesterdayKey };
}

export function formatCairoGroupDay(
  dayKey: string,
  locale: string,
  todayKey: string,
  yesterdayKey: string,
  labels: { today: string; yesterday: string },
): string {
  if (dayKey === todayKey) return labels.today;
  if (dayKey === yesterdayKey) return labels.yesterday;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) return dayKey;
  const parsed = new Date(`${dayKey}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dayKey;
  const currentYear = todayKey.slice(0, 4);
  const sameYear = currentYear === match[1];
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: ADMIN_TIMEZONE,
  }).format(parsed);
}

export function formatUtcDay(isoDay: string, locale: string): string {
  const parsed = new Date(`${isoDay}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDay;
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}
