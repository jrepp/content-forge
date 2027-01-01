// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('AE2 restores ore, saved geometry and idle devices without taking ownership of cables',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
from pathlib import Path
import hashlib, io, json, runpy, tempfile, zipfile
from PIL import Image
adapter=runpy.run_path('scripts/e2-ae2-surfaces.py')
select=adapter['selector']
assert select('dense_energy_cell',7)=='fullness=7'
assert select('dense_energy_cell',8) is None
assert select('fluix_stairs',6)=='facing=south,half=top,shape=straight'
assert select('quartz_fixture',5)=='facing=east,odd=false'
ns='appliedenergistics2:'
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    (root/'textures/block').mkdir(parents=True)
    path=root/'fixture.jar'
    archive='assets/appliedenergistics2/'
    png={}
    with zipfile.ZipFile(path,'w') as jar:
        def add(name,data):
            jar.writestr(archive+name+'.json',json.dumps(data))
        for i,name in enumerate(['ore','charged','dark','metal','indicator','sky']):
            buf=io.BytesIO()
            Image.new('RGB',(16,16),(i*30,10,0)).save(buf,format='PNG')
            png[name]=buf.getvalue()
            jar.writestr(archive+'textures/blocks/'+name+'.png',png[name])
        add('blockstates/quartz_ore',dict(variants=dict(normal=dict(model=ns+'ore'))))
        add('models/block/ore',dict(parent='block/cube_all',textures=dict(all=ns+'blocks/ore')))
        add('blockstates/charged_quartz_ore',dict(defaults=dict(textures=dict(all=ns+'blocks/charged')),
            variants=dict(normal=[dict(model=ns+'uvlightmap')])))
        add('blockstates/sky_stone_slab',dict(variants={'half=top,variant=default':dict(model=ns+'upper')}))
        add('models/block/upper',dict(parent='block/upper_slab',textures=dict.fromkeys(['side','top','bottom'],ns+'blocks/sky')))
        add('blockstates/quartz_fixture',dict(variants={'facing=east,odd=false':dict(model=ns+'metal',y=90)}))
        add('blockstates/wireless_access_point',dict(defaults=dict(model=ns+'metal',y=180),
            variants=dict(state=dict(off=dict(submodel=dict(light=dict(model=ns+'indicator')))))))
        for name in ('metal','indicator'):
            element={'from':[1,1,1],'to':[4,4,4],'faces':dict(up=dict(texture='#'+name,tintindex=3))}
            add('models/block/'+name,dict(elements=[element],textures={name:ns+'blocks/'+name}))
    samples={'quartz_ore':0,'charged_quartz_ore':0,'sky_stone_slab':8,'quartz_fixture':5,
             'wireless_access_point':0,'cable_bus':0,'unknown':0}
    rows={'test:'+k:dict(legacy=ns+k,variant=v) for k,v in samples.items()}
    traits={k:dict(surface='network_node') for k in rows}
    out={}
    digest=hashlib.sha256(path.read_bytes()).hexdigest()
    adapter['adapt'](path,rows,traits,root,out.__setitem__,dict(sha256=digest))
    def model(stem):
        return out[root/'models/block'/(stem+'.json')]
    for stem,tex in [('quartz_ore','ore'),('charged_quartz_ore','charged')]:
        ref=model(stem)['textures']['all']
        assert ref=='forge_unification:block/source_'+hashlib.sha256(png[tex]).hexdigest()
        assert (root/'textures'/(ref.split(':')[1]+'.png')).read_bytes()==png[tex]
        assert rows['test:'+stem]['original']['archiveSha256']==digest
    assert model('sky_stone_slab')['parent']=='minecraft:block/slab_top'
    assert traits['test:quartz_fixture']==dict(surface='fixture_light',light=14)
    assert traits['test:wireless_access_point']['surface']=='network_node'
    for name,y in [('quartz_fixture',90),('wireless_access_point',180)]:
        assert out[root/'blockstates'/(name+'.json')]['variants']['']['y']==y
    device=model('wireless_access_point')
    assert [e['faces']['up'] for e in device['elements']]==[dict(texture='#metal'),dict(texture='#indicator')]
    assert len(out)==10
    assert {k for k,v in rows.items() if not v.get('ae2_surface')}=={'test:cable_bus','test:unknown'}
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
