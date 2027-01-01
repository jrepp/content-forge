# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Stage reviewed original item sprites outside the repository. Never run legacy classes."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import runpy
import tempfile
import zipfile

from PIL import Image, ImageChops, ImageDraw

MAX_ICON = 2 << 20
EQUIPMENT = ('feet', 'legs', 'chest', 'head')
MODELS = {
    'mekanism:freerunners@0': ('ModelFreeRunners', 6, (0, 4, -1), [20, -27, 0], 1.35),
    'mekanism:atomicdisassembler@0': ('ModelAtomicDisassembler', 16, (0.5, -10.5, 1), [0, 90, -35], 0.65),
}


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
            recovery = item.get('recovery')
            target = ('stored_archive_' if recovery == 'carrier' else 'stored_')+re.sub('[.:@]', '_', source)
            if (not re.fullmatch(r'[a-z0-9_.]+(@[0-9]+)?', selector)
                    or not recovery and not re.fullmatch('[a-z0-9_]+(/[a-z0-9_]+)*', sprite)
                    or (not recovery and not re.fullmatch('[a-f0-9]{64}', item['sha256']))
                    or not variant and not item.get('single')
                    or 'equipment' in item and (item['equipment'] not in EQUIPMENT or not item.get('single'))
                    or 'tint' in item and not re.fullmatch('[a-f0-9]{6}', item['tint'])
                    or target in targets):
                raise ValueError('Invalid or duplicate player item '+source)
            targets.add(target)
            result[source] = dict(id=target, source=source, archive=group['archive'], archiveSha256=group['sha256'],
                                  label=item['label'], single=item.get('single', False))
            if recovery:
                layers = item['layers']
                if (recovery not in ('block', 'carrier', 'icon', 'tinker', 'panel') or recovery=='icon' and len(layers)!=1
                        or recovery=='panel' and (namespace!='mekanism' or name!='glowpanel' or not variant or int(variant)>15)
                        or recovery=='tinker' and (not layers or not item.get('single') or variant)
                        or any(not re.fullmatch(r'[a-z0-9_]+/(textures|render)/[a-z0-9_./]+', ref)
                               or '..' in ref or not re.fullmatch('[a-f0-9]{64}', digest)
                               for ref,digest in layers.items())):
                    raise ValueError('Invalid private layers for '+source)
                result[source].update(recovery=recovery, layers=list(layers.items()))
                if recovery == 'carrier':
                    result[source]['label'] = 'Archived - '+item['label']
                elif recovery == 'tinker':
                    result[source]['label'] = 'Recovered - '+item['label']
            else:
                result[source].update(sprite=sprite, iconSha256=item['sha256'])
            if 'equipment' in item:
                result[source]['equipment'] = item['equipment']
            if 'tint' in item:
                result[source]['tint'] = item['tint']
            if source in MODELS:
                if not re.fullmatch('[a-f0-9]{64}', item['modelSha256']):
                    raise ValueError('Invalid equipment model digest')
                result[source]['modelSha256'] = item['modelSha256']
    return result


def validate(data, digest, atlas=False):
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError('Player sprite digest mismatch')
    with Image.open(io.BytesIO(data)) as image:
        if atlas == 'layer':
            valid = image.width <= 512 and image.height <= 512 and image.height % image.width == 0
        else:
            valid = image.size == (64, 32) if atlas else image.width == image.height <= 512
        if image.format != 'PNG' or not valid:
            raise ValueError('Unsupported player sprite')
        image.verify()


def geometry(jar, source):
    # Preserve private renderer geometry while fitting the original model into the inventory view.
    model, count, offset, angles, zoom = MODELS[source]
    extract = runpy.run_path(str(Path(__file__).with_name('e2-mekanism.py')))['renderer_boxes']
    elements = extract(jar, model, expected=count, scale=1/4)
    for part in elements:
        for point in (part['from'], part['to'], part.get('rotation', {}).get('origin', [])):
            point[:] = [round(v+delta, 4) for v,delta in zip(point, offset)]
    body = dict(parent='minecraft:block/block', elements=elements,
                display=dict(gui=dict(rotation=angles, scale=[zoom]*3)))
    return json.dumps(body, sort_keys=True, separators=(',', ':')).encode()


def model(root, spec):
    digest = spec['modelSha256']
    if not re.fullmatch('[a-f0-9]{64}', digest):
        raise ValueError('Invalid equipment model reference')
    path = root/'player-icons'/(digest+'.json')
    if path.resolve() != path or not path.is_file() or path.stat().st_size > MAX_ICON:
        raise ValueError('Missing or invalid staged equipment model')
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError('Equipment model digest mismatch')
    return json.loads(data)


