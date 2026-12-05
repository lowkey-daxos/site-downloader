// markup for the drawer and the options panel. styles are inlined by the build.

import CSS from './styles.css';
import { esc } from '../utils/dom.js';

export function guiTemplate() {
  const hostLabel = esc(location.host || location.href);

  return `
    <style>${CSS}</style>
    <button class="tab" id="tab" aria-label="Open Site Downloader">Site Downloader</button>
    <aside class="drawer" id="drawer" role="dialog" aria-label="Site Downloader">
      <header>
        <h1 title="${hostLabel}">Site Downloader <span class="hostline">– ${hostLabel}</span></h1>
        <div class="header-actions">
          <button class="iconbtn" id="optionsBtn" aria-label="Options" title="Options">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3"/>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
          </button>
          <button class="iconbtn" id="close" aria-label="Close panel">×</button>
        </div>
      </header>

      <section class="summary">
        <div class="count-row">
          <div class="count"><b id="selCount">0</b><span class="of">of</span><span id="totCount">0</span> selected</div>
          <div class="quick-actions">
            <button data-preset="all" class="mini">Select all</button>
            <button data-preset="none" class="mini">Clear</button>
          </div>
        </div>
      </section>

      <section class="chips" id="chips"></section>

      <section class="files">
        <div class="tools">
          <input type="search" id="search" placeholder="Filter files…" aria-label="Filter files"
                 autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="off" name="sd-filter-input">
          <select id="showType" aria-label="Show file type"></select>
        </div>
        <div class="bulk">
          <button id="selShown">Select shown</button>
          <button id="deselShown">Deselect shown</button>
          <span id="shownInfo"></span>
        </div>
        <ul id="files"></ul>
      </section>

      <footer>
        <div class="bar"><i id="barfill"></i></div>
        <div class="status" id="status" role="status" aria-live="polite"></div>
        <div class="actions">
          <button class="btn danger" id="cancel" hidden>Cancel</button>
          <button class="btn" id="rescan">Rescan</button>
          <button class="btn" id="goTxt" title="Put all selected code into one .txt file">Download TXT</button>
          <button class="btn primary" id="go">Download ZIP</button>
        </div>
      </footer>

      <div class="sub-panel" id="optionsPanel" role="dialog" aria-label="Options">
        <header>
          <button class="iconbtn" id="optionsBack" aria-label="Back to files" title="Back">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
          </button>
          <h1>Options</h1>
        </header>

        <div class="opt-scroll">
          <section class="card">
            <div class="card-title">Download</div>
            <div class="line"><span>Parallel downloads</span>
              <div class="num"><input type="number" data-set="concurrency" data-kind="num" min="1" max="24" step="1"></div></div>
            <div class="line"><span>Max file size (0 = no limit)</span>
              <div class="num"><input type="number" data-set="maxMB" data-kind="num" min="0" max="5000" step="1">MB</div></div>
            <div class="line"><span>Files from other hosts (CDN)</span>
              <label class="tgl"><input type="checkbox" data-set="thirdParty" data-kind="bool"><i></i></label></div>
            <div class="line sub" id="apiLine"><span>Skip trackers &amp; APIs</span>
              <label class="tgl"><input type="checkbox" data-set="skipThirdApi" data-kind="bool"><i></i></label></div>
            <div class="line"><span>Include Tampermonkey / extension scripts</span>
              <label class="tgl"><input type="checkbox" data-set="includeExtensions" data-kind="bool"><i></i></label></div>
          </section>

          <section class="card">
            <div class="card-title">HTML</div>
            <div class="line stack">
              <div class="seg">
                <label><input type="radio" name="htmlMode" value="dom" data-set="htmlMode" data-kind="str"><span>Current page</span></label>
                <label><input type="radio" name="htmlMode" value="source" data-set="htmlMode" data-kind="str"><span>Original</span></label>
              </div>
            </div>
            <div class="line" id="rewriteLine"><span>Offline links</span>
              <label class="tgl"><input type="checkbox" data-set="rewrite" data-kind="bool"><i></i></label></div>
          </section>

          <section class="card">
            <div class="card-title">ZIP structure</div>
            <div class="line stack">
              <div class="seg">
                <label><input type="radio" name="layout" value="domain" data-set="layout" data-kind="str"><span>By domain</span></label>
                <label><input type="radio" name="layout" value="type" data-set="layout" data-kind="str"><span>By type</span></label>
              </div>
            </div>
          </section>

          <button class="reset" id="resetSettings">Reset to defaults</button>
        </div>
      </div>
    </aside>
  `;
}
