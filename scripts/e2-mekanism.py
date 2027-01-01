# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Mekanism 9.8 saved tile visuals and static block models from a pinned, private 1.12.2 archive."""
import hashlib
import io
import json
import re
import subprocess
import zipfile

from PIL import Image

# BlockStateBasic.BasicBlockType and BlockStateMachine.MachineType store the block
# index and metadata separately. TILES below handles tile-selected models.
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


# Model selectors for cases where the block metadata alone loses the visual.
TILES = {
    ('basicblock', 6): 'bin', ('basicblock2', 3): 'induction_cell', ('basicblock2', 4): 'induction_provider',
    ('machineblock', 5): 'smelting_factory', ('machineblock', 6): 'advanced_smelting_factory',
    ('machineblock', 7): 'ultimate_smelting_factory', ('machineblock', 13): 'personal_chest',
    ('machineblock3', 1): 'solar_neutron_activator', ('machineblock3', 4): 'resistive_heater',
    ('transmitter', 4): 'restrictive_transporter', ('transmitter', 6): 'thermodynamic_conductor',
}
TIERS = ('basic', 'advanced', 'elite', 'ultimate')
RECIPES = ('smelting', 'enriching', 'crushing', 'compressing', 'combining', 'purifying', 'injecting', 'infusing', 'sawing')
FACTORIES = {'smelting_factory':'basic', 'advanced_smelting_factory':'advanced', 'ultimate_smelting_factory':'elite'}
HEAT = {'thermodynamic_conductor', 'resistive_heater', 'boiler_valve', 'thermal_evaporation_valve'}
ITEM = {'restrictive_transporter', 'logistical_transporter', 'diversion_transporter', 'bin', *FACTORIES}
RELEVANT = HEAT | ITEM | set(TILES.values())
DIRECTIONS = ((0,-1,0), (0,1,0), (0,0,-1), (0,0,1), (-1,0,0), (1,0,0))
FACES = ('down','up','north','south','west','east')


def saved_visual(tag, neighbors=()):
    name = str(tag.get('id','')).removeprefix('mekanism:')
    if name not in TILES.values():
        return None
    if name in ('thermodynamic_conductor','induction_cell','induction_provider','bin') and int(tag['tier']) not in range(4):
        raise ValueError('Unknown Mekanism tier')
    if name in ('thermodynamic_conductor', 'restrictive_transporter'):
        heat = name == 'thermodynamic_conductor'
        mask = 0
        for i, other in enumerate(neighbors):
            # Connection 3 is explicitly disabled. A saved pull/push can terminate on a machine.
            link = int(tag.get('connection'+str(i), 0))
            if link != 3 and (other in (HEAT if heat else ITEM) or link in (1,2)):
                mask |= 1 << i
        return mask + (64 * int(tag['tier']) if heat else 0)
    # Induction internals use cube_all and support vertical placement.
    facing = 0 if name.startswith('induction_') else (2,5,3,4).index(int(tag['facing']))
    if name in FACTORIES:
        recipe = int(tag['recipeType'])
        if recipe not in range(len(RECIPES)):
            raise ValueError('Unknown Mekanism factory recipe')
        return 4*recipe + facing
    if name in ('induction_cell','induction_provider','bin'):
        return 4*int(tag['tier']) + facing
    return facing + (4 if name == 'resistive_heater' and tag.get('isActive') else 0)


class SavedVisuals:
    """Index only required visual fields, then resolve links across region borders."""
    def __init__(self):
        self.tiles = {}
        self.links = {}
        self.visuals = []

    def add(self, world, tag):
        key = str(tag.get('id',''))
        name = key.removeprefix('mekanism:')
        if not key.startswith('mekanism:') or name not in RELEVANT:
            return
        x,y,z = (int(tag[k]) for k in 'xyz')
        if y not in range(256):
            raise ValueError('Invalid Mekanism tile height')
        self.tiles[world,x,y,z] = name
        if name in ('thermodynamic_conductor','restrictive_transporter'):
            self.links[world,x,y,z] = {k:v for k,v in tag.items() if k in ('tier','id') or k.startswith('connection')}
        elif (part := saved_visual(tag)) is not None:
            self.visuals.append((world/'furnishings',[x,y,z,part,'mekanism']))

    def rows(self):
        yield from self.visuals
        for (world,x,y,z), tag in self.links.items():
            neighbors = [self.tiles.get((world,x+i,y+j,z+k)) for i,j,k in DIRECTIONS]
            yield world/'furnishings', [x,y,z,saved_visual(tag,neighbors),'mekanism']


