// zip export. paths are assigned after all downloads finish, so the archive is
// deterministic. text files are deflated, already compressed media is stored.

import { isTextual } from '../core/classify.js';
import { collect, getMainSource } from '../core/collector.js';
import { rewriteCss } from '../core/css.js';
import { buildDomHtml } from '../core/html.js';
import { cancelErr } from '../core/job.js';
import { localPath } from '../core/paths.js';
import { tick } from '../utils/async.js';
import { saveBlob, skipNote } from './save.js';

// jszip options for one entry
function zipFileOptions(settings, type, url) {
  let method;
  if (settings.compression === 'store') method = 'STORE';
  else if (settings.compression === 'deflate') method = 'DEFLATE';
  else method = isTextual({ type, url }) ? 'DEFLATE' : 'STORE';

  const options = { compression: method, createFolders: false, binary: true };
  if (method === 'DEFLATE') options.compressionOptions = { level: settings.level };
  return options;
}

// stream the zip and report how far the packing got
function generateZip(zip, job, onProgress) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const helper = zip.generateInternalStream({
      type: 'uint8array',
      compression: 'STORE',
      streamFiles: true,
    });

    const abort = () => {
      try {
        helper.pause();
      } catch (e) {
        // ignore
      }
      reject(cancelErr());
    };
    job.aborters.add(abort);

    helper
      .on('data', (data, meta) => {
        chunks.push(data);
        onProgress(meta.percent);
      })
      .on('error', (err) => {
        job.aborters.delete(abort);
        reject(err);
      })
      .on('end', () => {
        job.aborters.delete(abort);
        resolve(new Blob(chunks, { type: 'application/zip' }));
      })
      .resume();
  });
}

// download the selection as a zip
export async function runDownload(state, job, ui) {
  const settings = state.S;
  const zip = new JSZip();
  const pathMap = new Map();
  const used = new Set(['index.html']);
  const rewrite = settings.rewrite && settings.htmlMode === 'dom';

  const { results, stats } = await collect(state, job, ui, false);

  // page order, not completion order, so two runs produce the same archive
  results.forEach((result) => {
    result.local = localPath(result.item.url, result.item.type, used, settings.layout);
    pathMap.set(result.item.url, result.local);
  });

  ui.progress(1, 'Building ZIP…');
  await tick();

  for (const result of results) {
    if (job.cancelled) throw cancelErr();
    const options = zipFileOptions(settings, result.item.type, result.item.url);
    if (result.item.type === 'css' && rewrite) {
      zip.file(
        result.local,
        rewriteCss(result.text, result.item.url, result.local, pathMap),
        Object.assign({}, options, { binary: false }),
      );
    } else {
      zip.file(result.local, result.buf, options);
    }
    // free memory early, big pages can reference hundreds of files
    result.buf = null;
    result.text = null;
  }

  // inline scripts and styles never had a url, they keep their inline/ path
  state.items.forEach((item) => {
    if (!item.checked || !item.inline) return;
    const content =
      rewrite && item.type === 'css'
        ? rewriteCss(item.content, document.baseURI, item.name, pathMap)
        : item.content;
    zip.file(
      item.name,
      content,
      Object.assign(zipFileOptions(settings, item.type, item.name), { binary: false }),
    );
  });

  const main = state.items.find((item) => item.main);
  if (main && main.checked) {
    ui.progress(1, 'Preparing HTML…');
    await tick();
    const mainOptions = Object.assign(zipFileOptions(settings, 'html', 'index.html'), {
      binary: false,
    });

    if (settings.htmlMode === 'source') {
      const buf = await getMainSource(job, settings, stats);
      if (buf) zip.file('index.html', buf, Object.assign({}, mainOptions, { binary: true }));
      else zip.file('index.html', buildDomHtml(pathMap, false, settings), mainOptions);
    } else {
      zip.file('index.html', buildDomHtml(pathMap, rewrite, settings), mainOptions);
    }
  }

  // otherwise the user has no idea which files failed
  if (stats.errors.length) {
    zip.file(
      '_errors.txt',
      `These files could not be downloaded:\n\n${stats.errors.join('\n')}\n`,
      { compression: 'STORE', createFolders: false },
    );
  }

  if (job.cancelled) throw cancelErr();

  const blob = await generateZip(zip, job, (percent) =>
    ui.progress(percent / 100, `Packing ZIP… ${Math.round(percent)}%`),
  );

  if (job.cancelled) throw cancelErr();
  saveBlob(blob, 'zip');

  return {
    files: Object.keys(zip.files).length,
    errors: stats.errors.length,
    skipped: skipNote(stats),
    size: blob.size,
  };
}
