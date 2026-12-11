import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldServeSpaFallback } from './routing.ts';

test('shouldServeSpaFallback allows SPA routes', () => {
  assert.equal(shouldServeSpaFallback('/'), true);
  assert.equal(shouldServeSpaFallback('/services'), true);
  assert.equal(shouldServeSpaFallback('/admin/login'), true);
  assert.equal(shouldServeSpaFallback('/dashboard/orders?status=pending'), true);
});

test('shouldServeSpaFallback blocks API and static asset extensions', () => {
  assert.equal(shouldServeSpaFallback('/api/health'), false);
  assert.equal(shouldServeSpaFallback('/api/v2'), false);
  assert.equal(shouldServeSpaFallback('/assets/index-123.js'), false);
  assert.equal(shouldServeSpaFallback('/assets/index-123.css'), false);
  assert.equal(shouldServeSpaFallback('/favicon.ico'), false);
  assert.equal(shouldServeSpaFallback('/assets/jazzcash-qr.png'), false);
});
