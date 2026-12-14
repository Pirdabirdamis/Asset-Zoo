#!/usr/bin/env node
// Makes GAME COPIES of every model in one or more packs. The pack files in packs/ are never touched.
//
//   node scripts/make_game_copy.mjs <pack id> [<pack id> ...] [--max 1024] [--out game] [--force] [--vertical-only]
//
// --vertical-only keeps the maker's sideways origin and only puts the lowest point on the floor.
// Pack ids are the ones in catalog/index.json (for example quaternius--medieval-village-megakit-standard).
// Needs `npm install` inside scripts/ once (gltf-transform and sharp; dev-only, the zoo app uses no npm).
//
// What a game copy is (the reasons are in docs/HANDOFF.md):
//   1. PICTURES SHRUNK. Every texture is capped to --max pixels on its longest side (default 1024), because a phone
//      holds pictures in memory at 4 bytes a pixel and the packs ship 2048 and 4096 px ones. Pictures smaller than
//      the cap are left exactly as they are. The same source picture is shrunk once, so models that share a picture
//      still share ONE file afterwards.
//   2. PIVOT ON THE FLOOR. The origin is moved to the ground point under the model's lowest part: lowest point at
//      y = 0, and x/z at the middle of the model's footprint at its base. (A tree's origin ends up at its roots, a
//      wall's at the middle of its bottom edge.) Where the maker's own origin ended up is written in the manifest
//      (`pivot.makerOrigin`), so a hanging banner, a window shutter or a wall joint can still be snapped by it.
//   3. ONE FILE PER MODEL. A single .glb, with its pictures as shared files in textures/ (not packed inside), so a
//      loader can load each picture once. Anything not changed is not changed: triangles, materials, names, animations.
//   4. manifest.json describes every model: size, triangles, category, the pivot change, the pictures it uses.
//
// Output: <out>/<pack id>/<Model>.glb, <out>/<pack id>/textures/*.png, <out>/<pack id>/manifest.json
// It also marks the pack in catalog/index.json (`game`), which is how the zoo knows to use the copies.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Format, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune } from '@gltf-transform/functions';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------- command line ----------
const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : fallback; };
const has = (name) => { const i = args.indexOf(name); if (i >= 0) args.splice(i, 1); return i >= 0; };
const MAX = Number(flag('--max', 1024));
const OUT = path.resolve(ROOT, flag('--out', 'game'));
const LIMIT = Number(flag('--limit', 0));            // for trying it out on the first few models
const FORCE = has('--force');
const VERTICAL_ONLY = has('--vertical-only');
const packIds = args;
if (!packIds.length || !(MAX >= 64)) {
  console.error('usage: node scripts/make_game_copy.mjs <pack id> [<pack id> ...] [--max 1024] [--out game] [--force] [--vertical-only]');
  process.exit(1);
}

// How far off the floor (or the middle) the origin may be before it is moved. Smaller than this is left alone.
const TOLERANCE_Y = 0.02;
const toleranceXZ = (footprint) => Math.max(0.05, footprint * 0.05);          // 5 cm, or 5% of a big model's base
// The "base" of a model is everything within this height of its lowest point (a few percent of its height, at least 5 cm).
const baseBand = (height) => Math.max(0.05, height * 0.08);

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const quiet = new Logger(Logger.Verbosity.WARN);       // gltf-transform otherwise prints a line for every prune
const sha1 = (bytes) => crypto.createHash('sha1').update(bytes).digest('hex');
const round = (v, n = 4) => Number(v.toFixed(n));

// ---------- looking at a model ----------

// A model's real size, from its vertices after any pivot change. (Some makers' files declare wrong bounds in their
// accessors, and three.js trusts those: Fern_1 and Plant_1_Big in Stylized Nature claim to be 3 times too big.)
function measuredSize(scene) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  eachVertex(scene, (x, y, z) => { const p = [x, y, z]; for (let i = 0; i < 3; i++) { if (p[i] < lo[i]) lo[i] = p[i]; if (p[i] > hi[i]) hi[i] = p[i]; } });
  return [0, 1, 2].map((i) => round(hi[i] - lo[i], 3));
}

