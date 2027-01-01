# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Biomes O' Plenty 1.12 private palette. Resolve saved metadata, never execute archive code."""
import hashlib
import io
import json
import re
import zipfile

from PIL import Image, ImageChops


# Block metadata follows the Java enum order, not blockstate object order.
SOIL = 'loamy sandy silty'.split()
GEMS = 'amethyst ruby peridot topaz tanzanite malachite sapphire amber'.split()
VARIANTS = {
    'flower_0': ('clover swampflower deathbloom glowflower blue_hydrangea orange_cosmos pink_daffodil wildflower '
                 'violet white_anemone enderlotus bromeliad wilted_lily pink_hibiscus lily_of_the_valley burning_blossom').split(),
    'flower_1': 'lavender goldenrod bluebells miners_delight icy_iris rose'.split(),
    'plant_0': ('shortgrass mediumgrass bush sprout poisonivy berrybush shrub wheatgrass dampgrass koru '
                'cloverpatch leafpile deadleafpile deadgrass desertgrass desertsprouts').split(),
    'plant_1': 'dunegrass spectralfern thorn wildrice cattail rivercane tinycactus devilweed reed root rafflesia barley'.split(),
    'planks_0': 'sacred_oak cherry umbran fir ethereal magic mangrove palm redwood willow pine hellbark jacaranda mahogany ebony eucalyptus'.split(),
    'terrarium': 'fern mushroom cactus flax flower koru bamboo beach glowshroom dead mystic ominous wasteland origin nether ender'.split(),
    'mushroom': 'toadstool portobello blue_milk_cap glowshroom flat_mushroom shadow_shroom'.split(),
    'hive': 'hive honeycomb empty_honeycomb filled_honeycomb'.split(),
    'coral': 'pink orange blue glowing algae'.split(),
    'waterlily': 'medium small tiny flower'.split(),
    'white_sandstone': ['default', 'chiseled', 'smooth'],
    'mud': ['mud'], 'grass_path': SOIL, 'gem_block': GEMS, 'gem_ore': GEMS,
}
GRASS = 'spectral_moss overgrown_stone loamy sandy silty origin overgrown_netherrack daisy mycelial_netherrack'.split()
DOUBLE = 'flax tall_cattail eyebulb sea_oats'.split()
FLUIDS = {'blood', 'honey', 'sand', 'hot_spring_water', 'poison'}
LIGHT = {('flower_0', 3): 9, ('flower_0', 10): 5, ('flower_0', 15): 9, ('mushroom', 3): 6,
         ('coral', 3): 10, ('crystal', 0): 15, ('blue_fire', 0): 15}
RENAME = {'grass_top':'grass_block_top', 'grass_path_top':'dirt_path_top', 'waterlily':'lily_pad'}
PARENTS = {'tinted_cross':'cross', 'fire_floor':'template_fire_floor', 'fence_gate_closed':'template_fence_gate',
           'fence_gate_open':'template_fence_gate_open', 'door_bottom':'door_bottom_left', 'door_top':'door_top_left',
           'door_bottom_rh':'door_bottom_right', 'door_top_rh':'door_top_right'}


def selector(name, meta):
    if name in VARIANTS:
        return 'variant='+VARIANTS[name][meta]
    if name == 'dirt':
        return f"coarse={'true' if meta & 8 else 'false'},variant={SOIL[meta & 7]}"
    if name == 'grass':
        return 'snowy=false,variant='+GRASS[meta]
    if name == 'farmland_0':
        return f'moisture={meta >> 1},variant={SOIL[meta & 1]}'
    if name == 'double_plant':
        return f"half={'upper' if meta & 8 else 'lower'},variant={DOUBLE[meta & 3]}"
    if name == 'bamboo':
        return f'age={meta}'
    if name == 'seaweed':
        return 'position=single,variant=kelp'
    if name in ('ivy', 'willow_vine'):
        return ','.join(f'{side}={str(bool(meta & mask)).lower()}'
                        for side,mask in (('east',8),('north',4),('south',1),('up',0),('west',2)))
    if name.endswith('_stairs'):
        facing = ('east','west','south','north')[meta & 3]
        return f"facing={facing},half={'top' if meta & 4 else 'bottom'},shape=straight"
    if name.endswith('_fence_gate'):
        facing = ('south','west','north','east')[meta & 3]
        return f"facing={facing},in_wall=false,open={'true' if meta & 4 else 'false'}"
    if name.endswith('_door_block'):
        # Separate legacy halves only carry their own properties. The other
        # half's hinge/facing cannot be inferred from a palette-wide entry.
        upper = bool(meta & 8)
        facing = 'east' if upper else ('east','south','west','north')[meta & 3]
        hinge = 'right' if upper and meta & 1 else 'left'
        opened = 'true' if not upper and meta & 4 else 'false'
        return f"facing={facing},half={'upper' if upper else 'lower'},hinge={hinge},open={opened}"
    return 'normal'


