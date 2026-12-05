// list view: filtering, paginated rendering and the selection counters

import { TYPES } from '../config/types.js';
import { esc } from '../utils/dom.js';
import { formatSize } from '../utils/format.js';

export function createFileList(root, state) {
  const $ = (selector) => root.querySelector(selector);
  let lastChips = '';

  // label for one row, the host is the useful bit when urls are long
  function displayName(item) {
    if (item.main) return '<small>this page ›</small> index.html';
    if (item.inline) return `<small>inline ›</small> ${esc(item.name.replace('inline/', ''))}`;
    try {
      const url = new URL(item.url);
      return `<small>${esc(url.host)}</small>${esc(url.pathname + url.search)}`;
    } catch (e) {
      return esc(item.url);
    }
  }

  // items that match the search and the type filter
  function computeVisible() {
    const query = state.query.trim().toLowerCase();
    const visible = [];

    state.items.forEach((item, index) => {
      if (state.showType !== 'all' && item.type !== state.showType) return;
      if (query && !(item.url + ' ' + (item.name || '')).toLowerCase().includes(query)) return;
      visible.push(index);
    });

    state.vis = visible;
    return visible;
  }

  // only render the visible slice, a 5000 item page would freeze otherwise
  function render() {
    const indices = computeVisible();
    const list = $('#files');

    if (!indices.length) {
      list.innerHTML = `<li class="empty">${
        state.items.length ? 'No files match this filter.' : 'No files found yet.'
      }</li>`;
    } else {
      const shown = indices.slice(0, state.limit);
      let html = '';

      for (const index of shown) {
        const item = state.items[index];
        const type = TYPES[item.type];
        html += `<li><label title="${esc(item.url)}">
          <input type="checkbox" data-i="${index}" ${item.checked ? 'checked' : ''}>
          <span class="badge" style="--c:${type.color}">${esc(type.label)}</span>
          <span class="name">${displayName(item)}</span>
          <span class="size">${formatSize(item.size)}</span>
        </label></li>`;
      }

      if (indices.length > shown.length) {
        html += `<li class="more"><button data-more>Show more (${
          indices.length - shown.length
        } hidden)</button></li>`;
      }
      list.innerHTML = html;
    }

    $('#shownInfo').textContent = `${indices.length} shown`;
  }

  // counters, chips and buttons in one pass
  function sync() {
    const counts = {};
    const selected = {};
    Object.keys(TYPES).forEach((type) => {
      counts[type] = 0;
      selected[type] = 0;
    });

    let totalSelected = 0;
    for (const item of state.items) {
      counts[item.type]++;
      if (item.checked) {
        selected[item.type]++;
        totalSelected++;
      }
    }

    $('#selCount').textContent = totalSelected;
    $('#totCount').textContent = state.items.length;
    $('#go').textContent = totalSelected > 0 ? `Download ZIP (${totalSelected})` : 'Download ZIP';

    if (!state.busy) {
      $('#go').disabled = totalSelected === 0;
      $('#goTxt').disabled = totalSelected === 0;
    }

    const chips = Object.keys(TYPES)
      .map((type) => {
        const cls = counts[type]
          ? selected[type] === counts[type]
            ? 'on'
            : selected[type] > 0
              ? 'part'
              : ''
          : state.catOn[type]
            ? 'on'
            : '';
        return `<button class="chip ${cls}" data-chip="${type}" style="--c:${
          TYPES[type].color
        }" title="Toggle all ${esc(TYPES[type].long)}">
          <i></i>${esc(TYPES[type].label)} <em>${selected[type]}/${counts[type]}</em></button>`;
      })
      .join('');

    // rebuilding the chips on every click would steal focus from them
    if (chips !== lastChips) {
      $('#chips').innerHTML = chips;
      lastChips = chips;
    }

    // checkboxes are patched in place, a re-render would lose scroll position
    root.querySelectorAll('#files input[data-i]').forEach((checkbox) => {
      const checked = !!state.items[+checkbox.dataset.i].checked;
      if (checkbox.checked !== checked) checkbox.checked = checked;
    });
  }

  return { displayName, computeVisible, render, sync };
}
