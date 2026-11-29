// ==UserScript==
// @name         Site Downloader – save any page as a ZIP
// @namespace    https://github.com/lowkey-daxos/site-downloader
// @version      3.1.0
// @description  Download the current page (HTML, CSS, JS, images, fonts, media…) as a ZIP or all code as one .txt. Fast parallel downloads, retries, cancel, smart compression and persistent settings.
// @author       lowkey-daxos
// @license      MIT
// @match        *://*/*
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      *
// @require      https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js
// @updateURL    https://raw.githubusercontent.com/lowkey-daxos/site-downloader/main/dist/site-downloader.user.js
// @downloadURL  https://raw.githubusercontent.com/lowkey-daxos/site-downloader/main/dist/site-downloader.user.js
// @run-at       document-idle
// ==/UserScript==

/*!
 * Site Downloader - https://github.com/lowkey-daxos/site-downloader
 * Copyright (c) 2026 lowkey-daxos
 * SPDX-License-Identifier: MIT (full text in LICENSE)
 *
 * Icons: Feather Icons, Copyright (c) 2013-2023 Cole Bemis (MIT).
 * Third-party notices: THIRD_PARTY_NOTICES.txt
 *
 * Downloaded pages and assets remain the property of their owners. Use this
 * tool only where the site's terms and your local law allow it. No warranty.
 */