def adapt(path, rows, traits, assets, write, spec):
    with zipfile.ZipFile(path) as archive:
        root = 'assets/biomesoplenty/'
        files = set(archive.namelist())

        def read(resource):
            info = archive.getinfo(root+resource)
            if info.file_size > 2 << 20:
                raise ValueError('Oversized Biomes O Plenty asset')
            return archive.read(info)

        def image(resource):
            source = 'textures/'+resource+'.png'
            used.add(resource)
            data = read(source)
            with Image.open(io.BytesIO(data)) as source_image:
                if source_image.format != 'PNG' or source_image.width > 512 or source_image.height > 4096:
                    raise ValueError('Invalid Biomes O Plenty texture')
                return source_image.convert('RGBA')

        def texture(ref, tint=False, overlay=None):
            if not ref.startswith('biomesoplenty:'):
                vanilla = ref.removeprefix('minecraft:').removeprefix('blocks/')
                if not re.fullmatch('[a-z0-9_]+', vanilla):
                    raise ValueError('Invalid vanilla texture')
                if vanilla != 'grass_top' or not tint:
                    return 'minecraft:block/'+RENAME.get(vanilla, vanilla)
                ref = 'biomesoplenty:blocks/grass_top'
            resource = ref.split(':')[1]
            source = 'textures/'+resource+'.png'
            raw = read(source)
            original = image(resource)
            # A saved palette ID has no original biome tint resolver. Apply a
            # stable foliage tint to grayscale layers only, preserving alpha.
            if tint or overlay:
                def color(layer):
                    return ImageChops.multiply(layer, Image.new('RGBA', layer.size, (118,181,75,255)))
                if tint:
                    original = color(original)
                if overlay:
                    original = Image.alpha_composite(original, color(image(overlay.split(':')[1])))
                out = io.BytesIO()
                original.save(out, format='PNG')
                raw = out.getvalue()
            stem = 'source_'+hashlib.sha256(raw).hexdigest()
            dest = assets/'textures/block'/(stem+'.png')
            dest.write_bytes(raw)
            if root+source+'.mcmeta' in files:
                write(dest.with_suffix('.png.mcmeta'), json.loads(read(source+'.mcmeta')))
            return 'forge_unification:block/'+stem

        def model(stem):
            body = json.loads(read('models/block/'+stem+'.json'))
            parent = body.get('parent','')
            if parent.startswith('biomesoplenty:block/'):
                base = json.loads(read('models/'+parent.split(':')[1]+'.json'))
                body = {**base, **body, 'textures':{**base['textures'], **body.get('textures', {})}}
                parent = base.get('parent','')
            kind = parent.removeprefix('block/')
            slots = body['textures']
            tinted = {'cross'} if kind == 'tinted_cross' else set()
            if kind == 'grass':
                kind = 'cube_bottom_top'
                tinted.add('top')
            if kind == 'grass_path':
                kind = 'dirt_path'
                slots['dirt'] = slots['side']
            if kind == 'fire_floor':
                slots['texture'] = slots['fire']
            for element in body.get('elements', []):
                for face in element['faces'].values():
                    if face.pop('tintindex', -1) >= 0:
                        tinted.add(face['texture'][1:])
            refs = {}
            for key, ref in slots.items():
                if key == 'overlay' or ref.startswith('#'):
                    continue
                refs[key] = texture(ref, tint=key in tinted, overlay=slots.get('overlay') if key=='side' else None)
            for key, ref in slots.items():
                if ref.startswith('#'):
                    refs[key] = refs[ref[1:]]
            if body.get('elements'):
                return dict(textures=refs, elements=body['elements'])
            return dict(parent='minecraft:block/'+PARENTS.get(kind,kind), textures=refs)

        for full, row in rows.items():
            if row.get('original'):
                if row['original']['archiveSha256'] != spec['sha256']:
                    raise ValueError('Biomes O Plenty model archive mismatch')
                row['bop'] = True
                continue
            name = row['legacy'].removeprefix('biomesoplenty:')
            meta = row['variant']
            blockstate = 'blockstates/'+name+'.json'
            target = full.split(':')[1]
            used = set()
            state = dict(model='forge_unification:block/'+target)
            if name in FLUIDS:
                body = dict(parent='minecraft:block/cube_all', textures={'all':texture('biomesoplenty:blocks/'+name+'_still')})
                row['family'] = traits[full]['surface'] = 'liquid'
            elif root+blockstate in files:
                source = json.loads(read(blockstate))
                if name == 'blue_fire' or name == 'bramble_plant' or name.endswith('_fence'):
                    selected = source['multipart'][0]['apply']
                else:
                    selected = source.get('variants',{}).get(selector(name,meta))
                if not selected:
                    continue
                variant = selected[0] if isinstance(selected,list) else selected
                state.update({k:v for k,v in variant.items() if k in ('x','y','uvlock')})
                body = model(variant['model'].removeprefix('biomesoplenty:'))
            else:
                continue
            if name == 'coral':
                row['family'] = 'plant'
                traits[full]['surface'] = 'aquatic'
            if (name,meta) in LIGHT:
                row['light'] = traits[full]['light'] = LIGHT[name,meta]
            write(assets/'models/block'/(target+'.json'), body)
            write(assets/'blockstates'/(target+'.json'), dict(variants={'':state}))
            row.update(bop=True, original=dict(archiveSha256=spec['sha256'], textures=sorted(used)))
