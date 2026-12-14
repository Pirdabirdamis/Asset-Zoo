#!/usr/bin/env python3
"""Add a model pack to packs/ from its zip, keeping only what the game needs.

    python3 scripts/ingest_pack.py <pack.zip> <maker-folder> [--dry-run]

    example: python3 scripts/ingest_pack.py KayKit_Dungeon_Pack_1.1_FREE.zip kaylousberg

What it does (see RULES.md, "Packs"):
  1. Unzips into a temporary folder (refusing any unsafe path inside the zip).
     A damaged zip (for example an interrupted upload) is rescued file by file,
     each checked against its stored checksum.
  2. Finds every .gltf and .glb model, and for each .gltf the .bin and texture
     files it points at. That is the whole keep-list: it works for any maker's
     folder arrangement, with no guessing at folder names.
  3. Also keeps the license file(s) and the pack's overview picture at the top.
  4. Copies the keepers into packs/<maker-folder>/<pack-folder>/ with the same
     relative paths, so the maker's arrangement is untouched.
  5. Checks every copied file is byte-for-byte what the maker made.
  6. Prints a report: what was kept, what was left out, and anything odd.

Standard library only. It never changes anything outside packs/.
"""
import argparse
import hashlib
import json
import re
import shutil
import struct
import sys
import tempfile
import urllib.parse
import zipfile
import zlib
from pathlib import Path

LICENSE_NAME = re.compile(r'(licen[cs]e|readme|credits?)', re.I)
LICENSE_EXT = {'.txt', '.md', '.pdf', ''}
COVER_NAME = re.compile(r'^(contents?|overview|cover|preview[ _]?\d*)\.(png|jpe?g)$', re.I)
COVER_MAX_BYTES = 3 * 1024 * 1024
JUNK_PARTS = {'__MACOSX'}
JUNK_NAMES = {'.DS_Store', 'Thumbs.db', 'desktop.ini'}


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def check_name(name):
    parts = Path(name).parts
    if name.startswith('/') or '..' in parts or (parts and ':' in parts[0]):
        sys.exit(f'Unsafe path inside the zip, stopping: {name}')


def recover_extract(zip_path, out):
    """Rescue a zip whose table of contents is missing or cut off (for example an
    interrupted upload). The files are stored one after another, each with its
    own header, so they can be read in order. Every file is checked against the
    checksum stored in its header; one that fails is reported and skipped."""
    data = Path(zip_path).read_bytes()
    pos = good = 0
    problems = []
    while pos + 30 <= len(data) and data[pos:pos + 4] == b'PK\x03\x04':
        _, _, flags, method, _, _, crc, csize, usize, nlen, elen = struct.unpack('<4sHHHHHIIIHH', data[pos:pos + 30])
        name = data[pos + 30:pos + 30 + nlen].decode('utf-8', 'replace')
        start = pos + 30 + nlen + elen
        if flags & 8 and csize == 0:
            problems.append(f'{name}: sizes are stored after the data, cannot rescue the rest')
            break
        end = start + csize
        pos = end
        check_name(name)
        if name.endswith('/'):
            (out / name).mkdir(parents=True, exist_ok=True)
            continue
        if end > len(data):
            problems.append(f'{name}: the file is cut off here')
            break
        raw = data[start:end]
        content = raw if method == 0 else zlib.decompress(raw, -15) if method == 8 else None
        if content is None or len(content) != usize or zlib.crc32(content) & 0xFFFFFFFF != crc:
            problems.append(f'{name}: failed its checksum, skipped')
            continue
        target = out / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)
        good += 1
    print(f'RESCUED a damaged zip: {good} files recovered, each matching its stored checksum; {len(problems)} problem(s)')
    for problem in problems:
        print('  PROBLEM:', problem)
    return not problems


def safe_extract(zip_path, out):
    try:
        with zipfile.ZipFile(zip_path) as z:
            for name in z.namelist():
                check_name(name)
            z.extractall(out)
    except zipfile.BadZipFile:
        print('The zip file is damaged (its table of contents is missing or cut off). Trying to rescue it...')
        recover_extract(zip_path, out)


def find_root(extracted, zip_stem):
    """The pack folder: the zip's single top folder if it has one."""
    entries = [p for p in extracted.iterdir() if p.name not in JUNK_PARTS and p.name not in JUNK_NAMES]
    if len(entries) == 1 and entries[0].is_dir():
        return entries[0], entries[0].name
    return extracted, zip_stem


