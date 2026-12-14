// Starts the Asset Zoo and nothing else.

import { loadIndex, loadPack } from './catalog.js';
import { mountPicksPanel } from './picks.js';
import { initBrowser } from './ui/browser.js';
import { walkIn } from './ui/walk.js';

try {
  mountPicksPanel(document.getElementById('picks-panel'), document.getElementById('picks-button'), document.getElementById('picks-count'));
  const index = await loadIndex();
  await initBrowser(index);

  // A link such as ?world=<pack id>&focus=<model file> opens that pack's world straight away.
  const params = new URLSearchParams(location.search);
  const header = index.packs.find((p) => p.id === params.get('world'));
  if (header) {
    const pack = await loadPack(header);
    walkIn(pack, { focus: pack.models.find((m) => m.file === params.get('focus')) ?? null });
  }
} catch (error) {
  console.error(error);
  document.getElementById('load-error').hidden = false;
}
