# Site Downloader

Save any page as a ZIP (HTML, CSS, JS, images, fonts, media) or all of its code as one TXT file.
(JavaScript, Tampermonkey, Shadow DOM, `GM_xmlhttpRequest`, JSZip).

![Site Downloader](docs/screenshot.jpg)

> **Download only what you are allowed to copy.** Site Downloader is a general-purpose tool. It does
> not break DRM, paywalls or logins and it does not crawl a whole site. What you may download and
> reuse depends on the site's terms and on copyright law where you live.

## What it does

- **One ZIP you can open right away.** HTML, CSS, JS, images, fonts and media, with `index.html` at
  the root that points at the local copies instead of the server.
- **Two HTML modes.** _Current page_ clones the live DOM, so client-rendered content is kept.
  _Original_ fetches the server HTML instead.
- **Offline links.** `href`, `src`, `srcset`, inline styles and `url()` inside CSS are rewritten to
  relative paths. Anchors keep pointing at the web.
- **Parallel downloads.** Up to 24 files at once, CSS first so the offline page looks right quickly.
  CSS `@import` and `url()` dependencies are discovered while downloading.
- **Retries and cancel.** Network errors, `5xx` and `429` are retried with backoff. **Cancel** stops
  every open request immediately, including the ZIP stream.
