# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Stage reviewed original item sprites outside the repository. Never run legacy classes."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import tempfile
import zipfile

from PIL import Image

MAX_ICON = 2 << 20


def definitions():
    """@N selects an exact metadata variant. A bare source is a single tool whose Damage is wear."""
    result, targets = {}, set()
    for group in json.loads(Path(__file__).with_suffix('.json').read_text()):
        namespace = group['namespace']
        if (not re.fullmatch('[a-z0-9_]+', namespace)
                or not re.fullmatch(r'[A-Za-z0-9_.+\-]+\.jar', group['archive'])
                or not re.fullmatch('[a-f0-9]{64}', group['sha256'])):
            raise ValueError('Invalid source archive')
        for selector, item in group['items'].items():
            name, _, variant = selector.partition('@')
            sprite = item.get('sprite', name)
            source = namespace+':'+selector
            target = 'stored_'+re.sub('[.:@]', '_', source)
            if (not re.fullmatch(r'[a-z0-9_.]+(@[0-9]+)?', selector)
                    or not re.fullmatch('[a-z0-9_]+(/[a-z0-9_]+)*', sprite)
                    or not re.fullmatch('[a-f0-9]{64}', item['sha256'])
                    or not variant and not item.get('single')
                    or target in targets):
                raise ValueError('Invalid or duplicate player item '+source)
            targets.add(target)
            result[source] = dict(id=target, source=source, sprite=sprite,
                                  archive=group['archive'], archiveSha256=group['sha256'],
                                  iconSha256=item['sha256'], label=item['label'], single=item.get('single', False))
    return result


def validate(data, digest):
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError('Player sprite digest mismatch')
    with Image.open(io.BytesIO(data)) as image:
        if image.format != 'PNG' or image.width != image.height or image.width > 512:
            raise ValueError('Unsupported player sprite')
        image.verify()


def stage(root, mods):
    """Publish a new private sprite directory atomically. Missing jars leave those stacks archived."""
    if root.is_relative_to(Path(__file__).resolve().parents[1]) or root.stat().st_mode & 0o077:
        raise ValueError('Use an owner-only private workspace outside the checkout')
    output = root/'player-icons'
    if output.exists() or output.is_symlink():
        raise ValueError('Stage player icons into a fresh workspace')
    groups = {}
    for spec in definitions().values():
        groups.setdefault(spec['archive'], []).append(spec)
    missing = []
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        folder = Path(tmp)/'icons'
        folder.mkdir()
        for name, group in groups.items():
            jar = mods/name
            if not jar.exists():
                missing.append(name)
                continue
            if not jar.is_file() or jar.is_symlink() or jar.stat().st_size > 128 << 20:
                raise ValueError('Invalid player archive '+name)
            with jar.open('rb') as stream:
                if hashlib.file_digest(stream, 'sha256').hexdigest() != group[0]['archiveSha256']:
                    raise ValueError('Version mismatch for '+name)
                with zipfile.ZipFile(stream) as source:
                    for spec in group:
                        namespace = spec['source'].split(':')[0]
                        entry = source.getinfo('assets/'+namespace+'/textures/items/'+spec['sprite']+'.png')
                        if entry.file_size > MAX_ICON:
                            raise ValueError('Oversized player sprite')
                        data = source.read(entry)
                        validate(data, spec['iconSha256'])
                        (folder/(spec['iconSha256']+'.png')).write_bytes(data)
        count = len(list(folder.glob('*.png')))
        folder.rename(output)
    return dict(sprites=count, missingArchives=missing)


def icon(root, digest):
    if not re.fullmatch('[a-f0-9]{64}', digest):
        raise ValueError('Invalid player sprite reference')
    path = root/'player-icons'/(digest+'.png')
    if path.resolve() != path or not path.is_file() or path.stat().st_size > MAX_ICON:
        raise ValueError('Missing or invalid staged player sprite')
    data = path.read_bytes()
    validate(data, digest)
    return data


def available(root):
    folder = root/'player-icons'
    if not folder.is_dir():
        return {}
    ready = {}
    for key, spec in definitions().items():
        if (folder/(spec['iconSha256']+'.png')).exists():
            icon(root, spec['iconSha256'])
            ready[key] = spec
    return ready


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['stage'])
    parser.add_argument('mods', type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    print(json.dumps(stage(Path(os.environ['E2_PRIVATE']).resolve(strict=True), args.mods.resolve(strict=True))))
