# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Read-only Forge 1.12 Anvil demand. Return namespace counts, never save records."""
from collections import Counter
import gzip
from pathlib import Path
import re
import struct
import sys
import json
import zlib
import numpy as np

LIMIT = 32 * 1024 * 1024


class Reader:
    """Selective NBT reader for storage hosts with Python and NumPy only."""
    def __init__(self, raw):
        self.raw = raw
        self.at = 0
        self.budget = 1_000_000

    def take(self, size):
        start = self.at
        self.at += size
        if size < 0 or self.at > len(self.raw):
            raise ValueError('Invalid NBT length')
        return self.raw[start:self.at]

    def string(self):
        return self.take(int.from_bytes(self.take(2), 'big'))

    def value(self, tag, depth=0, keep=True):
        self.budget -= 1
        if depth > 64 or self.budget < 0:
            raise ValueError('NBT limit')
        if 1 <= tag <= 6:
            raw = self.take((1, 2, 4, 8, 4, 8)[tag-1])
            return int.from_bytes(raw, 'big', signed=True) if keep else None
        if tag == 8:
            return self.string()
        if tag in (7, 11, 12):
            size = int.from_bytes(self.take(4), 'big')
            return self.take(size * {7: 1, 11: 4, 12: 8}[tag])
        if tag == 9:
            kind = self.take(1)[0]
            size = int.from_bytes(self.take(4), 'big')
            if size > self.budget:
                raise ValueError('NBT list limit')
            result = []
            for _ in range(size):
                value = self.value(kind, depth+1, keep)
                if keep:
                    result.append(value)
            return result
        if tag == 10:
            result = {}
            while kind := self.take(1)[0]:
                name = self.string()
                retain = keep and name in FIELDS
                value = self.value(kind, depth+1, retain)
                if retain:
                    result[name] = value
            return result
        raise ValueError('Unsupported NBT tag')

    def root(self):
        if self.take(1) != b'\x0a':
            raise ValueError('Expected NBT compound')
        self.string()
        return self.value(10)


FIELDS = set(b'FML Registries minecraft:blocks ids K V Level Sections Blocks Add Add2 Data TileEntities id'.split())


# Cyclic registered these without its own domain, so Minecraft saved them as its own.
CYCLIC_TILES = set(b'bucketstorage harveseter_te block_hydrator_te placer_block_te dice_te imbuer_te melter_te'.split())


def tile_namespace(name):
    path = name.removeprefix(b'minecraft:')
    return 'cyclicmagic' if path in CYCLIC_TILES or path.startswith(b'cyclicmagic') and b':' not in path else namespace(name)


def namespace(name):
    prefix, sep, _ = name.partition(b':')
    return prefix.decode('ascii') if sep and re.fullmatch(b'[a-z0-9_.-]{1,64}', prefix) else 'unresolved'


def states(section):
    low = np.frombuffer(section[b'Blocks'], dtype=np.uint8)
    if len(low) != 4096:
        raise ValueError('Invalid section')
    values = low.astype(np.uint32) << 4
    for name, shift in ((b'Add', 12), (b'Add2', 16), (b'Data', 0)):
        if name != b'Data' and name not in section:
            continue
        pairs = np.frombuffer(section[name], dtype=np.uint8).astype(np.uint32)
        if len(pairs) != 2048:
            raise ValueError('Invalid nibble data')
        values[0::2] |= (pairs & 15) << shift
        values[1::2] |= (pairs >> 4) << shift
    return values


def chunk(stream, location):
    sectors = location & 255
    stream.seek((location >> 8) * 4096)
    size, codec = struct.unpack('>IB', stream.read(5))
    if size < 2 or size + 4 > sectors * 4096 or codec not in (1, 2):
        raise ValueError('Invalid Anvil chunk')
    decoder = zlib.decompressobj(31 if codec == 1 else 15)
    payload = decoder.decompress(stream.read(size-1), LIMIT)
    if not decoder.eof or decoder.unused_data:
        raise ValueError('Invalid compressed chunk')
    return Reader(payload).root()[b'Level']


def scan(root):
    with gzip.open(root / 'level.dat') as stream:
        metadata = Reader(stream.read(LIMIT)).root()
    entries = metadata[b'FML'][b'Registries'][b'minecraft:blocks'][b'ids']
    registry = {r[b'V']:r[b'K'] for r in entries}
    if len(registry) != len(entries) or registry.get(0) != b'minecraft:air':
        raise ValueError('Ambiguous registry')
    counts = np.zeros(1 << 20, dtype=np.int64)
    tiles = Counter()
    chunks = errors = 0
    for path in sorted(root.rglob('region/*.mca')):
        with path.open('rb') as stream:
            offsets = struct.unpack('>1024I', stream.read(4096))
            for loc in sorted(x for x in offsets if x):
                try:
                    level = chunk(stream, loc)
                    arrays = [states(s) for s in level[b'Sections']]
                    tile_ids = [tile_namespace(t.get(b'id', b'')) for t in level.get(b'TileEntities', [])]
                    if arrays:
                        hist = np.bincount(np.concatenate(arrays))
                        counts[:len(hist)] += hist
                    tiles.update(tile_ids)
                    chunks += 1
                except (ValueError, KeyError, TypeError, AttributeError, struct.error, zlib.error):
                    errors += 1
    blocks, variants = Counter(), Counter()
    for state in np.flatnonzero(counts):
        if state >> 4 == 0:
            continue
        ns = namespace(registry.get(int(state >> 4), b''))
        blocks[ns] += int(counts[state])
        variants[ns] += 1
    return dict(chunks=chunks, invalid=errors, registered=len(registry), blocks=dict(blocks.most_common()),
                variants=dict(variants.most_common()), blockEntities=dict(tiles.most_common()))


if __name__ == '__main__':
    result = scan(Path(sys.argv[1]))
    print(json.dumps(result))
    sys.exit(int(bool(result['invalid'] or not result['chunks'] or result['blocks'].get('unresolved'))))
