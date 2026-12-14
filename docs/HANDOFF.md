# Handoff

Read this at the start of every session. Update it at the end of every session: replace "Where things stand" and "Next", and add one line to the log.

## Where things stand

- **Seven packs (all CC0) are in `packs/`**, trimmed to their glTF/GLB files, licenses and overview pictures, in the makers' own folder arrangements (about 170 MB in all). Four are KayKit, by Kay Lousberg, in `packs/kaylousberg/`:
  - `KayKit_Adventurers_2.0_FREE`: 6 rigged characters (`Characters/gltf/*.glb`), 31 weapons and gear (`Assets/gltf`), and 2 shared animation files with 26 clips (`Animations/gltf/Rig_Medium`).
  - `KayKit_Dungeon_Pack_1.1_FREE`: 211 modular dungeon pieces: banners, floors, walls, stairs, tables, trunks, bottles, candles, barrels and more.
  - `KayKit_Furniture_Bits_1.0_FREE`: 53 models.
  - `KayKit_ResourceBits_1.0_FREE`: 76 models.
- And three by Quaternius, in `packs/quaternius/` (each is the free part of a larger paid pack). `Stylized Nature MegaKit[Standard]`: 68 nature models in `glTF` (5 each of common, dead, pine and twisted trees, 10 rock-path pieces, 11 pebbles, 3 rocks, flowers, grass, plants, bushes, clover, mushrooms, petals and a fern), 47.5 MB kept out of a 116 MB zip, plus four preview pictures. `Medieval Village MegaKit[Standard]`: 176 modular building pieces in `glTF` (39 roof pieces, 20 walls, 20 overhangs, 12 floors, 19 stairs, doors, windows, shutters, balconies and 23 props), 57.8 MB kept out of a 166 MB zip; the largest piece is 15.7 m long. `Fantasy Props MegaKit[Standard]`: 94 props (anvil, barrels, beds, books, bookcases, bottles, candles, a cauldron and more) in `Exports/glTF`, plus `License_Standard.txt` and three preview pictures. It is the free part of a larger paid pack. 43.5 MB kept out of a 155 MB zip.
- Every kept file is byte-identical to the maker's, and **all 717 models load with three.js r187 without errors** (tested in headless Chromium).
- **A pack can now arrive as a Google Drive share link.** The session's environment ("Dreamers and Asset Zoo") allows `drive.google.com` and `drive.usercontent.google.com`. Download with `curl -L "https://drive.usercontent.google.com/download?id=<FILE_ID>&export=download&confirm=t"` into a scratch folder, then run `python3 scripts/ingest_pack.py <zip> <maker>`. The Dungeon pack came this way: its Drive copy was cut off (an interrupted upload), and the script rescued all 1,303 files, each matching its stored checksum.
- `scripts/ingest_pack.py` (standard library only): keeps the models and exactly the `.bin` and texture files they point at, plus the license and overview picture, and refuses to overwrite. It reproduced my hand-made trims of the first three packs exactly.
- The first three zips were uploaded straight to `main` (two at the top, one in a folder named `Inbox`, plus a one-line `Inbox/Blah` test file). They were unzipped and then removed in a separate commit on branch `claude/packs-kaykit`; git history still has them.
- The repo has rules, readme, credits and `.gitignore`. **No catalog script or zoo app yet.**
- The plan is settled with the owner: one private repo holding both the packs and the zoo app, so the zoo can show models straight from the packs. All packs are CC0, so the repo could be made public later for free GitHub Pages hosting. That is the owner's call; it starts private.

## What the first packs teach us (for the catalog and zoo design)

