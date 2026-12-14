// The browser half of the catalog builder (scripts/build_catalog.mjs serves this
// file to headless Chromium; it is not part of the zoo app).
//
// For each model it loads the file, measures it, draws a thumbnail, and frees
// everything before the next one. window.runBatch(items, pixels) does a group of
// models and returns facts plus a webp picture for each.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Free what a loaded model used on the graphics card and in memory.
function free(root) {
  root.traverse((node) => {
    if (node.geometry) node.geometry.dispose();
    const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value && value.isTexture) {
          value.image?.close?.();   // ImageBitmap: gives the decoded picture back to the browser
          value.dispose();
        }
      }
      material.dispose();
    }
    if (node.skeleton) node.skeleton.dispose();
  });
}

// Facts about a loaded model.
function measure(gltf, box) {
  const size = box.getSize(new THREE.Vector3());
  let tris = 0;
  let verts = 0;
  let meshes = 0;
  let skinned = false;
  let bones = 0;
  const materials = new Set();
  const images = new Map();   // one entry per distinct picture
  gltf.scene.traverse((node) => {
    if (!node.isMesh) return;
    meshes++;
    const g = node.geometry;
    tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    verts += g.attributes.position.count;
    if (node.isSkinnedMesh) {
      skinned = true;
      bones = Math.max(bones, node.skeleton.bones.length);
    }
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value && value.isTexture && value.image) images.set(value.image, [value.image.width || 0, value.image.height || 0]);
      }
    }
  });
  const picture = [...images.values()];
  return {
    size: size.toArray().map((v) => +v.toFixed(3)),
    lowest: +box.min.y.toFixed(3),
    tris: Math.round(tris),
    verts,
    meshes,
    materials: materials.size,
    textures: picture.length,
    textureMax: picture.reduce((m, [w, h]) => Math.max(m, w, h), 0),
    clips: gltf.animations.map((clip) => clip.name),
    skinned,
    bones,
  };
}

window.runBatch = async function runBatch(items, pixels) {
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(pixels, pixels, false);
  renderer.setClearColor(0x000000, 0);          // transparent, so the page decides the background

  // Even, neutral lighting with a soft room reflection, so every kind of material reads well.
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.5));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(3, 6, 4);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 10000);
  const loader = new GLTFLoader();
  const results = [];

  for (const item of items) {
    try {
      const gltf = await loader.loadAsync(item.url);
      const root = gltf.scene;
      scene.add(root);
      root.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(root, true);   // true = from the vertices, not the bounds a file declares (a few files declare wrong ones)
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      const facts = measure(gltf, box);

      // A three-quarter view from slightly above, far enough back to fit the whole model.
      const distance = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.05;
      camera.position.copy(sphere.center).addScaledVector(new THREE.Vector3(1, 0.65, 1.25).normalize(), distance);
      camera.near = Math.max(distance / 200, 0.001);
      camera.far = distance * 20;
      camera.updateProjectionMatrix();
      camera.lookAt(sphere.center);

      renderer.render(scene, camera);
      facts.thumb = canvas.toDataURL('image/webp', 0.82);
      results.push({ key: item.key, ok: true, facts });

      scene.remove(root);
      free(root);
    } catch (error) {
      results.push({ key: item.key, ok: false, error: String(error).slice(0, 200) });
    }
  }

  renderer.dispose();
  renderer.forceContextLoss();
  return results;
};

window.catalogReady = true;
