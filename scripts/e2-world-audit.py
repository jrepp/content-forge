# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Stream a legacy Anvil save audit on the storage host. Emit aggregate counts only."""
import gzip
import json
import sys
import zlib
from collections import Counter
from pathlib import Path

SECTOR = 4096
LIMIT = 32 * 1024 * 1024


def valid_payload(payload, codec):
    if codec not in (1, 2):
        return False
    decoder = zlib.decompressobj(31 if codec == 1 else 15)
    data = decoder.decompress(payload, LIMIT)
    return decoder.eof and not decoder.unused_data and data.startswith(b'\x0a') and data.endswith(b'\x00')


def region(file, counts):
    size = file.stat().st_size
    if size < 2 * SECTOR or size % SECTOR:
        counts['invalidRegions'] += 1
        return
    with file.open('rb') as stream:
        header = stream.read(SECTOR)
        occupied = {0, 1}
        for i in range(0, SECTOR, 4):
            location = int.from_bytes(header[i:i + 4], 'big')
            if not location:
                continue
            counts['chunks'] += 1
            offset, length = location >> 8, location & 255
            sectors = range(offset, offset + length)
            if not length or (offset + length) * SECTOR > size or not occupied.isdisjoint(sectors):
                counts['invalidLocations'] += 1
                continue
            occupied.update(sectors)
            stream.seek(offset * SECTOR)
            n = int.from_bytes(stream.read(4), 'big')
            if not 1 < n <= length * SECTOR - 4:
                counts['invalidLengths'] += 1
                continue
            codec = stream.read(1)
            try:
                if codec and valid_payload(stream.read(n - 1), codec[0]):
                    counts['readableChunks'] += 1
                    continue
            except zlib.error:
                pass
            counts['invalidPayloads'] += 1


def audit(root):
    counts = Counter()
    regions = list(root.rglob('region/*.mca'))
    counts['regionTrees'] = len({p.parent for p in regions})
    counts['regions'] = len(regions)
    for path in regions:
        try:
            region(path, counts)
        except OSError:
            counts['unreadableRegions'] += 1
    players = list((root / 'playerdata').glob('*.dat'))
    counts['playerSaves'] = len(players)
    for path in [root / 'level.dat', *players]:
        try:
            with gzip.open(path) as stream:
                data = stream.read(LIMIT + 1)
            if len(data) <= LIMIT and data.startswith(b'\x0a') and data.endswith(b'\x00'):
                continue
        except (OSError, EOFError, zlib.error):
            pass
        counts['invalidMetadata'] += 1
    ok = counts['chunks'] > 0 and not any(k.startswith(('invalid', 'unreadable')) for k in counts)
    return dict(containerChecksPassed=ok, **counts)


if __name__ == '__main__':
    result = audit(Path(sys.argv[1]))
    print(json.dumps(result))
    sys.exit(0 if result['containerChecksPassed'] else 1)
