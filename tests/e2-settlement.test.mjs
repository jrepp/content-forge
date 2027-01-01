// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('Settlement preserves three-dimensional lens and lantern models, rack orientation, linked fences and turbine metadata',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import hashlib, io, json, runpy, tempfile, zipfile
from pathlib import Path
from PIL import Image
module=runpy.run_path('scripts/e2-settlement.py')
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    (root/'textures/block').mkdir(parents=True)
    out={}
    samples={'environmentaltech':{'laser_lens_colored':10},'minecolonies':{'blockminecoloniesrack':1},
             'torchmaster':{'feral_flare_lantern':3},'gardenstuff':{'metal_fence':3},
             'mekanismgenerators':{'generator':10},'rustic':{'ironwood_doubleslab':1}}
    rows={'test:'+b:dict(legacy=n+':'+b,variant=m) for n,blocks in samples.items() for b,m in blocks.items()}
    prior=dict(archiveSha256='prior')
    rows['test:ironwood_doubleslab']['original']=prior
    rows['test:custom']=dict(legacy='mekanismgenerators:generator',variant=6)
    traits={k:{} for k in rows}
    for ns in samples:
        path=root/(ns+'.jar')
        with zipfile.ZipFile(path,'w') as jar:
            prefix='assets/'+ns+'/'
            def data(stem,body):
                jar.writestr(prefix+stem+'.json',json.dumps(body))
            buf=io.BytesIO()
            Image.new('RGBA',(16,16),(255,255,255,255)).save(buf,format='PNG')
            jar.writestr(prefix+'textures/blocks/base.png',buf.getvalue())
            ref=ns+':blocks/base'
            def part(name,low,high):
                data('models/block/'+name,dict(textures=dict(tex=ref),elements=[
                    {'from':low,'to':high,'faces':dict(north=dict(texture='#tex'))}]))
            if ns=='environmentaltech':
                data('blockstates/laser_lens_colored',dict(variants={'color=purple':dict(model=ns+':lens')}))
                part('lens',[0,0,0],[16,16,16])
            elif ns=='torchmaster':
                data('blockstates/feral_flare_lantern',dict(defaults=dict(model=ns+':light',textures=dict(tex=ref)),
                    variants=dict(facing=dict(south=dict(submodel=dict(pin=dict(model=ns+':pin',x=90)))))))
                part('light',[4,2,4],[12,14,12])
                part('pin',[6,0,6],[10,1,10])
            elif ns=='gardenstuff':
                part('fence/wrought_iron_post',[7,0,7],[9,16,9])
                part('fence/wrought_iron_side_3_topbottom',[7,0,0],[9,16,7])
            elif ns=='minecolonies':
                data('blockstates/blockminecoloniesrack',dict(variants=dict(facing=dict(west=dict(y=0)),
                     variant=dict(blockrackemptysingle=dict(model=ns+':rack')))))
                part('rack',[0,0,0],[16,16,16])
            elif ns=='mekanismgenerators':
                data('blockstates/turbine_casing',dict(defaults=dict(model='mekanism:basic_cube',textures=dict(all=ref))))
        spec=dict(namespace=ns,sha256=hashlib.sha256(path.read_bytes()).hexdigest())
        module['adapt'](path,rows,traits,root,out.__setitem__,spec)
    def model(stem):
        return out[root/'models/block'/(stem+'.json')]
    lamp=model('feral_flare_lantern')['elements']
    assert lamp[0]['from']==[4,2,4] and lamp[1]['from']==[6,6,15]
    assert traits['test:feral_flare_lantern']['light']==15
    assert traits['test:metal_fence']['surface']=='screen'
    assert len(out[root/'blockstates/metal_fence.json']['variants'])==16
    assert len(model('metal_fence_links_15')['elements'])==5
    assert model('metal_fence_links_2')['elements'][1]['from']==[9,0,7]
    assert out[root/'blockstates/blockminecoloniesrack.json']['variants']['']['y']==0
    assert 'blockstates/turbine_casing.json' in rows['test:generator']['original']['resources']
    assert 'settlement' not in rows['test:custom']
    assert rows['test:ironwood_doubleslab']['original'] is prior
    assert 'settlement' not in rows['test:ironwood_doubleslab']
    tint=model('laser_lens_colored')['textures']['tex']
    image=Image.open(root/'textures'/(tint.split(':')[1]+'.png'))
    assert image.getpixel((0,0))==(137,50,184,255)
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
