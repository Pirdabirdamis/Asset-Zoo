# Packs

One folder per pack, kept the way its maker arranged it. The pack folder keeps the maker's own name, and inside it the maker's own folders stay as they were:

```
packs/
  kaylousberg/                          <- the maker (KayKit is by Kay Lousberg)
    KayKit_Furniture_Bits_1.0_FREE/     <- the pack, named as its zip named it
      License.txt
      contents.png                      <- the pack's own overview picture
      Assets/gltf/                      <- the models (.gltf + .bin + the shared texture)
    KayKit_Adventurers_2.0_FREE/
      Assets/gltf/  Characters/gltf/  Animations/gltf/Rig_Medium/
  quaternius/
    Fantasy Props MegaKit[Standard]/    <- Quaternius zips have no top folder, so the zip's name is used
      License_Standard.txt
      Exports/glTF/
  kenney/ ...
```

## What stays in a pack
The glTF/GLB models (with the `.bin` and texture files they use), the license, and the pack's `contents.png` if it has one. The FBX, OBJ, Blender and Unity copies, sample pictures and web shortcuts are left out, because they are the same models again and would only make the repo large. Nothing that stays is changed: every file is byte-for-byte what the maker made.

## Easiest: a Google Drive link

No size limit and no slimming on the iPad.

1. Put the original, untouched zip in Google Drive.
2. Press and hold it, tap Share, set access to **Anyone with the link** (Viewer), and copy the link. Share each zip on its own, not a whole folder.
3. Paste the link to Claude and say what the pack is called.
4. Claude downloads it, runs `scripts/ingest_pack.py` (keeps only the models and the files they need, checks every file is byte-for-byte the maker's, and rescues a zip that was cut off), checks that every model loads, and puts it on a branch.
5. When Claude says it's in, turn the link sharing off.

If the zip looks smaller in Drive than on your iPad (Get Info shows the size), the upload was probably interrupted. Claude can usually still rescue it, but re-uploading is safer.

## Other ways to send a pack

1. Upload the pack's **zip** to GitHub. The tidy way is a branch called `inbox` (open the branch menu at the top left, type `inbox`, choose "Create branch"), then Add file, then Upload files. If branches are fiddly, upload it anywhere on `main`: Claude will sort it out.
2. Tell Claude the pack's name and where it came from.
3. Claude unzips it on a new branch with only the glTF files and the license, adds a row to `CREDITS.md`, checks that every model loads, and removes the zip in a commit of its own. You try the branch and merge it.

Every pack's license is read when it arrives. Most are CC0. Every pack now in the repo is CC0. A pack under another license (for example the Quaternius Asset License) may still be used in the game, but it is flagged in `CREDITS.md`, and while one is in the repo or its history the repo stays private and the zoo is never hosted publicly (see `RULES.md`).

## Slimming a big zip on the iPad

GitHub's browser upload takes files up to 25 MB. Most of a pack's weight is the formats we don't keep, so slimming it is usually enough. The glTF part of a KayKit pack is only a few MB.

1. **Unzip.** In the Files app, tap the zip. A folder with the same name appears next to it. Leave the original zip alone until the end.
2. **Look inside.** Open the folder and find the model folders. They're named after their format: `gltf` or `glb` (keep), and `fbx`, `obj`, `blend`, `dae`, `unity`, `unreal` or `source` (delete). Packs vary, so if you're unsure, send me the folder names and sizes.
3. **Delete the copies you don't need.** Tap Select (top right), tick the FBX, OBJ, Blender, Unity, Unreal and Source folders, and tap Delete. Do this only in the unzipped folder.
4. **Keep:** the glTF/GLB folder with everything inside it (textures sit beside the models or in a subfolder), the license file (`License.txt`), and the pack's overview picture if it has one (`contents.png` or `Preview`). Big "Samples" or "Previews" folders of pictures can go too.
5. **Check the size.** Press and hold the folder, tap Get Info, and look at "Size". Aim for under about 20 MB.
6. **Compress.** Press and hold the folder and tap Compress. A zip appears. Rename it to the pack's name (for example `kenney_nature-kit.zip`).
7. **Upload.** On GitHub, open this repo, switch to the `inbox` branch (or stay on `main`), tap Add file, then Upload files, choose the zip, and tap Commit changes.
8. **Still over 25 MB?** Put half of the model folders in one zip and half in another (`name-part1.zip`, `name-part2.zip`) and upload both. Tell me they belong together and I'll join them. If even that is awkward, send me the pack's direct download link instead.

Packs are never edited. If a model needs changing, the change happens on a copy when it is picked for a game.