def transmitter(read, texture, name, part):
    tier, mask = divmod(part,64)
    stem = name+'_'+TIERS[tier] if name=='thermodynamic_conductor' else name
    defaults = json.loads(read('blockstates/'+stem+'.json'))['defaults']
    slots = defaults['textures']
    center, side = texture(slots['#center']), texture(slots['#side'])
    # The two source OBJ models have 6 and 8 pixel bores respectively.
    radius = 3 if defaults['model']=='mekanism:transmitter_small.obj.mek' else 4
    def cuboid(lo, hi, mat):
        return {'from':lo,'to':hi,'faces':{face:dict(texture='#'+mat, uv=[0,0,16,16]) for face in FACES}}
    parts = [cuboid([8-radius]*3,[8+radius]*3,'center')]
    for i,axis in enumerate((1,1,2,2,0,0)):
        if mask & (1<<i):
            lo,hi = [8-radius]*3, [8+radius]*3
            lo[axis],hi[axis] = (8+radius,16) if i%2 else (0,8-radius)
            parts.append(cuboid(lo,hi,'side'))
    return dict(elements=parts,textures=dict(particle=center,center=center,side=side))


def model_box(low, high, uv, scale):
    # Convert the six rectangles of a ModelBox atlas to block-model UVs.
    x,y,z = (round(b-a) for a,b in zip(low,high))
    u,v = uv
    faces = {}
    def face(side, left, top, width, height):
        rect = [left,top,left+width,top+height]
        faces[side] = dict(texture='#atlas',uv=[value*scale for value in rect])
    face('up', u+z, v, x, z)
    face('down', u+z+x, v+z, x, -z)
    face('east', u, v+z, z, y)
    face('north', u+z, v+z, x, y)
    face('west', u+z+x, v+z, z, y)
    face('south', u+2*z+x, v+z, x, y)
    return {'from':low,'to':high,'faces':faces}


def renderer_boxes(path, model, *, expected=None, scale=1/8):
    # javap only disassembles the pinned model class. No mod class is loaded into a JVM.
    output = subprocess.run(['javap','-classpath',str(path.resolve()),'-c','-p','mekanism.client.model.'+model],
                            capture_output=True, check=True, text=True, timeout=20).stdout
    values, parts = [], []
    for line in output.splitlines():
        match = re.search(r'(?:[fi]const_(\d)|[bs]ipush\s+(-?\d+)|// float ([-.0-9]+)f$)',line)
        if match:
            values.append(float(next(x for x in match.groups() if x)))
        if 'ModelRenderer."<init>":' in line:
            uv = values[-2:]
        elif 'ModelRenderer.func_78789_a:' in line:
            offset, size = values[-6:-3], values[-3:]
        elif 'ModelRenderer.func_78793_a:' in line:
            origin = [8-values[-3],24-values[-2],8+values[-1]]
        elif 'Method setRotation:' in line:
            lo = [round(origin[i]-offset[i]-size[i] if i<2 else origin[i]+offset[i],4) for i in range(3)]
            hi = [round(lo[i]+size[i],4) for i in range(3)]
            part = model_box(lo,hi,uv,scale)
            # Vanilla block models allow one rotation axis, in 22.5 degree increments.
            angles = [-values[-3],-values[-2],values[-1]]
            axis = max(range(3),key=lambda i:abs(angles[i]))
            angle = round(angles[axis]*8/3.14159265)*22.5
            if angle:
                part['rotation'] = dict(axis='xyz'[axis],angle=angle,origin=origin)
            parts.append(part)
    if expected is None:
        expected = 20 if model=='ModelResistiveHeater' else 47
    if len(parts) != expected:
        raise ValueError('Unexpected Mekanism model layout')
    return parts


