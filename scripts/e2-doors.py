# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Private door surfaces. Use the two stored halves as one native door at chunk load."""
import hashlib
import io
import zipfile
from PIL import Image

def panel(texture, plane):
    lo, hi = {'bottom':([0,0,0],[16,3,16]),'top':([0,13,0],[16,16,16]),
              'vertical':([0,0,13],[16,16,16]),'door':([0,0,0],[3,16,16]),
              'left':([0,0,0],[3,16,3]),'right':([0,0,13],[3,16,16])}[plane]
    faces = {}
    for face in ('east','south','west','north','up','down'):
        axes = (2,1) if face in ('east','west') else (0,2) if face in ('up','down') else (0,1)
        faces[face] = dict(texture='#all',uv=[0,0,*(hi[i]-lo[i] for i in axes)])
    return dict(textures=dict(all=texture,particle=texture),
                elements=[{'from':lo,'to':hi,'faces':faces}])


def resolve(block, rules):
    matches = []
    for rule in rules:
        stem = rule.get('blocks', {}).get(block)
        if 'prefix' in rule and block.startswith(rule['prefix']):
            stem = rule['texturePrefix'] + block[len(rule['prefix']):]
        if stem:
            matches.append((stem, rule))
    if len(matches) > 1:
        raise ValueError('Ambiguous door rules for '+block)
    return matches[0] if matches else None


def adapt(path, palette, traits, assets, write, spec):
    ns = spec['namespace']
    targets = {}
    resolved = {}
    for key, entry in palette.items():
        legacy = entry.get('legacy', '')
        if not legacy.startswith(ns+':'):
            continue
        match = resolve(legacy.split(':')[1], spec['rules'])
        if not match:
            continue
        stem, rule = match
        meta = entry['variant']
        movement = rule['movement']
        if movement not in ('door', 'sliding', 'hatch') or not 0 <= meta <= 15:
            raise ValueError('Invalid door state '+legacy)
        resolved[key] = match
        if movement == 'hatch' or not meta & 8:
            # Preserve one native block per source family, independent of input order.
            targets[legacy] = min(targets.get(legacy, (meta, key)), (meta, key))

    with zipfile.ZipFile(path) as archive:
        def texture(stem):
            info = archive.getinfo(f'assets/{ns}/textures/blocks/{stem}.png')
            if info.file_size > 1024*1024:
                raise ValueError('Oversized door texture')
            data = archive.read(info)
            with Image.open(io.BytesIO(data)) as image:
                if image.format != 'PNG' or image.width != image.height or image.width > 512:
                    raise ValueError('Invalid door texture '+stem)
                image.verify()
            name = 'source_'+hashlib.sha256(data).hexdigest()
            (assets/'textures/block'/(name+'.png')).write_bytes(data)
            return 'forge_unification:block/'+name

        for key, (stem, rule) in resolved.items():
            entry = palette[key]
            legacy, meta = entry['legacy'], entry['variant']
            movement = rule['movement']
            hatch = movement == 'hatch'
            if rule.get('split'):
                bottom, top = rule.get('splitSuffixes', ['_lower','_upper'])
                lower, upper = texture(stem+bottom), texture(stem+top)
            else:
                lower = upper = texture(stem)
            kind = 'upper_marker' if not hatch and meta & 8 else movement
            if kind != 'upper_marker' and targets[legacy][1] != key:
                kind = 'alias'
                traits[key]['canonical'] = targets[legacy][1]
            entry.update(door=kind,family='joinery',shape='cube',light=0,
                         original=dict(archiveSha256=spec['sha256'],texture=stem))
            traits[key].update(surface='hatch' if hatch else 'door',door=legacy,meta=meta,
                               anchor=rule.get('anchor',False),movement=movement,shape='cube',light=0)
            name = key.split(':')[1]
            ref = 'forge_unification:block/'+name
            variants = {}
            def model(suffix, material, plane):
                write(assets/'models/block'/(name+suffix+'.json'),panel(material,plane))
            if kind == 'alias':
                model('',lower,'bottom' if hatch else 'door')
                variants[''] = dict(model=ref)
            elif hatch:
                for suffix, plane in [('', 'bottom'),('_top','top'),('_vertical','vertical')]:
                    model(suffix,lower,plane)
                for turn, facing in enumerate(('north','east','south','west')):
                    variants[f'facing={facing},open=true'] = dict(model=ref+'_vertical',y=90*turn)
                    for half in ('top','bottom'):
                        variants[f'facing={facing},open=false,half={half}'] = dict(
                            model=ref+('_top' if half=='top' else ''),y=90*turn)
            elif kind == 'upper_marker':
                model('',upper,'door')
                variants[''] = dict(model=ref)
            else:
                model('',lower,'door')
                model('_upper',upper,'door')
                for half, suffix in [('lower',''),('upper','_upper')]:
                    if kind == 'sliding':
                        for hinge in ('left','right'):
                            model(suffix+'_'+hinge,lower if half=='lower' else upper,hinge)
                    for turn, facing in enumerate(('east','south','west','north')):
                        base = f'facing={facing},half={half},open='
                        variants[base+'false'] = dict(model=ref+suffix,y=90*turn)
                        for hinge, offset in [('left',1),('right',-1)]:
                            slide = kind == 'sliding'
                            variants[base+'true,hinge='+hinge] = dict(
                                model=ref+suffix+('_'+hinge if slide else ''),
                                y=90*(turn if slide else (turn+offset)%4))
            write(assets/'blockstates'/(name+'.json'),dict(variants=variants))
