# Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Read-only artwork inventory. Run beside a trusted server installation, without loading mods."""
import hashlib
import json
from pathlib import Path
import sys
import zipfile


def index(folder):
    records = {}
    for jar in sorted(folder.glob('*.jar')):
        if jar.is_symlink() or not zipfile.is_zipfile(jar):
            continue
        with zipfile.ZipFile(jar) as archive:
            pngs = [p for p in archive.namelist() if p.startswith('assets/') and p.endswith('.png')]
        with jar.open('rb') as stream:
            digest = hashlib.sha256()
            for part in iter(lambda: stream.read(1024 * 1024), b''):
                digest.update(part)
        records[jar.name] = [digest.hexdigest(), len(pngs), sorted({p.split('/')[1] for p in pngs})]
    return records


if __name__ == '__main__':
    folder = Path(sys.argv[1])
    if not folder.is_dir():
        raise SystemExit('Expected a mods directory')
    print(json.dumps(index(folder), sort_keys=True))
