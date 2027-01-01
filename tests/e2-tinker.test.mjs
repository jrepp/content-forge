// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('TConstruct decodes island soil and foliage independently, preserves vine sides and animated slime levels',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
from pathlib import Path
import hashlib, io, runpy, tempfile, zipfile
from PIL import Image
adapt=runpy.run_path('scripts/e2-tinker.py')['adapt']
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    (root/'textures/block').mkdir(parents=True)
    path=root/'fixture.jar'
    meta=b'{"animation":{"frametime":2}}'
    with zipfile.ZipFile(path,'w') as jar:
        def add(stem,rgba=(255,255,255,255),animated=False):
            buf=io.BytesIO()
            image=Image.new('RGBA',(16,32 if animated else 16),rgba)
            if animated:
                image.putpixel((0,16),(0,0,0,255))
            image.save(buf,format='PNG')
            name='assets/tconstruct/textures/blocks/'+stem+'.png'
            jar.writestr(name,buf.getvalue())
            if animated:
                jar.writestr(name+'.mcmeta',meta)
        add('slime/slimedirt_purple',(25,50,75,255))
        add('slime/slimegrass_overlay',(255,255,255,0))
        add('slime/slimegrass_top')
        add('slime/slimeblock_magma',(210,90,0,255))
        add('slime/slimeleaves')
        add('slime/slimevine_mid')
        add('fluids/liquid',animated=True)
        add('fluids/liquid_flow',animated=True)
    ids={'slime_dirt':2,'slime_grass':8,'slime_leaves':10,'slime_congealed':4,
         'slime_vine_blue_mid':9,'blueslime':5,'purpleslime':0,'ore':0,'unknown':1}
    rows={'test:'+k:dict(legacy='tconstruct:'+k,variant=v) for k,v in ids.items()}
    traits={k:{} for k in rows}
    out={}
    digest=hashlib.sha256(path.read_bytes()).hexdigest()
    adapt(path,rows,traits,root,out.__setitem__,dict(sha256=digest))
    def model(block):
        assert rows['test:'+block]['original']['archiveSha256']==digest
        return out[root/'models/block'/(block+'.json')]
    def png(block,slot='all'):
        ref=model(block)['textures'][slot]
        output=root/'textures'/(ref.split(':')[1]+'.png')
        assert ref.endswith(hashlib.sha256(output.read_bytes()).hexdigest())
        return output
    def pixel(block,slot='all'):
        return Image.open(png(block,slot)).getpixel((0,0))
    assert pixel('slime_dirt')==pixel('slime_grass','side')==pixel('slime_grass','bottom')==(25,50,75,255)
    assert pixel('slime_grass','top')==(169,45,255,255)
    assert pixel('slime_congealed')==(210,90,0,255)
    assert pixel('slime_leaves')==(208,152,0,255)
    faces=model('slime_vine_blue_mid')['elements']
    assert [e['from'] for e in faces]==[[0,0,15.2],[15.2,0,0]]
    assert traits['test:slime_vine_blue_mid']['surface']=='plant'
    assert traits['test:blueslime']['surface']=='liquid'
    assert model('blueslime')['elements'][0]['to']==[16,6,16]
    assert model('purpleslime')['elements'][0]['to']==[16,16,16]
    assert pixel('blueslime','still')==(103,240,245,239)
    assert pixel('purpleslime','flow')==(210,54,255,239)
    flow=png('blueslime','flow')
    assert flow.with_suffix('.png.mcmeta').read_bytes()==meta
    assert Image.open(flow).getpixel((0,16))==(0,0,0,239)
    assert {k for k,v in rows.items() if not v.get('tinker')}=={'test:ore','test:unknown'}
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
