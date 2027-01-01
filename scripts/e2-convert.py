# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Create a separate, explicitly lossy 1.12 terrain rehearsal for the vanilla data fixer."""
import argparse
import hashlib
from collections import Counter
from copy import deepcopy
from concurrent.futures import ProcessPoolExecutor
import io
import json
import os
import re
from pathlib import Path
import runpy
import struct
import zlib

import nbtlib as n
import numpy as np

states = runpy.run_path(str(Path(__file__).with_name('e2-save-demand.py')))['states']
migration = runpy.run_path(str(Path(__file__).with_name('e2-migration.py')))


# These blocks require namespaced states after vanilla has upgraded the numeric sections.
CYCLIC = {
    'fan': 'fan', 'harvester_block': 'harvester', 'auto_crafter': 'auto_crafter', 'block_storeempty': 'fluid_storage_tank',
    'trash': 'trash_void', 'block_library': 'ender_bookshelf', 'block_library_ctrl': 'ender_library',
    'block_anvil': 'powered_diamond_anvil', 'melter': 'melter', 'imbuer': 'imbue_station', 'block_hydrator': 'hydrator',
    'block_workbench': 'stone_workbench', 'placer_block': 'block_placer', 'dice': 'dice',
}
NATIVE = {
    **{'cyclicmagic:'+k: 'forge_utilities:'+v for k,v in CYCLIC.items()},
    'tconstruct:seared': 'forge_smeltery:seared_bricks',
    'tconstruct:seared_tank': 'forge_smeltery:seared_fuel_tank',
    'tconstruct:smeltery_controller': 'forge_smeltery:smeltery_controller',
    'tconstruct:smeltery_io': 'forge_smeltery:seared_drain',
    'tconstruct:faucet': 'forge_smeltery:seared_faucet',
    'tconstruct:toolforge': 'forge_smeltery:tool_forge',
    'forestry:apiary': 'forge_agrarian:apiary_hive',
    'forestry:carpenter': 'forge_agrarian:carpenter_bench',
    'forestry:fabricator': 'forge_agrarian:thermionic_fabricator',
    'appliedenergistics2:drive': 'forge_logistics:me_drive',
    'appliedenergistics2:controller': 'forge_logistics:me_controller',
    'enderio:block_alloy_smelter': 'forge_machinery:alloy_smelter',
    'mekanism:gastank': 'forge_machinery:gas_tank',
    'mekanism:energycube': 'forge_machinery:flux_cell',
    'forestry:beehives': 'minecraft:bee_nest',
    'rustic:beehive': 'minecraft:bee_nest',
    'harvestcraft:beehive': 'minecraft:bee_nest',
    'torchmaster:invisible_light': 'minecraft:light',
}
TRANSMITTERS = {
    'mekanism:universal_cable': 'forge_machinery:copper_flux_cable',
    'mekanism:logistical_transporter': 'forge_logistics:fluix_glass_cable',
    'mekanism:mechanical_pipe': 'forge_machinery:mechanical_pipe',
    'mekanism:pressurized_tube': 'forge_machinery:pressurized_tube',
}
MACHINES = {
    'mekanism:fluid_tank': 'forge_machinery:liquid_tank',
    'mekanism:electrolytic_separator': 'forge_machinery:electrolytic_separator',
    'mekanism:metallurgic_infuser': 'forge_machinery:metallurgic_infuser',
    'mekanism:crusher': 'forge_machinery:crusher',
    'mekanism:enrichment_chamber': 'forge_machinery:enrichment_chamber',
}
ITEMS = {**{k:v for k,v in NATIVE.items() if not v.startswith('minecraft:')}, 'mekanism:jetpack': 'forge_utilities:jetpack',
         'notenoughwands:teleportation_wand': 'forge_utilities:teleportation_wand'}

TILES = set(('banner beacon bed brewing_stand chest comparator daylight_detector dispenser dropper '
             'enchanting_table end_gateway end_portal ender_chest flower_pot furnace hopper jukebox '
             'mob_spawner noteblock piston shulker_box sign skull trapped_chest').split())
MARKER = 217 * 16  # structure_void survives vanilla flattening.


def visual_proxy(key):
    # Diagnostic materials only. Never infer machine behavior or recreate an inventory from a facade.
    if key.startswith('harvestcraft:pam') and 'crop' not in key:
        return 30 * 16 if key.endswith('spiderweb') else 18 * 16 + 4
    if key.startswith('quark:colored_flowerpot_'):
        return 140 * 16
    name = key.split(':', 1)[1]
    for token, block, meta in (
        ('shadedgarden', 31, 1), ('garden', 31, 1), ('lantern', 89, 0),
        ('chamomile', 38, 8), ('wildberry', 18, 4), ('block_wild', 31, 1),
        ('leaf_carpet', 171, 13), ('carpet_green', 171, 13), ('hops', 106, 1),
        ('block_rice', 59, 7), ('fused_quartz', 20, 0), ('slabs', 126, 0),
        ('mushroom', 39, 0), ('ginseng', 31, 1), ('barrel', 5, 1),
        ('hardenedclay', 172, 0), ('thatch', 170, 0),
        ('glasspane', 102, 0), ('hemp', 59, 5), ('crop', 59, 4), ('berrybush', 18, 4),
        ('rubber_wood', 17, 0), ('resources', 16, 0), ('sewage', 95, 13),
        ('leaves', 18, 4), ('sapling', 6, 0), ('log', 17, 0), ('plank', 5, 0),
        ('flower', 38, 0), ('grass', 2, 0), ('dirt', 3, 0), ('glass', 20, 0),
        ('marble', 155, 0), ('limestone', 24, 2), ('basalt', 1, 5), ('slate', 1, 5),
        ('cobblestone', 4, 0), ('sandstone', 24, 0), ('brick', 98, 0),
        ('stone', 1, 0), ('ore', 1, 0), ('sand', 12, 0), ('gravel', 13, 0),
        ('wood', 5, 0), ('light', 89, 0), ('lamp', 89, 0),
        ('cable', 101, 0), ('duct', 101, 0), ('pipe', 101, 0),
        ('fluid', 95, 11), ('water', 95, 3), ('lava', 95, 1),
        ('plant', 31, 1), ('vine', 106, 1), ('fence', 85, 0),
    ):
        if token in name:
            return block * 16 + meta
    return 159 * 16 + 2  # Magenta terracotta marks unclassified mod blocks.


