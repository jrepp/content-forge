# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Private AE2 rv6 block art. Network devices show idle visuals without tile data."""
import hashlib
import io
import json
import re
import zipfile

from PIL import Image

NS = 'appliedenergistics2:'
NORMAL = {'cell_workbench', 'charged_quartz_ore', 'charger', 'condenser', 'energy_acceptor',
          'inscriber', 'quartz_ore', 'sky_stone_block', 'sky_stone_small_brick',
          'quartz_glass', 'sky_stone_chest'}
STATIC = {'interface':'omnidirectional=true', 'security_station':'powered=false',
          'quartz_growth_accelerator':'powered=false', 'sky_stone_double_slab':'variant=default',
          'chest':'slot_state=empty', 'wireless_access_point':'state=off'}
FACING = ('down', 'up', 'north', 'south', 'west', 'east')


def selector(stem, meta):
    if stem=='dense_energy_cell' and 0 <= meta <= 7:
        return f'fullness={meta}'
    if stem=='quartz_fixture' and 0 <= meta < 6:
        return f'facing={FACING[meta]},odd=false'
    if stem=='sky_stone_slab' and meta in (0, 8):
        return 'half='+('top' if meta else 'bottom')+',variant=default'
    if stem=='fluix_stairs' and 0 <= meta < 8:
        facing = ('east','west','south','north')[meta & 3]
        half = 'top' if meta & 4 else 'bottom'
        return f'facing={facing},half={half},shape=straight'
    if meta==0:
        return 'normal' if stem in NORMAL else STATIC.get(stem)


def sky_chest(texture):
    # SkyChestTESR uses the single-chest ModelBox layout in a 64x64 atlas.
    def box(low, high, v):
        x,y,z = [b-a for a,b in zip(low,high)]
        faces = {}
        def face(side, u, top, w, h):
            faces[side] = dict(texture='#atlas',uv=[i/4 for i in (u,top,u+w,top+h)])
        face('up',z,v,x,z)
        face('down',z+x,v+z,x,-z)
        face('east',0,v+z,z,y)
        face('north',z,v+z,x,y)
        face('west',z+x,v+z,z,y)
        face('south',2*z+x,v+z,x,y)
        return {'from':low,'to':high,'faces':faces}
    return dict(textures=dict(atlas=texture,particle=texture),
                elements=[box([1,0,1],[15,10,15],19),box([1,10,1],[15,15,15],0),box([7,7,0],[9,11,1],0)])


def adapt(path, rows, traits, assets, write, spec):
    with zipfile.ZipFile(path) as archive:
        def read(file):
            if not re.fullmatch(r'[a-z0-9_/]+\.(png|json)',file):
                raise ValueError('Invalid AE2 resource')
            info = archive.getinfo('assets/appliedenergistics2/'+file)
            if info.file_size > 1024*1024:
                raise ValueError('Oversize AE2 resource')
            return archive.read(info)

        def texture(*layers):
            # Bake flat overlays once to avoid coplanar faces on the client.
            files = ['textures/'+layer.removeprefix(NS)+'.png' for layer in layers]
            used.update(files)
            raw = read(files[0])
            if len(files)>1:
                image = Image.open(io.BytesIO(raw)).convert('RGBA')
                for file in files[1:]:
                    image.alpha_composite(Image.open(io.BytesIO(read(file))).convert('RGBA'))
                buf = io.BytesIO()
                image.save(buf,format='PNG')
                raw = buf.getvalue()
            key = 'source_'+hashlib.sha256(raw).hexdigest()
            (assets/'textures/block'/(key+'.png')).write_bytes(raw)
            return 'forge_unification:block/'+key

        def model(ref):
            file = 'models/block/'+ref.removeprefix(NS).removeprefix('block/')+'.json'
            models.append(file)
            return json.loads(read(file))

        def convert(stem, variant):
            if stem=='sky_stone_chest':
                return sky_chest(texture('models/skychest'))
            if stem=='quartz_glass':
                glass = texture('blocks/glass/quartz_glass_a','blocks/glass/quartz_glass_frame1111')
                return dict(parent='minecraft:block/cube_all',textures=dict(all=glass))
            if stem=='charged_quartz_ore':
                # AE2 supplies a precomposited inventory sprite alongside Forge-only UV lightmaps.
                return dict(parent='minecraft:block/cube_all',textures=dict(all=texture(variant['textures']['all'])))
            base = model(variant['model'])
            slots = base['textures']
            parent = base.get('parent','').removeprefix('block/')
            elements = base.get('elements',[])
            overlays = {}
            if parent==NS+'block/cube/cube_ae_bottom_top':
                parent = 'cube_bottom_top'
            if stem=='security_station':
                overlays['top'] = [slots[layer['faces']['up']['texture'][1:]] for layer in elements[1:]]
                elements = elements[:1]
            for part in variant.get('submodel',{}).values():
                sub = model(part['model'])
                if stem=='chest':
                    for side,face in sub['elements'][0]['faces'].items():
                        overlays[side] = [sub['textures'][face['texture'][1:]]]
                else:
                    slots.update(sub['textures'])
                    elements.extend(sub['elements'])
            if elements:
                for element in elements:
                    for face in element['faces'].values():
                        face.pop('tintindex',None)
                        face.pop('uvlightmap',None)
                body = dict(elements=elements)
            else:
                parent = {'half_slab':'slab','upper_slab':'slab_top'}.get(parent,parent)
                if parent not in ('slab','slab_top','stairs','cube_bottom_top','cube_all','cube'):
                    raise ValueError('Unknown AE2 parent '+parent)
                body = dict(parent='minecraft:block/'+parent)
            body['textures'] = {k:texture(v,*overlays.get(k,[])) for k,v in slots.items()}
            return body

        for full,row in rows.items():
            if row.get('original') or not row.get('legacy','').startswith(NS):
                continue
            stem = row['legacy'][len(NS):]
            choice = selector(stem,row['variant'])
            if choice is None:
                continue
            used, models = set(), []
            state = json.loads(read('blockstates/'+stem+'.json'))
            variants = state['variants']
            if stem in ('chest','wireless_access_point'):
                key,value = choice.split('=')
                selected = variants[key][value]
            else:
                selected = variants[choice]
            if isinstance(selected,list):
                selected = selected[0]
            variant = {**state.get('defaults',{}),**selected}
            body = convert(stem,variant)
            name = full.split(':')[1]
            result = dict(model='forge_unification:block/'+name)
            result.update({k:variant[k] for k in ('x','y','uvlock') if k in variant})
            write(assets/'models/block'/(name+'.json'),body)
            write(assets/'blockstates'/(name+'.json'),dict(variants={'':result}))
            if stem=='quartz_fixture':
                row['light'] = traits[full]['light'] = 14
                row['family'] = traits[full]['surface'] = 'fixture_light'
            row.update(ae2_surface=True,original=dict(archiveSha256=spec['sha256'],state=choice,
                                                     models=models,textures=sorted(used)))
