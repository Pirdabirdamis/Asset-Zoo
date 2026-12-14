// The pick list: models chosen for a game. It is kept in this browser (so it
// survives closing the tab) and copied out as plain text, which is what carries
// the choice to Dreamers.

const KEY = 'asset-zoo-picks-v1';
const listeners = new Set();

// Browsers can refuse storage (private mode, some embedded pages). Then the list
// simply lasts until the page closes.
function readStore() {
  try {
    const items = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}
function writeStore(items) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // keep going without saving
  }
}

// The thumbnail's address follows from the pack and file (the same rule scripts/build_catalog.mjs uses),
// so a pick pasted back in from text can find its picture again.
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const thumbFor = (p) => p.thumb ?? `catalog/thumbs/${p.pack}/${slug(p.file.replace(/\.(gltf|glb)$/i, ''))}.webp`;

let items = readStore();
const keyOf = (model) => `${model.pack.id}/${model.file}`;
const changed = () => {
  writeStore(items);
  for (const fn of listeners) fn(items);
};

export const picks = {
  all: () => items,
  count: () => items.length,
  has: (model) => items.some((p) => p.key === keyOf(model)),

  toggle(model) {
    const key = keyOf(model);
    if (items.some((p) => p.key === key)) {
      items = items.filter((p) => p.key !== key);
    } else {
      items = [...items, {
        key,
        pack: model.pack.id,
        packName: model.pack.name,
        folder: model.pack.path,
        file: model.file,
        name: model.name,
        category: model.category,
        size: model.size,
        tris: model.tris,
        flags: model.flags,
        license: model.pack.license.id,
        thumb: model.thumb,
      }];
    }
    changed();
  },

  remove(key) {
    items = items.filter((p) => p.key !== key);
    changed();
  },

  clear() {
    items = [];
    changed();
  },

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  // The text that goes to Dreamers. The thumbnail is left out (it is only for this screen).
  exportText() {
    const list = items.map(({ thumb, key, ...rest }) => rest);
    return JSON.stringify({ assetZooPicks: 1, picks: list }, null, 1);
  },

  // Add picks from pasted text. Returns how many were new, or throws if the text is not a pick list.
  importText(text) {
    let data;
    try { data = JSON.parse(text); } catch { data = null; }
    if (!data || data.assetZooPicks !== 1 || !Array.isArray(data.picks)) throw new Error('That is not an Asset Zoo pick list.');
    let added = 0;
    for (const p of data.picks) {
      if (!p.pack || !p.file) continue;
      const key = `${p.pack}/${p.file}`;
      if (items.some((x) => x.key === key)) continue;
      items = [...items, { ...p, key, thumb: thumbFor(p) }];
      added++;
    }
    changed();
    return added;
  },
};

// ---------- the pick list screen ----------

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;      // leave the attribute off entirely
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  node.append(...children.filter((c) => c != null));
  return node;
}

async function copyText(text, box) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    box.select();                                // fall back to the old way
    try { return document.execCommand('copy'); } catch { return false; }
  }
}

// Fill the pick panel and keep it up to date.
export function mountPicksPanel(panel, button, countLabel) {
  const body = el('div', { class: 'sheet-body' });
  const close = () => { panel.hidden = true; };
  panel.append(el('div', { class: 'sheet-card' },
    el('div', { class: 'sheet-head' }, el('h2', {}, 'Your picks'), el('button', { type: 'button', class: 'icon', 'aria-label': 'Close', onclick: close }, '×')),
    body));
  panel.addEventListener('click', (e) => { if (e.target === panel) close(); });

  function render() {
    countLabel.textContent = String(items.length);
    body.replaceChildren();
    if (!items.length) {
      body.append(el('p', { class: 'hint' }, 'Nothing picked yet. Tap the star on a model, or open one and tap "Add to picks".'));
    } else {
      const list = el('ul', { class: 'pick-list' });
      for (const p of items) {
        list.append(el('li', {},
          el('img', { src: thumbFor(p), alt: '', width: '48', height: '48' }),
          el('span', { class: 'pick-text' }, el('strong', {}, p.name.replace(/[_-]+/g, ' ')), el('small', {}, p.packName)),
          el('button', { type: 'button', class: 'icon', 'aria-label': `Remove ${p.name}`, onclick: () => picks.remove(p.key) }, '×')));
      }
      body.append(list);
    }

    const out = el('textarea', { class: 'export', readonly: '', rows: '6', 'aria-label': 'Pick list as text' });
    out.value = items.length ? picks.exportText() : '';
    const status = el('p', { class: 'hint', role: 'status' });
    // Two taps to clear (confirm() is not available in sandboxed pages): the first changes the label.
    const clearButton = el('button', { type: 'button', disabled: items.length ? null : '' }, 'Clear all');
    let armed = 0;
    clearButton.addEventListener('click', () => {
      if (!armed) {
        clearButton.textContent = 'Tap again to remove every pick';
        armed = setTimeout(() => { armed = 0; clearButton.textContent = 'Clear all'; }, 4000);
      } else {
        clearTimeout(armed);
        picks.clear();
      }
    });
    const paste = el('textarea', { rows: '3', placeholder: 'Paste a pick list here to add it', 'aria-label': 'Paste a pick list' });
    body.append(
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'primary', disabled: items.length ? null : '', onclick: async () => { status.textContent = (await copyText(out.value, out)) ? 'Copied. Paste it to Claude.' : 'Could not copy automatically: press and hold the text below, then Copy.'; } }, 'Copy the list'),
        clearButton),
      status, out, paste,
      el('button', { type: 'button', onclick: () => {
        try { status.textContent = `Added ${picks.importText(paste.value)} new pick(s).`; paste.value = ''; } catch (error) { status.textContent = error.message; }
      } }, 'Add pasted picks'));
  }

  picks.subscribe(render);
  button.addEventListener('click', () => { panel.hidden = false; });
  render();
}