def building_states(key):
    # Numeric pre-flattening states. Structurize uses BlockStairs' facing and half bits.
    if key.startswith('structurize:blockshingle_'):
        return [108*16+(meta & 7) for meta in range(16)]
    if key == 'structurize:blockshingleslab':
        return [44*16+4+(meta & 8) for meta in range(16)]
    if key.startswith('structurize:blocktimberframe_'):
        return 5*16
    if key == 'chisel:marblepillar':
        return 155*16+2
    return None


def shape_proxy(tile):
    # Diagnostic substitutes only. Preserve the exact shape and both materials in the archive.
    if tile.get('id') != 'architecturecraft:shape':
        return None
    shape = int(tile.get('Shape', -1))
    base = str(tile.get('BaseName', ''))
    turn, side = int(tile.get('turn', 0)), int(tile.get('side', 0))
    if not (0 <= turn <= 3 and side in (0, 1)) or shape < 0:
        return None
    wood = 'planks' in base
    marble = 'marble' in base
    cobble = 'cobblestone' in base
    species = int(tile.get('BaseData', 0)) if base == 'minecraft:planks' else 0
    if not 0 <= species <= 5:
        return None
    if base == 'minecraft:glass':
        return 20*16
    if not (wood or marble or cobble or base in ('minecraft:stonebrick', 'minecraft:stone')):
        return None
    if shape in (10, 15):
        return 17*16+species if wood and species < 4 else 155*16+2
    if 70 <= shape <= 88:
        return 85*16 if wood else 139*16
    if shape == 30:
        return 102*16
    if shape in (0, 1, 2, 7, 8, 9, 91, 92, 93):
        stairs = (53, 134, 135, 136, 163, 164)[species] if wood else 156 if marble else 67 if cobble else 109
        # ArchitectureCraft rises south, east, north, west for turns 0 through 3.
        return stairs*16 + (2, 0, 3, 1)[turn] + 4*side
    if shape in (3, 4, 90):
        slab = 126*16+species if wood else 44*16+(7 if marble else 3 if cobble else 5)
        return slab+8*side
    if wood:
        return 5*16+species
    return (155 if marble else 4 if cobble else 98)*16


def mappings(metadata):
    registry = metadata['FML']['Registries']
    blocks = {int(i['V']): str(i['K']) for i in registry['minecraft:blocks']['ids']}
    if len(blocks) != len(registry['minecraft:blocks']['ids']):
        raise ValueError('Ambiguous registry')
    if blocks.get(0) != 'minecraft:air' or blocks.get(1) != 'minecraft:stone':
        raise ValueError('Unexpected source block registry')
    mapping = np.full(65536 * 16, 65535, np.uint16)
    for raw, key in blocks.items():
        if not 0 <= raw < 65536:
            raise ValueError('Block outside NotEnoughIDs range')
        values = building_states(key)
        if values is None:
            values = np.arange(raw*16, raw*16+16) if raw < 256 and key.startswith('minecraft:') else visual_proxy(key)
        mapping[raw*16:raw*16+16] = values
    biomes = np.ones(256, np.uint8)
    for entry in registry['minecraft:biomes']['ids']:
        raw, key = int(entry['V']), str(entry['K'])
        if 0 <= raw < 256:
            biomes[raw] = raw if key.startswith('minecraft:') else next((v for k, v in (
                ('forest', 4), ('swamp', 6), ('marsh', 6), ('desert', 2), ('snow', 12),
                ('tundra', 12), ('rainforest', 21), ('alps', 3), ('mountain', 3), ('beach', 16)
            ) if k in key), 1)
    candidates = np.zeros(65536, bool)
    for raw, key in blocks.items():
        candidates[raw] = key in NATIVE or key.startswith('mekanism:machineblock') or key in ('mekanism:transmitter', 'tconstruct:casting', 'architecturecraft:shape')
    return mapping, biomes, blocks, candidates


