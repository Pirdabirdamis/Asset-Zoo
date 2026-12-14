# Asset Zoo

A private store of 3D model packs (Kenney, Quaternius, KayKit and others; mostly CC0) in the makers' own arrangement, plus a phone-friendly three.js app, the **Asset Zoo**, to browse them at real size and pick models for [Dreamers](https://github.com/Pirdabirdamis/Dreamers).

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

## Keeping the catalog up to date

After adding a pack with `scripts/ingest_pack.py`, run:

```
node scripts/build_catalog.mjs      # needs Node 18+ and Playwright with Chromium
```

It loads every new model in a headless browser, measures it, draws its thumbnail and writes `catalog/`. Options are listed at the top of the script.

## A private preview with no hosting

To open the zoo on a phone or iPad without hosting 480 MB of packs, make a copy that holds only the app, the catalog and the thumbnails (packed into about 25 sprite sheets: 48 files, 4 MB; the models are left out):

```
python3 scripts/make_preview.py ../zoo-preview --force      # needs Pillow
```

That folder can be published as a private page. (A published page may hold at most 512 files, which is why the thumbnails are packed into sheets.) Browsing, facts and picks work there; **View in 3D** says the file is not available. Run it again after rebuilding the catalog.

**This repo must stay private** while any pack in it is not CC0 (see RULES.md and CREDITS.md).
