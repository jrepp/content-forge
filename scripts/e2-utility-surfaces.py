# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Private Engineer's Doors, Not Enough Wands, Advanced Rocketry and RFTools visuals."""
import hashlib
import io
import json
from pathlib import Path
import re
import runpy
import zipfile

from PIL import Image

DOORS = {'engineersdoors':{k:k for k in ('door_treated','door_concrete','door_steel')},
         'advancedrocketry':{'airlock_door':'smallairlockdoor'}}
PANELS = {'altitudecontroller','chemicalreactor','electrolyser','gravitycontroller','monitoringstation',
          'orientationcontroller','oxygencharger','oxygenvent','precisionassemblingmachine','rocketbuilder',
          'satellitebuilder','satellitecontrolcenter','suitworkstation','warpcore'}
PARENTS = {'block/cube_all':'cube_all','block/cube_bottom_top':'cube_bottom_top',
           'block/orientable':'orientable','block/half_slab':'slab',
           'advancedrocketry:block/orientablebottom':'orientable_with_bottom'}


def glow(raw):
    # LightRenderer draws six frames with GL_ONE,GL_ONE. Convert the black
    # backdrop to transparent alpha for the target's standard blend mode.
    image = Image.open(io.BytesIO(raw)).convert('RGB')
    if image.height!=6*image.width:
        raise ValueError('Unexpected wand light animation')
    def normalize(pixel):
        alpha = max(pixel)
        return tuple(round(v*255/alpha) for v in pixel)+(alpha,) if alpha else (0,0,0,0)
    result = Image.new('RGBA',image.size)
    result.putdata([normalize(pixel) for pixel in image.get_flattened_data()])
    buf = io.BytesIO()
    result.save(buf,format='PNG')
    return buf.getvalue()


def light_model(ref):
    # Fixed crossed planes stand in for a camera-facing quad, including a
    # horizontal plane so that the wand lights are visible from above.
    planes = []
    for axis,pair in enumerate((('west','east'),('down','up'),('north','south'))):
        low,high = [-1.6]*3,[17.6]*3
        low[axis] = high[axis] = 8
        faces = {side:dict(texture='#light',uv=[0,0,16,16]) for side in pair}
        planes.append({'from':low,'to':high,'faces':faces,'shade':False})
    return dict(elements=planes,textures=dict(light=ref,particle=ref),ambientocclusion=False)


def powercell(read, texture, defaults):
    # Reuse the rectangular mesh converter, supplying RFTools' diffuse material
    # names and Forge overrides. Simple and regular cells share the same OBJ.
    mesh = runpy.run_path(str(Path(__file__).with_name('e2-construction.py')))['mesh']
    def source(file):
        raw = read(file).decode()
        if file.endswith('.mtl'):
            lines = []
            for line in raw.splitlines():
                if line.startswith('newmtl '):
                    material = line.split()[1]
                    lines.append(line)
                elif line.startswith('map_Kd '):
                    ref = defaults['textures'].get('#'+material,line.split()[1])
                    lines.append('map_Ka '+ref)
            raw = '\n'.join(lines)
        return raw.replace('.png','').encode()
    body = mesh('powercell.obj',source,texture)
    body['textures']['particle'] = texture(defaults['textures']['particle'])
    return body