'use strict';
(() => {
  // src/config/constants.js
  var RENDER_CHUNK = 400;

  // src/config/settings.js
  var SETTINGS_KEY = "sd_settings_v3";
  var DEFAULT_SETTINGS = {
    concurrency: 8,
    // how many files we pull at the same time
    timeout: 30,
    // seconds before a request gives up
    retries: 2,
    // retry network errors, 5xx and 429
    maxMB: 0,
    // skip files above this size, 0 means no limit
    useCache: true,
    // let the browser serve same-origin files from its cache
    thirdParty: true,
    // pull files from other hosts too (CDNs)
    skipThirdApi: true,
    // drop third-party XHR/api traffic, it is rarely useful
    includeExtensions: false,
    // keep tampermonkey and extension scripts out of the archive
    compression: "auto",
    // auto | store | deflate
    level: 6,
    // deflate level, 1-9
    layout: "domain",
    // domain | type
    htmlMode: "dom",
    // dom | source
    rewrite: true,
    // point links at the local copies
    txtHeaders: true
    // add a filename header to every txt section
  };
  function loadSettings() {
    let saved = {};
    try {
      if (typeof GM_getValue === "function") saved = GM_getValue(SETTINGS_KEY, {}) || {};
    } catch (e) {
    }
    return Object.assign({}, DEFAULT_SETTINGS, saved);
  }
  function saveSettings(settings) {
    try {
      if (typeof GM_setValue === "function") GM_setValue(SETTINGS_KEY, settings);
    } catch (e) {
    }
  }

  // src/config/types.js
  var TYPES = {
    html: { label: "HTML", long: "HTML pages", folder: "html", color: "#f08a5d" },
    css: { label: "CSS", long: "Stylesheets", folder: "css", color: "#6ea8fe" },
    js: { label: "JS", long: "JavaScript", folder: "js", color: "#f3c969" },
    img: { label: "Images", long: "Images & icons", folder: "images", color: "#7bd3a5" },
    font: { label: "Fonts", long: "Fonts", folder: "fonts", color: "#c39bf0" },
    media: { label: "Media", long: "Video & audio", folder: "media", color: "#f07ca8" },
    other: { label: "Other", long: "Other (JSON, XHR…)", folder: "other", color: "#9aa3b2" }
  };
  var EXT = {
    html: ["html", "htm", "xhtml"],
    css: ["css"],
    js: ["js", "mjs", "cjs"],
    img: ["png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "avif", "bmp", "apng", "cur"],
    font: ["woff", "woff2", "ttf", "otf", "eot"],
    media: ["mp4", "webm", "ogg", "ogv", "mp3", "wav", "m4a", "aac", "flac", "mov", "m3u8", "vtt"]
  };
  var DEFAULT_EXT = { html: ".html", css: ".css", js: ".js" };
  var PRIORITY = { css: 0, js: 1, html: 2, other: 3, img: 4, font: 5, media: 6 };
  var TYPE_ORDER = { html: 0, css: 1, js: 2, img: 3, other: 4 };

  // src/core/job.js
  function makeJob() {
    const aborters = /* @__PURE__ */ new Set();
    let resolveCancel;
    const promise = new Promise((resolve) => {
      resolveCancel = resolve;
    });
    return {
      cancelled: false,
      aborters,
      promise,
      hosts: /* @__PURE__ */ new Map(),
      // host -> first request to that host
      probe: Promise.resolve(),
      // chain, so only one new host is tried at a time
      cancel() {
        if (this.cancelled) return;
        this.cancelled = true;
        resolveCancel();
        const list = Array.from(aborters);
        aborters.clear();
        list.forEach((abort) => {
          try {
            abort();
          } catch (e) {
          }
        });
      }
    };
  }
  var cancelErr = () => {
    const err = new Error("cancelled");
    err.cancelled = true;
    err.noRetry = true;
    return err;
  };
  var sizeErr = () => {
    const err = new Error("over size limit");
    err.skipped = true;
    err.noRetry = true;
    return err;
  };

  // src/core/extension-filter.js
  var EXT_PROTO = /^(chrome-extension|moz-extension|safari-web-extension|safari-extension|ms-browser-extension|extension):/i;
  var EXT_ID = /^(tampermonkey|violentmonkey|greasemonkey|userscript|__tm|tm|gm|vm|darkreader|grammarly|lastpass|__lpform|stylus|ublock|adblock|dashlane|bitwarden|1password|google-translate)(?:[-_]|$)/i;
  var EXT_ATTR = /^(data-)?(tm|gm|vm|userscript|tampermonkey|violentmonkey|darkreader|grammarly|lastpass|stylus|bitwarden|dashlane)(-|$)/i;
  var EXT_TAG = /^(grammarly|lastpass|bitwarden|dashlane|darkreader|tampermonkey|violentmonkey)(-|$)/i;
  var EXT_TEXT = /==UserScript==|\bGM_(info|getValue|setValue|addStyle|xmlhttpRequest|registerMenuCommand)\b|\bGM\.(info|getValue|setValue)\b/;
  function isExtensionElement(el) {
    const tag = el.tagName.toLowerCase();
    if (EXT_TAG.test(tag)) return true;
    const ref = (el.getAttribute("src") || el.getAttribute("href") || "").trim();
    if (ref && EXT_PROTO.test(ref)) return true;
    if (el.id && EXT_ID.test(el.id)) return true;
    const attrs = el.attributes;
    for (let i = 0; i < attrs.length; i++) {
      if (EXT_ATTR.test(attrs[i].name)) return true;
    }
    if (tag === "script" && !el.hasAttribute("src")) {
      const text = el.textContent || "";
      if (text && EXT_TEXT.test(text.length > 8e3 ? text.slice(0, 8e3) : text)) return true;
    }
    return false;
  }
  function stripExtensionAttrs(el) {
    Array.from(el.attributes).forEach((attr) => {
      if (EXT_ATTR.test(attr.name)) el.removeAttribute(attr.name);
    });
  }

  // src/utils/url.js
  var SKIP_URL = /^(data:|blob:|javascript:|#|mailto:|tel:|about:)/i;
  function isThirdParty(url) {
    try {
      return new URL(url).host !== location.host;
    } catch (e) {
      return false;
    }
  }

  // src/utils/hash.js
  function shortHash(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = (h << 5) + h + str.charCodeAt(i) | 0;
    return (h >>> 0).toString(36);
  }

  // src/core/paths.js
  function sanitizeSegment(segment) {
    try {
      segment = decodeURIComponent(segment);
    } catch (e) {
    }
    segment = segment.replace(/[^\w.\-~@+=,]/g, "_").slice(0, 80);
    return segment === "" || segment === "." || segment === ".." ? "_" : segment;
  }
  function localPath(href, type, used, layout) {
    const url = new URL(href);
    let pathname = url.pathname;
    if (pathname.endsWith("/")) pathname += "index";
    const segments = pathname.split("/").filter(Boolean).map(sanitizeSegment);
    let file = segments.pop() || "index";
    if (url.search) {
      const hash = shortHash(url.search);
      const dot = file.lastIndexOf(".");
      file = dot > 0 ? file.slice(0, dot) + "_" + hash + file.slice(dot) : file + "_" + hash;
    }
    if (!file.includes(".") && DEFAULT_EXT[type]) file += DEFAULT_EXT[type];
    const dirs = layout === "type" ? [TYPES[type] ? TYPES[type].folder : "other"] : [sanitizeSegment(url.host.replace(":", "_")), ...segments];
    let path = [...dirs, file].join("/");
    let counter = 1;
    while (used.has(path.toLowerCase())) {
      const dot = file.lastIndexOf(".");
      const suffix = "_" + ++counter;
      const next = dot > 0 ? file.slice(0, dot) + suffix + file.slice(dot) : file + suffix;
      path = [...dirs, next].join("/");
    }
    used.add(path.toLowerCase());
    return path;
  }
  function relPath(from, to) {
    const fromParts = from.split("/");
    fromParts.pop();
    const toParts = to.split("/");
    while (fromParts.length && toParts.length > 1 && fromParts[0] === toParts[0]) {
      fromParts.shift();
      toParts.shift();
    }
    return "../".repeat(fromParts.length) + toParts.join("/");
  }

  // src/core/css.js
  var RE_IMPORT = /@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]+)\1/gi;
  var RE_URL = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
  function cssRefs(text) {
    const out = [];
    let match;
    RE_IMPORT.lastIndex = 0;
    while (match = RE_IMPORT.exec(text)) out.push([match[2], "css"]);
    RE_URL.lastIndex = 0;
    while (match = RE_URL.exec(text)) out.push([match[2], null]);
    return out;
  }
  function makeFixer(base, fromLocal, pathMap) {
    const memo = /* @__PURE__ */ new Map();
    return function fix(raw) {
      if (!raw) return null;
      raw = raw.trim();
      if (!raw || SKIP_URL.test(raw)) return null;
      if (memo.has(raw)) return memo.get(raw);
      let result = null;
      try {
        const abs = new URL(raw, base);
        const hash = abs.hash;
        abs.hash = "";
        const local = pathMap.get(abs.href);
        result = local ? relPath(fromLocal, local) + hash : abs.href + hash;
      } catch (e) {
        result = null;
      }
      memo.set(raw, result);
      return result;
    };
  }
  function rewriteCss(text, base, fromLocal, pathMap) {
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

  // src/core/classify.js
  function guessType(url, hint) {
    let ext = "";
    try {
      ext = new URL(url).pathname.split(".").pop().toLowerCase();
    } catch (e) {
    }
    for (const type in EXT) if (EXT[type].includes(ext)) return type;
    if (hint === "script") return "js";
    if (hint === "img" || hint === "image") return "img";
    if (hint === "video" || hint === "audio") return "media";
    if (hint === "css" || hint === "link") return hint === "css" ? "css" : "other";
    return "other";
  }
  function isTextual(item) {
    if (item.type === "html" || item.type === "css" || item.type === "js" || item.type === "other") {
      return true;
    }
    return item.type === "img" && /\.svg(\?|#|$)/i.test(item.url);
  }

  // src/core/page-url.js
  var pageUrl = (() => {
    const url = new URL(location.href);
    url.hash = "";
    return url.href;
  })();

  // src/core/scanner.js
  var SCAN_SELECTOR = 'link[href],script,style,img,[srcset],video,audio,source,track,input[type=image],[style*="url("]';
  function scan(settings) {
    const map = /* @__PURE__ */ new Map();
    const inline = [];
    const base = document.baseURI;
    const add = (raw, type, hint) => {
      if (!raw) return;
      raw = String(raw).trim();
      if (!raw || /^(data|blob|javascript|about|mailto|tel):/i.test(raw)) return;
      let abs;
      try {
        abs = new URL(raw, base);
      } catch (e) {
        return;
      }
      if (!/^(https?|file):$/.test(abs.protocol)) {
        if (!(settings.includeExtensions && EXT_PROTO.test(abs.protocol))) return;
      }
      abs.hash = "";
      const href = abs.href;
      if (href === pageUrl) return;
      if (!map.has(href)) {
        map.set(href, { url: href, type: type || guessType(href, hint), checked: true });
      }
    };
    const addCssRefs = (text) => cssRefs(text).forEach(([url, type]) => add(url, type));
    let scriptCount = 0;
    let styleCount = 0;
    const skipExtensions = !settings.includeExtensions;
    document.querySelectorAll(SCAN_SELECTOR).forEach((el) => {
      if (skipExtensions && isExtensionElement(el)) return;
      const tag = el.tagName.toLowerCase();
      switch (tag) {
        case "link": {
          const rel = (el.getAttribute("rel") || "").toLowerCase();
          const href = el.getAttribute("href");
          if (rel.includes("stylesheet")) add(href, "css");
          else if (rel.includes("icon") || rel.includes("apple-touch") || rel.includes("mask-icon")) {
            add(href, "img");
          } else if (rel.includes("modulepreload")) add(href, "js");
          else if (rel.includes("preload")) {
            const as = (el.getAttribute("as") || "").toLowerCase();
            const asType = {
              style: "css",
              script: "js",
              image: "img",
              font: "font",
              audio: "media",
              video: "media"
            };
            add(href, asType[as] || null);
          } else if (rel.includes("manifest")) add(href, "other");
          break;
        }
        case "script": {
          if (el.src) {
            add(el.getAttribute("src"), "js");
            break;
          }
          const text = el.textContent;
          if (!text || !text.trim()) break;
          const type = (el.type || "").toLowerCase();
          scriptCount++;
          if (type.includes("json")) {
            inline.push({ name: `inline/data-${scriptCount}.json`, type: "other", content: text });
          } else if (!type || type.includes("javascript") || type === "module") {
            inline.push({ name: `inline/script-${scriptCount}.js`, type: "js", content: text });
          }
          break;
        }
        case "style": {
          const text = el.textContent;
          if (!text || !text.trim()) break;
          styleCount++;
          inline.push({ name: `inline/style-${styleCount}.css`, type: "css", content: text });
          addCssRefs(text);
          break;
        }
        case "img":
          add(el.getAttribute("src"), "img");
          add(el.getAttribute("data-src"), "img");
          break;
        case "video":
          add(el.getAttribute("src"), "media");
          add(el.getAttribute("poster"), "img");
          break;
        case "audio":
          add(el.getAttribute("src"), "media");
          break;
        case "source": {
          const inPicture = el.parentElement && el.parentElement.tagName === "PICTURE";
          add(el.getAttribute("src"), inPicture ? "img" : "media");
          break;
        }
        case "track":
          add(el.getAttribute("src"), "media");
          break;
        case "input":
          add(el.getAttribute("src"), "img");
          break;
        default:
          break;
      }
      const srcset = el.getAttribute("srcset");
      if (srcset) srcset.split(",").forEach((part) => add(part.trim().split(/\s+/)[0], "img"));
      const style = el.getAttribute("style");
      if (style && style.includes("url(")) addCssRefs(style);
    });
    const sizes = /* @__PURE__ */ new Map();
    performance.getEntriesByType("resource").forEach((entry) => {
      const initiator = entry.initiatorType;
      if (initiator === "iframe" || initiator === "beacon" || initiator === "ping") return;
      add(entry.name, null, initiator);
      const size = entry.decodedBodySize || entry.transferSize || 0;
      if (size) sizes.set(entry.name.split("#")[0], size);
    });
    const items = [];
    items.push({
      main: true,
      url: pageUrl,
      type: "html",
      checked: true,
      name: "index.html",
      size: 0
    });
    inline.forEach((item) => {
      items.push({
        inline: true,
        url: "inline:" + item.name,
        name: item.name,
        type: item.type,
        content: item.content,
        checked: true,
        size: item.content.length
      });
    });
    map.forEach((value) => {
      value.size = sizes.get(value.url) || 0;
      items.push(value);
    });
    return items;
  }

  // src/utils/format.js
  function formatSize(bytes) {
    if (!bytes || bytes < 0) return "";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
    if (bytes < 1073741824) return (bytes / 1048576).toFixed(1) + " MB";
    return (bytes / 1073741824).toFixed(1) + " GB";
  }

  // src/utils/async.js
  var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  var tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  // src/core/network.js
  function gmFetch(url, job, settings) {
    return new Promise((resolve, reject) => {
      const max = settings.maxMB > 0 ? settings.maxMB * 1048576 : 0;
      let req = null;
      let settled = false;
      const abortReq = () => {
        try {
          if (req && req.abort) req.abort();
        } catch (e) {
        }
      };
      const abort = () => {
        abortReq();
        finish(reject, cancelErr());
      };
      job.aborters.add(abort);
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        job.aborters.delete(abort);
        fn(value);
      };
      if (job.cancelled) {
        finish(reject, cancelErr());
        return;
      }
      const details = {
        method: "GET",
        url,
        responseType: "arraybuffer",
        timeout: settings.timeout * 1e3,
        headers: { Referer: location.href },
        onload: (response) => {
          if (response.status >= 200 && response.status < 300 || response.status === 0) {
            if (max && response.response && response.response.byteLength > max) {
              return finish(reject, sizeErr());
            }
            finish(resolve, { buf: response.response, finalUrl: response.finalUrl || url });
          } else {
            const err = new Error("HTTP " + response.status);
            err.httpStatus = response.status;
            finish(reject, err);
          }
        },
        onerror: () => finish(reject, new Error("network error")),
        ontimeout: () => finish(reject, new Error("timed out")),
        onabort: () => finish(reject, job.cancelled ? cancelErr() : new Error("aborted"))
      };
      if (max) {
        details.onprogress = (response) => {
          if (response.lengthComputable && response.total > max || response.loaded > max) {
            abortReq();
            finish(reject, sizeErr());
          }
        };
      }
      req = GM_xmlhttpRequest(details);
    });
  }
  async function nativeFetch(url, job, settings) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    job.aborters.add(abort);
    const timer = setTimeout(abort, settings.timeout * 1e3);
    const max = settings.maxMB > 0 ? settings.maxMB * 1048576 : 0;
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        credentials: "same-origin",
        cache: settings.useCache ? "force-cache" : "default"
      });
      if (!res.ok) {
        const err = new Error("HTTP " + res.status);
        err.httpStatus = res.status;
        throw err;
      }
      const len = +res.headers.get("content-length");
      if (max && len > max) {
        controller.abort();
        throw sizeErr();
      }
      const buf = await res.arrayBuffer();
      if (max && buf.byteLength > max) throw sizeErr();
      return { buf, finalUrl: res.url || url };
    } catch (e) {
      if (job.cancelled) throw cancelErr();
      if (e.name === "AbortError") throw new Error("timed out");
      throw e;
    } finally {
      clearTimeout(timer);
      job.aborters.delete(abort);
    }
  }
  async function gateHost(url, job, run) {
    let host = "";
    try {
      host = new URL(url).host;
    } catch (e) {
      return run();
    }
    const waitOr = async (promise) => {
      await Promise.race([promise, job.promise]);
      if (job.cancelled) throw cancelErr();
    };
    if (job.hosts.has(host)) {
      await waitOr(job.hosts.get(host));
      return run();
    }
    let release;
    const done = new Promise((resolve) => {
      release = resolve;
    });
    job.hosts.set(host, done);
    const prev = job.probe;
    job.probe = prev.then(() => done);
    try {
      await waitOr(prev);
      return await run();
    } finally {
      release();
    }
  }
  async function fetchBuf(url, job, settings) {
    let sameOrigin = false;
    try {
      sameOrigin = new URL(url).origin === location.origin;
    } catch (e) {
    }
    let lastErr;
    for (let attempt = 0; attempt <= settings.retries; attempt++) {
      if (job.cancelled) throw cancelErr();
      try {
        if (sameOrigin) {
          try {
            return await nativeFetch(url, job, settings);
          } catch (e) {
            if (e.name !== "TypeError") throw e;
          }
        }
        return await gateHost(url, job, () => gmFetch(url, job, settings));
      } catch (e) {
        lastErr = e;
        if (job.cancelled || e.noRetry) throw e;
        const status = e.httpStatus;
        if (status && status < 500 && status !== 408 && status !== 429) throw e;
        if (attempt < settings.retries) await sleep(300 * Math.pow(2, attempt));
      }
    }
    throw lastErr;
  }

  // src/core/collector.js
  function isAccepted(item, state, stats, textOnly) {
    const settings = state.S;
    if (textOnly && !isTextual(item)) {
      stats.skippedBinary++;
      return false;
    }
    if (isThirdParty(item.url)) {
      if (!settings.thirdParty || settings.skipThirdApi && item.type === "other") {
        stats.skippedThird++;
        return false;
      }
    }
    return true;
  }
  async function collect(state, job, ui, textOnly) {
    const settings = state.S;
    const decoder = new TextDecoder("utf-8");
    const known = new Set(state.items.map((item) => item.url));
    const stats = { errors: [], skippedBinary: 0, skippedLarge: 0, skippedThird: 0, bytes: 0 };
    const results = [];
    let discoveredSeq = 1e6;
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
      const seconds = Math.max(0.2, (performance.now() - startedAt) / 1e3);
      const speed = formatSize(stats.bytes / seconds);
      ui.progress(
        total ? done / total : 1,
        `Downloaded ${done} of ${total} · ${formatSize(stats.bytes) || "0 B"}` + (speed ? ` · ${speed}/s` : "")
      );
    };
    ui.progress(0, "Downloading files…");
    async function worker() {
      while (!job.cancelled && queueIndex < queue.length) {
        const entry = queue[queueIndex++];
        const item = entry.item;
        try {
          const response = await fetchBuf(item.url, job, settings);
          stats.bytes += response.buf.byteLength;
          const result = { item, buf: response.buf, seq: entry.seq };
          results.push(result);
          if (item.type === "css") {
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
              abs.hash = "";
              const href = abs.href;
              if (known.has(href)) return;
              known.add(href);
              const type = hint || guessType(href);
              const candidate = {
                url: href,
                type,
                checked: !!state.catOn[type],
                discovered: true,
                size: 0
              };
              state.items.push(candidate);
              if (candidate.checked && isAccepted(candidate, state, stats, textOnly)) {
                queue.push({ item: candidate, seq: ++discoveredSeq });
                total++;
              }
            });
          }
        } catch (e) {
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
    results.sort((a, b) => a.seq - b.seq);
    return { results, stats };
  }
  async function getMainSource(job, settings, stats) {
    try {
      const response = await fetchBuf(pageUrl, job, settings);
      return response.buf;
    } catch (e) {
      if (job.cancelled) throw cancelErr();
      stats.errors.push(`${pageUrl} (original source) - ${e.message}`);
      return null;
    }
  }

  // src/core/html.js
  var ATTR_MAP = {
    link: ["href"],
    script: ["src"],
    img: ["src", "data-src"],
    source: ["src"],
    video: ["src", "poster"],
    audio: ["src"],
    track: ["src"],
    input: ["src"],
    a: ["href"],
    area: ["href"]
  };
  var ATTR_SELECTOR = Object.keys(ATTR_MAP).map((tag) => ATTR_MAP[tag].map((attr) => `${tag}[${attr}]`).join(",")).join(",");
  function buildDomHtml(pathMap, rewrite, settings) {
    const clone = document.documentElement.cloneNode(true);
    const host = clone.querySelector("#sd-host");
    if (host) host.remove();
    if (!settings.includeExtensions) {
      clone.querySelectorAll("script,style,link,[id]").forEach((el) => {
        if (isExtensionElement(el)) el.remove();
      });
      clone.querySelectorAll("*").forEach((el) => {
        if (EXT_TAG.test(el.tagName)) el.remove();
      });
      stripExtensionAttrs(clone);
      if (clone.body) stripExtensionAttrs(clone.body);
      if (clone.head) stripExtensionAttrs(clone.head);
    }
    if (rewrite) {
      const base = document.baseURI;
      const fix = makeFixer(base, "index.html", pathMap);
      clone.querySelectorAll(ATTR_SELECTOR + ',[srcset],style,[style*="url("]').forEach((el) => {
        const tag = el.tagName.toLowerCase();
        const attrs = ATTR_MAP[tag];
        if (attrs) {
          for (const attr of attrs) {
            if (!el.hasAttribute(attr)) continue;
            const local = fix(el.getAttribute(attr));
            if (!local) continue;
            if ((tag === "a" || tag === "area") && !/^https?:|^file:/i.test(local)) continue;
            el.setAttribute(attr, local);
            if (tag === "link" || tag === "script") {
              el.removeAttribute("integrity");
              el.removeAttribute("crossorigin");
            }
          }
        }
        if (el.hasAttribute("srcset")) {
          const out = el.getAttribute("srcset").split(",").map((candidate) => {
            const parts = candidate.trim().split(/\s+/);
            const local = fix(parts[0]);
            if (local) parts[0] = local;
            return parts.join(" ");
          }).join(", ");
          el.setAttribute("srcset", out);
        }
        if (tag === "style") {
          el.textContent = rewriteCss(el.textContent, base, "index.html", pathMap);
        }
        const inlineStyle = el.getAttribute("style");
        if (inlineStyle && inlineStyle.includes("url(")) {
          el.setAttribute("style", rewriteCss(inlineStyle, base, "index.html", pathMap));
        }
      });
      clone.querySelectorAll("base").forEach((el) => el.remove());
    }
    let doctype = "";
    if (document.doctype) {
      try {
        doctype = new XMLSerializer().serializeToString(document.doctype) + "\n";
      } catch (e) {
        doctype = "<!DOCTYPE html>\n";
      }
    }
    return doctype + clone.outerHTML;
  }

  // src/export/save.js
  function saveBlob(blob, ext) {
    const date = /* @__PURE__ */ new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}`;
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    anchor.download = `${location.hostname || "page"}_${stamp}.${ext}`;
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(() => {
      URL.revokeObjectURL(anchor.href);
      anchor.remove();
    }, 6e4);
  }
  function skipNote(stats) {
    const out = [];
    if (stats.skippedLarge) out.push(`${stats.skippedLarge} too large`);
    if (stats.skippedThird) out.push(`${stats.skippedThird} third-party`);
    if (stats.skippedBinary) out.push(`${stats.skippedBinary} binary`);
    return out;
  }

  // src/export/txt.js
  async function runDownloadTxt(state, job, ui) {
    const settings = state.S;
    const lenient = new TextDecoder("utf-8");
    const strict = new TextDecoder("utf-8", { fatal: true });
    const parts = [];
    const { results, stats } = await collect(state, job, ui, true);
    ui.progress(1, "Building TXT…");
    await tick();
    for (const result of results) {
      const type = result.item.type;
      let text = result.text;
      if (text == null) {
        if (type === "other" || type === "img") {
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
          label: "inline: " + item.name,
          text: item.content
        });
      }
    });
    const main = state.items.find((item) => item.main);
    if (main && main.checked) {
      let html;
      if (settings.htmlMode === "source") {
        const buf = await getMainSource(job, settings, stats);
        html = buf ? lenient.decode(buf) : buildDomHtml(/* @__PURE__ */ new Map(), false, settings);
      } else {
        html = buildDomHtml(/* @__PURE__ */ new Map(), false, settings);
      }
      parts.push({ type: "html", seq: -1, label: pageUrl, text: html });
    }
    if (job.cancelled) throw cancelErr();
    if (!parts.length) {
      return { files: 0, errors: stats.errors.length, skipped: skipNote(stats), empty: true };
    }
    parts.sort((a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.seq - b.seq);
    const pieces = [];
    parts.forEach((part, index) => {
      if (index) pieces.push("\n\n");
      if (settings.txtHeaders) pieces.push(`// ===== ${part.label} =====
