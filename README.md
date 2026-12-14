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

**This repo must stay private** while any pack in it is not CC0 (see RULES.md and CREDITS.md).
