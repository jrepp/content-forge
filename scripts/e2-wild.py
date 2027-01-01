# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Translate pinned Actually Additions and Astral Sorcery model variants."""
import hashlib
import json
import re
import zipfile

# TheWildPlants, TheCrystals and TheColoredLampColors metadata order.
TYPES = {
    'block_wild': ('canola','flax','rice','coffee'),
    'block_crystal': ('red','blue','light_blue','black','green','white'),
    'block_colored_lamp_on': ('white','orange','magenta','light_blue','yellow','lime','pink','gray',
                              'light_gray','cyan','purple','blue','brown','green','red','black'),
}
CROPS = {'block_canola','block_coffee','block_flax'}
STATIC = {'block_black_lotus','block_canola_press','block_compost','block_display_stand','block_empowerer',
          'block_fermenting_barrel','block_giant_chest','block_giant_chest_medium','block_giant_chest_large',
          'block_greenhouse_glass'}
HORIZONTAL = {'block_coal_generator','block_coffee_machine','block_farmer','block_furnace_double',
              'block_oil_generator','block_smiley_cloud','block_treasure_chest','block_xp_solidifier'}
DIRECTIONAL = {'block_atomic_reconstructor','block_lamp_powerer','block_laser_relay'}
LIGHT = {'block_tiny_torch':12, 'block_colored_lamp_on':15, 'block_lamp_powerer':0, 'block_crystal':0,
         'blockcustomflower':3, 'blockflarelight':15, 'blockportalnode':3, 'blockcollectorcrystal':10,
         'blockworldilluminator':6}
PASSABLE = {'block_tiny_torch','blockportalnode','blockflarelight'}


def selection(block, meta):
    if block in TYPES and meta in range(len(TYPES[block])):
        return {'type':TYPES[block][meta]}
    if block in CROPS and meta in range(8):
        return {'age':str(meta)}
    if block in STATIC and meta==0:
        return {}
    if block=='block_grinder' and meta in (0,1):
        return {'on':('false','true')[meta]}
    if block in HORIZONTAL and meta in range(8 if block=='block_furnace_double' else 4):
        result = {'facing':('south','west','north','east')[meta%4]}
        if block=='block_furnace_double':
            result['on'] = 'true' if meta&4 else 'false'
        return result
    if block in DIRECTIONAL and meta in range(6):
        return {'facing':('down','up','north','south','west','east')[meta]}
    if block=='block_tiny_torch' and meta in range(1,6):
        return 'facing='+('east','west','south','north','up')[meta-1]
    if block in ('block_quartz_stair','blockmarblestairs') and meta in range(8):
        facing = ('east','west','south','north')[meta&3]
        half = 'top' if meta&4 else 'bottom'
        return f'facing={facing},half={half},shape=straight'
    if block=='blockmarbleslab' and meta in (0,8):
        return 'half='+('top' if meta else 'bottom')+',marbletype=bricks'
    if block=='blockmarble' and meta==2:
        return 'marbletype=pillar'
    if block=='blockcustomflower' and meta==0:
        return 'flower=glow_flower'
    if block in ('blockworldilluminator','blockportalnode') and meta==0:
        return 'normal'
    if block=='blockflarelight' and meta in range(16):
        return 'color='+TYPES['block_colored_lamp_on'][meta].replace('light_gray','silver')


def collector(obj, texture):
    # Static approximation of TESRCollectorCrystal. Slice the original triangular
    # mesh at the renderer's 0.13 scale into thin vanilla block model elements.
    points, edges = [], set()
    for line in obj.decode().splitlines():
        if line.startswith('v '):
            points.append([float(v)*16*0.13 for v in line.split()[1:]])
        elif line.startswith('f '):
            face = [int(v.split('/')[0])-1 for v in line.split()[1:]]
            edges.update(tuple(sorted(edge)) for edge in zip(face,face[1:]+face[:1]))
    if len(points)!=16 or len(edges)!=42:
        raise ValueError('Unexpected collector crystal mesh')
    bottom,top = max(0,min(p[1] for p in points)),min(16,max(p[1] for p in points))
    elements = []
    for layer in range(16):
        y = bottom+(top-bottom)*(layer+0.5)/16
        cut = []
        for a,b in edges:
            p,q = points[a],points[b]
            if (p[1]>y)!=(q[1]>y):
                t = (y-p[1])/(q[1]-p[1])
                cut.append([8+p[i]+t*(q[i]-p[i]) for i in (0,2)])
        x,z = zip(*cut)
        low = [min(x),bottom+(top-bottom)*layer/16,min(z)]
        high = [max(x),bottom+(top-bottom)*(layer+1)/16,max(z)]
        faces = {face:dict(texture='#crystal') for face in ('north','east','west','south','up','down')}
        elements.append({'from':low,'to':high,'faces':faces})
    return dict(elements=elements,textures=dict(crystal=texture,particle=texture))