`);
      pieces.push(part.text.replace(/\s+$/, ""));
    });
    if (stats.errors.length) {
      pieces.push(
        `

// ===== Files that could not be downloaded =====
${stats.errors.join("\n")}`
      );
    }
    pieces.push("\n");
    const blob = new Blob(pieces, { type: "text/plain;charset=utf-8" });
    saveBlob(blob, "txt");
    return {
      files: parts.length,
      errors: stats.errors.length,
      skipped: skipNote(stats),
      size: blob.size
    };
  }

  // src/export/zip.js
  function zipFileOptions(settings, type, url) {
    let method;
    if (settings.compression === "store") method = "STORE";
    else if (settings.compression === "deflate") method = "DEFLATE";
    else method = isTextual({ type, url }) ? "DEFLATE" : "STORE";
    const options = { compression: method, createFolders: false, binary: true };
    if (method === "DEFLATE") options.compressionOptions = { level: settings.level };
    return options;
  }
  function generateZip(zip, job, onProgress) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      const helper = zip.generateInternalStream({
        type: "uint8array",
        compression: "STORE",
        streamFiles: true
      });
      const abort = () => {
        try {
          helper.pause();
        } catch (e) {
        }
        reject(cancelErr());
      };
      job.aborters.add(abort);
      helper.on("data", (data, meta) => {
        chunks.push(data);
        onProgress(meta.percent);
      }).on("error", (err) => {
        job.aborters.delete(abort);
        reject(err);
      }).on("end", () => {
        job.aborters.delete(abort);
        resolve(new Blob(chunks, { type: "application/zip" }));
      }).resume();
    });
  }
  async function runDownload(state, job, ui) {
    const settings = state.S;
    const zip = new JSZip();
    const pathMap = /* @__PURE__ */ new Map();
    const used = /* @__PURE__ */ new Set(["index.html"]);
    const rewrite = settings.rewrite && settings.htmlMode === "dom";
    const { results, stats } = await collect(state, job, ui, false);
    results.forEach((result) => {
      result.local = localPath(result.item.url, result.item.type, used, settings.layout);
      pathMap.set(result.item.url, result.local);
    });
    ui.progress(1, "Building ZIP…");
    await tick();
    for (const result of results) {
      if (job.cancelled) throw cancelErr();
      const options = zipFileOptions(settings, result.item.type, result.item.url);
      if (result.item.type === "css" && rewrite) {
        zip.file(
          result.local,
          rewriteCss(result.text, result.item.url, result.local, pathMap),
          Object.assign({}, options, { binary: false })
        );
      } else {
        zip.file(result.local, result.buf, options);
      }
      result.buf = null;
      result.text = null;
    }
    state.items.forEach((item) => {
      if (!item.checked || !item.inline) return;
      const content = rewrite && item.type === "css" ? rewriteCss(item.content, document.baseURI, item.name, pathMap) : item.content;
      zip.file(
        item.name,
        content,
        Object.assign(zipFileOptions(settings, item.type, item.name), { binary: false })
      );
    });
    const main = state.items.find((item) => item.main);
    if (main && main.checked) {
      ui.progress(1, "Preparing HTML…");
      await tick();
      const mainOptions = Object.assign(zipFileOptions(settings, "html", "index.html"), {
        binary: false
      });
      if (settings.htmlMode === "source") {
        const buf = await getMainSource(job, settings, stats);
        if (buf) zip.file("index.html", buf, Object.assign({}, mainOptions, { binary: true }));
        else zip.file("index.html", buildDomHtml(pathMap, false, settings), mainOptions);
      } else {
        zip.file("index.html", buildDomHtml(pathMap, rewrite, settings), mainOptions);
      }
    }
    if (stats.errors.length) {
      zip.file(
        "_errors.txt",
        `These files could not be downloaded:

