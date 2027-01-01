# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Port visible Ender IO, IC2 and Mekanism block art from pinned archive models."""
import hashlib
import io
import json
import zipfile
from pathlib import Path

from PIL import Image


def adapt(path, candidates, traits, assets, write, spec):
    """Flatten archive blockstate/model texture bindings to Content Forge assets."""
    namespace = spec['namespace']
    if namespace not in ('enderio', 'ic2', 'mekanism'):
        return
    with zipfile.ZipFile(path) as archive:
        files = set(archive.namelist())
        texture_cache = {}
        model_cache = {}

        def read(name):
            if name not in files:
                raise KeyError(name)
            info = archive.getinfo(name)
            if info.file_size > 2 * 1024 * 1024:
                raise ValueError('Oversized powered-art source')
            return archive.read(name)

        def texture(ref):
            ref = ref.removeprefix(namespace + ':')
            if ref.startswith('textures/'):
                stem = ref[9:].removesuffix('.png')
            elif ref.startswith('blocks/'):
                stem = 'blocks/' + ref[7:]
            else:
                raise ValueError('Unsupported powered-art texture reference')
            if namespace == 'mekanism':
                stem = stem.lower()
            used_textures.add(stem)
            if stem not in texture_cache:
                raw = read('assets/' + namespace + '/textures/' + stem + '.png')
                with Image.open(io.BytesIO(raw)) as image:
                    if image.format != 'PNG' or image.width > 1024 or image.height > 1024:
                        raise ValueError('Invalid powered-art texture')
                    image.verify()
                token = 'source_' + hashlib.sha256(raw).hexdigest()
                (assets / 'textures/block' / (token + '.png')).write_bytes(raw)
                texture_cache[stem] = 'forge_unification:block/' + token
            return texture_cache[stem]

        def get_model(ref):
            ref = ref.removeprefix(namespace + ':')
            ref = ref.removeprefix('block/')
            if ref.startswith('models/'):
                ref = ref[7:]
            if ref.endswith('.json'):
                ref = ref[:-5]
            if ref not in model_cache:
                file = 'assets/' + namespace + '/models/block/' + ref + '.json'
                if file not in files:
                    # IC2 resources also use the normal models directory.
                    return None
                model_cache[ref] = json.loads(read(file))
            return model_cache[ref]

        def bind_model(model_ref, state_textures):
            body = get_model(model_ref)
            if body is None:
                return None
            slots = {**body.get('textures', {}), **state_textures}
            chain, elements, parent = set(), body.get('elements'), body.get('parent', '')
            while parent:
                if parent in chain:
                    raise ValueError('Cyclic powered-art model')
                chain.add(parent)
                if parent in ('block/cube_all', 'minecraft:block/cube_all'):
                    ref = slots.get('all') or slots.get('texture')
                    if ref:
                        return dict(parent='minecraft:block/cube_all', textures={'all': bind_ref(ref, slots)})
                    break
                if parent in ('block/cube_column', 'minecraft:block/cube_column'):
                    if 'side' not in slots or 'end' not in slots:
                        return None
                    return dict(parent='minecraft:block/cube_column', textures={
                        'side': bind_ref('#side', slots), 'end': bind_ref('#end', slots)})
                p = parent.removeprefix('minecraft:')
                if not p.startswith(namespace + ':'):
                    break
                next_body = get_model(p)
                if not next_body:
                    break
                elements = elements or next_body.get('elements')
                slots = {**next_body.get('textures', {}), **slots}
                parent = next_body.get('parent', '')
            if elements is None:
                return None
            names = {f['texture'] for e in elements for f in e.get('faces', {}).values()}
            bound = {n[1:]: bind_ref(n, slots) for n in names if n.startswith('#')}
            if any(not n.startswith('#') for n in names):
                raise ValueError('Unexpected direct texture in source model')
            bound['particle'] = bind_ref(slots.get('particle', min(names, default='')), slots)
            return dict(elements=elements, textures=bound)

        def bind_ref(ref, slots):
            seen = set()
            while isinstance(ref, str) and ref.startswith('#'):
                if ref in seen or ref[1:] not in slots:
                    raise ValueError('Broken powered-art texture alias')
                seen.add(ref)
                ref = slots[ref[1:]]
            if not isinstance(ref, str) or ':' not in ref:
                raise ValueError('Invalid powered-art texture')
            return texture(ref)

        for key, entry in candidates.items():
            if entry.get('powered_art') or entry.get('original') or entry.get('shape') != 'cube':
                continue
            legacy = entry.get('legacy', '')
            if not legacy.startswith(namespace + ':'):
                continue
            # Tile IDs (notably ic2:te) cannot be inferred from metadata.
            if legacy not in ('ic2:scaffold','enderio:block_enderman_skull','enderio:block_gauge','mekanism:glowpanel') or entry.get('variant') != 0:
                continue
            stem = legacy.split(':')[1]
            state_path = f'assets/{namespace}/blockstates/{stem}.json'
            if state_path not in files:
                continue
            state_doc = json.loads(read(state_path))
            used_textures = set()
            branch = {}
            if legacy == 'ic2:scaffold':
                branch = state_doc['variants']['type']['wood']
            elif legacy == 'enderio:block_enderman_skull':
                branch = state_doc['variants']['variant=base']
            defaults = state_doc.get('defaults', {})
            model_ref = branch.get('model', defaults.get('model'))
            if not model_ref:
                continue
            slots = {**defaults.get('textures', {}), **branch.get('textures', {})}
            if legacy == 'mekanism:glowpanel':
                name = key.split(':', 1)[-1]
                panel_family(read, texture, name, assets, write)
                entry.update(powered_art=True, powered_art_states=96,
                             original=dict(archiveSha256=spec['sha256'], blockstate=state_path,
                                           textures=['assets/mekanism/textures/blocks/models/multipart/glowpanel.png']))
                traits[key].update(surface='glow_panel', light=15)
                continue
            source_model = bind_model(model_ref, slots)
            if source_model is None:
                continue
            name = key.split(':', 1)[-1]
            write(assets / 'models/block' / (name + '.json'), source_model)
            states = {'': {'model': 'forge_unification:block/' + name}}
            write(assets / 'blockstates' / (name + '.json'), {'variants': states})
            used = sorted(used_textures)
            entry.update(powered_art=True, powered_art_states=len(states),
                         original=dict(archiveSha256=spec['sha256'], blockstate=state_path,
                                       textures=['assets/' + namespace + '/textures/' + x + '.png' for x in used]))