def is_junk(path):
    return any(part in JUNK_PARTS for part in path.parts) or path.name in JUNK_NAMES


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('zip')
    ap.add_argument('maker', help='folder under packs/, such as kaylousberg, kenney or quaternius')
    ap.add_argument('--dry-run', action='store_true', help='report only; copy nothing')
    ap.add_argument('--packs-dir', default='packs')
    args = ap.parse_args()

    zip_path = Path(args.zip)
    with tempfile.TemporaryDirectory(prefix='pack-') as tmp:
        tmp = Path(tmp)
        safe_extract(zip_path, tmp)
        root, pack_name = find_root(tmp, zip_path.stem)

        everything = [p for p in root.rglob('*') if p.is_file() and not is_junk(p.relative_to(root))]
        models = [p for p in everything if p.suffix.lower() in ('.gltf', '.glb')]
        if not models:
            sys.exit('No .gltf or .glb files found in this zip. (FBX-only packs need converting elsewhere.)')

        keep, problems = set(models), []
        for model in models:
            if model.suffix.lower() != '.gltf':
                continue
            try:
                data = json.loads(model.read_text(encoding='utf-8'))
            except (OSError, ValueError) as err:
                problems.append(f'{model.relative_to(root)}: could not read ({err})')
                continue
            for item in data.get('buffers', []) + data.get('images', []):
                uri = item.get('uri')
                if not uri or uri.startswith('data:'):
                    continue
                target = (model.parent / urllib.parse.unquote(uri)).resolve()
                try:
                    target.relative_to(root.resolve())
                except ValueError:
                    problems.append(f'{model.relative_to(root)} points outside the pack: {uri}')
                    continue
                if target.is_file():
                    keep.add(target)
                else:
                    problems.append(f'{model.relative_to(root)} needs {uri}, which is not in the zip')

        for p in everything:
            if p.parent == root and p.suffix.lower() in LICENSE_EXT and LICENSE_NAME.search(p.stem):
                keep.add(p)
            if p.parent == root and COVER_NAME.match(p.name) and p.stat().st_size <= COVER_MAX_BYTES:
                keep.add(p)

        # Report
        kept_bytes = sum(p.stat().st_size for p in keep)
        all_bytes = sum(p.stat().st_size for p in everything)
        left = [p for p in everything if p not in keep]
        by_ext = {}
        for p in left:
            by_ext.setdefault(p.suffix.lower() or '(none)', [0, 0])
            by_ext[p.suffix.lower() or '(none)'][0] += 1
            by_ext[p.suffix.lower() or '(none)'][1] += p.stat().st_size
        stems = {}
        for m in models:
            stems.setdefault(m.stem.lower(), []).append(str(m.parent.relative_to(root)))
        dupes = {s: d for s, d in stems.items() if len(d) > 1}

        print(f'Pack: {pack_name}')
        print(f'  whole zip: {len(everything)} files, {all_bytes / 1048576:.1f} MB')
        print(f'  kept:      {len(keep)} files, {kept_bytes / 1048576:.1f} MB '
              f'({len(models)} models: {sum(p.suffix.lower() == ".gltf" for p in models)} .gltf, '
              f'{sum(p.suffix.lower() == ".glb" for p in models)} .glb)')
        print('  left out:  ' + ', '.join(f'{n} {ext} ({b / 1048576:.1f} MB)' for ext, (n, b) in sorted(by_ext.items(), key=lambda kv: -kv[1][1])[:8]))
        folders = sorted({str(p.parent.relative_to(root)) for p in keep})
        print('  kept folders: ' + ', '.join(folders))
        if dupes:
            print(f'  NOTE: {len(dupes)} model names appear in more than one folder (for example '
                  f'{next(iter(dupes))}: {next(iter(dupes.values()))}). Both are kept; ask before dropping one.')
        for problem in problems:
            print('  PROBLEM:', problem)

        if args.dry_run:
            print('Dry run: nothing copied.')
            return 1 if problems else 0

        dest = Path(args.packs_dir) / args.maker / pack_name
        if dest.exists():
            sys.exit(f'{dest} already exists. Not overwriting. Remove it first if you mean to replace it.')
        for p in sorted(keep):
            target = dest / p.relative_to(root)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(p, target)

        bad = [p for p in keep if sha256(p) != sha256(dest / p.relative_to(root))]
        print(f'  copied to {dest}: byte-for-byte check of {len(keep)} files, {len(bad)} differ')
        if bad or problems:
            return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