def rendered(path, read, save, name, active, cache):
    stem = name.replace('_','')
    file = 'render/'+stem+'.png'
    raw = read(file)
    if name == 'personal_chest':
        # The old renderer uses the standard double-resolution single-chest atlas.
        elements = [model_box(a,b,uv,1/4) for a,b,uv in (
            ([1,0,1],[15,10,15],(0,19)), ([1,10,1],[15,15,15],(0,0)), ([7,7,0],[9,11,1],(0,0)))]
    else:
        model = 'Model'+name.title().replace('_','')
        if model not in cache:
            cache[model] = renderer_boxes(path, model)
        elements = cache[model]
        with Image.open(io.BytesIO(raw)) as img:
            if img.size != (256,128):
                raise ValueError('Unexpected Mekanism renderer atlas')
            padded = Image.new('RGBA',(256,256))
            padded.paste(img,(0,0))
            if name=='resistive_heater':
                overlay = 'render/resistiveheater_overlay'+('on' if active else 'off')+'.png'
                with Image.open(io.BytesIO(read(overlay))) as layer:
                    padded.alpha_composite(layer.convert('RGBA'))
            buffer = io.BytesIO()
            padded.save(buffer,format='PNG')
            raw = buffer.getvalue()
    atlas = save(raw)
    return dict(textures=dict(atlas=atlas,particle=atlas),elements=elements)


def adapt(path, rows, traits, assets, write, spec):
    with zipfile.ZipFile(path) as archive:
        cache = {}

        def read(file):
            info = archive.getinfo('assets/mekanism/'+file)
            if info.file_size > 1024*1024:
                raise ValueError('Oversized Mekanism resource')
            return archive.read(info)

        def save(png):
            name = 'source_'+hashlib.sha256(png).hexdigest()
            (assets/'textures/block'/(name+'.png')).write_bytes(png)
            return 'forge_unification:block/'+name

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
                cache[stem] = save(png)
            return cache[stem]

        def static(stem, meta):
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
            return body, state, model, file

        def tile_models(key, entry, kind):
            conductor = kind=='thermodynamic_conductor'
            pipe = conductor or kind=='restrictive_transporter'
            count = 256 if conductor else 64
            name = key.split(':')[1]
            variants, models = {}, {}
            for part in range(count):
                style, turn = divmod(part,4)
                if pipe:
                    body = transmitter(read,texture,kind,part)
                elif kind in ('bin','induction_cell','induction_provider') or kind in FACTORIES:
                    if kind in FACTORIES:
                        stem = FACTORIES[kind]+'_factory_'+RECIPES[style%len(RECIPES)]
                    else:
                        stem = kind+'_'+TIERS[style%4]
                    if stem not in models:
                        models[stem] = static(stem,0)[0]
                    body = models[stem]
                else:
                    active = kind=='resistive_heater' and bool(style%2)
                    if active not in models:
                        models[active] = rendered(path,read,save,kind,active,cache)
                    body = models[active]
                model = name+('_part_'+str(part) if part else '')
                write(assets/'models/block'/(model+'.json'),body)
                ref = dict(model='forge_unification:block/'+model)
                if not pipe and turn:
                    ref['y'] = turn*90
                variants['part='+str(part)] = ref
            write(assets/'blockstates'/(name+'.json'),dict(variants=variants))
            entry.update(mekanism=True, mekanismStates=count,
                         original=dict(archiveSha256=spec['sha256'],tile=kind))
            traits[key]['surface'] = 'mekanism_conductor' if conductor else 'mekanism'

        for key, entry in rows.items():
            if entry.get('original') or entry.get('shape') != 'cube':
                continue
            types = STATES.get(entry.get('legacy', '').removeprefix('mekanism:'), ())
            meta = entry['variant']
            kind = TILES.get((entry['legacy'].removeprefix('mekanism:'), meta))
            if kind:
                tile_models(key, entry, kind)
                continue
            if meta not in range(len(types)) or not types[meta]:
                continue
            stem = types[meta]
            body,state,model,file = static(stem,meta)
            if stem == 'structural_glass' or model not in ('mekanism:basic_cube','mekanism:machine'):
                traits[key]['surface'] = 'glass'
            name = key.split(':')[1]
            write(assets/'models/block'/(name+'.json'), body)
            entry.update(mekanism=True, original=dict(archiveSha256=spec['sha256'], state=state, model=file))
