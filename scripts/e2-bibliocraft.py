# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Convert the pinned BiblioCraft shelf and bookcase OBJ groups into block model cuboids."""
from collections import defaultdict
import hashlib
import io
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
