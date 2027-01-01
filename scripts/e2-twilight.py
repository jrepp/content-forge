# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Map Twilight Forest 3.11 numeric states to private source models without loading legacy classes."""
import hashlib
import io
import json
from pathlib import Path
import re
import zipfile

from PIL import Image, ImageChops


# Java enum order. Neither the variant map nor weighted alternatives define metadata.
ENUMS = {
    'deadrock': 'surface cracked solid',
    'root': 'root liveroot',
    'castle_brick': 'normal worn cracked roof mossy frame',
    'maze_stone': 'plain brick chiseled decorative cracked mossy mosaic border',
    'underbrick': 'normal mossy cracked floor',
    'twilight_plant': 'mosspatch mayapple cloverpatch fiddlehead mushgloom forestgrass deadbush torchberry root_strand fallen_leaves',
    'tower_wood': 'plain encased cracked mossy infested',
    'naga_stone': 'north_head south_head west_head east_head north_down south_down west_down east_down north_up south_up east_up west_up axis_x axis_y axis_z solid',
    'tower_device': ('reappearing_inactive reappearing_active vanish_inactive vanish_active vanish_locked vanish_unlocked '
                     'builder_inactive builder_active builder_timeout antibuilder ghasttrap_inactive ghasttrap_active reactor_inactive reactor_active'),
    'tower_translucent': 'reappearing_inactive reappearing_active built_inactive built_active reverter_replacement reactor_debris fake_gold fake_diamond',
    'fire_jet': 'smoker encased_smoker_off encased_smoker_on jet_idle jet_popping jet_flame encased_jet_idle encased_jet_popping encased_jet_flame',
    'hedge': 'hedge darkwood_leaves',
}
FACES = ('down','up','north','south','west','east')
HORIZONTAL = ('south','west','north','east')
AXES = ('y','x','z','none')
DYES = ('pink','blue','yellow','purple')
VANILLA = {
    'leaves_oak':'oak_leaves', 'leaves_spruce':'spruce_leaves', 'leaves_birch':'birch_leaves',
    'log_oak':'oak_log', 'log_oak_top':'oak_log_top', 'stonebrick_carved':'chiseled_stone_bricks',
    'portal':'nether_portal', 'grass_top':'grass_block_top', 'planks_oak':'oak_planks', 'planks_jungle':'jungle_planks',
}
PARENTS = {'leaves':'cube_all', 'tinted_cross':'cross', 'half_slab':'slab', 'upper_slab':'slab_top',
           'trapdoor_open':'template_trapdoor_open', 'waterlily':'lily_pad'}
LIGHT = {('twilight_plant',4):3, ('twilight_plant',7):8}
# Bake a representative tint for the static preview. The live 1.12 renderer
# varies leaf, aurora and rainboak color by biome and position.
FOLIAGE = (0x77ab49, 0x719354, 0x83b34c, 0x91a2e8)


