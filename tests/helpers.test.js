import { test } from 'node:test';
import assert from 'node:assert/strict';

import { guessType, isTextual } from '../src/core/classify.js';
import { formatSize } from '../src/utils/format.js';

test('guessType detects common extensions', () => {
  assert.equal(guessType('https://example.com/app.css'), 'css');
  assert.equal(guessType('https://example.com/app.mjs'), 'js');
  assert.equal(guessType('https://example.com/font.woff2'), 'font');
  assert.equal(guessType('https://example.com/video.mp4'), 'media');
  assert.equal(guessType('https://example.com/pic.avif'), 'img');
  assert.equal(guessType('https://example.com/page.html'), 'html');
});

test('guessType falls back to the element hint', () => {
  assert.equal(guessType('https://example.com/asset', 'script'), 'js');
  assert.equal(guessType('https://example.com/asset', 'image'), 'img');
  assert.equal(guessType('https://example.com/asset', 'audio'), 'media');
  assert.equal(guessType('https://example.com/asset', 'css'), 'css');
  assert.equal(guessType('https://example.com/api/data'), 'other');
});

test('isTextual marks code and SVG as text', () => {
  assert.equal(isTextual({ type: 'js', url: 'https://example.com/a.js' }), true);
  assert.equal(isTextual({ type: 'other', url: 'https://example.com/a.json' }), true);
  assert.equal(isTextual({ type: 'img', url: 'https://example.com/icon.svg' }), true);
  assert.equal(isTextual({ type: 'img', url: 'https://example.com/icon.png' }), false);
  assert.equal(isTextual({ type: 'media', url: 'https://example.com/a.mp4' }), false);
});

test('formatSize uses readable units', () => {
  assert.equal(formatSize(0), '');
  assert.equal(formatSize(-1), '');
  assert.equal(formatSize(512), '512 B');
  assert.equal(formatSize(1536), '1.5 KB');
  assert.equal(formatSize(2 * 1048576), '2.0 MB');
  assert.equal(formatSize(3 * 1073741824), '3.0 GB');
});
