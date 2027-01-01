// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('Utility models keep door aliases, edge art, visible wand sprites, panel rotation and powercell materials',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import hashlib, io, json, runpy, tempfile, zipfile
from pathlib import Path
from PIL import Image
adapt=runpy.run_path('scripts/e2-utility-surfaces.py')['adapt']
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    (root/'textures/block').mkdir(parents=True)
    out={}
    samples={'engineersdoors':[('door_steel',1),('door_steel',0),('door_steel',8)],
             'advancedrocketry':[('oxygenvent',13),('launchpad',0),('rocketmotor',0)],
             'notenoughwands':[('lightblock',0)],'rftools':[('powercell_simple',0)]}
    rows={'test:'+b+str(m):dict(legacy=n+':'+b,variant=m,shape='cube') for n,blocks in samples.items() for b,m in blocks}
    traits={k:{} for k in rows}
    for ns in samples:
        path=root/(ns+'.jar')
        with zipfile.ZipFile(path,'w') as jar:
            prefix='assets/'+ns+'/'
            def data(stem,body):
                jar.writestr(prefix+stem+'.json',json.dumps(body))
            def sprite(stem,red=100,animated=False):
                buf=io.BytesIO()
                image=Image.new('RGB',(16,96 if animated else 16),(red,50,0))
                if animated:
                    image.putpixel((0,0),(0,0,0))
                    jar.writestr(prefix+'textures/blocks/'+stem+'.png.mcmeta','{"animation":{"frametime":3}}')
                image.save(buf,format='PNG')
                jar.writestr(prefix+'textures/blocks/'+stem+'.png',buf.getvalue())
                return ns+':blocks/'+stem
            if ns=='engineersdoors':
                edge=sprite('door_edge_steel')
                for slot,half in [('ll','lower'),('ul','upper')]:
                    face=sprite('door_steel_'+half,150)
                    data('models/block/door/steel_'+slot,dict(parent=ns+':block/door/ed_'+slot,textures=dict(face=face,edge=edge)))
                    data('models/block/door/ed_'+slot,dict(elements=[{'from':[0,0,0],'to':[3,16,16],
                        'faces':dict(north=dict(texture='#edge'),west=dict(texture='#face'))}]))
            elif ns=='notenoughwands':
                sprite('light',animated=True)
            elif ns=='advancedrocketry':
                for name,selector in [('oxygenvent','facing=east,state=true'),('launchpad','type=all')]:
                    data('blockstates/'+name,dict(variants={selector:dict(model=ns+':'+name,y=90)}))
                    if name=='oxygenvent':
                        data('models/block/'+name,dict(parent='block/orientable',textures=dict(top=sprite(name),side=sprite('side'),front=sprite('front'))))
                    else:
                        data('models/block/'+name,dict(parent='block/cube_all',textures=dict(all=sprite(name))))
            elif ns=='rftools':
                simple=sprite('simple',200)
                data('blockstates/powercell_simple',dict(defaults=dict(textures={'#side.png':simple,'particle':simple})))
                jar.writestr(prefix+'models/block/powercell.mtl','newmtl side.png\\nmap_Kd rftools:blocks/not_selected')
                jar.writestr(prefix+'models/block/powercell.obj','''mtllib powercell.mtl
usemtl side.png
v 0 1 1
v 0 0 1
v 1 0 1
v 1 1 1
vt 0 1
vt 0 0
vt 1 0
vt 1 1
f 1/1 2/2 3/3 4/4
''')
        spec=dict(namespace=ns,sha256=hashlib.sha256(path.read_bytes()).hexdigest())
        adapt(path,rows,traits,root,out.__setitem__,spec)
    def model(stem):
        return out[root/'models/block'/(stem+'.json')]
    assert traits['test:door_steel1']['canonical']=='test:door_steel0'
    assert rows['test:door_steel8']['door']=='upper_marker'
    door=model('door_steel0_upper')
    assert door['textures']['edge']!=door['textures']['face']
    assert door['elements'][0]['faces']['north']['texture']=='#edge'
    assert traits['test:lightblock0']==dict(surface='fixture_light',light=15)
    light=model('lightblock0')
    assert len(light['elements'])==3 and all(len(e['faces'])==2 for e in light['elements'])
    file=root/'textures'/(light['textures']['light'].split(':')[1]+'.png')
    image=Image.open(file)
    assert image.size==(16,96) and image.getpixel((0,0))==(0,0,0,0)
    assert image.getpixel((1,80))==(255,128,0,100)
    assert json.loads(file.with_suffix('.png.mcmeta').read_text())['animation']['frametime']==3
    assert out[root/'blockstates/oxygenvent13.json']['variants']['']['y']==90
    assert model('oxygenvent13')['textures']['bottom']==model('oxygenvent13')['textures']['top']
    assert model('launchpad0')['parent']=='minecraft:block/cube_all'
    assert not rows['test:rocketmotor0'].get('utility')
    cell=model('powercell_simple0')
    assert cell['textures']['side']==cell['textures']['particle']
    assert cell['elements'][0]['faces']['south']['uv']==[0,0,16,16]
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
