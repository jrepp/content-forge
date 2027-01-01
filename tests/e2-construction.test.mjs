// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('Construction surfaces preserve wood numbering, native door aliases, shingle geometry and IE light meshes',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import hashlib, io, json, runpy, tempfile, zipfile
from pathlib import Path
from PIL import Image
adapt=runpy.run_path('scripts/e2-construction.py')['adapt']
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    (root/'textures/block').mkdir(parents=True)
    out={}
    et='extratrees'
    ie='immersiveengineering'
    st='structurize'
    samples={
        et:[('logs.7',5),('planks.1',13),('doors.purpleheart',1),('doors.purpleheart',0),('doors.purpleheart',8)],
        st:[('blockshingleslab',0),('blocktimberframe_oak_plain',8)],
        ie:[('metal_decoration2',4),('treated_wood',0),('fake_light',0),('wooden_device1',0)]}
    rows={'test:'+b+str(m):dict(legacy=n+':'+b,variant=m,shape='cube') for n,blocks in samples.items() for b,m in blocks}
    rows['test:roof']=dict(family='shingle',variant=0,placements={'structurize:blockshingle_oak@1':3})
    (root/'models/block').mkdir(parents=True)
    roof={'from':[0,0,0],'to':[16,8,16],'faces':dict(up=dict(texture='#all'),down=dict(texture='#all'))}
    for suffix in ('','_inner','_outer'):
        (root/'models/block'/('roof'+suffix+'.json')).write_text(json.dumps(dict(elements=[roof])))
    traits={k:{} for k in rows}
    for ns in samples:
        path=root/(ns+'.jar')
        with zipfile.ZipFile(path,'w') as jar:
            prefix='assets/'+ns+'/'
            def data(stem,body):
                jar.writestr(prefix+stem+'.json',json.dumps(body))
            def sprite(stem):
                buf=io.BytesIO()
                Image.new('RGBA',(16,16),(255,255,255,255)).save(buf,format='PNG')
                jar.writestr(prefix+'textures/blocks/'+stem+'.png',buf.getvalue())
                return ns+':blocks/'+stem
            if ns==et:
                for name in ['logs/purpleheart_bark','logs/purpleheart_trunk','planks/purpleheart',
                             'door.standard.lower','door.standard.upper']:
                    sprite(name)
            if ns==st:
                data('blockstates/blockshingle_oak',dict(variants={'facing=south,half=bottom,shape=straight':dict(model=st+':stair')}))
                data('models/block/stair',dict(textures={'0':sprite('clay'),'4':sprite('support')}))
                data('blockstates/blockshingleslab',dict(variants=dict(variant=dict(top=dict(model=st+':roof')))))
                data('models/block/roof',dict(textures=dict(tile=sprite('clay')),elements=[
                    {'from':[0,0,0],'to':[16,8,16],'faces':dict(up=dict(texture='#tile'))}]))
                data('blockstates/blocktimberframe_oak_plain',dict(defaults=dict(model=st+':oak'),variants=dict(axis=dict(z=dict(x=90)))))
                data('models/block/oak',dict(parent='block/cube_all',textures=dict.fromkeys(
                    ('particle','down','up','east','west','north','south'),sprite('oak'))))
            if ns==ie:
                sprite('treated_wood_horizontal')
                sprite('lamp')
                jar.writestr(prefix+'models/block/lantern.mtl','newmtl lantern\\nmap_Ka '+ns+':blocks/lamp')
                jar.writestr(prefix+'models/block/lantern_inventory.obj','''mtllib lantern.mtl
usemtl lantern
v 0.25 0.75 0.75
v 0.25 0.25 0.75
v 0.75 0.25 0.75
v 0.75 0.75 0.75
vt 0 1
vt 0 0.5
vt 0.5 0.5
vt 0.5 1
f 1/1 2/2 3/3 4/4
''')
        spec=dict(namespace=ns,sha256=hashlib.sha256(path.read_bytes()).hexdigest())
        adapt(path,rows,traits,root,out.__setitem__,spec)
    def model(stem):
        return out[root/'models/block'/(stem+'.json')]
    def state(stem):
        return out[root/'blockstates'/(stem+'.json')]['variants']['']
    assert state('logs.75')['x']==state('logs.75')['y']==90
    assert model('planks.113')['parent']=='minecraft:block/cube_all'
    assert rows['test:doors.purpleheart0']['door']=='door'
    assert traits['test:doors.purpleheart1']['canonical']=='test:doors.purpleheart0'
    assert rows['test:doors.purpleheart8']['door']=='upper_marker'
    assert len(out[root/'blockstates/doors.purpleheart0.json']['variants'])==24
    for suffix in ('','_inner','_outer'):
        part=model('roof'+suffix)['elements'][0]
        assert part['to']==roof['to'] and part['faces']['down']['texture']=='#support'
    assert rows['test:roof']['construction']
    assert root/'blockstates/roof.json' not in out
    assert model('blockshingleslab0')['elements'][0]['to']==[16,8,16]
    assert state('blocktimberframe_oak_plain8')['x']==90
    assert model('blocktimberframe_oak_plain8')['parent']=='minecraft:block/cube'
    lamp=model('metal_decoration24')['elements'][0]
    assert lamp['faces']['south']['uv']==[0,0,8,8] and lamp['from']==[4,4,12]
    assert traits['test:metal_decoration24']['light']==14
    assert traits['test:fake_light0']==dict(surface='fixture_light',light=15)
    assert not model('fake_light0').get('elements')
    assert not rows['test:wooden_device10'].get('construction')
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
