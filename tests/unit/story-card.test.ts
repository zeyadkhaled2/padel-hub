import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildListingStoryFilename,
  shareOrDownloadListingStoryCard,
  wrapCanvasText,
} from '@/features/marketplace/story-card';
import { resolveLightQrPalette } from '@/features/profile/qr-card';

test('resolveLightQrPalette resolves chained CSS custom properties to concrete Canvas colors', () => {
  const entries = [
    ['--text', '#17171b'],
    ['--brand-ink', 'var(--text)'],
    ['--accent', '#2455d6'],
    ['--muted', 'var(--missing-token)'],
    ['--surface-soft', '#f5f5f7'],
    ['--border', '#dedee3'],
  ] as const;

  const mockStyle = {
    length: entries.length,
    item: (index: number) => entries[index]?.[0] ?? '',
    getPropertyValue: (prop: string) => entries.find(([k]) => k === prop)?.[1] ?? '',
  };

  const mockDoc = {
    styleSheets: [
      {
        cssRules: [{ selectorText: ':root', style: mockStyle }],
      },
    ],
  } as unknown as Document;

  const palette = resolveLightQrPalette(mockDoc);
  assert.equal(palette.brandInk, '#17171b');
  assert.equal(palette.accent, '#2455d6');
  assert.equal(palette.surfaceSoft, '#f5f5f7');
  assert.equal(palette.border, '#dedee3');
  assert.ok(!palette.brandInk.includes('var('));
  assert.ok(!palette.muted.includes('var('));
  assert.equal(palette.muted, '#53617d');
});

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('buildListingStoryFilename builds safe story card filenames', () => {
  assert.equal(buildListingStoryFilename('abc-123-def'), 'raketna-story-abc-123-def.png');
  assert.equal(buildListingStoryFilename('../../../evil'), 'raketna-story-evil.png');
  assert.equal(buildListingStoryFilename(''), 'raketna-story-listing.png');
});

test('wrapCanvasText wraps canvas text cleanly up to maxLines with ellipsis', () => {
  const measure = (s: string) => s.length * 10;

  assert.deepEqual(wrapCanvasText(measure, 'Nox AT10 18K', 200, 2), ['Nox AT10 18K']);
  assert.deepEqual(wrapCanvasText(measure, 'Nox AT10 Luxury Genius 18K 2025', 140, 2), [
    'Nox AT10',
    'Luxury Genius…',
  ]);
  assert.deepEqual(wrapCanvasText(measure, 'Supercalifragilisticexpialidocious', 100, 2), [
    'Supercali…',
  ]);
  assert.deepEqual(wrapCanvasText(measure, '   ', 200, 2), []);
});

test('shareOrDownloadListingStoryCard shares PNG file via Web Share API when supported', async () => {
  let shareCalls = 0;
  let downloadCalls = 0;

  const result = await shareOrDownloadListingStoryCard({
    storyDataUrl: TINY_PNG_DATA_URL,
    listingId: 'listing-1',
    shareTitle: 'Nox AT10 18K',
    listingUrl: 'https://raketna.com/en/equipment/listing-1',
    env: {
      canShare: () => true,
      share: async () => {
        shareCalls += 1;
      },
      triggerDownload: () => {
        downloadCalls += 1;
      },
    },
  });

  assert.deepEqual(result, { kind: 'shared' });
  assert.equal(shareCalls, 1);
  assert.equal(downloadCalls, 0);
});

test('shareOrDownloadListingStoryCard returns cancelled without downloading when user cancels native share', async () => {
  const abortErr = Object.assign(new Error('Cancelled'), { name: 'AbortError' });
  let downloadCalls = 0;

  const result = await shareOrDownloadListingStoryCard({
    storyDataUrl: TINY_PNG_DATA_URL,
    listingId: 'listing-1',
    shareTitle: 'Nox AT10 18K',
    listingUrl: 'https://raketna.com/en/equipment/listing-1',
    env: {
      canShare: () => true,
      share: async () => {
        throw abortErr;
      },
      triggerDownload: () => {
        downloadCalls += 1;
      },
    },
  });

  assert.deepEqual(result, { kind: 'cancelled' });
  assert.equal(downloadCalls, 0);
});

test('shareOrDownloadListingStoryCard falls back to PNG download when file sharing is unavailable', async () => {
  const downloaded: Array<{ dataUrl: string; filename: string }> = [];

  const result = await shareOrDownloadListingStoryCard({
    storyDataUrl: TINY_PNG_DATA_URL,
    listingId: 'listing-42',
    shareTitle: 'Bullpadel Vertex 04',
    listingUrl: 'https://raketna.com/ar/equipment/listing-42',
    env: {
      canShare: () => false,
      triggerDownload: (dataUrl, filename) => {
        downloaded.push({ dataUrl, filename });
      },
    },
  });

  assert.deepEqual(result, { kind: 'downloaded' });
  assert.deepEqual(downloaded, [
    {
      dataUrl: TINY_PNG_DATA_URL,
      filename: 'raketna-story-listing-42.png',
    },
  ]);
});
