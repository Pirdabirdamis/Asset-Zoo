// Reading the catalog (made by scripts/build_catalog.mjs) and small helpers for
// showing what is in it. Nothing here touches the page.

const packCache = new Map();

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
}

// The list of packs, without their models.
let indexPromise = null;
export function loadIndex() {
  indexPromise ??= getJson('catalog/index.json').catch((error) => { indexPromise = null; throw error; });
  return indexPromise;
}

// Find one model by its pack id and file path, or null if the catalog does not have it.
export async function findModel(packId, file) {
  const header = (await loadIndex()).packs.find((p) => p.id === packId);
  if (!header) return null;
  return (await loadPack(header)).models.find((m) => m.file === file) ?? null;
}

// One pack with all its models. Each model gets a `pack` link back to its header.
export async function loadPack(header) {
  if (!packCache.has(header.id)) {
    packCache.set(header.id, getJson(`catalog/packs/${header.id}.json`).then((pack) => {
      for (const model of pack.models) model.pack = pack;
      return pack;
    }));
  }
  return packCache.get(header.id);
}

// Where a model's file is, as a URL relative to index.html (each part encoded, since
// some pack folders have spaces and brackets in their names).
export function modelUrl(model) {
  return [...model.pack.path.split('/'), ...model.file.split('/')].map(encodeURIComponent).join('/');
}

// ---------- game copies (made by scripts/make_game_copy.mjs, see game/README.md) ----------

// A pack's game-copy manifest, or null when it has none (or cannot be read in a few seconds).
// Resolves { manifest, byFile } where byFile maps an original's path inside the pack to its manifest entry.
const gameCache = new Map();
export function loadGameCopy(pack) {
  if (!gameCache.has(pack.id)) {
    gameCache.set(pack.id, (async () => {
      // The catalog index says which packs have game copies, so packs without them cost no request (and no 404).
      const header = (await loadIndex()).packs.find((p) => p.id === pack.id);
      if (!header?.game) return null;
      const fetched = fetch(`${header.game.split('/').map(encodeURIComponent).join('/')}/manifest.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const patience = new Promise((resolve) => setTimeout(resolve, 4000, null));
      const manifest = await Promise.race([fetched, patience]);
      return manifest?.models ? { manifest, byFile: new Map(manifest.models.map((e) => [e.source, e])) } : null;
    })());
  }
  return gameCache.get(pack.id);
}

// Where a model's game copy is, as a URL relative to index.html.
export const gameUrl = (pack, entry) => `game/${encodeURIComponent(pack.id)}/${encodeURIComponent(entry.file)}`;

// ---------- showing numbers in plain words ----------

export const prettyName = (name) => name.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

export function formatSize([x, y, z]) {
  const n = (v) => (v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2));
  return `${n(x)} x ${n(y)} x ${n(z)} m`;
}

export const formatCount = (n) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

export function formatBytes(bytes) {
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const longestSide = (model) => Math.max(...model.size);

// What each flag means, in words a person can act on.
export const FLAGS = {
  heavy: { label: 'heavy', text: 'Over 10,000 triangles. Fine to look at, but simplify it before a phone draws many of them.' },
  'big-textures': { label: 'big textures', text: 'A texture larger than 1024 px. Phones want 1024 px or smaller (RULES.md in Dreamers).' },
  pivot: { label: 'pivot off base', text: 'Its origin is not at the bottom, so it will not sit on the floor where it is placed until it is offset.' },
  game: { label: 'game copy', text: 'This model has a game copy: pictures at most 1024 px and the origin on the floor. The world shows that one.' },
  scale: { label: 'odd scale', text: 'Very large (over 12 m) or very small (under 5 cm). It will need a scale factor.' },
};

// Does this model match what was typed? Every word must appear in its name, category or pack.
export function matches(model, words) {
  if (!words.length) return true;
  const hay = `${model.name} ${model.category} ${model.pack.name} ${model.pack.makerName}`.toLowerCase().replace(/[_-]+/g, ' ');
  return words.every((w) => hay.includes(w));
}

const sorters = {
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  size: (a, b) => longestSide(b) - longestSide(a),
  small: (a, b) => longestSide(a) - longestSide(b),
  light: (a, b) => a.tris - b.tris,
};
export const sortModels = (models, how) => [...models].sort(sorters[how] ?? sorters.name);
