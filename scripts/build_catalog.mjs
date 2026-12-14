#!/usr/bin/env node
/**
 * Builds the catalog the Asset Zoo browses: one JSON file per pack plus a small
 * index, and a thumbnail picture for every model.
 *
 *   node scripts/build_catalog.mjs                 every pack not already done
 *   node scripts/build_catalog.mjs --only dungeon  only packs whose folder name contains "dungeon"
 *   node scripts/build_catalog.mjs --force         redo packs that already have a catalog
 *
 * Options: --batch 10 (models per browser page), --jobs 3 (pages at once),
 *          --size 256 (thumbnail pixels), --cdn (use the real three.js CDN instead
 *          of a local copy), --three-dir <dir> (a folder with an unpacked
 *          three-<version>.tgz, as made by `npm pack three`).
 *
 * It needs Node 18 or newer and Playwright with Chromium. It writes only to catalog/.
 * Nothing in packs/ is ever changed. See RULES.md, "The catalog".
 *
 * How it works: a tiny web server serves this repo to headless Chromium, which
 * loads each model with the same three.js version as the zoo (taken from the
 * import map in index.html), measures it and draws a thumbnail. Pages are
 * recycled every few models because decoding hundreds of big textures in one
 * page runs the browser out of resources (found the hard way; see the handoff).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------- options ----------
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const ONLY = opt('only', '');
const FORCE = args.includes('--force');
const BATCH = Number(opt('batch', 10));
const JOBS = Number(opt('jobs', Math.max(1, Math.min(3, os.cpus().length - 1))));
const PIXELS = Number(opt('size', 256));
const USE_CDN = args.includes('--cdn');

// ---------- names the files can't tell us ----------
// Friendly names. A pack not listed here gets a name worked out from its folder.
const MAKER_NAMES = { kaylousberg: 'Kay Lousberg (KayKit)', quaternius: 'Quaternius', grab3d: 'Grab3D', kenney: 'Kenney' };
const PACK_NAMES = {
  'grab3d-basket-2026-12-12 14': 'Grab3D: haunted house props',
  'grab3d-basket-2026-12-12 15': 'Grab3D: fantasy dungeon props',
  'grab3d-basket-2026-12-12 16': 'Grab3D: plants',
  'grab3d-basket-2026-12-12 17': 'Grab3D: ancient world and alchemy',
  'grab3d-basket-2026-12-12 18': 'Grab3D: sci-fi',
  'grab3d-basket-2026-12-12 19': 'Grab3D: underwater',
  'grab3d-basket-2026-12-12': 'Grab3D: RPG items',
};

// Words that name a kind of thing. A model's category is the first of these in
// its name ("DoorFrame_Round" is a door, "CommonTree_2" is a tree). If a name
// has none, its first word is used.
const NOUNS = new Set(`tree rock pebble bush plant flower mushroom grass fern clover petal vine leaf log stump
  crate barrel chair stool bench table bed cabinet shelf bookcase book chest trunk box bag pouch basket bucket
  door window wall floor roof stairs stair balcony overhang corner gate fence bridge pillar column arch banner
  torch lantern candle chandelier sign bottle potion vase pot cauldron mug plate bowl chalice coin key rope
  scroll sword axe shield bow arrow dagger hammer pickaxe helmet staff wand anvil workbench weapon cage
  cart stall tent barrier statue skull bone`.split(/\s+/));

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const words = (text) => (text.match(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])/g) || []).map((w) => w.toLowerCase());

function categoryOf(rel, name) {
  const top = rel.split('/')[0];
  if (top === 'Characters' || top === 'Animations') return top.toLowerCase();
  const first = name.replace(/-/g, '_').split('_')[0].replace(/\d+/g, '');
  const parts = words(first).concat(words(name.replace(/-/g, '_').split('_').slice(1).join('_')));
  return parts.find((w) => NOUNS.has(w)) ?? parts[0] ?? 'other';
}

// Grab3D's LICENSE.txt lists each model with its site category in the link.
function grab3dCategories(licenseText) {
  const map = {};
  for (const line of licenseText.split('\n')) {
    const m = line.match(/- .*?:\s*(\S+\.glb)\s*\(https?:\/\/grab3d\.com\/models\/([^/]+)\//);
    if (m) map[m[1]] = m[2];
  }
  return map;
}

function licenseInfo(text) {
  if (!text) return { id: 'unknown', label: 'No license file', ok: false };
  if (/CC0|Creative Commons Zero|public domain/i.test(text)) return { id: 'CC0', label: 'CC0 (public domain)', ok: true };
  if (/Quaternius Asset License/i.test(text)) {
    return { id: 'QAL', label: 'Quaternius Asset License (not CC0: use in games only, do not redistribute the files)', ok: false };
  }
  return { id: 'other', label: 'Not CC0: read the license file', ok: false };
}

// ---------- finding packs and models ----------
function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function findPacks() {
  const packsDir = path.join(ROOT, 'packs');
  const packs = [];
  for (const maker of fs.readdirSync(packsDir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const folder of fs.readdirSync(path.join(packsDir, maker.name), { withFileTypes: true }).filter((d) => d.isDirectory())) {
      const dir = path.join(packsDir, maker.name, folder.name);
      const files = walk(dir);
      const models = files.filter((f) => /\.(gltf|glb)$/i.test(f)).map((f) => path.relative(dir, f).split(path.sep).join('/')).sort();
      if (!models.length) continue;
      const licenseFile = files.find((f) => path.dirname(f) === dir && /licen[cs]e/i.test(path.basename(f)) && /\.(txt|md)$/i.test(f));
      packs.push({
        maker: maker.name, folder: folder.name, dir, models,
        id: `${slug(maker.name)}--${slug(folder.name)}`,
        licenseText: licenseFile ? fs.readFileSync(licenseFile, 'utf8') : '',
        licenseFile: licenseFile ? path.basename(licenseFile) : null,
      });
    }
  }
  return packs;
}

// How big the model's own files are (the .glb, or the .gltf plus its .bin files; shared textures are not counted).
function ownBytes(dir, rel) {
  const file = path.join(dir, rel);
  let bytes = fs.statSync(file).size;
  if (rel.toLowerCase().endsWith('.gltf')) {
    try {
      for (const b of JSON.parse(fs.readFileSync(file, 'utf8')).buffers ?? []) {
        if (b.uri && !b.uri.startsWith('data:')) bytes += fs.statSync(path.join(path.dirname(file), decodeURIComponent(b.uri))).size;
      }
    } catch { /* leave it at the .gltf size */ }
  }
  return bytes;
}

