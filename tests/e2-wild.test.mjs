// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('Wild plants, crop age, powered faces and Astral light sources preserve source metadata',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import hashlib, io, json, runpy, tempfile, zipfile
from pathlib import Path
from PIL import Image
module=runpy.run_path('scripts/e2-wild.py')
assert module['animation_data'](b'{"animation":{"frames":[0,1,2, ]}}')['animation']['frames']==[0,1,2]
select=module['selection']
assert [select('block_wild',i)['type'] for i in range(4)]==['canola','flax','rice','coffee']
assert select('block_rice',6) is None
assert select('block_tiny_torch',4)=='facing=north'
assert select('block_furnace_double',5)==dict(facing='west',on='true')
assert select('block_marble',2) is None
assert select('blockmarble',2)=='marbletype=pillar'
assert select('blockmarbleslab',8)=='half=top,marbletype=bricks'
assert select('blockmarblestairs',2)=='facing=south,half=bottom,shape=straight'
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    (root/'textures/block').mkdir(parents=True)
    out={}
    aa='actuallyadditions'
    astral='astralsorcery'
    ids={aa:{'block_wild':2,'block_rice':4,'block_grinder':1,'block_canola':6,'block_colored_lamp_on':8},
         astral:{'blockflarelight':4,'blockcustomflower':0,'blockmarble':2}}
    rows={'test:'+b:dict(legacy=n+':'+b,variant=m) for n,blocks in ids.items() for b,m in blocks.items()}
    traits={k:{} for k in rows}
    for ns in ids:
        path=root/(ns+'.jar')
        with zipfile.ZipFile(path,'w') as jar:
            prefix='assets/'+ns+'/'
            def data(stem,body):
                jar.writestr(prefix+stem+'.json',json.dumps(body))
            def sprite(stem):
                buf=io.BytesIO()
                Image.new('RGBA',(16,16),(len(stem),12,34,255)).save(buf,format='PNG')
                jar.writestr(prefix+'textures/blocks/'+stem+'.png',buf.getvalue())
                return ns+':blocks/'+stem
            if ns==aa:
                data('blockstates/block_wild',dict(defaults=dict(model='minecraft:cross'),
                    variants=dict(type=dict(rice=dict(textures=dict(cross=sprite('wild_rice')))))))
                data('blockstates/block_colored_lamp_on',dict(defaults=dict(model='minecraft:cube_all'),
                    variants=dict(type=dict(light_gray=dict(textures=dict(all=sprite('lamp')))))))
                data('blockstates/block_canola',dict(defaults=dict(model='minecraft:crop'),
                    variants=dict(age={'6':dict(textures=dict(crop=sprite('canola_stage')))})))
                data('blockstates/block_grinder',dict(defaults=dict(model='minecraft:cube_bottom_top',
                    textures=dict(side=sprite('body'),top='#side',bottom='#side')),
                    variants=dict(on={'true':dict(textures=dict(top=sprite('active')))})))
            else:
                for block,selector,parent in [('blockflarelight','color=yellow','block/cube_all'),
                                             ('blockcustomflower','flower=glow_flower','block/cross'),
                                             ('blockmarble','marbletype=pillar','block/block')]:
                    data('blockstates/'+block,dict(variants={selector:dict(model=ns+':'+block)}))
                    model=dict(parent=parent,textures={'cross' if block=='blockcustomflower' else 'all':sprite(block)})
                    if block=='blockmarble':
                        model['elements']=[{'from':[2,0,2],'to':[14,16,14],'faces':dict(up=dict(texture='#all'))}]
                    data('models/block/'+block,model)
        spec=dict(namespace=ns,sha256=hashlib.sha256(path.read_bytes()).hexdigest())
        module['adapt'](path,rows,traits,root,out.__setitem__,spec)
    assert rows['test:block_wild']['wild']
    assert 'textures/blocks/wild_rice.png' in rows['test:block_wild']['original']['resources']
    assert 'wild' not in rows['test:block_rice']
    assert traits['test:block_canola']['surface']=='plant'
    assert traits['test:block_colored_lamp_on']['light']==15
    assert traits['test:block_grinder']['light']==12
    grinder=out[root/'models/block/block_grinder.json']['textures']
    assert grinder['top']!=grinder['side']==grinder['bottom']
    assert traits['test:blockflarelight']==dict(surface='fixture_light',light=15)
    assert traits['test:blockcustomflower']['light']==3
    assert out[root/'models/block/blockmarble.json']['elements'][0]['from']==[2,0,2]
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
