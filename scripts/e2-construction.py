# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Private Extra Trees, Structurize and Immersive Engineering construction surfaces."""
import hashlib
import io
import json
from pathlib import Path
import re
import runpy
import zipfile

from PIL import Image, ImageChops

# EnumETLog is shared by logs (four per registry ID) and planks (sixteen).
WOODS = ('apple fig butternut whitebeam rowan hemlock ash alder beech hawthorn banana yew '
         'cypress fir hazel hickory elm elder holly hornbeam cedar olive sweetgum locust '
         'pear maclura brazilwood logwood rosewood purpleheart iroko gingko eucalyptus box '
         'syzgium pinkivory eucalyptus2 eucalyptus3 cherry cinnamon').split()
VANILLA = {'blocks/log_oak':'minecraft:block/oak_log','blocks/log_oak_top':'minecraft:block/oak_log_top'}
# Static, single-block IE meshes. Do not instantiate a multiblock on each saved part.
MESH = {
    ('connector',0):'connector/connector_lv.obj',
    ('connector',4):'connector/connector_hv.obj',
    ('connector',5):'connector/relay_hv.obj',
    ('metal_decoration2',4):'lantern_inventory.obj',
    ('metal_decoration2',6):'toolbox.obj',
    ('metal_device1',9):'metal_device/floodlight.obj.ie',
}


def mesh(name, read, texture):
    """Convert rectangular OBJ quads to one-sided vanilla model planes with original UVs."""
    obj = read('models/block/'+name).decode().splitlines()
    materials,slots,points,uvs,elements = {},{},[],[],[]
    for line in obj:
        parts = line.split()
        if not parts:
            continue
        op,*args = parts
        if op=='mtllib':
            file = (Path(name).parent/args[0]).as_posix()
            for row in read('models/block/'+file).decode().splitlines():
                if row.startswith('newmtl '):
                    material = row.split()[1]
                elif row.startswith('map_Ka '):
                    materials[material] = row.split()[1]
        elif op=='usemtl':
            slot = args[0]
            slots[slot] = texture(materials[slot])
        elif op=='v':
            offset = (8,10,8) if name.endswith('floodlight.obj.ie') else (0,0,0)
            points.append([round(float(i)*16+delta,4) for i,delta in zip(args,offset)])
        elif op=='vt':
            u,v = map(float,args[:2])
            uvs.append([round(u*16,4),round((1-v)*16,4)])
        elif op=='f' and len(args)==4:
            indices = [tuple(map(int,p.split('/')[:2])) for p in args]
            vertices = [points[p-1] for p,_ in indices]
            low,high = ([fn(axis) for axis in zip(*vertices)] for fn in (min,max))
            flat = [i for i in range(3) if low[i]==high[i]]
            if len(flat)!=1:
                continue
            axis = flat[0]
            # Face winding selects the outward direction. Local U, V axes follow BlockFaceUV.
            a,b,c = vertices[:3]
            i,j = (axis+1)%3,(axis+2)%3
            positive = (b[i]-a[i])*(c[j]-a[j]) > (b[j]-a[j])*(c[i]-a[i])
            side = (('west','east'),('down','up'),('north','south'))[axis][positive]
            u,v = ((2,1),(0,2),(0,1))[axis]
            flip_u,flip_v = side in ('east','north'),side!='up'
            corners = {(bool(p[u]==high[u])^flip_u,bool(p[v]==high[v])^flip_v):uvs[t-1]
                       for p,(_,t) in zip(vertices,indices)}
            if len(corners)!=4:
                continue
            tl,tr,br,bl = [corners[k] for k in ((0,0),(1,0),(1,1),(0,1))]
            if abs(tl[0]-tr[0]) < abs(tl[0]-bl[0]):
                face = dict(texture='#'+slot,uv=tr+bl,rotation=90)
            else:
                face = dict(texture='#'+slot,uv=tl+br)
            elements.append({'from':low,'to':high,'faces':{side:face}})
    if not elements:
        raise ValueError('No planar IE faces in '+name)
    slots['particle'] = next(iter(slots.values()))
    return dict(textures=slots,elements=elements)


def purpleheart(rows,traits,assets,write,spec,read):
    targets = {k:v for k,v in rows.items() if v.get('legacy')=='extratrees:doors.purpleheart' and not v.get('original')}
    if not targets:
        return
    # BlockETDoor tints the neutral sheets with ExtraTreePlanks.Purpleheart.
    sheets = io.BytesIO()
    with zipfile.ZipFile(sheets,'w') as output:
        for half in ('lower','upper'):
            raw = read('textures/blocks/door.standard.'+half+'.png')
            image = Image.open(io.BytesIO(raw)).convert('RGBA')
            tint = Image.new('RGBA',image.size,'#5b1c2f')
            buf = io.BytesIO()
            ImageChops.multiply(image,tint).save(buf,format='PNG')
            output.writestr('assets/extratrees/textures/blocks/purpleheart_'+half+'.png',buf.getvalue())
    rule = dict(blocks={'doors.purpleheart':'purpleheart'},movement='door',split=True)
    doors = runpy.run_path(str(Path(__file__).with_name('e2-doors.py')))
    doors['adapt'](sheets,targets,traits,assets,write,dict(spec,rules=[rule]))
    for entry in targets.values():
        entry['construction'] = True


