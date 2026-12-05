// loads the built userscript into jsdom and checks that the ui mounts, the scan
// works and the selection reacts. npm test builds the bundle first.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const bundle = readFileSync(new URL('../../dist/site-downloader.user.js', import.meta.url), 'utf8');

const PAGE = `<!DOCTYPE html><html><head>
  <link rel="stylesheet" href="/style.css">
  <script src="/app.js"></script>
</head><body>
  <h1>Hello</h1>
  <img src="/a.png" srcset="/b.png 2x">
  <video src="/clip.mp4" poster="/poster.jpg"></video>
  <style>body { background: url(/bg.png); }</style>
  <script>var x = 1;</script>
</body></html>`;

// jsdom page with tampermonkey and jszip stubs, then run the bundle
function boot() {
  const dom = new JSDOM(PAGE, {
    url: 'https://example.com/page?x=1',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(window) {
      window.GM_getValue = (key, fallback) => fallback;
      window.GM_setValue = () => {};
      window.GM_registerMenuCommand = () => {};
      window.GM_xmlhttpRequest = () => ({ abort() {} });
      window.JSZip = class JSZip {};
      if (!window.performance.getEntriesByType) window.performance.getEntriesByType = () => [];
    },
  });

  const script = dom.window.document.createElement('script');
  script.textContent = bundle;
  dom.window.document.documentElement.appendChild(script);

  const host = dom.window.document.getElementById('sd-host');
  assert(host, 'UI host was not mounted');
  assert(host.shadowRoot, 'shadow root is missing');

  return { dom, root: host.shadowRoot };
}

test('mounts the drawer and scans the page', () => {
  const { dom, root } = boot();

  assert.ok(root.getElementById('drawer'), 'drawer is missing');

  root.getElementById('tab').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));

  assert.equal(root.getElementById('chips').querySelectorAll('[data-chip]').length, 7);

  const total = Number(root.getElementById('totCount').textContent);
  assert.ok(total >= 7, `expected at least 7 items, got ${total}`);
  assert.match(root.getElementById('status').textContent, /Found \d+ files\./);
  assert.ok(root.getElementById('files').querySelectorAll('input[data-i]').length > 0);

  dom.window.close();
});

test('toggles a file type chip and Escape closes the drawer', () => {
  const { dom, root } = boot();
  root.getElementById('tab').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));

  const selectedBefore = Number(root.getElementById('selCount').textContent);
  root
    .querySelector('[data-chip="css"]')
    .dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));

  assert.ok(
    Number(root.getElementById('selCount').textContent) < selectedBefore,
    'deselecting CSS should lower the selected count',
  );

  dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(root.getElementById('drawer').classList.contains('open'), false);

  dom.window.close();
});
