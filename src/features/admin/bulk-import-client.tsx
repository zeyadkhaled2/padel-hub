'use client';

import { useRef, useState, type ChangeEvent, type ComponentProps } from 'react';
import { Download, ImagePlus, Upload } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { CLIENT_IMAGE_LIMITS } from '@/features/photos/client/constants';
import { Link } from '@/i18n/navigation';
import { MAX_LISTING_PHOTOS } from '@/lib/domain/equipment';
import {
  BULK_IMPORT_COLUMNS,
  BULK_IMPORT_CSV_EXAMPLE,
  BULK_IMPORT_REQUIRED_COLUMNS,
  BULK_IMPORT_MAX_CSV_BYTES,
  BULK_IMPORT_MAX_ROWS,
  normalizeBulkSku,
  parseBulkImportCsv,
  validateBulkImportRow,
  type BulkCsvError,
  type BulkCsvInput,
  type BulkImportColumn,
} from './bulk-import-csv';

type Reply = { status: 'created' | 'duplicate' | 'error'; listingId?: string; code?: string };
type Photo = { key: string; file: File; attached?: boolean; prepared?: File; uploadKey?: string };
type Stage = 'draft' | 'duplicate' | 'error' | 'partial' | 'submitted';
type PreviewRow = BulkCsvInput & {
  selected: boolean;
  photos: Photo[];
  photoIssue?: 'tooManyPhotos' | 'photoLarge';
  stage?: Stage;
  issueCode?: string;
  listingId?: string;
  attemptId?: string;
};
const replyCodes = ['limit', 'profile', 'forbidden', 'conflict', 'photo', 'invalid', 'unavailable'] as const;
const terminal = (stage?: Stage) => stage === 'draft' || stage === 'submitted' || stage === 'duplicate';

async function digest(value: ArrayBuffer | Uint8Array<ArrayBuffer>): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', value)), byte => byte.toString(16).padStart(2, '0')).join('');
}

