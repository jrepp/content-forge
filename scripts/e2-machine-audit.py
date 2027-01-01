# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Reconcile Cyclic inventory slots before launch. Emit aggregate evidence only."""
from collections import Counter, defaultdict
import json
import os
import sys
from pathlib import Path
import nbtlib as n


def slots(stacks):
    result = {}
    for stack in stacks:
        slot = int(stack['Slot'])
        if slot in result:
            raise ValueError('Duplicate machine inventory slot')
        result[slot] = stack
    return result


def reconcile(original, planned, registry, counts):
    before = slots(original)
    after = slots(planned)
    if after.keys() - before.keys():
        raise ValueError('Unexplained machine inventory slot')
    for slot, stack in before.items():
        source = str(stack['id'])
        counts['source'][source] += 1
        if slot not in after:
            counts['archiveOnly'][source] += 1
            continue
        target = after[slot]
        if int(stack['Count']) != int(target['Count']):
            raise ValueError('Machine item count changed')
        name = str(target['id'])
        # Vanilla IDs may change again during the server's DataFixer upgrade.
        if name.startswith('minecraft:'):
            status = 'vanillaPendingUpgrade'
        elif name in registry:
            status = 'registered'
        else:
            status = 'unregistered'
        counts[status][source] += 1


def audit(home, checks=None):
    world = home/'server/e2-lab'
    items = json.loads((home/'registry.json').read_text())['items']
    expected = json.loads((home/'conversion.json').read_text())['restoredMachines']
    regions = defaultdict(list)
    for file in world.glob('**/replacements/*.json'):
        raw = file.read_bytes()
        if b'forge_utilities:' not in raw:
            continue
        for x, y, z, key, *extra in json.loads(raw):
            if not key.startswith('forge_utilities:'):
                continue
            plan, = extra
            archive = file.parent.parent/'recovery'/f'r.{x//512}.{z//512}.nbt'
            regions[archive].append(((x,y,z), key, plan))
    counts = defaultdict(Counter)
    for archive, rows in regions.items():
        tiles = n.load(archive)['BlockEntities'] if archive.exists() else []
        index = {tuple(int(t[k]) for k in 'xyz'): t for t in tiles}
        seen = set()
        for pos, key, plan in rows:
            if pos in seen:
                raise ValueError('Duplicate machine placement')
            seen.add(pos)
            counts['machines'][key] += 1
            if 'data' in plan and pos not in index:
                raise ValueError('Missing original machine data')
            source = index.get(pos, {}).get('Inventory', [])
            target = n.parse_nbt(plan.get('data', '{}')).get('Items', [])
            reconcile(source, target, items, counts)
            if checks is not None:
                dimension = str(archive.parent.parent.relative_to(world))
                checks.append([dimension, *pos, key, [
                    [int(t['Slot']), str(t['id']), int(t['Count']), int(t.get('Damage', 0))]
                    for t in target]])
    if counts['machines'].total() != expected:
        raise ValueError('Machine placements differ from conversion')
    return dict(totals={k:v.total() for k,v in counts.items()}, byId=dict(counts))


if __name__ == '__main__':
    # The plan stays inside the owner-only rehearsal root.
    root = Path(os.environ['E2_PRIVATE']).resolve()
    checks = [] if sys.argv[1:] == ['--live-plan'] else None
    report = audit(root/'e2-1204-restored', checks)
    if checks is not None:
        if root.stat().st_mode & 0o077 or root.is_relative_to(Path(__file__).resolve().parents[1]):
            raise ValueError('Use external owner-only storage')
        os.umask(0o077)
        with (root/'e2-1204-restored/machine-checks.json').open('w') as f:
            json.dump(checks, f)
    print(json.dumps(report, sort_keys=True))
