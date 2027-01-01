# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Static, privately resolved village, workshop and energy block visuals."""
import hashlib
import io
import json
import math
from pathlib import Path
import re
import runpy
import subprocess
import zipfile

from PIL import Image, ImageChops

# TierColors.initColors for Litherite, Erodium, Kyronite and Pladium.
TIERS = ('078351','7d6692','45133d','233560')
FACING = ('down','up','north','south','west','east')
HORIZONTAL = ('south','west','north','east')
DYES = ('white','orange','magenta','light_blue','yellow','lime','pink','gray','silver','cyan','purple','blue','brown','green','red','black')
COLORS = ('f9fffe','f9801d','c74ebd','3ab3da','fed83d','80c71f','f38baa','474f52',
          '9d9d97','169c9c','8932b8','3c44aa','835432','5e7c16','b02e26','1d1d21')
# GeneratorType's stored metadata skips 2. The lower numbers are TESR devices.
GENERATORS = {
    'generator':{7:'turbine_rotor',8:'rotational_complex',9:'electromagnetic_coil',10:'turbine_casing',
                 11:'turbine_valve',12:'turbine_vent',13:'saturating_condenser'},
    'reactor':{0:'reactor_controller',1:'reactor_frame',2:'reactor_port',3:'reactor_logic_adapter'},
    'reactorglass':{0:'reactor_glass',1:'laser_focus_matrix'},
}
VANILLA = {
    'anvil_base':'anvil','anvil_top_damaged_0':'anvil_top','dirt_podzol_top':'podzol_top',
    'door_iron_lower':'iron_door_bottom','hardened_clay':'terracotta','log_oak':'oak_log',
    'log_oak_top':'oak_log_top','leaves_oak':'oak_leaves','planks_big_oak':'dark_oak_planks',
    'sapling_oak':'oak_sapling','sapling_spruce':'spruce_sapling','stone_andesite_smooth':'polished_andesite','tallgrass':'short_grass',
}
RUSTIC_DOORS = {'ironwood_door':'door_ironwood', 'olive_door':'door_olive'}


# Generator metadata is not the model enumeration index. Verify each constructor
# against the pinned source layout and use the paired Mekanism core atlas.
RENDERERS = {
    0:('Heat',16), 1:('Solar',8), 3:('Gas',19), 4:('Bio',6),
    5:('AdvancedSolar',16), 6:('Wind',21),
}


def box_quads(part, pivot, angles, quads):
    """Rotate around the renderer pivot before converting model pixels to block units."""
    lo,hi = part['from'],part['to']
    for face,desc in part['faces'].items():
        axis,positive = next((i,side==pair[1]) for i,pair in enumerate(
            [('west','east'),('down','up'),('north','south')]) for side in pair if side==face)
        u,v = [(2,1),(0,2),(0,1)][axis]
        uv = desc['uv']
        poly = []
        for right,bottom in ((0,0),(0,1),(1,1),(1,0)):
            point = list(lo)
            point[axis] = (hi if positive else lo)[axis]
            if right ^ (face in ('east','north')):
                point[u] = hi[u]
            if bottom ^ (face!='up'):
                point[v] = hi[v]
            for i,angle in enumerate(angles):
                a,b = (i+1)%3,(i+2)%3
                x,y = point[a]-pivot[a],point[b]-pivot[b]
                c,s = math.cos(angle),math.sin(angle)
                point[a],point[b] = pivot[a]+x*c-y*s,pivot[b]+x*s+y*c
            poly.append(tuple(n/16 for n in [*point,uv[2*right],uv[2*bottom+1]]))
        yield from quads('atlas',poly)


