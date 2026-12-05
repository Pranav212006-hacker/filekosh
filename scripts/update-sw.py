#!/usr/bin/env python3
"""Regenerate the offline file list and version in sw.js.

Run this after changing any file:  python3 scripts/update-sw.py
"""
import hashlib, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Big optional files are cached the first time they are used instead of up front.
SKIP_DIRS = {'.git', '.github', 'android', 'scripts', 'tests', 'docs', 'vendor/tesseract', 'vendor/licenses', 'vendor/pdfjs/cmaps', 'vendor/pdfjs/wasm'}
SKIP_FILES = {'sw.js', 'README.md', 'LICENSE', '.gitignore', '.nojekyll'}

files, h = [], hashlib.sha256()
for dirpath, dirnames, filenames in os.walk(ROOT):
    rel_dir = os.path.relpath(dirpath, ROOT).replace(os.sep, '/')
    dirnames[:] = sorted(d for d in dirnames if (d if rel_dir == '.' else f'{rel_dir}/{d}') not in SKIP_DIRS)
    for name in sorted(filenames):
        rel = name if rel_dir == '.' else f'{rel_dir}/{name}'
        if rel in SKIP_FILES or name.endswith('.map') or re.match(r'google[0-9a-f]+\.html$', name):
            continue
        files.append(rel)
        with open(os.path.join(dirpath, name), 'rb') as fh:
            h.update(rel.encode()); h.update(fh.read())

sw_path = os.path.join(ROOT, 'sw.js')
sw = open(sw_path, encoding='utf-8').read()
listing = ',\n'.join(f"  './{f}'" for f in ['', *files] if True).replace("'./'", "'./'")
sw = re.sub(r"const VERSION = '[^']*';", f"const VERSION = 'fk-{h.hexdigest()[:10]}';", sw)
sw = re.sub(r"const PRECACHE = \[[\s\S]*?\n\];", "const PRECACHE = [\n" + listing + "\n];", sw)
open(sw_path, 'w', encoding='utf-8').write(sw)
print(f'{len(files)} files, version fk-{h.hexdigest()[:10]}')