def stage(root, mods, archives=False):
    """Publish a new private sprite directory atomically. Missing jars leave those stacks archived."""
    if root.is_relative_to(Path(__file__).resolve().parents[1]) or root.stat().st_mode & 0o077:
        raise ValueError('Use an owner-only private workspace outside the checkout')
    output = root/'player-icons'
    if output.exists() or output.is_symlink():
        raise ValueError('Stage player icons into a fresh workspace')
    groups = {}
    for spec in definitions().values():
        if 'recovery' in spec and not archives:
            continue
        groups.setdefault(spec['archive'], []).append(spec)
    missing = []
    extended = []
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
                        if 'recovery' in spec:
                            for ref,digest in spec['layers']:
                                entry = source.getinfo('assets/'+ref+'.png')
                                if entry.file_size > MAX_ICON:
                                    raise ValueError('Oversized equipment layer')
                                data = source.read(entry)
                                validate(data, digest, 'layer')
                                (folder/(digest+'.png')).write_bytes(data)
                            extended.append(spec['source'])
                            continue
                        namespace = spec['source'].split(':')[0]
                        atlas = 'modelSha256' in spec
                        prefix = '/render/' if atlas else '/textures/items/'
                        entry = source.getinfo('assets/'+namespace+prefix+spec['sprite']+'.png')
                        if entry.file_size > MAX_ICON:
                            raise ValueError('Oversized player sprite')
                        data = source.read(entry)
                        validate(data, spec['iconSha256'], atlas)
                        if atlas:
                            body = geometry(jar, spec['source'])
                            if hashlib.sha256(body).hexdigest() != spec['modelSha256']:
                                raise ValueError('Unexpected equipment geometry')
                            (folder/(spec['modelSha256']+'.json')).write_bytes(body)
                        (folder/(spec['iconSha256']+'.png')).write_bytes(data)
        count = len(list(folder.glob('*.png')))
        if archives:
            (folder/'archives.json').write_text(json.dumps(sorted(extended)))
        folder.rename(output)
    return dict(sprites=count, missingArchives=missing)


def icon(root, digest, atlas=False):
    if not re.fullmatch('[a-f0-9]{64}', digest):
        raise ValueError('Invalid player sprite reference')
    path = root/'player-icons'/(digest+'.png')
    if path.resolve() != path or not path.is_file() or path.stat().st_size > MAX_ICON:
        raise ValueError('Missing or invalid staged player sprite')
    data = path.read_bytes()
    validate(data, digest, atlas)
    return data


def available(root):
    folder = root/'player-icons'
    if not folder.is_dir():
        return {}
    if (folder.resolve() != folder or root.stat().st_mode & 0o077
            or root.is_relative_to(Path(__file__).resolve().parents[1])):
        raise ValueError('Use an owner-only private workspace outside the checkout')
    ready = {}
    marker = folder/'archives.json'
    if marker.is_symlink() or marker.exists() and (not marker.is_file() or marker.stat().st_size > MAX_ICON):
        raise ValueError('Invalid archive selection')
    enabled = set(json.loads(marker.read_text())) if marker.exists() else set()
    for key, spec in definitions().items():
        if 'recovery' in spec:
            if key in enabled:
                for _,digest in spec['layers']:
                    icon(root, digest, 'layer')
                ready[key] = spec
            continue
        if (folder/(spec['iconSha256']+'.png')).exists():
            icon(root, spec['iconSha256'], 'modelSha256' in spec)
            if 'modelSha256' in spec:
                model(root, spec)
            ready[key] = spec
    return ready


def layered_sprite(root, spec):
    """Use the original layer order. A gold archive box marks inert approximations."""
    if spec['recovery'] == 'icon':
        return icon(root, spec['layers'][0][1])
    canvas = None
    for ref,digest in spec['layers']:
        with Image.open(io.BytesIO(icon(root, digest, 'layer'))) as original:
            side = original.width
            face = original.crop((0, 0, side, side)).convert('RGBA')
            if ref == 'mekanism/render/personalchest':
                face = face.crop((28, 28, 84, 84))
            elif ref.startswith('ironchest/textures/model/shulker/'):
                face = face.crop((16, 16, 32, 32))
            if canvas is None:
                canvas = Image.new('RGBA', face.size)
            canvas.alpha_composite(face)
    if spec['recovery'] == 'tinker':
        result = io.BytesIO()
        canvas.save(result, 'PNG')
        return result.getvalue()
    glyph = Image.new('RGBA', (8, 8))
    draw = ImageDraw.Draw(glyph)
    draw.rectangle((1, 2, 6, 7), '#a35f22', '#341e16')
    draw.rectangle((0, 0, 7, 3), '#ffcb56', '#341e16')
    draw.line((3, 4, 4, 4), '#fff3be')
    if canvas is None:
        canvas = Image.new('RGBA', (16, 16))
        size = 16
    else:
        size = max(8, canvas.width//2)
    canvas.alpha_composite(glyph.resize((size, size), Image.Resampling.NEAREST),
                           (canvas.width-size, canvas.height-size))
    result = io.BytesIO()
    canvas.save(result, 'PNG')
    return result.getvalue()


def sprite(root, spec):
    if 'layers' in spec:
        return layered_sprite(root, spec)
    if 'modelSha256' in spec:
        data = icon(root, spec['iconSha256'], True)
        with Image.open(io.BytesIO(data)) as original:
            padded = Image.new('RGBA', (64, 64))
            padded.paste(original, (0, 0))
            result = io.BytesIO()
            padded.save(result, 'PNG')
            return result.getvalue()
    data = icon(root, spec['iconSha256'])
    if 'tint' not in spec:
        return data
    # TConstruct ItemSlimeBoots uses SlimeType.getBallColor(), including the hidden pink variant.
    with Image.open(io.BytesIO(data)) as original:
        color = Image.new('RGBA', original.size, '#'+spec['tint'])
        result = io.BytesIO()
        ImageChops.multiply(original.convert('RGBA'), color).save(result, 'PNG')
        return result.getvalue()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['stage'])
    parser.add_argument('mods', type=Path)
    parser.add_argument('--archives', action='store_true', help='Include reviewed extra IDs and inert archive carriers')
    args = parser.parse_args()
    os.umask(0o077)
    print(json.dumps(stage(Path(os.environ['E2_PRIVATE']).resolve(strict=True), args.mods.resolve(strict=True), args.archives)))
