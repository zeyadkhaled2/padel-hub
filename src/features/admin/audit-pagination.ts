// Never round the database timestamp: retain PostgreSQL microseconds in the cursor.
export const auditFilters = ['all', 'listing', 'profile'] as const;
export type AuditFilter = typeof auditFilters[number];
export type AuditCursor = { before: string; id: number };

export function parseAuditFilter(raw: unknown): AuditFilter {
  return raw === 'listing' || raw === 'profile' ? raw : 'all';
}

export function parseAuditCursor(before: unknown, id: unknown): AuditCursor | null {
  if (typeof before !== 'string' || typeof id !== 'string'
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(before)
    || !Number.isFinite(Date.parse(before))
    || !/^[1-9]\d{0,15}$/.test(id)) return null;
  const numericId = Number(id);
  if (!Number.isSafeInteger(numericId)) return null;
  return { before, id: numericId };
}

export function auditPageHref(filter: AuditFilter, cursor?: AuditCursor | null): string {
  const params = new URLSearchParams();
  if (filter !== 'all') params.set('target', filter);
  if (cursor) {
    params.set('before', cursor.before);
    params.set('id', String(cursor.id));
  }
  const query = params.toString();
  return query ? `/admin/audit?${query}` : '/admin/audit';
}

