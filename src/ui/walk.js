// The one way into a pack's walkable world, used by the Walk in button, the
// "Walk to it" button on a model, and the ?world= link.
//
// three.js and the world code are only downloaded here, the first time someone
// walks in, so browsing stays light.

import { loadPack } from '../catalog.js';
import { el } from './dom.js';

let toastTimer = 0;
export function toast(text) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const node = el('div', { class: 'toast', role: 'status' }, text);
  document.body.append(node);
  toastTimer = setTimeout(() => node.remove(), 6000);
}

// `pack` is a catalog pack or its header from the index. `focus` is an optional model to walk straight to.
export async function walkIn(pack, { focus = null } = {}) {
  try {
    const full = pack.models ? pack : await loadPack(pack);
    const { enterWorld } = await import('../world/World.js');
    return await enterWorld(full, { focus });
  } catch (error) {
    console.error(error);
    toast(/WebGL/i.test(String(error))
      ? 'This browser cannot draw 3D here, so the walkable world is not available.'
      : 'The walkable world could not start. It needs three.js from the internet.');
    return null;
  }
}
