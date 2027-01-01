// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

function check(source){
    const result=spawnSync(uvCommand,[...uvPython,'-c',source],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
}

test('Thermal duct masks cross chunk boundaries while respecting sides, dimensions, attachments and tiers',()=>{
    check(`
import runpy
from pathlib import Path
d=runpy.run_path('scripts/e2-ducts.py')
v=d['SavedVisuals']()
world=Path('world')
def add(x,kind,**kw):
    v.add(world,dict(id='thermaldynamics:duct_'+kind,x=x,y=64,z=0,**kw))
add(16,'item_opaque',Attachments=[dict(side=1,id='thermaldynamics:servo_item',Inventory=['private'])])
add(15,'item_transparent',Item=dict(TravellingItems=['private']))
v.add(world,dict(id='minecraft:chest',x=14,y=64,z=0))
v.add(world/'other',dict(id='minecraft:chest',x=17,y=64,z=0))
add(17,'item_transparent',Connections=[0,0,0,0,1,0])
add(18,'fluid_fragile_transparent',Fluid=dict(ConnFluid=dict(FluidName='water')))
add(19,'fluid_hardened_transparent',Fluid=dict(ConnFluid=dict(FluidName='lava')))
add(20,'fluid_hardened_transparent',Fluid=dict(ConnFluid=dict(FluidName='lava')))
add(21,'energy_basic')
add(22,'energy_super')
add(23,'energy_super')
add(25,'transport_basic',Connections=[0,0,0,0,3,0])
add(26,'transport_long_range')
add(27,'transport_linking')
add(28,'transport_basic')
rows=list(v.rows())
assert all(folder==world/'furnishings' and values[4]=='duct' for folder,values in rows)
assert {r[0]:r[3] for folder,r in rows}=={15:48,16:18,17:0,18:0,19:32,20:16,21:0,22:32,23:16,25:16,26:32,27:48,28:16}
assert 'private' not in repr(v.tiles)
for invalid in [dict(Connections=[0]),dict(Connections=[4]*6),dict(Attachments=[dict(side=6)])]:
    try:
        add(30,'item_opaque',**invalid)
        raise AssertionError('bad side accepted')
    except ValueError:
        pass
`);
});

test('Thermal duct source dimensions and six-way geometry cover all mask combinations',()=>{
    check(`
import runpy
d=runpy.run_path('scripts/e2-ducts.py')
geometry=d['geometry']
for kind,metal in d['TYPES'].values():
    for mask in range(64):
        pieces=geometry(kind,mask)
        for e in pieces:
            assert e['faces'] and all(0<=lo<=hi<=16 for lo,hi in zip(e['from'],e['to']))
        for side,axis in enumerate(d['AXES']):
            reaches=any(e['to'][axis]==16 if side%2 else e['from'][axis]==0 for e in pieces)
            assert reaches==bool(mask&(1<<side)),(kind,mask,side)
assert geometry('item_opaque',0)[0]['from']==[5,5,5]
assert geometry('item_opaque',0)[0]['to']==[11,11,11]
assert not {'up','north'} & set(geometry('item_opaque',6)[0]['faces'])
for mask,axis in [(3,'y'),(12,'z'),(48,'x')]:
    pieces=geometry('transport_long_range',mask)
    assert len(pieces)==16
    assert sum(e.get('rotation',{}).get('axis')==axis for e in pieces)==8
`);
});

test('Thermal duct adapter uses the original cutout mask and emits complete part selectors',()=>{
    check(`
import hashlib,io,json,runpy,tempfile,zipfile
from pathlib import Path
from PIL import Image
adapt=runpy.run_path('scripts/e2-ducts.py')['adapt']
with tempfile.TemporaryDirectory() as directory:
    assets=Path(directory)
    for name in ('models/block','textures/block','blockstates'):
        (assets/name).mkdir(parents=True)
    def write(path,payload):
        path.write_text(json.dumps(payload))
    jar=assets/'sample.jar'
    with zipfile.ZipFile(jar,'w') as z:
        def add(name,im):
            buf=io.BytesIO()
            im.save(buf,format='PNG')
            z.writestr('assets/thermaldynamics/textures/blocks/duct/base/'+name+'.png',buf.getvalue())
        add('tin',Image.new('RGBA',(16,16),'red'))
        mask=Image.new('RGBA',(32,32))
        mask.putpixel((5,5),(255,255,255,255))
        add('trans',mask)
    rows={'test:duct'+str(i):dict(legacy='thermaldynamics:duct_32',variant=i) for i in range(3)}
    traits={k:{} for k in rows}
    sha=hashlib.sha256(jar.read_bytes()).hexdigest()
    adapt(jar,rows,traits,assets,write,dict(sha256=sha))
    assert 'ducts' not in rows['test:duct2']
    for i in (0,1):
        name='duct'+str(i)
        row=rows['test:'+name]
        assert row['ducts'] and row['ductStates']==64 and row['original']['archiveSha256']==sha
        assert traits['test:'+name]['surface']=='duct'
        states=json.loads((assets/'blockstates'/(name+'.json')).read_text())['variants']
        assert set(states)=={'part='+str(m) for m in range(64)}
        for state in states.values():
            model=json.loads((assets/'models'/(state['model'].split(':')[1]+'.json')).read_text())
            for e in model['elements']:
                assert all(face['texture'][1:] in model['textures'] for face in e['faces'].values())
        path=assets/'textures'/(model['textures']['base'].split(':')[1]+'.png')
        assert path.stem=='source_'+hashlib.sha256(path.read_bytes()).hexdigest()
        with Image.open(path) as im:
            assert im.getpixel((5,5))[3]==(255 if i else 0)
            assert im.getpixel((4,5))==(255,0,0,255)
`);
});
