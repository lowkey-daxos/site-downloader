// file types drive the badges, chips, filters and zip folders

export const TYPES = {
  html: { label: 'HTML', long: 'HTML pages', folder: 'html', color: '#f08a5d' },
  css: { label: 'CSS', long: 'Stylesheets', folder: 'css', color: '#6ea8fe' },
  js: { label: 'JS', long: 'JavaScript', folder: 'js', color: '#f3c969' },
  img: { label: 'Images', long: 'Images & icons', folder: 'images', color: '#7bd3a5' },
  font: { label: 'Fonts', long: 'Fonts', folder: 'fonts', color: '#c39bf0' },
  media: { label: 'Media', long: 'Video & audio', folder: 'media', color: '#f07ca8' },
  other: { label: 'Other', long: 'Other (JSON, XHR…)', folder: 'other', color: '#9aa3b2' },
};

// extensions we recognise without asking the server
export const EXT = {
  html: ['html', 'htm', 'xhtml'],
  css: ['css'],
  js: ['js', 'mjs', 'cjs'],
  img: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'avif', 'bmp', 'apng', 'cur'],
  font: ['woff', 'woff2', 'ttf', 'otf', 'eot'],
  media: ['mp4', 'webm', 'ogg', 'ogv', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'mov', 'm3u8', 'vtt'],
};

// used when the url has no filename at all
export const DEFAULT_EXT = { html: '.html', css: '.css', js: '.js' };

// css first so the offline page looks right asap, media last
export const PRIORITY = { css: 0, js: 1, html: 2, other: 3, img: 4, font: 5, media: 6 };

// section order in the txt export
export const TYPE_ORDER = { html: 0, css: 1, js: 2, img: 3, other: 4 };
