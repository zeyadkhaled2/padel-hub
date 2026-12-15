import {
  LISTING_PRICE_BOUNDS,
  LISTING_TEXT_LIMITS,
  SHOE_SIZE_BOUNDS,
  isEquipmentCategory,
  type EquipmentCategory,
} from '@/lib/domain/equipment';

export const BULK_IMPORT_MAX_ROWS = 10;
export const BULK_IMPORT_MAX_CSV_BYTES = 128 * 1024;
export const BULK_IMPORT_COLUMNS = [
  'sku', 'category', 'title', 'brand', 'model', 'condition', 'price_egp', 'description',
  'shoe_size_eu', 'balls_quantity_packaging', 'condition_disclosure', 'racket_damage_repair_disclosure',
] as const;
// Keep the on-page example and downloadable file byte-for-byte aligned (apart from the Excel BOM).
const exampleRows = [
  ['EXAMPLE-001', 'balls', 'Head Padel Pro S – 3 balls', 'Head', 'Padel Pro S', 'new', '380',
    'New, sealed tube of three padel balls.', '', '3 balls per tube', '', ''],
  ['EXAMPLE-002', 'shoes', 'ASICS Gel-Resolution', 'ASICS', 'Gel-Resolution', 'used', '1700',
    'Padel shoes with their original box.', '42.5', '', 'Light scuffs on the toes.', ''],
] satisfies ReadonlyArray<readonly string[]>;

const formatCsvCell = (value: string) => /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
export const BULK_IMPORT_CSV_EXAMPLE = [BULK_IMPORT_COLUMNS, ...exampleRows]
  .map(row => row.map(formatCsvCell).join(','))
  .join('\n');

export const BULK_IMPORT_REQUIRED_COLUMNS = ['sku', 'category', 'title', 'brand', 'condition', 'price_egp'] as const;
export type BulkImportColumn = (typeof BULK_IMPORT_COLUMNS)[number];
export type BulkImportCells = Record<BulkImportColumn, string>;
export type BulkImportRow = {
  sku: string;
  category: EquipmentCategory;
  title: string;
  brand: string;
  model: string;
  condition: 'new' | 'used';
  price_egp: number;
  description: string;
  shoe_size_eu: number | null;
  balls_quantity_packaging: string | null;
  condition_disclosure: string | null;
  racket_damage_repair_disclosure: string | null;
};

export type BulkCsvRecord = { line: number; values: string[] };
export type BulkCsvError = 'tooLarge' | 'badCsv' | 'badHeaders' | 'noRows' | 'tooManyRows';
export type BulkImportIssue = 'wrongWidth' | 'duplicateSku' | 'required' | 'textTooLong' |
  'titleShort' | 'conditionNotesShort' | 'skuInvalid' | 'categoryInvalid' | 'brandInvalid' | 'conditionInvalid' | 'priceInvalid' | 'shoeSizeInvalid';
export type BulkRowIssue = { kind: BulkImportIssue; field?: BulkImportColumn };
export type BulkCsvInput = { line: number; cells: BulkImportCells; malformed: boolean };
export type BulkCsvResult = { ok: true; rows: BulkCsvInput[] } | { ok: false; error: BulkCsvError };

const makeCells = (): BulkImportCells => Object.fromEntries(BULK_IMPORT_COLUMNS.map(column => [column, ''])) as BulkImportCells;

function parseRecords(source: string): BulkCsvRecord[] | null {
  const text = source.replace(/^\uFEFF/, '');
  if (text.includes('\0')) return null;
  const records: BulkCsvRecord[] = [];
  let line = 1;
  let recordLine = 1;
  let values: string[] = [];
  let cell = '';
  let quoted = false;
  let quoteClosed = false;
  const pushCell = () => {
    values.push(cell);
    cell = '';
    quoteClosed = false;
  };
  const pushRecord = () => {
    pushCell();
    if (values.some(value => value.trim() !== '')) records.push({ line: recordLine, values });
    values = [];
    recordLine = line;
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
        quoteClosed = true;
      } else if (c === '\r' || c === '\n') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        cell += '\n';
        line++;
      } else {
        cell += c;
      }
    } else if (c === ',') {
      pushCell();
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      line++;
      pushRecord();
    } else if (c === '"') {
      if (cell.length !== 0 || quoteClosed) return null;
      quoted = true;
    } else {
      if (quoteClosed) return null;
      cell += c;
    }
  }
  if (quoted) return null;
  if (cell.length || values.length || quoteClosed) pushRecord();
  return records;
}

