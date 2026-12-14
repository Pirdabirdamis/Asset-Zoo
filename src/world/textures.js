// Loading models for the world without running out of phone memory.
//
// Two problems this file solves:
//
//  1. SHARED PICTURES. Many packs ("trim sheet" kits such as the Medieval Village)
//     have hundreds of models that all point at the same few big pictures. A plain
//     GLTFLoader loads and keeps its own copy for EVERY model. Here the first model
//     loads the picture, every later model reuses that same texture, and the picture is
//     freed only when no loaded model needs it any more.
//
//  2. BIG PICTURES. Some packs ship 2048 or 4096 px pictures inside each model. A
//     phone cannot hold dozens of those, and at walking distance the detail is
//     wasted. Every picture is shrunk before it goes to the graphics card:
//     shared files to SHARED_CAP px, pictures packed inside a model to PRIVATE_CAP px.
//     (The real files on disk are never touched.)
//
// The plug-in below uses GLTFLoader's own extension hook, so nothing else about
// loading changes.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const SHARED_CAP = 1024;          // longest side, for pictures that live in their own file
const PRIVATE_CAP = 512;          // longest side, for pictures packed inside a model file
const FREE_DELAY = 4000;          // ms to keep an unused shared picture, in case the visitor walks back

// What a picture costs on the graphics card, with its mip levels (about a third more).
const textureBytes = (w, h) => Math.round(w * h * 4 * (4 / 3));

// Shrink a loaded texture's picture so its longest side is at most `cap`. Returns the bytes it will use.
function shrink(texture, cap) {
  const image = texture.image;
  const w = image?.width;
  const h = image?.height;
  if (!w || !h) return 0;
  const scale = Math.min(1, cap / Math.max(w, h));
  if (scale >= 1) return textureBytes(w, h);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close?.();                         // free the full-size decoded picture right away
  texture.image = canvas;
  texture.needsUpdate = true;
  return textureBytes(canvas.width, canvas.height);
}

export function createTextureCache({ anisotropy = 4 } = {}) {
  const entries = new Map();               // key -> { promise, texture, bytes, refs, timer }
  let privateBytes = 0;                    // pictures packed inside currently loaded models

  function drop(key) {
    const entry = entries.get(key);
    if (!entry) return;
    clearTimeout(entry.timer);
    entries.delete(key);
    entry.promise.then((texture) => {
      if (!texture) return;
      texture.image?.close?.();
      texture.dispose();
    });
  }

  function release(key) {
    const entry = entries.get(key);
    if (!entry) return;
    entry.refs--;
    if (entry.refs <= 0) entry.timer = setTimeout(() => drop(key), FREE_DELAY);
  }

  // The GLTFLoader plug-in for ONE model load. `keys` collects the shared pictures it used,
  // so they can be released again when the model goes.
  function pluginFor(parser, keys, privates) {
    return {
      name: 'ZOO_shared_textures',
      loadTexture(index) {
        const def = parser.json.textures[index];
        const source = parser.json.images?.[def.source];
        const uri = source?.uri;
        const own = () => parser.loadTexture(index);       // the loader's normal way, no recursion

        // A picture packed inside the model (or a data: URI): not shareable, only shrunk.
        if (!uri || uri.startsWith('data:')) {
          return own().then((texture) => {
            if (texture) privates.bytes += shrink(texture, PRIVATE_CAP);
            return texture;
          });
        }

        const url = THREE.LoaderUtils.resolveURL(uri, parser.options.path);
        const sampler = JSON.stringify(parser.json.samplers?.[def.sampler] ?? {});
        const key = `${url}|${sampler}`;

        let entry = entries.get(key);
        if (entry) clearTimeout(entry.timer);
        if (!entry) {
          entry = { refs: 0, bytes: 0, timer: 0, texture: null };
          entry.promise = own().then((texture) => {
            if (texture) {
              entry.bytes = shrink(texture, SHARED_CAP);
              texture.anisotropy = anisotropy;
              texture.userData.zooKey = key;
            }
            entry.texture = texture;
            return texture;
          });
          entries.set(key, entry);
        }
        if (!keys.has(key)) { keys.add(key); entry.refs++; }
        return entry.promise;
      },
    };
  }

  // Load one model file. Resolves { scene, animations, keys, privateBytes }; rejects if it cannot be read.
  async function loadModel(url) {
    const keys = new Set();
    const privates = { bytes: 0 };
    const loader = new GLTFLoader();
    loader.register((parser) => pluginFor(parser, keys, privates));
    try {
      const gltf = await loader.loadAsync(url);
      privateBytes += privates.bytes;
      return { scene: gltf.scene, animations: gltf.animations, keys, privateBytes: privates.bytes };
    } catch (error) {
      for (const key of keys) release(key);
      throw error;
    }
  }

  // Give back everything a loaded model used: its shapes, materials and pictures.
  // Shared pictures are only freed when nobody else is using them.
  function freeModel(model) {
    const { scene, keys } = model;
    scene.traverse((node) => {
      node.dispose?.();                         // per-object renderer state (instanced buffers and the like)
      node.geometry?.dispose();
      const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
      for (const material of materials) {
        for (const value of Object.values(material)) {
          if (!value?.isTexture) continue;
          const key = value.userData.zooKey;
          const entry = key && entries.get(key);
          if (entry && value === entry.texture) continue;       // the shared original: released below
          if (!key) value.image?.close?.();                     // a private picture; a clone of a shared one shares its picture
          value.dispose();
        }
        material.dispose();
      }
      node.skeleton?.dispose();
    });
    for (const key of keys) release(key);
    privateBytes = Math.max(0, privateBytes - model.privateBytes);
  }

  return {
    loadModel,
    freeModel,
    // What is held right now, for the budget and for the tests.
    stats() {
      let shared = 0;
      let bytes = privateBytes;
      for (const entry of entries.values()) { shared++; bytes += entry.bytes; }
      return { shared, bytes };
    },
    // Free every shared picture at once (leaving the world).
    dispose() {
      for (const key of [...entries.keys()]) drop(key);
      privateBytes = 0;
    },
  };
}
