# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Port source-backed Embers mechanical block models and textures."""
import hashlib
import io
import json
import math
import re
import runpy
import zipfile
from pathlib import Path

from PIL import Image


def adapt(path, candidates, traits, assets, write, spec):
    """Bind saved Embers variants and the two audited XU2 drum tiers."""
    if spec.get('namespace') == 'extrautils2':
        _adapt_drums(path, candidates, assets, write, spec)
        return
    if spec.get('namespace') != 'embers':
        return
    root = 'assets/embers/'
    with zipfile.ZipFile(path) as jar:
        names = set(jar.namelist())
        texture_cache = {}
        model_cache = {}

        def read(rel):
            name = root + rel
            info = jar.getinfo(name)
            if info.file_size > 4 << 20:
                raise ValueError('Oversized Embers source asset')
            return jar.read(name)

        def copy_texture(ref):
            if not re.fullmatch(r'embers:blocks/[a-z0-9_/]+', ref):
                raise ValueError('Unexpected Embers texture '+ref)
            stem = ref.split(':', 1)[1]
            if stem in texture_cache:
                return texture_cache[stem]
            rel = 'textures/'+stem+'.png'
            raw = read(rel)
            with Image.open(io.BytesIO(raw)) as image:
                if image.format != 'PNG' or image.width > 512 or image.height > 4096:
                    raise ValueError('Invalid Embers texture '+stem)
                image.verify()
            digest = hashlib.sha256(raw).hexdigest()
            target = assets/'textures/block'/('source_'+digest+'.png')
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw)
            meta_name = root+rel+'.mcmeta'
            if meta_name in names:
                metadata = json.loads(jar.read(meta_name))
                if 'animation' in metadata:
                    write(target.with_suffix('.png.mcmeta'), metadata)
            texture_cache[stem] = 'forge_unification:block/source_'+digest
            return texture_cache[stem]

        def raw_model(stem, active=()):
            if stem in model_cache:
                return model_cache[stem]
            if stem in active or not re.fullmatch(r'[a-z0-9_]+', stem):
                raise ValueError('Invalid Embers model inheritance')
            body = json.loads(read('models/block/'+stem+'.json'))
            parent = body.get('parent', '')
            if parent.startswith('embers:block/'):
                inherited = raw_model(parent.split('/', 1)[1], (*active, stem))
                slots = {**inherited.get('textures', {}), **body.get('textures', {})}
                body = {**inherited, **body, 'textures':slots, 'parent':inherited.get('parent','')}
            model_cache[stem] = body
            return body

        def get_model(stem):
            # Resolve aliases only after child overrides have replaced parent slots.
            body = raw_model(stem)
            slots = body.get('textures', {})
            parent = body.get('parent', '')
            elements = body.get('elements')
            result = dict(textures={})
            for key, value in slots.items():
                seen = set()
                while value.startswith('#'):
                    if value in seen or value[1:] not in slots:
                        raise ValueError('Unresolved Embers texture slot')
                    seen.add(value)
                    value = slots[value[1:]]
                result['textures'][key] = copy_texture(value)
            if elements is not None:
                result['elements'] = elements
            elif parent.startswith('minecraft:') or parent.startswith('block/'):
                result['parent'] = parent if ':' in parent else 'minecraft:'+parent
            else:
                raise ValueError('Unsupported Embers model parent '+parent)
            for key in ('ambientocclusion', 'gui_light'):
                if key in body:
                    result[key] = body[key]
            return result

        def state_model(block, meta):
            if root+'blockstates/'+block+'.json' not in names:
                return None
            state = json.loads(read('blockstates/'+block+'.json'))
            variants = state.get('variants', {})
            if block == 'mech_edge':
                choice = variants.get('state='+str(meta))
            elif block == 'caminite_lever' and 0 <= meta < 16:
                # BlockLever metadata: 0..7 encode mount/facing, bit 3 is power.
                facing = ('down_z', 'east', 'west', 'south', 'north', 'up_z', 'up_x', 'down_x')[meta & 7]
                choice = variants.get('facing='+facing+',powered='+str(bool(meta & 8)).lower())
            elif block == 'ember_activator' and meta in (0, 1):
                choice = variants.get('top='+str(bool(meta)).lower())
            else:
                choice = variants.get('normal') if meta == 0 else None
            if not choice:
                return None
            model = choice['model']
            if not model.startswith('embers:'):
                return None
            stem = model.split(':', 1)[1]
            return get_model(stem), {k: choice[k] for k in ('x', 'y', 'uvlock') if k in choice}, root+'blockstates/'+block+'.json', stem

        for key, entry in candidates.items():
            if entry.get('original') or entry.get('machine_art'):
                continue
            source = entry.get('legacy', '')
            if not source.startswith('embers:'):
                continue
            block, meta = source.split(':', 1)[1], entry.get('variant')
            if not isinstance(meta, int):
                continue
            selected = state_model(block, meta)
            if not selected:
                continue
            body, rotation, blockstate, model = selected
            out_name = key.split(':', 1)[1]
            write(assets/'models/block'/(out_name+'.json'), body)
            write(assets/'blockstates'/(out_name+'.json'), {'variants': {'': {
                'model': 'forge_unification:block/'+out_name, **rotation}}})
            entry.update(machine_art=True, original=dict(archiveSha256=spec['sha256'],
                blockstate=blockstate, model=root+'models/block/'+model+'.json', variant=meta))


