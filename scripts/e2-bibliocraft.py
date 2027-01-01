# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Convert the pinned BiblioCraft shelf and bookcase OBJ groups into block model cuboids."""
from collections import defaultdict
import hashlib
import io
import runpy
from pathlib import Path
import zipfile

from PIL import Image

WOODS = ('oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak')
# OBJ outward normal -> Minecraft face, axes towards the right and bottom of its UV rectangle.
# The OBJ front is +X. Existing turn variants expect a +Z front.
FACES = {
    (1, 0, 0): ('south', 1, -2), (-1, 0, 0): ('north', -1, -2),
    (0, 0, 1): ('west', 3, -2), (0, 0, -1): ('east', -3, -2),
    (0, 1, 0): ('up', 1, 3), (0, -1, 0): ('down', 1, -3),
}


def book_faces(faces):
    result = {}
    for normal, corners in faces.items():
        side, right, down = FACES[normal]
        def project(point, axis):
            return point[abs(axis)-1] * (1 if axis > 0 else -1)
        uv = {(project(point, right), project(point, down)): tex for point, tex in corners.items()}
        if len(uv) != 4 or len(set(uv.values())) != 4:
            raise ValueError('Expected rectangular book face')
        u, v = uv[min(uv)]
        U, V = uv[max(uv)]
        if u == U or v == V or not all(0 <= k <= 16 for k in (u, v, U, V)):
            raise ValueError('Unsupported book atlas bounds')
        result[side] = dict(texture='#books', uv=[u, v, U, V])
    if len(result) != 6:
        raise ValueError('Incomplete book')
    return result


def decode(data, kind):
    # Both shipped meshes store eight consecutive vertices per cuboid. The 16 books
    # have individually mapped triangle pairs. The wooden boards use vanilla planks.
    points, coords, normals = [], [], []
    groups, faces = {}, defaultdict(lambda: defaultdict(dict))
    for line in data.decode('ascii').splitlines():
        fields = line.split()
        if not fields:
            continue
        op, *values = fields
        if op == 'o':
            name, = values
            if name in groups:
                raise ValueError('Duplicate shelf group')
            groups[name] = []
        elif op == 'v':
            x, y, z = map(float, values)
            # Snap the exporter epsilon to the 1/64-block construction grid.
            point = tuple(round(k*64)/4 for k in (1-z, y, x))
            points.append(point)
            groups[name].append(point)
        elif op == 'vt':
            u, v = map(float, values)
            coords.append((round(u*128)/8, round((1-v)*128)/8))
        elif op == 'vn':
            normals.append(tuple(map(float, values)))
        elif op == 'f' and name.startswith('book') and name != 'bookcase':
            for ref in values:
                p, t, n = map(int, ref.split('/'))
                faces[name][normals[n-1]][points[p-1]] = coords[t-1]
    expected = {'bookcase': 48, **{'book'+str(i): 8 for i in range(1, 17)}} if kind == 'bookcase' else {
        'shelf_top': 8, 'shelf_bottom': 24}
    if {k: len(v) for k, v in groups.items()} != expected:
        raise ValueError('Unexpected BiblioCraft mesh layout')
    wood, books = [], []
    for group, vertices in groups.items():
        for offset in range(0, len(vertices), 8):
            axes = [sorted(set(axis)) for axis in zip(*vertices[offset:offset+8])]
            if any(len(axis) != 2 or not 0 <= axis[0] < axis[1] <= 16 for axis in axes):
                raise ValueError('Invalid shelf cuboid')
            low, high = map(list, zip(*axes))
            book = group.startswith('book') and group != 'bookcase'
            sides = book_faces(faces[group]) if book else {side: dict(texture='#wood') for side, _, _ in FACES.values()}
            (books if book else wood).append({'from': low, 'to': high, 'faces': sides})
    return wood, books


# Non-cuboid furniture is kept as native triangles in the Minosoft model.
# ModelSeatBack1..5 choose overlapping subsets of the same OBJ.
BACKS = ('','backSupport backCloth','backWood2 backCloth2','backWood2 backCloth2 backWood2Top',
         'backsupport2 backCloth003','backWood2 backCloth2 fancyBackWood')
