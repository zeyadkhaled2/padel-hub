import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BULK_IMPORT_COLUMNS,
  BULK_IMPORT_CSV_EXAMPLE,
  BULK_IMPORT_MAX_CSV_BYTES,
  normalizeBulkSku,
  parseBulkImportCsv,
  validateBulkImportRow,
} from '@/features/admin/bulk-import-csv';

const header = BULK_IMPORT_COLUMNS.join(',');
const draft = 'shop-001,balls,كرات بادل,Head,Pro S,new,380,حالة ممتازة,,علبة ٣ كرات,,';
function readOne(line: string) {
  const result = parseBulkImportCsv(header + '\n' + line);
  assert.equal(result.ok, true);
  return result.rows[0];
}

test('parses BOM, reordered headers, quoted commas, Arabic and embedded multiline text', () => {
  const text = '\uFEFFsku,title,category,brand,model,condition,price_egp,description\r\n' +
    'PS-1,"كرات, بادل",balls,Head,"Pro ""S""",new,380,"أول سطر\r\nتاني سطر"\r\n' +
    'PS-2,Second,balls,Head,Pro,new,400,Simple\r\n';
  const result = parseBulkImportCsv(text);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].cells.title, 'كرات, بادل');
  assert.equal(result.rows[0].cells.model, 'Pro "S"');
  assert.equal(result.rows[0].cells.description, 'أول سطر\nتاني سطر');
  assert.equal(result.rows[1].line, 4);
});

test('rejects malformed CSV, duplicate and missing headers, excessive rows and UTF-8 bytes', () => {
  assert.deepEqual(parseBulkImportCsv(header + '\n"not closed'), { ok: false, error: 'badCsv' });
  assert.deepEqual(parseBulkImportCsv(header + '\n"a"suffix'), { ok: false, error: 'badCsv' });
  assert.deepEqual(parseBulkImportCsv(header + ',sku\n' + draft), { ok: false, error: 'badHeaders' });
  assert.deepEqual(parseBulkImportCsv(header.replace('sku,', '') + '\n' + draft), { ok: false, error: 'badHeaders' });
  assert.deepEqual(parseBulkImportCsv(header + '\n'), { ok: false, error: 'noRows' });
  assert.deepEqual(parseBulkImportCsv([header, ...Array(11).fill(draft)].join('\n')), { ok: false, error: 'tooManyRows' });
  assert.deepEqual(parseBulkImportCsv('ي'.repeat(BULK_IMPORT_MAX_CSV_BYTES)), { ok: false, error: 'tooLarge' });
});

test('reports mismatched row widths and keeps the other rows available', () => {
  const result = parseBulkImportCsv(header + '\nsmall,row\n' + draft);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.rows[0].malformed, true);
  assert.equal(validateBulkImportRow(result.rows[0].cells, true).issues[0].kind, 'wrongWidth');
  assert.equal(result.rows[1].malformed, false);
  assert.ok(validateBulkImportRow(result.rows[1].cells).row);
});

test('keeps Arabic copy, normalizes SKU and conditions, preserves model/brand case and checks limits', () => {
  const record = readOne(draft);
  const validated = validateBulkImportRow(record.cells);
  assert.equal(validated.row?.sku, 'SHOP-001');
  assert.equal(normalizeBulkSku(' shop-001 '), validated.row?.sku);
  assert.equal(validated.row?.brand, 'Head');
  assert.equal(validated.row?.model, 'Pro S');
  assert.equal(validated.row?.description, 'حالة ممتازة');
  assert.equal(validated.row?.balls_quantity_packaging, 'علبة ٣ كرات');
  assert.ok(validateBulkImportRow({ ...record.cells, title: 'PS' }).issues.some(issue => issue.kind === 'titleShort'));
  const invalid = validateBulkImportRow({
    ...record.cells, sku: '=formula()', price_egp: '4,200.00', title: 'x'.repeat(121), condition: 'unknown',
  }).issues.map(issue => issue.kind);
  for (const issue of ['skuInvalid', 'priceInvalid', 'textTooLong', 'conditionInvalid']) assert.ok(invalid.includes(issue as typeof invalid[number]));
});

test('keeps only fields belonging to the selected category and validates half-size shoes', () => {
  const { cells } = readOne(draft);
  assert.ok(validateBulkImportRow({ ...cells, balls_quantity_packaging: '' }).issues.some(issue => issue.field === 'balls_quantity_packaging' && issue.kind === 'required'));
  const valid = validateBulkImportRow({ ...cells, brand: 'Custom Brand', category: 'shoes', shoe_size_eu: '42.5' }).row;
  assert.ok(valid);
  assert.equal(valid.shoe_size_eu, 42.5);
  assert.equal(valid.brand, 'Custom Brand');
  assert.equal(valid.balls_quantity_packaging, null);
  assert.equal(validateBulkImportRow({ ...cells, category: 'shoes', shoe_size_eu: '42.3' }).row, null);
});

test('uses current moderation fields for optional descriptions, accessories, and used items', () => {
  const { cells } = readOne(draft);
  assert.ok(validateBulkImportRow({ ...cells, category: 'accessories', model: '', description: '' }).row);
  assert.equal(validateBulkImportRow({ ...cells, model: '' }).row, null);
  assert.ok(validateBulkImportRow({ ...cells, condition: 'used', condition_disclosure: '' }).issues.some(issue => issue.kind === 'conditionNotesShort'));
  assert.ok(validateBulkImportRow({ ...cells, condition: 'used', condition_disclosure: 'Frame clean' }).row);
  assert.equal(validateBulkImportRow({ ...cells, balls_quantity_packaging: '1' }).row, null);
});

test('the visible/downloadable CSV example round-trips through the import validator', () => {
  const result = parseBulkImportCsv('\uFEFF' + BULK_IMPORT_CSV_EXAMPLE);
  assert.ok(result.ok);
  assert.equal(result.rows.length, 2);
  const rows = result.rows.map(record => {
    const parsed = validateBulkImportRow(record.cells, record.malformed);
    assert.deepEqual(parsed.issues, []);
    return parsed.row;
  });
  assert.match(rows[0]?.description ?? '', /^New, sealed/);
  assert.equal(rows[0]?.balls_quantity_packaging, '3 balls per tube');
  assert.equal(rows[1]?.shoe_size_eu, 42.5);
  assert.equal(rows[1]?.condition_disclosure, 'Light scuffs on the toes.');
});
