# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Resolve saved metadata into local, content-addressed models from pinned archives."""
import hashlib
import io
import json
import re
import zipfile
from pathlib import Path

from PIL import Image, ImageChops


def cube(texture):
    return dict(parent='minecraft:block/cube_all', textures={'all': texture})


def cross(texture):
    return dict(parent='minecraft:block/cross', textures={'cross': texture})


def column(side, end, axis, rotation):
    if axis != 'y':
        rotation['x'] = 90
        if axis == 'x':
            rotation['y'] = 90
    return dict(parent='minecraft:block/cube_column', textures=dict(side=side, end=end))


ASPECTS = dict(aer='ffff7e', terra='56c000', ignis='ff5a01', aqua='3cd4fc', ordo='d5d4ec', perditio='404040')


def cluster(raw, size, texture):
    # Eight nine-vertex shards in the pinned OBJ. Approximate each shaft and
    # point with two cuboids for the vanilla model loader.
    vertices = [[16*float(v) for v in line.split()[1:]] for line in raw.decode().splitlines() if line.startswith('v ')]
    if len(vertices) != 72:
        raise ValueError('Unexpected Thaumcraft crystal geometry')
    faces = {face: dict(texture='#crystal') for face in ('up','down','north','south','east','west')}
    elements = []
    for i in range(72 - (size+1)*18, 72, 9):
        x, y, z = zip(*vertices[i:i+9])
        height = sorted(y)[-2]
        low, high = [min(x), 0, min(z)], [max(x), height, max(z)]
        elements.append({'from': low, 'to': high, 'faces': faces})
        elements.append({'from': [min(x)+0.6,height,min(z)+0.6],
                         'to': [max(x)-0.6,max(y),max(z)-0.6], 'faces': faces})
    return dict(textures=dict(crystal=texture, particle=texture), elements=elements)


# Explicit 1.12 metadata order, independent of JSON object or zip entry ordering.
TERRAIN = {
    'immersiveengineering:ore': ('ore_copper', 'ore_aluminum', 'ore_lead', 'ore_silver', 'ore_nickel', 'ore_uranium'),
    'nuclearcraft:ore': ('ore_copper', 'ore_tin', 'ore_lead', 'ore_thorium', 'ore_uranium', 'ore_boron', 'ore_lithium', 'ore_magnesium'),
    'nuclearcraft:dry_earth': ('dry_earth',),
    'forestry:resources': ('ores/apatite', 'ores/copper', 'ores/tin'),
    'actuallyadditions:block_misc': (None, None, None, 'block_misc_ore_black_quartz', 'block_misc_wood_casing'),
    'advancedrocketry:moonturf': ('moon_turf',),
    'advancedrocketry:moonturf_dark': ('moon_turf_dark',),
    'mysticalworld:amethyst_ore': ('amethyst_ore',),
    'mysticalworld:granite_quartz_ore': ('granite_quartz_ore',),
    'draconicevolution:draconium_ore': ('animated/draconium_ore', 'animated/draconium_ore_nether', 'animated/draconium_ore_end'),
    'libvulpes:ore0': ('oredilithium',) + (None,)*7 + ('orerutile',),
    'embers:archaic_bricks': ('archaic_bricks',),
    'embers:archaic_edge': ('archaic_edge',),
    'embers:ashen_brick': ('ashen_brick',),
    'embers:ashen_tile': ('ashen_tile',),
    'astralsorcery:blockmarbledoubleslab': ('marble_bricks',),
    'tconstruct:ore': ('ore_cobalt', 'ore_ardite'),
}


def liquid(top, side, level):
    height = 16 * (8 - level) / 8
    faces = {}
    for face in ('up', 'down', 'east', 'west', 'south', 'north'):
        obj = dict(texture='#top' if face in ('up', 'down') else '#side')
        if face != 'up' or level == 0:
            obj['cullface'] = face
        faces[face] = obj
    return dict(textures=dict(top=top, side=side, particle=top), ambientocclusion=False,
                elements=[{'from':[0,0,0], 'to':[16,height,16], 'faces':faces}])