def adapt(path, rows, traits, assets, write, spec):
    ns = spec['namespace']
    root = Path(__file__).parent
    with zipfile.ZipFile(path) as archive:
        def read(file):
            if not re.fullmatch(r'[a-z0-9_/.-]+',file) or '..' in file or file.startswith('/'):
                raise ValueError('Invalid utility resource')
            info = archive.getinfo('assets/'+ns+'/'+file)
            if info.file_size>1024*1024:
                raise ValueError('Oversize utility resource')
            used.add(file)
            return archive.read(info)

        def data(stem):
            return json.loads(read(stem.lower()+'.json'))

        def texture(ref):
            domain,stem = ref.lower().split(':')
            file = 'textures/'+stem+'.png'
            if domain==ns:
                raw = read(file)
                if ns=='notenoughwands':
                    raw = glow(raw)
            elif domain=='libvulpes' and stem=='blocks/machinegeneric':
                # Advanced Rocketry panels share a single LibVulpes casing.
                specs = json.loads((root/'e2-adapters.json').read_text())['adapters']
                dep = next(s for s in specs if s['namespace']==domain)
                library = Path(path).parent/dep['archive']
                if not library.is_file():
                    raise FileNotFoundError('Missing LibVulpes casing')
                if library.is_symlink() or hashlib.sha256(library.read_bytes()).hexdigest()!=dep['sha256']:
                    raise ValueError('Source version mismatch libvulpes')
                with zipfile.ZipFile(library) as jar:
                    raw = jar.read('assets/libvulpes/'+file)
                used.add('libvulpes:'+file)
            else:
                raise ValueError('Unexpected utility texture '+ref)
            name = 'source_'+hashlib.sha256(raw).hexdigest()
            output = assets/'textures/block'/(name+'.png')
            output.write_bytes(raw)
            if domain==ns and 'assets/'+ns+'/'+file+'.mcmeta' in archive.NameToInfo:
                output.with_suffix('.png.mcmeta').write_bytes(read(file+'.mcmeta'))
            return 'forge_unification:block/'+name

        def rocketry(block,meta,state):
            if block=='quartzcrucible' and meta==0:
                # The old empty cauldron template maps to the core cauldron's
                # open geometry. Explicitly bind the lip, floor and foot slots.
                model = data('models/block/quartzcrucible')
                if model.get('parent')!='block/cauldron_empty':
                    return
                slots = {k:texture(v) for k,v in model['textures'].items()}
                elements = json.loads((root.parent/'out/assets/minecraft/models/block/cauldron.json').read_text())['elements']
                for element in elements:
                    for side,face in element['faces'].items():
                        if side=='up':
                            face['texture'] = '#top' if element['to'][1]==16 else '#inside'
                        elif side=='down':
                            face['texture'] = '#bottom'
                return dict(elements=elements,textures=slots,ambientocclusion=False)
            if block in PANELS and (meta&7) in range(2,6):
                facing = ('north','south','west','east')[(meta&7)-2]
                selector = 'facing='+facing+',state='+('true' if meta&8 else 'false')
            elif block in ('landingpad','pipesealer','structuretower') and meta==0:
                selector = 'normal'
            elif block=='launchpad' and meta==0:
                selector = 'type=all'
            elif block=='unlittorch' and meta==5:
                return dict(parent='minecraft:block/torch',textures=dict(torch='minecraft:block/torch'))
            else:
                return
            part = data('blockstates/'+block)['variants'][selector]
            state.update({k:part[k] for k in ('x','y') if k in part})
            model = data('models/block/'+part['model'].split(':')[1])
            parent = PARENTS[model['parent'].lower()]
            textures = {k:texture(v) for k,v in model['textures'].items()}
            # Legacy orientable uses top on both caps. The core parent binds down to bottom.
            if parent=='orientable' and 'bottom' not in textures:
                textures['bottom'] = textures['top']
            return dict(parent='minecraft:block/'+parent,textures=textures)

        def engineering_doors():
            candidates = {k:v for k,v in rows.items() if not v.get('original') and
                          v.get('legacy','').startswith(ns+':') and v['legacy'].split(':')[1] in DOORS[ns]}
            if not candidates:
                return
            doors = runpy.run_path(str(root/'e2-doors.py'))
            rule = dict(blocks=DOORS[ns],movement='door',split=True)
            doors['adapt'](path,candidates,traits,assets,write,dict(spec,rules=[rule]))
            for key,entry in candidates.items():
                entry['utility'] = True
                if ns!='engineersdoors':
                    continue
                # The door panels use separate edge grain and front artwork.
                name = key.split(':')[1]
                for upper in (False,True):
                    if upper and entry['door']=='upper_marker':
                        continue
                    half = 'upper' if upper or entry['door']=='upper_marker' else 'lower'
                    suffix = '_upper' if upper else ''
                    stem = entry['legacy'].split(':')[1].removeprefix('door_')
                    slot = 'ul' if half=='upper' else 'll'
                    part = data('models/block/door/'+stem+'_'+slot)
                    template = data('models/'+part['parent'].split(':')[1])
                    textures = {k:texture(v) for k,v in part['textures'].items()}
                    textures['particle'] = textures['face']
                    write(assets/'models/block'/(name+suffix+'.json'),dict(
                        elements=template['elements'],textures=textures,ambientocclusion=False))

        used = set()
        if ns in DOORS:
            engineering_doors()
        for key,entry in rows.items():
            legacy = entry.get('legacy','')
            if entry.get('original') or not legacy.startswith(ns+':'):
                continue
            used = set()
            block,meta = legacy.split(':')[1],entry['variant']
            name = key.split(':')[1]
            state = dict(model='forge_unification:block/'+name)
            if ns=='notenoughwands' and block=='lightblock' and meta==0:
                body = light_model(texture('notenoughwands:blocks/light'))
                entry['light'] = traits[key]['light'] = 15
                entry['family'] = traits[key]['surface'] = 'fixture_light'
            elif ns=='rftools' and block in ('powercell','powercell_simple') and meta==0:
                body = powercell(read,texture,data('blockstates/'+block)['defaults'])
                entry['family'] = traits[key]['surface'] = 'glass'
            elif ns=='rftools' and block in ('logic_block','sensor_block') and meta in range(4):
                variant = ('down_tonorth','down_tosouth','down_towest','down_toeast')[meta]
                state.update(data('blockstates/'+block)['variants']['logic_facing'][variant])
                model = data('models/block/'+block)
                template = data('models/'+model['parent'].split(':')[1])
                slots = {k:texture(v) for k,v in model['textures'].items()}
                slots['particle'] = slots['up']
                body = dict(elements=template['elements'],textures=slots)
            elif ns=='advancedrocketry':
                try:
                    body = rocketry(block,meta,state)
                except FileNotFoundError:
                    # Leave panels unresolved until their private dependency is staged.
                    continue
                if not body:
                    continue
                if block=='unlittorch':
                    entry['light'] = traits[key]['light'] = 0
                    entry['family'] = traits[key]['surface'] = 'fixture_light'
            else:
                continue
            write(assets/'models/block'/(name+'.json'),body)
            write(assets/'blockstates'/(name+'.json'),dict(variants={'':state}))
            entry.update(utility=True,original=dict(archiveSha256=spec['sha256'],resources=sorted(used)))
