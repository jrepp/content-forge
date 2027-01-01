// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

function check(source){
    const result=spawnSync(uvCommand,[...uvPython,'-c',source],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
}

test('Chisel extras follow registration order and clamp only within an existing page',()=>{
    check(`
import runpy
resolve=runpy.run_path('scripts/e2-chisel-extras.py')['resolve']
assert resolve('glowstone1',0)==('glowstone','mosaic')
assert resolve('glowstone2',15)==('glowstone','neon-panel')
assert resolve('glasspane1',15)==('glasspane','japanese2')
assert resolve('glass',0)==('glass','terrain-glassbubble')
assert resolve('planks-dark-oak',15)==('planks-dark-oak','chaotic')
assert resolve('quartz1',8)==('quartz','bricks-solid')
assert resolve('prismarine2',1)==('prismarine','bricks-small')
assert resolve('bookshelf_darkoak',0)==('bookshelf_darkoak','rainbow')
assert resolve('prismarine1',11) is None
assert resolve('glass2',0) is None
assert resolve('glowstone',16) is None
assert resolve('dirt',-1) is None
`);
});

test('Chisel extras preserve animated layered faces, pane particles and glowstone luminance',()=>{
    check(`
import hashlib,io,json,runpy,tempfile,zipfile
from pathlib import Path
from PIL import Image
adapt=runpy.run_path('scripts/e2-chisel-extras.py')['adapt']
with tempfile.TemporaryDirectory() as directory:
    assets=Path(directory)
    for name in ('models/block','textures/block'):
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
            source.writestr('assets/chisel/'+file,payload if isinstance(payload,bytes) else json.dumps(payload))
        add('textures/blocks/light.png',png('yellow'))
        add('textures/blocks/base.png',png('red',2))
        add('textures/blocks/base.png.mcmeta',dict(animation=dict(frametime=5,interpolate=True),ctm=dict(type='CTM')))
        add('blockstates/voidstone/animated.json',dict(defaults=dict(model='chisel:layers',textures=dict(bot='chisel:blocks/base',particle='#top')),
            variants=dict(smooth=[dict(textures=dict(top='chisel:blocks/light'))])))
        def face(slot):
            return {'from':[0,0,0],'to':[16,16,16],'faces':{'north':dict(texture='#'+slot)}}
        add('models/block/layers.json',dict(ambientocclusion=False,elements=[face('bot'),face('top')]))
        add('blockstates/glowstone.json',dict(defaults=dict(model='cube_all'),variants={'neon-panel':[dict(textures=dict(all='chisel:blocks/light'))]}))
        add('blockstates/glasspane/japanese2.json',dict(defaults=dict(textures=dict(edge='chisel:blocks/light',pane='chisel:blocks/base')),
            variants={'east=false,north=false,south=false,west=false':dict(model='chisel:pane/post')}))
        add('models/block/pane/post.json',dict(textures=dict(particle='#pane'),elements=[face('edge')]))
    rows={'test:'+name:dict(legacy='chisel:'+name,variant=meta) for name,meta in
          [('energizedvoidstone',2),('glowstone2',15),('glasspane1',15)]}
    traits={k:{} for k in rows}
    sha=hashlib.sha256(jar.read_bytes()).hexdigest()
    adapt(jar,rows,traits,assets,write,dict(namespace='chisel',sha256=sha))
    assert all(r['chisel_extras'] and r['original']['archiveSha256']==sha for r in rows.values())
    assert rows['test:glowstone2']['light']==traits['test:glowstone2']['light']==15
    assert rows['test:energizedvoidstone']['chisel']=='smooth'
    def model(name):
        return json.loads((assets/'models/block'/(name+'.json')).read_text())
    body=model('energizedvoidstone')
    assert body['elements']==[face('bot'),face('top')] and not body['ambientocclusion']
    assert body['textures']['particle']==body['textures']['top']
    assert body['textures']['bot']==model('glasspane1')['textures']['particle']
    image=assets/'textures'/(body['textures']['bot'].split(':')[1]+'.png')
    assert image.read_bytes()==png('red',2)
    assert json.loads(image.with_suffix('.png.mcmeta').read_text())==dict(animation=dict(frametime=5,interpolate=True))
`);
});

test('UCW transfer preserves alpha, reproduces an identity mapping, and distinguishes plank chroma',()=>{
    check(`
import runpy,io
from PIL import Image
adapter=runpy.run_path('scripts/e2-chisel-extras.py')
lab=adapter['lab']
recolor=adapter['recolor']
colors=[(12,56,98,45),(232,190,114,220)]*128
sprite=Image.new('RGBA',(16,16))
sprite.putdata(colors)
basis=list(map(lab,colors))
for mode in ('none','plank'):
    with Image.open(io.BytesIO(recolor(sprite,basis,basis,basis,mode))) as image:
        assert list(image.getdata())==colors
overlay=list(reversed(basis))
direct=recolor(sprite,basis,overlay,basis,'none')
plank=recolor(sprite,basis,overlay,basis,'plank')
assert direct!=plank
with Image.open(io.BytesIO(direct)) as image:
    assert image.getpixel((0,0))[3]==45
`);
});
