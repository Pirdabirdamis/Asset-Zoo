#!/usr/bin/env python3
"""Packages the Asset Zoo browser WITHOUT the model files, for a private preview.

    python3 scripts/make_preview.py <output-folder> [--force] [--cell 192]

The result is the app (index.html, style.css, src/) plus the catalog, with the
thumbnails packed into a few sprite sheets (s/<pack number>/<sheet>.webp, 64
pictures each). That is about 50 small files instead of a thousand, which is
what a published page needs (an artifact holds at most 512 files), and it
loads faster too. Browsing, the facts and the pick list all work; "View in
3D" says the file is not available, because the 480 MB of packs are not in it.

Needs Pillow (pip install pillow). It reads catalog/ and the app files and
writes only to the output folder (which must not exist yet, unless --force).

NOTE: some packs are under licenses that forbid redistributing the files (see
CREDITS.md). The preview holds only thumbnail pictures and numbers, never the
models, but keep it private all the same.
"""
import json
import shutil
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    sys.exit('This needs Pillow: pip install pillow')

ROOT = Path(__file__).resolve().parent.parent
PER_SHEET = 64          # pictures per sheet (8 x 8)
COLUMNS = 8


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    cell = 192
    if '--cell' in sys.argv:
        cell = int(sys.argv[sys.argv.index('--cell') + 1])
        args = [a for a in args if a != str(cell)]
    if len(args) != 1:
        sys.exit(__doc__)
    out = Path(args[0]).resolve()
    if out.exists():
        if '--force' not in sys.argv:
            sys.exit(f'{out} already exists. Use --force to replace it.')
        shutil.rmtree(out)
    out.mkdir(parents=True)

    for name in ('index.html', 'style.css'):
        shutil.copy2(ROOT / name, out / name)
    shutil.copytree(ROOT / 'src', out / 'src')

    (out / 'catalog' / 'packs').mkdir(parents=True)
    index = json.loads((ROOT / 'catalog' / 'index.json').read_text())
    sheets = 0
    for p_number, header in enumerate(index['packs']):
        pack = json.loads((ROOT / 'catalog' / 'packs' / f"{header['id']}.json").read_text())
        (out / 's' / str(p_number)).mkdir(parents=True)
        models = pack['models']
        for sheet_number, start in enumerate(range(0, len(models), PER_SHEET)):
            group = models[start:start + PER_SHEET]
            cols = min(COLUMNS, len(group))
            rows = -(-len(group) // cols)
            sheet = Image.new('RGBA', (cols * cell, rows * cell), (0, 0, 0, 0))
            file = f's/{p_number}/{sheet_number}.webp'
            for i, model in enumerate(group):
                picture = Image.open(ROOT / model['thumb']).convert('RGBA').resize((cell, cell), Image.LANCZOS)
                sheet.paste(picture, ((i % cols) * cell, (i // cols) * cell))
                model['sprite'] = {'file': file, 'col': i % cols, 'row': i // cols, 'cols': cols, 'rows': rows}
                del model['thumb']
            sheet.save(out / file, 'WEBP', quality=84, alpha_quality=90, method=6)
            sheets += 1
        header.pop('cover', None)
        pack.pop('cover', None)
        (out / 'catalog' / 'packs' / f"{header['id']}.json").write_text(json.dumps(pack, separators=(',', ':')))
    (out / 'catalog' / 'index.json').write_text(json.dumps(index, separators=(',', ':')))

    files = [p for p in out.rglob('*') if p.is_file()]
    size = sum(p.stat().st_size for p in files)
    print(f'{out}: {len(files)} files ({sheets} sprite sheets), {size / 1048576:.1f} MB, {cell}px pictures')


if __name__ == '__main__':
    main()