def _adapt_drums(path, candidates, assets, write, spec):
    """Port the octagonal XU2 drum renderer and its capacity textures.

    State order, 0.4 radius and the two layered side quads come from
    BlockDrum#getModel and Capacity in the pinned archive.
    """
    if spec.get('namespace') != 'extrautils2':
        return
    root = 'assets/extrautils2/'
    capacities = ('stone', 'iron', 'highcapacity', 'insane', 'creative')
    with zipfile.ZipFile(path) as jar:
        texture_cache = {}

        def texture(stem):
            if not re.fullmatch(r'[a-z0-9_/]+', stem):
                raise ValueError('Invalid Extra Utilities 2 texture')
            if stem in texture_cache:
                return texture_cache[stem]
            raw = jar.read(root+'textures/'+stem+'.png')
            with Image.open(io.BytesIO(raw)) as image:
                if image.format != 'PNG' or image.width > 512 or image.height > 4096:
                    raise ValueError('Invalid Extra Utilities 2 texture')
                image.verify()
            digest = hashlib.sha256(raw).hexdigest()
            dest = assets/'textures/block'/('source_'+digest+'.png')
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(raw)
            texture_cache[stem] = 'forge_unification:block/source_'+digest
            return texture_cache[stem]

        for key, entry in candidates.items():
            if entry.get('original') or entry.get('machine_art'):
                continue
            if entry.get('legacy') != 'extrautils2:drum':
                continue
            meta = entry.get('variant')
            if not isinstance(meta, int) or meta not in (2, 3):
                continue
            capacity = capacities[meta]
            side = texture('drum_center_stripe_'+capacity)
            overlay = texture('drum_center_colored')
            top = texture('drum_top_'+capacity)
            emit = runpy.run_path(str(Path(__file__).with_name('e2-device-parts.py')))['quads']
            quads = []
            for segment in range(8):
                nxt = (segment+1) % 8
                theta = lambda i: (i+0.5)*2*math.pi/8
                points = [(0.5+0.4*math.cos(theta(i)), 0.5+0.4*math.sin(theta(i))) for i in (segment,nxt)]
                next_u = nxt/4 % 1
                if next_u < 1e-10:
                    next_u = 1
                # BlockDrum#getModel submits these exact two coincident
                # surfaces, in this order, with the texture's repeated UVs.
                for slot in ('overlay','side'):
                    poly = [(points[0][0],0,points[0][1],segment/4 % 1,0),
                            (points[0][0],1,points[0][1],segment/4 % 1,1),
                            (points[1][0],1,points[1][1],next_u,1),
                            (points[1][0],0,points[1][1],next_u,0)]
                    quads.extend(emit(slot,poly))
            # BlockDrum#getModel defines three separate four-corner top
            # polygons and corresponding reversed bottom polygons.
            for indices in ((0,1,2,3),(4,5,6,7),(0,3,4,7)):
                # Native quad winding is reversed by e2-device-parts.quads;
                # feed the opposite top/bottom order to keep outward normals.
                for order,y in ((tuple(reversed(indices)),1),(indices,0.0625)):
                    poly = []
                    for i in order:
                        x,z = 0.5+0.4*math.cos((i+0.5)*2*math.pi/8), 0.5+0.4*math.sin((i+0.5)*2*math.pi/8)
                        poly.append((x,y,z,x,z))
                    quads.extend(emit('top',poly))
            model = {'textures': {
                'side': side, 'overlay': overlay, 'top': top, 'particle': top},
                'minosoft:quads': quads}
            name = key.split(':', 1)[1]
            write(assets/'models/block'/(name+'.json'), model)
            write(assets/'blockstates'/(name+'.json'), {'variants': {'': {
                'model':'forge_unification:block/'+name}}})
            entry.update(machine_art=True, original=dict(archiveSha256=spec['sha256'],
                renderer='com/rwtema/extrautils2/blocks/BlockDrum#getModel',
                capacity=capacity, metadata=meta))
