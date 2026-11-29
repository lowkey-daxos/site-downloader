// mount the ui in a shadow root so the page cannot style or break it

import { guiTemplate } from './template.js';

export function createGui() {
  if (document.getElementById('sd-host')) return null;

  const host = document.createElement('div');
  host.id = 'sd-host';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = guiTemplate();
  document.documentElement.appendChild(host);
  return root;
}
