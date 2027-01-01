# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Verify each offline 1493 palette against the original numeric chunk, before play."""
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
import argparse
import json
import os
from pathlib import Path
import runpy
import struct

import numpy as np

converter = runpy.run_path(str(Path(__file__).with_name('e2-convert.py')))
read = converter['read_chunk']


def unpack(section):
    palette = section['Palette']
    bits = max(4, (len(palette)-1).bit_length())
    words = np.asarray(section['BlockStates']).view('>u8')
    if len(words) != bits*64:
        raise ValueError('Invalid 1493 palette size')
    offsets = np.arange(4096, dtype=np.uint64) * bits
    indices = offsets >> 6
    shifts = offsets & 63
    values = words[indices] >> shifts
    cross = shifts + bits > 64
    values[cross] |= words[indices[cross]+1] << (64-shifts[cross])
    return values & ((1 << bits)-1)


def region(args):
    source, dest, names = args
    counts = Counter()
    samples = {}
    with source.open('rb') as src, dest.open('rb') as dst:
        old = struct.unpack('>1024I', src.read(4096))
        new = struct.unpack('>1024I', dst.read(4096))
        for before, after in zip(old, new):
            if bool(before) != bool(after):
                raise ValueError('Chunk coverage changed')
            if not before:
                continue
            doc = read(dst, after)
            if doc['DataVersion'] != 1493:
                raise ValueError('Expected an offline upgraded preview')
            current = doc['Level']
            original = None
            counts['chunks'] += 1
            for section in current['Sections']:
                palette = [str(v['Name']) for v in section['Palette']]
                if not any(v.startswith('forge_unification:recovered_legacy_') or v == 'minecraft:magenta_terracotta' for v in palette):
                    continue
                if original is None:
                    level = read(src, before)['Level']
                    if any(current[k] != level[k] for k in ('xPos', 'zPos')):
                        raise ValueError('Displaced chunk')
                    original = {int(s['Y']): s for s in level['Sections']}
                y = int(section['Y'])
                raw = converter['states']({k.encode(): v for k,v in original[y].items()})
                indices = unpack(section)
                for i, name in enumerate(palette):
                    if name == 'minecraft:magenta_terracotta':
                        expected = 159*16+2
                    elif name.startswith('forge_unification:recovered_legacy_'):
                        expected = names[name]
                    else:
                        continue
                    chosen = indices == i
                    if np.any(raw[chosen] != expected):
                        raise ValueError('Incorrect recovered cell for '+name)
                    count = int(np.count_nonzero(chosen))
                    if count:
                        counts[name] += count
                        if name not in samples:
                            index = int(np.argmax(chosen))
                            samples[name] = [int(current['xPos'])*16+index%16, y*16+index//256,
                                             int(current['zPos'])*16+index//16%16, name]
    return counts, samples


def nearby(world, cx, cz):
    # One cell per recovered ID per nearby chunk keeps live RCON traffic bounded.
    traits = world/'recovered-traits.json'
    doors = {key: spec for key,spec in json.loads(traits.read_text()).items()
             if spec.get('surface') in ('door','hatch')} if traits.is_file() else {}
    result = {}
    for x in range(cx-4, cx+5):
        for z in range(cz-4, cz+5):
            if (x-cx)**2+(z-cz)**2 > 25:
                continue
            file = world/'region'/f'r.{x//32}.{z//32}.mca'
            if not file.exists():
                continue
            with file.open('rb') as src:
                src.seek(4*(x%32+32*(z%32)))
                offset = int.from_bytes(src.read(4), 'big')
                if not offset:
                    continue
                doc = read(src, offset)
            if doc['DataVersion'] != 1493:
                raise ValueError('Expected an offline upgraded preview')
            rows = {}
            sections = {int(s['Y']):s for s in doc['Level']['Sections']}
            for section in sections.values():
                indices = unpack(section)
                for i, cell in enumerate(section['Palette']):
                    name = str(cell['Name'])
                    if name.startswith('forge_unification:recovered_legacy_') and name not in rows:
                        found = np.flatnonzero(indices == i)
                        if found.size:
                            index = int(found[0])
                            y = int(section['Y'])*16+index//256
                            expected = name
                            # Native door halves share the lower leaf's ID after chunk load.
                            if name in doors and doors[name]['surface'] == 'door' and doors[name]['meta'] & 8:
                                below = sections.get((y-1)//16)
                                if below is not None:
                                    cells = indices if below is section else unpack(below)
                                    lower = str(below['Palette'][int(cells[(index-256)%4096])]['Name'])
                                    spec = doors.get(lower)
                                    if spec and spec['door'] == doors[name]['door'] and spec['meta'] < 8:
                                        expected = lower
                            expected = doors.get(expected, {}).get('canonical', expected)
                            rows[name] = [x*16+index%16, y, z*16+index//16%16, expected]
            if rows:
                result[f'{x}.{z}'] = list(rows.values())
    return result


def main():
    root = Path(os.environ['E2_PRIVATE'])
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--near', type=int, nargs=2, metavar=('CHUNK_X','CHUNK_Z'))
    args = parser.parse_args()
    source = root/'source/world'
    home = root/'e2-1204-restored'
    world = home/'server/e2-lab'
    if args.near:
        return print(json.dumps(nearby(world, *args.near)))
    report = json.loads((home/'conversion.json').read_text())
    states = json.loads((world/'legacy-states.json').read_text())
    names = {v['id']:int(k) for k,v in states.items()}
    jobs = [(file, dest/'region'/file.name, names)
            for dim, dest in converter['migration']['dimensions'](source, world)
            for file in (source/dim/'region').glob('*.mca')]
    counts = Counter()
    samples = {}
    with ProcessPoolExecutor(7) as pool:
        for i, (result, positions) in enumerate(pool.map(region, jobs)):
            counts.update(result)
            dim = str(jobs[i][1].parent.parent.relative_to(world))
            samples.setdefault(dim, {}).update(positions)
    if counts['chunks'] != report['chunks'] or any(counts[name] != report['legacy:'+str(raw)] for name,raw in names.items()):
        raise ValueError('Missing recovered cells')
    print(json.dumps(dict(chunks=counts['chunks'], states=len(names), placements=sum(counts[k] for k in names),
                          originalMagenta=counts['minecraft:magenta_terracotta'])))
    if os.environ.get('E2_BLOCK_SAMPLES') == '1':
        os.umask(0o077)
        with (root/'block-samples.json').open('x') as output:
            json.dump(samples, output)


if __name__ == '__main__':
    main()
