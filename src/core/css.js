// pulling references out of css and pointing them at the local copies

import { SKIP_URL } from '../utils/url.js';
import { relPath } from './paths.js';

export const RE_IMPORT = /@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]+)\1/gi;
export const RE_URL = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;

// every @import and url() in a stylesheet
export function cssRefs(text) {
  const out = [];
  let match;

  RE_IMPORT.lastIndex = 0;
  while ((match = RE_IMPORT.exec(text))) out.push([match[2], 'css']);

  RE_URL.lastIndex = 0;
  while ((match = RE_URL.exec(text))) out.push([match[2], null]);

  return out;
}

// memoised url -> local path resolver, unknown urls stay absolute
export function makeFixer(base, fromLocal, pathMap) {
  const memo = new Map();
  return function fix(raw) {
    if (!raw) return null;
    raw = raw.trim();
    if (!raw || SKIP_URL.test(raw)) return null;
    if (memo.has(raw)) return memo.get(raw);

    let result = null;
    try {
      const abs = new URL(raw, base);
      const hash = abs.hash;
      abs.hash = '';
      const local = pathMap.get(abs.href);
      result = local ? relPath(fromLocal, local) + hash : abs.href + hash;
    } catch (e) {
      result = null;
    }
    memo.set(raw, result);
    return result;
  };
}

// rewrite refs so the page works from disk
export function rewriteCss(text, base, fromLocal, pathMap) {
  const fix = makeFixer(base, fromLocal, pathMap);

  text = text.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (match, quote, url) => {
    const local = fix(url);
    return local ? `url("${local}")` : match;
  });
  text = text.replace(/@import\s+(['"])([^'"]+)\1/gi, (match, quote, url) => {
    const local = fix(url);
    return local ? `@import "${local}"` : match;
  });
  return text;
}
