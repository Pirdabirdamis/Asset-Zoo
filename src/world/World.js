// A pack as a place you can walk around: every model at its true size, in
// districts by category, loaded only when you get near it.
//
// This file puts the pieces together:
//   layout.js    where everything stands (from the catalog alone)
//   streamer.js  loads and frees models as you walk
//   textures.js  shares and shrinks the pictures so a phone can hold them
//   controls.js  thumbs / keyboard
//   hud.js       buttons and the card for what you are looking at
//
// It uses the app's one shared canvas (src/renderer.js) and gives everything back
// when you leave, so the browsing screens are as light as before.

import * as THREE from 'three';
import { getShared } from '../renderer.js';
import { gameUrl, loadGameCopy, modelUrl } from '../catalog.js';
import { picks } from '../picks.js';
import { openDetail } from '../ui/detail.js';
import { layoutPack } from './layout.js';
import { createTextureCache } from './textures.js';
import { createStreamer, DESKTOP_BUDGET, PHONE_BUDGET } from './streamer.js';
import { createControls } from './controls.js';
import { createHud } from './hud.js';

const COLORS = { ground: 0x141a22, floor: 0x1d2531, ghost: 0x6f8cab, picked: 0x7fd6b8, failed: 0xf0857d };
const TARGET_RANGE = 34;           // meters: how far away a model can be selected

let current = null;                // only one world exists at a time

// The scene and the camera are made once and reused by every visit. three.js keeps a
// see-through ("glass") picture for every scene-and-camera pair it has drawn with
// see-through models, and never frees it, so a fresh pair per visit would leave one more
// behind each time you walked in.
let stage = null;
function getStage() {
  stage ??= { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(65, 1, 0.1, 600) };
  return stage;
}

// A floating word-sign drawn on a canvas.
function makeSign(text, sub, { width = 14 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = 'rgba(14,17,22,0.84)';
  c.beginPath();
  c.roundRect(4, 4, 504, 120, 22);
  c.fill();
  c.strokeStyle = '#7fd6b8';
  c.lineWidth = 4;
  c.stroke();
  c.fillStyle = '#e8ecf2';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  let size = 60;
  c.font = `700 ${size}px system-ui, sans-serif`;
  while (c.measureText(text).width > 460 && size > 24) { size -= 4; c.font = `700 ${size}px system-ui, sans-serif`; }
  c.fillText(text, 256, sub ? 52 : 64);
  if (sub) {
    c.fillStyle = '#98a3b5';
    c.font = '500 30px system-ui, sans-serif';
    c.fillText(sub, 256, 100);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false, depthWrite: false, toneMapped: false }));
  sprite.scale.set(width, width / 4, 1);
  return sprite;
}

function disposeObject(root) {
  root.traverse((node) => {
    node.geometry?.dispose();
    const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
    for (const m of materials) { m.map?.dispose(); m.dispose(); }
    node.dispose?.();                       // InstancedMesh frees its own buffers
  });
}

