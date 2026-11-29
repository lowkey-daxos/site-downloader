// guess from the extension first, then from the element that referenced the url

import { EXT } from '../config/types.js';

export function guessType(url, hint) {
  let ext = '';
  try {
    ext = new URL(url).pathname.split('.').pop().toLowerCase();
  } catch (e) {
    // ignore
  }
  for (const type in EXT) if (EXT[type].includes(ext)) return type;

  if (hint === 'script') return 'js';
  if (hint === 'img' || hint === 'image') return 'img';
  if (hint === 'video' || hint === 'audio') return 'media';
  if (hint === 'css' || hint === 'link') return hint === 'css' ? 'css' : 'other';
  return 'other';
}

// text only, the txt export cannot hold binary
export function isTextual(item) {
  if (item.type === 'html' || item.type === 'css' || item.type === 'js' || item.type === 'other') {
    return true;
  }
  return item.type === 'img' && /\.svg(\?|#|$)/i.test(item.url);
}
