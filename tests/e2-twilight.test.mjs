// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

function check(source){
    const result=spawnSync(uvCommand,[...uvPython,'-c',source],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
}

test('Twilight Forest metadata distinguishes enum indices, axis bits and leaf persistence flags',()=>{
    check(`
import runpy
adapter=runpy.run_path('scripts/e2-twilight.py')
props=adapter['properties']
assert props('deadrock',2)=={'variant':'solid'}
assert props('tower_device',4)=={'variant':'vanish_locked'}
assert props('naga_stone',10)=={'variant':'east_up'}
assert props('twilight_log',6)=={'axis':'x','variant':'mangrove'}
assert props('twilight_log',13)=={'axis':'none','variant':'canopy'}
for flags in (0,4,8,12):
    assert props('twilight_leaves',1|flags)=={'variant':'canopy'}
    assert props('twilight_leaves_3',flags)=={'variant':'thorn'}
assert props('huge_lilypad',10)=={'piece':'se','facing':'north'}
assert props('nagastone_stairs_mossy',8)['direction']=='right'
assert props('twilight_plant',7)=={'variant':'torchberry'}
try:
    props('deadrock',-1)
    raise AssertionError('negative index accepted')
except ValueError:
    pass
`);
});

test('Twilight Forest adapter resolves weighted deadrock, Forge axis selectors, tinted leaves and animated assets',()=>{
    check(`
import hashlib,io,json,runpy,tempfile,zipfile
from pathlib import Path
from PIL import Image
adapter=runpy.run_path('scripts/e2-twilight.py')
with tempfile.TemporaryDirectory() as directory:
    assets=Path(directory)
    for name in ('models/block','blockstates','textures/block'):
        (assets/name).mkdir(parents=True)
    def write(path,payload):
        path.write_text(json.dumps(payload))
    def png(color,frames=1):
        out=io.BytesIO()
        Image.new('RGBA',(16,16*frames),color).save(out,format='PNG')
        return out.getvalue()
    jar=assets/'sample.jar'
    with zipfile.ZipFile(jar,'w') as source:
        def add(file,payload):
            source.writestr('assets/twilightforest/'+file,payload if isinstance(payload,bytes) else json.dumps(payload))
        def state(name,model,variants,**slots):
            add('blockstates/'+name+'.json',dict(defaults=dict(model=model,textures=slots),variants=variants))
        rock=png('red')
        add('textures/blocks/rock.png',rock)
        state('deadrock','cube_all',{'variant=solid':[dict(textures={'all':'twilightforest:blocks/rock'},weight=3),
                                                     dict(textures={'all':'unused'},weight=1)],
                                     'variant=surface':[dict(textures={'all':'unused'})]})
        state('twilight_log','cube_column',dict(axis={'none':dict(model='cube_all',textures={'all':'#side'}),
                                                       'x':dict(x=90,y=90)},
                                               variant={'canopy':dict(textures={'side':'twilightforest:blocks/rock',
                                                                               'end':'twilightforest:blocks/rock'})}))
        state('dark_leaves','leaves',dict(normal=[{}]),all='twilightforest:blocks/grey')
        add('textures/blocks/grey.png',png((255,255,255,77),2))
        add('textures/blocks/grey.png.mcmeta',dict(animation=dict(frametime=3)))
        state('trophy','twilightforest:util/dummy',dict(normal=[{}]))
    def row(name,meta):
        return dict(legacy='twilightforest:'+name,variant=meta)
    rows={'test:dead':row('deadrock',2),'test:log':row('twilight_log',13),
          'test:sideways':row('twilight_log',5),'test:leaves':row('dark_leaves',0),'test:trophy':row('trophy',1)}
    sha=hashlib.sha256(jar.read_bytes()).hexdigest()
    adapter['adapt'](jar,rows,{},assets,write,dict(sha256=sha))
    assert 'twilight' not in rows['test:trophy']
    assert rows['test:dead']['original']['archiveSha256']==sha
    assert rows['test:dead']['twilight']
    def read(path):
        return json.loads((assets/(path+'.json')).read_text())
    model=read('models/block/dead')
    assert model['textures']['all']=='forge_unification:block/source_'+hashlib.sha256(rock).hexdigest()
    log=read('models/block/log')
    assert log['parent']=='minecraft:block/cube_all' and log['textures']['all']==log['textures']['side']
    state=read('blockstates/sideways')['variants']['']
    assert state['x']==state['y']==90
    tex=read('models/block/leaves')['textures']['all'].split(':')[1]
    image=assets/'textures'/(tex+'.png')
    with Image.open(image) as leaf:
        assert leaf.size==(16,32) and leaf.getpixel((1,1))==(120,158,84,77)
    assert json.loads(image.with_suffix('.png.mcmeta').read_text())['animation']['frametime']==3
`);
});
