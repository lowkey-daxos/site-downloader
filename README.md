# Site Downloader

A Tampermonkey userscript that saves the page you are on as a ZIP you can open offline. HTML, CSS, JS, images, fonts and media are included, with links rewritten to the local copies. There is also a one-file TXT export for the code.

**Install:** [one click](https://raw.githubusercontent.com/lowkey-daxos/site-downloader/main/dist/site-downloader.user.js) · [website](https://lowkey-daxos.github.io/site-downloader/)

<img src="docs/showcase.png" alt="Site Downloader running on its landing page in Chrome" width="640">

## What it does

- **One ZIP that opens offline.** `index.html` at the root points at local files instead of the server.
- **Two HTML modes.** Current page keeps the rendered DOM, Original fetches the server HTML.
- **Parallel downloads.** Up to 24 files at once, CSS first. Network errors are retried and Cancel stops everything.
- **TXT export.** All selected code in one file. Binary files are skipped and counted.
- **Out of the page's way.** The panel lives in a shadow root and is removed from the saved copy.

No telemetry, no accounts, no analytics. Settings stay in Tampermonkey's storage.

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) and open its dashboard once.
2. Open the [install link](https://raw.githubusercontent.com/lowkey-daxos/site-downloader/main/dist/site-downloader.user.js) and confirm.
3. On the first download allow access to the page's hosts, or CDN files will fail.

Updates come from `dist/site-downloader.user.js` on `main` through the script's `@updateURL`.

## Using it

Click the narrow **Site Downloader** tab on the right edge of the page. Untick what you do not need, then hit **Download ZIP** or **Download TXT**. Options cover parallel downloads, file size limit, third-party files, HTML mode, offline links and ZIP layout. `Esc` closes the panel.

## Limits

- No DRM, paywalls, logins or crawling. Links to other pages are not followed.
- Lazy-loaded content needs **Rescan**.
- Sites that check tokens, signatures or `Authorization` headers may still refuse.
- Rewriting is best effort: runtime URLs, service workers and canvas are not covered.

## Legal

The script does not bypass protection, authentication or payment. Downloading a page does not give you the right to redistribute it. Keep personal copies only where the site's terms and your local law allow, and do not republish someone else's content. The software comes without warranty.

## Build

Node.js 20+:

```sh
npm install
npm run build      # dist/site-downloader.user.js
npm test
npm run verify     # lint, format, tests and build
```

## Files

```
src/       userscript source
dist/      built userscript, committed for direct install
scripts/   build and release checks
tests/     unit tests and the jsdom UI test
docs/      landing page, screenshot and architecture notes
```

## License

MIT, see [LICENSE](LICENSE). Third-party components are listed in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt). Made by [lowkey-daxos](https://github.com/lowkey-daxos).
