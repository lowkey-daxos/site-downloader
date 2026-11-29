// building the offline html document

import { isExtensionElement, stripExtensionAttrs, EXT_TAG } from './extension-filter.js';
import { makeFixer, rewriteCss } from './css.js';

// attributes that can point at another file
const ATTR_MAP = {
  link: ['href'],
  script: ['src'],
  img: ['src', 'data-src'],
  source: ['src'],
  video: ['src', 'poster'],
  audio: ['src'],
  track: ['src'],
  input: ['src'],
  a: ['href'],
  area: ['href'],
};

const ATTR_SELECTOR = Object.keys(ATTR_MAP)
  .map((tag) => ATTR_MAP[tag].map((attr) => `${tag}[${attr}]`).join(','))
  .join(',');

// clone the live dom, drop injected junk and fix every reference
export function buildDomHtml(pathMap, rewrite, settings) {
  const clone = document.documentElement.cloneNode(true);
  const host = clone.querySelector('#sd-host');
  if (host) host.remove();

  // extension nodes only work while that extension is installed
  if (!settings.includeExtensions) {
    clone.querySelectorAll('script,style,link,[id]').forEach((el) => {
      if (isExtensionElement(el)) el.remove();
    });
    clone.querySelectorAll('*').forEach((el) => {
      if (EXT_TAG.test(el.tagName)) el.remove();
    });
    stripExtensionAttrs(clone);
    if (clone.body) stripExtensionAttrs(clone.body);
    if (clone.head) stripExtensionAttrs(clone.head);
  }

  if (rewrite) {
    const base = document.baseURI;
    const fix = makeFixer(base, 'index.html', pathMap);

    clone.querySelectorAll(ATTR_SELECTOR + ',[srcset],style,[style*="url("]').forEach((el) => {
      const tag = el.tagName.toLowerCase();
      const attrs = ATTR_MAP[tag];

      if (attrs) {
        for (const attr of attrs) {
          if (!el.hasAttribute(attr)) continue;
          const local = fix(el.getAttribute(attr));
          if (!local) continue;
          // anchors should keep pointing at the web, only assets go local
          if ((tag === 'a' || tag === 'area') && !/^https?:|^file:/i.test(local)) continue;
          el.setAttribute(attr, local);
          // sri would fail on the local copy
          if (tag === 'link' || tag === 'script') {
            el.removeAttribute('integrity');
            el.removeAttribute('crossorigin');
          }
        }
      }

      if (el.hasAttribute('srcset')) {
        const out = el
          .getAttribute('srcset')
          .split(',')
          .map((candidate) => {
            const parts = candidate.trim().split(/\s+/);
            const local = fix(parts[0]);
            if (local) parts[0] = local;
            return parts.join(' ');
          })
          .join(', ');
        el.setAttribute('srcset', out);
      }

      if (tag === 'style') {
        el.textContent = rewriteCss(el.textContent, base, 'index.html', pathMap);
      }
      const inlineStyle = el.getAttribute('style');
      if (inlineStyle && inlineStyle.includes('url(')) {
        el.setAttribute('style', rewriteCss(inlineStyle, base, 'index.html', pathMap));
      }
    });

    // a leftover <base> would send every relative path back to the server
    clone.querySelectorAll('base').forEach((el) => el.remove());
  }

  // the doctype is not part of documentElement
  let doctype = '';
  if (document.doctype) {
    try {
      doctype = new XMLSerializer().serializeToString(document.doctype) + '\n';
    } catch (e) {
      doctype = '<!DOCTYPE html>\n';
    }
  }
  return doctype + clone.outerHTML;
}