DYNAMIC = {'seat':24,'table':17,'case':12,'lanterniron':12,'lampiron':12,'lampgold':12}
STATIC = {'label','dinnerplate','toolrack','discrack'}


def saved(tag):
    # BiblioCraft saved its tile IDs in the default namespace, including angle.
    kind = {'minecraft:seat':'seat','minecraft:table':'table','minecraft:case':'case',
            'minecraft:bibliolight':'light'}.get(str(tag.get('id','')))
    if not kind or 'angle' not in tag:
        return
    turn = int(tag['angle'])
    if turn not in range(4):
        raise ValueError('Invalid furniture turn')
    if kind=='table':
        part = 0 if int(tag['monoleg']) else 1+sum(1<<i for i in range(4) if int(tag['leg'+str(i+1)]))
    else:
        style = int(tag['hasBack' if kind=='seat' else 'position'])
        if style not in range(6 if kind=='seat' else 3):
            raise ValueError('Invalid furniture style')
        part = style*4+turn
    return part,'biblio_'+kind


def selected(kind,style):
    if kind=='seat':
        return set(('stool seat leg1 leg2 leg3 leg4 brace1 brace2 brace3 brace4 '+BACKS[style]).split())
    if kind=='table':
        mask = 15 if style==0 else style-1
        groups = {'monoleg'} if not style else {f'leg0{i+1}' for i in range(4) if mask&(1<<i)}
        return groups|{('tableBevel' if mask&(1<<i) else 'tableSquare')+f'0{i+1}' for i in range(4)}
    if kind=='case':
        return {'case_bottom','case_inside','case_lid_glass','case_lid_latch','case_lid_wood'}
    if kind=='lanterniron':
        return {'glass','candle','lamp'}|[{'wallPlate'},set(),{'topPlate','lampHanger'}][style]
    if kind in ('lampiron','lampgold'):
        return [{'wallPlate','lampTopWall'},{'baseFloor','lampTopFloor'},{'ceilingPlate','lampTopCeiling'}][style]


