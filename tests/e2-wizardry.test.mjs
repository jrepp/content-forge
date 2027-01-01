// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

function check(source){
    const result=spawnSync(uvCommand,[...uvPython,'-c',source],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
}

test('Wizardry resolves worktable halves, log axes, stairs and mana levels',()=>{
    check(`
import runpy
adapter=runpy.run_path('scripts/e2-wizardry.py')
select=adapter['select']
variants={'is_left_side':{'true':dict(model='left'),'false':dict(model='right')},
          'facing':{'north':dict(y=180),'east':dict(y=270)}}
assert select('magicians_worktable',2,variants)==dict(model='right',y=180)
assert select('magicians_worktable',7,variants)==dict(model='left',y=270)
for i,axis in enumerate(('y','x','z','none')):
    assert select('wisdom_wood_log',i*4,{'axis='+axis:i})==i
assert select('wisdom_wood_stairs',7,{'facing=north,half=top,shape=straight':1})==1
heights=[adapter['mana'](i)['elements'][0]['to'][1] for i in range(6)]
assert heights[0]==16 and heights[3]==8 and all(a>b>0 for a,b in zip(heights,heights[1:]))
try:
    select('cloud',-1,{})
    raise AssertionError('negative metadata accepted')
except ValueError:
    pass
`);
});

test('Wizardry preserves both mana animations, cloud and crafting plate light and leaf transparency',()=>{
    check(`
import hashlib,io,json,runpy,tempfile,zipfile
from pathlib import Path
from PIL import Image
adapt=runpy.run_path('scripts/e2-wizardry.py')['adapt']
with tempfile.TemporaryDirectory() as directory:
    assets=Path(directory)
    for name in ('models/block','blockstates','textures/block'):
        (assets/name).mkdir(parents=True)
    def write(path,payload):
        path.write_text(json.dumps(payload))
    def png(size):
        out=io.BytesIO()
        Image.new('RGBA',size,(255,255,255,77)).save(out,format='PNG')
        return out.getvalue()
    jar=assets/'sample.jar'
    with zipfile.ZipFile(jar,'w') as source:
        def add(file,payload):
            source.writestr('assets/wizardry/'+file,payload if isinstance(payload,bytes) else json.dumps(payload))
        add('textures/blocks/white.png',png((16,16)))
        add('textures/blocks/white.png.mcmeta',dict(ctm=dict(type='CTM')))
        for name,size,animation in [('still',16,dict(frametime=2)),('flowing',32,{})]:
            path='textures/fluid/mana_'+name+'.png'
            add(path,png((size,size*2)))
            add(path+'.mcmeta',dict(animation=animation))
        add('blockstates/mana_fluid.json',dict(variants=dict(normal=dict(model='forge:fluid'))))
        add('blockstates/cloud.json',dict(variants={'has_light_value='+v:dict(model='wizardry:cloud') for v in ('true','false')}))
        add('blockstates/wisdom_leaves.json',dict(variants=dict(normal=dict(model='wizardry:leaf'))))
        add('blockstates/crafting_plate.json',dict(variants=dict(normal=dict(model='wizardry:plate'))))
        for name,parent in [('cloud','cube_all'),('leaf','leaves')]:
            add('models/block/'+name+'.json',dict(parent='block/'+parent,textures=dict(all='wizardry:blocks/white')))
        element={'from':[0,0,0],'to':[16,2,16],'faces':{'up':dict(texture='#top')}}
        add('models/block/plate.json',dict(elements=[element],textures=dict(top='wizardry:blocks/white')))
    rows={'test:'+name+str(meta):dict(legacy='wizardry:'+name,variant=meta)
          for name,meta in [('cloud',0),('cloud',1),('mana_fluid',0),('mana_fluid',3),('wisdom_leaves',8),('crafting_plate',0)]}
    traits={key:{} for key in rows}
    sha=hashlib.sha256(jar.read_bytes()).hexdigest()
    adapt(jar,rows,traits,assets,write,dict(sha256=sha))
    assert all(row['wizardry'] and row['original']['archiveSha256']==sha for row in rows.values())
    for name,light in [('cloud0',0),('cloud1',15),('crafting_plate0',15)]:
        assert rows['test:'+name]['light']==traits['test:'+name]['light']==light
    def model(name):
        return json.loads((assets/'models/block'/(name+'.json')).read_text())
    def file(name,slot):
        tex=model(name)['textures'][slot].split(':')[1]
        return assets/'textures'/(tex+'.png')
    assert model('crafting_plate0')['elements']==[element]
    assert model('mana_fluid0')['elements'][0]['faces']['up']['texture']=='#still'
    assert model('mana_fluid3')['elements'][0]['faces']['up']['texture']=='#flow'
    for slot,size,animation in [('still',16,dict(frametime=2)),('flow',32,{})]:
        image=file('mana_fluid0',slot)
        assert image.read_bytes()==png((size,size*2))
        assert json.loads(image.with_suffix('.png.mcmeta').read_text())['animation']==animation
    assert not file('cloud0','all').with_suffix('.png.mcmeta').exists()
    with Image.open(file('wisdom_leaves8','all')) as leaf:
        assert leaf.getpixel((1,1))==(72,181,24,77)
`);
});
