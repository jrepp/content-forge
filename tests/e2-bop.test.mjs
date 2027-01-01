// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('BOP saved enum indices, coarse soil, double plants and vine faces are order-independent',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import runpy
adapter=runpy.run_path('scripts/e2-bop.py')
selector=adapter['selector']
assert selector('grass', 1)=='snowy=false,variant=overgrown_stone'
assert selector('dirt', 9)=='coarse=true,variant=sandy'
assert selector('farmland_0', 14)=='moisture=7,variant=loamy'
assert selector('double_plant', 10)=='half=upper,variant=eyebulb'
assert selector('flower_1', 3)=='variant=miners_delight'
assert selector('plant_1', 6)=='variant=tinycactus'
assert selector('gem_ore', 7)=='variant=amber'
assert selector('fir_stairs', 2)=='facing=south,half=bottom,shape=straight'
for block in ('ivy','willow_vine'):
    assert len({selector(block,i) for i in range(1,16)})==15
    assert selector(block,5)=='east=false,north=true,south=true,up=false,west=false'
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('BOP adapter preserves reviewed tree models and stages animated fluids, lit coral and grass overlays',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import hashlib,io,json,runpy,tempfile,zipfile
from pathlib import Path
from PIL import Image
adapter=runpy.run_path('scripts/e2-bop.py')
with tempfile.TemporaryDirectory() as folder:
    root=Path(folder)
    for sub in ('models/block','blockstates','textures/block'):
        (root/sub).mkdir(parents=True)
    def write(file,obj):
        file.write_text(json.dumps(obj))
    def png(color,frames=1):
        buffer=io.BytesIO()
        Image.new('RGBA',(16,16*frames),color).save(buffer,'PNG')
        return buffer.getvalue()
    jar=root/'sample.jar'
    with zipfile.ZipFile(jar,'w') as z:
        def add(name,obj):
            z.writestr('assets/biomesoplenty/'+name,obj if isinstance(obj,bytes) else json.dumps(obj))
        add('blockstates/grass.json',{'variants':{
            'snowy=false,variant=overgrown_stone':[{'model':'biomesoplenty:stone'}],
            'snowy=false,variant=spectral_moss':{'model':'biomesoplenty:unused'}}})
        add('models/block/stone.json',dict(parent='block/grass',textures={
            'bottom':'blocks/stone','top':'blocks/grass_top','side':'biomesoplenty:blocks/rock',
            'overlay':'biomesoplenty:blocks/mask'}))
        add('textures/blocks/grass_top.png',png('white'))
        add('textures/blocks/rock.png',png('gray'))
        add('textures/blocks/mask.png',png((255,255,255,128)))
        add('blockstates/coral.json',{'variants':{'variant=glowing':{'model':'biomesoplenty:coral'}}})
        add('models/block/coral.json',dict(parent='block/cross',textures={'cross':'biomesoplenty:blocks/coral'}))
        add('textures/blocks/coral.png',png('red'))
        liquid=png('orange',2)
        add('textures/blocks/honey_still.png',liquid)
        add('textures/blocks/honey_still.png.mcmeta',{'animation':{'frametime':5}})
    sha=hashlib.sha256(jar.read_bytes()).hexdigest()
    spec={'sha256':sha}
    rows={'test:'+k:dict(legacy='biomesoplenty:'+k,variant=v) for k,v in
          (('grass',1),('coral',3),('honey',1),('leaves_1',7))}
    leaf=rows['test:leaves_1']
    leaf['original']={'archiveSha256':sha}
    original=root/'models/block/leaves_1.json'
    original.write_text('preserved')
    traits={k:{} for k in rows}
    adapter['adapt'](jar,rows,traits,root,write,spec)
    assert all(row['bop'] and row['original']['archiveSha256']==sha for row in rows.values())
    assert traits['test:coral']==dict(surface='aquatic',light=10)
    assert original.read_text()=='preserved'
    grass=json.loads((root/'models/block/grass.json').read_text())
    assert grass['textures']['bottom']=='minecraft:block/stone'
    top=root/'textures'/(grass['textures']['top'].split(':')[1]+'.png')
    assert Image.open(top).getpixel((0,0))==(118,181,75,255)
    liquid_path=root/'textures/block'/('source_'+hashlib.sha256(liquid).hexdigest()+'.png')
    assert liquid_path.read_bytes()==liquid
    assert json.loads(liquid_path.with_suffix('.png.mcmeta').read_text())['animation']['frametime']==5
    try:
        adapter['adapt'](jar,{'test:leaves_1':leaf},traits,root,write,{'sha256':'wrong'})
        raise AssertionError('unexpected tree provenance accepted')
    except ValueError as error:
        assert 'archive mismatch' in str(error)
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
