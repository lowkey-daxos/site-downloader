// entry point. imports only define things, nothing touches the page until init().

import { init } from './app.js';

// @noframes already keeps tampermonkey out of iframes, this covers the rest
if (window.top === window.self) {
  init();
}