def panel_family(read, texture, name, assets, write):
    """Port the six-sided, 16-dye Mekanism panel state family without collapsing it."""
    from runpy import run_path
    from PIL import ImageChops
    emit = run_path(str(Path(__file__).with_name('e2-device-parts.py')))['quads']
    raw = read('assets/mekanism/textures/blocks/models/multipart/glowpanel.png')
    with Image.open(io.BytesIO(raw)) as image:
        if image.size != (32, 32):
            raise ValueError('Unexpected Mekanism glowpanel atlas')
        atlas = image.convert('RGBA')
    colors = run_path(str(Path(__file__).with_name('e2-field-models.py')))['COLORS']
    frame = texture('blocks/models/multipart/glowpanel')
    points, uvs, polygons = [], [], []
    slot = None
    for line in read('assets/mekanism/models/block/glow_panel.obj.mek').decode('ascii').splitlines():
        row = line.split()
        if not row: continue
        if row[0] == 'o':
            slot = {'light':'panel','frame':'frame'}[row[1]]
        elif row[0] == 'v':
            x, y, z = map(float, row[1:4]); points.append((x,y,z))
        elif row[0] == 'vt':
            u, v = map(float, row[1:3]); uvs.append((u,1-v))
        elif row[0] == 'f':
            poly=[]
            for ref in row[1:]:
                p,t=map(int,ref.split('/')[:2]); poly.append(points[p-1]+uvs[t-1])
            polygons.append((slot,poly))
    if len(polygons) != 12 or {slot for slot,_ in polygons} != {'panel','frame'}:
        raise ValueError('Unexpected Mekanism glowpanel mesh')
    variants = {}
    # Rotate in block-local coordinates before computing native normals and winding.
    def orient(x,y,z,u,v):
        return ((x,y,z),(x,1-y,1-z),(x,1-z,y),(x,z,1-y),
                (y,1-x,z),(1-y,x,z))[side] + (u,v)

    for side in range(6):
        quads = [q for slot,poly in polygons for q in emit(slot,[orient(*p) for p in poly])]
        for dye, color in enumerate(colors):
            mask=side*16+dye; stem=name if mask == 0 else name+'_part_'+str(mask)
            tint=Image.new('RGBA',atlas.size,'#'+color+'ff')
            tinted=ImageChops.multiply(atlas,tint)
            buf=io.BytesIO(); tinted.save(buf,format='PNG')
            token='source_'+hashlib.sha256(buf.getvalue()).hexdigest()
            (assets/'textures/block'/(token+'.png')).write_bytes(buf.getvalue())
            body=dict(textures=dict(frame=frame,panel='forge_unification:block/'+token,particle='forge_unification:block/'+token),
                      **{'minosoft:quads':quads})
            write(assets/'models/block'/(stem+'.json'),body)
            variants['panel='+str(mask)] = dict(model='forge_unification:block/'+stem)
    write(assets/'blockstates'/(name+'.json'),dict(variants=variants))
