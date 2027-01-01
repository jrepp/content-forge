# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Write the file that tells Better Questing today's names of saved 1.12 items."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re
import runpy

import nbtlib as n

HERE = Path(__file__).parent
CONVERT = runpy.run_path(str(HERE/'e2-convert.py'))
TABLE = json.loads((HERE/'e2-item-names.json').read_text())
# Registered machines and tools that do nothing yet.
SHELLS = set(TABLE['shells'])
ICONS = runpy.run_path(str(HERE/'e2-player-items.py'))['definitions']()
# What the conversion of carried items counts when the result is the same item.
# Archive carriers, tools with stats and look-alike chisel blocks are not.
SAME = {'plainMaterialStacks', 'indexedChiselStacks', 'playerIconStacks', 'storedGoodStacks', 'replacementStacks'}


def reviewed():
    """Recreated items, by their old name. Each number was checked in the original mod."""
    names = {}
    for namespace, entries in TABLE['names'].items():
        for selector, target in entries.items():
            if not re.fullmatch(r'[a-z0-9_.]+(@[0-9]+)?', selector) or not re.fullmatch('[a-z0-9_]+:[a-z0-9_/]+', target):
                raise ValueError('Invalid item name '+selector)
            names[namespace+':'+selector] = target
    return names


def today(key, meta, registered, names):
    """Return (kind, new id), or None if the server has no such item."""
    found = identity(key, meta, registered, names)
    return ('look', found[1]) if found and found[1] in SHELLS else found


def identity(key, meta, registered, names):
    target = names.get(f'{key}@{meta}') or names.get(key)
    if target in registered:
        return 'recreated', target
    counts = Counter()
    stack = n.Compound(id=n.String(key), Damage=n.Short(meta), Count=n.Byte(1), Slot=n.Byte(0))
    if CONVERT['player_stack'](stack, counts, registered, ICONS) and SAME & set(counts) and str(stack['id']) in registered:
        return 'carried', str(stack['id'])
    look = CONVERT['legacy_id'](key, meta)
    return ('look', look) if look in registered else None


def saved_items(value):
    """Every (id, damage) in a quest book or loot file."""
    if isinstance(value, list):
        for child in value:
            yield from saved_items(child)
    elif isinstance(value, dict):
        fields = {k.rsplit(':', 1)[0]: v for k, v in value.items()}
        if isinstance(fields.get('id'), str) and 'Count' in fields:
            yield fields['id'].lower(), int(fields.get('Damage', 0))
        for child in value.values():
            yield from saved_items(child)


def mapping(files, registered, look=False):
    """Items that need an entry and have one. Vanilla items and those of the quest mod need none."""
    names, counts, items = reviewed(), Counter(), []
    saved = {pair for value in files for pair in saved_items(value)
             if pair[0].split(':')[0] not in ('minecraft', 'betterquesting', 'bq_standard') and ':' in pair[0]}
    for key, meta in sorted(saved):
        if meta == 32767:  # any damage: one entry without a number
            meta = 0
            entry = {'from': key}
        else:
            entry = {'from': key, 'damage': meta}
        found = today(key, meta, registered, names)
        counts[found[0] if found else 'missing'] += 1
        if found and (look or found[0] != 'look'):
            items.append(dict(entry, to=found[1]))
    return dict(items=items, ores=[]), counts


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('files', nargs='+', type=Path, help='quest book and loot files')
    parser.add_argument('--registry', required=True, type=Path, help='registry export of the server')
    parser.add_argument('--look', action='store_true', help='also use items that only look like the original')
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    registered = set(json.loads(args.registry.read_text())['items'])
    result, counts = mapping([json.loads(f.read_text()) for f in args.files], registered, args.look)
    args.output.write_text(json.dumps(result, indent=2)+'\n')
    print(' · '.join(f'{kind} {counts[kind]}' for kind in ('recreated', 'carried', 'look', 'missing')))