// Plain-language flags, with the thresholds from the house rules in RULES.md (Dreamers).
function flagsFor(f) {
  const flags = [];
  const longest = Math.max(...f.size);
  if (f.tris > 10000) flags.push('heavy');             // simplify before a phone sees many of these
  if (f.textureMax > 1024) flags.push('big-textures');  // phones want 1024 px or smaller
  if (Math.abs(f.lowest) > 0.05) flags.push('pivot');   // origin is not at the base
  if (longest > 12 || longest < 0.05) flags.push('scale');
  return flags;
}

// ---------- web server + browser ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.css': 'text/css' };

function importMapFromIndex() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const match = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  if (!match) throw new Error('index.html has no import map');
  const map = JSON.parse(match[1]);
  const version = map.imports.three.match(/three@([\d.]+)/)[1];
  return { text: match[1], version };
}

function startServer(importMap) {
  const page = `<!DOCTYPE html><html><body><script type="importmap">${importMap}</script><script type="module" src="/scripts/catalog_page.js"></script></body></html>`;
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url === '/__catalog.html') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(page);
    }
    const file = path.join(ROOT, url);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, () => resolve(server)));
}

// A local copy of three.js, so the script also works where the CDN is blocked.
function localThree(version) {
  const given = opt('three-dir', process.env.THREE_DIR);
  if (given && given !== true) return path.join(given, 'package');
  const dir = path.join(os.tmpdir(), `asset-zoo-three-${version}`);
  if (!fs.existsSync(path.join(dir, 'package', 'build', 'three.module.js'))) {
    fs.mkdirSync(dir, { recursive: true });
    console.log(`Fetching three@${version} from npm into ${dir} ...`);
    execFileSync('npm', ['pack', `three@${version}`, '--silent'], { cwd: dir, stdio: 'inherit' });
    execFileSync('tar', ['-xzf', `three-${version}.tgz`], { cwd: dir });
  }
  return path.join(dir, 'package');
}

