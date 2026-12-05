// page scanning, finds every asset the page references

import { EXT_PROTO, isExtensionElement } from './extension-filter.js';
import { cssRefs } from './css.js';
import { guessType } from './classify.js';
import { pageUrl } from './page-url.js';

// everything that can reference a file
export const SCAN_SELECTOR =
  'link[href],script,style,img,[srcset],video,audio,source,track,input[type=image],[style*="url("]';

// walk the dom plus the performance entries and return the item list
export function scan(settings) {
  const map = new Map();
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

    // extension urls only make sense when the user wants them
    if (!/^(https?|file):$/.test(abs.protocol)) {
      if (!(settings.includeExtensions && EXT_PROTO.test(abs.protocol))) return;
    }
    abs.hash = '';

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
      case 'link': {
        const rel = (el.getAttribute('rel') || '').toLowerCase();
        const href = el.getAttribute('href');
        if (rel.includes('stylesheet')) add(href, 'css');
        else if (rel.includes('icon') || rel.includes('apple-touch') || rel.includes('mask-icon')) {
          add(href, 'img');
        } else if (rel.includes('modulepreload')) add(href, 'js');
        else if (rel.includes('preload')) {
          const as = (el.getAttribute('as') || '').toLowerCase();
          const asType = {
            style: 'css',
            script: 'js',
            image: 'img',
            font: 'font',
            audio: 'media',
            video: 'media',
          };
          add(href, asType[as] || null);
        } else if (rel.includes('manifest')) add(href, 'other');
        break;
      }
      case 'script': {
        if (el.src) {
          add(el.getAttribute('src'), 'js');
          break;
        }
        const text = el.textContent;
        if (!text || !text.trim()) break;
        const type = (el.type || '').toLowerCase();
        scriptCount++;
        if (type.includes('json')) {
          inline.push({ name: `inline/data-${scriptCount}.json`, type: 'other', content: text });
        } else if (!type || type.includes('javascript') || type === 'module') {
          inline.push({ name: `inline/script-${scriptCount}.js`, type: 'js', content: text });
        }
        break;
      }
      case 'style': {
        const text = el.textContent;
        if (!text || !text.trim()) break;
        styleCount++;
        inline.push({ name: `inline/style-${styleCount}.css`, type: 'css', content: text });
        addCssRefs(text);
        break;
      }
      case 'img':
        add(el.getAttribute('src'), 'img');
        add(el.getAttribute('data-src'), 'img');
        break;
      case 'video':
        add(el.getAttribute('src'), 'media');
        add(el.getAttribute('poster'), 'img');
        break;
      case 'audio':
        add(el.getAttribute('src'), 'media');
        break;
      case 'source': {
        const inPicture = el.parentElement && el.parentElement.tagName === 'PICTURE';
        add(el.getAttribute('src'), inPicture ? 'img' : 'media');
        break;
      }
      case 'track':
        add(el.getAttribute('src'), 'media');
        break;
      case 'input':
        add(el.getAttribute('src'), 'img');
        break;
      default:
        break;
    }

    const srcset = el.getAttribute('srcset');
    if (srcset) srcset.split(',').forEach((part) => add(part.trim().split(/\s+/)[0], 'img'));

    const style = el.getAttribute('style');
    if (style && style.includes('url(')) addCssRefs(style);
  });

  // the performance timeline also knows about files that are no longer in the
  // dom, and it gives us transfer sizes for the list
  const sizes = new Map();
  performance.getEntriesByType('resource').forEach((entry) => {
    const initiator = entry.initiatorType;
    if (initiator === 'iframe' || initiator === 'beacon' || initiator === 'ping') return;
    add(entry.name, null, initiator);
    const size = entry.decodedBodySize || entry.transferSize || 0;
    if (size) sizes.set(entry.name.split('#')[0], size);
  });

  const items = [];
  items.push({
    main: true,
    url: pageUrl,
    type: 'html',
    checked: true,
    name: 'index.html',
    size: 0,
  });

  inline.forEach((item) => {
    items.push({
      inline: true,
      url: 'inline:' + item.name,
      name: item.name,
      type: item.type,
      content: item.content,
      checked: true,
      size: item.content.length,
    });
  });

  map.forEach((value) => {
    value.size = sizes.get(value.url) || 0;
    items.push(value);
  });
  return items;
}
