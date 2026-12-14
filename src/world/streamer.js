// Brings models in and out of the world as the visitor walks, so a pack of 200
// models never has to be in memory at once.
//
// Every model in the layout is in one of four states:
//   far      not loaded (the world shows a faint box of its true size instead)
//   loading  its file is being fetched
//   loaded   in the scene, standing on its cell
//   failed   its file could not be read (kept so the world does not keep retrying)
//
// The rules, in plain words:
//   - Models within LOAD meters (measured to the model's nearest edge) are wanted,
//     nearest first, a few at a time.
//   - Models beyond UNLOAD meters are let go (the gap between the two stops flicker).
//   - There is a budget for how many models, triangles and picture bytes may be held. When it is full,
//     a nearer model may replace a much farther one, but nothing right next to the visitor is ever dropped.

import * as THREE from 'three';

const KEEP_RADIUS = 6;        // never drop a model closer than this
const SWAP_MARGIN = 4;        // a newcomer must be this much nearer than the model it replaces

export const PHONE_BUDGET = { items: 60, tris: 260000, bytes: 150e6, load: 22, unload: 36, concurrent: 3, animate: 16 };
export const DESKTOP_BUDGET = { items: 110, tris: 600000, bytes: 320e6, load: 30, unload: 46, concurrent: 4, animate: 24 };

// `precompile(object)` (optional) is awaited before a new model is shown: it builds the model's shader
// programs ahead of time so the picture does not stall for a moment when the model appears.
export function createStreamer({ scene, world, textures, urlFor, budget, onState = () => {}, precompile = null }) {
  const slots = world.items.map((item) => ({
    item, state: 'far', holder: null, model: null, mixer: null, ticket: 0, dist: Infinity, weight: item.model.textureMax >= 4096 ? 2 : 1,
  }));
  let inflight = 0;               // weight of the loads in progress
  let disposed = false;
  const counts = { loads: 0, frees: 0 };      // running totals, for the tests and the debug panel
  let last = { x: world.spawn.x, z: world.spawn.z };

  const set = (slot, state) => { slot.state = state; onState(slot.item, state); };
  const loadedSlots = () => slots.filter((s) => s.state === 'loaded');

  // urlFor may give one address or a list (a game copy first, then the original); the first that loads wins.
  async function loadFirst(urls) {
    let failure;
    for (const url of [].concat(urls)) {
      try { return await textures.loadModel(url); } catch (error) { failure = error; }
    }
    throw failure;
  }

  // ----- one model in -----
  async function load(slot) {
    set(slot, 'loading');
    const ticket = ++slot.ticket;
    inflight += slot.weight;
    try {
      const model = await loadFirst(urlFor(slot.item.model));
      if (disposed || slot.ticket !== ticket) { textures.freeModel(model); return; }   // the visitor moved on meanwhile
      const holder = stand(slot, model);
      // Build the shaders first, but never wait long: a stuck compile must not keep a model out forever.
      if (precompile) await Promise.race([precompile(holder).catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
      if (disposed || slot.ticket !== ticket) { textures.freeModel(model); return; }
      show(slot, model, holder);
      set(slot, 'loaded');
    } catch (error) {
      if (!disposed && slot.ticket === ticket) { slot.error = String(error); set(slot, 'failed'); }
    } finally {
      inflight -= slot.weight;
    }
  }

  // Stand the model on its cell: centred over it, resting on the ground whatever its own origin was.
  // Returns the holder that carries it; it is not in the scene yet.
  function stand(slot, model) {
    const root = model.scene;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const centre = box.getCenter(new THREE.Vector3());
    root.position.set(-centre.x, -box.min.y, -centre.z);

    const holder = new THREE.Group();
    holder.position.set(slot.item.x, 0, slot.item.z);
    holder.add(root);
    return holder;
  }

  // Put a standing model into the scene.
  function show(slot, model, holder) {
    scene.add(holder);
    slot.holder = holder;
    slot.model = model;
    counts.loads++;
    if (model.animations.length) {            // characters with their own clips get a gentle idle
      const clip = model.animations.find((a) => /idle/i.test(a.name)) ?? model.animations[0];
      slot.mixer = new THREE.AnimationMixer(model.scene);
      slot.mixer.clipAction(clip).play();
    }
  }

  // ----- one model out -----
  function unload(slot) {
    slot.ticket++;                            // cancels a load still in flight
    if (slot.holder) {
      scene.remove(slot.holder);
      slot.mixer?.stopAllAction();
      slot.mixer?.uncacheRoot(slot.model.scene);
      textures.freeModel(slot.model);
      counts.frees++;
    }
    slot.holder = slot.model = slot.mixer = null;
    if (slot.state !== 'failed') set(slot, 'far');
  }

  // ----- the budget -----
  function held() {
    let items = 0;
    let tris = 0;
    for (const s of slots) if (s.state === 'loaded' || s.state === 'loading') { items++; tris += s.item.model.tris; }
    return { items, tris, bytes: textures.stats().bytes };
  }
  const fits = (slot) => {
    const h = held();
    return h.items < budget.items && h.tris + slot.item.model.tris <= budget.tris && h.bytes <= budget.bytes;
  };
  const farthestLoaded = (minDist) => loadedSlots().filter((s) => s.dist > minDist).sort((a, b) => b.dist - a.dist)[0];

  // Call this a few times a second with where the visitor stands.
  function update(x, z) {
    last = { x, z };
    for (const s of slots) s.dist = Math.hypot(s.item.x - x, s.item.z - z) - s.item.radius;

    for (const s of slots) {
      if ((s.state === 'loaded' || s.state === 'loading') && s.dist > budget.unload) unload(s);
    }

    // Already over (a model turned out heavier than its catalog entry suggested)? Let the farthest go.
    for (let guard = 0; guard < 8; guard++) {
      const h = held();
      if (h.items <= budget.items && h.tris <= budget.tris * 1.1 && h.bytes <= budget.bytes * 1.1) break;
      const victim = farthestLoaded(KEEP_RADIUS);
      if (!victim) break;
      unload(victim);
    }

    const wanted = slots.filter((s) => s.state === 'far' && s.dist <= budget.load).sort((a, b) => a.dist - b.dist);
    for (const s of wanted) {
      if (inflight >= budget.concurrent) break;
      if (!fits(s)) {
        const victim = farthestLoaded(s.dist + SWAP_MARGIN);
        if (!victim) break;                   // full of things nearer than this one: wait
        unload(victim);
        if (!fits(s)) break;
      }
      load(s);
    }
  }

  // Keep moving characters moving, but only the ones close enough to be seen well.
  function animate(dt) {
    for (const s of slots) if (s.mixer && s.dist <= budget.animate) s.mixer.update(dt);
  }

  function stats() {
    const h = held();
    const count = (state) => slots.filter((s) => s.state === state).length;
    return {
      total: slots.length, loaded: count('loaded'), loading: count('loading'), failed: count('failed'),
      tris: loadedSlots().reduce((n, s) => n + s.item.model.tris, 0), bytes: h.bytes, inflight, ...counts,
    };
  }

  // For tests and for jumping somewhere new: keep updating until nothing more is being fetched.
  async function settle(x = last.x, z = last.z, rounds = 60) {
    for (let i = 0; i < rounds; i++) {
      update(x, z);
      await new Promise((r) => setTimeout(r, 40));
      if (inflight === 0) { update(x, z); if (inflight === 0) return stats(); }
    }
    return stats();
  }

  function dispose() {
    disposed = true;
    for (const s of slots) unload(s);
  }

  return { update, animate, stats, settle, dispose, slots };
}
