// the page url without the hash, used as the key for the main document
export const pageUrl = (() => {
  const url = new URL(location.href);
  url.hash = '';
  return url.href;
})();