async function loadPlaywright() {
  try {
    const mod = await import('playwright');
    return mod.chromium ?? mod.default.chromium;
  } catch {
    const require = createRequire(`${process.env.PLAYWRIGHT_DIR || '/usr/lib/node_modules'}/`);
    return require('playwright').chromium;
  }
}

async function pool(tasks, size) {
  const results = new Array(tasks.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, tasks.length) }, async () => {
    while (next < tasks.length) {
      const i = next++;
      results[i] = await tasks[i]();
    }
  }));
  return results;
}

// ---------- main ----------
const importMap = importMapFromIndex();
const server = await startServer(importMap.text);
const base = `http://localhost:${server.address().port}`;
const chromium = await loadPlaywright();
const browser = await chromium.launch();
const threeDir = USE_CDN ? null : localThree(importMap.version);

async function runBatch(items) {
  const context = await browser.newContext({ viewport: { width: PIXELS, height: PIXELS } });
  const page = await context.newPage();
  if (threeDir) {
    await page.route(`https://cdn.jsdelivr.net/npm/three@${importMap.version}/**`, (route) => {
      const rel = new URL(route.request().url()).pathname.replace(`/npm/three@${importMap.version}/`, '');
      const file = path.join(threeDir, rel);
      if (!fs.existsSync(file)) return route.fulfill({ status: 404 });
      route.fulfill({ status: 200, contentType: MIME[path.extname(file)] || 'application/octet-stream', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(file) });
    });
  }
  try {
    await page.goto(`${base}/__catalog.html`);
    await page.waitForFunction(() => window.catalogReady, null, { timeout: 60000 });
    return await page.evaluate(([list, px]) => window.runBatch(list, px), [items, PIXELS]);
  } finally {
    await context.close();
  }
}

const packs = findPacks().filter((p) => !ONLY || `${p.maker}/${p.folder}`.toLowerCase().includes(String(ONLY).toLowerCase()));
fs.mkdirSync(path.join(ROOT, 'catalog', 'packs'), { recursive: true });
console.log(`${packs.length} pack(s) to look at; ${BATCH} models per page, ${JOBS} page(s) at a time, ${PIXELS}px thumbnails.`);

