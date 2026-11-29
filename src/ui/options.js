// options panel. every control with data-set is bound to the settings object,
// so a new option only needs a key in settings.js and a matching attribute here.

import { DEFAULT_SETTINGS, saveSettings } from '../config/settings.js';

export function initOptionsPanel(root, settings) {
  const $ = (selector) => root.querySelector(selector);

  // grey out options that do nothing in the current mode
  function refresh() {
    $('#rewriteLine').classList.toggle('off', settings.htmlMode === 'source');
    $('#apiLine').classList.toggle('off', !settings.thirdParty);
  }

  // push the settings into the form
  function load() {
    root.querySelectorAll('[data-set]').forEach((el) => {
      const value = settings[el.dataset.set];
      if (el.type === 'radio') el.checked = el.value === String(value);
      else if (el.dataset.kind === 'bool') el.checked = !!value;
      else el.value = String(value);
    });
    refresh();
  }

  root.querySelectorAll('[data-set]').forEach((el) => {
    el.addEventListener('change', () => {
      const key = el.dataset.set;
      const kind = el.dataset.kind;

      if (kind === 'bool') {
        settings[key] = el.checked;
      } else if (kind === 'num') {
        let value = parseFloat(el.value);
        const min = parseFloat(el.min);
        const max = parseFloat(el.max);
        // typing nonsense should not stick, clamp to the input range
        if (isNaN(value)) value = DEFAULT_SETTINGS[key];
        value = Math.min(max, Math.max(min, Math.round(value)));
        el.value = String(value);
        settings[key] = value;
      } else {
        settings[key] = el.value;
      }

      saveSettings(settings);
      refresh();
    });
  });

  $('#resetSettings').addEventListener('click', () => {
    Object.assign(settings, DEFAULT_SETTINGS);
    saveSettings(settings);
    load();
  });

  load();
  return { load, refresh };
}
