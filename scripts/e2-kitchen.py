# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Bake closed Cooking for Blockheads 6.5.0 kitchen models from the pinned private archive."""
from copy import deepcopy
import hashlib
import io
import json
import math
import re
import zipfile

from PIL import Image

PREFIX = 'cookingforblockheads:'
DYED = {'cabinet', 'counter', 'cooking_table', 'corner', 'sink'}
FLIPPABLE = {'cabinet', 'counter', 'fridge', 'sink'}
FACING = {'cooking_table', 'corner', 'cow_jar', 'milk_jar', 'fruit_basket', 'oven', 'spice_rack', 'toaster', 'tool_rack'}
COLORS = 'white orange magenta light_blue yellow lime pink gray silver cyan purple blue brown green red black'.split()
JARS = {'milk_jar', 'cow_jar'}
PART_COUNTS = {'fridge': 3, 'oven': 4, **dict.fromkeys(JARS, 9)}
VANILLA = {
    'planks_oak': 'oak_planks', 'stone_andesite_smooth': 'polished_andesite', 'hardened_clay': 'terracotta',
    **{'hardened_clay_stained_'+c: ('light_gray' if c == 'silver' else c)+'_terracotta' for c in COLORS},
}


def saved_dye(tag):
    key = str(tag.get('id', ''))
    if not key.startswith(PREFIX) or key[len(PREFIX):] not in DYED or 'Color' not in tag:
        return None
    # TileCounter and the dyeable kitchen tiles write EnumDyeColor.getDyeDamage
    # (black 0 ... white 15), the reverse of the terracotta metadata order.
    color = int(tag['Color'])
    if color not in range(16):
        raise ValueError('Invalid kitchen dye')
    return 15-color


class SavedVisuals:
    def __init__(self):
        self.fridges = set()
        self.visuals = []

    def add(self, world, tag):
        key = str(tag.get('id', ''))
        name = key.removeprefix(PREFIX)
        if not key.startswith(PREFIX) or name not in PART_COUNTS:
            return
        x, y, z = (int(tag[k]) for k in 'xyz')
        if y not in range(256):
            raise ValueError('Invalid kitchen position')
        if name == 'fridge':
            self.fridges.add((world, x, y, z))
            return
        if name == 'oven':
            part = int(bool(tag.get('HasPowerUpgrade'))) + 2 * int(tag.get('BurnTime', 0) > 0)
        else:
            # Both jars have an 8,000 mB tank. The cow can tick slightly past capacity.
            amount = float(tag.get('MilkAmount', 0))
            if not math.isfinite(amount) or amount < 0:
                raise ValueError('Invalid kitchen milk amount')
            part = math.ceil(min(amount, 8000) / 1000)
        self.visuals.append((world/'furnishings', [x, y, z, part, 'kitchen_'+name]))

    def rows(self):
        yield from self.visuals
        for world, x, y, z in sorted(self.fridges):
            if (world, x, y + 1, z) in self.fridges:
                part = 1
            elif (world, x, y - 1, z) in self.fridges:
                part = 2
            else:
                part = 0
            yield world/'furnishings', [x, y, z, part, 'kitchen_fridge']


def facing(name, meta):
    # BlockCabinet inherits BlockCounter. These four classes pack the hinge in bit 3.
    if name in FLIPPABLE and meta in range(16) and meta & 7 < 4:
        return ('east', 'west', 'south', 'north')[meta & 3], bool(meta & 8)
    if name in FACING and meta in range(2, 6):
        return ('north', 'south', 'west', 'east')[meta-2], False
    if name == 'kitchen_floor' and not meta:
        return 'north', False
    return None


def components(name, state, flipped, part=0):
    variants = state['variants']
    if name in ('counter', 'cabinet'):
        passes = variants['pass']
        return [passes['static']['model'], passes['door_flipped' if flipped else 'door']['model']]
    if name == 'fridge':
        size = ('small', 'large', 'invisible')[part]
        model = variants['type'][size]['model']
        if size == 'invisible':
            return [model]
        hinge = variants['flipped'][str(flipped).lower()]['submodel']['hinge']
        door = PREFIX + ('fridge_large_door' if part else 'fridge_door')
        return [model, hinge['model'], door, door+'_handle']
    if name == 'sink' and flipped:
        return [variants['flipped']['true']['model']]
    model = state['defaults']['model']
    if name == 'oven':
        return [model, PREFIX+('oven_door_active' if part & 2 else 'oven_door')]
    refs = [model]
    if name == 'cow_jar':
        refs.append(variants['inventory'][0]['model'])
    if name in JARS and part:
        refs.append(PREFIX+'milk_jar_liquid')
    return refs


