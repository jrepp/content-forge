# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Resolve Natura 4.3.2.69 foliage, timber, fruit and construction variants."""
import hashlib
import io
import json
from pathlib import Path
import re
import zipfile

from PIL import Image, ImageChops


# Nether logs, saplings and leaves have distinct enums at the same metadata indices.
WOODS = ('maple','silverbell','amaranth','tiger','willow','eucalyptus','hopseed','sakura','redwood')
SPECIES = {
    'overworld_logs': WOODS[:4], 'overworld_logs2': WOODS[4:8],
    'overworld_leaves': WOODS[:4], 'overworld_leaves2': WOODS[4:8],
    'overworld_sapling': WOODS[:4], 'overworld_sapling2': WOODS[4:8],
    'nether_logs': ('ghostwood','darkwood','fusewood'),
    'nether_leaves': ('ghostwood','bloodwood','fusewood'),
    'nether_leaves2': ('darkwood','darkwood_flowering','darkwood_fruit'),
    'nether_sapling': ('ghostwood','fusewood','darkwood'),
}
# LeavesColorizer's static colors apply when no per-position biome is available.
TINT = {'maple':0xcc5718, 'amaranth':0x99cd51, 'eucalyptus':0x77ab2f, 'hopseed':0x77ab2f}


def select(name, meta, variants):
    if not 0 <= meta < 16:
        raise ValueError('Invalid Natura metadata')
    if name in SPECIES:
        species = SPECIES[name][meta & 3]
        if 'sapling' in name:
            return variants['foliage'][species]
        if 'logs' in name:
            axis = ('y','x','z','none')[meta >> 2]
            return {**variants['type'][species], **variants['axis'][axis]}
        return variants['type'][species]
    if name == 'nether_logs2':
        return variants['meta'][str(meta)]
    if name == 'overworld_planks':
        return variants['type'][WOODS[meta]]
    if name == 'colored_grass' and meta == 0:
        return variants['type']['topiary']
    if '_berrybush_' in name:
        return variants['age'][str(meta)]
    if name == 'saguaro_fruit':
        return variants['facing'][('south','west','north','east')[meta & 3]]
    if name in ('saguaro','eucalyptus_fence'):
        return {}
    if name == 'bluebells_flower':
        return variants['normal']
    if name in ('nether_button','sakura_button'):
        facing = ('down','up','north','south','west','east')[meta & 7]
        return variants[f'facing={facing},powered={str(bool(meta & 8)).lower()}']
    if name == 'overworld_stairs_eucalyptus':
        facing = ('east','west','south','north')[meta & 3]
        half = 'top' if meta & 4 else 'bottom'
        return variants[f'facing={facing},half={half},shape=straight']
    return None


def adapt(path, rows, traits, assets, write, spec):
    with zipfile.ZipFile(path) as jar:
        root = 'assets/natura/'
        files = set(jar.namelist())

        def read(file):
            info = jar.getinfo(root+file)
            if info.file_size > 2 << 20:
                raise ValueError('Oversized Natura resource')
            return jar.read(info)

        def texture(ref, tint):
            if ref == 'blocks/netherrack':
                return 'minecraft:block/netherrack'
            if not re.fullmatch(r'natura:blocks/(?:[a-z0-9_]+/)*[a-z0-9_]+', ref):
                raise ValueError('Unexpected Natura texture '+ref)
            source = 'textures/'+ref.split(':')[1]+'.png'
            data = read(source)
            with Image.open(io.BytesIO(data)) as image:
                if image.format != 'PNG' or image.width > 512 or image.height > 4096:
                    raise ValueError('Invalid Natura PNG')
                if tint is not None:
                    color = (tint >> 16, tint >> 8 & 255, tint & 255, 255)
                    tinted = ImageChops.multiply(image.convert('RGBA'),Image.new('RGBA',image.size,color))
                    buffer = io.BytesIO()
                    tinted.save(buffer,format='PNG')
                    data = buffer.getvalue()
                else:
                    image.verify()
            key = 'source_'+hashlib.sha256(data).hexdigest()
            dest = assets/'textures/block'/(key+'.png')
            dest.write_bytes(data)
            if root+source+'.mcmeta' in files:
                metadata = json.loads(read(source+'.mcmeta'))
                if 'animation' in metadata:
                    write(dest.with_suffix('.png.mcmeta'),dict(animation=metadata['animation']))
            return 'forge_unification:block/'+key

        def custom(model):
            if not re.fullmatch('natura:[a-z0-9_]+',model):
                raise ValueError('Unexpected Natura model '+model)
            return json.loads(read('models/block/'+model.split(':')[1]+'.json'))

        for full,row in rows.items():
            name = row['legacy'].removeprefix('natura:')
            meta = row['variant']
            source = 'blockstates/'+name+'.json'
            if root+source not in files or row.get('original'):
                continue
            state = json.loads(read(source))
            defaults = state.get('defaults',{})
            selected = select(name,meta,state['variants'])
            if selected is None:
                continue
            if isinstance(selected,list):
                selected = selected[0]
            model = selected.get('model',defaults.get('model'))
            body = custom(model) if model.startswith('natura:') else {}
            if name == 'saguaro':
                # Side branches need neighbors. Use Natura's vertical trunk pieces here.
                for side in ('up','down'):
                    piece = state['variants'][side]['true']['submodel']
                    body['elements'].extend(custom(piece)['elements'])
            slots = {**defaults.get('textures',{}), **body.get('textures',{}), **selected.get('textures',{})}
            tint = None
            if 'leaves' in name:
                tint = TINT.get(SPECIES[name][meta & 3])
            if name == 'colored_grass':
                # Topiary's static ColorizerGrass(0.5,1.0) samples the center of the core grass map.
                grass = Path(__file__).resolve().parents[1]/'out/assets/minecraft/textures/colormap/grass.png'
                with Image.open(grass) as image:
                    tint = int.from_bytes(bytes(image.convert('RGB').getpixel((127,127))),'big')
            textures = {k:texture(v,tint) for k,v in slots.items() if not v.startswith('#')}
            for key,ref in slots.items():
                if ref.startswith('#'):
                    textures[key] = textures[ref[1:]]
            result = dict(textures=textures)
            if body.get('elements'):
                result['elements'] = body['elements']
                if 'ambientocclusion' in body:
                    result['ambientocclusion'] = body['ambientocclusion']
                if tint is not None:
                    for element in body['elements']:
                        for face in element['faces'].values():
                            face.pop('tintindex',None)
            else:
                result['parent'] = 'minecraft:block/'+('cube_all' if model=='leaves' else model)
            if name in ('bluebells_flower','saguaro_fruit','nether_button','sakura_button') or '_berrybush_' in name:
                row['family'] = traits[full]['surface'] = 'plant'
            if name in ('saguaro','eucalyptus_fence'):
                traits[full]['surface'] = 'glass'
            target = full.split(':')[1]
            block = dict(model='forge_unification:block/'+target)
            block.update({k:v for k,v in {**defaults,**selected}.items() if k in ('x','y','uvlock')})
            write(assets/'models/block'/(target+'.json'),result)
            write(assets/'blockstates'/(target+'.json'),dict(variants={'':block}))
            used = sorted({v for v in slots.values() if not v.startswith('#')})
            row.update(natura=True,original=dict(archiveSha256=spec['sha256'],blockstate=root+source,textures=used))
