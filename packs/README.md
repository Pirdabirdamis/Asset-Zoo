# Packs

One folder per pack, kept the way its maker arranged it:

```
packs/
  kenney/
    nature-kit/            <- the pack's own folders and files, untouched
      License.txt
      Models/GLTF format/...
  quaternius/
    ...
  kaylousberg/             <- KayKit packs
    ...
```

## Adding a pack

1. Upload the pack's **zip** to a branch called `inbox` (GitHub: create the branch from the branch menu, then Add file, then Upload files). A zip over 25 MB can't go through the browser; use Working Copy for those.
2. Tell Claude the pack's name and where it came from.
3. Claude unzips it on a new branch from `main` with only the glTF files and the license, adds a row to `CREDITS.md`, and builds its catalog. The zip itself never enters `main`. You merge the branch after trying it.

Packs are never edited. If a model needs changing, the change happens on a copy when it is picked for a game.
