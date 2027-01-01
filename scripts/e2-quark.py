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


WOODS = ('spruce','birch','jungle','acacia','dark_oak')
CHEST_YAW = {2:0,3:180,4:270,5:90}


class SavedVisuals:
    """Keep only species and position. Pair across chunks, never across dimensions."""
    def __init__(self):
        self.tiles = {}

    def add(self, world, tag):
        if str(tag.get('id','')) != 'quark:quark_chest':
            return
        wood = str(tag.get('type',''))
        if wood not in WOODS:
            return
        x,y,z = (int(tag[k]) for k in 'xyz')
        if not 0 <= y < 256:
            raise ValueError('Invalid Quark chest height')
        self.tiles[world,x,y,z] = wood

    def rows(self):
        adjacent = {}
        for key,wood in self.tiles.items():
            world,x,y,z = key
            neighbors = [(world,x+dx,y,z+dz) for dx,dz in ((1,0),(-1,0),(0,1),(0,-1))]
            matches = [other for other in neighbors if self.tiles.get(other)==wood]
            if len(matches)==1:
                adjacent[key] = matches[0]
        for key,wood in sorted(self.tiles.items()):
            world,x,y,z = key
            other = adjacent.get(key)
            side = 0
            if other and adjacent.get(other)==key:
                side = 1 if other > key else 2
            yield world/'furnishings',[x,y,z,3*WOODS.index(wood)+side,'quark_chest']


def chest_model(meta, side, sprite):
    """Closed 1.12 chest. Clip the 30px shell and 2px lock at the shared boundary."""
    # North and east have the same handedness for a positive-axis neighbor.
    west = side == (1 if meta in (2,5) else 2)
    scale = 8 if side else 4
    elements = []

    def box(width, depth, bottom, top, north, offset, crop=0):
        half = width//2
        start,end = (0,half) if west else ((half,width) if side else (0,width))
        x = 8-half if not side else (16-half if west else 0)
        z = north+depth
        v = offset+depth+crop
        faces = {}

        def face(name,u1,v1,u2,v2):
            faces[name] = dict(texture='#chest',uv=[u1/scale,v1/scale,u2/scale,v2/scale])

        # North faces read from positive X to negative X. Back faces read in reverse.
        face('north',depth+width-end,v,depth+width-start,v+top-bottom)
        face('south',2*depth+width+start,v,2*depth+width+end,v+top-bottom)
        if not side or west:
            face('west',depth+width,v,2*depth+width,v+top-bottom)
        if not west:
            face('east',0,v,depth,v+top-bottom)
        if bottom:
            face('up',depth+width-start,offset+depth,depth+width-end,offset)
        if bottom!=9:
            face('down',depth+2*width-start,offset,depth+2*width-end,offset+depth)
        elements.append({'from':[x,bottom,north],'to':[x+end-start,top,z],'faces':faces})

    # Original box overlaps the lid by one pixel. Crop that hidden strip.
    box(30 if side else 14,14,0,9,1,19,1)
    box(30 if side else 14,14,9,14,1,0)
    box(2,1,7,11,0,0)
    return dict(textures=dict(chest=sprite,particle=sprite),elements=elements)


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
            if not re.fullmatch('blocks/(?:chests/)?[a-z0-9_]+',stem):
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
                if stem.startswith('blocks/chests/') and stem.endswith('_double'):
                    if image.size != (128,64):
                        raise ValueError('Invalid Quark double chest atlas')
                    padded = Image.new('RGBA',(128,128))
                    padded.paste(image.convert('RGBA'))
                    buffer = io.BytesIO()
                    padded.save(buffer,format='PNG')
                    data = buffer.getvalue()
                elif tint is not None:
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
            if name=='custom_chest' and meta in CHEST_YAW and not row.get('original'):
                target = full.split(':')[1]
                used = set()
                variants = {}
                for index,wood in enumerate(WOODS):
                    base = 'quark:blocks/chests/'+wood
                    single,double = texture(base),texture(base+'_double')
                    for side in range(3):
                        part = 3*index+side
                        model = target+(f'_part_{part}' if part else '')
                        body = chest_model(meta,side,double if side else single)
                        write(assets/'models/block'/(model+'.json'),body)
                        variants[f'part={part}'] = dict(model='forge_unification:block/'+model,y=CHEST_YAW[meta])
                write(assets/'blockstates'/(target+'.json'),dict(variants=variants))
                row.update(quark=True,partStates=len(variants),original=dict(
                    archiveSha256=spec['sha256'],textures=sorted(used)))
                traits[full]['surface'] = 'quark_chest'
                continue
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