def generator_parts(output, kind, expected, model_box, native=None):
    """Read constant ModelBox constructor calls only, never execute a legacy class."""
    if native is not None:
        emit_quad = runpy.run_path(str(Path(__file__).with_name('e2-device-parts.py')))['quads']
    values,parts = [],[]
    for line in output.splitlines():
        if ': return' in line:
            break
        literal = re.search(r'(?:[fi]const_(\d)|[bs]ipush\s+(-?\d+)|// float ([-.0-9]+)f$)',line)
        if literal:
            values.append(float(next(s for s in literal.groups() if s)))
        if 'Field field_78090_t:I' in line:
            width = values[-1]
        elif 'ModelRenderer."<init>":' in line:
            uv = values[-2:]
        elif 'ModelRenderer.func_78789_a:' in line:
            offset,size = values[-6:-3],values[-3:]
        elif 'ModelRenderer.func_78793_a:' in line:
            pivot = [8-values[-3],24-values[-2],8+values[-1]]
        elif 'Method setRotation:' in line:
            low = [round(pivot[i]-offset[i]-size[i] if i<2 else pivot[i]+offset[i],4) for i in range(3)]
            high = [round(low[i]+size[i],4) for i in range(3)]
            part = model_box(low,high,uv,16/width)
            angles = [-values[-3],-values[-2],values[-1]]
            if native is not None:
                native.extend(box_quads(part,pivot,angles,emit_quad))
            axis = max(range(3),key=lambda i:abs(angles[i]))
            angle = max(-2,min(2,round(angles[axis]*8/math.pi)))*22.5
            # Vanilla caps element coordinates at 32. Keep the source UVs,
            # lower the solar panels as a unit and shorten the static rotor.
            if kind=='AdvancedSolar':
                for point in (low,high,pivot):
                    if point[1]>=36:
                        point[1] -= 12.5
            elif kind=='Wind':
                blade = pivot[1]==72 and size[1]>=28
                for point in (low,high,pivot):
                    if blade:
                        point[1] = 21+(point[1]-72)*11/32
                    elif point[1]>40:
                        point[1] -= 51
            if angle:
                part['rotation'] = dict(axis='xyz'[axis],angle=angle,origin=pivot)
            parts.append(part)
    if len(parts)!=expected:
        raise ValueError('Unexpected '+kind+' generator layout')
    # The four tapered wind posts coincide when their two-degree rotations
    # are rounded to block-model increments. Keep a single visible post.
    return [part for i,part in enumerate(parts) if part not in parts[:i]]


def generator_model(path, meta, assets, used):
    root = Path(__file__).parent
    specs = json.loads((root/'e2-adapters.json').read_text())['adapters']
    dep = next(s for s in specs if s['namespace']=='mekanism')
    library = path.parent/dep['archive']
    if not library.is_file():
        return
    if library.is_symlink() or hashlib.sha256(library.read_bytes()).hexdigest()!=dep['sha256']:
        raise ValueError('Source version mismatch mekanism')
    kind,count = RENDERERS[meta]
    model = 'mekanism.generators.client.model.Model'+kind+'Generator'
    used.add(model.replace('.','/')+'.class')
    output = subprocess.run(['javap','-classpath',str(path.resolve()),'-c','-p',model],
                            capture_output=True,check=True,text=True,timeout=20).stdout
    box = runpy.run_path(str(root/'e2-mekanism.py'))['model_box']
    native = []
    parts = generator_parts(output,kind,count,box,native)
    with zipfile.ZipFile(library) as archive:
        def image(stem):
            file = 'render/'+stem+'.png'
            used.add('mekanism:'+file)
            return Image.open(io.BytesIO(archive.read('assets/mekanism/'+file))).convert('RGBA')
        atlas = image(kind.lower()+'generator')
        if kind=='Heat':
            atlas.alpha_composite(image('heatgenerator_overlayoff'))
    square = Image.new('RGBA',(atlas.width,atlas.width))
    square.paste(atlas,(0,0))
    buf = io.BytesIO()
    square.save(buf,format='PNG')
    raw = buf.getvalue()
    stem = 'source_'+hashlib.sha256(raw).hexdigest()
    (assets/'textures/block'/(stem+'.png')).write_bytes(raw)
    ref = 'forge_unification:block/'+stem
    return {'elements':parts,'textures':dict(atlas=ref,particle=ref),'minosoft:quads':native}


def rotate(element, turns):
    """Rotate a horizontal model component clockwise around the block center."""
    for _ in range(turns):
        for key in ('from','to'):
            x,y,z = element[key]
            element[key] = [16-z,y,x]
        element['from'][0],element['to'][0] = element['to'][0],element['from'][0]
        sides = dict(north='east',east='south',south='west',west='north')
        element['faces'] = {sides.get(k,k):v for k,v in element['faces'].items()}
        for side,face in element['faces'].items():
            if 'cullface' in face:
                face['cullface'] = sides.get(face['cullface'],face['cullface'])
            if side in ('up','down'):
                face['rotation'] = (face.get('rotation',0)+(90 if side=='up' else -90))%360


def tilt(element, turns):
    # Minecraft blockstate x=90 maps the floor mount to the south wall.
    for _ in range(turns):
        for key in ('from','to'):
            x,y,z = element[key]
            element[key] = [x,z,16-y]
        element['from'][2],element['to'][2] = element['to'][2],element['from'][2]
        sides = dict(down='south',south='up',up='north',north='down')
        element['faces'] = {sides.get(k,k):v for k,v in element['faces'].items()}
        for side,face in element['faces'].items():
            if 'cullface' in face:
                face['cullface'] = sides.get(face['cullface'],face['cullface'])
            turn = {'north':180,'down':180,'east':90,'west':270}.get(side,0)
            if turn:
                face['rotation'] = (face.get('rotation',0)+turn)%360