- **Each pack shares one texture.** Furniture Bits uses `furniturebits_texture.png`, Resource Bits uses `resource_bits_texture.png`, and each of the 53 or 76 models points at that one file. Loaded one by one, every model would decode and upload its own copy. The zoo should load a texture once and share it, and Dreamers needs "kit files" (one .glb with several chosen models sharing one texture) before it uses many of them.
- **KayKit runs at roughly double real-world size.** The six characters are 2.2 to 2.65 m tall, a large barrel is 2 m tall, Dungeon pillars are 4 m, furniture runs 0.5 to 3.1 m, resources 0.15 to 1.7 m. Dreamers uses 1 unit = 1 meter at human scale, so each pack needs a scale factor, which the catalog should record. The zoo should show a person-sized marker beside each model.
- **The Dungeon pack is modular on a 4 m grid.** `floor_tile_large` is 4 x 4 m, wall and stair pieces are multiples of 4 m (a stair run is 5 x 5.1 x 4 m), pillars 4 m tall. Edit mode as a level designer should snap to that grid and turn in 90 degree steps. The largest piece is 8.1 m long.
- **Pivots are not always at the base.** Lowest point more than 5 cm from the origin: 30 of 39 Adventurers files (weapons are held by the grip), 84 of 211 dungeon pieces, 16 of 53 furniture, 15 of 76 resources. The catalog flags these; the pack files stay untouched, and the offset is applied when a model is picked.
- **Characters and animations are separate files.** The characters carry a skeleton and no clips; the two `Rig_Medium` files carry 15 and 11 clips for the same skeleton. Playing one on a character needs the clips from one file applied to the model from another.
- Character `.glb` files embed their texture, so the PNGs beside them were duplicates and are not kept. Everything else is `.gltf` plus `.bin` plus a shared PNG.
- Triangle counts are low: 20 to 8,900 per model.
- **The Quaternius Fantasy Props MegaKit is a "trim sheet" kit with PBR textures.** Four trim sets (Metal, Furniture, Props, Cloth), each with three 2048 x 2048 textures (BaseColor, Normal, ORM = occlusion, roughness and metal in one), plus a 4096 x 4096 page-noise texture. The sets are shared: Metal by 60 models, Furniture by 41, Props by 39, Cloth by 10. At full size all twelve textures would take roughly 270 MB of graphics memory on a phone, which is far too much. Dreamers should use 1024 px copies (about a quarter of that), only the trim sets a place needs, and shared texture objects, which is another reason for kit files. It is at real-world scale (0.07 to 3.0 m), and only 17 of its 94 models have the pivot off the base.
- **The Medieval Village MegaKit uses nine trim sets**, mostly 2048 x 2048 with a normal map and a base-colour map (and roughness or ORM) each: WoodTrim is used by 136 of its 176 models, Plaster by 47, RockTrim 26, Brick 23, RoundTiles 19, UnevenBrick 18, MetalOrnaments 9 (1024 px), VineLeaf 6 (512 px), RedBrick 1. Same lesson as above: share them, shrink them, and load only what a place needs. 82 of its 176 pivots are off the base (corner pieces and modular parts).
- **The Stylized Nature MegaKit is oversized and stylized.** Common and pine trees are 7 to 10 m tall, dead trees 9.5 to 16 m, twisted trees 16 to 19 m, flowers about 2 to 2.5 m, grass clumps 1.3 to 1.9 m, bushes 2 m, mushrooms 0.8 to 1.4 m, pebbles 0.3 to 0.5 m, rock-path pieces 1 to 2 m. Triangles run from 13 to 10,100 per model (149,000 for all 68), and 30 of 68 pivots are off the base. The trees carry the weight: each tree type has a 2048 x 2048 bark texture and a 2048 x 2048 normal map (4 to 5.5 MB each), the leaves are 2048 or 1024 px, and the path rocks, rocks, flowers, grass and mushrooms are 512 to 2048 px. It suits the fog land and the Nature wing's instanced forest (EVER_GARDEN.md asks for 5 to 8 plant types), at 1024 px and with a scale factor.
- **A long load test fails for a reason that matters to the zoo.** Loading all 176 Medieval models one after another in a single page made later texture requests fail with a network error, even though each model loads fine, and even when each model's textures were freed straight after. In fresh pages of 20 models, all 176 load with no errors. So the files are good, but decoding hundreds of 2048 px textures in one page runs into a resource limit. The zoo has to load in small groups, load each shared texture once, and free promptly, and the pack-level load test should run in batches.
- Quaternius zips have no top-level folder, so the pack folder is named after the zip file (`Fantasy Props MegaKit[Standard]`, with a space and brackets in it). Paths like that need encoding in URLs; the load test does this and it works.

