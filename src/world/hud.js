// The on-screen parts of a pack world: the leave button, where you are, the card
// for the model you are looking at, the buttons for running and for jumping to a
// district, and the floating joystick. Plain page elements over the canvas.
//
// This file only builds and updates elements. What the buttons DO is decided by
// World.js, which passes the callbacks in.

import { FLAGS, formatCount, formatSize, prettyName } from '../catalog.js';
import { el } from '../ui/dom.js';

export function createHud(root, { pack, on, gameCopies = false }) {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;

  const canvasHost = el('div', { class: 'world-canvas' });
  const touch = el('div', { class: 'world-touch' });

  // floating joystick
  const knob = el('i', { class: 'stick-knob' });
  const stick = el('div', { class: 'stick', hidden: '' }, knob);

  // top bar
  const where = el('strong', {}, 'Start');
  const subtitle = gameCopies ? `${pack.name} · game copies` : pack.name;
  const whereSub = el('small', {}, subtitle);
  const picksCount = el('span', {}, '0');
  const top = el('div', { class: 'world-top' },
    el('button', { type: 'button', class: 'w-btn', onclick: () => on.leave() }, '‹ Leave'),
    el('div', { class: 'w-where' }, where, whereSub),
    el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Picks', onclick: () => on.picks() }, '★ ', picksCount));

  // the card for the model in the middle of the screen
  const card = el('div', { class: 'w-target', hidden: '' });

  // bottom buttons
  const sprint = el('button', { type: 'button', class: 'w-btn', 'aria-pressed': 'false', onclick: () => on.sprint() }, 'Run');
  const districtsButton = el('button', { type: 'button', class: 'w-btn', onclick: () => openDistricts() }, 'Districts');
  const bottom = el('div', { class: 'world-bottom' }, sprint, districtsButton);

  const note = el('p', { class: 'w-note', role: 'status', hidden: '' });
  const crosshair = el('div', { class: 'crosshair' });

  // the "jump to a district" sheet
  const sheet = el('div', { class: 'sheet world-sheet', hidden: '' });
  sheet.addEventListener('click', (e) => { if (e.target === sheet) closeDistricts(); });

  root.replaceChildren(canvasHost, touch, stick, crosshair, top, card, note, bottom, sheet);

  // ----- small pieces -----
  let noteTimer = 0;
  function say(text, ms = 0) {
    clearTimeout(noteTimer);
    note.textContent = text ?? '';
    note.hidden = !text;
    if (text && ms) noteTimer = setTimeout(() => { note.hidden = true; }, ms);
  }

  function showStick(info) {
    stick.hidden = !info;
    if (!info) return;
    stick.style.transform = `translate(${info.baseX}px, ${info.baseY}px)`;
    knob.style.transform = `translate(${info.knobX - info.baseX}px, ${info.knobY - info.baseY}px)`;
  }

  // The card changes only when the target changes, so taps on its buttons are not lost to a redraw.
  let shownKey = null;
  function showTarget(model, picked, hasGameCopy = false) {
    if (!model) { card.hidden = true; shownKey = null; return; }
    const key = `${model.file}|${picked}|${hasGameCopy}`;
    if (key === shownKey) return;
    shownKey = key;
    card.hidden = false;
    // A game copy has its pictures shrunk and its origin on the floor, so those two warnings no longer apply to it.
    const flags = hasGameCopy ? ['game', ...model.flags.filter((f) => f !== 'big-textures' && f !== 'pivot')] : model.flags;
    card.replaceChildren(
      el('div', { class: 'w-target-text' },
        el('strong', {}, prettyName(model.name)),
        el('small', {}, `${formatSize(model.size)} · ${formatCount(model.tris)} triangles`),
        el('span', { class: 'chips' }, ...flags.map((f) => el('span', { class: `chip ${f}`, title: FLAGS[f].text }, FLAGS[f].label)))),
      el('div', { class: 'w-target-buttons' },
        el('button', { type: 'button', class: picked ? 'primary on' : 'primary', 'aria-pressed': String(picked), onclick: () => on.pick(model) }, picked ? '★ Picked' : '☆ Pick'),
        el('button', { type: 'button', onclick: () => on.details(model) }, 'Details'),
        el('button', { type: 'button', class: 'icon', 'aria-label': 'Dismiss', onclick: () => on.dismiss() }, '×')));
  }

  // ----- districts sheet -----
  function openDistricts() {
    const world = on.world();
    const list = el('ul', { class: 'district-list' },
      el('li', {}, el('button', { type: 'button', onclick: () => go(null) }, el('strong', {}, 'Start plaza'), el('small', {}, 'where you came in'))),
      ...world.districts.map((d) => el('li', {}, el('button', { type: 'button', onclick: () => go(d) },
        el('strong', {}, d.title), el('small', {}, `${d.count} model${d.count === 1 ? '' : 's'}`)))));
    sheet.replaceChildren(el('div', { class: 'sheet-card' },
      el('div', { class: 'sheet-head' }, el('h2', {}, 'Go to'), el('button', { type: 'button', class: 'icon', 'aria-label': 'Close', onclick: closeDistricts }, '×')),
      el('div', { class: 'sheet-body' }, list)));
    sheet.hidden = false;
  }
  function closeDistricts() { sheet.hidden = true; }
  function go(district) { closeDistricts(); on.goto(district); }

  return {
    canvasHost,
    touch,
    say,
    showStick,
    showTarget,
    setWhere(title, sub = subtitle) { where.textContent = title; whereSub.textContent = sub; },
    setPickCount(n) { picksCount.textContent = String(n); },
    setSprint(on_) { sprint.setAttribute('aria-pressed', String(on_)); sprint.classList.toggle('active', on_); sprint.textContent = on_ ? 'Walk' : 'Run'; },
    // true while a sheet is open over the world, so walking should stop
    sheetOpen: () => !sheet.hidden,
    closeDistricts,
    hintText: coarse ? 'Left thumb walks · right thumb looks · tap a model to select it' : 'W A S D walk · Shift runs · drag to look · click a model',
    dispose() { clearTimeout(noteTimer); root.replaceChildren(); },
  };
}