// Calls fn(x, y, z) for every vertex of every mesh, in world space (the model's rest pose).
function eachVertex(scene, fn) {
  const v = [0, 0, 0];
  scene.traverse((node) => {
    const mesh = node.getMesh();
    if (!mesh) return;
    const m = node.getWorldMatrix();                // column-major 4x4
    for (const prim of mesh.listPrimitives()) {
      const position = prim.getAttribute('POSITION');
      if (!position) continue;
      for (let i = 0; i < position.getCount(); i++) {
        position.getElement(i, v);
        fn(m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]);
      }
    }
  });
}

function triangleCount(doc) {
  let n = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue;           // triangles only
      n += (prim.getIndices() ?? prim.getAttribute('POSITION')).getCount() / 3;
    }
  }
  return Math.round(n);
}

// ---------- 1. pictures ----------
const shrunk = new Map();                           // source picture bytes (hash) -> what to write instead

async function shrinkTexture(texture) {
  const bytes = texture.getImage();
  if (!bytes) return;
  const key = sha1(bytes);
  if (!shrunk.has(key)) {
    const meta = await sharp(bytes).metadata();
    const longest = Math.max(meta.width, meta.height);
    let out = bytes;
    let width = meta.width;
    let height = meta.height;
    if (longest > MAX) {                            // only pictures larger than the cap are touched
      let img = sharp(bytes).resize({ width: MAX, height: MAX, fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' });
      img = texture.getMimeType() === 'image/jpeg' ? img.jpeg({ quality: 92, mozjpeg: true }) : img.png({ compressionLevel: 9 });
      const done = await img.toBuffer({ resolveWithObject: true });
      out = new Uint8Array(done.data);
      width = done.info.width;
      height = done.info.height;
    }
    shrunk.set(key, { bytes: out, width, height, from: [meta.width, meta.height] });
  }
  const s = shrunk.get(key);
  if (s.bytes !== bytes) texture.setImage(s.bytes);
  return s;
}

// ---------- 2. pivot ----------
// Returns what was done, for the manifest. Moves the model by shifting the scene's top-level nodes.
function fixPivot(doc) {
  const scene = doc.getRoot().listScenes()[0];
  let minY = Infinity, maxY = -Infinity;
  eachVertex(scene, (x, y) => { if (y < minY) minY = y; if (y > maxY) maxY = y; });
  if (!isFinite(minY)) return { changed: false, note: 'no geometry' };

  const band = minY + baseBand(maxY - minY);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  eachVertex(scene, (x, y, z) => { if (y <= band) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } });
  const baseX = (x0 + x1) / 2;
  const baseZ = (z0 + z1) / 2;

  const tol = toleranceXZ(Math.max(x1 - x0, z1 - z0));
  const dx = !VERTICAL_ONLY && Math.abs(baseX) > tol ? -baseX : 0;
  const dy = Math.abs(minY) > TOLERANCE_Y ? -minY : 0;
  const dz = !VERTICAL_ONLY && Math.abs(baseZ) > tol ? -baseZ : 0;
  const result = { lowestBefore: round(minY), baseCentreBefore: [round(baseX), round(baseZ)] };
  if (!dx && !dy && !dz) return { changed: false, ...result };

  // An animation that moves a top-level node would undo the shift, so leave such a model alone.
  const tops = new Set(scene.listChildren());
  const animated = doc.getRoot().listAnimations().some((a) => a.listChannels().some((c) => c.getTargetPath() === 'translation' && tops.has(c.getTargetNode())));
  if (animated) return { changed: false, note: 'a clip moves the top-level node, so its origin was left as the maker set it', ...result };

  for (const node of tops) {
    const t = node.getTranslation();
    node.setTranslation([t[0] + dx, t[1] + dy, t[2] + dz]);
  }
  return {
    changed: true,
    ...result,
    offset: [round(dx), round(dy), round(dz)],
    // Where the maker's own origin is now, measured from the new pivot (use it to snap hanging or jointed pieces).
    makerOrigin: [round(-dx), round(-dy), round(-dz)],
  };
}

// ---------- a model as one .glb with outside pictures ----------
function toGlb(json, bin) {
  const pad = (buf, byte) => (buf.length % 4 ? Buffer.concat([buf, Buffer.alloc(4 - (buf.length % 4), byte)]) : buf);
  const jsonChunk = pad(Buffer.from(JSON.stringify(json)), 0x20);
  const binChunk = pad(Buffer.from(bin), 0);
  const total = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const out = Buffer.alloc(total);
  let o = 0;
  out.writeUInt32LE(0x46546c67, o); o += 4;         // "glTF"
  out.writeUInt32LE(2, o); o += 4;
  out.writeUInt32LE(total, o); o += 4;
  out.writeUInt32LE(jsonChunk.length, o); o += 4;
  out.writeUInt32LE(0x4e4f534a, o); o += 4;         // "JSON"
  jsonChunk.copy(out, o); o += jsonChunk.length;
  out.writeUInt32LE(binChunk.length, o); o += 4;
  out.writeUInt32LE(0x004e4942, o); o += 4;         // "BIN"
  binChunk.copy(out, o);
  return out;
}

// ---------- one pack ----------
async function makePack(id) {
  const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog/index.json'), 'utf8'));
  const header = index.packs.find((p) => p.id === id);
  if (!header) throw new Error(`no pack "${id}" in catalog/index.json`);
  const pack = JSON.parse(fs.readFileSync(path.join(ROOT, `catalog/packs/${id}.json`), 'utf8'));
  const outDir = path.join(OUT, id);
  if (fs.existsSync(outDir)) {
    if (!FORCE) throw new Error(`${path.relative(ROOT, outDir)} already exists (use --force to make it again)`);
    fs.rmSync(outDir, { recursive: true });
  }
  fs.mkdirSync(path.join(outDir, 'textures'), { recursive: true });

  shrunk.clear();                                   // pictures are counted per pack
  const written = new Map();                        // texture file name -> hash (two different pictures must not share a name)
  const sourcePictures = new Map();                 // what the pack had on disk, for the report
  const models = pack.models.slice(0, LIMIT || undefined);
  const entries = [];
  const stats = { before: 0, after: 0, shrunkPictures: new Set(), moved: 0 };
  console.log(`\n${header.name}: ${models.length} models`);

  for (const m of models) {
    const src = path.join(ROOT, header.path, m.file);
    const doc = await io.read(src);
    doc.setLogger(quiet);
    // what the original model cost on disk: its .gltf plus its .bin
    const srcJson = JSON.parse(fs.readFileSync(src, 'utf8'));
    const info = { before: fs.statSync(src).size + (srcJson.buffers ?? []).reduce((n, b) => n + (b.uri ? fs.statSync(path.join(path.dirname(src), decodeURIComponent(b.uri))).size : 0), 0) };

    // pictures: shrink, give each a shared file name, remember the on-disk size of the originals
    const textures = [];
    for (const texture of doc.getRoot().listTextures()) {
      const originalUri = texture.getURI();
      if (!originalUri) throw new Error(`${m.file}: a picture packed inside the model; not expected in this pack`);
      const originalPath = path.join(path.dirname(src), decodeURIComponent(originalUri));
      if (!sourcePictures.has(originalPath)) sourcePictures.set(originalPath, fs.statSync(originalPath).size);
      const s = await shrinkTexture(texture);
      const name = path.basename(decodeURIComponent(originalUri));
      const hash = sha1(texture.getImage());
      if (written.has(name) && written.get(name) !== hash) throw new Error(`two different pictures are both called ${name}`);
      if (!written.has(name)) {
        fs.writeFileSync(path.join(outDir, 'textures', name), texture.getImage());
        written.set(name, hash);
      }
      if (s.width !== s.from[0] || s.height !== s.from[1]) stats.shrunkPictures.add(name);
      texture.setURI(`textures/${name}`);
      textures.push({ file: `textures/${name}`, size: [s.width, s.height] });
    }

    const pivot = fixPivot(doc);
    if (pivot.changed) stats.moved++;
    await doc.transform(dedup(), prune());

    const { json, resources } = await io.writeJSON(doc, { format: Format.GLTF, basename: path.basename(m.file, path.extname(m.file)) });
    const binUri = json.buffers[0].uri;
    const bin = resources[binUri];
    delete json.buffers[0].uri;
    if (json.buffers.length !== 1) throw new Error(`${m.file}: more than one buffer`);
    const glbName = `${path.basename(m.file, path.extname(m.file))}.glb`;
    const glb = toGlb(json, bin);
    fs.writeFileSync(path.join(outDir, glbName), glb);

    const size = measuredSize(doc.getRoot().listScenes()[0]);
    const entry = {
      name: path.basename(m.file, path.extname(m.file)),
      file: glbName,
      category: m.category,
      source: m.file,                               // the original, relative to the pack folder
      bytes: glb.length,
      size,                                         // from the real vertices; moving the origin does not change it
      tris: triangleCount(doc),
      pivot,
      textures,
    };
    if (m.size.some((v, i) => Math.abs(v - size[i]) > 0.01)) entry.sizeNote = `the original file declares a size of ${m.size.join(' x ')} that does not match its vertices`;
    entries.push(entry);
    info.after = glb.length;
    stats.before += info.before;
    stats.after += info.after;
  }

  const texturesBefore = [...sourcePictures.values()].reduce((a, b) => a + b, 0);
  const texturesAfter = [...written.keys()].reduce((a, n) => a + fs.statSync(path.join(outDir, 'textures', n)).size, 0);
  // What it costs on the graphics card if every picture were loaded at once (4 bytes a pixel and a third more for mip levels).
  const gpu = (dims) => dims.reduce((n, [w, h]) => n + w * h * 4 * (4 / 3), 0);
  const allDims = new Map();
  for (const e of entries) for (const t of e.textures) allDims.set(t.file, t.size);
  const gpuAfter = gpu([...allDims.values()]);
  const gpuBefore = gpu([...shrunk.values()].map((s) => s.from));

  const manifest = {
    tool: 'scripts/make_game_copy.mjs',
    generated: new Date().toISOString().slice(0, 10),
    pack: { id, name: header.name, maker: header.makerName, license: header.license, source: header.path },
    maxTexture: MAX,
    verticalOnly: VERTICAL_ONLY,
    notes: [
      'Game copies: pictures capped at maxTexture px (shared files in textures/), origin moved to the ground point under the lowest part of each model.',
      'pivot.makerOrigin is where the maker\'s own origin now is, measured from the new pivot.',
      'The originals in packs/ are untouched.',
    ],
    totals: {
      models: entries.length,
      pictures: written.size,
      picturesShrunk: stats.shrunkPictures.size,
      pivotsMoved: stats.moved,
      modelBytes: stats.after,
      pictureBytesBefore: texturesBefore,
      pictureBytesAfter: texturesAfter,
      graphicsMemoryIfAllLoadedBefore: Math.round(gpuBefore),
      graphicsMemoryIfAllLoadedAfter: Math.round(gpuAfter),
    },
    models: entries,
  };
  fs.writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`);

  // Tell the catalog index this pack has game copies, so the zoo knows without asking the server.
  // (Same file format as build_catalog.mjs writes: JSON, one space of indent.)
  if (OUT === path.join(ROOT, 'game')) {
    const indexFile = path.join(ROOT, 'catalog/index.json');
    const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
    index.packs.find((p) => p.id === id).game = `game/${id}`;
    fs.writeFileSync(indexFile, `${JSON.stringify(index, null, 1)}\n`);
  }

  const mb = (n) => (n / 1048576).toFixed(1);
  console.log(`  pictures: ${sourcePictures.size} files, ${mb(texturesBefore)} MB -> ${written.size} files, ${mb(texturesAfter)} MB (${stats.shrunkPictures.size} shrunk)`);
  console.log(`  graphics memory if every picture were loaded: ${mb(gpuBefore)} MB -> ${mb(gpuAfter)} MB`);
  console.log(`  pivots moved: ${stats.moved} of ${entries.length}; model files ${mb(stats.before)} MB (.gltf+.bin) -> ${mb(stats.after)} MB (.glb)`);
}

for (const id of packIds) await makePack(id);
console.log('\nDone. Originals in packs/ were not changed.');
