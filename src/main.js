// Starts the Asset Zoo and nothing else.

import { loadIndex } from './catalog.js';
import { mountPicksPanel } from './picks.js';
import { initBrowser } from './ui/browser.js';

try {
  mountPicksPanel(document.getElementById('picks-panel'), document.getElementById('picks-button'), document.getElementById('picks-count'));
  await initBrowser(await loadIndex());
} catch (error) {
  console.error(error);
  document.getElementById('load-error').hidden = false;
}
