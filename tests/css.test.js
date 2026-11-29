import { test } from 'node:test';
import assert from 'node:assert/strict';

import { cssRefs } from '../src/core/css.js';

test('cssRefs collects @import and url() references', () => {
  const refs = cssRefs(`
    @import "base.css";
    body { background: url("img/bg.png") no-repeat; }
    @font-face { src: url(fonts/a.woff2) format("woff2"); }
  `);

  assert.deepEqual(refs, [
    ['base.css', 'css'],
    ['img/bg.png', null],
    ['fonts/a.woff2', null],
  ]);
});

test('cssRefs returns an empty list for a stylesheet without references', () => {
  assert.deepEqual(cssRefs('body { color: red; }'), []);
});
