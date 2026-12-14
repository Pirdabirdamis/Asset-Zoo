// Walking around: first-person, touch first.
//
// Phone / iPad:  put a thumb on the LEFT half of the screen and drag: a floating
//                joystick appears where you touched. Drag on the RIGHT half to look.
//                A quick tap (anywhere) selects what is under the finger.
// Keyboard:      W A S D or the arrow keys to walk, Shift to run, drag with the mouse to look.
//
// No collision: the zoo is for looking at things, so you can walk through them.
// The same hand-feel as Dreamers (src/shared/Player.js there), cut down to what is needed here.

const WALK = 3.2;                 // meters per second
const RUN = 8;                    // the towns are 100+ m across, so running matters
const EYE = 1.6;                  // meters
const STICK_RADIUS = 56;          // pixels of drag for full speed
const DEAD_ZONE = 0.14;
const LOOK_TOUCH = 0.0042;        // radians per pixel
const LOOK_MOUSE = 0.0030;
const TAP_MOVE = 10;              // pixels a finger may drift and still count as a tap
const TAP_TIME = 380;             // milliseconds

export function createControls({ element, camera, bounds, spawn, isBlocked = () => false, onTap = () => {}, onStick = () => {} }) {
  const state = { x: spawn.x, z: spawn.z, yaw: spawn.yaw ?? 0, pitch: 0 };
  let sprintLatched = false;                  // the on-screen Sprint button
  const keys = new Set();
  const pointers = new Map();                 // id -> { role, sx, sy, x, y, t0, moved }
  let stick = { forward: 0, strafe: 0 };
  camera.rotation.order = 'YXZ';

  // ----- touches and the mouse -----
  function down(e) {
    if (isBlocked()) return;
    const touch = e.pointerType === 'touch';
    let role = 'look';
    if (touch && e.clientX < window.innerWidth / 2) {
      role = [...pointers.values()].some((p) => p.role === 'move') ? 'look' : 'move';
    }
    pointers.set(e.pointerId, { role, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), moved: false, touch });
    element.setPointerCapture?.(e.pointerId);
    if (role === 'move') onStick({ baseX: e.clientX, baseY: e.clientY, knobX: e.clientX, knobY: e.clientY });
    e.preventDefault();
  }

  function move(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (Math.hypot(p.x - p.sx, p.y - p.sy) > TAP_MOVE) p.moved = true;

    if (p.role === 'look') {
      const k = p.touch ? LOOK_TOUCH : LOOK_MOUSE;
      state.yaw -= dx * k;
      state.pitch = Math.max(-1.35, Math.min(1.35, state.pitch - dy * k));
    } else {
      let sx = (p.x - p.sx) / STICK_RADIUS;
      let sy = (p.y - p.sy) / STICK_RADIUS;
      const len = Math.hypot(sx, sy);
      if (len > 1) { sx /= len; sy /= len; }           // now at most full length
      stick = Math.min(1, len) >= DEAD_ZONE ? { forward: -sy, strafe: sx } : { forward: 0, strafe: 0 };
      onStick({ baseX: p.sx, baseY: p.sy, knobX: p.sx + sx * STICK_RADIUS, knobY: p.sy + sy * STICK_RADIUS });
    }
    e.preventDefault();
  }

  function up(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    if (p.role === 'move') { stick = { forward: 0, strafe: 0 }; onStick(null); }
    const quick = performance.now() - p.t0 < TAP_TIME;
    if (e.type === 'pointerup' && !p.moved && quick) onTap(p.x, p.y);
  }

  element.addEventListener('pointerdown', down);
  element.addEventListener('pointermove', move);
  element.addEventListener('pointerup', up);
  element.addEventListener('pointercancel', up);
  element.addEventListener('contextmenu', (e) => e.preventDefault());

  // ----- keyboard -----
  const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '');
  const keyDown = (e) => {
    if (typing(e) || isBlocked()) return;
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
      keys.add(k);
      if (k.startsWith('arrow')) e.preventDefault();
    }
  };
  const keyUp = (e) => keys.delete(e.key.toLowerCase());
  const clearKeys = () => keys.clear();
  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', clearKeys);

  // ----- each frame -----
  function update(dt) {
    let forward = 0;
    let strafe = 0;
    if (!isBlocked()) {
      forward = stick.forward + (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
      strafe = stick.strafe + (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    }
    const len = Math.hypot(forward, strafe);
    if (len > 1) { forward /= len; strafe /= len; }
    const speed = (sprintLatched || keys.has('shift')) ? RUN : WALK;
    const sin = Math.sin(state.yaw);
    const cos = Math.cos(state.yaw);
    // "forward" is -z at yaw 0, "right" is +x
    state.x += (-sin * forward + cos * strafe) * speed * dt;
    state.z += (-cos * forward - sin * strafe) * speed * dt;
    state.x = Math.max(bounds.minX, Math.min(bounds.maxX, state.x));
    state.z = Math.max(bounds.minZ, Math.min(bounds.maxZ, state.z));
    apply();
  }

  function apply() {
    camera.position.set(state.x, EYE, state.z);
    camera.rotation.set(state.pitch, state.yaw, 0);
  }

  // Jump somewhere (keeps inside the walkable area).
  function teleport({ x, z, yaw = state.yaw, pitch = 0 }) {
    state.x = Math.max(bounds.minX, Math.min(bounds.maxX, x));
    state.z = Math.max(bounds.minZ, Math.min(bounds.maxZ, z));
    state.yaw = yaw;
    state.pitch = pitch;
    apply();
  }

  function dispose() {
    element.removeEventListener('pointerdown', down);
    element.removeEventListener('pointermove', move);
    element.removeEventListener('pointerup', up);
    element.removeEventListener('pointercancel', up);
    window.removeEventListener('keydown', keyDown);
    window.removeEventListener('keyup', keyUp);
    window.removeEventListener('blur', clearKeys);
    pointers.clear();
    onStick(null);
  }

  apply();
  return {
    state, update, teleport, dispose,
    setSprint: (on) => { sprintLatched = on; },
    sprinting: () => sprintLatched,
    EYE,
  };
}
