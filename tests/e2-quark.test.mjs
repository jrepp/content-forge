// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

function check(source){
    const result=spawnSync(uvCommand,[...uvPython,'-c',source],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
}

test('Quark metadata resolves stone enum order, root masks and leaf flags',()=>{
    check(`
import runpy
selector=runpy.run_path('scripts/e2-quark.py')['selector']
assert selector('world_stone_pavement',0)=='variant=stone_granite_pavement'
assert selector('world_stone_bricks',7)=='variant=stone_slate_bricks'
assert selector('slate',1)=='variant=stone_slate_smooth'
assert selector('jasper',0)=='variant=stone_jasper'
assert selector('biome_cobblestone',2)=='variant=cobbed_stone'
assert selector('roots',9)=='east=true,north=false,south=true,up=false,west=false'
assert selector('roots',6)=='east=false,north=true,south=false,up=false,west=true'
assert selector('spruce_button',13)=='facing=east,powered=true'
assert selector('stone_speleothem',2)=='size=big'
for flags in (0,4,8,12):
    assert selector('variant_leaves',flags)=='variant=swamp_leaves'
    assert selector('variant_leaves',flags|1)=='variant=sakura_leaves'
try:
    selector('crystal',-1)
    raise AssertionError('negative index accepted')
except ValueError:
    pass
`);
});

test('Quark adapter preserves root geometry, animated crystal light and tinted leaf alpha',()=>{
    check(`
import hashlib,io,json,runpy,tempfile,zipfile
from pathlib import Path
from PIL import Image
adapt=runpy.run_path('scripts/e2-quark.py')['adapt']
with tempfile.TemporaryDirectory() as directory:
    assets=Path(directory)
    for name in ('models/block','blockstates','textures/block'):
        (assets/name).mkdir(parents=True)
    def write(path,payload):
        path.write_text(json.dumps(payload))
    def png(frames=1):
        out=io.BytesIO()
        Image.new('RGBA',(16,16*frames),(255,255,255,77)).save(out,format='PNG')
        return out.getvalue()
    jar=assets/'sample.jar'
    with zipfile.ZipFile(jar,'w') as source:
        def add(file,payload):
            source.writestr('assets/quark/'+file,payload if isinstance(payload,bytes) else json.dumps(payload))
        add('textures/blocks/leaf.png',png())
        add('textures/blocks/red.png',png(2))
        add('textures/blocks/red.png.mcmeta',dict(animation=dict(frametime=3)))
        add('blockstates/variant_leaves.json',dict(variants={'variant=swamp_leaves':dict(model='quark:swamp')}))
        add('models/block/swamp.json',dict(parent='block/leaves',textures=dict(all='quark:blocks/leaf')))
        add('blockstates/crystal.json',dict(defaults=dict(model='minecraft:cube_all'),
            variants={'variant=crystal_red':[dict(textures=dict(all='quark:blocks/red'))]}))
        add('blockstates/roots.json',dict(defaults=dict(textures=dict(all='quark:blocks/leaf')),
            variants={'east=true,north=false,south=false,up=false,west=false':dict(model='quark:root',y=270)}))
        element={'from':[0,0,15],'to':[16,16,15],'faces':{'south':dict(texture='#all')}}
        add('models/block/root.json',dict(ambientocclusion=False,elements=[element],textures=dict(particle='#all')))
        add('blockstates/custom_chest.json',dict(variants=dict(normal=dict(model='quark:chest'))))
    rows={'test:'+name:dict(legacy='quark:'+name,variant=meta)
          for name,meta in [('crystal',1),('variant_leaves',12),('roots',8),('custom_chest',0)]}
    traits={k:{} for k in rows}
    sha=hashlib.sha256(jar.read_bytes()).hexdigest()
    adapt(jar,rows,traits,assets,write,dict(sha256=sha))
    assert 'quark' not in rows['test:custom_chest']
    assert rows['test:crystal']['quark'] and rows['test:crystal']['original']['archiveSha256']==sha
    assert rows['test:crystal']['light']==traits['test:crystal']['light']==11
    assert traits['test:crystal']['surface']=='glass'
    def read(path):
        return json.loads((assets/(path+'.json')).read_text())
    def file(name):
        tex=read('models/block/'+name)['textures']['all'].split(':')[1]
        return assets/'textures'/(tex+'.png')
    image=file('crystal')
    assert image.read_bytes()==png(2)
    assert image.stem=='source_'+hashlib.sha256(png(2)).hexdigest()
    assert json.loads(image.with_suffix('.png.mcmeta').read_text())['animation']['frametime']==3
    with Image.open(file('variant_leaves')) as leaf:
        assert leaf.getpixel((1,1))==(106,112,57,77)
    assert read('blockstates/roots')['variants']['']['y']==270
    root=read('models/block/roots')
    assert not root['ambientocclusion'] and root['elements']==[element]
    assert root['textures']['particle']==root['textures']['all']
    assert file('roots').read_bytes()==png()
`);
});

test('Quark pairs match species across chunks, preserve facing and split the shell and lock',()=>{
    check(`
import io,json,runpy,tempfile,zipfile
from pathlib import Path
from PIL import Image
q=runpy.run_path('scripts/e2-quark.py')
saved=q['SavedVisuals']()
def add(x,wood='birch',world='one'):
    saved.add(Path(world),dict(id='quark:quark_chest',type=wood,x=x,y=32,z=8))
add(16)
add(15)
add(17,'spruce')
add(15,world='two')
add(42,'unsupported')
assert list(saved.rows())==[
    (Path('one/furnishings'),[15,32,8,4,'quark_chest']),
    (Path('one/furnishings'),[16,32,8,5,'quark_chest']),
    (Path('one/furnishings'),[17,32,8,0,'quark_chest']),
    (Path('two/furnishings'),[15,32,8,3,'quark_chest'])]
add(14)
assert all(row[3]%3==0 for _,row in saved.rows())
with tempfile.TemporaryDirectory() as tmp:
    assets=Path(tmp)
    for folder in ['models/block','textures/block','blockstates']:
        (assets/folder).mkdir(parents=True)
    jar=assets/'fixture.jar'
    with zipfile.ZipFile(jar,'w') as source:
        for i,wood in enumerate(q['WOODS']):
            for suffix,width in [('',64),('_double',128)]:
                data=io.BytesIO()
                Image.new('RGBA',(width,64),(i,50,100,255)).save(data,format='PNG')
                source.writestr('assets/quark/textures/blocks/chests/'+wood+suffix+'.png',data.getvalue())
    rows={'test:c'+str(m):dict(legacy='quark:custom_chest',variant=m) for m in range(2,6)}
    traits={k:{} for k in rows}
    q['adapt'](jar,rows,traits,assets,lambda p,v:p.write_text(json.dumps(v)),dict(sha256='a'*64))
    for meta,yaw in [(2,0),(3,180),(4,270),(5,90)]:
        name='c'+str(meta)
        entry=rows['test:'+name]
        assert entry['partStates']==15 and len(entry['original']['textures'])==10
        assert traits['test:'+name]['surface']=='quark_chest'
        states=json.loads((assets/'blockstates'/(name+'.json')).read_text())['variants']
        def model(part):
            state=states['part='+str(part)]
            assert state['y']==yaw
            return json.loads((assets/'models'/(state['model'].split(':')[1]+'.json')).read_text())
        assert model(0)['elements'][0]['from']==[1,0,1]
        assert model(0)['elements'][1]['to']==[15,14,15]
        west,east=(model(4),model(5)) if meta in (2,5) else (model(5),model(4))
        for a,b in zip(west['elements'],east['elements']):
            assert a['to'][0]==16 and b['from'][0]==0
            assert 'east' not in a['faces'] and 'west' not in b['faces']
            assert a['faces']['north']['uv'][0]==b['faces']['north']['uv'][2]
        for part in range(15):
            texture=model(part)['textures']['chest']
            with Image.open(assets/'textures'/(texture.split(':')[1]+'.png')) as sprite:
                assert sprite.width==sprite.height==(128 if part%3 else 64)
                assert sprite.getpixel((0,0))[0]==part//3
                if part%3:
                    assert sprite.getpixel((0,64))[3]==0
`);
});
