# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Private TConstruct 2.13 island, table and building surfaces. Ores belong to surface."""
import hashlib
import io
import json
import re
import zipfile

from PIL import Image, ImageChops

# Enum order in BlockSlime, BlockSlimeDirt and BlockToolTable differs from JSON order.
DIRT = ('green','blue','purple','magma')
SLIME = ('green','blue','purple','blood','magma','pink')
TABLE = ('craftingstation','stenciltable','partbuilder','toolstation','patternchest','partchest')
# SlimeColorizer's inventory colors, without its world-coordinate gradient.
FOLIAGE = (0x2aec81,0xa92dff,0xd09800)
FLUIDS = {'blueslime':0xef67f0f5,'purpleslime':0xefd236ff}
VANILLA = {'minecraft:blocks/planks_oak':'minecraft:block/oak_planks',
           'minecraft:blocks/log_oak':'minecraft:block/oak_log'}


def vines(mask, texture):
    # BlockVine uses horizontal facing indices. Each attachment is double-sided.
    elements = []
    for bit,side in enumerate(('south','west','north','east')):
        if mask & (1 << bit):
            axis = 0 if side in ('west','east') else 2
            start,end = [0,0,0],[16,16,16]
            start[axis] = end[axis] = 0.8 if side in ('west','north') else 15.2
            faces = {face:dict(texture='#vine',uv=[0,0,16,16]) for face in
                     (('west','east') if axis==0 else ('north','south'))}
            elements.append({'from':start,'to':end,'faces':faces,'shade':False})
    return dict(elements=elements,textures=dict(vine=texture,particle=texture))


def liquid(level, tint, texture):
    still = texture('fluids/liquid',tint)
    flow = texture('fluids/liquid_flow',tint)
    height = 16-2*level
    faces = {side:dict(texture='#flow',uv=[4,12-height/2,12,12],cullface=side)
             for side in ('north','south','east','west')}
    faces['down'] = dict(texture='#still',cullface='down')
    faces['up'] = dict(texture='#still',cullface='up') if not level else dict(texture='#still')
    layer = {'from':[0,0,0],'to':[16,height,16],'faces':faces}
    return dict(elements=[layer],ambientocclusion=False,textures=dict(still=still,flow=flow,particle=still))