function batchKey(seller: string, fileHash: string): string {
  const key = `raketna:bulk:${seller}:${fileHash}`;
  try {
    const saved = sessionStorage.getItem(key);
    if (saved && /^[0-9a-f-]{36}$/.test(saved)) return saved;
    const id = crypto.randomUUID();
    sessionStorage.setItem(key, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

async function photoUploadKey(batch: string, line: number, file: File): Promise<string> {
  const hash = await digest(await file.arrayBuffer());
  const value = await digest(new TextEncoder().encode(`${batch}:${line}:${hash}`));
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-4${value.slice(13, 16)}-8${value.slice(17, 20)}-${value.slice(20, 32)}`;
}

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob(['\uFEFF' + BULK_IMPORT_CSV_EXAMPLE], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'raketna-business-ads-template.csv';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function FilePicker({ label, caption, filename, ...props }: ComponentProps<'input'> & {
  label: string;
  caption?: string;
  filename?: string;
}) {
  return (
    <label className="relative flex min-h-11 min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-[var(--radius-control)] border border-border bg-background px-3 py-2 text-sm font-semibold text-primary hover:border-primary/50 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring has-disabled:opacity-60">
      <span className="flex items-center gap-2"><Upload size={16} aria-hidden />{label}</span>
      {caption && <span className="min-w-0 break-all text-xs font-medium text-muted-foreground" aria-live="polite">
        {filename ? <bdi>{filename}</bdi> : caption}
      </span>}
      <input {...props} type="file" aria-label={props['aria-label'] ?? label}
        className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed" />
    </label>
  );
}

export function BulkImportClient({
  sellerPublicId,
  sellerName,
  remaining,
  locale,
}: {
  sellerPublicId: string;
  sellerName: string;
  remaining: number;
  locale?: string;
}) {
  const t = useTranslations('admin.bulkImport');
  const localeFromContext = useLocale();
  const number = new Intl.NumberFormat(locale ?? localeFromContext);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [csvError, setCsvError] = useState<BulkCsvError | 'fileError' | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [previouslySubmitted, setPreviouslySubmitted] = useState(0);
  const [busy, setBusy] = useState<number | 'file' | 'batch' | null>(null);
  const lock = useRef(false);
  const batchAttempt = useRef<string | null>(null);
  const path = `/api/admin/sellers/${sellerPublicId}/bulk-import`;
  const submitted = rows.filter(row => row.stage === 'submitted').length;
  const slots = Math.max(0, remaining - previouslySubmitted - submitted);
  const skuCounts = new Map<string, number>();
  for (const row of rows) {
    const sku = normalizeBulkSku(row.cells.sku);
    if (sku) skuCounts.set(sku, (skuCounts.get(sku) ?? 0) + 1);
  }
  const preview = rows.map(row => {
    const validation = validateBulkImportRow(row.cells, row.malformed);
    const duplicate = (skuCounts.get(normalizeBulkSku(row.cells.sku)) ?? 0) > 1;
    return { row, validation, duplicate, valid: validation.row !== null && !duplicate };
  });
  const eligible = preview.filter(item => item.valid && !terminal(item.row.stage));
  const selected = eligible.filter(item => item.row.selected);
  const saved = rows.filter(row => row.stage === 'draft' || row.stage === 'submitted').length;
  const partial = rows.filter(row => row.stage === 'partial').length;
  const duplicates = rows.filter(row => row.stage === 'duplicate').length;
  const failed = rows.filter(row => row.stage === 'error').length;
  const hasResults = saved + partial + duplicates + failed > 0;

  function patch(line: number, update: Partial<PreviewRow>) {
    setRows(current => current.map(row => row.line === line ? { ...row, ...update } : row));
  }

  async function loadCsv(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || lock.current) return;
    lock.current = true;
    setBusy('file');
    setCsvError(null);
    setRows([]);
    batchAttempt.current = null;
    setConfirmed(false);
    setFileName(file.name);
    try {
      if (file.size > BULK_IMPORT_MAX_CSV_BYTES) {
        setCsvError('tooLarge');
        return;
      }
      const bytes = await file.arrayBuffer();
      const data = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const parsed = parseBulkImportCsv(data);
      if (!parsed.ok) {
        setCsvError(parsed.error);
        return;
      }
      batchAttempt.current = batchKey(sellerPublicId, await digest(bytes));
      setRows(parsed.rows.map(row => ({
        ...row,
        selected: false,
        photos: [],
      })));
    } catch {
      setCsvError('fileError');
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }

  function updateCell(row: PreviewRow, field: BulkImportColumn, value: string) {
    if (lock.current || row.attemptId) return;
    patch(row.line, { cells: { ...row.cells, [field]: value }, selected: false });
  }

  function attach(row: PreviewRow, event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (!files.length || lock.current || row.stage === 'submitted' || row.stage === 'duplicate') return;
    const newFiles = files.filter((f, i) =>
      files.findIndex(other => other.name === f.name && other.size === f.size && other.lastModified === f.lastModified) === i &&
      !row.photos.some(p => p.file.name === f.name && p.file.size === f.size && p.file.lastModified === f.lastModified));
    if (newFiles.length + row.photos.length > MAX_LISTING_PHOTOS) {
      patch(row.line, { photoIssue: 'tooManyPhotos' });
      return;
    }
    if (newFiles.some(f => f.size === 0 || f.size > CLIENT_IMAGE_LIMITS.maxSourceBytes)) {
      patch(row.line, { photoIssue: 'photoLarge' });
      return;
    }
    patch(row.line, {
      photoIssue: undefined,
      photos: [...row.photos, ...newFiles.map(file => ({ key: crypto.randomUUID(), file }))],
      ...(row.listingId && newFiles.length ? { stage: 'partial', selected: true } : {}),
    });
  }

  async function post(data: Record<string, string | File>): Promise<Reply> {
    const form = new FormData();
    for (const [key, value] of Object.entries({ ...data, confirmed: 'yes' })) form.set(key, value);
    try {
      const response = await fetch(path, { method: 'POST', credentials: 'same-origin', body: form });
      const body = await response.json().catch(() => null) as Reply | null;
      if (!body || !['created', 'duplicate', 'error'].includes(body.status)) return { status: 'error', code: 'unavailable' };
      if (!response.ok && body.status === 'created') return { status: 'error', code: 'unavailable' };
      return body;
    } catch {
      return { status: 'error', code: 'unavailable' };
    }
  }

  async function runImport() {
    if (lock.current || !batchAttempt.current || !confirmed || !selected.length) return;
    const batchAttemptId = batchAttempt.current;
    lock.current = true;
    setBusy('batch');
    try {
      for (const { row, validation } of selected) {
        if (!validation.row) continue;
        setBusy(row.line);
        const photos = row.photos.map(photo => ({ ...photo }));
        const attemptId = row.attemptId ?? batchAttemptId;
        try {
          if (photos.some(photo => !photo.attached && !photo.prepared)) {
            const { preparePhotoForUpload } = await import('@/features/photos/client/prepare-image');
            for (const photo of photos) {
              if (photo.attached || photo.prepared) continue;
              photo.uploadKey ??= await photoUploadKey(attemptId, row.line, photo.file);
              const prepared = await preparePhotoForUpload(photo.file);
              const extension = prepared.mimeType === 'image/jpeg' ? 'jpg' : prepared.mimeType.split('/')[1];
              photo.prepared = new File([prepared.blob], `photo.${extension}`, { type: prepared.mimeType });
            }
          }
        } catch {
          patch(row.line, { stage: row.listingId ? 'partial' : 'error', issueCode: 'photo' });
          continue;
        }
        patch(row.line, { attemptId, photos: photos.map(photo => ({ ...photo })), issueCode: undefined });
        let listingId = row.listingId;
        if (!listingId) {
          const result = await post({ row: JSON.stringify(validation.row), attemptId });
          if (result.status === 'duplicate') {
            patch(row.line, { stage: 'duplicate', selected: false });
            continue;
          }
          if (result.status !== 'created' || !result.listingId) {
            patch(row.line, { stage: 'error', issueCode: result.code ?? 'unavailable', ...(result.code === 'invalid' ? { attemptId: undefined } : {}) });
            continue;
          }
          listingId = result.listingId;
          patch(row.line, { listingId });
        }
        let issueCode: string | undefined;
        for (const photo of photos) {
          if (photo.attached || !photo.prepared || !photo.uploadKey) continue;
          const result = await post({ listingId, attemptId, photoKey: photo.uploadKey, photo: photo.prepared });
          if (result.status !== 'created') {
            issueCode = result.code ?? 'photo';
            break;
          }
          photo.attached = true;
          photo.prepared = undefined;
          patch(row.line, { photos: photos.map(item => ({ ...item })) });
        }
        patch(row.line, {
          stage: issueCode ? 'partial' : 'draft',
          issueCode,
          selected: Boolean(issueCode),
        });
      }
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }

  async function submitForReview(row: PreviewRow) {
    if (lock.current || !confirmed || row.stage !== 'draft' || !row.listingId || !row.attemptId || !row.photos.some(photo => photo.attached)) return;
    lock.current = true;
    setBusy(row.line);
    try {
      const result = await post({ listingId: row.listingId, attemptId: row.attemptId, intent: 'submit' });
      patch(row.line, result.status === 'created'
        ? { stage: 'submitted', issueCode: undefined }
        : { issueCode: result.code ?? 'unavailable' });
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }

  function clearCompletedBatch() {
    if (lock.current) return;
    setPreviouslySubmitted(previous => previous + submitted);
    setRows([]);
    batchAttempt.current = null;
    setFileName('');
    setCsvError(null);
    setConfirmed(false);
  }

  function selectReady() {
    const ready = new Set(eligible.map(item => item.row.line));
    setRows(current => current.map(row => ({ ...row, selected: ready.has(row.line) })));
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Card as="section" aria-labelledby="bulk-template-heading" className="rounded-[18px] border border-border">
        <CardHeader>
          <div className="min-w-0">
            <CardTitle id="bulk-template-heading">{t('workflow.upload')}</CardTitle>
            <CardDescription className="mt-1 break-words">{t('workflow.fileHelp', { max: number.format(BULK_IMPORT_MAX_ROWS) })}</CardDescription>
          </div>
          <Badge variant="outline">{t('remaining', { count: number.format(slots) })}</Badge>
        </CardHeader>
        <CardContent className="grid min-w-0 gap-3">
          <div className="grid min-w-0 gap-2">
            <FilePicker label={t('workflow.chooseCsv')} caption={t('workflow.noFile')} filename={fileName}
              accept=".csv,text/csv" disabled={busy !== null || rows.some(row => row.attemptId)} onChange={loadCsv} />
            {rows.some(row => row.attemptId) && (
              <Button variant="outline" className="justify-self-start" onClick={clearCompletedBatch} disabled={busy !== null}>{t('newBatch')}</Button>
            )}
          </div>
          <div className="grid min-w-0 gap-2">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{t('workflow.guide')}</h3>
              <Button variant="outline" size="sm" className="min-h-10" onClick={downloadTemplate}><Download aria-hidden />{t('download')}</Button>
            </div>
            <details className="w-full min-w-0 rounded-xl border border-border px-3">
              <summary className="min-h-11 cursor-pointer rounded-md py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-primary">
                {t('example.heading')}
              </summary>
              <div className="grid gap-3 pb-2 text-sm text-muted-foreground">
                <p>{t('example.instructions')}</p>
                <div className="grid gap-1">
                  <p className="font-semibold text-foreground">{t('example.required')}</p>
                  <p dir="ltr" className="flex flex-wrap gap-x-2 gap-y-1">
                    {BULK_IMPORT_REQUIRED_COLUMNS.map(column => <code key={column}>{column}</code>)}
                  </p>
                </div>
                <div className="grid gap-1">
                  <p className="font-semibold text-foreground">{t('example.whenNeeded')}</p>
                  <ul className="grid list-disc gap-1 ps-5">
                    <li>{t('example.model', { column: 'model' })}</li>
                    <li>{t('example.shoes', { column: 'shoe_size_eu' })}</li>
                    <li>{t('example.balls', { column: 'balls_quantity_packaging' })}</li>
                    <li>{t('example.used', { column: 'condition_disclosure' })}</li>
                  </ul>
                </div>
                <pre dir="ltr" aria-label={t('example.codeLabel')} className="min-w-0 select-text whitespace-pre-wrap break-all rounded-lg bg-muted p-3 text-left text-xs text-foreground">
                  <code>{BULK_IMPORT_CSV_EXAMPLE}</code>
                </pre>
              </div>
            </details>
          </div>
          {csvError && <Alert role="alert" variant="destructive" className="w-full">{t(`csvErrors.${csvError}`)}</Alert>}
        </CardContent>
      </Card>

      {!!rows.length && <Card as="section" aria-labelledby="bulk-preview-heading" className="rounded-[18px] border border-border">
        <CardHeader>
          <div className="min-w-0">
            <CardTitle id="bulk-preview-heading">{t('workflow.preview')}</CardTitle>
            <CardDescription className="mt-1">{t('previewHint')}</CardDescription>
          </div>
          <Button variant="outline" size="sm" disabled={!eligible.length || busy !== null} onClick={selectReady}>{t('selectReady')}</Button>
        </CardHeader>
        <CardContent className="flex min-w-0 flex-col gap-3">
          <ul className="m-0 flex min-w-0 list-none flex-col gap-3 p-0">
            {preview.map(({ row, validation, duplicate, valid }) => (
              <li key={row.line} className="min-w-0 rounded-xl border border-border bg-background p-3 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <label className="flex min-w-0 flex-1 items-start gap-2.5 text-sm">
                    <input type="checkbox" checked={valid && !terminal(row.stage) && row.selected}
                      disabled={!valid || terminal(row.stage) || busy !== null}
                      onChange={event => patch(row.line, { selected: event.currentTarget.checked })}
                      className="mt-1 size-4 shrink-0 accent-primary" />
                    <span className="min-w-0 break-words">
                      <strong>{row.cells.title.trim() || t('untitled')}</strong>
                      <span className="mt-0.5 block break-all text-xs text-muted-foreground">{t('line', { count: number.format(row.line) })}{row.cells.sku.trim() && <> · <bdi>{row.cells.sku}</bdi></>}</span>
                    </span>
                  </label>
                  {busy === row.line
                    ? <Badge variant="info" role="status">{t('processing')}</Badge>
                    : <Badge variant={row.stage === 'draft' || row.stage === 'submitted' ? 'success' : row.stage === 'duplicate' || row.stage === 'partial' || !valid ? 'warning' : row.stage === 'error' ? 'destructive' : 'secondary'}>
                      {t(`stage.${row.stage ?? (valid ? 'ready' : 'invalid')}`)}
                    </Badge>}
                </div>
                {validation.row && <p className="mt-2 break-words text-xs text-muted-foreground">
                  {t(`categories.${validation.row.category}`)} · {t(`conditions.${validation.row.condition}`)} · <bdi>{number.format(validation.row.price_egp)} {t('currency')}</bdi>
                </p>}
                {(duplicate || validation.issues.length > 0) && <ul className="mt-2 list-disc space-y-0.5 ps-5 text-xs text-status-danger">
                  {duplicate && <li>{t('issues.duplicateSku')}</li>}
                  {validation.issues.map(issue => <li key={`${issue.kind}-${issue.field ?? ''}`}>
                    {issue.field ? <>{t(`fields.${issue.field}`)}: </> : null}{t(`issues.${issue.kind}`)}
                  </li>)}
                </ul>}
                {row.issueCode && <p className="mt-2 text-xs font-semibold text-status-danger" role="status">
                  {t(`requestErrors.${replyCodes.find(code => code === row.issueCode) ?? 'unavailable'}`)}
                </p>}
                {row.stage === 'partial' && <p className="mt-2 text-xs text-status-warn">{t('partialHint')}</p>}
                {row.listingId && <div className="mt-2 flex flex-wrap items-center gap-3">
                  <Link href={`/admin/listings/${row.listingId}`} className="inline-flex min-h-10 items-center font-semibold text-primary underline underline-offset-4">{t('inspect')}</Link>
                  {row.stage === 'draft' && row.photos.some(photo => photo.attached) && (
                    <Button size="sm" variant="outline" disabled={!confirmed || busy !== null} onClick={() => void submitForReview(row)}>{t('sendForReview')}</Button>
                  )}
                </div>}
                <details className="mt-2">
                  <summary className="min-h-10 cursor-pointer py-2 text-sm font-semibold text-primary">{row.attemptId ? t('viewDetails') : t('editDetails')}</summary>
                  <div className="mb-2 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {BULK_IMPORT_COLUMNS.map(field => (
                      <label key={field} className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">
                        {t(`fields.${field}`)}
                        {field === 'description' || field.endsWith('_disclosure')
                          ? <Textarea value={row.cells[field]} disabled={busy !== null || Boolean(row.attemptId)}
                            rows={2} maxLength={3000} onChange={event => updateCell(row, field, event.currentTarget.value)} />
                          : <Input value={row.cells[field]} disabled={busy !== null || Boolean(row.attemptId)}
                            maxLength={120} className="min-w-0" onChange={event => updateCell(row, field, event.currentTarget.value)} />}
                      </label>
                    ))}
                  </div>
                </details>
                <div className="mt-2 flex min-w-0 flex-col gap-1.5">
                  {row.stage !== 'submitted' && row.stage !== 'duplicate' && <div className="grid min-w-0 gap-1.5 text-xs font-semibold text-muted-foreground">
                    <span className="flex items-center gap-1.5"><ImagePlus size={15} aria-hidden />{t('photosLabel', { max: MAX_LISTING_PHOTOS })}</span>
                    <FilePicker label={t('workflow.choosePhotos')} accept={CLIENT_IMAGE_LIMITS.acceptAttribute} multiple disabled={busy !== null}
                      aria-label={t('photosForLine', { line: number.format(row.line) })}
                      onChange={event => attach(row, event)} />
                  </div>}
                  {row.photoIssue && <p className="text-xs text-status-danger" role="alert">{t(row.photoIssue)}</p>}
                  {!!row.photos.length && <ul className="m-0 min-w-0 list-none space-y-1 p-0">
                    {row.photos.map(photo => <li key={photo.key} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border/50 px-2 py-1 text-xs">
                      <bdi className="min-w-0 flex-1 break-all">{photo.file.name}</bdi>
                      {photo.attached && <span className="text-status-success">{t('photoAttached')}</span>}
                      {!photo.attached && <Button variant="ghost" size="sm" disabled={busy !== null}
                        aria-label={t('removeNamedPhoto', { photo: photo.file.name })}
                        onClick={() => patch(row.line, { photos: row.photos.filter(item => item.key !== photo.key), photoIssue: undefined })}>
                        {t('removePhoto')}
                      </Button>}
                    </li>)}
                  </ul>}
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>}

      {!!rows.length && <Card as="section" aria-labelledby="bulk-finish-heading" className="rounded-[18px] border border-border">
        <CardHeader>
          <div className="min-w-0">
            <CardTitle id="bulk-finish-heading">{t('workflow.finish')}</CardTitle>
            <CardDescription className="mt-1 break-words">{t('templateDescription', { seller: sellerName, max: BULK_IMPORT_MAX_ROWS })}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid min-w-0 gap-3">
          {hasResults && <Alert variant={failed || partial ? 'warning' : 'info'} role="status">
            {t('summary', { saved: number.format(saved), partial: number.format(partial), duplicates: number.format(duplicates), failed: number.format(failed) })}
          </Alert>}
          <label className="flex min-w-0 items-start gap-2.5 rounded-xl border border-border p-3 text-sm font-medium">
            <input type="checkbox" checked={confirmed} disabled={busy !== null}
              onChange={event => setConfirmed(event.currentTarget.checked)} className="mt-1 size-4 shrink-0 accent-primary" />
            <span>{t('confirm')}</span>
          </label>
          {slots === 0 && <Alert variant="warning" role="status">{t('overLimit')}</Alert>}
          <Button className="min-h-11 w-full sm:w-fit" disabled={!confirmed || !selected.length || busy !== null}
            onClick={() => void runImport()}>
            <Upload aria-hidden />{t('importSelected', { count: number.format(selected.length) })}
          </Button>
        </CardContent>
      </Card>}
    </div>
  );
}

export default BulkImportClient;
