import assert from 'node:assert/strict';
import test from 'node:test';
import {
  resolveDomImageStatus,
  resolveMediaImageStatus,
} from '../../src/lib/media-image-state';

test('resolveMediaImageStatus distinguishes empty, loading, loaded, and error states cleanly', () => {
  assert.equal(resolveMediaImageStatus(null, null), 'empty');
  assert.equal(resolveMediaImageStatus('', null), 'empty');
  assert.equal(resolveMediaImageStatus('/api/media/a?variant=card', null), 'loading');
  assert.equal(
    resolveMediaImageStatus('/api/media/a?variant=card', {
      src: '/api/media/a?variant=card',
      status: 'loaded',
    }),
    'loaded',
  );
  assert.equal(
    resolveMediaImageStatus('/api/media/a?variant=card', {
      src: '/api/media/a?variant=card',
      status: 'error',
    }),
    'error',
  );
});

test('resolveMediaImageStatus resets stale loaded or error state when photo src changes', () => {
  assert.equal(
    resolveMediaImageStatus('/api/media/b?variant=card', {
      src: '/api/media/a?variant=card',
      status: 'loaded',
    }),
    'loading',
  );
  assert.equal(
    resolveMediaImageStatus('/api/media/b?variant=card', {
      src: '/api/media/a?variant=card',
      status: 'error',
    }),
    'loading',
  );
});

test('resolveDomImageStatus detects cached loaded and pre-hydration failed images', () => {
  assert.equal(resolveDomImageStatus(false, 0), null);
  assert.equal(resolveDomImageStatus(true, 640), 'loaded');
  assert.equal(resolveDomImageStatus(true, 0), 'error');
});
