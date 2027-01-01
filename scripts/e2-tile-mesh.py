# Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Idle tile renderers from the pinned E2 client. No legacy code runs."""
import hashlib
import io
import json
import math
from pathlib import Path
import runpy
import zipfile

from PIL import Image

quads = runpy.run_path(str(Path(__file__).with_name('e2-device-parts.py')))['quads']
YAW = {2: 0, 3: 180, 4: 270, 5: 90}


def box(slot, origin, size, offset, transform, hidden=()):
    """ModelBox face order and pixel UVs on a 64-wide atlas."""
    x, y, z = origin
    w, h, d = size
    u, v = offset
    points = [transform(x+i*w, y+j*h, z+k*d)
              for k in (0, 1) for j in (0, 1) for i in ((0, 1) if not j else (1, 0))]
    faces = [
        ((5,1,2,6), d+w,d,d,h), ((0,4,7,3), 0,d,d,h),
        ((5,4,0,1), d,0,w,d), ((2,3,7,6), d+w,d,w,-d),
        ((1,0,3,2), d,d,w,h), ((4,5,6,7), 2*d+w,d,w,h),
    ]
    for index,(corners,a,b,width,height) in enumerate(faces):
        if index in hidden:
            continue
        uv = [(1,0),(0,0),(0,1),(1,1)]
        poly = [tuple(n/16 for n in points[i])+((u+a+du*width)/64,(v+b+dv*height)/64)
                for i,(du,dv) in zip(corners,uv)]
        yield from quads(slot,poly)


def forestry(kind):
    if kind in ('bee_chest','tree_chest'):
        def chest(x,y,z):
            return x,16-y,16-z
        stem = 'apiaristchest' if kind=='bee_chest' else 'arbchest'
        parts = [((1,6,1),(14,10,14),(0,19)), ((1,1,1),(14,5,14),(0,0)),
                 ((7,4,15),(2,4,1),(0,0))]
        return {'body':stem}, [q for pos,size,uv in parts for q in box('body',pos,size,uv,chest)]
    if kind=='escritoire':
        def desk(x,y,z):
            return x+8,14-y,8-z
        def slope(x,y,z):
            angle = math.radians(5)
            return desk(x,y*math.cos(angle)-z*math.sin(angle),z*math.cos(angle)+y*math.sin(angle))
        faces = list(box('body',(-8,3,-7.8),(16,2,15),(0,0),slope))
        faces.extend(box('body',(-7.5,-2,4.5),(15,5,3),(0,18),desk))
        for x in (-7,5):
            for z in (-7,5):
                faces.extend(box('body',(x,4,z),(2,6,2),(38,18),desk))
                faces.extend(box('body',(x+.5,10,z+.5),(1,4,1),(0,26),desk))
        return {'body':kind},faces
    # RenderMachine rotates ModelRenderer around the block centre. The plate
    # textures have transparent windows. Recess the tank ends by 1/32 pixel
    # so the glass remains visible without fighting the opaque frame.
    def machine(x,y,z):
        return z+8,x+8,y+8
    def tank(x,y,z):
        return machine(x,y*(1-1/256),z)
    faces = []
    for y in (-8,4):
        faces.extend(box('body',(-8,y,-8),(16,4,16),(0,0),machine))
    textures = {'body':kind+'_base'}
    for slot,z,inside in [('resource',-6,5),('product',0,4)]:
        textures[slot] = kind+'_tank_'+slot+'_empty'
        faces.extend(box(slot,(-6,-8,z),(12,16,6),(0,0),tank,(inside,)))
    return textures,faces


def sawbench(data):
    for face in data['faces']:
        slot = ('wood','metal')[face['texture']]
        for tri in face['triangles']:
            poly = [face['vertices'][i] for i in tri]
            yield from quads(slot,[tuple(c+.5 for c in v[:3])+tuple(v[6:8]) for v in poly])


def adapt(path, rows, traits, assets, write, spec):
    ns = spec['namespace']
    with zipfile.ZipFile(path) as jar:
        def read(name):
            entry = jar.getinfo('assets/'+ns+'/'+name)
            if entry.file_size > 2<<20:
                raise ValueError('Oversized tile resource')
            return jar.read(entry)

        def texture(stem):
            raw = read('textures/blocks/'+stem+'.png')
            with Image.open(io.BytesIO(raw)) as image:
                if image.format!='PNG' or max(image.size)>512:
                    raise ValueError('Invalid tile texture')
                image.verify()
            if ns=='forestry':
                # Keep source pixels and coordinates intact on a square atlas.
                with Image.open(io.BytesIO(raw)) as image:
                    if image.size not in ((64,32),(64,64)):
                        raise ValueError('Unexpected Forestry atlas dimensions')
                    if image.height==32:
                        padded = Image.new('RGBA',(64,64))
                        padded.paste(image,(0,0))
                        buf = io.BytesIO()
                        padded.save(buf,format='PNG')
                        raw = buf.getvalue()
            token = 'source_'+hashlib.sha256(raw).hexdigest()
            (assets/'textures/block'/(token+'.png')).write_bytes(raw)
            return 'forge_unification:block/'+token

        for key,row in rows.items():
            if row.get('original') or not row.get('legacy','').startswith(ns+':'):
                continue
            kind = row['legacy'].split(':')[1]
            meta = row['variant']
            yaw = 0
            if ns=='forestry' and kind in ('bee_chest','tree_chest','escritoire','centrifuge','squeezer','fermenter') and meta in YAW:
                slots,faces = forestry(kind)
                # The escritoire shelf is at the back, opposite the chest latch.
                yaw = (YAW[meta]+(180 if kind=='escritoire' else 0))%360
            elif ns=='architecturecraft' and kind=='sawbench' and meta in range(4):
                slots = {'wood':'sawbench-wood','metal':'sawbench-metal'}
                faces = list(sawbench(json.loads(read('models/block/sawbench.objson'))))
                yaw = meta*90
            elif ns=='betterquesting' and kind=='submit_station' and meta==0:
                slots = {'side':'submit_station_side','top':'submit_station_top'}
                faces = None
            else:
                continue
            textures = {slot:texture(stem) for slot,stem in slots.items()}
            body = dict(textures=textures)
            if faces is None:
                body['parent']='minecraft:block/cube_column'
                textures['end']=textures.pop('top')
            else:
                if not faces:
                    raise ValueError('Empty tile mesh')
                textures['particle']=next(iter(textures.values()))
                body['minosoft:quads']=faces
            target = key.split(':')[1]
            write(assets/'models/block'/(target+'.json'),body)
            variant = dict(model='forge_unification:block/'+target,y=yaw)
            write(assets/'blockstates'/(target+'.json'),dict(variants={'':variant}))
            row.update(tile_mesh=True,original=dict(archiveSha256=spec['sha256'],pose='idle',
                                                   textures=sorted(slots.values())))
