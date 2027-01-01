# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Static Mekanism 9.8 block models from a pinned, private 1.12.2 archive."""
import hashlib
import io
import json
import re
import zipfile

from PIL import Image

# BlockStateBasic.BasicBlockType and BlockStateMachine.MachineType store the block
# index and metadata separately. Leave tile-selected tiers and factories unresolved.
STATES = {
    'basicblock': (
        'osmium_block', 'bronze_block', 'refined_obsidian', 'coal_block', 'refined_glowstone', 'steel_block',
        None, 'teleporter_frame', 'steel_casing', 'dynamic_tank', 'structural_glass', 'dynamic_valve',
        'copper_block', 'tin_block', 'thermal_evaporation_controller', 'thermal_evaporation_valve'),
    'basicblock2': (
        'thermal_evaporation_block', 'induction_casing', 'induction_port', None, None, 'superheating_element',
        'pressure_disperser', 'boiler_casing', 'boiler_valve'),
    'machineblock': (
        'enrichment_chamber', 'osmium_compressor', 'combiner', 'crusher', None, None, None, None,
        'metallurgic_infuser', 'purification_chamber', 'energized_smelter', 'teleporter', 'electric_pump',
        None, 'chargepad', 'logistical_sorter'),
    'machineblock2': (
        'rotary_condensentrator', 'chemical_oxidizer', 'chemical_infuser', 'chemical_injection_chamber',
        'electrolytic_separator', 'precision_sawmill', None, 'chemical_washer', None, None,
        'pressurized_reaction_chamber', None, 'fluidic_plenisher', 'laser', 'laser_amplifier', 'laser_tractor_beam'),
    'machineblock3': ('quantum_entangloporter', None, None, 'oredictionificator', None, 'formulaic_assemblicator', 'fuelwood_heater'),
    'oreblock': ('oreblock',)*3,
    'boundingblock': ('boundingblock',),
    'cardboardbox': ('cardboardbox',)*2,
}


def adapt(path, rows, traits, assets, write, spec):
    with zipfile.ZipFile(path) as archive:
        cache = {}

        def read(file):
            info = archive.getinfo('assets/mekanism/'+file)
            if info.file_size > 1024*1024:
                raise ValueError('Oversized Mekanism resource')
            return archive.read(info)

        def texture(ref):
            if not re.fullmatch(r'mekanism:blocks/[a-zA-Z0-9_/]+', ref):
                raise ValueError('Invalid Mekanism texture '+ref)
            stem = ref.split(':')[1].lower()
            if stem not in cache:
                png = read('textures/'+stem+'.png')
                with Image.open(io.BytesIO(png)) as image:
                    if image.format != 'PNG' or image.width != image.height or image.width > 1024:
                        raise ValueError('Unsupported Mekanism texture '+ref)
                    image.verify()
                name = 'source_'+hashlib.sha256(png).hexdigest()
                (assets/'textures/block'/(name+'.png')).write_bytes(png)
                cache[stem] = 'forge_unification:block/'+name
            return cache[stem]

        for key, entry in rows.items():
            if entry.get('original') or entry.get('shape') != 'cube':
                continue
            types = STATES.get(entry.get('legacy', '').removeprefix('mekanism:'), ())
            meta = entry['variant']
            if meta not in range(len(types)) or not types[meta]:
                continue
            stem = types[meta]
            state = 'blockstates/'+stem+'.json'
            definition = json.loads(read(state))
            defaults = definition['defaults']
            variant = {}
            if stem == 'oreblock':
                variant = definition['variants']['type'][('osmium','copper','tin')[meta]]
            elif stem == 'cardboardbox':
                variant = definition['variants']['storage'][str(bool(meta)).lower()]
            model = defaults['model']
            if not re.fullmatch('mekanism:[a-z0-9_]+', model):
                raise ValueError('Unexpected Mekanism model '+model)
            file = 'models/block/'+model.split(':')[1]+'.json'
            source = json.loads(read(file))
            slots = {**source.get('textures',{}), **defaults.get('textures',{}), **variant.get('textures',{})}

            def resolve(ref):
                seen = set()
                while ref.startswith('#'):
                    if ref in seen or ref[1:] not in slots:
                        raise ValueError('Broken Mekanism texture alias '+ref)
                    seen.add(ref)
                    ref = slots[ref[1:]]
                return texture(ref)

            if model == 'mekanism:basic_cube':
                body = dict(parent='minecraft:block/cube_all', textures=dict(all=resolve('#all')))
            elif model == 'mekanism:nothing' and stem == 'boundingblock':
                # Multiblock bounds have no visible geometry. Keep the particle material.
                body = dict(parent='minecraft:block/block', textures=dict(particle=resolve('#particle')))
            else:
                elements = source['elements']
                used = {face['texture'] for part in elements for face in part['faces'].values()}
                if not used or not all(ref.startswith('#') for ref in used):
                    raise ValueError('Expected named Mekanism faces')
                textures = {ref[1:]:resolve(ref) for ref in sorted(used)}
                textures['particle'] = resolve(slots.get('particle', sorted(used)[0]))
                body = dict(elements=elements, textures=textures)
            if stem == 'structural_glass' or model not in ('mekanism:basic_cube','mekanism:machine'):
                traits[key]['surface'] = 'glass'
            name = key.split(':')[1]
            write(assets/'models/block'/(name+'.json'), body)
            entry.update(mekanism=True, original=dict(archiveSha256=spec['sha256'], state=state, model=file))
