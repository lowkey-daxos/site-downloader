// wires the ui, the app state and the downloads together

import { RENDER_CHUNK } from './config/constants.js';
import { loadSettings } from './config/settings.js';
import { TYPES } from './config/types.js';
import { cancelErr, makeJob } from './core/job.js';
import { scan } from './core/scanner.js';
import { runDownloadTxt } from './export/txt.js';
import { runDownload } from './export/zip.js';
import { formatSize } from './utils/format.js';
import { esc } from './utils/dom.js';
import { createFileList } from './ui/files.js';
import { createGui } from './ui/gui.js';
import { initOptionsPanel } from './ui/options.js';

// safe to call once per page
export function init() {
  const settings = loadSettings();
  const root = createGui();
  if (!root) return;

  const $ = (selector) => root.querySelector(selector);

  const state = {
    S: settings,
    items: [],
    vis: [],
    catOn: {},
    query: '',
    showType: 'all',
    limit: RENDER_CHUNK,
    busy: false,
    job: null,
  };
  Object.keys(TYPES).forEach((type) => {
    state.catOn[type] = true;
  });

  initOptionsPanel(root, settings);
  const files = createFileList(root, state);

  // progress is throttled, a fast page would repaint on every single file
  let lastPaint = 0;
  const ui = {
    progress(fraction, message) {
      const now = performance.now();
      if (fraction < 1 && fraction > 0 && now - lastPaint < 90) return;
      lastPaint = now;

      $('#barfill').style.width = Math.round(Math.max(0, Math.min(1, fraction)) * 100) + '%';
      if (message) $('#status').textContent = message;
    },
  };

  $('#showType').innerHTML =
    '<option value="all">All types</option>' +
    Object.keys(TYPES)
      .map((type) => `<option value="${type}">${esc(TYPES[type].long)}</option>`)
      .join('');

  // scanning, selection and the busy state

  function doScan() {
    const previous = new Map(state.items.map((item) => [item.url, item.checked]));
    state.items = scan(settings);

    // Keep the user's previous selection for files that still exist.
    state.items.forEach((item) => {
      if (previous.has(item.url)) item.checked = previous.get(item.url);
    });

    state.limit = RENDER_CHUNK;
    files.render();
    files.sync();
    ui.progress(0, `Found ${state.items.length} files.`);
  }

  function setOnly(types) {
    Object.keys(TYPES).forEach((type) => {
      state.catOn[type] = types.includes(type);
    });
    state.items.forEach((item) => {
      item.checked = !!state.catOn[item.type];
    });
    files.sync();
  }

  function setBusy(busy) {
    state.busy = busy;
    ['rescan', 'selShown', 'deselShown'].forEach((id) => {
      $('#' + id).disabled = busy;
    });
    $('#cancel').hidden = !busy;
    if (busy) $('#cancel').disabled = false;
    $('#rescan').hidden = busy;

    const selected = state.items.filter((item) => item.checked).length;
    $('#go').disabled = busy || selected === 0;
    $('#goTxt').disabled = busy || selected === 0;
  }

  // drawer and options panel

  function openDrawer() {
    $('#drawer').classList.add('open');
    $('#tab').style.display = 'none';
    if (!state.items.length) doScan();
  }

  function closeDrawer() {
    $('#drawer').classList.remove('open');
    $('#tab').style.display = '';
    $('#optionsPanel').classList.remove('open');
  }

  const openOptions = () => $('#optionsPanel').classList.add('open');
  const closeOptions = () => $('#optionsPanel').classList.remove('open');

  // event wiring

  $('#tab').addEventListener('click', openDrawer);
  $('#close').addEventListener('click', closeDrawer);
  $('#optionsBtn').addEventListener('click', openOptions);
  $('#optionsBack').addEventListener('click', closeOptions);

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if ($('#optionsPanel').classList.contains('open')) {
      closeOptions();
      return;
    }
    if ($('#drawer').classList.contains('open')) closeDrawer();
  });

  root.querySelectorAll('[data-preset]').forEach((button) => {
    button.addEventListener('click', () => {
      if (state.busy) return;
      const preset = button.dataset.preset;
      if (preset === 'all') setOnly(Object.keys(TYPES));
      else if (preset === 'none') setOnly([]);
      else setOnly([preset]);
    });
  });

  $('#chips').addEventListener('click', (event) => {
    if (state.busy) return;
    const chip = event.target.closest('[data-chip]');
    if (!chip) return;

    const type = chip.dataset.chip;
    const items = state.items.filter((item) => item.type === type);
    const allOn = items.length ? items.every((item) => item.checked) : state.catOn[type];
    state.catOn[type] = !allOn;
    items.forEach((item) => {
      item.checked = !allOn;
    });
    files.sync();
  });

  $('#files').addEventListener('change', (event) => {
    const checkbox = event.target.closest('input[data-i]');
    if (!checkbox) return;

    const item = state.items[+checkbox.dataset.i];
    item.checked = checkbox.checked;
    state.catOn[item.type] = state.items.some((i) => i.type === item.type && i.checked);
    files.sync();
  });

  $('#files').addEventListener('click', (event) => {
    if (!event.target.closest('[data-more]')) return;
    state.limit += RENDER_CHUNK;
    files.render();
  });

  let searchTimer = 0;
  $('#search').addEventListener('input', (event) => {
    state.query = event.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.limit = RENDER_CHUNK;
      files.render();
    }, 120);
  });

  $('#showType').addEventListener('change', (event) => {
    state.showType = event.target.value;
    state.limit = RENDER_CHUNK;
    files.render();
  });

  $('#selShown').addEventListener('click', () => {
    state.vis.forEach((index) => {
      state.items[index].checked = true;
    });
    Object.keys(TYPES).forEach((type) => {
      state.catOn[type] =
        state.items.some((i) => i.type === type && i.checked) || state.catOn[type];
    });
    files.sync();
  });

  $('#deselShown').addEventListener('click', () => {
    state.vis.forEach((index) => {
      state.items[index].checked = false;
    });
    Object.keys(TYPES).forEach((type) => {
      if (state.items.some((i) => i.type === type)) {
        state.catOn[type] = state.items.some((i) => i.type === type && i.checked);
      }
    });
    files.sync();
  });

  $('#rescan').addEventListener('click', () => {
    if (!state.busy) doScan();
  });

  root.querySelector('[data-set=includeExtensions]').addEventListener('change', () => {
    if (!state.busy && state.items.length) doScan();
  });

  $('#cancel').addEventListener('click', () => {
    if (!state.job) return;
    $('#cancel').disabled = true;
    state.job.cancel();
  });

  // one download run

  async function start(kind) {
    if (state.busy) return;
    if (!state.items.some((item) => item.checked)) {
      ui.progress(0, 'Nothing selected.');
      return;
    }

    state.job = makeJob();
    setBusy(true);

    try {
      const job = state.job;
      const run = kind === 'zip' ? runDownload(state, job, ui) : runDownloadTxt(state, job, ui);

      // Avoid an unhandled rejection if we stop waiting for the run after Cancel.
      run.catch(() => {});

      const result = await Promise.race([
        run,
        job.promise.then(() => {
          throw cancelErr();
        }),
      ]);

      lastPaint = 0;
      if (result.empty) {
        ui.progress(0, "No text files to save. Images, fonts and media can't go into a .txt.");
      } else {
        const extra = result.skipped.slice();
        if (result.errors) {
          extra.push(`${result.errors} failed${kind === 'zip' ? ' – see _errors.txt' : ''}`);
        }
        const what = kind === 'zip' ? 'in the ZIP' : 'in one .txt';
        ui.progress(
          1,
          `Done: ${result.files} files ${what} (${formatSize(result.size)})` +
            (extra.length ? ` · ${extra.join(', ')}.` : '.'),
        );
      }
    } catch (err) {
      lastPaint = 0;
      if (err && err.cancelled) {
        ui.progress(0, 'Cancelled.');
      } else {
        console.error('[Site Downloader]', err);
        ui.progress(0, 'Error: ' + (err && err.message ? err.message : err));
      }
    } finally {
      state.job = null;
      setBusy(false);
      files.render();
      files.sync();
    }
  }

  $('#go').addEventListener('click', () => start('zip'));
  $('#goTxt').addEventListener('click', () => start('txt'));

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('Open Site Downloader', openDrawer);
  }
}
