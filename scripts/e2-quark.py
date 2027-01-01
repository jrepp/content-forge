# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Resolve Quark r1.6-179 Forge selectors and local textures from the private pack."""
import hashlib
import io
import json
from pathlib import Path
import re
import zipfile

from PIL import Image, ImageChops


# The world-stone enum starts with granite even though the JSON lists diorite first.
STONES = 'granite diorite andesite basalt marble limestone jasper slate'.split()
FACES = ('down','up','north','south','west','east')
VARIANTS = {
    'biome_cobblestone': ['fire_stone','icy_stone','cobbed_stone'],
    'elder_prismarine': ['elder_prismarine','elder_prismarine_bricks','elder_prismarine_dark'],
    'crystal': ['crystal_'+v for v in 'white red orange yellow green blue indigo violet black'.split()],
    'paper_lantern': ['paper_lantern','paper_lantern_sakura'],
    'iron_plate': ['iron_plate','rusty_iron_plate'],
    'polished_netherrack': ['polished_netherrack','polished_netherrack_bricks'],
    'leaf_carpet': [v+'_leaf_carpet' for v in 'oak spruce birch jungle acacia dark_oak swamp sakura'.split()],
}
RENAME = {
    'stone_granite':'granite', 'stone_andesite':'andesite', 'stone_diorite':'diorite',
    'leaves_oak':'oak_leaves', 'leaves_jungle':'jungle_leaves', 'leaves_spruce':'spruce_leaves',
    'leaves_acacia':'acacia_leaves', 'leaves_big_oak':'dark_oak_leaves', 'leaves_birch':'birch_leaves',
    'planks_big_oak':'dark_oak_planks', 'planks_spruce':'spruce_planks', 'planks_birch':'birch_planks',
}
# 1.12 Block.setLightLevel truncates the configured fraction times 15.
LIGHT = {
    'glowcelium':7, 'crystal':11, 'glowshroom':14, 'glowstone_dust_block':13, 'magma_bricks':3,
    'elder_sea_lantern':15, 'blaze_lantern':15, 'lit_lamp':15, 'paper_lantern':15,
}


def selector(name, meta):
    if not 0 <= meta < 16:
        raise ValueError('Invalid Quark metadata')
    if name in VARIANTS:
        return 'variant='+VARIANTS[name][meta]
    if name in ('slate','jasper','marble','basalt','limestone'):
        return 'variant=stone_'+name+('_smooth' if meta else '')
    if name in ('world_stone_bricks','world_stone_pavement'):
        return 'variant=stone_'+STONES[meta]+'_'+name.split('_')[-1]
    if name == 'variant_leaves':
        return 'variant='+('swamp_leaves','sakura_leaves')[meta & 1]
    if name.startswith('roots'):
        return ','.join(f'{side}={str(bool(meta & mask)).lower()}'
                        for side,mask in (('east',8),('north',4),('south',1),('up',0),('west',2)))
    if name.endswith('_speleothem'):
        return 'size='+('small','medium','big')[min(meta,2)]
    if name.endswith('_button'):
        return f'facing={FACES[meta & 7]},powered={str(bool(meta & 8)).lower()}'
    if name.endswith('_pressure_plate'):
        return 'powered='+str(bool(meta)).lower()
    if name.startswith('colored_flowerpot_'):
        return 'contents=empty'
    return 'normal'