export function parseBulkImportCsv(text: string): BulkCsvResult {
  if (new TextEncoder().encode(text).length > BULK_IMPORT_MAX_CSV_BYTES) return { ok: false, error: 'tooLarge' };
  const records = parseRecords(text);
  if (!records) return { ok: false, error: 'badCsv' };
  const [first, ...rows] = records;
  if (!first) return { ok: false, error: 'noRows' };
  const headers = first.values.map(value => value.trim().toLowerCase());
  if (
    new Set(headers).size !== headers.length ||
    headers.some(header => !BULK_IMPORT_COLUMNS.includes(header as BulkImportColumn)) ||
    !BULK_IMPORT_REQUIRED_COLUMNS.every(column => headers.includes(column))
  ) return { ok: false, error: 'badHeaders' };
  if (!rows.length) return { ok: false, error: 'noRows' };
  if (rows.length > BULK_IMPORT_MAX_ROWS) return { ok: false, error: 'tooManyRows' };
  return {
    ok: true,
    rows: rows.map(record => {
      const cells = makeCells();
      headers.forEach((header, i) => { cells[header as BulkImportColumn] = record.values[i] ?? ''; });
      return { line: record.line, cells, malformed: record.values.length !== headers.length };
    }),
  };
}

const trimmed = (cells: BulkImportCells, key: BulkImportColumn) => cells[key].trim();
export const normalizeBulkSku = (sku: string) => sku.trim().toUpperCase();

export function validateBulkImportRow(
  cells: BulkImportCells,
  malformed = false,
): { row: BulkImportRow | null; issues: BulkRowIssue[] } {
  const issues: BulkRowIssue[] = malformed ? [{ kind: 'wrongWidth' }] : [];
  const sku = normalizeBulkSku(cells.sku);
  const category = trimmed(cells, 'category').toLowerCase();
  const brand = trimmed(cells, 'brand');
  const condition = trimmed(cells, 'condition').toLowerCase();
  const priceText = trimmed(cells, 'price_egp');
  const price = Number(priceText);
  const shoeSizeText = trimmed(cells, 'shoe_size_eu');
  const shoeSize = Number(shoeSizeText);
  const isCategory = isEquipmentCategory(category);

  for (const field of BULK_IMPORT_REQUIRED_COLUMNS) {
    if (!trimmed(cells, field)) issues.push({ kind: 'required', field });
  }
  const title = trimmed(cells, 'title');
  if (title && title.length < 3) issues.push({ kind: 'titleShort', field: 'title' });
  if (sku && !/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(sku)) issues.push({ kind: 'skuInvalid', field: 'sku' });
  if (category && !isCategory) issues.push({ kind: 'categoryInvalid', field: 'category' });
  if (brand.length > LISTING_TEXT_LIMITS.brand_custom) issues.push({ kind: 'brandInvalid', field: 'brand' });
  if (isCategory && category !== 'accessories' && !trimmed(cells, 'model')) issues.push({ kind: 'required', field: 'model' });
  if (condition === 'used' && trimmed(cells, 'condition_disclosure').length < 3) {
    issues.push({ kind: 'conditionNotesShort', field: 'condition_disclosure' });
  }
  if (condition && condition !== 'new' && condition !== 'used') issues.push({ kind: 'conditionInvalid', field: 'condition' });
  if (priceText && (!/^\d+$/.test(priceText) || !Number.isSafeInteger(price) || price < LISTING_PRICE_BOUNDS.min || price > LISTING_PRICE_BOUNDS.max)) {
    issues.push({ kind: 'priceInvalid', field: 'price_egp' });
  }
  if (category === 'shoes' && (!/^\d{2}(?:\.0|\.5)?$/.test(shoeSizeText) || shoeSize < SHOE_SIZE_BOUNDS.min || shoeSize > SHOE_SIZE_BOUNDS.max)) {
    issues.push({ kind: 'shoeSizeInvalid', field: 'shoe_size_eu' });
  }
  if (category === 'balls' && trimmed(cells, 'balls_quantity_packaging').length < 2) {
    issues.push({ kind: 'required', field: 'balls_quantity_packaging' });
  }
  const textFields = ['title', 'model', 'description', 'balls_quantity_packaging', 'condition_disclosure', 'racket_damage_repair_disclosure'] as const;
  for (const field of textFields) {
    if (trimmed(cells, field).length > LISTING_TEXT_LIMITS[field]) issues.push({ kind: 'textTooLong', field });
  }
  if (issues.length || !isCategory || (condition !== 'new' && condition !== 'used')) return { row: null, issues };
  return {
    row: {
      sku, category, brand, condition, price_egp: price,
      title,
      model: trimmed(cells, 'model'),
      description: trimmed(cells, 'description'),
      shoe_size_eu: category === 'shoes' ? shoeSize : null,
      balls_quantity_packaging: category === 'balls' ? trimmed(cells, 'balls_quantity_packaging') || null : null,
      condition_disclosure: condition === 'used' ? trimmed(cells, 'condition_disclosure') || null : null,
      racket_damage_repair_disclosure: category === 'rackets' ? trimmed(cells, 'racket_damage_repair_disclosure') || null : null,
    },
    issues,
  };
}
