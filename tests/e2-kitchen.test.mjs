// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('kitchen metadata, tile color and placement stay independent',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import json, nbtlib as n, runpy, tempfile
from pathlib import Path
k=runpy.run_path('scripts/e2-kitchen.py')
facing=k['facing']
for name in ['counter','cabinet','fridge','sink']:
    for meta,side in enumerate(['east','west','south','north']):
        assert facing(name,meta)==(side,False)
        assert facing(name,meta+8)==(side,True)
    assert facing(name,4) is None and facing(name,15) is None
for name in ['spice_rack','tool_rack','cooking_table','corner','oven','toaster','cow_jar','fruit_basket']:
    assert [facing(name,m)[0] for m in range(2,6)]==['north','south','west','east']
    assert facing(name,0) is None
assert facing('kitchen_floor',0)==('north',False) and facing('unknown',2) is None
assert k['saved_dye']({'id':'another:counter','Color':6}) is None
assert k['saved_dye']({'id':'cookingforblockheads:counter'}) is None
try:
    k['saved_dye']({'id':'cookingforblockheads:counter','Color':16})
    raise AssertionError('invalid dye accepted')
except ValueError:
    pass
with tempfile.TemporaryDirectory() as tmp:
    world=Path(tmp)
    (world/'recovery').mkdir()
    tags=n.List[n.Compound]([n.Compound(x=n.Int(-1),y=n.Int(65),z=n.Int(17+i),Color=n.Byte(color),
         id=n.String('cookingforblockheads:'+name),Private=n.String('omit'))
         for i,(name,color) in enumerate([('counter',15),('sink',6),('cabinet',2),('corner',0)])])
    n.File({'BlockEntities':tags}).save(world/'recovery/r.-1.0.nbt',gzipped=True)
    orient=runpy.run_path('scripts/e2-furnishings.py')['orientations']
    orient(world)
    assert not (world/'furnishings').exists()
    orient(world,kitchen=True)
    assert json.loads((world/'furnishings/-1.1.json').read_text())==[
        [-1,65,17+i,dye,'kitchen'] for i,dye in enumerate([0,9,13,15])]
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('kitchen adapter combines the correct door, palette, facing and original icon independently',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import hashlib, io, json, runpy, tempfile, zipfile
from pathlib import Path
from PIL import Image
k=runpy.run_path('scripts/e2-kitchen.py')
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    (root/'textures/block').mkdir(parents=True)
    jar=root/'kitchen.jar'
    data=io.BytesIO()
    Image.new('RGBA',(16,16),'red').save(data,format='PNG')
    with zipfile.ZipFile(jar,'w') as archive:
        def put(path,doc):
            archive.writestr('assets/cookingforblockheads/'+path+'.json',json.dumps(doc))
        archive.writestr('assets/cookingforblockheads/textures/blocks/handle.png',data.getvalue())
        colors={c:dict(textures=dict(texture='minecraft:blocks/hardened_clay'+('' if c=='white' else '_stained_'+c)))
                for c in k['COLORS']}
        put('blockstates/counter',dict(defaults=dict(textures=dict(handle='cookingforblockheads:blocks/handle')),
            variants={'facing':{'west':{'y':-90},'east':{'y':90}},'color':colors,
                      'pass':{p:dict(model='cookingforblockheads:'+p) for p in ['static','door','door_flipped']}}))
        for i,part in enumerate(['static','door','door_flipped']):
            put('models/block/'+part,dict(elements=[{'from':[i,0,0],'to':[i+1,1,1],
                'faces':{'north':dict(texture='#handle' if i else '#texture')}}]))
        put('blockstates/kitchen_floor',dict(defaults=dict(model='cube_all',textures=dict(all='blocks/planks_oak')),variants={}))
        put('blockstates/toaster',dict(defaults=dict(model='cookingforblockheads:toast',textures=dict(all='blocks/planks_oak')),
            variants=dict(facing=dict(south=dict(transform=dict(scale=.5,translation=[0,-.25,0],rotation=dict(y=180)))))))
        put('models/block/toast',dict(elements=[{'from':[0,0,0],'to':[16,8,16],'faces':{'north':dict(texture='#all')}}]))
    entries={'forge_unification:'+n:dict(legacy='cookingforblockheads:'+name,variant=meta) for n,name,meta in [
        ('left','counter',0),('right','counter',9),('floor','kitchen_floor',0),('appliance','toaster',3),('unknown','misc',1)]}
    traits={key:dict(surface='panel') for key in entries}
    out={}
    k['adapt'](jar,entries,traits,root,lambda p,v:out.update({str(p.relative_to(root)):v}),
        dict(sha256=hashlib.sha256(jar.read_bytes()).hexdigest()))
    assert not entries['forge_unification:unknown'].get('kitchen')
    assert traits['forge_unification:left']['surface']=='kitchen'
    assert traits['forge_unification:appliance']['surface']=='kitchen_static'
    assert traits['forge_unification:floor']['surface']=='panel'
    assert out['models/block/floor.json']['parent']=='minecraft:block/cube_all'
    assert out['models/block/appliance.json']['elements'][0]['to']==[12,4,12]
    assert out['blockstates/appliance.json']['variants']['']['y']==180
    assert out['models/block/left.json']['elements'][1]['from'][0]==1
    assert out['models/block/right.json']['elements'][1]['from'][0]==2
    assert out['models/block/left.json']['textures']['texture']=='minecraft:block/terracotta'
    assert out['models/block/right_dye_8.json']['textures']['texture']=='minecraft:block/light_gray_terracotta'
    for name,angle in [('left',90),('right',270)]:
        states=out['blockstates/'+name+'.json']['variants']
        assert len(states)==16 and all(v['y']==angle for v in states.values())
        for i in range(16):
            suffix='_dye_'+str(i) if i else ''
            assert states['dye='+str(i)]['model']=='forge_unification:block/'+name+suffix
    assert [p.read_bytes() for p in (root/'textures/block').glob('*.png')]==[data.getvalue()]
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