def clean_stack(stack, counts, registered=None):
    key = str(stack.get('id', ''))
    if key.startswith('chisel:') and registered and 'tag' not in stack:
        meta = int(stack.get('Damage', 0))
        target = material_id(key, meta) or legacy_id(key, meta)
        if target in registered:
            # Only plain block stacks whose exact state is already paired with a BlockItem.
            stack['id'] = n.String(target)
            stack['Damage'] = n.Short(0)
            for field in ('ForgeCaps', 'ForgeData'):
                stack.pop(field, None)
            counts['indexedChiselStacks'] += 1
            return True
    if key.startswith('chisel:'):
        variant = key.split(':')[1].rstrip('0123456789')
        base = {'basalt': 'basalt', 'cobblestone': 'cobblestone', 'stonebrick': 'stone_bricks',
                'ironpane': 'iron_bars'}.get(variant)
        if base:
            stack['id'] = n.String('minecraft:'+base)
            stack['Damage'] = n.Short(0)
            key = str(stack['id'])
            counts['simplifiedChiselStacks'] += 1
    if key == 'mekanism:armoredjetpack':
        key = 'mekanism:jetpack'
        counts['convertedArmoredPacks'] += 1
    if key in ITEMS:
        stack['id'] = n.String(ITEMS[key])
        stack['Damage'] = n.Short(0)
        tag = stack.pop('tag', {})
        if key == 'mekanism:jetpack':
            stored = tag.get('mekData', {}).get('stored', {})
            amount = int(stored.get('amount', 0))
            if stored.get('gasName') == 'hydrogen' and 0 < amount <= 1000000:
                stack['tag'] = n.Compound({'RecoveredHydrogen': n.Int(amount)})
                counts['jetpackHydrogen'] += amount
        counts['replacementStacks'] += 1
    elif not key.startswith('minecraft:'):
        counts['quarantinedStacks'] += 1
        return False
    for key in ('ForgeCaps', 'ForgeData'):
        stack.pop(key, None)
    return True


# Goods held by machines or players. The world lists them for the server.
GOODS = {
    ('natura:materials', 2): dict(id='stored_natura_wheat_flour'),
    ('chisel:chisel_diamond', None): dict(id='stored_chisel_diamond', maxDamage=5056),
}

# These are carried items already registered by forge_utilities, separate from Cyclic's blocks.
CYCLIC_WEAR = {
    'tool_warp_spawn': 16, 'tool_warp_home': 16, 'charm_speed': 20000, 'charm_fire': 16,
    'tool_auto_torch': 256, 'sleeping_mat': 100, 'sack_ender': 0,
}

# Only plain variants whose item metadata denotes the same material as the placed state.
# A matching machine or container appearance does not establish an inventory contract.
PLAIN_MATERIALS = {
    'actuallyadditions:block_crystal', 'biomesoplenty:flower_0', 'botania:flower',
    'extrautils2:decorativesolid', 'forestry:logs.3', 'gardenstuff:metal_fence',
    'immersiveengineering:ore', 'natura:overworld_logs2', 'quark:thatch', 'rustic:planks',
    'thaumcraft:leaves_silverwood', 'wizardry:wisdom_wood_planks',
}


def carried_variant(stack, key):
    """Restrict payload-dependent artwork to its reviewed variant."""
    tag = stack.get('tag', {})
    if key == 'forestry:sapling':
        chromosomes = tag.get('Genome', {}).get('Chromosomes', [])
        return bool(chromosomes) and chromosomes[0].get('UID0') == 'forestry.treeCherry'
    if key == 'ironbackpacks:backpack':
        return tag.get('packInfo', {}).get('type') == 'ironbackpacks:diamond'
    if key == 'patchouli:guide_book':
        return tag.get('patchouli:book') == 'roots:roots_guide'
    if key == 'mekanism:transmitter':
        return tag.get('tier') == 3
    return True


def tinker_wear(stack):
    """Use bounded, final 1.12 stats. An invalid payload cannot activate a tool."""
    tag = stack.get('tag')
    if not isinstance(tag, n.Compound) or not isinstance(tag.get('TinkerData'), n.Compound):
        return None
    data = tag.get('Stats')
    if not isinstance(data, n.Compound) or not isinstance(stack.get('Damage'), n.Short):
        return None
    wear, limit = int(stack['Damage']), data.get('Durability')
    if not isinstance(limit, n.Int) or not (0 <= wear <= limit and 1 <= limit <= 32767):
        return None
    if stack['id'] == 'conarm:leggings':
        bounds = {'Defense': 40, 'Toughness': 12}
    else:
        bounds = {'Attack': 64, 'MiningSpeed': 128, 'AttackSpeedMultiplier': 4}
        if not isinstance(data.get('HarvestLevel'), n.Int) or not 0 <= data['HarvestLevel'] <= 5:
            return None
    if any(not isinstance(data.get(key), n.Float) or not 0 <= data[key] <= cap for key,cap in bounds.items()):
        return None
    if 'Attack' in bounds and data['AttackSpeedMultiplier'] <= 0:
        return None
    return int(limit) if data.get('Broken') else wear


def unpack_carrier(stack, icons):
    """Reverse an opt-in carrier without promoting nested payloads to live item behavior."""
    original = stack.get('tag', {}).get('ContentForgeArchive')
    if not isinstance(original, n.Compound):
        raise ValueError('Missing archived payload')
    key, meta = str(original.get('id', '')), int(original.get('Damage', 0))
    spec = icons.get(f'{key}@{meta}') or icons.get(key)
    count = int(stack.get('Count', 0))
    if (not spec or spec.get('recovery') not in ('carrier', 'tinker') or stack.get('id') != 'forge_unification:'+spec['id']
            or not 0 < count <= int(original.get('Count', 0)) <= (1 if spec['single'] else 64)):
        raise ValueError('Invalid archive identity or quantity')
    restored = deepcopy(original)
    restored['Count'] = n.Byte(count)
    return restored


