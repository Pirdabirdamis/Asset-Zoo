# Handoff

Read this at the start of every session. Update it at the end of every session: replace "Where things stand" and "Next", and add one line to the log.

## Where things stand

- **Three KayKit packs (all CC0, by Kay Lousberg) are in `packs/kaylousberg/`**, trimmed to their glTF/GLB files, license and `contents.png`, in the maker's own folder arrangement:
  - `KayKit_Adventurers_2.0_FREE`: 6 rigged characters (`Characters/gltf/*.glb`), 31 weapons and gear (`Assets/gltf`), and 2 shared animation files with 26 clips (`Animations/gltf/Rig_Medium`).
  - `KayKit_Furniture_Bits_1.0_FREE`: 53 models.
  - `KayKit_ResourceBits_1.0_FREE`: 76 models.
- About 9 MB in total (the zips were 25 MB). Every kept file is byte-identical to the original, and **all 168 models load with three.js r187 without errors** (tested in headless Chromium).
- The owner uploaded the three zips straight to `main` (two at the top, one in a folder named `Inbox`, plus a one-line `Inbox/Blah` test file). They were unzipped and then removed in a separate commit on branch `claude/packs-kaykit`; git history still has them.
- The repo has rules, readme, credits and `.gitignore`. **No catalog script or zoo app yet.**
- The plan is settled with the owner: one private repo holding both the packs and the zoo app, so the zoo can show models straight from the packs. All packs are CC0, so the repo could be made public later for free GitHub Pages hosting. That is the owner's call; it starts private.

## What the first packs teach us (for the catalog and zoo design)

- **Each pack shares one texture.** Furniture Bits uses `furniturebits_texture.png`, Resource Bits uses `resource_bits_texture.png`, and each of the 53 or 76 models points at that one file. Loaded one by one, every model would decode and upload its own copy. The zoo should load a texture once and share it, and Dreamers needs "kit files" (one .glb with several chosen models sharing one texture) before it uses many of them.
- **Scale differs from the house rule (1 unit = 1 meter, human sized).** The six characters are 2.2 to 2.65 m tall, so they need scaling down for Dreamers. Furniture runs 0.5 to 3.1 m, resources 0.15 to 1.7 m. The catalog should record the size and the zoo should show a person-sized marker beside each model.
- **Pivots are not always at the base.** Lowest point more than 5 cm from the origin: 30 of 39 Adventurers files (weapons are held by the grip), 16 of 53 furniture, 15 of 76 resources. The catalog flags these; the pack files stay untouched, and the offset is applied when a model is picked.
- **Characters and animations are separate files.** The characters carry a skeleton and no clips; the two `Rig_Medium` files carry 15 and 11 clips for the same skeleton. Playing one on a character needs the clips from one file applied to the model from another.
- Character `.glb` files embed their texture, so the PNGs beside them were duplicates and are not kept. Weapons and gear are `.gltf` plus `.bin` plus a PNG.
- Triangle counts are low: 28 to 8,900 per model.

## Next

1. **Owner merges `claude/packs-kaykit`** (it includes the setup branch). If they'd rather keep the zips, the last commit (the removal) can be dropped.
2. **Catalog script** (`scripts/`, run in a cloud session): for each pack, load every glTF/GLB and record name, pack, path, category (from the folder), real size, triangles, texture, clips and the flags above, render a thumbnail for each model, and write `catalog/<pack>.json`. Designed against the three real packs now in the repo.
3. **Zoo app** (`index.html`, `src/`), in this order:
   1. A browser: choose a pack, see a thumbnail grid, tap a model for its details.
   2. A walkable gallery per pack at true size beside a person-sized marker, loading in small groups, sharing each pack's texture, and freeing memory on exit.
   3. A pick list: tapping a model adds it; the list copies out as text for Dreamers.
4. **Bridge to Dreamers** (changes in the Dreamers repo, each needing the owner's OK first): kit files and `Assets.get()` picking a model out of one by name; `shared/Layout.js` drawing repeated pieces as instances; edit mode (`?edit=1`) as the level designer with a palette from the picks, grid snapping and 90 degree turns; seeded scatter rules for procedural environments.
5. **More packs:** Kenney and Quaternius are still to come. Their folder arrangements will differ.

## Half-done or known problems

- Nothing is half-done.
- **Formats:** all three packs include glTF/GLB. FBX can't be converted in a cloud session, so a pack that only comes as FBX would need converting elsewhere.
- **The cloud session can't download packs itself** (the makers' sites aren't on its allowed hosts), so the owner uploads them. Direct download links could work if the owner approves the host.
- **KTX2 textures can't be made in a cloud session** (no `toktx` tool). Dreamers' final files can go through gltf.report for that if phone memory needs it.
- A zip over 25 MB can't go through GitHub's browser upload; see `packs/README.md` for what to do.
- The test harness (headless Chromium, with the three.js CDN answered from a local npm copy) lives in a scratch folder that is lost when a cloud session ends. `docs/HANDOFF.md` in the Dreamers repo describes how to rebuild it.

## Log

| Date | Tool | Branch | What changed |
| --- | --- | --- | --- |
| 2026-12-14 | Claude | claude/setup | Created the repo; added rules, readme, credits, gitignore, pointer files and this handoff (no packs or code) |
| 2026-12-14 | Claude | claude/packs-kaykit | Sorted the uploaded zips into `packs/kaylousberg/` (3 KayKit packs, glTF only, all 168 models load), removed the zips, softened the zip rule, wrote the pack notes |