def properties(name, meta):
    if not 0 <= meta <= 15:
        raise ValueError('Invalid Twilight Forest metadata')
    if name in ENUMS:
        return dict(variant=ENUMS[name].split()[meta])
    if name in ('twilight_leaves','twilight_leaves_3'):
        species = ('oak','canopy','mangrove','rainboak') if name == 'twilight_leaves' else ('thorn','beanstalk')
        return dict(variant=species[meta & 3])
    if name == 'twilight_log':
        return dict(variant=('oak','canopy','mangrove','dark')[meta & 3], axis=AXES[meta >> 2])
    if name == 'thorns':
        return dict(variant=('brown','green')[meta & 1], axis=AXES[meta >> 2])
    if name == 'castle_pillar':
        return dict(variant=('encased','bold')[(meta >> 2) & 1], axis=('x','y','z','none')[meta & 3])
    if name in ('aurora_pillar','burnt_thorns') or name.startswith('nagastone_pillar'):
        return dict(axis=AXES[meta >> 2])
    if name in ('stronghold_shield','iron_ladder') or name.startswith('etched_nagastone'):
        return dict(facing=FACES[meta % 6])
    if name == 'aurora_block':
        return dict(variant=str(meta))
    if name == 'castle_rune_brick':
        return dict(color=DYES[meta])
    if name == 'huge_mushgloom':
        return dict(variant=('all_inside','north_west','north','north_east','west','center','east','south_west',
                             'south','south_east','stem','all_inside','all_inside','all_inside','all_outside','all_stem')[meta])
    if name == 'huge_lilypad':
        return dict(facing=HORIZONTAL[meta & 3], piece=('nw','ne','se','sw')[meta >> 2])
    if name == 'spiral_bricks':
        return dict(diagonal=('top_right','bottom_right','bottom_left','top_left')[meta & 3])
    if name == 'trophy_pedestal':
        return dict(latent='true' if meta & 4 else 'false')
    if name.endswith('_plate'):
        return dict(powered='false')
    if name.endswith('_fence'):
        return dict(east='false',north='false',south='false',west='false')
    if name.endswith('_slab'):
        return dict(half='top' if meta & 8 else 'bottom')
    if '_stairs' in name:
        attrs = dict(facing=('east','west','south','north')[meta & 3], half='top' if meta & 4 else 'bottom', shape='straight')
        if name.startswith('nagastone_'):
            attrs['direction'] = 'right' if meta & 8 else 'left'
        return attrs
    if name.endswith('_trapdoor'):
        return dict(facing=('north','south','west','east')[meta & 3],
                    half='top' if meta & 8 else 'bottom', open='true' if meta & 4 else 'false')
    return {}


def select(state, attrs):
    """Resolve both Forge property maps and flattened vanilla selectors."""
    variants = state.get('variants', {})
    settings = {}
    textures = {}
    def apply(change):
        if isinstance(change,list):
            change = change[0]
        settings.update(change)
        textures.update(change.get('textures', {}))
    apply(state.get('defaults', {}))
    if not attrs and 'normal' in variants:
        apply(variants['normal'])
    for prop, value in attrs.items():
        if prop in variants:
            apply(variants[prop][value])
    selector = ','.join(f'{key}={attrs[key]}' for key in sorted(attrs))
    if selector in variants:
        apply(variants[selector])
    return settings, textures


def tint_for(name, meta, key):
    if name == 'twilight_leaves':
        return FOLIAGE[meta & 3]
    if name in ('twilight_leaves_3','dark_leaves','giant_leaves'):
        return 0x789e54
    if name == 'twilight_plant' and meta in (0,3,5):
        return 0x83b65d
    if name == 'huge_lilypad':
        return 0x538d39
    if name == 'castle_rune_brick' and key == 'all2':
        return (0xff00ff,0x00ffff,0xffff00,0x4b0082)[meta]
    if name == 'force_field':
        return (0x5c1074,0xfa057e,0xff5b02,0x89e701,0x0ddeff)[meta]
    if name in ('aurora_block','aurora_pillar'):
        return (0x74e8d7,0x65d1ff,0x80b7ff,0x89e4cd)[meta % 4]


