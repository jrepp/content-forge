// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('BiblioCraft imports private OBJ boards and book UVs only for supported wood variants',()=>{
    const check=spawnSync(uvCommand,[...uvPython,'-c',`
import hashlib, io, itertools, pathlib, runpy, tempfile, zipfile
from PIL import Image
adapter=runpy.run_path('scripts/e2-bibliocraft.py')
# Independently build a cuboid with a flipped U and inverted OBJ V on its +X face.
vertices=['v %s %s %s'%p for p in itertools.product((0,.5),(0,1),(0,.25))]
triangles=[]
for i,quad in enumerate([(5,6,8,7),(1,2,4,3),(2,6,8,4),(1,5,7,3),(3,4,8,7),(1,2,6,5)],1):
    for indices in [(0,1,2),(0,2,3)]:
        triangles.append('f '+' '.join(f'{quad[j]}/{j+1}/{i}' for j in indices))
bookcase=['vt .5 .25','vt .75 .25','vt .75 .75','vt .5 .75',
          'vn 1 0 0','vn -1 0 0','vn 0 0 1','vn 0 0 -1','vn 0 1 0','vn 0 -1 0']
for i in range(16):
    bookcase+=['o book'+str(i+1)]+vertices+[line.split()[0]+' '+' '.join(
        str(int(token.split('/')[0])+i*8)+'/'+token.split('/',1)[1] for token in line.split()[1:]) for line in triangles]
bookcase+=['o bookcase']+vertices*6
shelf=['o shelf_top']+vertices+['o shelf_bottom']+vertices*3
with tempfile.TemporaryDirectory() as tmp:
    root=pathlib.Path(tmp)
    (root/'textures/block').mkdir(parents=True)
    buf=io.BytesIO()
    Image.new('RGBA',(128,128),'brown').save(buf,format='PNG')
    jar=root/'library.jar'
    with zipfile.ZipFile(jar,'w') as z:
        for name,lines in [('bookcase',bookcase),('shelf',shelf)]:
            z.writestr('assets/bibliocraft/models/block/'+name+'.obj',chr(10).join(lines))
        z.writestr('assets/bibliocraft/textures/models/bookcase_books.png',buf.getvalue())
    rows={'forge_unification:'+k:dict(legacy='bibliocraft:'+kind,variant=meta) for k,kind,meta in [
        ('a','bookcase',5),('b','shelf',2),('c','bookcase',6),('d','table',0)]}
    result={}
    adapter['adapt'](jar,rows,{},root,lambda p,v:result.update({p.stem:v}),{'sha256':hashlib.sha256(jar.read_bytes()).hexdigest()})
    assert set(result)=={'a','a_empty','b'}
    occupied,empty,shelves=(result[k] for k in ['a','a_empty','b'])
    assert occupied['elements'][:6]==empty['elements'] and len(occupied['elements'])==22
    assert 'books' not in empty['textures'] and empty['textures']['wood']=='minecraft:block/dark_oak_planks'
    assert len(shelves['elements'])==4 and shelves['textures']['wood']=='minecraft:block/birch_planks'
    first=occupied['elements'][6]
    assert first['from']==[12,0,0] and first['to']==[16,16,8]
    assert first['faces']['south']==dict(texture='#books',uv=[12,4,8,12])
    atlas='source_'+hashlib.sha256(buf.getvalue()).hexdigest()
    assert occupied['textures']['books']=='forge_unification:block/'+atlas
    assert (root/'textures/block'/(atlas+'.png')).read_bytes()==buf.getvalue()
    assert rows['forge_unification:a']['bibliocraft'] and 'original' not in rows['forge_unification:c']
    try:
        adapter['decode'](chr(10).join(shelf[:-1]).encode(),'shelf')
        raise AssertionError('incomplete shelf accepted')
    except ValueError:
        pass
`],{encoding:'utf8'});
    assert.equal(check.status,0,check.stderr);
});

test('BiblioCraft seats, connected tables and lights use bounded saved parts without inventory data',()=>{
    const check=spawnSync(uvCommand,[...uvPython,'-c',`
import runpy
m=runpy.run_path('scripts/e2-bibliocraft.py')
saved,selected=m['saved'],m['selected']
for turn in range(4):
    for back in range(6):
        assert saved(dict(id='minecraft:seat',angle=turn,hasBack=back,Inventory=[{}]))==(back*4+turn,'biblio_seat')
    for mount in range(3):
        assert saved(dict(id='minecraft:bibliolight',angle=turn,position=mount))==(mount*4+turn,'biblio_light')
assert 'fancyBackWood' in selected('seat',5)
assert 'backWood2Top' in selected('seat',3)
assert 'monoleg' in selected('table',0)
for mask in range(16):
    part,kind=saved(dict(id='minecraft:table',angle=0,monoleg=False,**{'leg'+str(i+1):mask>>i&1 for i in range(4)}))
    assert part==mask+1 and kind=='biblio_table'
    groups=selected('table',part)
    assert len(groups)==4+mask.bit_count() and 'monoleg' not in groups
    for i in range(4):
        assert (f'leg0{i+1}' in groups)==bool(mask>>i&1)
assert saved(dict(id='other:table',angle=0)) is None
for invalid in [dict(id='minecraft:seat',angle=0,hasBack=6),dict(id='minecraft:case',angle=-1,position=1)]:
    try: saved(invalid)
    except ValueError: continue
    raise AssertionError('invalid furniture passed')
`],{encoding:'utf8'});
    assert.equal(check.status,0,check.stderr);
});

test('BiblioCraft retains the plate UVs, winding and original placement above the surface',()=>{
    const check=spawnSync(uvCommand,[...uvPython,'-c',`
import runpy
mesh=runpy.run_path('scripts/e2-bibliocraft.py')['furniture_mesh']
emit=runpy.run_path('scripts/e2-device-parts.py')['quads']
obj=b"""o plate
v -1 0 -1
v -1 0 0
v 0 0 0
vt 0 0
vt 1 0
vt 1 1
usemtl plate
f 1/1 2/2 3/3
"""
q,=mesh(obj,'dinnerplate',emit)[0]
assert q['direction']=='up' and q['texture']=='#plate'
assert q['vertices'][3][:5]==[0,0,1,0,1]
assert q['vertices'][0]==q['vertices'][1]
`],{encoding:'utf8'});
    assert.equal(check.status,0,check.stderr);
});
