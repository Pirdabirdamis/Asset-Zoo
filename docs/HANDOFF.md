# Handoff

Read this at the start of every session. Update it at the end of every session: replace "Where things stand" and "Next", and add one line to the log.

## Where things stand

- The repo holds the rules, a readme, credits, a `.gitignore` and an empty `packs/` folder (with instructions). **No packs, scripts or app yet.**
- The plan is settled with the owner: one private repo holding both the packs (CC0: Kenney, Quaternius, KayKit, kept in the makers' own arrangement) and the zoo app, so the zoo can show models straight from the packs. Because every pack is CC0, the repo could be made public later for free GitHub Pages hosting. That is the owner's call; it starts private.

## Next

1. **Owner uploads the first pack** (see `packs/README.md`): a zip on a branch called `inbox`. A small Kenney kit is a good first one. Tell Claude the pack's name and where it came from.
2. **Catalog script** (`scripts/`, run in a cloud session): scan a pack, read every glTF/GLB, record real size, triangles, textures, animations and flags for oddities, render a thumbnail for each model, and write `catalog/<author>-<pack>.json`. The catalog format will be designed against the first real pack, not guessed.
3. **Zoo app** (`index.html`, `src/`), in this order:
   1. A browser: choose a pack, see a thumbnail grid, tap a model to see its details.
   2. A walkable gallery per pack, at true size beside the player, loading in small groups and freeing memory on exit.
   3. A pick list: tapping a model adds it; the list copies out as text for Dreamers.
4. **Bridge to Dreamers** (changes in the Dreamers repo, each needing the owner's OK first):
   - "Kit files": one .glb holding several chosen models that share one texture, built from the pick list, with `Assets.get()` able to pick a model out of it by name. Kit packs share one colour atlas; one .glb per model would copy that atlas into every file and upload it to the graphics card again for each.
   - `shared/Layout.js` drawing repeated pieces as instances.
   - Edit mode (`?edit=1`) as the level designer: a palette from the picks, grid snapping, 90 degree turns, and layout text copied out for `data/layout/`.
   - Seeded scatter rules for procedural environments, using a short list of models per biome.

## Half-done or known problems

- Nothing is built, so nothing is half-done.
- **Formats:** Kenney, Quaternius and KayKit packs normally include glTF or GLB versions, which are the only ones kept. FBX can't be converted in the cloud session, so a pack that only comes as FBX would need converting elsewhere.
- **The cloud session can't download packs itself** (the makers' sites aren't on its allowed hosts, and itch.io and similar need clicks), so the owner uploads them.
- **KTX2 textures can't be made in a cloud session** (no `toktx` tool). Dreamers' final files can go through gltf.report for that if phone memory needs it.
- The first real pack decides the details: folder arrangement, how big the pile is, how long a clone or push takes.

## Log

| Date | Tool | Branch | What changed |
| --- | --- | --- | --- |
| 2026-12-14 | Claude | claude/setup | Created the repo; added rules, readme, credits, gitignore, pointer files and this handoff (no packs or code) |
