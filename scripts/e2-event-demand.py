# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Count Forge references in subscriber classes. No class loading or code extraction."""
from collections import Counter
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile

EVENT = re.compile(rb'net/minecraftforge/(?:fml/common/gameevent|event)/[A-Za-z0-9_/$]+')
SUBSCRIBE = b'net/minecraftforge/fml/common/eventhandler/SubscribeEvent'


def references(jar):
    found = set()
    with ZipFile(jar) as archive:
        for entry in archive.infolist():
            if not entry.filename.endswith('.class'):
                continue
            if entry.file_size > 16 * 1024 * 1024:
                raise ValueError('Oversized class entry')
            data = archive.read(entry)
            if SUBSCRIBE not in data:
                continue
            found.add('SubscribeEvent')
            for ref in EVENT.findall(data):
                found.add(ref.decode('ascii').removeprefix('net/minecraftforge/'))
    return found


if __name__ == '__main__':
    jars = sorted(Path(sys.argv[1]).glob('*.jar'))
    if not jars:
        sys.exit('Supply a directory containing the reference JARs')
    counts = Counter()
    for jar in jars:
        counts.update(references(jar))
    print(json.dumps({'jars': len(jars), 'subscriberReferences': counts.pop('SubscribeEvent', 0),
                      'events': dict(sorted(counts.items(), key=lambda pair: (-pair[1], pair[0])))}, indent=2))