def adapt(path, rows, traits, assets, write, spec):
    with zipfile.ZipFile(path) as archive:
        cache = {}

        def read(file):
            info = archive.getinfo('assets/tconstruct/'+file)
            if info.file_size > 1024*1024:
                raise ValueError('Oversize TConstruct resource')
            return archive.read(info)

        def texture(stem,tint=None,under=None):
            if stem in VANILLA:
                return VANILLA[stem]
            stem = stem.removeprefix('tconstruct:blocks/')
            if not re.fullmatch('[a-z0-9_/]+',stem):
                raise ValueError('Invalid TConstruct texture')
            file = 'textures/blocks/'+stem+'.png'
            used.add(file)
            if under:
                used.add('textures/blocks/'+under+'.png')
            key = (stem,tint,under)
            if key in cache:
                return cache[key]
            raw = read(file)
            if tint is not None:
                image = Image.open(io.BytesIO(raw)).convert('RGBA')
                rgba = ((tint>>16)&255,(tint>>8)&255,tint&255,tint>>24 or 255)
                image = ImageChops.multiply(image,Image.new('RGBA',image.size,rgba))
                if under:
                    base = read('textures/blocks/'+under+'.png')
                    image = Image.alpha_composite(Image.open(io.BytesIO(base)).convert('RGBA'),image)
                buf = io.BytesIO()
                image.save(buf,format='PNG')
                raw = buf.getvalue()
            name = 'source_'+hashlib.sha256(raw).hexdigest()
            output = assets/'textures/block'/(name+'.png')
            output.write_bytes(raw)
            if 'assets/tconstruct/'+file+'.mcmeta' in archive.NameToInfo:
                output.with_suffix('.png.mcmeta').write_bytes(read(file+'.mcmeta'))
            cache[key] = 'forge_unification:block/'+name
            return cache[key]

        def model(name):
            file = 'models/block/'+name+'.json'
            used.add(file)
            return json.loads(read(file))

        def table(kind):
            if kind in ('patternchest','partchest'):
                data = json.loads(read('blockstates/tooltables.json'))
                slots = data['variants']['type='+kind]['textures']
                parts = model('patternchest')['elements']
                slots['particle'] = slots['side']
            else:
                slots = model(kind)['textures']
                parts = model('table')['elements']
            return dict(elements=parts,textures={k:texture(v) for k,v in slots.items()})

        def cube(ref):
            return dict(parent='minecraft:block/cube_all',textures=dict(all=ref))

        for key,entry in rows.items():
            legacy = entry.get('legacy','')
            if entry.get('original') or not legacy.startswith('tconstruct:'):
                continue
            block = legacy.split(':')[1]
            meta = entry['variant']
            used = set()
            family = None
            state = {}
            vine = re.fullmatch('slime_vine_(blue|purple)(_mid|_end)?',block)
            if block=='slime_dirt' and meta in range(len(DIRT)):
                body = cube(texture('slime/slimedirt_'+DIRT[meta]))
            elif block=='slime_congealed' and meta in range(len(SLIME)):
                body = cube(texture('slime/slimeblock_'+SLIME[meta]))
            elif block=='slime_grass' and meta in range(15) and meta%5:
                soil = 'slime/slimedirt_'+DIRT[meta%5-1]
                tint = FOLIAGE[meta//5]
                body = dict(parent='minecraft:block/cube_bottom_top',textures=dict(
                    bottom=texture(soil),side=texture('slime/slimegrass_overlay',tint,soil),
                    top=texture('slime/slimegrass_top',tint)))
            elif block=='slime_grass_tall' and meta in range(12) and meta%4 in (0,1):
                stem = 'slime/slimegrass_'+('fern' if meta%4 else 'tall')
                body = dict(parent='minecraft:block/cross',textures=dict(cross=texture(stem,FOLIAGE[meta//4])))
                family = 'plant'
            elif block=='slime_leaves' and meta in range(16) and meta%4<3:
                body = cube(texture('slime/slimeleaves',FOLIAGE[meta%4]))
            elif vine and meta in range(1,16):
                tint = FOLIAGE[0 if vine[1]=='blue' else 1]
                body = vines(meta,texture('slime/slimevine'+(vine[2] or ''),tint))
                family = 'plant'
            elif block in FLUIDS and meta in range(8):
                body = liquid(meta,FLUIDS[block],texture)
                family = 'liquid'
            elif block in ('clear_glass','seared_glass') and meta==0:
                body = cube(texture('connected/'+block+'/normal'))
            elif block=='seared_stairs_brick' and meta in range(8):
                variant = 'facing='+('east','west','south','north')[meta%4]
                variant += ',half='+('top' if meta&4 else 'bottom')+',shape=straight'
                data = json.loads(read('blockstates/seared_stairs_brick.json'))
                part = data['variants'][variant]
                state = {k:part[k] for k in ('x','y') if k in part}
                state['uvlock'] = True
                ref = texture('smeltery/seared_brick')
                body = dict(parent='minecraft:block/stairs',textures=dict.fromkeys(('bottom','side','top'),ref))
            elif block=='stone_ladder' and meta in (2,3,4,5):
                state['y'] = {2:0,3:180,4:270,5:90}[meta]
                ref = texture('stone_ladder')
                faces = {side:dict(texture='#ladder',uv=[0,0,16,16]) for side in ('north','south')}
                layer = {'from':[0,0,15.2],'to':[16,16,15.2],'faces':faces}
                body = dict(elements=[layer],textures=dict(ladder=ref,particle=ref))
                family = 'plant'
            elif block=='rack' and meta>>1 in range(1,5):
                state['y'] = {1:90,2:270,3:180,4:0}[meta>>1]
                body = model('rack_side')
                body['textures'] = dict(leg='minecraft:block/oak_planks',particle='minecraft:block/oak_planks')
            elif block=='tooltables' and meta in range(len(TABLE)):
                body = table(TABLE[meta])
            else:
                continue
            name = key.split(':')[1]
            state['model'] = 'forge_unification:block/'+name
            write(assets/'models/block'/(name+'.json'),body)
            write(assets/'blockstates'/(name+'.json'),dict(variants={'':state}))
            if family:
                traits[key]['surface'] = entry['family'] = family
            entry.update(tinker=True,original=dict(archiveSha256=spec['sha256'],resources=sorted(used)))
