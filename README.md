# Asset Zoo

A store of 3D model packs (Kenney, Quaternius, KayKit, Grab3D and others; all CC0 so far) in the makers' own arrangement, plus a phone-friendly three.js app, the **Asset Zoo**, to browse them at real size and pick models for [Dreamers](https://github.com/Pirdabirdamis/Dreamers).

- **Rules for anyone (or any AI) working here:** [RULES.md](RULES.md)
- **Where the build stands:** [docs/HANDOFF.md](docs/HANDOFF.md)
- **Adding a pack:** [packs/README.md](packs/README.md)
- **Licenses and sources:** [CREDITS.md](CREDITS.md)

## Using it

The zoo is static files with no build step, but it has to be served over HTTP (opening `index.html` from disk won't work):

```
python3 -m http.server       # in this folder, then open http://localhost:8000
```

- Browse by pack, search, filter by category, sort, and tap a model for its facts and a **View in 3D** at true size beside a 1.7 m person.
- Tap the star (or "Add to picks") to pick models. **Picks** at the top copies the list as text for Dreamers.
- Without the `packs/` folder (for example a copy of just the catalog) browsing, facts and picks still work; only the 3D view says the file is not available.

## Walking inside a pack

Choose one pack and tap **Walk in** (or **Walk to it** on a model's sheet) to stand inside that pack as a small town: one district per category, every model at its true size, a 1.7 m figure at the start so size means something. Only the models near you are loaded; the rest show as a faint box of true size. Leaving gives all the memory back.

- **Touch:** put your left thumb anywhere on the left half and drag (a joystick appears) to walk; drag on the right half to look; tap a model to select it. **Run** toggles running; **Districts** jumps to a district.
- **Keyboard and mouse (for testing):** W A S D or arrows, Shift to run, drag to look, Esc to leave.
- The model in the middle of the screen (or the one you tapped) gets a card with **Pick** and **Details**. Picks go into the same list as in the browser.
- There is no collision: you can walk through things.
- A pack with **game copies** (see below; the three Quaternius packs so far) is walked with those: the same walk downloads about 60% less, and a model's card says "game copy" instead of the big-texture and pivot warnings. If a copy cannot be loaded, the original is used.
- A link such as `?world=<pack id>&focus=<model file>` opens a pack's world straight away. Add `?debug` to expose `window.__zooWorld` for tests.
- It needs the model files, so on a copy without `packs/` (such as the private preview) you can walk the layout, but models stay as boxes and a note says so.

## Game copies

`game/` holds lighter, game-ready copies of the three Quaternius packs: every picture at most 1024 px (shared files) and every model's origin on the floor, one `.glb` per model, with a `manifest.json` that records what changed. The originals in `packs/` stay exactly as the makers made them. Make or refresh them with `node scripts/make_game_copy.mjs <pack id> --force` (after `npm install` inside `scripts/`). Details: [game/README.md](game/README.md).

## Keeping the catalog up to date

After adding a pack with `scripts/ingest_pack.py`, run:

```
node scripts/build_catalog.mjs      # needs Node 18+ and Playwright with Chromium
```

It loads every new model in a headless browser, measures it, draws its thumbnail and writes `catalog/`. Options are listed at the top of the script.

## A private preview with no hosting

To open the zoo on a phone or iPad without hosting 460 MB of packs, make a copy that holds only the app, the catalog and the thumbnails (packed into about 25 sprite sheets: 48 files, 4 MB; the models are left out):

```
python3 scripts/make_preview.py ../zoo-preview --force      # needs Pillow
```

That folder can be published as a private page. (A published page may hold at most 512 files, which is why the thumbnails are packed into sheets.) Browsing, facts and picks work there; **View in 3D** says the file is not available. Run it again after rebuilding the catalog.

**This repo must stay private** while any pack in it, or in its history, is not CC0 (see RULES.md and CREDITS.md). All 14 packs now here are CC0.

## Putting it on GitHub Pages (free, opens on any phone)

Pages serves the repo's files as a website, models included, so the walkable worlds work there.

1. Make the repo public: on GitHub, Settings, General, Danger Zone, **Change visibility**. Everything in it becomes public: the packs (all CC0), the docs and the whole history.
2. Settings, **Pages**: Source "Deploy from a branch", pick the branch (`main` once merged) and folder `/ (root)`. The empty `.nojekyll` file in the repo makes Pages serve the folders exactly as they are.
3. After a few minutes the zoo is at `https://<owner>.github.io/<repo>/`. The site is about 460 MB, under Pages' 1 GB limit.