def player_stack(stack, counts, registered, icons=None):
    """Recover only player items with known identities and storage rules."""
    key = str(stack.get('id', ''))
    meta = int(stack.get('Damage', 0))
    if key in PLAIN_MATERIALS and 0 <= meta < 16 and not any(k in stack for k in ('tag', 'ForgeCaps', 'ForgeData')):
        target = legacy_id(key, meta)
        if target in registered:
            stack.update(id=n.String(target), Damage=n.Short(0))
            counts['plainMaterialStacks'] += 1
            return True
    namespace, _, name = key.partition(':')
    if namespace == 'cyclicmagic' and name in CYCLIC_WEAR:
        if int(stack.get('Count', 0)) != 1 or not 0 <= meta <= CYCLIC_WEAR[name]:
            counts['quarantinedStacks'] += 1
            return False
        recovered = translated_stack(stack, 'forge_utilities:'+name, meta, counts)
        counts['cyclicItemStacks'] += 1
    elif registered and icons and (spec := icons.get(f'{key}@{meta}') or icons.get(key)):
        slot = int(stack.get('Slot', -1))
        equipped = 100 <= slot <= 103 and spec.get('equipment') == ('feet', 'legs', 'chest', 'head')[slot-100]
        if (not (0 <= slot < 36 or slot == -106 or equipped)
                or not 0 < int(stack.get('Count', 0)) <= (1 if spec['single'] else 64)
                or not 0 <= meta <= 32767
                or not carried_variant(stack, key)
                or set(stack)-{'Slot', 'Count', 'id', 'Damage', 'tag', 'ForgeData', 'ForgeCaps'}):
            counts['quarantinedStacks'] += 1
            return False
        if spec.get('recovery') in ('block', 'panel'):
            panel = spec['recovery'] == 'panel'
            target = legacy_id(key, 0 if panel else meta)
            if target not in registered or any(k in stack for k in ('tag', 'ForgeCaps', 'ForgeData')):
                counts['quarantinedStacks'] += 1
                return False
            stack.update(id=n.String(target), Damage=n.Short(0))
            if panel:
                stack['tag'] = n.Compound({'CustomModelData': n.Int(meta+1)})
                counts['glowPanelStacks'] += 1
            else:
                counts['plainMaterialStacks'] += 1
            return True
        if spec.get('recovery') in ('carrier', 'tinker'):
            # Deliberately keep names, effects and nested storage out of the active tag.
            recovered = n.Compound(dict(Slot=stack['Slot'], Count=stack['Count'], Damage=n.Short(0),
                id=n.String('forge_unification:'+spec['id']),
                tag=n.Compound({'ContentForgeArchive': deepcopy(stack)})))
            if spec['recovery'] == 'tinker':
                wear = tinker_wear(stack)
                if wear is None:
                    counts['quarantinedStacks'] += 1
                    return False
                recovered['tag']['ContentForgeWear'] = n.Int(wear)
                broken = wear == stack['tag']['Stats']['Durability']
                counts['brokenTinkerStacks' if broken else 'activeTinkerStacks'] += 1
                if equipped:
                    counts['equippedStacks'] += 1
            else:
                counts['archiveCarrierStacks'] += 1
                if equipped:
                    counts['equippedArchiveCarriers'] += 1
        else:
            wear = 0 if '@' in spec['source'] else meta
            recovered = translated_stack(stack, 'forge_unification:'+spec['id'], wear, counts)
            counts['playerIconStacks'] += 1
            if equipped:
                counts['equippedStacks'] += 1
        counts['stored:'+json.dumps(spec, sort_keys=True)] += 1
    else:
        recovered = stored_good(stack, counts) if registered else None
        if recovered is None:
            return clean_stack(stack, counts, registered)
        counts['storedGoodStacks'] += 1
    stack.clear()
    stack.update(recovered)
    return True


def stored_good(original, counts):
    """Rename a stack to an item registered for it. Its data keeps the form that the old mod gave it."""
    key, meta = str(original.get('id', '')), int(original.get('Damage', 0))
    food = re.fullmatch('harvestcraft:([a-z0-9_]+)item', key)
    spec = GOODS.get((key, meta)) or GOODS.get((key, None))
    if food and not meta:
        # Restored fields use the same names for their produce.
        spec = dict(id='produce_'+food[1])
    if not spec or meta and not 0 < meta <= spec.get('maxDamage', meta):
        return None
    stack = translated_stack(original, 'forge_unification:'+spec['id'], meta if 'maxDamage' in spec else 0, counts)
    source = key if 'maxDamage' in spec else f'{key}@{meta}'
    counts['stored:'+json.dumps(dict(spec, source=source), sort_keys=True)] += 1
    return stack


def translated_stack(original, target, wear, counts):
    """Keep mod data inside the part of the stack that survives the 1.20 reader."""
    tag = deepcopy(original.get('tag', n.Compound()))
    for field in ('ForgeCaps', 'ForgeData'):
        if original.get(field):
            if field in tag:
                raise ValueError('Ambiguous stack data')
            tag[field] = deepcopy(original[field])
    if wear:
        if 'Damage' in tag and tag['Damage'] != wear:
            raise ValueError('Ambiguous stack wear')
        tag['Damage'] = n.Int(wear)
    stack = n.Compound({k: original[k] for k in ('Slot', 'Count') if k in original})
    stack.update(id=n.String(target), Damage=n.Short(0))
    if tag:
        stack['tag'] = tag
        counts['storedPayloads'] += 1
    return stack


def stored_items(counts):
    """List each stored good once across regions and player inventories."""
    result = {}
    for label in sorted(counts):
        if label.startswith('stored:'):
            spec = json.loads(label.removeprefix('stored:'))
            if result.setdefault(spec.pop('id'), spec) != spec:
                raise ValueError('Conflicting stored goods')
    return result