def adapt(path, rows, traits, assets, write, spec):
    ns = spec['namespace']
    if ns=='rustic':
        doors = runpy.run_path(str(Path(__file__).with_name('e2-doors.py')))
        targets = {k:v for k,v in rows.items() if not v.get('original') and v.get('legacy','').split(':')[-1] in RUSTIC_DOORS}
        rule = dict(blocks=RUSTIC_DOORS,movement='door',split=True)
        doors['adapt'](path,targets,traits,assets,write,dict(spec,rules=[rule]))
        for row in targets.values():
            row['settlement'] = True

    with zipfile.ZipFile(path) as archive:
        cache = {}
        def read(file):
            if not re.fullmatch(r"[a-z0-9_/.()'-]+",file) or '..' in file or file.startswith('/'):
                raise ValueError('Invalid settlement resource '+file)
            info = archive.getinfo('assets/'+ns+'/'+file)
            if info.file_size > 2*1024*1024:
                raise ValueError('Oversize settlement resource')
            used.add(file)
            return archive.read(info)

        def data(stem):
            return json.loads(read(stem+'.json'))

        def texture(ref, tint=None):
            ref = ref.lower().removeprefix('minecraft:')
            if ref.startswith('blocks/'):
                stem = ref[7:]
                if stem.startswith('planks_') and stem!='planks_big_oak':
                    stem = stem[7:]+'_planks'
                if stem.startswith('wool_colored_'):
                    stem = stem[13:]+'_wool'
                if stem.startswith('hardened_clay_stained_'):
                    stem = stem[22:]+'_terracotta'
                name = VANILLA.get(stem,stem)
                if not re.fullmatch('[a-z0-9_]+',name):
                    raise ValueError('Invalid vanilla texture '+name)
                if name!='oak_leaves':
                    return 'minecraft:block/'+name
                ref,tint = 'block/oak_leaves','77ab2f'
            if ref.startswith(ns+':'):
                file = 'textures/'+ref.split(':')[1]+'.png'
                used.add(file)
                raw = read(file)
                sidecar = file+'.mcmeta'
            elif ref in ('items/carrot','items/beetroot','items/beef_raw','items/bread','items/egg','items/iron_hoe','items/iron_axe','items/shears','items/bucket_empty',
                         'entity/chest/normal','block/oak_leaves'):
                stem = ref.replace('items/','item/').replace('bucket_empty','bucket').replace('beef_raw','beef')
                used.add('minecraft:'+stem)
                raw = (Path(__file__).resolve().parents[1]/'out/assets/minecraft/textures'/(stem+'.png')).read_bytes()
                sidecar = None
            else:
                raise ValueError('Unsupported settlement texture '+ref)
            if (ref,tint) in cache:
                return cache[ref,tint]
            if tint:
                image = Image.open(io.BytesIO(raw)).convert('RGBA')
                buf = io.BytesIO()
                ImageChops.multiply(image,Image.new('RGBA',image.size,'#'+tint)).save(buf,format='PNG')
                raw = buf.getvalue()
            name = 'source_'+hashlib.sha256(raw).hexdigest()
            output = assets/'textures/block'/(name+'.png')
            output.write_bytes(raw)
            if sidecar and 'assets/'+ns+'/'+sidecar in archive.NameToInfo:
                output.with_suffix('.png.mcmeta').write_bytes(read(sidecar))
            cache[ref,tint] = 'forge_unification:block/'+name
            return cache[ref,tint]

        def model(ref, overrides=None, tint=None):
            name = ref.lower().removeprefix(ns+':').removeprefix('block/')
            raw = data('models/block/'+name)
            slots = {**raw.get('textures',{}),**(overrides or {})}
            if raw.get('parent','').startswith(ns+':block/'):
                return model(raw['parent'],slots,tint)
            textures = {}
            for slot,value in slots.items():
                if value.startswith('#'):
                    value = slots[value[1:]]
                color = tint if slot!='particle' else None
                if slot=='tier' and re.fullmatch('void_(ore|res)_miner_cont_[1-4]',block):
                    color = TIERS[int(block[-1])-1]
                textures[slot] = texture(value,color)
            if not raw.get('elements'):
                if raw['parent']=='builtin/generated':
                    return dict(parent='minecraft:block/cross',textures=dict(cross=textures['layer0']))
                return dict(parent='minecraft:'+raw['parent'].removeprefix('minecraft:'),textures=textures)
            parts = []
            for element in raw['elements']:
                valid = {}
                for side,face in element['faces'].items():
                    axis = ('west','east','down','up','north','south').index(side)//2
                    if any(element['from'][i]==element['to'][i] for i in range(3) if i!=axis):
                        continue
                    slot = face['texture'].removeprefix('#')
                    if slot in ('-1','missing','missingtexture'):
                        continue
                    if slot not in textures:
                        raise ValueError('Unresolved '+name+' slot '+slot)
                    face['texture'] = '#'+slot
                    face.pop('tintindex',None)
                    valid[side] = face
                if valid:
                    element['faces'] = valid
                    parts.append(element)
            textures.setdefault('particle',next(iter(textures.values())))
            return dict(elements=parts,textures=textures,ambientocclusion=raw.get('ambientocclusion',True))

        def combine(parts):
            elements,slots = [],{}
            for index,(part,turns) in enumerate(parts):
                prefix = 'p'+str(index)+'_'
                for key,ref in part['textures'].items():
                    slots[prefix+key] = ref
                for element in part['elements']:
                    rotate(element,turns)
                    for face in element['faces'].values():
                        face['texture'] = '#'+prefix+face['texture'][1:]
                    elements.append(element)
            slots['particle'] = slots['p0_particle']
            return dict(elements=elements,textures=slots)

        def variant(option, **kwargs):
            state.update({k:option[k] for k in ('x','y','uvlock') if k in option})
            return model(option['model'],option.get('textures'),**kwargs)

        def minecolonies():
            variants = data('blockstates/'+block)['variants']
            if block in ('barrel_block','blockminecoloniesrack') and meta in range(4):
                part = '0perc' if block=='barrel_block' else 'blockrackemptysingle'
                state.update(variants['facing'][HORIZONTAL[meta]])
                return variant(variants['variant'][part])
            if meta not in range(2,6):
                return
            facing = FACING[meta]
            if block=='blockconstructiontape':
                state.update(variants['facing'][facing])
                return variant(variants['variant']['straight'])
            if block.startswith('blockhut') or block=='blockpostbox':
                orientation = variants.get('facing='+facing) or variants.get('facing',{}).get(facing,{})
                state.update({k:orientation[k] for k in ('x','y') if k in orientation})
                if 'overlay' in variants:
                    return combine([(model(variants[k][0]['model']),0) for k in ('base','overlay')])
                return model(orientation.get('model',block))

        def environmental():
            if block=='alabaster_stairs_white' and meta in range(8):
                raw = data('blockstates/'+block)
                state.update(y=(0,180,90,270)[meta%4],uvlock=True)
                if meta&4:
                    state['x'] = 180
                return dict(parent='minecraft:block/stairs',textures={k:texture(v) for k,v in raw['defaults']['textures'].items()})
            if block=='laser_lens_colored' and meta in range(16):
                ref = data('blockstates/'+block)['variants']['color='+DYES[meta]]
                return variant(ref,tint=COLORS[meta])
            if meta!=0:
                return
            raw = data('blockstates/'+block)
            option = raw.get('defaults') or raw['variants']['normal']
            if option['model']=='cube_all':
                return dict(parent='minecraft:block/cube_all',textures=dict(all=texture(option['textures']['all'])))
            return variant(option)

        def torch():
            raw = data('blockstates/'+block)
            base = raw['defaults']
            body = variant(base)
            if block=='mega_torch' and meta==0:
                return body
            if block=='feral_flare_lantern' and meta in range(6):
                pin = raw['variants']['facing'][FACING[meta]]['submodel']['pin']
                mount = model(pin['model'],base['textures'])
                for part in mount['elements']:
                    tilt(part,pin.get('x',0)//90)
                return combine([(body,0),(mount,pin.get('y',0)//90)])

        def generators():
            if block=='generator' and meta in RENDERERS:
                return generator_model(Path(path),meta,assets,used)
            stem = GENERATORS.get(block,{}).get(meta)
            if not stem:
                return
            raw = data('blockstates/'+stem)['defaults']
            slots = {k:texture(v) for k,v in raw['textures'].items()}
            if raw['model']=='mekanism:basic_cube':
                return dict(parent='minecraft:block/cube_all',textures=slots)
            if raw['model']=='mekanism:fence_post':
                return dict(parent='minecraft:block/fence_post',textures=slots)
            if raw['model']=='mekanism:machine':
                return dict(parent='minecraft:block/cube_bottom_top',textures=dict(side=slots['sides'],
                    top=slots['up'],bottom=slots.get('down',slots['sides'])))

        def screen(mask):
            if block=='metal_fence':
                post,arm = 'fence/wrought_iron_post',f'fence/wrought_iron_side_{meta}_topbottom'
            elif block=='metal_lattice':
                post,arm = 'lattice/wrought_iron_lattice_center','lattice/wrought_iron_lattice_side'
            else:
                post,arm = 'lattice_iron_base','lattice_iron_bar'
            parts = [(model(post),0)]
            if block!='metal_fence':
                for low,high in ((0,7),(9,16)):
                    segment = model(arm)
                    tilt(segment['elements'][0],1 if low==0 else 3)
                    segment['elements'][0].update({'from':[7,low,7],'to':[9,high,9]})
                    parts.append((segment,0))
            parts.extend((model(arm),turn) for turn in range(4) if mask&(1<<turn))
            return combine(parts)

        def rustic():
            if block in ('table_oak','table_spruce','table_acacia','table_ironwood'):
                parts = data('blockstates/'+block)['multipart']
                return combine([(model(p['apply']['model']),p['apply'].get('y',0)//90) for p in parts])
            if block=='cabinet':
                state['y'] = (90,270,180,0)[meta&3]
                return model('cabinet')
            if block=='grape_leaves':
                state['y'] = 0 if meta&1 else 90
                parts = ['grape_leaves_1'] if meta&2 else ['grape_leaves_0','grape_stem_top']
                parts.extend(['grape_vine','rope_horizontal'])
                if meta&8:
                    parts.append('grapes')
                return combine([(model(p),0) for p in parts])
            if block in ('chain','chain_gold','stake_tied') and meta==0:
                return model(block)
            if block=='rope' and meta==1:
                state['y'] = 90
                return model('rope_horizontal')
            if block=='ironwood_doubleslab':
                return model('ironwood_slab_double')
            if block=='gargoyle':
                return variant(data('blockstates/'+block)['variants']['facing='+HORIZONTAL[meta]])
            if block=='lantern_wood':
                facing = ('up','east','west','south','north','up')[meta]
                return variant(data('blockstates/'+block)['variants']['facing'][facing])
            if block=='candle_lever':
                facing = ('up','east','west','south','north','up')[meta&7]
                return variant(data('blockstates/'+block)['variants']['facing='+facing+',powered=false'])

        for key,entry in rows.items():
            legacy = entry.get('legacy','')
            if entry.get('original') or not legacy.startswith(ns+':'):
                continue
            used = set()
            block,meta = legacy.split(':')[1],entry['variant']
            name = key.split(':')[1]
            ref = 'forge_unification:block/'+name
            state = dict(model=ref)
            variants = {'':state}
            if (block=='metal_fence' and meta in (0,3)) or (block in ('metal_lattice','iron_lattice') and meta==1):
                variants = {}
                for mask in range(16):
                    suffix = '_links_'+str(mask) if mask else ''
                    write(assets/'models/block'/(name+suffix+'.json'),screen(mask))
                    variants['links='+str(mask)] = dict(model=ref+suffix)
                traits[key]['surface'] = 'screen'
                entry.update(screen=True,family='joinery')
            else:
                if ns=='gardenstuff' and block=='bloomery_furnace':
                    body = variant(data('blockstates/'+block)['variants']['facing='+FACING[meta]+',lit=false'])
                elif ns=='gardenstuff':
                    continue
                else:
                    body = {'minecolonies':minecolonies,'environmentaltech':environmental,
                            'environmentalmaterials':environmental,'torchmaster':torch,
                            'mekanismgenerators':generators,'rustic':rustic}[ns]()
                if not body:
                    continue
                write(assets/'models/block'/(name+'.json'),body)
                if block in ('candle_lever','lantern_wood','feral_flare_lantern','mega_torch'):
                    traits[key]['light'] = entry['light'] = 15
                elif block=='lightning_rod_insulated':
                    traits[key]['light'] = entry['light'] = 0
                if (ns in ('minecolonies','torchmaster') or block in ('laser_lens_colored','laser_lens','lightning_rod_insulated')
                        or block=='generator' and meta in RENDERERS):
                    traits[key]['surface'] = entry['family'] = 'joinery'
            write(assets/'blockstates'/(name+'.json'),dict(variants=variants))
            entry.update(settlement=True,original=dict(archiveSha256=spec['sha256'],resources=sorted(used)))