def adapt(path, rows, traits, assets, write, spec):
    with zipfile.ZipFile(path) as jar:
        root = 'assets/quark/'
        files = set(jar.namelist())

        def read(file):
            info = jar.getinfo(root+file)
            if info.file_size > 2 << 20:
                raise ValueError('Oversized Quark resource')
            return jar.read(info)

        def texture(ref, tint=None):
            ns, _, stem = ref.rpartition(':')
            if not re.fullmatch('blocks/[a-z0-9_]+',stem):
                raise ValueError('Invalid Quark texture '+ref)
            used.add(ref)
            source = 'textures/'+stem+'.png'
            if ns in ('','minecraft'):
                original = stem.split('/')[1]
                modern = RENAME.get(original,original)
                if tint is None:
                    return 'minecraft:block/'+modern
                data = (Path(__file__).resolve().parents[1]/'out/assets/minecraft/textures/block'/(modern+'.png')).read_bytes()
            elif ns == 'quark':
                data = read(source)
            else:
                raise ValueError('Unexpected Quark texture namespace')
            with Image.open(io.BytesIO(data)) as image:
                if image.format != 'PNG' or image.width > 512 or image.height > 4096:
                    raise ValueError('Invalid Quark PNG')
                if tint is not None:
                    color = (tint >> 16, tint >> 8 & 255, tint & 255, 255)
                    baked = ImageChops.multiply(image.convert('RGBA'),Image.new('RGBA',image.size,color))
                    buffer = io.BytesIO()
                    baked.save(buffer,format='PNG')
                    data = buffer.getvalue()
                else:
                    image.verify()
            name = 'source_'+hashlib.sha256(data).hexdigest()
            dest = assets/'textures/block'/(name+'.png')
            dest.write_bytes(data)
            if ns == 'quark' and root+source+'.mcmeta' in files:
                write(dest.with_suffix('.png.mcmeta'), json.loads(read(source+'.mcmeta')))
            return 'forge_unification:block/'+name

        for full,row in rows.items():
            name = row['legacy'].removeprefix('quark:')
            meta = row['variant']
            source = 'blockstates/'+name+'.json'
            # Custom chest wood and contents belong to the tile entity.
            if name == 'custom_chest' or root+source not in files or row.get('original'):
                continue
            doc = json.loads(read(source))
            defaults = doc.get('defaults',{})
            key = selector(name,meta)
            if 'multipart' in doc:
                selected = doc['multipart'][0]['apply']
            else:
                selected = doc.get('variants',{}).get(key)
            if not selected:
                continue
            if isinstance(selected,list):
                selected = selected[0]
            model = selected.get('model',defaults.get('model'))
            body = {}
            if model.startswith('quark:'):
                body = json.loads(read('models/block/'+model.split(':')[1]+'.json'))
                model = body.get('parent','')
            slots = {**defaults.get('textures',{}), **body.get('textures',{}), **selected.get('textures',{})}
            model = model.removeprefix('minecraft:').removeprefix('block/')
            model = {'pane_post':'template_glass_pane_post','leaves':'cube_all'}.get(model,model)
            tint = None
            if name == 'variant_leaves' and not meta & 1:
                tint = 0x6a7039
            if name == 'leaf_carpet':
                tint = 0x77ab49
                row['family'] = traits[full]['surface'] = 'carpet'
            if name in ('glowstone_dust_block','gunpowder_block'):
                model = 'redstone_dust_dot'
                slots = dict(line='minecraft:blocks/redstone_dust_dot', particle='#line')
                tint = 0xfff000 if name == 'glowstone_dust_block' else 0x454545
            if name in ('glowshroom','glowstone_dust_block','gunpowder_block') or name.endswith('_button'):
                row['family'] = traits[full]['surface'] = 'plant'
            if name.endswith('_pressure_plate'):
                row['family'] = traits[full]['surface'] = 'carpet'
            if name.endswith('_speleothem') or name in ('crystal','paper_wall','paper_lantern','grate'):
                # Partial or translucent source models must not occlude adjacent faces.
                traits[full]['surface'] = 'glass'
            if name in LIGHT:
                row['light'] = traits[full]['light'] = LIGHT[name]
            used = set()
            textures = {k:texture(v,tint) for k,v in slots.items() if not v.startswith('#')}
            for k,v in slots.items():
                if v.startswith('#'):
                    textures[k] = textures[v[1:]]
            if body.get('elements'):
                result = dict(elements=body['elements'],textures=textures)
                if 'ambientocclusion' in body:
                    result['ambientocclusion'] = body['ambientocclusion']
                if tint:
                    for element in result['elements']:
                        for face in element['faces'].values():
                            face.pop('tintindex',None)
            else:
                result = dict(parent='minecraft:block/'+model,textures=textures)
            target = full.split(':')[1]
            state = dict(model='forge_unification:block/'+target)
            state.update({k:v for k,v in selected.items() if k in ('x','y','uvlock')})
            write(assets/'models/block'/(target+'.json'),result)
            write(assets/'blockstates'/(target+'.json'),dict(variants={'':state}))
            row.update(quark=True,original=dict(archiveSha256=spec['sha256'],blockstate=root+source,textures=sorted(used)))
