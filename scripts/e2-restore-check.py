# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Compare a stopped private rehearsal with its verified, uncompressed tar snapshot."""
import hashlib
import json
from pathlib import Path
import sys
import tarfile

GROUPS = {
    'players': 'world/playerdata',
    'quests': 'world/betterquesting',
    'storage': 'world/AE2',
    'colonies': 'world/minecolonies',
    'enderStorage': 'world/EnderStorage',
    'computers': 'world/opencomputers',
    'teams': 'world/data/ftb_lib',
    'localTeams': 'local/ftb_lib',
    'utilities': 'local/ftbutilities',
}


def slots(stream):
    header = stream.read(4096)
    if len(header) != 4096:
        raise ValueError('Truncated region table')
    return {i for i in range(0, len(header), 4) if header[i:i + 4] != bytes(4)}


def digest(stream):
    return hashlib.file_digest(stream, 'sha256').digest()


def compare(snapshot, root):
    before = {key: {} for key in GROUPS}
    regions = {}
    with tarfile.open(snapshot, mode='r:') as archive:
        for member in archive:
            if not member.isfile():
                continue
            name = Path(member.name)
            if name.is_relative_to('world') and name.match('region/*.mca'):
                with archive.extractfile(member) as stream:
                    regions[name] = slots(stream)
            for key, prefix in GROUPS.items():
                if name.is_relative_to(prefix):
                    with archive.extractfile(member) as stream:
                        before[key][name] = digest(stream)
                    break
    current = {}
    for path in (root / 'world').rglob('region/*.mca'):
        with path.open('rb') as stream:
            current[path.relative_to(root)] = slots(stream)
    lost = sum(len(value - current.get(name, set())) for name, value in regions.items())
    added = sum(len(value - regions.get(name, set())) for name, value in current.items())
    result = {
        'originalChunks': sum(map(len, regions.values())),
        'missingChunks': lost, 'addedChunks': added,
        'missingRegions': len(regions.keys() - current.keys()),
        'addedRegions': len(current.keys() - regions.keys()),
    }
    groups = {}
    for key, prefix in GROUPS.items():
        old = before[key]
        new = {p.relative_to(root) for p in (root / prefix).rglob('*') if p.is_file()}
        changed = 0
        for path in old.keys() & new:
            with (root / path).open('rb') as stream:
                changed += digest(stream) != old[path]
        groups[key] = dict(original=len(old), missing=len(old.keys() - new),
                           added=len(new - old.keys()), changed=changed)
    result['files'] = groups
    result['requiresReview'] = bool(
        not result['originalChunks'] or not before['players'] or not (root / 'world/level.dat').is_file()
        or lost or added or result['missingRegions'] or result['addedRegions']
        or any(g['missing'] or g['changed'] or g['added'] for g in groups.values())
    )
    return result


if __name__ == '__main__':
    report = compare(Path(sys.argv[1]), Path(sys.argv[2]))
    print(json.dumps(report))
    sys.exit(1 if report['requiresReview'] else 0)
