# Game copies

Lighter, game-ready copies of whole packs, **made by `scripts/make_game_copy.mjs`. Never edit them by hand, and the pack files in `packs/` are never touched.** Redo them with the script whenever the tool changes.

Made so far: the three Quaternius packs (Fantasy Props, Medieval Village, Stylized Nature): 338 models.

```
game/<pack id>/<Model>.glb      one file per model, named like the original
game/<pack id>/textures/*.png   the pictures, shared by every model that uses them
game/<pack id>/manifest.json    what was done to every model (see below)
```

## What is different from the original

1. **Pictures are at most 1024 px** on their longest side (the packs ship 2048 and 4096 px ones). A picture already 1024 px or smaller is left exactly as it was. One source picture is shrunk once, so models that share a picture still share one file. On a phone a picture costs 4 bytes a pixel in memory, so loading every picture of a pack at once falls from 341 MB to 69 MB (Fantasy Props), 413 MB to 109 MB (Medieval Village) and 198 MB to 76 MB (Stylized Nature). Pictures on disk fall from 123 MB to 46 MB.
2. **The origin is on the floor.** It moves to the ground point under the model's lowest part: lowest point at y = 0, and x/z at the middle of the model's base (everything within the lowest 8% of its height, at least 5 cm). A tree's origin ends up at its roots, a wall's at the middle of its bottom edge, a hanging banner's at its bottom. A model whose origin was already within 2 cm of the floor and 5 cm (or 5% of its base) of the middle is left alone: 221 of the 338 were moved.
3. **One `.glb` per model, pictures outside it.** The pictures are separate files in `textures/` so a loader can fetch and keep each one once (`src/world/textures.js` does this). Nothing else changes: triangles, materials, names and animations are the same as in the original (the tests check triangle counts and sizes of all 338).

## manifest.json

One entry per model:

| Field | Meaning |
| --- | --- |
| `name`, `file`, `category`, `source` | the model, its game copy, its category, and the original's path inside the pack folder |
| `size` | width, height, depth in meters, measured from the real vertices (moving the origin does not change it) |
| `tris`, `bytes` | triangles and file size |
| `pivot.changed` | whether the origin was moved |
| `pivot.offset` | how far every part was moved to put the origin on the floor |
| `pivot.makerOrigin` | **where the maker's own origin is now, measured from the new origin.** The Medieval pieces are built to fit together at their makers' origins (a shutter's origin is at the wall, 1 m below it; a roof log's is 4 m below it). Use this to snap such pieces, or to hang things from where they attach. |
| `pivot.lowestBefore`, `pivot.baseCentreBefore` | what the original looked like |
| `textures` | the picture files it uses and their sizes |
| `sizeNote` | only when the original file declares a size that does not match its own vertices |

The top of the file has the totals (pictures before and after, graphics memory if everything were loaded, how many pivots moved).

## Making them

```
cd scripts && npm install        # once: gltf-transform and sharp (dev-only; the zoo app uses no npm)
node scripts/make_game_copy.mjs quaternius--medieval-village-megakit-standard --force
```

Pack ids are in `catalog/index.json`. Options: `--max 512` (a smaller picture cap), `--vertical-only` (put the lowest point on the floor but keep the maker's sideways origin, if the horizontal change is not wanted), `--out <folder>`, `--force` (replace an existing copy), `--limit 5` (try on the first five models).

## Where they are used

- **The zoo's walkable worlds** load the game copies for any pack that has them (`catalog/index.json` carries a `game` field for those packs; the catalog builder and `make_game_copy.mjs` both set it), and fall back to the original if a copy cannot be loaded. The same walk through Medieval Village downloads 19 MB instead of 50 MB.
- **Dreamers** keeps a copy of them in `assets/stock/` as the edit-mode palette. Its `core/Assets.js` shares each picture between models, so many pieces can be used together.

## What it does not do

- **No compressed (KTX2) pictures.** That is the real fix for phone memory, but it needs a tool that is not available in the cloud session. Shrinking is the lever used. KTX2 can be added later by running these files through gltf.report or a tool on a Mac.
- **No scale change.** Stylized Nature is oversized (trees 7 to 19 m, flowers about 2 m) and needs a per-pack scale factor, which is not recorded yet.
- **No joining of models into kit files**, and no collision shapes.

## A fault found in the originals

Two files in Stylized Nature (`Fern_1`, `Plant_1_Big`) declare wrong bounds in their own data: the file says 9 m and 2.9 m, the vertices span 2.8 m and 1.8 m. three.js trusts the declared bounds. The game copies carry the real ones, and the catalog now measures from the vertices, so the zoo shows the true sizes.

## License

The packs these come from are CC0 (see `CREDITS.md`), and so are the copies.
