import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAdminAnalyticsSummary, parseAdminOperationsSummary, parseAdminAuditPage } from '@/features/admin/validation';
import { auditPageHref, parseAuditCursor, parseAuditFilter } from '@/features/admin/audit-pagination';

const kpis = {
  sellers_total: 3, sellers_active: 2, sellers_suspended: 1, sellers_hidden: 0,
  listings_total: 8, listings_active: 1, listings_pending: 1, listings_rejected: 1,
  listings_draft: 1, listings_sold: 1, listings_traded: 1, listings_archived: 1, listings_removed: 1,
  open_reports: 1, views_30d: 22, contacts_30d: 6, views_7d: 15, contacts_7d: 3,
};
const period = {
  views: 15, contacts: 3, whatsapp_clicks: 2,
  new_sellers: 2, new_listings: 1, submitted_listings: 1, new_reports: 1,
};
const analytics = {
  window_end_utc: '2026-12-23', kpis,
  trends: { period_7d: period, period_30d: period, daily_engagement: [] },
};
const operations = {
  pending_listings: 0, oldest_pending_submitted_at: null,
  open_reports: 0, oldest_open_report_at: null, suspended_sellers: 0,
};
const auditRow = {
  id: 1, actor_role: 'admin', action: 'listing.approved', target_type: 'listing',
  target_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', target_label: 'Example ad',
  target_status: 'active', reason: null, created_at: '2026-12-23T02:21:30.123456+00:00',
};

test('analytics reuses exact metric validators and preserves genuine click count distinctly from contacts', () => {
  assert.deepEqual(parseAdminAnalyticsSummary(analytics), analytics);
  assert.equal(parseAdminAnalyticsSummary({ ...analytics, kpis: { ...kpis, views_30d: -1 } }), null);
  assert.equal(parseAdminAnalyticsSummary({ ...analytics, trends: undefined }), null);
  assert.equal(parseAdminAnalyticsSummary({ ...analytics, window_end_utc: '23-12-2026' }), null);
});

test('operations accepts genuine empty counts, but malformed/unavailable responses fail closed', () => {
  assert.deepEqual(parseAdminOperationsSummary(operations), operations);
  assert.equal(parseAdminOperationsSummary(null), null);
  assert.equal(parseAdminOperationsSummary({ ...operations, suspended_sellers: -1 }), null);
  assert.equal(parseAdminOperationsSummary({ ...operations, oldest_pending_submitted_at: undefined }), null);
});

test('audit pages bound visible output to twelve and validate lookahead too', () => {
  const rows = Array.from({ length: 13 }, (_, i) => ({ ...auditRow, id: 13-i }));
  assert.deepEqual(parseAdminAuditPage([]), { items: [], hasMore: false });
  assert.deepEqual(parseAdminAuditPage(rows.slice(0, 12)), { items: rows.slice(0, 12), hasMore: false });
  assert.deepEqual(parseAdminAuditPage(rows), { items: rows.slice(0, 12), hasMore: true });
  const systemAutoApproved = { ...auditRow, id: 99, actor_role: 'system', action: 'listing.auto_approved' };
  assert.deepEqual(parseAdminAuditPage([systemAutoApproved]), { items: [systemAutoApproved], hasMore: false });
  assert.equal(parseAdminAuditPage([...rows, auditRow]), null);
  assert.equal(parseAdminAuditPage([{ ...auditRow, actor_role: 'service_role' }]), null);
  assert.equal(parseAdminAuditPage([{ ...auditRow, target_type: 'settings' }]), null);
  assert.equal(parseAdminAuditPage([...rows.slice(0,12), { ...auditRow, id: -1 }]), null);
});

test('cursor preserves raw microseconds, safely roundtrips query URL, rejects malformed or unsafe values', () => {
  const cursor = parseAuditCursor(auditRow.created_at, '123');
  assert.deepEqual(cursor, { before: auditRow.created_at, id: 123 });
  const url = new URL(auditPageHref('profile',cursor), 'https://example.invalid');
  assert.equal(url.pathname, '/admin/audit');
  assert.equal(url.searchParams.get('target'),'profile');
  assert.equal(url.searchParams.get('before'),auditRow.created_at);
  assert.equal(url.searchParams.get('id'),'123');
  assert.equal(auditPageHref('all'),'/admin/audit');
  assert.equal(auditPageHref('listing'),'/admin/audit?target=listing');
  for (const id of ['0','-1','001','1e3','9007199254740993','abc',['1']]) assert.equal(parseAuditCursor(auditRow.created_at,id), null);
  for (const before of ['infinity','xxx',undefined,['2026-12-23T02:21:30Z'],'2026-12-23']) assert.equal(parseAuditCursor(before,'1'),null);
  assert.equal(parseAuditFilter('profile'),'profile');
  assert.equal(parseAuditFilter(['profile','listing']),'all');
  assert.equal(parseAuditFilter('settings'),'all');
});

