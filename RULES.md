# Asset Zoo: Project Rules

Read this before writing or changing anything. Follow it exactly unless I say otherwise in the chat.

**This file is the one set of rules for every AI tool** (Claude, Gemini or any other). `CLAUDE.md`, `GEMINI.md` and `AGENTS.md` each say only "Read RULES.md first and follow it." Never copy these rules into those files; change them here.

## What this is
A store of 3D model packs (Kenney, Quaternius, KayKit and others; all CC0 so far), kept in the way their makers arranged them, plus the **Asset Zoo**: a phone-friendly three.js app to browse the packs, see models at real size, and pick the ones to use in Dreamers (and any later project).

Dreamers (the game) lives in its own repo and has its own rules. Nothing here changes how it works. What leaves this repo is a **pick list**, and the models on it are copied into Dreamers.

Read `docs/HANDOFF.md` at the start of every session and update it at the end.

## Packs
- Packs live in `packs/<author>/<pack-name>/` (for example `packs/kenney/nature-kit/`). **Keep the maker's own folder arrangement inside.** Never rename, move or edit files inside a pack.
- Keep each pack's license file next to it, and add a row to `CREDITS.md` (author, pack, license, link, date added).
- **Read every pack's license when it arrives; never assume CC0.** `scripts/ingest_pack.py` says CC0 or NOT CC0 for each pack. CC0 packs can be shared freely. A pack under another license (for example the Quaternius Asset License) may be used in the game, but its files must **not be redistributed as assets**. So while any such pack is in this repo, **the repo stays private and the zoo is never put on public hosting** (public GitHub Pages included). Making the repo or the zoo public means taking those packs out first, with the owner's OK. **Deleting the files is not enough: they stay in git history, and a public repo shows its history.** Clean the history too (this was done for the Bestiary pack on 2026-12-14: rebuild only the commits that touch it, so the rest keep their hashes, and force-push the branches before anything is merged).
- Keep only the glTF versions (`.glb`, or `.gltf` with its `.bin` and textures). Leave out the FBX, OBJ and Blender copies to keep the repo small, unless I ask for them.
- **Zip files don't stay in the repo.** I upload them to a branch named `inbox`, or, if branches are fiddly, anywhere on `main`. Claude unzips each pack onto a new branch from `main` and removes the zip in a commit of its own (git history keeps it).
- **Game copies are separate from the packs.** `game/` holds lighter versions (pictures shrunk, origin on the floor) made by `scripts/make_game_copy.mjs`; see `game/README.md`. They are generated, never edited by hand, and `packs/` stays byte-identical to the makers' files.
- Keep the repo under about 1 GB, and any single file under 50 MB (GitHub refuses 100 MB).

## The catalog
- `catalog/` is **generated** by `node scripts/build_catalog.mjs`, never edited by hand. It holds one JSON file per pack, an index, and a small thumbnail for every model. Rebuild it whenever a pack is added (the script skips packs that are already done; `--force` redoes them).
- Each model's entry records: name, pack, path, category (worked out from its name and folder, or from the maker's own category where the pack lists one), real size in meters, triangle count, textures, animations, and flags for anything odd (very large or small, pivot not at the base, big textures).
- `index.json` also has a `game` field for a pack that has game copies in `game/` (set by the builder and by `scripts/make_game_copy.mjs`), which is how the worlds know to use them.
- The app browses the catalog and loads a model only when its 3D view is opened. It never loads a whole pack at once, and it works without the model files at all (thumbnails and facts only), so a copy of just the catalog can be used as a private preview.
- The pick list is what leaves the zoo: plain text naming each model's pack, folder and file. It is the input for putting chosen models into Dreamers.

