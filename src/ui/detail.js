// The sheet that opens when a model is tapped: a big picture, the facts in plain
// words, an optional live 3D view, and the pick button.

import { picks } from '../picks.js';
import { thumbElement } from '../thumb.js';
import { FLAGS, formatBytes, formatSize, modelUrl, prettyName } from '../catalog.js';
import { walkIn } from './walk.js';

const sheet = document.getElementById('detail');

// The 3D view lives in one element that is moved into whichever model's sheet is open.
const host = document.createElement('div');
host.className = 'viewer-host';

let viewer = null;            // made the first time 3D is asked for
let viewerPromise = null;
let state = null;             // { list, index, options }
let live = false;             // once someone opens 3D, Previous and Next stay in 3D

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

// three.js is only downloaded the first time 3D is asked for.
function getViewer() {
  viewerPromise ??= import('../viewer.js')
    .then((m) => m.createViewer(host))
    .catch((error) => { viewerPromise = null; throw error; });   // allow another try later
  return viewerPromise;
}

export function closeDetail() {
  sheet.hidden = true;
  live = false;
  state = null;
  viewer?.clear();                  // give the memory back
}

// Open the sheet on list[index]. The list is what is on screen, so Previous and Next walk through it.
// Opened from inside a pack world ({ inWorld: true }) it is just the facts and the pick button:
// no 3D view (the world already has the canvas) and no walking.
export function openDetail(list, index, options = {}) {
  state = { list, index, options };
  draw();
  sheet.hidden = false;
}

function draw() {
  const { list, index, options } = state;
  const inWorld = !!options.inWorld;
  const model = list[index];
  viewer?.clear();
  host.remove();

  const pack = model.pack;
  const thumb = thumbElement(model, { className: 'big-thumb', alt: prettyName(model.name) });
  const media = el('div', { class: 'media' }, thumb);
  const note = el('p', { class: 'hint', role: 'status' });

  const facts = [
    ['Pack', pack.name],
    ['Maker', pack.makerName],
    ['Category', model.category],
    ['Size', formatSize(model.size)],
    ['Triangles', model.tris.toLocaleString()],
    ['Textures', model.textures ? `${model.textures} (largest ${model.textureMax} px)` : 'none'],
    ['Animations', model.clips.length ? `${model.clips.length} clip${model.clips.length > 1 ? 's' : ''}` : model.skinned ? 'rigged, no clips' : 'none'],
    ['File', `${model.file} (${formatBytes(model.bytes)})`],
  ];
  const dl = el('dl', {});
  for (const [k, v] of facts) dl.append(el('dt', {}, k), el('dd', {}, String(v)));

  const flagList = el('ul', { class: 'flag-list' });
  for (const f of model.flags) flagList.append(el('li', {}, el('strong', {}, FLAGS[f].label), ` ${FLAGS[f].text}`));
  if (!model.flags.length) flagList.append(el('li', { class: 'ok' }, 'Nothing to flag: real size, sits on its base, light enough for a phone.'));

  const licence = el('p', { class: pack.license.ok ? 'licence ok' : 'licence warn' },
    pack.license.ok ? 'License: CC0 (public domain)' : `License: ${pack.license.label}`);

  // ----- 3D -----
  const viewButton = el('button', { type: 'button' }, 'View in 3D');
  async function showLive() {
    viewButton.disabled = true;
    note.textContent = 'Loading the 3D view...';
    try {
      viewer = await getViewer();
    } catch {
      note.textContent = 'The 3D viewer could not load. It needs three.js from the internet.';
      viewButton.disabled = false;
      live = false;
      return;
    }
    media.append(host);
    thumb.hidden = true;
    media.classList.add('live');
    try {
      const shown = await viewer.show(modelUrl(model));
      if (shown) note.textContent = 'Drag to turn, pinch to zoom. The green figure is 1.7 m tall; grid squares are 1 m.';
      live = true;
    } catch (error) {
      host.remove();
      thumb.hidden = false;
      media.classList.remove('live');
      live = false;
      note.textContent = /404|Failed to fetch|NetworkError|Load failed/i.test(String(error))
        ? 'The 3D file is not available on this page; only the picture and facts are. Open the zoo from the repo to see it in 3D.'
        : `Could not show it in 3D: ${String(error).slice(0, 120)}`;
      viewButton.disabled = false;
    }
  }
  viewButton.addEventListener('click', showLive);

  // ----- walk to it: leave this sheet and stand beside the model in its pack's world -----
  const walkButton = el('button', { type: 'button', onclick: () => { closeDetail(); walkIn(model.pack, { focus: model }); } }, 'Walk to it');

  // ----- pick button: changes in place so the 3D view is not reset -----
  const pickButton = el('button', { type: 'button' });
  const paintPick = () => {
    const on = picks.has(model);
    pickButton.className = on ? 'primary on' : 'primary';
    pickButton.setAttribute('aria-pressed', String(on));
    pickButton.textContent = on ? '★ Picked (tap to remove)' : '☆ Add to picks';
  };
  pickButton.addEventListener('click', () => { picks.toggle(model); paintPick(); });
  paintPick();

  const prev = el('button', { type: 'button', onclick: () => { state.index--; draw(); } }, '‹ Previous');
  const next = el('button', { type: 'button', onclick: () => { state.index++; draw(); } }, 'Next ›');
  prev.disabled = index === 0;
  next.disabled = index === list.length - 1;
  const nav = el('div', { class: 'row' }, prev, el('span', { class: 'hint' }, `${index + 1} of ${list.length}`), next);

  sheet.replaceChildren(el('div', { class: 'sheet-card' },
    el('div', { class: 'sheet-head' },
      el('h2', {}, prettyName(model.name)),
      el('button', { type: 'button', class: 'icon', 'aria-label': 'Close', onclick: closeDetail }, '×')),
    el('div', { class: 'sheet-body' }, media, note,
      el('div', { class: 'row' }, inWorld ? null : viewButton, inWorld ? null : walkButton, pickButton),
      licence, dl, flagList, inWorld ? null : nav)));

  if (live && !inWorld) showLive();            // stay in 3D while flipping through models
}

// Tapping the dark area outside the card closes it.
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeDetail(); });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeDetail(); });

// For tests: look at what the viewer is holding.
export const _debug = () => ({ viewer });