def local_model(ns, stem, texture, model):
    """Flatten local parent slots before mapping archive textures into the private pack."""
    chain = set()
    slots = {}
    elements = None
    while stem not in chain:
        chain.add(stem)
        body = model(stem)
        if not body:
            return None
        if elements is None:
            elements = body.get('elements')
        slots = {**body.get('textures', {}), **slots}
        parent = body.get('parent', '').removeprefix('minecraft:')
        if not parent.startswith(ns+':block/'):
            break
        stem = parent.split('/', 1)[1]
    else:
        raise ValueError('Cyclic model parent '+stem)
    if not elements and parent not in ('block/cube', 'block/cube_all', 'block/cross', 'block/crop', 'block/cube_column'):
        return None

    def bind(ref):
        seen = set()
        while ref.startswith('#'):
            if ref in seen or ref[1:] not in slots:
                raise ValueError('Unresolved model texture '+ref)
            seen.add(ref)
            ref = slots[ref[1:]]
        if not ref.startswith(ns+':blocks/') or not re.fullmatch(r'[a-z0-9_/]+', ref.split(':')[1]):
            raise ValueError('Unexpected texture namespace '+ref)
        return texture(ref.split(':')[1])

    result = dict(textures={k:bind(v) for k,v in slots.items()})
    if elements:
        result['elements'] = elements
    else:
        result['parent'] = 'minecraft:'+parent
    return result