def animation_data(raw):
    # The pinned grinder frames end with a trailing comma rejected by Minosoft.
    return json.loads(re.sub(rb'(?<=\d),\s*\]', b']', raw))


def adapt(path, rows, traits, assets, write, spec):
    ns = spec['namespace']
    with zipfile.ZipFile(path) as archive:
        def read(file):
            if not re.fullmatch(r'[a-z0-9_/]+\.(json|png|obj|png\.mcmeta)',file):
                raise ValueError('Invalid source resource')
            info = archive.getinfo('assets/'+ns+'/'+file)
            if info.file_size > 1024*1024:
                raise ValueError('Oversize source resource')
            used.add(file)
            return archive.read(info)

        def texture(ref):
            if ref in ('blocks/planks_oak','minecraft:blocks/planks_oak'):
                return 'minecraft:block/oak_planks'
            if not ref.startswith(ns+':'):
                raise ValueError('Invalid texture namespace '+ref)
            file = 'textures/'+ref.split(':')[1]+'.png'
            raw = read(file)
            name = 'source_'+hashlib.sha256(raw).hexdigest()
            output = assets/'textures/block'/(name+'.png')
            output.write_bytes(raw)
            if 'assets/'+ns+'/'+file+'.mcmeta' in archive.NameToInfo:
                write(output.with_suffix('.png.mcmeta'),animation_data(read(file+'.mcmeta')))
            return 'forge_unification:block/'+name

        def convert(block, choice, result):
            state = json.loads(read('blockstates/'+block+'.json'))
            variant = state.get('defaults',{}).copy()
            if block=='block_quartz_wall':
                parts = [next(p['apply'] for p in state['multipart'] if 'up' in p['when'])]
            elif isinstance(choice,str):
                parts = [state['variants'][choice]]
            else:
                parts = [state['variants'][prop][value] for prop,value in choice.items()]
            slots = variant.get('textures',{}).copy()
            for part in parts:
                slots.update(part.get('textures',{}))
                variant.update(part)
            result.update({k:variant[k] for k in ('x','y','uvlock') if k in variant})
            ref = variant['model']
            if ref.startswith(ns+':'):
                model = json.loads(read('models/block/'+ref.split(':')[1]+'.json'))
                slots = {**model.get('textures',{}),**slots}
                parent = model.get('parent','')
            else:
                model = {}
                parent = ref
            for slot,ref in slots.items():
                if ref.startswith('#'):
                    slots[slot] = slots[ref[1:]]
            textures = {slot:texture(ref) for slot,ref in slots.items()}
            if model.get('elements'):
                for element in model['elements']:
                    # Unpainted internal faces from the original machine model exporter.
                    element['faces'] = {side:f for side,f in element['faces'].items()
                                        if f['texture'] not in ('#-1','missingtexture')}
                    for face in element['faces'].values():
                        if face['texture'].removeprefix('#') not in textures:
                            raise ValueError('Unbound '+block+' texture '+face['texture'])
                return dict(elements=model['elements'],textures=textures,
                            ambientocclusion=model.get('ambientocclusion',True))
            parent = parent.removeprefix('minecraft:').removeprefix('block/')
            parent = {'half_slab':'slab','upper_slab':'slab_top','wall_post':'template_wall_post'}.get(parent,parent)
            if parent not in ('cube','cube_all','cube_bottom_top','stairs','slab','slab_top','crop','cross','template_wall_post'):
                raise ValueError('Unsupported parent '+parent)
            return dict(parent='minecraft:block/'+parent,textures=textures)

        for key,entry in rows.items():
            source = entry.get('legacy','')
            if entry.get('original') or not source.startswith(ns+':'):
                continue
            block = source.split(':')[1]
            meta = entry['variant']
            choice = selection(block,meta)
            used = set()
            name = key.split(':')[1]
            result = dict(model='forge_unification:block/'+name)
            if block=='blockcollectorcrystal' and meta==0:
                body = collector(read('models/obj/crystal_big.obj'),texture(ns+':models/crystal_big_white'))
            elif choice is not None or (block=='block_quartz_wall' and meta==0):
                body = convert(block,choice,result)
            else:
                continue
            write(assets/'models/block'/(name+'.json'),body)
            write(assets/'blockstates'/(name+'.json'),dict(variants={'':result}))
            if block in CROPS:
                entry['family'] = traits[key]['surface'] = 'plant'
            elif block in PASSABLE:
                entry['family'] = traits[key]['surface'] = 'fixture_light'
            if block in LIGHT:
                entry['light'] = traits[key]['light'] = LIGHT[block]
            elif block in ('block_grinder','block_furnace_double'):
                entry['light'] = traits[key]['light'] = 12 if choice['on']=='true' else 0
            entry.update(wild=True,original=dict(archiveSha256=spec['sha256'],resources=sorted(used)))
