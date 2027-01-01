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
    'astralsorcery:blockmarbledoubleslab': ('marble_raw',),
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


def resolve(key, meta, texture, model, rotation):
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
            if aspect in ASPECTS:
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
            if ns == 'streams':
                row['vanillaSurface'] = True
            row.update(surfacePort=True, original=dict(archiveSha256=spec['sha256'], textures=sorted(used)))
