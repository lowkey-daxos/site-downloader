import { test } from 'node:test';
import assert from 'node:assert/strict';

import { localPath, relPath, sanitizeSegment } from '../src/core/paths.js';

test('sanitizeSegment keeps safe names and strips the rest', () => {
  assert.equal(sanitizeSegment('logo.png'), 'logo.png');
  assert.equal(sanitizeSegment('my file.png'), 'my_file.png');
  assert.equal(sanitizeSegment('..'), '_');
  assert.equal(sanitizeSegment(''), '_');
});

test('localPath uses the domain layout by default', () => {
  const used = new Set();
  assert.equal(
    localPath('https://example.com/img/logo.png', 'img', used, 'domain'),
    'example.com/img/logo.png',
  );
});

test('localPath groups by type when asked', () => {
  const used = new Set();
  assert.equal(
    localPath('https://example.com/img/logo.png', 'img', used, 'type'),
    'images/logo.png',
  );
});

test('localPath adds an extension for extensionless files', () => {
  const used = new Set();
  assert.equal(localPath('https://example.com/app', 'js', used, 'type'), 'js/app.js');
});

test('localPath separates query-string variants with a hash', () => {
  const used = new Set();
  const result = localPath('https://example.com/app.js?v=1', 'js', used, 'type');
  assert.match(result, /^js\/app_[a-z0-9]+\.js$/);
  assert.notEqual(localPath('https://example.com/app.js?v=2', 'js', used, 'type'), result);
});

test('localPath never returns the same path twice', () => {
  const used = new Set();
  const first = localPath('https://example.com/a.css', 'css', used, 'type');
  const second = localPath('https://example.com/a.css', 'css', used, 'type');
  assert.equal(first, 'css/a.css');
  assert.equal(second, 'css/a_2.css');
});

test('relPath walks between ZIP folders', () => {
  assert.equal(relPath('example.com/css/app.css', 'example.com/img/bg.png'), '../img/bg.png');
  assert.equal(relPath('example.com/a.html', 'example.com/b.html'), 'b.html');
  assert.equal(relPath('index.html', 'example.com/a.png'), 'example.com/a.png');
});