// Go into the world of `pack` (a catalog pack with .models, each linked back with .pack).
// `focus` is an optional model to walk straight to. Throws if WebGL is not available.
export async function enterWorld(pack, { focus = null, onExit = () => {} } = {}) {
  if (current) current.exit();
  const shared = getShared();                   // throws without WebGL
  const { renderer } = shared;
  const root = document.getElementById('world');
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const budget = { ...(coarse ? PHONE_BUDGET : DESKTOP_BUDGET) };
  const world = layoutPack(pack);
  const game = await loadGameCopy(pack);          // the pack's lighter game copies, when it has them

  let finished = false;
  let tapped = null;                // a model chosen by tapping
  let dismissed = -1;               // a model whose card was closed
  let shownItem = null;
  const unsubscribers = [];

  // ----- the screen -----
  const hud = createHud(root, {
    pack,
    gameCopies: !!game,
    on: {
      world: () => world,
      leave: () => exit(),
      picks: () => document.getElementById('picks-button').click(),
      sprint: () => { controls.setSprint(!controls.sprinting()); hud.setSprint(controls.sprinting()); },
      goto: (district) => teleportTo(district),
      pick: (model) => picks.toggle(model),
      details: (model) => openDetail([model], 0, { inWorld: true }),
      dismiss: () => { dismissed = shownItem ? shownItem.index : -1; tapped = null; updateTarget(); },
    },
  });
  root.hidden = false;
  document.documentElement.classList.add('world-open');
  shared.attach(hud.canvasHost);

  // ----- the scene -----
  const { scene, camera } = getStage();
  scene.background = new THREE.Color(COLORS.ground);
  scene.fog = new THREE.Fog(COLORS.ground, budget.load * 0.4, budget.load * 2.2);   // hides models arriving
  scene.environment = shared.environment;
  scene.environmentIntensity = 0.9;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 0.7));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(30, 60, 20);
  scene.add(sun);

  // Ground, a faint grid (2 m squares, stronger every 10 m) and a floor under each district.
  const b = world.bounds;
  const span = Math.ceil(Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 20) * 20;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(span, span).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: COLORS.ground, roughness: 1, metalness: 0 }));
  ground.position.set(cx, -0.02, cz);
  const fine = new THREE.GridHelper(span, span / 2, 0x2b3442, 0x232b37);
  const coarseGrid = new THREE.GridHelper(span, span / 10, 0x3a4658, 0x3a4658);
  fine.position.set(cx, 0.005, cz);
  coarseGrid.position.set(cx, 0.008, cz);

  const floors = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: COLORS.floor, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), world.districts.length);
  const m4 = new THREE.Matrix4();
  world.districts.forEach((d, i) => {
    m4.compose(new THREE.Vector3((d.minX + d.maxX) / 2, 0.012, (d.minZ + d.maxZ) / 2), new THREE.Quaternion(), new THREE.Vector3(d.maxX - d.minX, 1, d.maxZ - d.minZ));
    floors.setMatrixAt(i, m4);
  });

  // Signs: one per district, and one at the start.
  const signs = new THREE.Group();
  for (const d of world.districts) {
    const sign = makeSign(d.title, `${d.count} model${d.count === 1 ? '' : 's'}`, { width: 8 });
    sign.position.set(d.sign.x, 6.5, d.sign.z);
    signs.add(sign);
  }
  const startSign = makeSign('Start', 'walk into the town', { width: 4.4 });      // off to the left, out of the way
  startSign.position.set(world.spawn.x - 3.4, 2.6, world.spawn.z - 5);
  signs.add(startSign);

  // A 1.7 m figure on the plaza, so size means something.
  const person = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.7 - 0.44, 6, 12), new THREE.MeshStandardMaterial({ color: COLORS.picked, roughness: 0.6 }));
  person.position.set(world.spawn.x + 2.8, 0.85, world.spawn.z - 4);
  const personSign = makeSign('1.7 m person', null, { width: 2.4 });
  personSign.position.set(person.position.x, 2.3, person.position.z);
  signs.add(personSign);

  // A faint box of true size for every model that is not loaded (picked ones in green).
  const ghosts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, depthWrite: false }), world.items.length);
  ghosts.frustumCulled = false;
  const ghostMatrix = world.items.map((it) => {
    const [sx, sy, sz] = it.model.size;
    return new THREE.Matrix4().compose(new THREE.Vector3(it.x, Math.max(sy, 0.05) / 2, it.z), new THREE.Quaternion(),
      new THREE.Vector3(Math.max(sx, 0.05), Math.max(sy, 0.05), Math.max(sz, 0.05)));
  });
  const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  const itemState = world.items.map(() => 'far');
  const tint = new THREE.Color();
  function paintGhost(it) {
    const state = itemState[it.index];
    ghosts.setMatrixAt(it.index, state === 'loaded' ? zeroMatrix : ghostMatrix[it.index]);
    ghosts.setColorAt(it.index, tint.set(picks.has(it.model) ? COLORS.picked : state === 'failed' ? COLORS.failed : COLORS.ghost));
    ghosts.instanceMatrix.needsUpdate = true;
    if (ghosts.instanceColor) ghosts.instanceColor.needsUpdate = true;
  }
  world.items.forEach(paintGhost);

  // Green outlines on picked models, loaded or not.
  const outline = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: COLORS.picked, fog: false }));
  outline.frustumCulled = false;
  const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }));
  frame.renderOrder = 10;
  frame.visible = false;
  frame.frustumCulled = false;

  scene.add(ground, fine, coarseGrid, floors, signs, person, ghosts, outline, frame);

  const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)).getAttribute('position');
  function paintOutlines() {
    const out = [];
    for (const it of world.items) {
      if (!picks.has(it.model)) continue;
      const [sx, sy, sz] = it.model.size;
      for (let i = 0; i < edges.count; i++) out.push(it.x + edges.getX(i) * sx, sy / 2 + edges.getY(i) * sy, it.z + edges.getZ(i) * sz);
    }
    outline.geometry.dispose();
    outline.geometry = new THREE.BufferGeometry();
    outline.geometry.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  }
  paintOutlines();

  // ----- models in and out -----
  const textures = createTextureCache({ anisotropy: coarse ? 2 : 4 });
  // Building a model's shaders before it appears only helps where the browser can do it in parallel;
  // elsewhere three.js would just print a warning for every model. (?debug&precompile=1 forces it, for tests.)
  const query = new URLSearchParams(location.search);
  const parallelCompile = renderer.getContext().getSupportedExtensions()?.includes('KHR_parallel_shader_compile')
    || (query.has('debug') && query.get('precompile') === '1');
  const streamer = createStreamer({
    scene, world, textures, budget,
    // the game copy first (lighter pictures), the original if that cannot be loaded
    urlFor: (model) => { const copy = game?.byFile.get(model.file); return copy ? [gameUrl(pack, copy), modelUrl(model)] : modelUrl(model); },
    precompile: parallelCompile ? (object) => renderer.compileAsync(object, camera, scene) : null,   // shaders ready before a model appears
    onState: (item, state) => { itemState[item.index] = state; paintGhost(item); },
  });

  // ----- walking -----
  const controls = createControls({
    element: hud.touch,
    camera,
    bounds: world.bounds,
    spawn: world.spawn,
    isBlocked: () => hud.sheetOpen() || !document.getElementById('detail').hidden || !document.getElementById('picks-panel').hidden,
    onTap: (x, y) => tap(x, y),
    onStick: (info) => hud.showStick(info),
  });

  function teleportTo(district) {
    const spot = district ? district.stand : { ...world.spawn };
    controls.teleport({ x: spot.x, z: spot.z, yaw: spot.yaw ?? 0 });
    streamer.update(controls.state.x, controls.state.z);
  }

  // A spot beside a model, not inside another one, looking at it.
  function standFor(item) {
    const clear = (x, z) => world.items.every((o) => o === item
      || Math.abs(x - o.x) > o.model.size[0] / 2 + 0.4 || Math.abs(z - o.z) > o.model.size[2] / 2 + 0.4);
    const dirs = [[0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0], [1, -1], [-1, -1], [0, -1]];
    const b2 = world.bounds;
    for (let d = item.radius + 3; d <= item.radius + 16; d += 2.5) {
      for (const [dx, dz] of dirs) {
        const len = Math.hypot(dx, dz);
        const x = item.x + (dx / len) * d;
        const z = item.z + (dz / len) * d;
        if (x < b2.minX || x > b2.maxX || z < b2.minZ || z > b2.maxZ || !clear(x, z)) continue;
        return { x, z, yaw: Math.atan2(-(item.x - x), -(item.z - z)) };
      }
    }
    return { x: item.x, z: item.z + item.radius + 3, yaw: 0 };
  }

  function walkToModel(model) {
    const item = world.items.find((it) => it.model.file === model.file);
    if (!item) return;
    controls.teleport(standFor(item));
    streamer.update(controls.state.x, controls.state.z);
    tapped = item;
    dismissed = -1;
    updateTarget();
  }

  // ----- what you are looking at -----
  const raycaster = new THREE.Raycaster();
  const boxes = world.items.map((it) => {
    const [sx, sy, sz] = it.model.size;
    const h = [Math.max(sx, 0.1) / 2 + 0.1, Math.max(sy, 0.1) / 2 + 0.1, Math.max(sz, 0.1) / 2 + 0.1];
    return new THREE.Box3(new THREE.Vector3(it.x - h[0], 0, it.z - h[2]), new THREE.Vector3(it.x + h[0], h[1] * 2, it.z + h[2]));
  });
  const hitPoint = new THREE.Vector3();

  // The nearest model whose box the ray through (ndcX, ndcY) crosses.
  function pickAt(ndcX, ndcY) {
    camera.updateMatrixWorld();
    raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera);
    let best = null;
    let bestDistance = TARGET_RANGE;
    for (let i = 0; i < boxes.length; i++) {
      if (!raycaster.ray.intersectBox(boxes[i], hitPoint)) continue;
      const d = hitPoint.distanceTo(camera.position);
      if (d < bestDistance) { best = world.items[i]; bestDistance = d; }
    }
    return best;
  }

  function tap(clientX, clientY) {
    const rect = hud.canvasHost.getBoundingClientRect();
    const item = pickAt(((clientX - rect.left) / rect.width) * 2 - 1, -(((clientY - rect.top) / rect.height) * 2 - 1));
    if (item) { tapped = item; dismissed = -1; }
    else { tapped = null; dismissed = shownItem ? shownItem.index : -1; }
    updateTarget();
  }

  function updateTarget() {
    if (tapped && Math.hypot(tapped.x - controls.state.x, tapped.z - controls.state.z) - tapped.radius > 45) tapped = null;
    const candidate = tapped ?? pickAt(0, 0);            // a tapped model stays chosen; otherwise whatever is in the middle
    if (candidate?.index !== dismissed) dismissed = -1;  // looked at something else: forget the closed card
    const item = candidate && candidate.index !== dismissed ? candidate : null;
    shownItem = item;
    hud.showTarget(item?.model ?? null, item ? picks.has(item.model) : false, !!item && !!game?.byFile.has(item.model.file));
    if (item) {
      const [sx, sy, sz] = item.model.size;
      frame.position.set(item.x, Math.max(sy, 0.05) / 2, item.z);
      frame.scale.set(Math.max(sx, 0.05) + 0.1, Math.max(sy, 0.05) + 0.1, Math.max(sz, 0.05) + 0.1);
    }
    frame.visible = !!item;
  }

  function whereAmI() {
    const { x, z } = controls.state;
    let nearest = null;
    let nearestDistance = Infinity;
    for (const d of world.districts) {
      const dx = Math.max(d.minX - x, 0, x - d.maxX);
      const dz = Math.max(d.minZ - z, 0, z - d.maxZ);
      const dist = Math.hypot(dx, dz);
      if (dist < nearestDistance) { nearest = d; nearestDistance = dist; }
    }
    if (nearest && nearestDistance === 0) return nearest.title;
    if (z > world.districts.reduce((m, d) => Math.max(m, d.maxZ), -Infinity) + 5) return 'Start plaza';
    return nearest && nearestDistance < 14 ? `Near ${nearest.title}` : 'Between districts';
  }

  // ----- keeping the picture the right shape -----
  function fit() {
    const w = root.clientWidth;
    const h = root.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // A tall phone screen still gets a wide view.
    camera.fov = camera.aspect >= 1 ? 65 : Math.min(100, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(85) / 2) / camera.aspect)));
    camera.updateProjectionMatrix();
  }
  const resizer = new ResizeObserver(fit);
  resizer.observe(root);
  fit();

  // ----- the loop -----
  const timer = new THREE.Timer();          // Clock is deprecated in three.js r183
  timer.connect(document);                  // pauses while the tab is hidden
  let sinceStream = 1;
  let sinceTarget = 1;
  let sinceWhere = 1;
  let lastWhere = '';
  let lastNote = '';
  const hintUntil = focus ? 0 : performance.now() + 7000;     // how-to-walk hint, shown at first
  const frames = { count: 0, since: performance.now(), fps: 0, paused: false };

  function tick() {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.1);
    controls.update(dt);
    streamer.animate(dt);

    sinceStream += dt;
    sinceTarget += dt;
    sinceWhere += dt;
    if (sinceStream > 0.25) {
      sinceStream = 0;
      streamer.update(controls.state.x, controls.state.z);
      const s = streamer.stats();
      const note = s.failed >= 3 && s.loaded === 0 && s.inflight === 0
        ? 'The model files are not on this page, so only the layout shows. Open the zoo from the repo to see the models.'
        : s.inflight > 0 ? 'Loading models nearby...'
          : performance.now() < hintUntil ? hud.hintText : '';
      if (note !== lastNote) { lastNote = note; hud.say(note); }
    }
    if (sinceTarget > 0.12) { sinceTarget = 0; updateTarget(); }
    if (sinceWhere > 0.3) {
      sinceWhere = 0;
      const where = whereAmI();
      if (where !== lastWhere) { lastWhere = where; hud.setWhere(where); }
    }

    if (!frames.paused) renderer.render(scene, camera);
    frames.count++;
    const now = performance.now();
    if (now - frames.since > 1000) { frames.fps = Math.round((frames.count * 1000) / (now - frames.since)); frames.count = 0; frames.since = now; }
  }
  renderer.setAnimationLoop(tick);

  // ----- picks, keys -----
  hud.setPickCount(picks.count());
  unsubscribers.push(picks.subscribe(() => {
    hud.setPickCount(picks.count());
    world.items.forEach(paintGhost);
    paintOutlines();
    updateTarget();
  }));
  const onKey = (e) => { if (e.key === 'Escape' && !hud.sheetOpen() && document.getElementById('detail').hidden && document.getElementById('picks-panel').hidden) exit(); };
  window.addEventListener('keydown', onKey);

  // ----- leaving: give everything back -----
  function exit() {
    if (finished) return;
    finished = true;
    renderer.setAnimationLoop(null);
    resizer.disconnect();
    timer.dispose();
    window.removeEventListener('keydown', onKey);
    for (const off of unsubscribers) off();
    controls.dispose();
    streamer.dispose();
    textures.dispose();
    disposeObject(scene);
    scene.clear();
    scene.environment = null;
    scene.background = null;
    scene.fog = null;                 // the shared studio light belongs to the app, not to this world
    hud.dispose();
    shared.detach();
    root.hidden = true;
    document.documentElement.classList.remove('world-open');
    if (current === handle) current = null;
    delete window.__zooWorld;
    onExit();
  }

  const handle = { exit, focus: walkToModel, pack };
  current = handle;

  // Start: at the plaza, or beside the model we were asked to go to.
  controls.teleport({ ...world.spawn });
  streamer.update(controls.state.x, controls.state.z);
  if (focus) walkToModel(focus);
  updateTarget();

  if (query.has('debug')) {
    window.__zooWorld = {
      world, game, streamer, textures, controls, camera, scene, renderer, hud, picks, budget,
      fps: () => frames.fps,
      pauseDrawing: (on) => { frames.paused = on; },          // tests: skip the slow software drawing
      drawOnce: () => renderer.render(scene, camera),
      target: () => shownItem,
      pickAt, teleportTo, walkToModel, updateTarget, tap, standFor, exit,
    };
  }
  return handle;
}

// For the page: is a world open?
export const worldIsOpen = () => current !== null;