def adapt(path, rows, traits, assets, write, spec):
    ns = spec['namespace']
    with zipfile.ZipFile(path) as archive:
        def read(file,domain=ns):
            if not re.fullmatch(r'[a-zA-Z0-9_./-]+',file) or '..' in file or file.startswith('/'):
                raise ValueError('Invalid construction resource')
            info = archive.getinfo('assets/'+domain+'/'+file)
            if info.file_size > 1024*1024:
                raise ValueError('Oversize construction resource')
            used.add(domain+':'+file)
            return archive.read(info)

        def data(stem):
            return json.loads(read(stem+'.json'))

        def texture(ref):
            if ref in VANILLA:
                return VANILLA[ref]
            if ':' in ref and not ref.startswith(ns+':'):
                raise ValueError('Unexpected texture '+ref)
            raw = read('textures/'+ref.removeprefix(ns+':')+'.png')
            return store(raw)

        def store(raw):
            name = 'source_'+hashlib.sha256(raw).hexdigest()
            (assets/'textures/block'/(name+'.png')).write_bytes(raw)
            return 'forge_unification:block/'+name

        def source(ref):
            model = data('models/block/'+ref.removeprefix(ns+':'))
            slots = {k:texture(v) for k,v in model['textures'].items()}
            if model.get('elements'):
                return dict(elements=model['elements'],textures=slots)
            # Timber frames specify six independent slots despite inheriting cube_all.
            return dict(parent='minecraft:block/cube',textures=slots)

        def stairs(slots):
            state['y'] = (0,180,90,270)[meta&3]
            if meta&4:
                state['x'] = 180
            state['uvlock'] = True
            return dict(parent='minecraft:block/stairs',textures=slots)

        def trees():
            if block=='shrub_log':
                return source('shrub_trunk')
            if block=='hops' and meta in range(9):
                selector = 'age='+str(meta&7)+',half='+('up' if meta&8 else 'down')
                ref = data('blockstates/hops')['variants'][selector]['textures']['crop']
                return dict(parent='minecraft:block/crop',textures=dict(crop=texture(ref)))
            if block=='machine' and meta in (4,5,6):
                slot = data('blockstates/machine')['variants']['machine_type'][str(meta)]
                tex = texture(slot['textures']['texture'])
                model = json.loads(read('models/block/machine.json','binniecore'))
                return dict(elements=model['elements'],textures=dict(texture=tex,particle=tex))
            if block=='stairs.purpleheart' and meta in range(8):
                return stairs(dict.fromkeys(('bottom','side','top'),texture('blocks/planks/purpleheart')))
            match = re.fullmatch(r'(logs|planks)\.(\d+)',block)
            if match and meta in range(16):
                group = 4 if match[1]=='logs' else 16
                index = group*int(match[2])+meta%group
                if index>=len(WOODS):
                    return
                wood = WOODS[index]
                if group==16:
                    return dict(parent='minecraft:block/cube_all',textures=dict(all=texture('blocks/planks/'+wood)))
                side = texture('blocks/logs/'+wood+'_bark')
                end = side if meta>=12 else texture('blocks/logs/'+wood+'_trunk')
                if meta//4 in (1,2):
                    state.update(x=90,y=90 if meta//4==1 else 0)
                return dict(parent='minecraft:block/cube_column',textures=dict(side=side,end=end))

        def roof():
            # The target's stair topology and all its rotations already exist. Use
            # the original opaque clay and bake the underside support over clay so
            # unused transparent space in the old UV atlas cannot open roof holes.
            variant = data('blockstates/'+block)['variants']['facing=south,half=bottom,shape=straight']
            model = data('models/block/'+variant['model'].removeprefix(ns+':'))
            slots = model['textures']
            clay = texture(slots['0'])
            def image(slot):
                file = slots[slot].removeprefix(ns+':')
                return Image.open(io.BytesIO(read('textures/'+file+'.png'))).convert('RGBA')
            buf = io.BytesIO()
            Image.alpha_composite(image('0'),image('4')).save(buf,format='PNG')
            support = store(buf.getvalue())
            for suffix in ('','_inner','_outer'):
                file = assets/'models/block'/(name+suffix+'.json')
                body = json.loads(file.read_text())
                body['textures'] = dict(all=clay,particle=clay,support=support)
                for part in body['elements']:
                    for side,face in part['faces'].items():
                        face['texture'] = '#support' if side=='down' else '#all'
                write(file,body)

        def building():
            if block=='blockshingleslab' and meta==0:
                variant = data('blockstates/'+block)['variants']['variant']['top']
                return source(variant['model'])
            if re.fullmatch('blocktimberframe_oak_[a-z]+',block) and meta in (0,4,8):
                variants = data('blockstates/'+block)
                state.update(variants['variants']['axis'][{0:'y',4:'x',8:'z'}[meta]])
                return source(variants['defaults']['model'])

        def engineering():
            if (block,meta) in MESH:
                return mesh(MESH[block,meta],read,texture)
            if block=='fake_light' and meta==0:
                # TileEntityFakeLight illuminates air, without a visible model.
                return dict(parent='minecraft:block/block',textures=dict(particle='minecraft:block/glass'))
            if block=='hemp' and meta in range(6):
                part = 'top0' if meta==5 else 'bottom'+str(meta)
                slot = data('blockstates/hemp')['variants']['type'][part]
                return dict(parent='minecraft:block/crop',textures=dict(crop=texture(slot['textures']['crop'])))
            if block=='treated_wood' and meta in range(3):
                part = ('horizontal','vertical','packaged')[meta]
                return dict(parent='minecraft:block/cube_all',textures=dict(all=texture('blocks/treated_wood_'+part)))
            if block=='wooden_device0' and meta==0:
                return dict(parent='minecraft:block/cube_all',textures=dict(all=texture('blocks/wooden_device_crate')))
            if block=='steel_scaffolding_stairs1' and meta in range(8):
                slots = data('blockstates/'+block)['defaults']['textures']
                return stairs({k:texture(v) for k,v in slots.items()})
            if block in ('wooden_decoration','metal_decoration1'):
                wood = block=='wooden_decoration'
                if meta==(0 if wood else 4):
                    post = texture('blocks/treated_wood_horizontal' if wood else 'blocks/storage_aluminum')
                    return dict(parent='minecraft:block/fence_post',textures=dict(texture=post))
                if meta==1:
                    stem = 'blocks/'+('wooden_decoration_scaffolding' if wood else 'metal_decoration1_steel_scaffolding')
                    top = texture(stem+'_top')
                    side = texture(stem)
                    return dict(elements=data('models/block/ie_scaffolding')['elements'],
                                textures=dict(side=side,particle=side,top=top,bottom=top))

        used = set()
        if ns=='extratrees':
            purpleheart(rows,traits,assets,write,spec,read)
        devices = runpy.run_path(str(Path(__file__).with_name('e2-device-parts.py'))) if ns=='immersiveengineering' else None
        resolve = {'structurize':building,'extratrees':trees,'immersiveengineering':engineering}[ns]
        for key,entry in rows.items():
            legacy = entry.get('legacy','')
            if not legacy and ns=='structurize' and entry.get('family')=='shingle':
                sources = {key.split('@')[0] for key in entry['placements']}
                if len(sources)==1:
                    legacy = sources.pop()
            if not legacy.startswith(ns+':') or entry.get('original'):
                continue
            used = set()
            block,meta = legacy.split(':')[1],entry['variant']
            name = key.split(':')[1]
            if ns=='structurize' and re.fullmatch(r'blockshingle_(oak|spruce|acacia)',block):
                roof()
                entry.update(construction=True,original=dict(archiveSha256=spec['sha256'],resources=sorted(used)))
                continue
            if devices and (device := devices['DEVICES'].get((block,meta))):
                if 'assets/'+ns+'/models/block/'+device[1]+'.obj.ie' not in archive.namelist():
                    continue
                devices['emit'](device,name,read,texture,assets,write)
                traits[key]['surface'] = device[0]
                entry.update(construction=True,partStates=device[2],family='joinery',
                             original=dict(archiveSha256=spec['sha256'],resources=sorted(used)))
                continue
            state = dict(model='forge_unification:block/'+name)
            body = resolve()
            if not body:
                continue
            write(assets/'models/block'/(name+'.json'),body)
            write(assets/'blockstates'/(name+'.json'),dict(variants={'':state}))
            if (block,meta) in MESH or block in ('shrub_log','metal_decoration1','wooden_decoration'):
                traits[key]['surface'] = entry['family'] = 'joinery'
            if block=='fake_light':
                traits[key]['surface'] = entry['family'] = 'fixture_light'
                traits[key]['light'] = entry['light'] = 15
            elif block=='metal_decoration2' and meta==4:
                traits[key]['light'] = entry['light'] = 14
            entry.update(construction=True,original=dict(archiveSha256=spec['sha256'],resources=sorted(used)))