${stats.errors.join("\n")}
`,
        { compression: "STORE", createFolders: false }
      );
    }
    if (job.cancelled) throw cancelErr();
    const blob = await generateZip(
      zip,
      job,
      (percent) => ui.progress(percent / 100, `Packing ZIP… ${Math.round(percent)}%`)
    );
    if (job.cancelled) throw cancelErr();
    saveBlob(blob, "zip");
    return {
      files: Object.keys(zip.files).length,
      errors: stats.errors.length,
      skipped: skipNote(stats),
      size: blob.size
    };
  }

  // src/utils/dom.js
  var ESC_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function esc(value) {
    return String(value).replace(/[&<>"']/g, (c) => ESC_MAP[c]);
  }

  // src/ui/files.js
  function createFileList(root, state) {
    const $ = (selector) => root.querySelector(selector);
    let lastChips = "";
    function displayName(item) {
      if (item.main) return "<small>this page ›</small> index.html";
      if (item.inline) return `<small>inline ›</small> ${esc(item.name.replace("inline/", ""))}`;
      try {
        const url = new URL(item.url);
        return `<small>${esc(url.host)}</small>${esc(url.pathname + url.search)}`;
      } catch (e) {
        return esc(item.url);
      }
    }
    function computeVisible() {
      const query = state.query.trim().toLowerCase();
      const visible = [];
      state.items.forEach((item, index) => {
        if (state.showType !== "all" && item.type !== state.showType) return;
        if (query && !(item.url + " " + (item.name || "")).toLowerCase().includes(query)) return;
        visible.push(index);
      });
      state.vis = visible;
      return visible;
    }
    function render() {
      const indices = computeVisible();
      const list = $("#files");
      if (!indices.length) {
        list.innerHTML = `<li class="empty">${state.items.length ? "No files match this filter." : "No files found yet."}</li>`;
      } else {
        const shown = indices.slice(0, state.limit);
        let html = "";
        for (const index of shown) {
          const item = state.items[index];
          const type = TYPES[item.type];
          html += `<li><label title="${esc(item.url)}">
          <input type="checkbox" data-i="${index}" ${item.checked ? "checked" : ""}>
          <span class="badge" style="--c:${type.color}">${esc(type.label)}</span>
          <span class="name">${displayName(item)}</span>
          <span class="size">${formatSize(item.size)}</span>
        </label></li>`;
        }
        if (indices.length > shown.length) {
          html += `<li class="more"><button data-more>Show more (${indices.length - shown.length} hidden)</button></li>`;
        }
        list.innerHTML = html;
      }
      $("#shownInfo").textContent = `${indices.length} shown`;
    }
    function sync() {
      const counts = {};
      const selected = {};
      Object.keys(TYPES).forEach((type) => {
        counts[type] = 0;
        selected[type] = 0;
      });
      let totalSelected = 0;
      for (const item of state.items) {
        counts[item.type]++;
        if (item.checked) {
          selected[item.type]++;
          totalSelected++;
        }
      }
      $("#selCount").textContent = totalSelected;
      $("#totCount").textContent = state.items.length;
      $("#go").textContent = totalSelected > 0 ? `Download ZIP (${totalSelected})` : "Download ZIP";
      if (!state.busy) {
        $("#go").disabled = totalSelected === 0;
        $("#goTxt").disabled = totalSelected === 0;
      }
      const chips = Object.keys(TYPES).map((type) => {
        const cls = counts[type] ? selected[type] === counts[type] ? "on" : selected[type] > 0 ? "part" : "" : state.catOn[type] ? "on" : "";
        return `<button class="chip ${cls}" data-chip="${type}" style="--c:${TYPES[type].color}" title="Toggle all ${esc(TYPES[type].long)}">
          <i></i>${esc(TYPES[type].label)} <em>${selected[type]}/${counts[type]}</em></button>`;
      }).join("");
      if (chips !== lastChips) {
        $("#chips").innerHTML = chips;
        lastChips = chips;
      }
      root.querySelectorAll("#files input[data-i]").forEach((checkbox) => {
        const checked = !!state.items[+checkbox.dataset.i].checked;
        if (checkbox.checked !== checked) checkbox.checked = checked;
      });
    }
    return { displayName, computeVisible, render, sync };
  }

  // src/ui/styles.css
  var styles_default = ':host {\n  all: initial;\n}\n* {\n  box-sizing: border-box;\n  font-family:\n    ui-sans-serif,\n    system-ui,\n    -apple-system,\n    "Segoe UI",\n    Roboto,\n    sans-serif;\n}\nbutton,\ninput,\nselect {\n  font: inherit;\n  color: inherit;\n}\nbutton {\n  cursor: pointer;\n}\nbutton:focus-visible,\ninput:focus-visible,\nselect:focus-visible {\n  outline: 2px solid #7aa2ff;\n  outline-offset: 2px;\n}\n\n.tab {\n  position: fixed;\n  right: 0;\n  top: 42%;\n  z-index: 2147483647;\n  writing-mode: vertical-rl;\n  padding: 16px 9px;\n  background: linear-gradient(180deg, #232732 0%, #191c23 100%);\n  color: #d8dce4;\n  border: 1px solid #3a404c;\n  border-right: 0;\n  border-radius: 12px 0 0 12px;\n  font-size: 12px;\n  font-weight: 600;\n  letter-spacing: 0.03em;\n  box-shadow: -4px 6px 22px rgba(0, 0, 0, 0.35);\n  transition:\n    background 0.15s,\n    box-shadow 0.15s,\n    color 0.15s;\n}\n.tab:hover {\n  background: linear-gradient(180deg, #2b313d 0%, #20242c 100%);\n  color: #fff;\n  box-shadow: -5px 8px 26px rgba(0, 0, 0, 0.45);\n}\n\n.drawer {\n  position: fixed;\n  top: 0;\n  right: 0;\n  z-index: 2147483647;\n  height: 100vh;\n  height: 100dvh;\n  width: 440px;\n  max-width: 100vw;\n  display: flex;\n  flex-direction: column;\n  background: #13161b;\n  color: #e6e8ec;\n  border-left: 1px solid #2c303a;\n  box-shadow: -14px 0 48px rgba(0, 0, 0, 0.5);\n  font-size: 13px;\n  transform: translateX(105%);\n  visibility: hidden;\n  transition:\n    transform 0.24s cubic-bezier(0.4, 0, 0.2, 1),\n    visibility 0s 0.24s;\n  overflow: hidden;\n}\n.drawer.open {\n  transform: none;\n  visibility: visible;\n  transition:\n    transform 0.24s cubic-bezier(0.4, 0, 0.2, 1),\n    visibility 0s;\n}\n@media (prefers-reduced-motion: reduce) {\n  .drawer,\n  .drawer.open {\n    transition: none;\n  }\n}\n\nheader {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 12px;\n  padding: 10px 20px;\n  background: #16191f;\n  border-bottom: 1px solid #2c303a;\n}\nh1 {\n  margin: 0;\n  font-size: 15px;\n  font-weight: 650;\n  letter-spacing: -0.01em;\n  flex: 1;\n  min-width: 0;\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n.hostline {\n  margin-left: 6px;\n  color: #8d96a5;\n  font-size: 12px;\n  font-weight: 500;\n}\n.header-actions {\n  display: flex;\n  gap: 2px;\n  flex: none;\n}\n.iconbtn {\n  background: none;\n  border: 0;\n  color: #8d96a5;\n  width: 32px;\n  height: 32px;\n  padding: 0;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  border-radius: 8px;\n  font-size: 22px;\n  line-height: 1;\n  transition:\n    background 0.12s,\n    color 0.12s;\n}\n.iconbtn:hover {\n  background: #242830;\n  color: #e6e8ec;\n}\n.iconbtn svg {\n  display: block;\n}\n\n/* dark scrollbars */\n* {\n  scrollbar-width: thin;\n  scrollbar-color: #3a404c transparent;\n}\n*::-webkit-scrollbar {\n  width: 10px;\n  height: 10px;\n}\n*::-webkit-scrollbar-track {\n  background: transparent;\n}\n*::-webkit-scrollbar-thumb {\n  background: #2c313b;\n  border: 2px solid #13161b;\n  border-radius: 999px;\n  transition: background 0.12s;\n}\n*::-webkit-scrollbar-thumb:hover {\n  background: #4a515f;\n}\n*::-webkit-scrollbar-thumb:active {\n  background: #7aa2ff;\n}\n*::-webkit-scrollbar-corner {\n  background: transparent;\n}\n\n.summary {\n  padding: 12px 20px;\n  border-bottom: 1px solid #2c303a;\n}\n.count-row {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 12px;\n}\n.count {\n  color: #8d96a5;\n  font-size: 12px;\n}\n.count b {\n  font-size: 26px;\n  font-weight: 700;\n  color: #e6e8ec;\n  margin-right: 2px;\n  font-variant-numeric: tabular-nums;\n  letter-spacing: -0.02em;\n}\n.count .of {\n  margin: 0 4px;\n}\n.count #totCount {\n  color: #c4cad4;\n  font-weight: 500;\n}\n\n.quick-actions {\n  display: flex;\n  gap: 6px;\n}\n.mini {\n  background: #1f2229;\n  border: 1px solid #353a46;\n  border-radius: 7px;\n  padding: 5px 10px;\n  font-size: 11.5px;\n  color: #c4cad4;\n  transition:\n    background 0.12s,\n    border-color 0.12s,\n    color 0.12s;\n}\n.mini:hover {\n  background: #262b34;\n  color: #e6e8ec;\n  border-color: #4a515f;\n}\n\n.chips {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 6px;\n  padding: 10px 20px;\n  border-bottom: 1px solid #2c303a;\n}\n.chip {\n  display: inline-flex;\n  align-items: center;\n  gap: 7px;\n  padding: 6px 10px;\n  background: #1a1e25;\n  border: 1px solid #2c303a;\n  border-radius: 999px;\n  font-size: 11.5px;\n  color: #9aa3b2;\n  transition:\n    background 0.12s,\n    border-color 0.12s,\n    color 0.12s;\n}\n.chip i {\n  width: 8px;\n  height: 8px;\n  border-radius: 50%;\n  background: var(--c);\n  opacity: 0.4;\n}\n.chip em {\n  font-style: normal;\n  font-variant-numeric: tabular-nums;\n  opacity: 0.7;\n  font-size: 11px;\n}\n.chip:hover {\n  background: #20242c;\n  border-color: #3a404c;\n}\n.chip.on {\n  color: #e6e8ec;\n  border-color: var(--c);\n  background: color-mix(in srgb, var(--c) 8%, #1a1e25);\n}\n.chip.on i {\n  opacity: 1;\n}\n.chip.part {\n  color: #e6e8ec;\n  border-style: dashed;\n  border-color: var(--c);\n}\n.chip.part i {\n  opacity: 0.7;\n}\n\n.files {\n  flex: 1;\n  min-height: 0;\n  display: flex;\n  flex-direction: column;\n}\n.tools {\n  display: flex;\n  gap: 8px;\n  padding: 10px 20px 8px;\n}\n.tools input[type="search"] {\n  flex: 1;\n  min-width: 0;\n  padding: 8px 11px;\n  background: #1a1e25;\n  border: 1px solid #2c303a;\n  border-radius: 8px;\n  color: #e6e8ec;\n  font-size: 12.5px;\n  transition: border-color 0.12s;\n}\n.tools input[type="search"]:focus {\n  border-color: #4a5a80;\n}\n.tools select {\n  padding: 7px 9px;\n  background: #1a1e25;\n  border: 1px solid #2c303a;\n  border-radius: 8px;\n  font-size: 12.5px;\n}\n.bulk {\n  display: flex;\n  align-items: center;\n  gap: 14px;\n  padding: 0 20px 10px;\n  font-size: 11.5px;\n}\n.bulk button {\n  background: none;\n  border: 0;\n  padding: 0;\n  color: #7aa2ff;\n  font-size: 11.5px;\n  transition: color 0.12s;\n}\n.bulk button:hover {\n  color: #93b4ff;\n  text-decoration: underline;\n}\n.bulk button:disabled {\n  opacity: 0.4;\n  cursor: default;\n  text-decoration: none;\n}\n.bulk span {\n  margin-left: auto;\n  color: #7d8696;\n  font-variant-numeric: tabular-nums;\n}\n\nul {\n  list-style: none;\n  margin: 0;\n  padding: 0 10px 10px;\n  overflow-y: auto;\n  flex: 1;\n  min-height: 110px;\n  contain: content;\n}\nli label {\n  display: flex;\n  align-items: center;\n  gap: 9px;\n  padding: 7px 10px;\n  border-radius: 7px;\n  cursor: pointer;\n  transition: background 0.1s;\n}\nli label:hover {\n  background: #1a1e25;\n}\n.badge {\n  flex: none;\n  min-width: 46px;\n  text-align: center;\n  padding: 2px 7px;\n  border-radius: 5px;\n  font-size: 10px;\n  font-weight: 650;\n  color: var(--c);\n  background: color-mix(in srgb, var(--c) 14%, transparent);\n  letter-spacing: 0.02em;\n  text-transform: uppercase;\n}\n.name {\n  min-width: 0;\n  flex: 1;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  font-size: 12px;\n  color: #d3d8e0;\n}\n.name small {\n  color: #6f7887;\n  font-size: 11.5px;\n  margin-right: 4px;\n}\n.size {\n  flex: none;\n  font-size: 10.5px;\n  color: #6f7887;\n  font-variant-numeric: tabular-nums;\n}\n.empty {\n  padding: 32px 20px;\n  color: #7d8696;\n  text-align: center;\n  font-size: 12.5px;\n}\n.more {\n  padding: 6px 10px 10px;\n}\n.more button {\n  width: 100%;\n  padding: 8px;\n  background: #1a1e25;\n  border: 1px dashed #353a46;\n  border-radius: 8px;\n  color: #9aa3b2;\n  font-size: 12px;\n}\n.more button:hover {\n  background: #20242c;\n  color: #e6e8ec;\n}\n\n.sub-panel {\n  position: absolute;\n  inset: 0;\n  z-index: 10;\n  display: none;\n  flex-direction: column;\n  background: #13161b;\n  color: #e6e8ec;\n}\n.sub-panel.open {\n  display: flex;\n}\n.sub-panel header {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  padding: 10px 20px;\n  background: #16191f;\n  border-bottom: 1px solid #2c303a;\n}\n.sub-panel header h1 {\n  margin: 0;\n  flex: 1;\n  font-size: 15px;\n  font-weight: 650;\n  letter-spacing: -0.01em;\n}\n\n/* options panel */\n.opt-scroll {\n  flex: 1;\n  overflow-y: auto;\n  padding: 14px 20px 20px;\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n}\n.card {\n  background: #181b21;\n  border: 1px solid #2c303a;\n  border-radius: 12px;\n  padding: 0 14px;\n}\n.card-title {\n  padding: 12px 0 6px;\n  font-size: 10.5px;\n  font-weight: 600;\n  color: #7d8696;\n  text-transform: uppercase;\n  letter-spacing: 0.06em;\n}\n.line {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 12px;\n  min-height: 42px;\n  border-top: 1px solid #22262e;\n  font-size: 12.5px;\n  color: #d3d8e0;\n  transition: opacity 0.15s;\n}\n.card-title + .line {\n  border-top: 0;\n}\n.line.sub {\n  padding-left: 14px;\n  color: #9aa3b2;\n}\n.line.off {\n  opacity: 0.35;\n  pointer-events: none;\n}\n.line.stack {\n  padding: 6px 0 12px;\n}\n.line.stack .seg {\n  flex: 1;\n}\n\n.num {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  color: #7d8696;\n  font-size: 11.5px;\n}\n.num input {\n  width: 64px;\n  padding: 6px 8px;\n  text-align: center;\n  background: #1a1e25;\n  border: 1px solid #353a46;\n  border-radius: 8px;\n  color: #e6e8ec;\n  font-size: 12.5px;\n}\n\n.tgl {\n  position: relative;\n  width: 34px;\n  height: 20px;\n  flex: none;\n  cursor: pointer;\n}\n.tgl input[type="checkbox"] {\n  position: absolute;\n  inset: 0;\n  width: 100%;\n  height: 100%;\n  margin: 0;\n  opacity: 0;\n  cursor: pointer;\n}\n.tgl i {\n  position: absolute;\n  inset: 0;\n  background: #2c313b;\n  border-radius: 999px;\n  transition: background 0.15s;\n  pointer-events: none;\n}\n.tgl i::after {\n  content: "";\n  position: absolute;\n  top: 3px;\n  left: 3px;\n  width: 14px;\n  height: 14px;\n  border-radius: 50%;\n  background: #9aa3b2;\n  transition:\n    transform 0.15s,\n    background 0.15s;\n}\n.tgl input:checked + i {\n  background: #3d5bb5;\n}\n.tgl input:checked + i::after {\n  transform: translateX(14px);\n  background: #fff;\n}\n.tgl input:focus-visible + i {\n  outline: 2px solid #7aa2ff;\n  outline-offset: 2px;\n}\n\n.seg {\n  display: flex;\n  border: 1px solid #353a46;\n  border-radius: 8px;\n  overflow: hidden;\n  background: #1a1e25;\n}\n.seg label {\n  position: relative;\n  flex: 1;\n  text-align: center;\n  padding: 7px 6px;\n  font-size: 12px;\n  color: #9aa3b2;\n  cursor: pointer;\n  transition:\n    background 0.12s,\n    color 0.12s;\n}\n.seg input {\n  position: absolute;\n  opacity: 0;\n  pointer-events: none;\n}\n.seg label:hover {\n  color: #c4cad4;\n}\n.seg label:has(input:checked) {\n  background: #2a3350;\n  color: #e6e8ec;\n}\n.seg label:has(input:focus-visible) {\n  outline: 2px solid #7aa2ff;\n  outline-offset: -2px;\n}\n\n.reset {\n  align-self: center;\n  background: none;\n  border: 0;\n  padding: 6px 10px;\n  color: #7d8696;\n  font-size: 12px;\n}\n.reset:hover {\n  color: #e6e8ec;\n  text-decoration: underline;\n}\n\nfooter {\n  padding: 12px 20px 16px;\n  border-top: 1px solid #2c303a;\n  background: #10131a;\n}\n.bar {\n  height: 5px;\n  background: #1f232b;\n  border-radius: 3px;\n  overflow: hidden;\n  margin-bottom: 8px;\n}\n.bar i {\n  display: block;\n  height: 100%;\n  width: 0;\n  background: linear-gradient(90deg, #5fd0a5, #7aa2ff);\n  transition: width 0.15s;\n}\n.status {\n  min-height: 16px;\n  color: #8d96a5;\n  font-size: 11.5px;\n  margin-bottom: 12px;\n  line-height: 1.4;\n}\n.actions {\n  display: flex;\n  gap: 8px;\n}\n.btn {\n  border: 1px solid #353a46;\n  background: #1f2229;\n  border-radius: 8px;\n  padding: 10px 14px;\n  font-size: 12.5px;\n  font-weight: 550;\n  transition:\n    background 0.12s,\n    border-color 0.12s;\n}\n.btn:hover {\n  background: #262b34;\n  border-color: #4a515f;\n}\n.btn.primary {\n  flex: 1;\n  background: linear-gradient(180deg, #7aa2ff 0%, #6a90eb 100%);\n  border-color: #6a90eb;\n  color: #0e1624;\n  font-weight: 650;\n  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12);\n}\n.btn.primary:hover {\n  background: linear-gradient(180deg, #93b4ff 0%, #7fa5ff 100%);\n}\n.btn.danger {\n  border-color: #7a3a46;\n  color: #f0a3ad;\n}\n.btn.danger:hover {\n  background: #2c1a1f;\n  border-color: #a04a58;\n}\n.btn:disabled {\n  opacity: 0.4;\n  cursor: default;\n}\n[hidden] {\n  display: none !important;\n}\n\ninput[type="checkbox"] {\n  accent-color: #7aa2ff;\n  width: 15px;\n  height: 15px;\n  margin: 0;\n  flex: none;\n}\n';

  // src/ui/template.js
  function guiTemplate() {
    const hostLabel = esc(location.host || location.href);
    return `
    <style>${styles_default}</style>
    <button class="tab" id="tab" aria-label="Open Site Downloader">Site Downloader</button>
    <aside class="drawer" id="drawer" role="dialog" aria-label="Site Downloader">
      <header>
        <h1 title="${hostLabel}">Site Downloader <span class="hostline">– ${hostLabel}</span></h1>
        <div class="header-actions">
          <button class="iconbtn" id="optionsBtn" aria-label="Options" title="Options">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3"/>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
          </button>
          <button class="iconbtn" id="close" aria-label="Close panel">×</button>
        </div>
      </header>

      <section class="summary">
        <div class="count-row">
          <div class="count"><b id="selCount">0</b><span class="of">of</span><span id="totCount">0</span> selected</div>
          <div class="quick-actions">
            <button data-preset="all" class="mini">Select all</button>
            <button data-preset="none" class="mini">Clear</button>
          </div>
        </div>
      </section>

      <section class="chips" id="chips"></section>

      <section class="files">
        <div class="tools">
          <input type="search" id="search" placeholder="Filter files…" aria-label="Filter files"
                 autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="off" name="sd-filter-input">
          <select id="showType" aria-label="Show file type"></select>
        </div>
        <div class="bulk">
          <button id="selShown">Select shown</button>
          <button id="deselShown">Deselect shown</button>
          <span id="shownInfo"></span>
        </div>
        <ul id="files"></ul>
      </section>

      <footer>
        <div class="bar"><i id="barfill"></i></div>
        <div class="status" id="status" role="status" aria-live="polite"></div>
        <div class="actions">
          <button class="btn danger" id="cancel" hidden>Cancel</button>
          <button class="btn" id="rescan">Rescan</button>
          <button class="btn" id="goTxt" title="Put all selected code into one .txt file">Download TXT</button>
          <button class="btn primary" id="go">Download ZIP</button>
        </div>
      </footer>

      <div class="sub-panel" id="optionsPanel" role="dialog" aria-label="Options">
        <header>
          <button class="iconbtn" id="optionsBack" aria-label="Back to files" title="Back">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
          </button>
          <h1>Options</h1>
        </header>

        <div class="opt-scroll">
          <section class="card">
            <div class="card-title">Download</div>
            <div class="line"><span>Parallel downloads</span>
              <div class="num"><input type="number" data-set="concurrency" data-kind="num" min="1" max="24" step="1"></div></div>
            <div class="line"><span>Max file size (0 = no limit)</span>
              <div class="num"><input type="number" data-set="maxMB" data-kind="num" min="0" max="5000" step="1">MB</div></div>
            <div class="line"><span>Files from other hosts (CDN)</span>
              <label class="tgl"><input type="checkbox" data-set="thirdParty" data-kind="bool"><i></i></label></div>
            <div class="line sub" id="apiLine"><span>Skip trackers &amp; APIs</span>
              <label class="tgl"><input type="checkbox" data-set="skipThirdApi" data-kind="bool"><i></i></label></div>
            <div class="line"><span>Include Tampermonkey / extension scripts</span>
              <label class="tgl"><input type="checkbox" data-set="includeExtensions" data-kind="bool"><i></i></label></div>
          </section>

          <section class="card">
            <div class="card-title">HTML</div>
            <div class="line stack">
              <div class="seg">
                <label><input type="radio" name="htmlMode" value="dom" data-set="htmlMode" data-kind="str"><span>Current page</span></label>
                <label><input type="radio" name="htmlMode" value="source" data-set="htmlMode" data-kind="str"><span>Original</span></label>
              </div>
            </div>
            <div class="line" id="rewriteLine"><span>Offline links</span>
              <label class="tgl"><input type="checkbox" data-set="rewrite" data-kind="bool"><i></i></label></div>
          </section>

          <section class="card">
            <div class="card-title">ZIP structure</div>
            <div class="line stack">
              <div class="seg">
                <label><input type="radio" name="layout" value="domain" data-set="layout" data-kind="str"><span>By domain</span></label>
                <label><input type="radio" name="layout" value="type" data-set="layout" data-kind="str"><span>By type</span></label>
              </div>
            </div>
          </section>

          <button class="reset" id="resetSettings">Reset to defaults</button>
        </div>
      </div>
    </aside>
  `;
  }

  // src/ui/gui.js
  function createGui() {
    if (document.getElementById("sd-host")) return null;
    const host = document.createElement("div");
    host.id = "sd-host";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = guiTemplate();
    document.documentElement.appendChild(host);
    return root;
  }

  // src/ui/options.js
  function initOptionsPanel(root, settings) {
    const $ = (selector) => root.querySelector(selector);
    function refresh() {
      $("#rewriteLine").classList.toggle("off", settings.htmlMode === "source");
      $("#apiLine").classList.toggle("off", !settings.thirdParty);
    }
    function load() {
      root.querySelectorAll("[data-set]").forEach((el) => {
        const value = settings[el.dataset.set];
        if (el.type === "radio") el.checked = el.value === String(value);
        else if (el.dataset.kind === "bool") el.checked = !!value;
        else el.value = String(value);
      });
      refresh();
    }
    root.querySelectorAll("[data-set]").forEach((el) => {
      el.addEventListener("change", () => {
        const key = el.dataset.set;
        const kind = el.dataset.kind;
        if (kind === "bool") {
          settings[key] = el.checked;
        } else if (kind === "num") {
          let value = parseFloat(el.value);
          const min = parseFloat(el.min);
          const max = parseFloat(el.max);
          if (isNaN(value)) value = DEFAULT_SETTINGS[key];
          value = Math.min(max, Math.max(min, Math.round(value)));
          el.value = String(value);
          settings[key] = value;
        } else {
          settings[key] = el.value;
        }
        saveSettings(settings);
        refresh();
      });
    });
    $("#resetSettings").addEventListener("click", () => {
      Object.assign(settings, DEFAULT_SETTINGS);
      saveSettings(settings);
      load();
    });
    load();
    return { load, refresh };
  }

  // src/app.js
  function init() {
    const settings = loadSettings();
    const root = createGui();
    if (!root) return;
    const $ = (selector) => root.querySelector(selector);
    const state = {
      S: settings,
      items: [],
      vis: [],
      catOn: {},
      query: "",
      showType: "all",
      limit: RENDER_CHUNK,
      busy: false,
      job: null
    };
    Object.keys(TYPES).forEach((type) => {
      state.catOn[type] = true;
    });
    initOptionsPanel(root, settings);
    const files = createFileList(root, state);
    let lastPaint = 0;
    const ui = {
      progress(fraction, message) {
        const now = performance.now();
        if (fraction < 1 && fraction > 0 && now - lastPaint < 90) return;
        lastPaint = now;
        $("#barfill").style.width = Math.round(Math.max(0, Math.min(1, fraction)) * 100) + "%";
        if (message) $("#status").textContent = message;
      }
    };
    $("#showType").innerHTML = '<option value="all">All types</option>' + Object.keys(TYPES).map((type) => `<option value="${type}">${esc(TYPES[type].long)}</option>`).join("");
    function doScan() {
      const previous = new Map(state.items.map((item) => [item.url, item.checked]));
      state.items = scan(settings);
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
      ["rescan", "selShown", "deselShown"].forEach((id) => {
        $("#" + id).disabled = busy;
      });
      $("#cancel").hidden = !busy;
      if (busy) $("#cancel").disabled = false;
      $("#rescan").hidden = busy;
      const selected = state.items.filter((item) => item.checked).length;
      $("#go").disabled = busy || selected === 0;
      $("#goTxt").disabled = busy || selected === 0;
    }
    function openDrawer() {
      $("#drawer").classList.add("open");
      $("#tab").style.display = "none";
      if (!state.items.length) doScan();
    }
    function closeDrawer() {
      $("#drawer").classList.remove("open");
      $("#tab").style.display = "";
      $("#optionsPanel").classList.remove("open");
    }
    const openOptions = () => $("#optionsPanel").classList.add("open");
    const closeOptions = () => $("#optionsPanel").classList.remove("open");
    $("#tab").addEventListener("click", openDrawer);
    $("#close").addEventListener("click", closeDrawer);
    $("#optionsBtn").addEventListener("click", openOptions);
    $("#optionsBack").addEventListener("click", closeOptions);
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if ($("#optionsPanel").classList.contains("open")) {
        closeOptions();
        return;
      }
      if ($("#drawer").classList.contains("open")) closeDrawer();
    });
    root.querySelectorAll("[data-preset]").forEach((button) => {
      button.addEventListener("click", () => {
        if (state.busy) return;
        const preset = button.dataset.preset;
        if (preset === "all") setOnly(Object.keys(TYPES));
        else if (preset === "none") setOnly([]);
        else setOnly([preset]);
      });
    });
    $("#chips").addEventListener("click", (event) => {
      if (state.busy) return;
      const chip = event.target.closest("[data-chip]");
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
    $("#files").addEventListener("change", (event) => {
      const checkbox = event.target.closest("input[data-i]");
      if (!checkbox) return;
      const item = state.items[+checkbox.dataset.i];
      item.checked = checkbox.checked;
      state.catOn[item.type] = state.items.some((i) => i.type === item.type && i.checked);
      files.sync();
    });
    $("#files").addEventListener("click", (event) => {
      if (!event.target.closest("[data-more]")) return;
      state.limit += RENDER_CHUNK;
      files.render();
    });
    let searchTimer = 0;
    $("#search").addEventListener("input", (event) => {
      state.query = event.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.limit = RENDER_CHUNK;
        files.render();
      }, 120);
    });
    $("#showType").addEventListener("change", (event) => {
      state.showType = event.target.value;
      state.limit = RENDER_CHUNK;
      files.render();
    });
    $("#selShown").addEventListener("click", () => {
      state.vis.forEach((index) => {
        state.items[index].checked = true;
      });
      Object.keys(TYPES).forEach((type) => {
        state.catOn[type] = state.items.some((i) => i.type === type && i.checked) || state.catOn[type];
      });
      files.sync();
    });
    $("#deselShown").addEventListener("click", () => {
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
    $("#rescan").addEventListener("click", () => {
      if (!state.busy) doScan();
    });
    root.querySelector("[data-set=includeExtensions]").addEventListener("change", () => {
      if (!state.busy && state.items.length) doScan();
    });
    $("#cancel").addEventListener("click", () => {
      if (!state.job) return;
      $("#cancel").disabled = true;
      state.job.cancel();
    });
    async function start(kind) {
      if (state.busy) return;
      if (!state.items.some((item) => item.checked)) {
        ui.progress(0, "Nothing selected.");
        return;
      }
      state.job = makeJob();
      setBusy(true);
      try {
        const job = state.job;
        const run = kind === "zip" ? runDownload(state, job, ui) : runDownloadTxt(state, job, ui);
        run.catch(() => {
        });
        const result = await Promise.race([
          run,
          job.promise.then(() => {
            throw cancelErr();
          })
        ]);
        lastPaint = 0;
        if (result.empty) {
          ui.progress(0, "No text files to save. Images, fonts and media can't go into a .txt.");
        } else {
          const extra = result.skipped.slice();
          if (result.errors) {
            extra.push(`${result.errors} failed${kind === "zip" ? " – see _errors.txt" : ""}`);
          }
          const what = kind === "zip" ? "in the ZIP" : "in one .txt";
          ui.progress(
            1,
            `Done: ${result.files} files ${what} (${formatSize(result.size)})` + (extra.length ? ` · ${extra.join(", ")}.` : ".")
          );
        }
      } catch (err) {
        lastPaint = 0;
        if (err && err.cancelled) {
          ui.progress(0, "Cancelled.");
        } else {
          console.error("[Site Downloader]", err);
          ui.progress(0, "Error: " + (err && err.message ? err.message : err));
        }
      } finally {
        state.job = null;
        setBusy(false);
        files.render();
        files.sync();
      }
    }
    $("#go").addEventListener("click", () => start("zip"));
    $("#goTxt").addEventListener("click", () => start("txt"));
    if (typeof GM_registerMenuCommand === "function") {
      GM_registerMenuCommand("Open Site Downloader", openDrawer);
    }
  }

  // src/main.js
  if (window.top === window.self) {
    init();
  }
})();