def elements(name, source, model, flipped, level=0):
    parts = deepcopy(model['elements'])
    if name == 'fridge' and source.endswith('_door_handle') and flipped:
        for part in parts:
            part['from'][0], part['to'][0] = 16-part['to'][0], 16-part['from'][0]
    if name == 'cow_jar' and source == PREFIX+'cow_jar_inventory':
        # The world model supplies the glass. Fit only the miniature cow from the
        # inventory model into that jar. Its source repeats one rear leg.
        parts = [part for part in parts if all(f['texture'] == '#cow' for f in part['faces'].values())]
        seen = set()
        for part in parts:
            pos = tuple(part['from'])
            if pos in seen and pos == (5, 0, 10):
                part['from'][2], part['to'][2] = 4, 6
            seen.add(pos)
            for end in ('from', 'to'):
                part[end] = [offset+v*0.375 for offset, v in zip((5, 0.5, 5.375), part[end])]
    for part in parts:
        part.pop('__comment', None)
        if source == PREFIX+'milk_jar_liquid':
            for end in ('from', 'to'):
                part[end][1] *= level / 8
        if name == 'toaster':
            # Forge scales about the block center then lowers the model by a quarter block.
            for end in ('from', 'to'):
                part[end] = [offset+v*0.5 for offset, v in zip((4, 0, 4), part[end])]
        for face in part['faces'].values():
            # Internal appliance faces and small fixtures must not be culled against walls.
            face.pop('cullface', None)
    return parts


def adapt(path, rows, traits, assets, write, spec):
    cache = {}
    with zipfile.ZipFile(path) as jar:
        def read(resource):
            info = jar.getinfo('assets/cookingforblockheads/'+resource)
            if info.file_size > 1024*1024:
                raise ValueError('Oversized kitchen asset')
            return jar.read(info)

        def texture(ref):
            if ref in cache:
                return cache[ref]
            if ref.startswith(('minecraft:blocks/', 'blocks/')):
                target = 'minecraft:block/'+VANILLA[ref.split('/')[1]]
            else:
                if not re.fullmatch(PREFIX+'blocks/[a-z0-9_]+', ref):
                    raise ValueError('Unsupported kitchen texture')
                data = read('textures/'+ref[len(PREFIX):]+'.png')
                with Image.open(io.BytesIO(data)) as image:
                    if image.format != 'PNG' or image.size not in ((16,16), (32,32)):
                        raise ValueError('Unexpected kitchen texture dimensions')
                    image.verify()
                stem = 'source_'+hashlib.sha256(data).hexdigest()
                (assets/'textures/block'/(stem+'.png')).write_bytes(data)
                target = 'forge_unification:block/'+stem
            cache[ref] = target
            return target

        for key, entry in rows.items():
            legacy = entry.get('legacy', '')
            if not legacy.startswith(PREFIX):
                continue
            name = legacy[len(PREFIX):]
            direction = facing(name, entry['variant'])
            if direction is None:
                continue
            side, flipped = direction
            states = {}
            stem = key.split(':')[1]
            if name in DYED:
                entry['dyed'] = True
                traits[key]['surface'] = 'kitchen'
            elif name in PART_COUNTS:
                traits[key]['surface'] = 'kitchen_'+name
            elif name != 'kitchen_floor':
                traits[key]['surface'] = 'kitchen_static'
            sources, models = set(), set()
            for part in range(PART_COUNTS.get(name, 1)):
                source_name = ('fridge', 'fridge_large', 'fridge_invisible')[part] if name == 'fridge' else name
                source = 'blockstates/'+source_name+'.json'
                sources.add(source)
                definition = json.loads(read(source))
                variants = definition['variants']
                pose = variants.get('facing', {}).get(side, {})
                turn = pose.get('y', pose.get('transform', {}).get('rotation', {}).get('y', 0)) % 360
                refs = components(name, definition, flipped, part)
                models.update(refs)
                textures, parts = {}, []
                for ref in refs:
                    if name == 'kitchen_floor' and ref == 'cube_all':
                        continue
                    if not re.fullmatch(PREFIX+'[a-z0-9_]+', ref):
                        raise ValueError('Unsupported kitchen model')
                    raw = json.loads(read('models/block/'+ref[len(PREFIX):]+'.json'))
                    textures.update(raw.get('textures', {}))
                    parts.extend(elements(name, ref, raw, flipped, part))
                textures.update(definition['defaults'].get('textures', {}))
                if name == 'oven':
                    if part & 1:
                        textures.update(variants['powered']['true']['textures'])
                    if part & 2:
                        textures['ovenfront'] = textures['ovenfront_active']
                for dye in range(16 if name in DYED else 1):
                    slots = textures.copy()
                    selector = 'part='+str(part) if name in PART_COUNTS else ''
                    if name in DYED:
                        slots.update(variants['color'][COLORS[dye]]['textures'])
                        selector = 'dye='+str(dye)
                    model = dict(textures={slot:texture(ref) for slot,ref in slots.items()})
                    if parts:
                        model['elements'] = parts
                    elif source_name == 'fridge_invisible':
                        model['parent'] = 'minecraft:block/block'
                    elif name == 'kitchen_floor':
                        model['parent'] = 'minecraft:block/cube_all'
                    else:
                        raise ValueError('Empty kitchen model')
                    target = stem+('_dye_'+str(dye) if dye else '')+('_part_'+str(part) if part else '')
                    write(assets/'models/block'/(target+'.json'), model)
                    states[selector] = dict(model='forge_unification:block/'+target, y=turn)
            write(assets/'blockstates'/(stem+'.json'), dict(variants=states))
            if name in PART_COUNTS:
                entry['kitchenStates'] = PART_COUNTS[name]
            entry.update(kitchen=True, original=dict(archiveSha256=spec['sha256'], blockstate='blockstates/'+name+'.json',
                blockstates=sorted(sources), models=sorted(models), facing=side, flipped=flipped))
