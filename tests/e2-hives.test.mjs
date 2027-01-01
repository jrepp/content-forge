// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

function check(source){
    const result=spawnSync(uvCommand,[...uvPython,'-c',source],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
}

test('Forestry log metadata separates wood pages from orientation, including the final partial page',()=>{
    check(`
import runpy
wood=runpy.run_path('scripts/e2-hives.py')['wood']
for i,axis in enumerate(('y','x','z','none')):
    assert wood(0,i*4)==('larch',axis)
    assert wood(5,i*4+2)==('maple',axis)
    assert wood(7,i*4)==('zebrawood',axis)
assert wood(3,3)==('cherry','y')
for page,meta in [(8,0),(2,-1),(0,16)]:
    try:
        wood(page,meta)
        raise AssertionError('invalid wood selector accepted')
    except ValueError:
        pass
`);
});

test('Forestry timber uses separate plank and slab page sizes and masks the upper slab bit',()=>{
    check(`
import runpy
timber=runpy.run_path('scripts/e2-hives.py')['timber']
assert timber('planks.0',15)==('cherry','planks','normal')
assert timber('planks.1',12)==('zebrawood','planks','normal')
assert timber('planks.fireproof.1',6)==('maple','planks','normal')
assert timber('slabs.1',15)==('cherry','slab','half=top')
assert timber('slabs.fireproof.3',12)==('zebrawood','slab','half=top')
assert timber('slabs.double.2',6)==('maple','double_slab','normal')
assert timber('fences.fireproof.1',9)==('ipe','fence',None)
assert timber('stairs.fireproof.pine',2)==('pine','stairs','facing=south,half=bottom,shape=straight')
assert timber('fence.gates.cherry',3)==('cherry','fence_gate','facing=east,in_wall=false,open=false')
assert timber('stairs.unknown',0) is None
`);
});

test('Hive adapter preserves source animation and light, wood axes, bark-only logs and pile geometry',()=>{
    check(`
import hashlib,io,json,runpy,tempfile,zipfile
from pathlib import Path
from PIL import Image
adapt=runpy.run_path('scripts/e2-hives.py')['adapt']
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
    jar=assets/'test.jar'
    rows={}
    def row(key,name,meta):
        rows['test:'+key]=dict(legacy=name,variant=meta)
    with zipfile.ZipFile(jar,'w') as source:
        def add(file,payload):
            source.writestr('assets/'+file,payload if isinstance(payload,bytes) else json.dumps(payload))
        magic=('curious','unusual','resonant','deep','infernal','oblivion')
        add('magicbees/blockstates/hiveblock.json',dict(variants={'hivetype='+v:dict(model='magicbees:'+v) for v in sorted(magic)}))
        for i,name in enumerate(magic):
            row(name,'magicbees:hiveblock',i)
            add('magicbees/models/block/'+name+'.json',dict(parent='block/cube_column',textures=dict(end='magicbees:blocks/top',side='magicbees:blocks/animated.3.side')))
        add('magicbees/textures/blocks/top.png',png('blue'))
        add('magicbees/textures/blocks/animated.3.side.png',png('red',2))
        add('magicbees/textures/blocks/animated.3.side.png.mcmeta',dict(animation=dict(frametime=2)))
        extra=('water','rock','nether','marble')
        add('extrabees/blockstates/hive.json',dict(defaults=dict(model='cube_column'),variants=dict(type={
            v:dict(textures=dict(side='extrabees:blocks/hive/test.0',end='extrabees:blocks/hive/test.1')) for v in sorted(extra)})))
        for i,name in enumerate(extra):
            row(name,'extrabees:hive',i)
        for i in range(2):
            add('extrabees/textures/blocks/hive/test.'+str(i)+'.png',png('green'))
        add('forestry/blockstates/arboriculture/log.json',dict(variants={'axis=x':dict(x=90,y=90,model='forestry:log_side'),
            'axis=none':dict(model='forestry:bark')}))
        add('forestry/models/block/log_side.json',dict(parent='block/cube_column',textures=dict(side='forestry:blocks/wood/bark.acacia',end='forestry:blocks/wood/heart.acacia')))
        add('forestry/models/block/bark.json',dict(parent='block/cube_all',textures=dict(all='forestry:blocks/wood/bark.acacia')))
        add('forestry/textures/blocks/wood/bark.maple.png',png('orange'))
        add('forestry/textures/blocks/wood/heart.maple.png',png('purple'))
        row('maple','forestry:logs.fireproof.5',6)
        row('bark','forestry:logs.5',14)
        row('pile','forestry:wood_pile',0)
        element={'from':[1,0,1],'to':[7,16,7],'faces':{'up':dict(texture='#top')}}
        add('forestry/blockstates/wood_pile.json',dict(variants=dict(normal=dict(model='forestry:pile'))))
        add('forestry/models/block/pile.json',dict(elements=[element],textures=dict(top='blocks/log_oak_top')))
    sha=hashlib.sha256(jar.read_bytes()).hexdigest()
    traits={k:{} for k in rows}
    for ns in ('forestry','magicbees','extrabees'):
        adapt(jar,rows,traits,assets,write,dict(namespace=ns,sha256=sha))
    assert all(row['hives'] and row['original']['archiveSha256']==sha for row in rows.values())
    for name,light in zip(magic+extra,(12,12,12,4,15,7,3,3,3,3)):
        key='test:'+name
        assert rows[key]['light']==traits[key]['light']==light
        assert rows[key]['original']['variant']==name
    assert traits['test:water']['surface']=='glass'
    def model(name):
        return json.loads((assets/'models/block'/(name+'.json')).read_text())
    def file(name,key):
        ref=model(name)['textures'][key].split(':')[1]
        return assets/'textures'/(ref+'.png')
    texture=file('deep','side')
    assert texture.read_bytes()==png('red',2)
    assert texture.stem=='source_'+hashlib.sha256(texture.read_bytes()).hexdigest()
    assert json.loads(texture.with_suffix('.png.mcmeta').read_text())['animation']['frametime']==2
    assert file('maple','side').read_bytes()==file('bark','all').read_bytes()==png('orange')
    assert file('maple','end').read_bytes()==png('purple')
    state=json.loads((assets/'blockstates/maple.json').read_text())['variants']['']
    assert state['x']==state['y']==90
    assert model('pile')['elements']==[element] and model('pile')['textures']['top']=='minecraft:block/oak_log_top'
`);
});
