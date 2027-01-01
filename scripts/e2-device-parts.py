# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Split private IE meshes between saved cells and preserve original UVs on cut edges."""
from collections import defaultdict
from math import sqrt
from pathlib import Path

WHEEL = [(0,0)]+[(x,y) for x in range(-2,3) for y in range(-2,3)
                 if (x or y) and abs(x)+abs(y)<4]
DEVICES = {
    ('wooden_device1',0): ('watermill','wooden_device/watermill',21),
    ('wooden_device1',3): ('woodenpost','wooden_device/wooden_post',8),
    ('metal_device1',13): ('belljar','metal_device/belljar',12),
    ('metal_device1',6): ('fluidpipe','metal_device/fluid_pipe',64),
}
SIZES = {kind:count for kind,_,count in DEVICES.values()}


def saved(tag):
    if tag.get('id')=='embers:tile_entity_item_pipe':
        # EnumPipeConnection PIPE, BLOCK and LEVER expose arms. Forced and
        # neighbor disconnects remain closed. Never copy in-flight items.
        links = [int(tag[side]) for side in ('down','up','north','south','west','east')]
        if any(n not in range(6) for n in links):
            raise ValueError('Invalid Embers connection')
        return sum(1<<i for i,n in enumerate(links) if n in (1,2,3)),'itempipe'
    kind = str(tag.get('id','')).removeprefix('immersiveengineering:')
    if kind not in SIZES or tag.get('id')!='immersiveengineering:'+kind:
        return
    if kind=='watermill':
        # The archived wheels are all on the XY plane. Do not turn perpendicular
        # assemblies into overlapping north-facing rotors.
        if int(tag['facing']) not in (2,3):
            raise ValueError('Unsupported wheel plane')
        part = WHEEL.index(tuple(map(int,tag['offset'])))
    elif kind=='belljar':
        segment = int(tag['dummy'])
        if segment not in range(3):
            raise ValueError('Invalid cloche segment')
        part = segment + 3*(2,5,3,4).index(int(tag['facing']))
    elif kind=='fluidpipe':
        part = int(tag['connections'])
        for side,config in enumerate(tag['sideConfig']):
            if int(config)<0:
                part &= ~(1<<side)
    else:
        part = int(tag['dummy'])
        if kind=='woodenpost' and part>=4:
            # Arm IDs are 3 + the horizontal Direction index.
            if part<5:
                raise ValueError('Invalid wooden post arm')
            part -= 1
    if part not in range(SIZES[kind]):
        raise ValueError('Invalid IE part')
    return part,kind


def clip(vertices, axis, plane, sign):
    """Sutherland-Hodgman clip in block coordinates, interpolating texture coordinates too."""
    out = []
    for a,b in zip(vertices[-1:]+vertices,vertices):
        da,db = sign*(a[axis]-plane),sign*(b[axis]-plane)
        if da*db<0:
            t = da/(da-db)
            out.append(tuple(x+t*(y-x) for x,y in zip(a,b)))
        if db>=0:
            out.append(b)
    return out


def slice_cell(vertices, axis, index, edge):
    # Keep the complete outer rim even where it overhangs its occupied cell.
    # Assign a face exactly on a boundary to only one of the adjacent cells.
    if index>-edge:
        vertices = clip(vertices,axis,index,1)
    if index<edge:
        if all(v[axis]==index+1 for v in vertices):
            return []
        vertices = clip(vertices,axis,index+1,-1)
    return vertices


def groups(stem,read,texture):
    parent = Path('models/block')/stem
    slots,materials,points,uvs,faces = {},{},[],[],defaultdict(list)
    for line in read(str(parent)+'.obj.ie').decode().splitlines():
        if not line.strip():
            continue
        op,*args = line.split()
        if op=='mtllib':
            for row in read(str(parent.parent/args[0])).decode().splitlines():
                if row.startswith('newmtl '):
                    name = row.split()[1]
                elif row.startswith('map_Ka '):
                    materials[name] = row.split()[1]
        elif op=='usemtl':
            slot = args[0]
            if slot not in slots:
                slots[slot] = texture(materials[slot])
        elif op=='o':
            group = args[0]
        elif op=='v':
            points.append(tuple(map(float,args[:3])))
        elif op=='vt':
            u,v = map(float,args[:2])
            uvs.append((u,1-v))
        elif op=='f':
            vertices = []
            for corner in args:
                p,t = map(int,corner.split('/')[:2])
                if p<=0 or t<=0:
                    raise ValueError('Expected absolute OBJ indices')
                vertices.append(points[p-1]+uvs[t-1])
            if len(vertices)!=4:
                raise ValueError('Expected rectangular IE source')
            faces[group].append((slot,vertices))
    slots['particle'] = next(iter(slots.values()))
    return slots,faces