const started = Date.now();
for (const pack of packs) {
  const outFile = path.join(ROOT, 'catalog', 'packs', `${pack.id}.json`);
  if (fs.existsSync(outFile) && !FORCE) {
    console.log(`skip  ${pack.folder} (already in the catalog; --force to redo)`);
    continue;
  }
  const grab = pack.maker === 'grab3d' ? grab3dCategories(pack.licenseText) : {};
  const thumbDir = path.join(ROOT, 'catalog', 'thumbs', pack.id);
  fs.rmSync(thumbDir, { recursive: true, force: true });
  fs.mkdirSync(thumbDir, { recursive: true });

  const items = pack.models.map((rel) => ({
    key: rel,
    url: `${base}/${['packs', pack.maker, pack.folder, ...rel.split('/')].map(encodeURIComponent).join('/')}`,
  }));
  const batches = [];
  for (let i = 0; i < items.length; i += BATCH) batches.push(items.slice(i, i + BATCH));

  console.log(`pack  ${pack.folder}: ${pack.models.length} models in ${batches.length} page(s) ...`);
  const batchResults = await pool(batches.map((b) => async () => {
    for (let attempt = 1; ; attempt++) {
      try { return await runBatch(b); } catch (error) {
        if (attempt >= 3) throw error;
        console.log(`  retrying a page (${String(error).slice(0, 80)})`);
      }
    }
  }), JOBS);

  const byKey = new Map(batchResults.flat().map((r) => [r.key, r]));
  const models = [];
  const failed = [];
  for (const rel of pack.models) {
    const r = byKey.get(rel);
    if (!r || !r.ok) { failed.push(`${rel}: ${r?.error ?? 'no result'}`); continue; }
    const f = r.facts;
    const name = path.basename(rel).replace(/\.(gltf|glb)$/i, '');
    const id = slug(rel.replace(/\.(gltf|glb)$/i, ''));
    fs.writeFileSync(path.join(thumbDir, `${id}.webp`), Buffer.from(f.thumb.split(',')[1], 'base64'));
    const category = pack.maker === 'grab3d' ? (grab[rel] ?? 'other') : categoryOf(rel, name);
    models.push({
      id, name, file: rel, category,
      bytes: ownBytes(pack.dir, rel),
      size: f.size, lowest: f.lowest, tris: f.tris, verts: f.verts, meshes: f.meshes, materials: f.materials,
      textures: f.textures, textureMax: f.textureMax, clips: f.clips, skinned: f.skinned, bones: f.bones,
      flags: flagsFor(f), thumb: `catalog/thumbs/${pack.id}/${id}.webp`,
    });
  }

  const categories = {};
  for (const m of models) categories[m.category] = (categories[m.category] ?? 0) + 1;
  const license = licenseInfo(pack.licenseText);
  const header = {
    id: pack.id, maker: pack.maker, makerName: MAKER_NAMES[pack.maker] ?? pack.maker, folder: pack.folder,
    name: PACK_NAMES[pack.folder] ?? pack.folder.replace(/\[Standard\]/i, ' (Standard)').replace(/_FREE$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim(),
    path: `packs/${pack.maker}/${pack.folder}`,
    license, licenseFile: pack.licenseFile,
    count: models.length, categories, cover: models[0]?.thumb ?? null,
    triangles: models.reduce((a, m) => a + m.tris, 0),
  };
  // One model per line keeps the file readable and diffs small.
  fs.writeFileSync(outFile, `${JSON.stringify(header).slice(0, -1)},\n"models":[\n${models.map((m) => JSON.stringify(m)).join(',\n')}\n]}\n`);
  console.log(`done  ${pack.folder}: ${models.length} models${failed.length ? `, ${failed.length} FAILED` : ''} (${Math.round((Date.now() - started) / 1000)}s so far)`);
  for (const line of failed.slice(0, 10)) console.log(`      FAILED ${line}`);
}

// The index is rebuilt from the pack files on disk, so it always matches them.
const index = [];
for (const file of fs.readdirSync(path.join(ROOT, 'catalog', 'packs')).filter((f) => f.endsWith('.json')).sort()) {
  const { models, ...header } = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'packs', file), 'utf8'));
  // A pack with game copies (made by scripts/make_game_copy.mjs) says so, so the zoo knows without asking the server.
  if (fs.existsSync(path.join(ROOT, 'game', header.id, 'manifest.json'))) header.game = `game/${header.id}`;
  index.push(header);
}
fs.writeFileSync(path.join(ROOT, 'catalog', 'index.json'), `${JSON.stringify({ generated: new Date().toISOString().slice(0, 10), threeVersion: importMap.version, thumbnailPixels: PIXELS, packs: index }, null, 1)}\n`);
console.log(`catalog/index.json: ${index.length} packs, ${index.reduce((a, p) => a + p.count, 0)} models`);

await browser.close();
server.close();
