// mapping remote urls to safe paths inside the zip

import { DEFAULT_EXT, TYPES } from '../config/types.js';
import { shortHash } from '../utils/hash.js';

// one safe path segment
export function sanitizeSegment(segment) {
  try {
    segment = decodeURIComponent(segment);
  } catch (e) {
    // ignore
  }
  segment = segment.replace(/[^\w.\-~@+=,]/g, '_').slice(0, 80);
  return segment === '' || segment === '.' || segment === '..' ? '_' : segment;
}

// map a url to a unique path, the "used" set keeps collisions out
export function localPath(href, type, used, layout) {
  const url = new URL(href);
  let pathname = url.pathname;
  if (pathname.endsWith('/')) pathname += 'index';

  const segments = pathname.split('/').filter(Boolean).map(sanitizeSegment);
  let file = segments.pop() || 'index';

  // ?v=1 and ?v=2 are different files, keep them apart
  if (url.search) {
    const hash = shortHash(url.search);
    const dot = file.lastIndexOf('.');
    file = dot > 0 ? file.slice(0, dot) + '_' + hash + file.slice(dot) : file + '_' + hash;
  }
  if (!file.includes('.') && DEFAULT_EXT[type]) file += DEFAULT_EXT[type];

  const dirs =
    layout === 'type'
      ? [TYPES[type] ? TYPES[type].folder : 'other']
      : [sanitizeSegment(url.host.replace(':', '_')), ...segments];

  let path = [...dirs, file].join('/');
  let counter = 1;
  while (used.has(path.toLowerCase())) {
    const dot = file.lastIndexOf('.');
    const suffix = '_' + ++counter;
    const next = dot > 0 ? file.slice(0, dot) + suffix + file.slice(dot) : file + suffix;
    path = [...dirs, next].join('/');
  }
  used.add(path.toLowerCase());
  return path;
}

// walk up from one entry and back down to the other
export function relPath(from, to) {
  const fromParts = from.split('/');
  fromParts.pop();
  const toParts = to.split('/');
  while (fromParts.length && toParts.length > 1 && fromParts[0] === toParts[0]) {
    fromParts.shift();
    toParts.shift();
  }
  return '../'.repeat(fromParts.length) + toParts.join('/');
}