def adapt(path, rows, traits, assets, write, spec):
    with zipfile.ZipFile(path) as jar:
        root = 'assets/twilightforest/'
        names = set(jar.namelist())

        def read(file):
            info = jar.getinfo(root+file)
            if info.file_size > 2 << 20:
                raise ValueError('Oversized Twilight Forest source asset')
            return jar.read(info)

        def texture(ref, color=None):
            ns, _, stub = ref.rpartition(':')
            if not re.fullmatch('blocks/[a-z0-9_/-]+',stub):
                raise ValueError('Invalid Twilight Forest texture '+ref)
            used.add(ref)
            animation = None
            if ns in ('','minecraft'):
                stem = stub.removeprefix('blocks/')
                stem = VANILLA.get(stem,stem)
                if not color:
                    return 'minecraft:block/'+stem
                data = (Path(__file__).resolve().parents[1]/'out/assets/minecraft/textures/block'/(stem+'.png')).read_bytes()
            elif ns == 'twilightforest':
                file = 'textures/'+stub+'.png'
                data = read(file)
                if root+file+'.mcmeta' in names:
                    animation = json.loads(read(file+'.mcmeta'))
            else:
                raise ValueError('Unexpected texture namespace')
            with Image.open(io.BytesIO(data)) as image:
                if image.format != 'PNG' or image.width > 512 or image.height > 4096:
                    raise ValueError('Invalid Twilight Forest PNG')
                if color is not None:
                    rgba = (color>>16, color>>8 & 255, color & 255, 255)
                    colored = ImageChops.multiply(image.convert('RGBA'),Image.new('RGBA',image.size,rgba))
                    buffer = io.BytesIO()
                    colored.save(buffer,format='PNG')
                    data = buffer.getvalue()
                else:
                    image.verify()
            stem = 'source_'+hashlib.sha256(data).hexdigest()
            dest = assets/'textures/block'/(stem+'.png')
            dest.write_bytes(data)
            if animation is not None:
                write(dest.with_suffix('.png.mcmeta'),animation)
            return 'forge_unification:block/'+stem

        def bake(model, slots, name, meta):
            elements = None
            seen = set()
            while model.startswith('twilightforest:'):
                if model in seen or len(seen) > 8:
                    raise ValueError('Cyclic Twilight Forest model parent')
                seen.add(model)
                stub = model.split(':')[1].removeprefix('block/')
                doc = json.loads(read('models/block/'+stub+'.json'))
                slots = {**doc.get('textures', {}), **slots}
                if elements is None:
                    elements = doc.get('elements')
                model = doc.get('parent','')
            model = model.removeprefix('minecraft:').removeprefix('block/')
            if model == 'tall_grass':
                model, slots = 'cross', {'cross':'blocks/short_grass'}
            elif model == 'dead_bush':
                model, slots = 'cross', {'cross':'blocks/dead_bush'}
            elif model == 'cube' and 'north' in slots:
                slots.setdefault('particle',slots['north'])
            if not slots or not (elements or model and model != 'block'):
                return None
            textures = {}
            for key, ref in slots.items():
                if not ref.startswith('#'):
                    textures[key] = texture(ref, tint_for(name,meta,key))
            for key, ref in slots.items():
                if ref.startswith('#'):
                    textures[key] = textures[ref[1:]]
            if elements:
                for element in elements:
                    for face in element['faces'].values():
                        face.pop('tintindex',None)
                return dict(textures=textures,elements=elements)
            return dict(parent='minecraft:block/'+PARENTS.get(model,model),textures=textures)

        for full,row in rows.items():
            if row.get('original'):
                continue
            name = row['legacy'].removeprefix('twilightforest:')
            meta = row['variant']
            file = ('xyz'[meta>>2]+'_' if name=='spiral_bricks' else '')+name
            source = 'blockstates/'+file+'.json'
            if root+source not in names:
                continue
            used = set()
            settings,slots = select(json.loads(read(source)), properties(name,meta))
            model = settings.get('model')
            if name in ('firefly','cicada'):
                model,slots = 'cross',dict(cross='twilightforest:blocks/'+name)
            elif name == 'iron_ladder':
                model = 'twilightforest:iron_ladder'
            elif name == 'boss_spawner':
                model,slots = 'cube_all',dict(all='blocks/spawner')
            elif name == 'twilight_plant' and meta == 0:
                # The Forge connected patch contains 256 independently culled
                # cells. Keep its source top and thin silhouette as one slab.
                model,slots = 'waterlily',dict(texture='twilightforest:blocks/patch/moss_0')
            if not model or model == 'twilightforest:util/dummy':
                continue
            body = bake(model,slots,name,meta)
            if not body:
                continue
            target = full.split(':')[1]
            state = dict(model='forge_unification:block/'+target)
            for axis in ('x','y'):
                if axis in settings:
                    state[axis] = settings[axis] % 360
            if settings.get('uvlock'):
                state['uvlock'] = True
            write(assets/'models/block'/(target+'.json'),body)
            write(assets/'blockstates'/(target+'.json'),dict(variants={'':state}))
            if (name,meta) in LIGHT:
                row['light'] = traits[full]['light'] = LIGHT[name,meta]
            row.update(twilight=True,original=dict(archiveSha256=spec['sha256'],blockstate=root+source,textures=sorted(used)))