def polygons(kind,part,faces):
    if kind=='watermill':
        x,y = WHEEL[part]
        for slot,v in faces['watermill']:
            v = slice_cell(slice_cell(v,0,x,2),1,y,1 if abs(x)==2 else 2)
            yield slot,[(a-x,b-y,*rest) for a,b,*rest in v]
    elif kind=='belljar' or kind=='woodenpost' and part<4:
        for group in (('base','glass') if kind=='belljar' else ('base',)):
            for slot,v in faces[group]:
                v = slice_cell(v,1,part,2 if kind=='belljar' else 3)
                yield slot,[(x,y-part,*rest) for x,y,*rest in v]
    elif kind=='woodenpost':
        # The OBJ arm names refer to the attachment side, opposite the offset.
        side,dx,dz = [('south',0,-1),('north',0,1),('east',-1,0),('west',1,0)][part-4]
        for slot,v in faces['arm_'+side+'_up']:
            yield slot,[(x-dx,y-3,z-dz,u,w) for x,y,z,u,w in v]
    else:
        # Use only the two short sections of each axis that reach connected faces.
        for slot,v in faces['center']:
            side = next((i for i,axis in enumerate((1,1,2,2,0,0))
                         if all(abs(p[axis]-(.75 if i%2 else .25))<1e-5 for p in v)),None)
            if side is None or not part & (1<<side):
                yield slot,v
        for i,axis in enumerate((1,1,2,2,0,0)):
            if not part & (1<<i):
                continue
            letter = 'xyz'[axis]
            yield from faces['con_'+letter+('Max' if i%2 else 'Min')]
            for slot,v in faces['pipe_'+letter]:
                if max(p[axis] for p in v)-min(p[axis] for p in v)>.5:
                    yield slot,clip(v,axis,.75 if i%2 else .25,1 if i%2 else -1)


def quads(slot,poly):
    if len(poly)<3:
        return
    # Clipping can introduce collinear points. Use the polygon normal, not
    # just the first three corners. The native format stores normalized UVs.
    normal = [sum((a[(i+1)%3]-b[(i+1)%3])*(a[(i+2)%3]+b[(i+2)%3])
                  for a,b in zip(poly,poly[1:]+poly[:1])) for i in range(3)]
    length = sqrt(sum(x*x for x in normal))
    if length<1e-9:
        return
    normal = [round(x/length,7) for x in normal]
    axis = max(range(3),key=lambda i:abs(normal[i]))
    direction = [('west','east'),('down','up'),('north','south')][axis][normal[axis]>0]
    vertices = [[round(n,7) for n in p]+normal for p in poly]
    for i in range(1,len(vertices)-1,2):
        corners = [vertices[0],vertices[i],vertices[i+1],vertices[min(i+2,len(vertices)-1)]]
        # Minosoft's native quad order is the reverse of the outward OBJ
        # winding (NeoForgeObjGeometry). Keep UVs paired and normals outward.
        yield dict(texture='#'+slot,direction=direction,vertices=corners[::-1])


def emit(device, target, read, texture, assets, write):
    kind,stem,count = device
    slots,faces = groups(stem,read,texture)
    variants = {}
    for part in range(count):
        data = [q for slot,v in polygons(kind,part%3 if kind=='belljar' else part,faces) for q in quads(slot,v)]
        if not 0<len(data)<=4096:
            raise ValueError(f'Invalid geometry for {kind} part {part}')
        name = target+(f'_part_{part}' if part else '')
        body = {'textures':slots,'minosoft:quads':data}
        write(assets/'models/block'/(name+'.json'),body)
        variants['part='+str(part)] = dict(model='forge_unification:block/'+name)
        if kind=='belljar':
            variants['part='+str(part)]['y'] = 90*(part//3)
    write(assets/'blockstates'/(target+'.json'),dict(variants=variants))
