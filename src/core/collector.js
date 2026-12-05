// shared by both exports: download the selection with a fixed worker pool and
// pick up css dependencies along the way

import { PRIORITY } from '../config/types.js';
import { formatSize } from '../utils/format.js';
import { SKIP_URL, isThirdParty } from '../utils/url.js';
import { guessType, isTextual } from './classify.js';
import { cssRefs } from './css.js';
import { cancelErr } from './job.js';
import { fetchBuf } from './network.js';
import { pageUrl } from './page-url.js';

function isAccepted(item, state, stats, textOnly) {
  const settings = state.S;

  // the txt export can only hold text
  if (textOnly && !isTextual(item)) {
    stats.skippedBinary++;
    return false;
  }

  if (isThirdParty(item.url)) {
    if (!settings.thirdParty || (settings.skipThirdApi && item.type === 'other')) {
      stats.skippedThird++;
      return false;
    }
  }
  return true;
}

export async function collect(state, job, ui, textOnly) {
  const settings = state.S;
  const decoder = new TextDecoder('utf-8');
  const known = new Set(state.items.map((item) => item.url));
  const stats = { errors: [], skippedBinary: 0, skippedLarge: 0, skippedThird: 0, bytes: 0 };
  const results = [];
  let discoveredSeq = 1e6;

  // page order, then css first so the offline page looks right
  const queue = [];
  state.items.forEach((item, index) => {
    if (!item.checked || item.main || item.inline) return;
    if (isAccepted(item, state, stats, textOnly)) queue.push({ item, seq: index });
  });
  queue.sort((a, b) => PRIORITY[a.item.type] - PRIORITY[b.item.type] || a.seq - b.seq);

  let queueIndex = 0;
  let total = queue.length;
  let done = 0;
  const startedAt = performance.now();

  const report = () => {
    const seconds = Math.max(0.2, (performance.now() - startedAt) / 1000);
    const speed = formatSize(stats.bytes / seconds);
    ui.progress(
      total ? done / total : 1,
      `Downloaded ${done} of ${total} · ${formatSize(stats.bytes) || '0 B'}` +
        (speed ? ` · ${speed}/s` : ''),
    );
  };
  ui.progress(0, 'Downloading files…');

  async function worker() {
    while (!job.cancelled && queueIndex < queue.length) {
      const entry = queue[queueIndex++];
      const item = entry.item;
      try {
        const response = await fetchBuf(item.url, job, settings);
        stats.bytes += response.buf.byteLength;

        const result = { item, buf: response.buf, seq: entry.seq };
        results.push(result);

        // a stylesheet can pull in fonts and background images
        if (item.type === 'css') {
          const text = decoder.decode(response.buf);
          result.text = text;
          cssRefs(text).forEach(([raw, hint]) => {
            if (!raw || SKIP_URL.test(raw.trim())) return;

            let abs;
            try {
              abs = new URL(raw.trim(), item.url);
            } catch (e) {
              return;
            }
            if (!/^(https?|file):$/.test(abs.protocol)) return;
            abs.hash = '';

            const href = abs.href;
            if (known.has(href)) return;
            known.add(href);

            const type = hint || guessType(href);
            const candidate = {
              url: href,
              type,
              checked: !!state.catOn[type],
              discovered: true,
              size: 0,
            };
            state.items.push(candidate);

            if (candidate.checked && isAccepted(candidate, state, stats, textOnly)) {
              queue.push({ item: candidate, seq: ++discoveredSeq });
              total++;
            }
          });
        }
      } catch (e) {
        // one dead file should not kill the whole download
        if (job.cancelled || e.cancelled) break;
        if (e.skipped) stats.skippedLarge++;
        else stats.errors.push(`${item.url} - ${e.message}`);
      }
      done++;
      report();
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, settings.concurrency) }, worker));
  if (job.cancelled) throw cancelErr();

  // downloads finish out of order, the zip wants page order
  results.sort((a, b) => a.seq - b.seq);
  return { results, stats };
}

// used by the "original" html mode, the live dom is not what we want there
export async function getMainSource(job, settings, stats) {
  try {
    const response = await fetchBuf(pageUrl, job, settings);
    return response.buf;
  } catch (e) {
    if (job.cancelled) throw cancelErr();
    stats.errors.push(`${pageUrl} (original source) - ${e.message}`);
    return null;
  }
}
