// never fetch or rewrite these
export const SKIP_URL = /^(data:|blob:|javascript:|#|mailto:|tel:|about:)/i;

// different host than the page?
export function isThirdParty(url) {
  try {
    return new URL(url).host !== location.host;
  } catch (e) {
    return false;
  }
}
