# Architecture

The output is a single userscript with a `// ==UserScript==` header, but the source is split into
modules by responsibility. `scripts/build.mjs` bundles them with esbuild into an IIFE and prepends
the header from `src/meta.js`.

## Layers

```text
main.js
  └── app.js                     state, DOM events, one download run
        ├── ui/                  views (template, list, options)
        ├── export/              ZIP / TXT / browser download
        ├── core/                scan, network, paths, CSS, HTML, collection
        ├── config/              constants, settings, file types
        └── utils/               pure helpers
```

Imports only go downwards. `core` never imports from `ui` or `app`, and `utils` imports nothing from
the project. That is what makes most of the logic testable in Node without a browser.

## Main modules

| Module                     | Responsibility                                                           |
| -------------------------- | ------------------------------------------------------------------------ |
| `core/scanner.js`          | walks the DOM and the Performance API, returns the item list             |
| `core/collector.js`        | worker pool, retries, discovery of CSS dependencies                      |
| `core/network.js`          | `fetch` for same-origin, `GM_xmlhttpRequest` for the rest, per-host gate |
| `core/job.js`              | cancellation state (`cancelErr`, `sizeErr`)                              |
| `core/paths.js`            | URL to unique ZIP path, relative links between entries                   |
| `core/css.js`              | `@import` / `url()` extraction and rewriting                             |
| `core/html.js`             | DOM clone, extension cleanup, attribute rewriting                        |
| `core/extension-filter.js` | detects content injected by Tampermonkey or extensions                   |
| `export/zip.js`            | deterministic paths, compression, streamed ZIP                           |
| `export/txt.js`            | joins text files into one `.txt`                                         |
| `ui/files.js`              | filtering, paginated list, chips and counters                            |
| `ui/options.js`            | two-way binding between `[data-set]` controls and settings               |
| `app.js`                   | app state, events, starting a run, reporting the result                  |

## Data flow

```text
scan(settings) ──► state.items ──► collect(state, job, ui, textOnly)
                                        │
                                        ├── fetchBuf() ──► network.js
                                        └── new CSS refs ──► state.items
                                        │
                              results + stats
                                        │
                    ┌───────────────────┴───────────────────┐
              runDownload()                          runDownloadTxt()
              (ZIP: paths, rewriting)                (TXT: decoding)
                    └──────────────► saveBlob() ◄──────────┘
```

## State and cancellation

`state` is the only mutable object (`items`, `vis`, `catOn`, `query`, `showType`, `limit`, `busy`,
`job`). `app.js` creates it and hands it to the views.

One download run owns one job from `core/job.js`. The job holds:

- `cancelled` and `promise`, so `Promise.race` in `app.js` stops waiting immediately,
- `aborters`, covering every open `fetch` / GM request and the ZIP stream,
- `hosts` and `probe`, which serialize the first request to each new host so Tampermonkey does not
  open a pile of permission dialogs.

## UI

The whole UI sits in a shadow root (`#sd-host`), so the host page cannot style it or break it. The
markup is in `ui/template.js`, the styles in `ui/styles.css`, and the build inlines the CSS as text
(`loader: { '.css': 'text' }`). Settings are bound declaratively through `data-set` / `data-kind`, so
adding an option needs no extra JavaScript.

## Build

- `src/meta.js` holds the header template with `__VERSION__` and the repository slug.
- `scripts/build.mjs` fills in the package version, adds `'use strict'` and writes
  `dist/site-downloader.user.js`.
- `dist/` is committed on purpose: Tampermonkey installs the file straight from
  `raw.githubusercontent.com`. CI checks that the committed bundle matches the source
  (`git diff --exit-code -- dist`).

## Tests

- `tests/*.test.js` cover pure functions (paths, classification, CSS, formatting) and run in Node.
- `tests/integration/gui.test.js` runs the built bundle in jsdom with `GM_*` and `JSZip` stubs, opens
  the drawer, checks the scan, toggles a chip and closes it with `Esc`.
