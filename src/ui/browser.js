// The browsing screen: a row of packs, search and filters, and a grid of thumbnails.

import { FLAGS, formatCount, formatSize, loadPack, matches, prettyName, sortModels } from '../catalog.js';
import { picks } from '../picks.js';
import { thumbElement } from '../thumb.js';
import { openDetail } from './detail.js';
import { walkIn } from './walk.js';

const PAGE = 120;                       // cards drawn at a time, so a phone is never asked to draw 900 at once
const $ = (id) => document.getElementById(id);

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

export function initBrowser(index) {
  const packsBar = $('packs');
  const searchBox = $('search');
  const categorySelect = $('category');
  const sortSelect = $('sort');
  const lightToggle = $('light-only');
  const countLabel = $('result-count');
  const grid = $('grid');
  const moreButton = $('more');
  const walkButton = $('walk-in');

  const state = { pack: 'all', category: 'all', query: '', sort: 'name', light: false, shown: PAGE };
  let pool = [];            // every model in the chosen pack(s)
  let list = [];            // what the filters leave
  let token = 0;            // so a slow pack load can't overwrite a newer choice

  const totalModels = index.packs.reduce((n, p) => n + p.count, 0);
  searchBox.placeholder = `Search ${totalModels} models`;

  // ----- the row of packs -----
  function paintPacks() {
    packsBar.replaceChildren();
    const add = (id, name, count, warn) => {
      const b = el('button', { type: 'button', class: state.pack === id ? 'pack active' : 'pack', 'aria-pressed': String(state.pack === id), onclick: () => choosePack(id) },
        el('span', { class: 'pack-name' }, name), el('small', {}, warn ? `${count} · not CC0` : String(count)));
      if (warn) b.classList.add('warn');
      packsBar.append(b);
    };
    add('all', 'All packs', totalModels, false);
    for (const p of index.packs) add(p.id, p.name, p.count, !p.license.ok);
  }

  async function choosePack(id) {
    state.pack = id;
    state.category = 'all';
    state.shown = PAGE;
    paintPacks();
    const header = index.packs.find((p) => p.id === id);
    walkButton.hidden = !header;                       // only for one pack at a time
    walkButton.textContent = header ? `Walk in: ${header.name}` : 'Walk in';
    const mine = ++token;
    const headers = id === 'all' ? index.packs : index.packs.filter((p) => p.id === id);
    const loaded = await Promise.all(headers.map(loadPack));
    if (mine !== token) return;
    pool = loaded.flatMap((p) => p.models);
    paintCategories();
    refresh();
  }

  // ----- category list: what is in the chosen pack(s) -----
  function paintCategories() {
    const counts = {};
    for (const m of pool) counts[m.category] = (counts[m.category] ?? 0) + 1;
    const names = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
    categorySelect.replaceChildren(el('option', { value: 'all' }, `All categories (${pool.length})`),
      ...names.map((n) => el('option', { value: n }, `${n} (${counts[n]})`)));
    categorySelect.value = state.category;
  }

  // ----- filtering and drawing -----
  function refresh() {
    const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
    list = sortModels(pool.filter((m) =>
      (state.category === 'all' || m.category === state.category)
      && (!state.light || !m.flags.includes('heavy'))
      && matches(m, words)), state.sort);
    countLabel.textContent = `${list.length} model${list.length === 1 ? '' : 's'}`;
    drawCards(true);
  }

  function card(model, i) {
    const flags = model.flags.map((f) => el('span', { class: `chip ${f}`, title: FLAGS[f].text }, FLAGS[f].label));
    return el('article', { class: 'card', 'data-i': String(i) },
      el('button', { type: 'button', class: 'card-main', 'aria-label': `${prettyName(model.name)}, details` },
        thumbElement(model, { lazy: true }),
        el('span', { class: 'card-name' }, prettyName(model.name)),
        el('span', { class: 'card-meta' }, `${formatSize(model.size)} · ${formatCount(model.tris)} tris`),
        el('span', { class: 'chips' }, ...flags)),
      el('button', { type: 'button', class: 'star', 'aria-label': `Pick ${prettyName(model.name)}`, 'aria-pressed': String(picks.has(model)) }, picks.has(model) ? '★' : '☆'));
  }

  function drawCards(fromStart) {
    if (fromStart) grid.replaceChildren();
    const start = grid.children.length;
    const end = Math.min(list.length, state.shown);
    const frag = document.createDocumentFragment();
    for (let i = start; i < end; i++) frag.append(card(list[i], i));
    grid.append(frag);
    moreButton.hidden = end >= list.length;
    moreButton.textContent = `Show more (${list.length - end} left)`;
    if (!list.length) grid.replaceChildren(el('p', { class: 'hint empty' }, 'Nothing matches. Try fewer words or another category.'));
  }

  // One listener for every card.
  grid.addEventListener('click', (e) => {
    const cardEl = e.target.closest('.card');
    if (!cardEl) return;
    const i = Number(cardEl.dataset.i);
    if (e.target.closest('.star')) picks.toggle(list[i]);
    else openDetail(list, i);
  });

  // Keep the stars in step with the pick list (which can change from the pick screen too).
  picks.subscribe(() => {
    for (const cardEl of grid.querySelectorAll('.card')) {
      const model = list[Number(cardEl.dataset.i)];
      const star = cardEl.querySelector('.star');
      const on = picks.has(model);
      star.textContent = on ? '★' : '☆';
      star.setAttribute('aria-pressed', String(on));
    }
  });

  // ----- controls -----
  let timer = 0;
  searchBox.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { state.query = searchBox.value; state.shown = PAGE; refresh(); }, 120);
  });
  categorySelect.addEventListener('change', () => { state.category = categorySelect.value; state.shown = PAGE; refresh(); });
  sortSelect.addEventListener('change', () => { state.sort = sortSelect.value; state.shown = PAGE; refresh(); });
  lightToggle.addEventListener('change', () => { state.light = lightToggle.checked; state.shown = PAGE; refresh(); });
  moreButton.addEventListener('click', () => { state.shown += PAGE; drawCards(false); });
  walkButton.addEventListener('click', async () => {
    const header = index.packs.find((p) => p.id === state.pack);
    if (!header) return;
    walkButton.disabled = true;
    await walkIn(header);
    walkButton.disabled = false;
  });

  paintPacks();
  return choosePack('all');
}
