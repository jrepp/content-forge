// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

function check(source){
    const result=spawnSync(uvCommand,[...uvPython,'-c',source],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
}

test('Natura distinguishes Nether wood enums, axis bits, bloodwood faces and berry ages',()=>{
    check(`
import runpy
select=runpy.run_path('scripts/e2-natura.py')['select']
assert select('nether_sapling',1,{'foliage':{'fusewood':1}})==1
for flags in (0,4,8,12):
    assert select('nether_leaves',1|flags,{'type':{'bloodwood':1}})==1
    assert select('nether_leaves2',2|flags,{'type':{'darkwood_fruit':2}})==2
assert select('nether_logs',5,{'type':{'darkwood':dict(model='cube_column')},'axis':{'x':dict(x=90,y=90)}})==dict(model='cube_column',x=90,y=90)
assert select('nether_logs2',15,{'meta':{'15':'bark'}})=='bark'
assert select('overworld_planks',7,{'type':{'sakura':1}})==1
assert select('saguaro_fruit',3,{'facing':{'east':1}})==1
for age in range(4):
    assert select('overworld_berrybush_blueberry',age,{'age':{str(age):age}})==age
try:
    select('overworld_leaves',-1,{})
    raise AssertionError('negative metadata accepted')
except ValueError:
    pass
`);
});

test('Natura preserves precolored leaf bytes, bakes source tints, and shares door registration',()=>{
    check(`
import hashlib,io,json,runpy,tempfile,zipfile
from pathlib import Path
from PIL import Image
natura=runpy.run_path('scripts/e2-natura.py')['adapt']
doors=runpy.run_path('scripts/e2-doors.py')['adapt']
spec=next(s for s in runpy.run_path('scripts/e2-adapters.py')['definitions']() if s['namespace']=='natura')
assert 'door' in spec['additional']
with tempfile.TemporaryDirectory() as directory:
    assets=Path(directory)
    for name in ('models/block','blockstates','textures/block'):
        (assets/name).mkdir(parents=True)
    def write(path,payload):
        path.write_text(json.dumps(payload))
    def png(color):
        out=io.BytesIO()
        Image.new('RGBA',(16,16),color).save(out,format='PNG')
        return out.getvalue()
    jar=assets/'sample.jar'
    with zipfile.ZipFile(jar,'w') as source:
        def add(file,payload):
            source.writestr('assets/natura/'+file,payload if isinstance(payload,bytes) else json.dumps(payload))
        raw=png((255,255,255,77))
        add('textures/blocks/leaves/white.png',raw)
        for name,types in [('overworld_leaves',['maple']),('overworld_leaves2',['sakura','eucalyptus'])]:
            variants={t:dict(model='leaves',textures=dict(all='natura:blocks/leaves/white')) for t in types}
            add('blockstates/'+name+'.json',dict(variants=dict(type=variants)))
        add('textures/blocks/doors/sakura/sakura_door_bottom.png',png('red'))
        add('textures/blocks/doors/sakura/sakura_door_top.png',png('blue'))
        add('textures/blocks/trap_door/nether/ghostwood_trap_door.png',png('green'))
    rows={'test:'+name+'_'+str(meta):dict(legacy='natura:'+name,variant=meta)
          for name,meta in [('overworld_leaves',8),('overworld_leaves2',9),('overworld_leaves2',11),
                            ('overworld_door_sakura',4),('overworld_door_sakura',0),('overworld_door_sakura',8),
                            ('ghostwood_trap_door',9)]}
    traits={key:{} for key in rows}
    spec['sha256']=hashlib.sha256(jar.read_bytes()).hexdigest()
    natura(jar,rows,traits,assets,write,spec)
    doors(jar,rows,traits,assets,write,spec)
    assert all(row['original']['archiveSha256']==spec['sha256'] for row in rows.values())
    assert rows['test:overworld_door_sakura_0']['door']=='door'
    assert rows['test:overworld_door_sakura_4']['door']=='alias'
    assert traits['test:overworld_door_sakura_4']['canonical']=='test:overworld_door_sakura_0'
    assert rows['test:overworld_door_sakura_8']['door']=='upper_marker'
    assert rows['test:ghostwood_trap_door_9']['door']=='hatch'
    def data(name):
        model=json.loads((assets/'models/block'/(name+'.json')).read_text())
        ref=model['textures']['all'].split(':')[1]
        return (assets/'textures'/(ref+'.png')).read_bytes()
    assert data('overworld_door_sakura_0')==png('red')
    assert data('overworld_door_sakura_0_upper')==data('overworld_door_sakura_8')==png('blue')
    assert data('overworld_leaves2_11')==raw
    assert data('overworld_leaves2_9')==png((119,171,47,77))
    assert data('overworld_leaves_8')==png((204,87,24,77))
`);
});