## Next

1. **Owner merges `claude/packs-kaykit`** (it includes the setup branch). If they'd rather keep the zips, the commit that removes them can be dropped.
2. **More packs:** Kenney, and any more Quaternius or KayKit packs. Send each as a Drive link. After a pack is confirmed in, the owner should turn that link's sharing off. Folder arrangements differ between makers, so check the ingest report each time (the kept folders, any model name that appears in two folders, and any file a model needs that is missing).
3. **Catalog script** (`scripts/`, run in a cloud session): for each pack, load every glTF/GLB and record name, pack, path, category (from the folder or name), real size, triangles, texture, clips and the flags above, render a thumbnail for each model, and write `catalog/<pack>.json`. Designed against the four real packs now in the repo.
4. **Zoo app** (`index.html`, `src/`), in this order:
   1. A browser: choose a pack, see a thumbnail grid, tap a model for its details.
   2. A walkable gallery per pack at true size beside a person-sized marker, loading in small groups, sharing each pack's texture, and freeing memory on exit.
   3. A pick list: tapping a model adds it; the list copies out as text for Dreamers.
5. **Bridge to Dreamers** (changes in the Dreamers repo, each needing the owner's OK first): kit files and `Assets.get()` picking a model out of one by name; `shared/Layout.js` drawing repeated pieces as instances; edit mode (`?edit=1`) as the level designer with a palette from the picks, grid snapping and 90 degree turns; seeded scatter rules for procedural environments.

## Half-done or known problems

- Nothing is half-done.
- **Formats:** all four packs include glTF/GLB. FBX can't be converted in a cloud session, so a pack that only comes as FBX would need converting elsewhere.
- **Download hosts:** only the two Google Drive hosts are allowed beyond the defaults. The makers' own sites (Kenney, Quaternius, itch.io) are not, so packs come from the owner's Drive or an upload.
- **KTX2 textures can't be made in a cloud session** (no `toktx` tool). Dreamers' final files can go through gltf.report for that if phone memory needs it.
- A zip over 25 MB can't go through GitHub's browser upload; the Drive link avoids that (see `packs/README.md`).
- The Drive connector in Claude is not signed in, so Drive files are fetched only by share link, not by name.
- The test harness (headless Chromium, with the three.js CDN answered from a local npm copy) lives in a scratch folder that is lost when a cloud session ends. `docs/HANDOFF.md` in the Dreamers repo describes how to rebuild it. A model-loading check (load every .glb/.gltf with `GLTFLoader` in the harness and report size, triangles and pivot) found no failures on any pack.

## Log

| Date | Tool | Branch | What changed |
| --- | --- | --- | --- |
| 2026-12-14 | Claude | claude/setup | Created the repo; added rules, readme, credits, gitignore, pointer files and this handoff (no packs or code) |
| 2026-12-14 | Claude | claude/packs-kaykit | Sorted the uploaded zips into `packs/kaylousberg/` (3 KayKit packs, glTF only, all 168 models load), removed the zips, softened the zip rule, wrote the pack notes |
| 2026-12-14 | Claude | claude/packs-kaykit | Added `scripts/ingest_pack.py` (with rescue for cut-off zips) and the KayKit Dungeon Pack from a Drive link (211 models; 379 models in all, all load); added the Drive-link route to the pack notes |
| 2026-12-14 | Claude | claude/packs-kaykit | Added Quaternius Stylized Nature MegaKit [Standard] from a Drive link (68 models, 47.5 MB of 116 MB kept; 717 models in all, all load in batches); noted its oversized scale |
| 2026-12-14 | Claude | claude/packs-kaykit | Added Quaternius Medieval Village MegaKit [Standard] from a Drive link (176 models, 57.8 MB of 166 MB kept; 649 models in all, all load in batches); noted its trim sets and the long-load-test limit |
| 2026-12-14 | Claude | claude/packs-kaykit | Added Quaternius Fantasy Props MegaKit [Standard] from a Drive link (94 models, 43.5 MB of 155 MB kept; 473 models in all, all load); noted its trim-sheet textures |
