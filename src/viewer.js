// The 3D view of one model, at true size, next to a 1.7 m person and a 1 m grid.
//
// This file is only downloaded when someone taps "View in 3D", so browsing the
// catalog never needs three.js. There is ONE renderer and ONE canvas for the
// whole app (RULES.md): src/renderer.js owns them, and the walkable world takes
// turns using them. Only one model is loaded at a time, and it is freed before
// the next, so phone memory stays low.
//
// Controls are three.js's own OrbitControls (tested, and they work with touch):
// one finger turns the view, two fingers pinch to zoom and drag to move.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getShared } from './renderer.js';

const PERSON_HEIGHT = 1.7;   // meters

// Free a model's graphics memory and decoded pictures.
function free(root) {
  root.traverse((node) => {
    if (node.geometry) node.geometry.dispose();
    const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value && value.isTexture) {
          value.image?.close?.();
          value.dispose();
        }
      }
      material.dispose();
    }
    if (node.skeleton) node.skeleton.dispose();
  });
}

export function createViewer(container) {
  const { canvas, renderer, environment, attach } = getShared();
  attach(container);

  const scene = new THREE.Scene();
  scene.environment = environment;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.5));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(3, 6, 4);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 10000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false;                  // draw only when the view changes, to save battery
  const render = () => renderer.render(scene, camera);
  controls.addEventListener('change', render);

  // The canvas is shared with the walkable world. While the world has it, the viewer must
  // not listen to touches on it, so the controls are only connected while the viewer is in use.
  let connected = true;
  const connect = () => { if (!connected) { controls.connect(canvas); connected = true; } };
  const disconnect = () => { if (connected) { controls.disconnect(); connected = false; } };

  const loader = new GLTFLoader();
  let model = null;
  let extras = [];            // the grid and the person
  let ticket = 0;             // so a slow load can't replace a newer choice

  function resize() {
    if (canvas.parentElement !== container) return;      // the world has the canvas right now
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  }
  new ResizeObserver(resize).observe(container);

  // Remove the current model, the grid and the person, and give back their memory.
  // Also lets go of the canvas's touches, so the world can have them.
  function clear() {
    ticket++;
    if (model) { scene.remove(model); free(model); model = null; }
    for (const e of extras) { scene.remove(e); free(e); }
    extras = [];
    disconnect();
    if (canvas.parentElement === container) render();
  }

  // Show a model. Resolves with a few facts, or throws if it cannot be loaded.
  async function show(url) {
    clear();
    const mine = ticket;
    attach(container);                 // take the canvas back if the world had it
    connect();
    const gltf = await loader.loadAsync(url);
    if (mine !== ticket) { free(gltf.scene); return null; }   // someone chose something else meanwhile

    model = gltf.scene;
    scene.add(model);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const longest = Math.max(size.x, size.y, size.z);

    // A grid of 1 m squares on the model's lowest point, big enough to stand around it.
    const span = Math.min(200, Math.max(6, Math.ceil((longest * 2.2) / 2) * 2));
    const grid = new THREE.GridHelper(span, span, 0x6b7a8f, 0x3a4658);
    grid.position.set(center.x, box.min.y, center.z);
    grid.material.transparent = true;
    grid.material.opacity = 0.55;

    // A plain 1.7 m figure, so the size means something.
    const person = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.22, PERSON_HEIGHT - 0.44, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0x7fd6b8, roughness: 0.6 }),
    );
    person.position.set(box.min.x - 0.9 - longest * 0.05, box.min.y + PERSON_HEIGHT / 2, center.z);

    extras = [grid, person];
    scene.add(grid, person);

    // Frame the model and the person together.
    const both = new THREE.Box3().setFromObject(model).union(new THREE.Box3().setFromObject(person));
    const sphere = both.getBoundingSphere(new THREE.Sphere());
    const distance = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.05;
    camera.position.copy(sphere.center).addScaledVector(new THREE.Vector3(1, 0.55, 1.3).normalize(), distance);
    camera.near = Math.max(distance / 300, 0.005);
    camera.far = distance * 40;
    camera.updateProjectionMatrix();
    controls.target.copy(sphere.center);
    controls.minDistance = Math.max(sphere.radius * 0.15, 0.05);
    controls.maxDistance = distance * 6;
    controls.update();
    resize();
    return { size: size.toArray() };
  }

  return { show, clear, resize, info: renderer.info, canvas };
}