def vegetation(key, meta, texture, model, rotation):
    ns, name = key.split(':')
    if ns == 'mysticalworld':
        if name == 'charred_log' and meta in (0,4,8):
            return column(texture('blocks/charred_log'), texture('blocks/charred_log_top'), 'yxz'[meta//4], rotation)
        if name in ('charred_planks', 'mud_brick') and meta == 0:
            return cube(texture('blocks/'+name))
        if name == 'thatch' and meta == 0:
            return local_model(ns, name, texture, model)
        if name == 'aubergine_crop' and meta in range(8):
            return dict(parent='minecraft:block/crop', textures=dict(crop=texture('blocks/aubergine_'+str(meta))))
    if ns == 'integrateddynamics':
        if name == 'menril_leaves' and meta in range(4):
            return local_model(ns, name, texture, model)
        if name in ('mechanical_drying_basin', 'mechanical_squeezer') and meta == 0:
            return local_model(ns, name, texture, model)
        if name in ('menril_log', 'menril_log_filled'):
            # ConfigurableBlockLog stores X/Y/Z/NONE in ordinal order.
            # The filled variant uses the lower two bits for the resin face.
            axis, side = divmod(meta, 4) if name.endswith('_filled') else (meta, 0)
            if axis not in range(4):
                return None
            if axis in (0, 2):
                rotation['x'] = 90 if name == 'menril_log' else side*90
                if axis == 0:
                    rotation['y'] = 90
                if name.endswith('_filled'):
                    name += '_side'
            elif side:
                rotation['y'] = side*90
            if axis == 3:
                name += '_bark'
            return local_model(ns, name, texture, model)
    if key == 'gardenstuff:candelilla' and meta in range(8):
        stage = (0,1,2,3,3,4,4,5)[meta]
        return local_model(ns, 'candelilla/candelilla_stage'+str(stage), texture, model)
    if key == 'environmentalmaterials:alabaster' and meta in range(16):
        color = 'white orange magenta light_blue yellow lime pink gray silver cyan purple blue brown green red black'.split()[meta]
        return local_model(ns, 'alabaster_'+color, texture, model)
    if ns == 'nuclearcraft':
        if meta == 0 and name in ('glowing_mushroom', 'water_source', 'water_source_compact',
                                  'water_source_dense', 'cobblestone_generator_compact'):
            return local_model(ns, name, texture, model)
        if name.endswith(('_idle','_active')) and meta in range(2,6):
            result = local_model(ns, name, texture, model)
            if result:
                rotation['y'] = (0,180,270,90)[meta-2]
            return result
    if key == 'compactmachines3:wall' and meta == 0:
        return cube(texture('blocks/wall'))
    if key == 'embers:archaic_light' and meta == 0:
        return local_model(ns, name, texture, model)
    if ns == 'thaumcraft' and name in ('cinderpearl','shimmerleaf','vishroom') and meta == 0:
        return cross(texture('blocks/'+name))
    if key == 'thaumcraft:grass_ambient' and meta == 0:
        # The pinned state uses vanilla grass_normal with a biome tint.
        return dict(parent='minecraft:block/grass_block', textures={})


def chamber_wall(meta, doc, texture):
    # BlockPressureChamberWall indexes EnumWallState.values(), not the JSON order.
    states = ('none', 'center', 'xedge', 'zedge', 'yedge', 'xmin_ymin_zmin',
              'xmin_ymin_zmax', 'xmin_ymax_zmin', 'xmin_ymax_zmax')
    if meta not in range(len(states)):
        return None
    variant = doc['variants']['wall_state'][states[meta]]
    parent = variant.get('model', doc['defaults']['model'])
    required = {'cube_all': {'all'}, 'cube': {'up','down','east','west','north','south'}}
    if set(variant['textures']) != required[parent]:
        raise ValueError('Incomplete chamber wall faces')
    slots = {**doc['defaults']['textures'], **variant['textures']}
    body = dict(parent='block/'+parent, textures=slots)
    return local_model('pneumaticcraft', 'pressure_chamber_wall', texture, lambda _: body)


def saved_visual(key, meta, texture, model, state, definition):
    """Resolve saved model selectors, without assuming unsaved active machine state."""
    ns, block = key.split(':', 1)
    if ns == 'mysticalworld':
        if block == 'gall_apple_crop' and 0 <= meta < 16:
            # BlockOakApple stores AGE in bits 2..3 and horizontal EnumFacing in 0..1.
            facing = ('south', 'west', 'north', 'east')[meta & 3]
            variant = definition['variants'][f'age={meta >> 2},facing={facing}']
        elif block == 'slime_eggs' and 0 <= meta <= 3:
            # The variants differ by random rotation only. Use the unrotated option.
            variant = definition['variants'][f'count={meta}'][0]
        else:
            return None
        name = variant['model']
        if not re.fullmatch(r'mysticalworld:(?:gall_apple_stage_[1-4]|slime_egg(?:_two|_three|_four)?)', name):
            raise ValueError('Unexpected crop or egg model')
        if 'y' in variant:
            state['y'] = variant['y']
        body = model(name.split(':')[1])
        slots = {}
        for slot, ref in body['textures'].items():
            if ref == 'blocks/log_big_oak':
                slots[slot] = 'minecraft:block/dark_oak_log'
            elif ref == 'blocks/slime':
                slots[slot] = 'minecraft:block/slime_block'
            elif ref == 'mysticalworld:blocks/gall_apple':
                slots[slot] = texture('blocks/gall_apple')
            else:
                raise ValueError('Unexpected crop or egg material')
        return dict(textures=slots, elements=body['elements'])
    if ns == 'draconicevolution':
        defaults = definition['defaults']
        if block == 'grinder' and 2 <= meta <= 5:
            facing = ('north', 'south', 'west', 'east')[meta - 2]
            state['y'] = definition['variants']['facing'][facing].get('y', 0)
            body = dict(parent='minecraft:block/cube')
        elif block in ('diss_enchanter', 'energy_infuser', 'fusion_crafting_core') and meta == 0:
            if defaults['model'] != key:
                raise ValueError('Unexpected machine model')
            body = model(block)
        else:
            return None
        slots = {**body.get('textures', {}), **defaults.get('textures', {})}
        if not all(re.fullmatch(r'draconicevolution:blocks/[a-z0-9_/]+', ref) for ref in slots.values()):
            raise ValueError('Unexpected machine material')
        body['textures'] = {slot:texture(ref.split(':')[1]) for slot,ref in slots.items()}
        # The old fusion core uses bare slot names in its element faces.
        for part in body.get('elements', []):
            for face in part['faces'].values():
                if face['texture'] in slots:
                    face['texture'] = '#' + face['texture']
        return body


def resolve(key, meta, texture, model, rotation):
    # LibVulpes uses the high metadata bit for the assembled machine. Its
    # pinned 'varient' selectors reuse the same cube on both sides of that bit.
    if key in ('libvulpes:structuremachine', 'libvulpes:forgepowerinput', 'libvulpes:hatch'):
        if not 0 <= meta <= 15:
            return None
        if key == 'libvulpes:structuremachine':
            stem = 'structuremachine' if meta == 0 else None
        elif key == 'libvulpes:forgepowerinput':
            stem = 'powerbattery' if meta in (0, 8) else None
        else:
            stem = ('inputhatch', 'outputhatch', 'fluidinputhatch', 'fluidoutputhatch')[meta & 3] if (meta & 7) < 4 else None
        raw = model(stem) if stem else None
        if not raw or raw.get('parent') != 'block/cube_all':
            return None
        ref = raw.get('textures', {}).get('all', '').lower()
        if not re.fullmatch(r'libvulpes:blocks/[a-z0-9_]+', ref):
            raise ValueError('Unexpected LibVulpes cube texture')
        return cube(texture(ref.split(':')[1]))

    if key == 'nuclearcraft:ingot_block' and meta == 8:
        return local_model('nuclearcraft', 'ingot_block_graphite', texture, model)
    if key == 'pneumaticcraft:pressure_chamber_glass' and meta == 0:
        return local_model('pneumaticcraft', 'pressure_chamber_glass', texture, model)
    adapted = vegetation(key, meta, texture, model, rotation)
    if adapted:
        return adapted
    if key == 'immersivepetroleum:fluid_crude_oil' and 0 <= meta < 8:
        return liquid(texture('blocks/fluid/oil_still'), texture('blocks/fluid/oil_flow'), meta)
    if key.startswith('streams:'):
        match = re.fullmatch(r'streams:river/tile.water/(-?[0-2])/(-?[0-2])', key)
        if not match or not 0 <= meta < 7:
            return None
        x,z = map(int, match.groups())
        if max(abs(x),abs(z)) != 2:
            return None
        # The original mod relies on vanilla water. Orient the surface by the dominant flow axis.
        rotation['y'] = (270 if x > 0 else 90) if abs(x) > abs(z) else (0 if z > 0 else 180)
        water = texture('minecraft:block/water_flow', tint=(63,118,228))
        return liquid(water, water, meta)
    if key == 'astralsorcery:blockmarble' and 0 <= meta <= 6:
        part = ('raw','bricks','pillar','arch','chiseled','engraved','runed')[meta]
        original = model('marble_'+part)
        if not original or original.get('parent') not in ('block/cube_all','block/cube','block/cube_column'):
            return None
        return dict(parent='minecraft:'+original['parent'], textures={
            slot:texture(ref.split(':',1)[1]) for slot,ref in original['textures'].items()})
    if key == 'astralsorcery:blockcustomsandore' and meta == 0:
        return cube(texture('blocks/ore_aquamarine', under='minecraft:block/sand'))
    if key == 'astralsorcery:blockcustomore' and meta in (0,1):
        return cube(texture(('blocks/ore_starmetal','blocks/ore_rockcrystal')[meta], under='minecraft:block/stone'))
    if key in TERRAIN:
        variants = TERRAIN[key]
        if not 0 <= meta < len(variants) or not variants[meta]:
            return None
        under = 'minecraft:block/netherrack' if key == 'tconstruct:ore' else None
        return cube(texture('blocks/'+variants[meta], under=under))
    ns, name = key.split(':')
    if ns == 'industrialforegoing':
        if name == 'sewage':
            # IF's FluidsRegistry tints its shared base animation with 0x993300.
            return cube(texture('blocks/fluids/base_still', tint=(153, 51, 0)))
        if meta not in range(2, 6):
            return None
        machine = model(name)
        if not machine or machine.get('parent') != 'industrialforegoing:block/base_block':
            return None
        faces = {**model('base_block')['textures'], **machine['textures']}
        rotation['y'] = (0, 180, 270, 90)[meta-2]
        return dict(parent='minecraft:block/cube', textures={
            side: texture(value.removeprefix('industrialforegoing:')) for side, value in faces.items()})
    if ns == 'thaumcraft':
        if name in ('ore_cinnabar', 'ore_amber', 'ore_quartz', 'plank_greatwood', 'plank_silverwood'):
            return cube(texture('blocks/'+name))
        if name in ('log_greatwood', 'log_silverwood'):
            # BlockLogsTC stores Axis.ordinal(), unlike vanilla log metadata.
            return column(texture('blocks/'+name), texture('blocks/'+name+'_top'), 'xyz'[meta % 3], rotation)
        if name in ('leaves_greatwood', 'leaves_silverwood'):
            tint = (104, 170, 76) if name == 'leaves_greatwood' else None
            return cube(texture('blocks/'+name, tint=tint))
        if name in ('sapling_greatwood', 'sapling_silverwood'):
            return cross(texture('blocks/'+name))
    if ns == 'enderio':
        if name in ('block_fused_glass', 'block_fused_quartz', 'block_enlightened_fused_quartz'):
            # Uncoloured, blue and black are the variants present in this pack.
            colors = {0: None, 10: (137, 50, 184), 11: (60, 68, 170), 15: (48, 48, 48)}
            if meta in colors:
                return cube(texture('blocks/'+name.replace('enlightened_', ''), tint=colors[meta]))
        if name == 'block_electric_light':
            face = 'blocks/block_electric_light_face'+('' if meta & 8 else '_off')
            trim = texture('blocks/conduit_connector')
            return dict(textures=dict(particle=trim, side=trim, face=texture(face)),
                        elements=model('light')['elements'])
    if ns == 'extrautils2':
        if name == 'decorativeglass' and meta in (0, 1):
            return cube(texture('connected/'+('glass', 'glass_border')[meta], first=True))
        if name == 'moonstone':
            return cube(texture('moon_stone_cutout', under='minecraft:block/stone'))
        if name == 'enderlilly' and 0 <= meta <= 7:
            return cross(texture('plants/ender_lilly_stage_'+str(meta)))
        if name == 'redorchid' and 0 <= meta <= 6:
            return cross(texture('plants/redorchid_'+str(meta), under='plants/redorchid_base_'+str(meta)))
    if ns == 'ic2':
        if name == 'leaves':
            # IC2's rubber leaves blockstate points to the vanilla birch leaves model.
            return cube(texture('minecraft:block/birch_leaves', tint=(100, 170, 70)))
        if name == 'sapling':
            return cross(texture('blocks/resource/rubber_sapling'))
        if name == 'rubber_wood' and 0 <= meta <= 10:
            base = 'blocks/resource/rubber_wood'
            if meta < 3:
                return column(texture(base+'_sides'), texture(base+'_bottomtop'), 'yxz'[meta], rotation)
            base += '_wet' if meta >= 7 else '_dry'
            end = texture(base+'_bottomtop')
            side = texture(base+'_leftrightback')
            # RubberWoodState orders both dry and wet holes north, south, west, east.
            rotation['y'] = (0, 180, 270, 90)[(meta-3) % 4]
            return dict(parent='minecraft:block/orientable_with_bottom', textures=dict(
                top=end, bottom=end, side=side, front=texture(base+'_front')))


def item_pipe(mask, hub, arm):
    """Turn the source upward arm into the six axis-aligned pipe segments."""
    if hub['textures'] != arm['textures'] or len(arm['elements'])!=1:
        raise ValueError('Unexpected item pipe layout')
    source = arm['elements'][0]
    if source['from']!=[6,10,6] or source['to']!=[10,16,10]:
        raise ValueError('Unexpected item pipe bounds')
    center, = hub['elements']
    faces = center['faces'].copy()
    pieces = [dict(center,faces=faces)]
    for i,side in enumerate(('down','up','north','south','west','east')):
        if not mask & (1<<i):
            continue
        faces.pop(side)
        axis = (1,1,2,2,0,0)[i]
        low,high = [6]*3,[10]*3
        low[axis],high[axis] = (10,16) if i%2 else (0,6)
        sides = {side:source['faces']['up']}
        for a,pair in enumerate((('west','east'),('down','up'),('north','south'))):
            if a==axis:
                continue
            for name in pair:
                rotation = 180 if i==0 else 0 if i==1 else (90 if i%2 else 270)
                sides[name] = dict(source['faces']['north'],rotation=rotation)
        pieces.append({'from':low,'to':high,'faces':sides})
    return dict(elements=pieces,textures=hub['textures'])


def adapt(path, rows, traits, assets, write, spec):
    ns = spec['namespace']
    with zipfile.ZipFile(path) as archive:
        files = set(archive.namelist())
        def source(stem):
            used.add(stem)
            if stem in ('minecraft:block/birch_leaves', 'minecraft:block/stone', 'minecraft:block/netherrack', 'minecraft:block/sand', 'minecraft:block/water_flow'):
                return (Path(__file__).resolve().parents[1]/'out/assets/minecraft/textures'/
                        (stem.split(':')[1]+'.png')).read_bytes()
            return archive.read('assets/'+ns+'/textures/'+stem+'.png')

        def texture(stem, tint=None, under=None, first=False):
            raw = source(stem)
            if tint or under or first:
                image = Image.open(io.BytesIO(raw)).convert('RGBA')
                if first:
                    # The first CTM tile is the unconnected perimeter.
                    image = image.crop((0, 0, image.width, image.width))
                if under:
                    background = Image.open(io.BytesIO(source(under))).convert('RGBA')
                    if background.size != image.size:
                        if background.width != background.height or image.height % image.width:
                            raise ValueError('Incompatible ore overlay')
                        tile = background.resize((image.width, image.width), Image.Resampling.NEAREST)
                        background = Image.new('RGBA', image.size)
                        for y in range(0, image.height, tile.height):
                            background.paste(tile, (0, y))
                    image = Image.alpha_composite(background, image)
                if tint:
                    image = ImageChops.multiply(image, Image.new('RGBA', image.size, (*tint, 255)))
                buffer = io.BytesIO()
                image.save(buffer, format='PNG')
                raw = buffer.getvalue()
            name = 'source_'+hashlib.sha256(raw).hexdigest()
            (assets/'textures/block'/(name+'.png')).write_bytes(raw)
            meta = 'assets/'+ns+'/textures/'+stem+'.png.mcmeta'
            if not first and meta in files:
                write(assets/'textures/block'/(name+'.png.mcmeta'), json.loads(archive.read(meta)))
            return 'forge_unification:block/'+name

        def model(stem):
            file = 'assets/'+ns+'/models/block/'+stem+'.json'
            if file in files:
                return json.loads(archive.read(file))

        for full, row in rows.items():
            if row.get('shape') != 'cube' or row.get('original') or not row.get('legacy'):
                continue
            name = full.split(':')[1]
            used = set()
            state = dict(model='forge_unification:block/'+name)
            aspect = row['legacy'].removeprefix('thaumcraft:crystal_')
            if row['legacy']=='embers:item_pipe' and row['variant']==0:
                hub = local_model(ns,'item_pipe',texture,model)
                arm = local_model(ns,'item_pipe_side',texture,model)
                variants = {}
                for mask in range(64):
                    stem = name+(f'_part_{mask}' if mask else '')
                    write(assets/'models/block'/(stem+'.json'),item_pipe(mask,hub,arm))
                    variants['part='+str(mask)] = dict(model='forge_unification:block/'+stem)
                write(assets/'blockstates'/(name+'.json'),dict(variants=variants))
                row.update(surfacePort=True,partStates=64,family='joinery',
                           original=dict(archiveSha256=spec['sha256'],textures=sorted(used)))
                traits[full]['surface']='itempipe'
                continue
            if row['legacy'] in ('mysticalworld:gall_apple_crop', 'mysticalworld:slime_eggs',
                                  'draconicevolution:grinder', 'draconicevolution:diss_enchanter',
                                  'draconicevolution:energy_infuser', 'draconicevolution:fusion_crafting_core'):
                location = 'assets/'+ns+'/blockstates/'+row['legacy'].split(':')[1]+'.json'
                body = saved_visual(row['legacy'], row['variant'], texture, model, state, json.loads(archive.read(location)))
            elif row['legacy'] == 'pneumaticcraft:pressure_chamber_wall':
                doc = json.loads(archive.read('assets/pneumaticcraft/blockstates/pressure_chamber_wall.json'))
                body = chamber_wall(row['variant'], doc, texture)
            elif aspect in ASPECTS:
                crystal = texture('blocks/crystal', tint=tuple(bytes.fromhex(ASPECTS[aspect])))
                body = cluster(archive.read('assets/thaumcraft/models/obj/crystal.obj'), row['variant'] & 3, crystal)
                row['family'] = traits[full]['surface'] = 'crystal'
            else:
                body = resolve(row['legacy'], row['variant'], texture, model, state)
            if row['legacy'] == 'enderio:block_electric_light' and body:
                row['family'] = traits[full]['surface'] = 'fixture_light'
                row['light'] = traits[full]['light'] = 15 if row['variant'] & 8 else 0
            if not body:
                continue
            write(assets/'models/block'/(name+'.json'), body)
            write(assets/'blockstates'/(name+'.json'), dict(variants={'': state}))
            if row['legacy'] in ('thaumcraft:cinderpearl', 'thaumcraft:shimmerleaf'):
                row['family'] = traits[full]['surface'] = 'plant'
                if row['legacy'] == 'thaumcraft:cinderpearl':
                    row['light'] = traits[full]['light'] = 7
            if row['legacy'] == 'nuclearcraft:glowing_mushroom':
                row['light'] = traits[full]['light'] = 15
            if ns == 'streams' or row['legacy'] == 'thaumcraft:grass_ambient':
                row['vanillaSurface'] = True
            row.update(surfacePort=True, original=dict(archiveSha256=spec['sha256'], textures=sorted(used)))