def furniture_mesh(data,kind,emit):
    points,coords,groups = [],[],defaultdict(list)
    for line in data.decode().splitlines():
        if not line.strip():
            continue
        op,*fields = line.split()
        if op=='o':
            group, = fields
        elif op=='usemtl':
            slot, = fields
        elif op=='v':
            x,y,z = map(float,fields)
            # Two export origins. Rotate the furniture front to +Z before applying turn.
            points.append((1-z,y,x) if kind in ('case','toolrack') else (1+z,y,-x))
        elif op=='vt':
            u,v = map(float,fields)
            coords.append((u,1-v))
        elif op=='f':
            vertices = []
            for ref in fields:
                i,j = map(int,ref.split('/')[:2])
                if i<=0 or j<=0:
                    raise ValueError('Invalid furniture vertex')
                vertices.append(points[i-1]+coords[j-1])
            if len(vertices) not in (3,4):
                raise ValueError('Unknown furniture polygon')
            groups[group].append((slot,vertices))
    layouts = {}
    for style in range(17 if kind=='table' else DYNAMIC.get(kind,4)//4):
        result = []
        for key in sorted(selected(kind,style) or groups):
            if key not in groups:
                raise ValueError('Missing BiblioCraft component '+key)
            for slot,poly in groups[key]:
                if kind=='case' and style:
                    poly = [(x,z,1-y,u,v) if style==1 else (x,1-z,y,u,v) for x,y,z,u,v in poly]
                result.extend(emit(slot,poly))
        if not result:
            raise ValueError('Empty furniture mesh')
        layouts[style] = result
    return layouts


def adapt(path, rows, traits, assets, write, spec):
    models = {}
    with zipfile.ZipFile(path) as jar:
        def read(name):
            info = jar.getinfo('assets/bibliocraft/'+name)
            if info.file_size > 256*1024:
                raise ValueError('Oversized BiblioCraft asset')
            return jar.read(info)
        for key, entry in rows.items():
            kind = entry.get('legacy', '').removeprefix('bibliocraft:')
            meta = entry['variant']
            if kind in STATIC or kind in DYNAMIC:
                if meta not in range(len(WOODS)) or entry.get('original'):
                    continue
                source = 'models/block/'+kind.removesuffix('iron').removesuffix('gold')+'.obj'
                if 'assets/bibliocraft/'+source not in jar.namelist():
                    continue
                if kind not in models:
                    emit = runpy.run_path(str(Path(__file__).with_name('e2-device-parts.py')))['quads']
                    models[kind] = furniture_mesh(read(source),kind,emit)
                target = key.split(':')[1]
                wood = 'minecraft:block/'+WOODS[meta]+'_planks'
                slots = dict(wood=wood,backwood=wood,Default=wood,seatcolor='minecraft:block/white_wool',
                             glass='minecraft:block/glass',inside='minecraft:block/white_wool',
                             nubs='minecraft:block/iron_block',latch='minecraft:block/iron_block')
                sources = {'lanterniron':{'lantern':'lantern_iron','candle':'lanterncandle0'},
                           'lampiron':{'lamp':'lamp_iron','lamplight':'lamplight0'},
                           'lampgold':{'lamp':'lamp','lamplight':'lamplight0'},
                           'dinnerplate':{'plate':'dinnerplate'},'discrack':{'Default':'discrack'}}
                for slot,stem in sources.get(kind,{}).items():
                    raw = read('textures/models/'+stem+'.png')
                    with Image.open(io.BytesIO(raw)) as img:
                        img.verify()
                    token = 'source_'+hashlib.sha256(raw).hexdigest()
                    (assets/'textures/block'/(token+'.png')).write_bytes(raw)
                    slots[slot] = 'forge_unification:block/'+token
                variants = {}
                for part in range(DYNAMIC.get(kind,1)):
                    name = target+(f'_part_{part}' if part else '')
                    faces = models[kind][part if kind=='table' else part//4]
                    textures = {ref:slots[ref] for ref in sorted({q['texture'][1:] for q in faces})}
                    textures['particle'] = next(iter(textures.values()))
                    write(assets/'models/block'/(name+'.json'),{'textures':textures,'minosoft:quads':faces})
                    variants['part='+str(part)] = dict(model='forge_unification:block/'+name,y=0 if kind=='table' else (part%4+1)*90%360)
                if kind in DYNAMIC:
                    traits[key]['surface'] = 'biblio_'+('light' if kind in ('lampiron','lanterniron','lampgold') else kind)
                    entry.pop('rotates',None)
                    entry['partStates'] = DYNAMIC[kind]
                    write(assets/'blockstates'/(target+'.json'),dict(variants=variants))
                entry.update(bibliocraft=True,furnitureMesh=True,original=dict(archiveSha256=spec['sha256'], model=source))
                continue
            if kind not in ('bookcase', 'shelf') or meta not in range(len(WOODS)):
                continue
            source = 'models/block/'+kind+'.obj'
            if kind not in models:
                models[kind] = decode(read(source), kind)
                if kind == 'bookcase':
                    atlas = read('textures/models/bookcase_books.png')
                    with Image.open(io.BytesIO(atlas)) as img:
                        if img.format != 'PNG' or img.size != (128, 128):
                            raise ValueError('Unexpected book atlas')
                        img.verify()
                    texture = 'source_'+hashlib.sha256(atlas).hexdigest()
                    (assets/'textures/block'/(texture+'.png')).write_bytes(atlas)
            boards, books = models[kind]
            name = key.split(':')[1]
            planks = 'minecraft:block/'+WOODS[meta]+'_planks'
            textures = dict(wood=planks, particle=planks)
            if books:
                write(assets/'models/block'/(name+'_empty.json'), dict(textures=textures.copy(), elements=boards))
                textures['books'] = 'forge_unification:block/'+texture
            write(assets/'models/block'/(name+'.json'), dict(textures=textures, elements=boards+books))
            entry.update(bibliocraft=True, original=dict(archiveSha256=spec['sha256'], model=source, wood=planks))
