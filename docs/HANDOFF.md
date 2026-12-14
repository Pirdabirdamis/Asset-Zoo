# Handoff

Read this at the start of every session. Update it at the end of every session: replace "Where things stand" and "Next", and add one line to the log.

## Where things stand

- **Four KayKit packs (all CC0, by Kay Lousberg) are in `packs/kaylousberg/`**, trimmed to their glTF/GLB files, license and `contents.png`, in the maker's own folder arrangement (about 16 MB in all):
  - `KayKit_Adventurers_2.0_FREE`: 6 rigged characters (`Characters/gltf/*.glb`), 31 weapons and gear (`Assets/gltf`), and 2 shared animation files with 26 clips (`Animations/gltf/Rig_Medium`).
  - `KayKit_Dungeon_Pack_1.1_FREE`: 211 modular dungeon pieces: banners, floors, walls, stairs, tables, trunks, bottles, candles, barrels and more.
  - `KayKit_Furniture_Bits_1.0_FREE`: 53 models.
  - `KayKit_ResourceBits_1.0_FREE`: 76 models.
- Every kept file is byte-identical to the maker's, and **all 379 models load with three.js r187 without errors** (tested in headless Chromium).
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

## Next

1. **Owner merges `claude/packs-kaykit`** (it includes the setup branch). If they'd rather keep the zips, the commit that removes them can be dropped.
2. **More packs:** Kenney and Quaternius are still to come (the owner has a Quaternius pack, "Stylized Nature MegaKit [Standard]", with `glTF`, `Textures`, `OBJ`, `FBX` and `FBX (Unity)` folders, and some zips are still around 80 MB after trimming by hand, so a Drive link is the way). Their folder arrangements will differ, so check the ingest report each time.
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
