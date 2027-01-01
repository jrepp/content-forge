# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Recover Thermal Foundation 2.6 ore metadata, storage blocks and animated fluids."""
import hashlib
import io
import json
import re
import zipfile

from PIL import Image

# BlockOreFluid.Type assigns red sand last, although its blockstate lists it second.
METALS = ('copper', 'tin', 'silver', 'lead', 'aluminum', 'nickel', 'platinum', 'iridium', 'mithril')
ORES = ('crude_oil_sand', 'crude_oil_gravel', 'redstone', 'glowstone', 'ender', 'crude_oil_red_sand')
TYPES = {'ore':METALS, 'storage':METALS, 'ore_fluid':ORES}
# Quanta per source block and TFFluids luminosity. Glowstone rises.
FLUIDS = {'crude_oil':(6,0), 'petrotheum':(6,0), 'redstone':(8,7), 'glowstone':(2,15), 'pyrotheum':(5,15)}


def fluid_model(name, level, texture):
    quanta, _ = FLUIDS[name]
    height = 16*(quanta-level)/quanta
    bottom = 16-height if name=='glowstone' else 0
    still = texture('fluid/'+name+'_still')
    side = texture('fluid/'+name+'_flow') if level else still
    faces = {}
    for face in ('up','down','north','south','west','east'):
        horizontal = face in ('up','down')
        layer = dict(texture='#still' if horizontal else '#side')
        if not horizontal or (face=='down' and bottom==0) or (face=='up' and bottom+height==16):
            layer['cullface'] = face
        faces[face] = layer
    body = {'from':[0,bottom,0],'to':[16,bottom+height,16],'faces':faces}
    return dict(elements=[body], textures=dict(still=still, side=side, particle=still), ambientocclusion=False)


def adapt(path, rows, traits, assets, write, spec):
    with zipfile.ZipFile(path) as archive:
        cache = {}

        def read(file):
            info = archive.getinfo('assets/thermalfoundation/'+file)
            if info.file_size > 1024*1024:
                raise ValueError('Oversized Thermal Foundation asset')
            return archive.read(info)

        def texture(stem):
            if stem in cache:
                return cache[stem]
            if not re.fullmatch(r'(ore|storage|fluid)/[a-z0-9_]+',stem):
                raise ValueError('Unknown Thermal Foundation texture '+stem)
            file = 'textures/blocks/'+stem+'.png'
            raw = read(file)
            with Image.open(io.BytesIO(raw)) as image:
                if image.format!='PNG' or image.width not in (16,32) or image.height%image.width or image.height>2048:
                    raise ValueError('Invalid Thermal Foundation texture '+stem)
                frames = image.height//image.width
                image.verify()
            name = 'source_'+hashlib.sha256(raw).hexdigest()
            output = assets/'textures/block'/(name+'.png')
            if frames > 1:
                metadata = read(file+'.mcmeta')
                animation = json.loads(metadata)['animation']
                if animation.get('frametime',1)<1 or any(i not in range(frames) for i in animation.get('frames',[])):
                    raise ValueError('Invalid Thermal Foundation animation '+stem)
                output.with_suffix('.png.mcmeta').write_bytes(metadata)
            output.write_bytes(raw)
            cache[stem] = 'forge_unification:block/'+name
            return cache[stem]

        for key, entry in rows.items():
            source = entry.get('legacy','')
            if not source.startswith('thermalfoundation:') or entry.get('original') or entry.get('shape')!='cube':
                continue
            block = source.split(':')[1]
            meta = entry['variant']
            if block in TYPES and meta in range(len(TYPES[block])):
                variant = TYPES[block][meta]
                data = json.loads(read('blockstates/'+block+'.json'))
                ref = data['variants']['type'][variant]['textures']['all']
                if not ref.startswith('thermalfoundation:blocks/'):
                    raise ValueError('Invalid Thermal Foundation texture namespace')
                body = dict(parent='minecraft:block/cube_all',textures=dict(all=texture(ref.split('/',1)[1])))
                light = {'redstone':7,'glowstone':15,'ender':3}.get(variant,0)
                family = 'ore' if block!='storage' else 'metal'
            elif block.startswith('fluid_') and block[6:] in FLUIDS:
                variant = block[6:]
                quanta,light = FLUIDS[variant]
                if meta not in range(quanta):
                    continue
                body = fluid_model(variant,meta,texture)
                family = 'liquid'
            else:
                continue
            name = key.split(':')[1]
            write(assets/'models/block'/(name+'.json'),body)
            entry.update(thermal=True,family=family,light=light,
                         original=dict(archiveSha256=spec['sha256'],variant=variant))
            traits[key].update(surface=family,light=light)
