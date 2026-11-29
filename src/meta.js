// userscript header. the build replaces __VERSION__ with the package version,
// so this is the only place where the metadata lives.

const REPO = 'lowkey-daxos/site-downloader';

export const header = `// ==UserScript==
// @name         Site Downloader – save any page as a ZIP
// @namespace    https://github.com/${REPO}
// @version      __VERSION__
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
// @updateURL    https://raw.githubusercontent.com/${REPO}/main/dist/site-downloader.user.js
// @downloadURL  https://raw.githubusercontent.com/${REPO}/main/dist/site-downloader.user.js
// @run-at       document-idle
// ==/UserScript==

/*!
 * Site Downloader - https://github.com/${REPO}
 * Copyright (c) 2026 lowkey-daxos
 * SPDX-License-Identifier: MIT (full text in LICENSE)
 *
 * Icons: Feather Icons, Copyright (c) 2013-2023 Cole Bemis (MIT).
 * Third-party notices: THIRD_PARTY_NOTICES.txt
 *
 * Downloaded pages and assets remain the property of their owners. Use this
 * tool only where the site's terms and your local law allow it. No warranty.
 */
`;
