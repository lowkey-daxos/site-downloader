// user settings live in GM storage so they survive a browser restart

export const SETTINGS_KEY = 'sd_settings_v3';

export const DEFAULT_SETTINGS = {
  concurrency: 8, // how many files we pull at the same time
  timeout: 30, // seconds before a request gives up
  retries: 2, // retry network errors, 5xx and 429
  maxMB: 0, // skip files above this size, 0 means no limit
  useCache: true, // let the browser serve same-origin files from its cache
  thirdParty: true, // pull files from other hosts too (CDNs)
  skipThirdApi: true, // drop third-party XHR/api traffic, it is rarely useful
  includeExtensions: false, // keep tampermonkey and extension scripts out of the archive
  compression: 'auto', // auto | store | deflate
  level: 6, // deflate level, 1-9
  layout: 'domain', // domain | type
  htmlMode: 'dom', // dom | source
  rewrite: true, // point links at the local copies
  txtHeaders: true, // add a filename header to every txt section
};

// reading is cheap, writing can throw when storage is full or blocked
export function loadSettings() {
  let saved = {};
  try {
    if (typeof GM_getValue === 'function') saved = GM_getValue(SETTINGS_KEY, {}) || {};
  } catch (e) {
    // ignore
  }
  return Object.assign({}, DEFAULT_SETTINGS, saved);
}

export function saveSettings(settings) {
  try {
    if (typeof GM_setValue === 'function') GM_setValue(SETTINGS_KEY, settings);
  } catch (e) {
    // ignore
  }
}
