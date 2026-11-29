// txt export. everything text lands in one file, binary is skipped and counted
// instead of being silently mangled.

import { TYPE_ORDER } from '../config/types.js';
import { collect, getMainSource } from '../core/collector.js';
import { buildDomHtml } from '../core/html.js';
import { cancelErr } from '../core/job.js';
import { pageUrl } from '../core/page-url.js';
import { tick } from '../utils/async.js';
import { saveBlob, skipNote } from './save.js';

export async function runDownloadTxt(state, job, ui) {
  const settings = state.S;
  const lenient = new TextDecoder('utf-8');
  const strict = new TextDecoder('utf-8', { fatal: true });
  const parts = [];

  const { results, stats } = await collect(state, job, ui, true);

  ui.progress(1, 'Building TXT…');
  await tick();

  for (const result of results) {
    const type = result.item.type;
    let text = result.text;

    // strict decoding is how an "other" file proves it is actually text
    if (text == null) {
      if (type === 'other' || type === 'img') {
        try {
          text = strict.decode(result.buf);
        } catch (e) {
          stats.skippedBinary++;
          text = null;
        }
      } else {
        text = lenient.decode(result.buf);
      }
    }
    result.buf = null;
    if (text !== null) {
      parts.push({ type, seq: result.seq, label: result.item.url, text });
    }
  }

  state.items.forEach((item, index) => {
    if (item.checked && item.inline) {
      parts.push({
        type: item.type,
        seq: index,
        label: 'inline: ' + item.name,
        text: item.content,
      });
    }
  });

  const main = state.items.find((item) => item.main);
  if (main && main.checked) {
    let html;
    if (settings.htmlMode === 'source') {
      const buf = await getMainSource(job, settings, stats);
      html = buf ? lenient.decode(buf) : buildDomHtml(new Map(), false, settings);
    } else {
      html = buildDomHtml(new Map(), false, settings);
    }
    parts.push({ type: 'html', seq: -1, label: pageUrl, text: html });
  }

  if (job.cancelled) throw cancelErr();

  if (!parts.length) {
    return { files: 0, errors: stats.errors.length, skipped: skipNote(stats), empty: true };
  }

  parts.sort((a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.seq - b.seq);

  // blob pieces instead of one giant string, otherwise huge pages eat all the ram
  const pieces = [];
  parts.forEach((part, index) => {
    if (index) pieces.push('\n\n');
    if (settings.txtHeaders) pieces.push(`// ===== ${part.label} =====\n`);
    pieces.push(part.text.replace(/\s+$/, ''));
  });
  if (stats.errors.length) {
    pieces.push(
      `\n\n// ===== Files that could not be downloaded =====\n${stats.errors.join('\n')}`,
    );
  }
  pieces.push('\n');

  const blob = new Blob(pieces, { type: 'text/plain;charset=utf-8' });
  saveBlob(blob, 'txt');
  return {
    files: parts.length,
    errors: stats.errors.length,
    skipped: skipNote(stats),
    size: blob.size,
  };
}