def tank_data(tile, target, counts):
    """Import only known media in the correct phase. Never clip excess or convert liquid hydrogen to gas."""
    gas = target == 'forge_machinery:gas_tank'
    tag = tile.get('gasTank' if gas else 'fluidTank', {})
    stored = tag.get('stored', {}) if gas else tag
    name = str(stored.get('gasName' if gas else 'FluidName', ''))
    amount = int(stored.get('amount' if gas else 'Amount', 0))
    if not name and not amount:
        return None
    media = {k: k for k in ('hydrogen', 'oxygen', 'tritium', 'deuterium', 'lithium')} if gas else {
        'hydrogen': 'liquid_hydrogen', 'seed.oil': 'seed_oil',
        'binnie.brandy.apple': 'apple_brandy', 'binnie.brandy.cherry': 'cherry_brandy',
        **{k: k for k in ('oil', 'heavywater', 'sewage', 'blood', 'manyullyn', 'stone', 'xpjuice',
                          'glowstone', 'steel', 'sand', 'mana_fluid')},
        'water': 'water', 'lava': 'lava', 'iron': 'molten_iron', 'copper': 'molten_copper'}
    tier = int(tile.get('tier', -1))
    capacity = int(tag.get('maxGas', 0)) if gas else (16000 << tier if 0 <= tier <= 3 else 0)
    if name not in media or not 0 < amount <= capacity or (gas and capacity not in (64000, 128000, 256000, 512000)):
        counts['quarantinedTankContents'] += 1
        return None
    counts['millibuckets:'+media[name]] += amount
    counts['plannedTankContents'] += 1
    return dict(Medium=media[name], Volume=amount, Capacity=capacity)


def machine_data(tile, target, meta, counts):
    """Carry the orientation, settings, energy, fluid and goods of a Cyclic machine."""
    kind = target.partition(':')[2]
    row = {}
    if kind == 'ender_bookshelf':
        row['facing'] = ('south', 'west', 'north', 'east')[meta & 3]
    elif kind in ('harvester', 'powered_diamond_anvil'):
        # Cyclic stored the side opposite to the one a machine works on.
        row['facing'] = ('north', 'east', 'south', 'west')[meta & 3]
    elif kind in ('fan', 'block_placer'):
        row['facing'] = {0: 'down', 1: 'up', 2: 'south', 3: 'north', 4: 'east', 5: 'west'}[meta & 7]
    elif kind == 'dice':
        row['facing'] = ('down', 'up', 'north', 'south', 'west', 'east')[meta & 7]
    counts['restoredMachines'] += 1
    if not tile:
        counts['machinesWithoutData'] += 1
        return row
    number = lambda key, default=0: int(tile.get(key, default))
    data = n.Compound(Energy=n.Int(max(0, min(number('ENERGY'), 64000))))
    if kind not in ('melter', 'dice'):
        data['Timer'] = n.Int(max(0, min(number('Timer'), 150)))
    if kind != 'imbue_station':
        data['Redstone'] = n.Byte(number('redstone') == 1)
    if kind == 'melter':
        data['Timer'] = n.Int(160)
    if kind == 'fan':
        data.update(Range=n.Int(max(1, min(number('range', 16), 32))), Speed=n.Int(max(1, min(number('speed', 5), 10))),
                    Pull=n.Byte(number('pushpull') == 1))
    if kind == 'harvester':
        data.update(Size=n.Int(max(0, min(number('size', 7), 7))), Area=n.Byte(number('HM') == 1))
    if kind == 'trash_void':
        data.update(DoItems=n.Byte(number('doItems', 1) != 0), DoFluid=n.Byte(number('doFluid', 1) != 0))
    if kind in ('hydrator', 'melter'):
        data['Locked'] = n.Byte(number('rlock') == 1)
    if kind == 'ender_bookshelf':
        for quarter in ('TL', 'TR', 'BL', 'BR'):
            stored = tile.get(quarter, {})
            amount = int(stored.get('eCount', 0))
            if not str(stored.get('ench', '')) or amount <= 0:
                continue
            if amount > 999999:
                raise ValueError('Unexpected enchantment count')
            data[quarter] = n.Compound(ench=n.String(stored['ench']), level=n.Int(stored['level']), eCount=n.Int(amount))
            counts['shelvedEnchantments'] += amount
    capacity = {'fluid_storage_tank': 64000, 'trash_void': 16000, 'hydrator': 10000, 'melter': 16000}.get(kind)
    fluid = tile.get('tankwater', {})
    amount, medium = int(fluid.get('Amount', 0)), str(fluid.get('FluidName', ''))
    if capacity and medium and amount > 0:
        if amount > capacity:
            raise ValueError('Unexpected tank contents')
        data.update(Medium=n.String(medium), Volume=n.Int(amount))
        counts['machineMillibuckets:'+medium] += amount
    goods = n.List[n.Compound]()
    for original in tile.get('Inventory', []):
        stack = stored_good(original, counts)
        if stack is None:
            stack = deepcopy(original)
            if not clean_stack(stack, counts):
                continue
        goods.append(stack)
        counts['machineStacks'] += 1
    if goods:
        data['Items'] = goods
    row['data'] = data.snbt()
    return row


# Imported materials have individual identities even when multiple saved states
# would otherwise collapse to the same proxy. Avoid natural stone deposits.
LEGACY = None


def legacy_id(key, meta):
    digest = hashlib.sha256(f'{key}@{meta}'.encode()).hexdigest()[:20]
    return 'forge_unification:recovered_legacy_' + digest


MATERIALS = {}
MATERIAL_KEYS = {
    'chisel:'+family+suffix for family in
    ('cobblestone', 'andesite', 'hardenedclay', 'factory', 'technical', 'technicalnew',
     'diorite', 'stonebrick', 'marblepillar') for suffix in ('', '1', '2')
} | {'structurize:blockshingle_'+wood for wood in ('oak','spruce','acacia')}


