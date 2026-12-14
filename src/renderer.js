// The ONE renderer and ONE canvas for the whole Asset Zoo (RULES.md).
//
// Two screens draw 3D: the single-model viewer (inside the details sheet) and the
// walkable pack world. They never run at the same time, so they take turns using
// this canvas. Whoever is about to draw calls attach() with the element that should
// hold the canvas; the other one's scene is simply not drawn.
//
// Made on first use, so browsing the catalog never downloads three.js.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

let shared = null;

// Throws if the browser cannot make a WebGL context. Callers show a friendly message.
export function getShared() {
  if (shared) return shared;

  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  // Soft studio light for everything that is shiny. Kept for the life of the page: it is small.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  shared = {
    canvas,
    renderer,
    environment,
    // Put the canvas inside `container` (moving it if it was somewhere else).
    attach(container) {
      if (canvas.parentElement !== container) container.prepend(canvas);
    },
    detach() {
      canvas.remove();
    },
  };
  return shared;
}
