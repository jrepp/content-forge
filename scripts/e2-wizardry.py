# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Adapt Wizardry 0.11.1 block models and fluid textures from its private archive."""
import hashlib
import io
import json
import re
import zipfile

from PIL import Image, ImageChops


SUPPORTED = {
    'cloud', 'mana_fluid', 'wisdom_leaves', 'wisdom_wood_log', 'wisdom_wood_stairs',
    'wisdom_wood_planks', 'wisdom_wood_pigmented_planks', 'magicians_worktable',
    'crafting_plate', 'pearl_holder',
}


def select(name, meta, variants):
    if not 0 <= meta <= 15:
        raise ValueError('Invalid Wizardry metadata')
    if name == 'magicians_worktable':
        # BlockMagiciansWorktable uses EnumFacing.byHorizontalIndex and bit 2 for left.
        side = str(bool(meta & 4)).lower()
        facing = ('south', 'west', 'north', 'east')[meta & 3]
        return {**variants['is_left_side'][side], **variants['facing'][facing]}
    if name == 'wisdom_wood_stairs':
        facing = ('east', 'west', 'south', 'north')[meta & 3]
        half = 'top' if meta & 4 else 'bottom'
        return variants[f'facing={facing},half={half},shape=straight']
    if name == 'cloud':
        return variants['has_light_value='+str(meta == 1).lower()]
    if name == 'wisdom_wood_log':
        return variants['axis='+('y', 'x', 'z', 'none')[meta >> 2]]
    return variants['normal']


def mana(meta):
    # BlockFluidMana sets six quanta. Preserve the saved fill, without neighbor slopes.
    if meta >= 6:
        raise ValueError('Invalid Wizardry mana level')
    height = round(16 * (6-meta) / 6, 6)
    faces = {side: dict(texture='#flow', cullface=side) for side in ('north','south','west','east')}
    faces['down'] = dict(texture='#still', cullface='down')
    faces['up'] = dict(texture='#flow' if meta else '#still')
    if meta == 0:
        faces['up']['cullface'] = 'up'
    return dict(textures=dict(still='wizardry:fluid/mana_still', flow='wizardry:fluid/mana_flowing'),
                elements=[{'from':[0,0,0], 'to':[16,height,16], 'faces':faces}], ambientocclusion=False)


def adapt(path, rows, traits, assets, write, spec):
    with zipfile.ZipFile(path) as jar:
        root = 'assets/wizardry/'
        files = set(jar.namelist())

        def read(file):
            info = jar.getinfo(root+file)
            if info.file_size > 2 << 20:
                raise ValueError('Oversized Wizardry resource')
            return jar.read(info)

        def texture(ref, foliage):
            if not re.fullmatch(r'wizardry:(?:blocks|fluid)/(?:[a-z0-9_]+/)*[a-z0-9_]+', ref):
                raise ValueError('Unexpected Wizardry texture '+ref)
            source = 'textures/'+ref.split(':')[1]+'.png'
            data = read(source)
            with Image.open(io.BytesIO(data)) as image:
                if image.format != 'PNG' or image.width > 512 or image.height > 4096:
                    raise ValueError('Invalid Wizardry PNG')
                if foliage:
                    # Wisdom leaves use ColorizerFoliage.getFoliageColorBasic without biome access.
                    color = Image.new('RGBA',image.size,(72,181,24,255))
                    tinted = ImageChops.multiply(image.convert('RGBA'),color)
                    buffer = io.BytesIO()
                    tinted.save(buffer,format='PNG')
                    data = buffer.getvalue()
                else:
                    image.verify()
            key = 'source_'+hashlib.sha256(data).hexdigest()
            dest = assets/'textures/block'/(key+'.png')
            dest.write_bytes(data)
            if root+source+'.mcmeta' in files:
                # The original pigmented planks also carry an unsupported CTM selector.
                metadata = json.loads(read(source+'.mcmeta'))
                if 'animation' in metadata:
                    write(dest.with_suffix('.png.mcmeta'),dict(animation=metadata['animation']))
            return 'forge_unification:block/'+key

        for full,row in rows.items():
            name = row['legacy'].removeprefix('wizardry:')
            if name not in SUPPORTED or row.get('original'):
                continue
            meta = row['variant']
            source = 'blockstates/'+name+'.json'
            state = json.loads(read(source))
            variant = select(name,meta,state['variants'])
            model = variant['model']
            if model == 'forge:fluid' and name == 'mana_fluid':
                body = mana(meta)
            else:
                if not re.fullmatch('wizardry:[a-z0-9_]+',model):
                    raise ValueError('Unexpected Wizardry model '+model)
                body = json.loads(read('models/block/'+model.split(':')[1]+'.json'))
            slots = body['textures']
            textures = {key:texture(ref,name=='wisdom_leaves') for key,ref in slots.items()}
            if name == 'mana_fluid':
                textures['particle'] = textures['still']
            result = dict(textures=textures)
            if body.get('elements'):
                result['elements'] = body['elements']
                if 'ambientocclusion' in body:
                    result['ambientocclusion'] = body['ambientocclusion']
            else:
                parent = body['parent']
                result['parent'] = 'minecraft:'+('block/cube_all' if parent=='block/leaves' else parent)
            if name in ('cloud','crafting_plate'):
                row['light'] = traits[full]['light'] = 15 if name == 'crafting_plate' or meta == 1 else 0
            if name in ('cloud','crafting_plate','pearl_holder','magicians_worktable'):
                traits[full]['surface'] = 'glass'
            target = full.split(':')[1]
            block = dict(model='forge_unification:block/'+target)
            block.update({k:v for k,v in variant.items() if k in ('x','y','uvlock')})
            write(assets/'models/block'/(target+'.json'),result)
            write(assets/'blockstates'/(target+'.json'),dict(variants={'':block}))
            row.update(wizardry=True,original=dict(archiveSha256=spec['sha256'],blockstate=root+source,
                                                   textures=sorted(set(slots.values()))))