- **Smart compression.** Text is deflated, already compressed images, fonts and media are stored.
- **ZIP layout.** Group files by domain (keeps the site's structure) or by type.
- **TXT export.** All selected code in one file with filename headers. Binary files are skipped and
  counted instead of being silently mangled.
- **Stays out of the page.** The whole UI lives in a shadow root, so site CSS cannot break it and the
  panel itself is removed from the saved HTML.
- **Extension aware.** Scripts and styles injected by Tampermonkey or other extensions are skipped by
  default; there is an option if you want them.
- **Remembers settings.** Stored through `GM_setValue` and restored on every page.

## Requirements

- [Tampermonkey](https://www.tampermonkey.net/) in Chrome, Edge, Firefox or Safari. Other userscript
  managers that support `GM_xmlhttpRequest` should work too, but only Tampermonkey is tested.
- Node.js 20+ if you want to build from source.

## Install

1. Install Tampermonkey and open its dashboard once.
2. Open [`dist/site-downloader.user.js`](dist/site-downloader.user.js), click **Raw** and confirm the
   install. Or copy the file into _Create a new script_.
3. Open any page and click the **Site Downloader** tab on the right edge.
4. The first download asks for permission to reach the page's hosts (`@connect *`). Allow it,
   otherwise CDN files will fail.

Updates are picked up automatically from `dist/site-downloader.user.js` on `main`, because the
header points `@updateURL` and `@downloadURL` at this repository.

## Build

```bash
npm install
npm run build      # dist/site-downloader.user.js
npm run watch      # rebuild on every change
npm test           # unit tests + jsdom integration test
npm run lint       # ESLint
npm run format     # Prettier
npm run verify     # all of the above plus a fresh build
```

`npm run build` bundles `src/` with esbuild, inlines the CSS and puts the metadata header from
`src/meta.js` on top. The version in the header comes from `package.json`.

## Project layout

```
src/
  main.js              entry point and the iframe guard
  app.js               state, events and the download run
  meta.js              userscript header
  config/
    settings.js        defaults and GM storage
    types.js           file types, extensions, download order
    constants.js       render chunk size
  core/
    scanner.js         walks the DOM and the Performance API
    collector.js       worker pool, retries, CSS dependency discovery
    network.js         fetch for same-origin, GM_xmlhttpRequest for the rest
    job.js             cancellation state for one run
    paths.js           URL to unique ZIP path
    css.js             @import / url() extraction and rewriting
    html.js            DOM clone, extension cleanup, link rewriting
    classify.js        extension and text detection
    extension-filter.js  Tampermonkey / extension content detection
    page-url.js        canonical page URL
  export/
    zip.js             paths, compression, streamed ZIP
    txt.js             one-file TXT export
    save.js            browser download and status notes
  ui/
    gui.js             shadow root mount
    template.js        drawer and options markup
    styles.css         all styles, inlined at build time
    files.js           list rendering, filters, chips
    options.js         data-set binding for settings
  utils/               small helpers without project dependencies
scripts/
  build.mjs            esbuild build
  check-version.mjs    release tag check
tests/                 unit tests and the jsdom UI test
dist/                  built userscript, committed for direct install
docs/                  screenshot and architecture notes
```

Imports only go downwards: `utils` → `config` → `core` → `export` → `ui` → `app`. That keeps the
core testable in Node and makes the module boundaries obvious.

## Using it

1. Open the page you want to keep and click the **Site Downloader** tab.
2. Untick what you do not need. The chips toggle whole types, the search box filters by URL, and
   _Select shown_ / _Deselect shown_ work on the filtered list.
3. Pick a ZIP layout and HTML mode in **Options** if the defaults do not fit.
4. Hit **Download ZIP** or **Download TXT**.

`Esc` closes the options panel first, then the drawer. **Rescan** picks up content that was added
after the page loaded. Files that fail are listed in `_errors.txt` inside the ZIP, or at the bottom of
the TXT file.

### Options

| Option                                   | What it does                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------------- |
| Parallel downloads                       | How many files are fetched at the same time (1-24).                                |
| Max file size                            | Skip anything above this size. `0` means no limit.                                 |
| Files from other hosts                   | Include CDN and third-party assets. Turn it off for a same-origin copy.            |
| Skip trackers & APIs                     | Drop third-party `other` requests (XHR, beacons, API calls).                       |
| Include Tampermonkey / extension scripts | Keep injected scripts and styles in the archive.                                   |
| HTML mode                                | _Current page_ (live DOM) or _Original_ (server HTML).                             |
| Offline links                            | Rewrite references to local files. Only available in _Current page_ mode.          |
| ZIP structure                            | _By domain_ keeps the site layout, _By type_ groups into `css/`, `js/`, `images/`… |

## How it works

The scanner collects every element that can point at a file, including `srcset`, inline styles and
inline scripts, then merges in the resources from `performance.getEntriesByType('resource')`. The
result is a flat list of items with a type, a size hint and a checkbox.

Downloads run in a small worker pool. Same-origin files use `fetch`, everything else goes through
`GM_xmlhttpRequest` so CORS does not matter. The first request to a new host is sent alone, because
Tampermonkey asks for permission per domain and 20 parallel dialogs are not fun.

While a stylesheet is downloading, its `@import` and `url()` references are added to the queue. After
all downloads finish, paths are assigned in page order (so two runs produce the same archive), links
are rewritten, and the ZIP is streamed with JSZip.

More detail is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Privacy

No telemetry, no accounts, no analytics. The only network requests are the files you asked to
download, plus the page you are already on. Settings stay in Tampermonkey's local storage. The
script sends the page URL in the `Referer` header, the same header a normal browser request would
send, because many CDNs reject requests without it.

`@connect *` looks broad, but the script only requests URLs that the current page already
references. It does not discover or call other servers.

## Limits

- **No DRM, no paywalls, no crawling.** Tokenised video streams, encrypted media and POST-only
  endpoints cannot be saved. Links to other pages are not followed.
- **Lazy content needs a rescan.** Images added after you scroll are only picked up by **Rescan**.
- **Some files need a session.** `GM_xmlhttpRequest` sends cookies, but sites that check tokens,
  signatures or `Authorization` headers may still refuse.
- **Big pages are big.** A page with hundreds of videos can produce a very large ZIP; use the size
  limit and untick media.
- **Rewriting is best effort.** JavaScript that builds URLs at runtime, service workers and
  `<canvas>` content are not covered.
- **Single-page apps.** _Current page_ saves what is on screen; _Original_ saves the server response
  and may look empty without JavaScript.

## Legal

This is a general-purpose archiving tool, not a piracy tool. It does not bypass technical protection
measures, authentication or payment. Downloading a page does not give you the right to redistribute
it: text, images, fonts and code on a site are usually protected by copyright, and the site's terms
may forbid copying altogether. Keep personal copies only where the law and the site allow it, and do
not republish someone else's content.

The software is provided as is, without warranty of any kind. You are responsible for what you
download and how you use it.

## License

Site Downloader is released under the [MIT License](LICENSE).

Third-party components and their licenses are listed in
[THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).

## Trademarks

Tampermonkey, JSZip, Chrome, Edge, Firefox and Safari are trademarks of their respective owners.
This project is not affiliated with, endorsed by, or sponsored by any of them. Extension names in
`src/core/extension-filter.js` are used only to identify content that should be skipped.