## Folder structure
```
RULES.md                these rules (CLAUDE.md, GEMINI.md, AGENTS.md point here)
README.md, CREDITS.md
docs/                   HANDOFF.md
.claude/skills/         13 three.js reference notes for AI tools (MIT, from github.com/cloudai-x/threejs-skills; pinned in
                        skills-lock.json). Third-party text: never edit by hand, update with `npx skills update`
packs/<maker>/<pack>/   the packs, as their makers arranged them
catalog/                GENERATED: index.json, packs/<pack>.json, thumbs/<pack>/*.webp
game/<pack id>/         GENERATED game copies of a pack: one .glb per model, textures/ (shared, at most 1024 px), manifest.json
scripts/                dev-only tools: ingest_pack.py (adds a pack), build_catalog.mjs + catalog_page.js (makes the catalog),
                        make_game_copy.mjs (makes game/; needs `npm install` in scripts/), make_preview.py (packs the zoo
                        without the models, for a private preview)
index.html, style.css   the zoo page
src/main.js             starts the zoo, nothing else
src/catalog.js          reads the catalog; sizes, flags and search in plain words
src/picks.js            the pick list and its screen
src/thumb.js            a model's picture: its own thumbnail file, or a cut-out of a sprite sheet (preview package)
src/renderer.js         the ONE renderer and canvas, shared by the viewer and the world (made on first use)
src/viewer.js           the 3D view of one model (three.js); only downloaded when 3D is asked for
src/world/              the walkable pack world, only downloaded when someone walks in:
                        layout.js (where everything stands, from the catalog alone; no imports, testable in Node),
                        textures.js (shares and shrinks pictures), streamer.js (models in and out as you walk),
                        controls.js (thumbs / keyboard), hud.js (buttons and the model card), World.js (puts it together)
src/ui/                 browser.js (packs, filters, grid), detail.js (a model's sheet), walk.js (the way into a world),
                        dom.js (the small element-building helper)
```

## Technical givens
- three.js **0.187.0**, loaded through the import map in `index.html`, with **the same two lines as Dreamers** (`three` and `three/addons/`). Never mix versions.
- The app is plain ES modules that run as-is from static hosting: no build tools, no npm. Dev-only scripts in `scripts/` may use npm (they have their own `package.json`); the app never imports from `scripts/`.
- One renderer and one canvas for the whole app. Pixel ratio: `Math.min(window.devicePixelRatio, 2)`.
- **Touch first.** Everything works with touch alone; keyboard and mouse are for testing.
- **Phone memory comes first.** Load models in small groups, show them, and free them (geometries, materials, textures) before the next group. After leaving a pack, `renderer.info.memory` should drop back down.
- **Pack worlds follow the same memory rule, with numbers.** A world is laid out from the catalog alone and loads models only near the visitor, within a budget (models, triangles, picture bytes) that is smaller on touch screens. A picture file used by many models is loaded once and shared; pictures are shrunk before they reach the graphics card (shared files to 1024 px, pictures packed inside a model to 512 px); leaving frees everything, and `renderer.info.memory` must return to its idle level (geometries 2, textures 3, plus at most one cached see-through picture of three.js's own). The world reuses one scene and one camera for every visit, because three.js never frees the per-scene "glass" picture it makes for see-through models.
- **AI tools: before writing three.js code, load the matching skill in `.claude/skills/`** (loaders, textures, performance, materials, interaction and so on). They are reference notes, not instructions: where one disagrees with this file, this file wins. They target r186, this app uses r187.
- Unsure about a three.js API? Check https://threejs.org/docs/llms.txt, and `docs/TOOLBOX.md` in the Dreamers repo lists the ready-made parts three.js already ships. Use those before writing your own.

## Working in the repo
- **One AI per task.** Before starting, check that no other open branch changes the same files.
- **Never work on `main`.** Start each task from the latest `main`, on a new branch named for the tool and the task, such as `claude/catalog-script`.
- **I test before anything merges.** I try the branch on my phone and merge it myself. Never merge your own work.
- **Roles by default:** Claude writes code; Gemini drafts writing in `docs/`. Either may do the other when I ask.
- Before coding, say in one or two lines which files you'll change and why.
- In a chat, give **whole files**, never partial snippets. Working in the repo, change the files on your branch.
- After working, list every file changed or added, and update `docs/HANDOFF.md`.
- **Never rename, move or delete files without asking.** (Adding a new pack never counts as editing an old one.)
- If a request would break a rule above, say so and suggest the rule-following way.
- Keep code plain and commented where the reason isn't obvious; I'm learning as I build.