def material_id(key, meta):
    if key not in MATERIAL_KEYS or meta not in range(16):
        return None
    if key.startswith('structurize:'):
        if meta >= 8:
            return None
        return 'forge_unification:recovered_shingle_'+key.split('_')[-1]
    return 'forge_unification:recovered_'+key.split(':')[1]+'_'+str(meta)


def architectural_key(tile):
    if shape_proxy(tile) is None:
        return None
    shape = int(tile['Shape'])
    base = str(tile['BaseName'])
    surface = ('wood' if 'plank' in base else 'glass' if 'glass' in base else
               'marble' if 'marble' in base else 'brick' if 'stonebrick' in base else 'stone')
    turn = 0 if shape in (10, 15, 20, 22, 90) else int(tile.get('turn', 0))
    return f"architecturecraft:shape_{shape}_{surface}_{turn}_{int(tile.get('side', 0))}"


def rewrite(level, mapping, biomes, blocks, candidates, counts):
    replacements = []
    sections = {}
    tiles = {(int(t['x']), int(t['y']), int(t['z'])): t for t in level.get('TileEntities', [])}
    for section in level['Sections']:
        original = states({k.encode(): v for k,v in section.items()})
        section.pop('ForgePalette', None)
        mapped = mapping[original]
        if np.any(mapped == 65535):
            raise ValueError('Block absent from source registry')
        proxies = int(np.count_nonzero(original != mapped))
        mask = LEGACY[original >> 4] if LEGACY is not None else None
        for offset in np.flatnonzero(candidates[original >> 4]):
            state = int(original[offset])
            key = blocks[state >> 4]
            x = int(level['xPos'])*16 + int(offset % 16)
            y = int(section['Y'])*16 + int(offset // 256)
            z = int(level['zPos'])*16 + int(offset // 16 % 16)
            if state in MATERIALS:
                target = MATERIALS[state]
                row = [x, y, z, target]
                if key.startswith('structurize:'):
                    row.append({'facing': ('east', 'west', 'south', 'north')[state & 3],
                                'half': 'top' if state & 4 else 'bottom'})
                mapped[offset] = MARKER
                replacements.append(row)
                proxies -= 1
                counts['pending:'+target] += 1
                counts['material:'+key+'@'+str(state & 15)] += 1
                continue
            tile = tiles.get((x, y, z), {})
            if LEGACY is not None and key == 'architecturecraft:shape':
                detail = architectural_key(tile)
                if detail:
                    target = legacy_id(detail, 0)
                    mapped[offset] = MARKER
                    replacements.append([x, y, z, target])
                    counts['detail:'+detail] += 1
                    counts['pending:'+target] += 1
                    proxies -= 1
                    continue
            if key == 'architecturecraft:shape':
                proxy = shape_proxy(tile)
                if proxy is not None:
                    mapped[offset] = proxy
                    counts['architecturalProxies'] += 1
                else:
                    counts['unresolvedShapes'] += 1
                continue
            target = NATIVE.get(key)
            if key == 'mekanism:transmitter':
                target = TRANSMITTERS.get(str(tile.get('id', '')))
            if key.startswith('mekanism:machineblock'):
                target = MACHINES.get(str(tile.get('id', '')))
            if key == 'tconstruct:casting':
                target = {0: 'forge_smeltery:casting_table', 1: 'forge_smeltery:casting_basin'}.get(state & 15)
            if target:
                mapped[offset] = MARKER
                row = [x, y, z, target]
                if target in ('forge_machinery:gas_tank', 'forge_machinery:liquid_tank'):
                    contents = tank_data(tile, target, counts)
                    if contents:
                        row.append(contents)
                if target.startswith('forge_utilities:'):
                    row.append(machine_data(tile, target, state & 15, counts))
                replacements.append(row)
                proxies -= 1
                counts['pending:'+target] += 1
        if mask is not None:
            # Carry raw IDs through the offline flattening step. Do not touch
            # ported machines, roof slopes, or recognized architectural shapes.
            mask &= mapped != MARKER
            if np.any(mask):
                values = np.where(mask, original, 0)
                section['ForgePalette'] = n.IntArray(values.astype(np.int32))
                mapped[mask] = 16  # solid until replaced in the flattened palette
                unique, amounts = np.unique(original[mask], return_counts=True)
                for raw, amount in zip(unique.tolist(), amounts.tolist()):
                    counts['legacy:'+str(raw)] += amount
                    proxies -= amount
        counts['proxyBlocks'] += proxies
        counts['nonAir'] += int(np.count_nonzero(original >> 4))
        sections[int(section['Y'])] = mapped
        section['Blocks'] = n.ByteArray((mapped >> 4).astype(np.int8))
        section['Data'] = n.ByteArray(((mapped[::2] & 15) | ((mapped[1::2] & 15) << 4)).astype(np.int8))
        section.pop('Add', None)
        section.pop('Add2', None)
    if 'Biomes' in level:
        raw = level['Biomes'].view(np.uint8)
        counts['proxyBiomeColumns'] += int(np.count_nonzero(raw != biomes[raw]))
        level['Biomes'] = n.ByteArray(biomes[raw].view(np.int8))
    for key in ('TileEntities', 'Entities'):
        kept = n.List[n.Compound]()
        for entry in level.get(key, []):
            ident = str(entry.get('id', ''))
            if key == 'TileEntities':
                x, y, z = (int(entry[k]) for k in 'xyz')
                cells = sections.get(y//16)
                raw = int(cells[(y%16)*256+(z%16)*16+x%16]) >> 4 if cells is not None else 0
                # DFU aborts the entire chunk if a legacy pot or bed survives flattening.
                if ident == 'minecraft:flower_pot' and raw != 140 or ident == 'minecraft:bed' and raw != 26:
                    counts['quarantinedTileEntities'] += 1
                    continue
            if key == 'TileEntities' and ident.removeprefix('minecraft:') not in TILES:
                counts['quarantinedTileEntities'] += 1
                continue
            if not ident.startswith('minecraft:') or '.' in ident or 'command_block' in ident:
                counts['quarantined'+key] += 1
                continue
            for tag in ('ForgeCaps', 'ForgeData'):
                entry.pop(tag, None)
            if ident == 'minecraft:mob_spawner':
                migration['filter_spawns'](entry, counts)
            if 'Attributes' in entry:
                entry['Attributes'] = n.List[n.Compound]([
                    a for a in entry['Attributes'] if str(a.get('Name', '')) in {
                        'generic.maxHealth', 'generic.followRange', 'generic.knockbackResistance',
                        'generic.movementSpeed', 'generic.attackDamage', 'generic.armor', 'generic.armorToughness',
                        'generic.attackSpeed', 'generic.luck', 'horse.jumpStrength', 'zombie.spawnReinforcements'
                    }])
            if 'Items' in entry:
                entry['Items'] = n.List[n.Compound]([s for s in entry['Items'] if clean_stack(s, counts)])
            if isinstance(entry.get('Item'), n.Compound) and not clean_stack(entry['Item'], counts):
                continue
            kept.append(entry)
        level[key] = kept
        counts['kept'+key] += len(kept)
    level.pop('ForgeCaps', None)
    level.pop('TileTicks', None)
    level['LightPopulated'] = n.Byte(0)
    return replacements


def read_chunk(src, location):
    src.seek((location >> 8) * 4096)
    length, codec = struct.unpack('>IB', src.read(5))
    if codec not in (1, 2) or not 1 < length <= (location & 255) * 4096 - 4:
        raise ValueError('Bad Anvil entry')
    dec = zlib.decompressobj(31 if codec == 1 else 15)
    raw = dec.decompress(src.read(length-1), 32 << 20)
    if not dec.eof or dec.unused_data:
        raise ValueError('Invalid or oversized NBT')
    return n.File.parse(io.BytesIO(raw))


def audit_spawn(source, world, spawn):
    """Look for evidence of silent regeneration after DFU. Use a stopped preview or snapshot."""
    name = 'r.%d.%d.mca' % spawn
    counts = Counter()
    with (source/'region'/name).open('rb') as src, (world/'region'/name).open('rb') as dst:
        before = struct.unpack('>1024I', src.read(4096))
        after = struct.unpack('>1024I', dst.read(4096))
        for old, new in zip(before, after):
            if not old:
                continue
            if not new:
                counts['missing'] += 1
                continue
            saved = read_chunk(dst, new)
            if 'Level' in saved:
                counts['awaitingUpgrade'] += 1
                continue
            original = read_chunk(src, old)['Level']
            counts['upgraded'] += 1
            if any(saved.get(k) != original[k] for k in ('xPos', 'zPos')):
                counts['misplaced'] += 1
            if saved.get('InhabitedTime', -1) < original.get('InhabitedTime', 0):
                counts['inhabitedTimeRegressed'] += 1
    print(json.dumps(counts))
    if not counts['upgraded'] or counts['missing'] or counts['misplaced'] or counts['inhabitedTimeRegressed']:
        raise SystemExit(1)


def region(args):
    path, output = args
    counts = Counter()
    records = n.List[n.Compound]()
    _, rx, rz, _ = path.name.split('.')
    with path.open('rb') as src, output.open('xb') as dst:
        offsets = struct.unpack('>1024I', src.read(4096))
        dst.write(bytes(4096) + src.read(4096))
        slots = [0] * 1024
        for index, location in enumerate(offsets):
            if not location:
                continue
            doc = read_chunk(src, location)
            level = doc['Level']
            if (int(level['xPos']), int(level['zPos'])) != (int(rx)*32+index%32, int(rz)*32+index//32):
                raise ValueError('Misplaced source chunk')
            if level.get('TileEntities'):
                migration['archive_tiles']({'TileEntities': deepcopy(level['TileEntities'])}, records, counts)
            replacements = rewrite(level, *TABLES, counts)
            if replacements:
                file = output.parent.parent/'replacements'/f"{int(level['xPos'])}.{int(level['zPos'])}.json"
                file.write_text(json.dumps(replacements))
            buf = io.BytesIO()
            doc.write(buf)
            data = zlib.compress(buf.getvalue(), 1)
            size = (len(data)+4100)//4096
            if size > 255:
                raise ValueError('Oversized Anvil chunk')
            slots[index] = (dst.tell() // 4096 << 8) | size
            dst.write(struct.pack('>IB', len(data)+1, 2) + data)
            dst.write(bytes(size*4096-5-len(data)))
            counts['chunks'] += 1
        dst.seek(0)
        dst.write(struct.pack('>1024I', *slots))
    migration['save_records'](output, records)
    return counts


def init(source, materials=False, complete=False):
    global TABLES, MATERIALS, LEGACY
    TABLES = mappings(n.load(source / 'level.dat'))
    MATERIALS = {}
    LEGACY = None
    if complete:
        LEGACY = np.zeros(65536, bool)
        for raw, key in TABLES[2].items():
            LEGACY[raw] = not key.startswith('minecraft:')
    if materials:
        for raw, key in TABLES[2].items():
            if key in MATERIAL_KEYS:
                TABLES[3][raw] = True
                for meta in range(16):
                    target = material_id(key, meta)
                    if target:
                        MATERIALS[raw*16+meta] = target


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--preview', action='store_true')
    mode.add_argument('--audit-spawn', action='store_true')
    mode.add_argument('--audit-coverage', action='store_true')
    mode.add_argument('--audit-profiles', action='store_true')
    parser.add_argument('--complete-blocks', action='store_true', help='Carry remaining modded states through offline flattening')
    parser.add_argument('--materials', action='store_true', help='Stage distinct building materials for a private preview')
    parser.add_argument('--spawn-only', action='store_true')
    parser.add_argument('--workers', type=int, default=4, choices=range(1, 9))
    args = parser.parse_args()
    if args.complete_blocks:
        if not args.preview or args.spawn_only:
            parser.error('--complete-blocks requires a full preview')
        args.materials = True
    os.umask(0o077)
    root = Path(os.environ['E2_PRIVATE']).resolve(strict=True)
    repo = Path(__file__).resolve().parents[1]
    if root.is_relative_to(repo) or root.stat().st_mode & 0o077:
        raise ValueError('Expected private storage outside the checkout')
    source = root / 'source/world'
    home = root / 'e2-1204-restored'
    world = home / 'server/e2-lab'
    if (home/'server').resolve() != home/'server' or home.is_relative_to(source.resolve()):
        raise ValueError('Unsafe destination')
    metadata = n.load(source / 'level.dat')
    data = metadata['Data']
    if int(data['DataVersion']) != 1343:
        raise ValueError('Expected Minecraft 1.12.2')
    spawn = (int(data['SpawnX'])//512, int(data['SpawnZ'])//512)
    if args.audit_profiles:
        return print(json.dumps(migration['audit_profiles'](source, world, root)))
    if args.audit_coverage:
        report = json.loads((home/'conversion.json').read_text())
        return print(json.dumps(migration['check_coverage'](source, world, report)))
    if args.audit_spawn:
        return audit_spawn(source, world, spawn)
    if not (home / 'server/server.properties').is_file() or world.exists() or (home/'conversion.json').exists():
        raise ValueError('Prepare a fresh private runtime first')
    data['generatorName'] = n.String('default')
    data['generatorOptions'] = n.String('')
    data['hardcore'] = n.Byte(0)
    for key in ('Player','DimensionData','ForgeDataVersion'):
        data.pop(key, None)
    stage = home/'converted.pending'
    stage.mkdir()
    jobs = []
    trees = [('', stage)] if args.spawn_only else list(migration['dimensions'](source, stage))
    for dim, destination in trees:
        target = destination/'region'
        target.mkdir(parents=True)
        (target.parent/'replacements').mkdir()
        paths = sorted((source/dim/'region').glob('r.*.*.mca'))
        if args.spawn_only:
            paths = [source/'region'/('r.%d.%d.mca'%spawn)]
        if not paths:
            raise ValueError('Missing dimension')
        jobs.extend((p, target/p.name) for p in paths)
    counts = Counter()
    with ProcessPoolExecutor(args.workers, initializer=init, initargs=(source,args.materials,args.complete_blocks)) as executor:
        for i, result in enumerate(executor.map(region, jobs)):
            counts.update(result)
            if i % 20 == 0:
                print(f'Regions processed {i+1}/{len(jobs)}', flush=True)
    if not counts['chunks']:
        raise ValueError('Empty conversion')
    registered = set()
    if args.materials:
        ids = sorted(key.removeprefix('pending:') for key in counts
                     if key.startswith('pending:forge_unification:recovered_'))
        if args.complete_blocks:
            blocks = mappings(metadata)[2]
            legacy = {}
            for label in counts:
                if label.startswith('legacy:'):
                    raw = int(label.split(':')[1])
                    key, meta = blocks[raw >> 4], raw & 15
                    legacy[str(raw)] = dict(id=legacy_id(key, meta), key=key, meta=meta)
            ids.extend(entry['id'] for entry in legacy.values())
            ids.sort()
            if len(set(ids)) != len(ids):
                raise ValueError('Legacy identity collision')
            (stage/'legacy-states.json').write_text(json.dumps(legacy, sort_keys=True))
        if not ids:
            raise ValueError('No supported building materials in selection')
        (stage/'recovered-materials.json').write_text(json.dumps(ids))
        registered.update(ids)
    players = {}
    claims = {}
    if not args.spawn_only:
        migration['import_drives'](trees, counts)
        icons = runpy.run_path(str(Path(__file__).with_name('e2-player-items.py')))['available'](root) if registered else {}
        players = migration['migrate_profiles'](source, stage, lambda stack, totals: player_stack(stack, totals, registered, icons))
        claims = migration['migrate_claims'](source, stage)
    goods = stored_items(counts.keys() | players.keys())
    if goods:
        (stage/'recovered-items.json').write_text(json.dumps(goods, sort_keys=True))
    n.File({'Data':data}).save(stage/'level.dat',gzipped=True)
    report = dict(counts,regionTrees=len(trees),regions=len(jobs),spawnOnly=args.spawn_only,preview=True,playerDataImported=bool(players.get("players")),profiles=players,claims=claims)
    stage.rename(world)
    (home/'conversion.json').write_text(json.dumps(report)+'\n')
    print(json.dumps(report))


if __name__ == '__main__':
    main()
