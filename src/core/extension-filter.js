// tampermonkey and extensions inject scripts, styles and attributes into every
// page. none of that belongs in a site archive, so skip it unless asked for.

export const EXT_PROTO =
  /^(chrome-extension|moz-extension|safari-web-extension|safari-extension|ms-browser-extension|extension):/i;
export const EXT_ID =
  /^(tampermonkey|violentmonkey|greasemonkey|userscript|__tm|tm|gm|vm|darkreader|grammarly|lastpass|__lpform|stylus|ublock|adblock|dashlane|bitwarden|1password|google-translate)(?:[-_]|$)/i;
export const EXT_ATTR =
  /^(data-)?(tm|gm|vm|userscript|tampermonkey|violentmonkey|darkreader|grammarly|lastpass|stylus|bitwarden|dashlane)(-|$)/i;
export const EXT_TAG =
  /^(grammarly|lastpass|bitwarden|dashlane|darkreader|tampermonkey|violentmonkey)(-|$)/i;
export const EXT_TEXT =
  /==UserScript==|\bGM_(info|getValue|setValue|addStyle|xmlhttpRequest|registerMenuCommand)\b|\bGM\.(info|getValue|setValue)\b/;

export function isExtensionElement(el) {
  const tag = el.tagName.toLowerCase();
  if (EXT_TAG.test(tag)) return true;

  const ref = (el.getAttribute('src') || el.getAttribute('href') || '').trim();
  if (ref && EXT_PROTO.test(ref)) return true;
  if (el.id && EXT_ID.test(el.id)) return true;

  const attrs = el.attributes;
  for (let i = 0; i < attrs.length; i++) {
    if (EXT_ATTR.test(attrs[i].name)) return true;
  }

  // inline scripts are the only place where the payload itself is visible
  if (tag === 'script' && !el.hasAttribute('src')) {
    const text = el.textContent || '';
    if (text && EXT_TEXT.test(text.length > 8000 ? text.slice(0, 8000) : text)) return true;
  }
  return false;
}

// data-tm-* and friends would keep pointing at an extension that is not there
export function stripExtensionAttrs(el) {
  Array.from(el.attributes).forEach((attr) => {
    if (EXT_ATTR.test(attr.name)) el.removeAttribute(attr.name);
  });
}
