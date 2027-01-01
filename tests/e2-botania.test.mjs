// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('Botania translates tall flower halves, mushroom light, special flower tiles and altar slots',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
from pathlib import Path
import hashlib, io, json, runpy, tempfile, zipfile
from PIL import Image
module=runpy.run_path('scripts/e2-botania.py')
flower=module['saved_flower']
for stem,index in [('endoflame',1),('puredaisy',2),('unknown',None)]:
    assert flower({'id':'botania:specialflower','subTileName':stem,'subTileCmp':{'private':1}})==index
assert flower({'id':'other:specialflower','subTileName':'endoflame'}) is None
assert flower({'id':'botania:specialflower'}) is None
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    (root/'textures/block').mkdir(parents=True)
    path=root/'fixture.jar'
    prefix='assets/botania/'
    refs={}
    with zipfile.ZipFile(path,'w') as jar:
        def add(name,body):
            jar.writestr(prefix+name+'.json',json.dumps(body))
        def sprite(stem):
            buf=io.BytesIO()
            Image.new('RGBA',(16,16),(len(refs)+1,100,75,255)).save(buf,format='PNG')
            raw=buf.getvalue()
            jar.writestr(prefix+'textures/blocks/'+stem+'.png',raw)
            refs[stem]='forge_unification:block/source_'+hashlib.sha256(raw).hexdigest()
            return 'botania:blocks/'+stem
        for stem in ['specialflower','endoflame','puredaisy']:
            state='basemodel' if stem=='specialflower' else 'normal'
            add('blockstates/'+stem,dict(variants={state:[dict(textures=dict(cross=sprite(stem)))]}))
        for i,selector in [(1,'df_variant=white,half=lower'),(2,'df_variant=black,half=upper')]:
            stem='doubleflower'+str(i)
            add('blockstates/'+stem,dict(variants={selector:[dict(textures=dict(cross=sprite(stem)))]}))
        add('blockstates/mushroom',dict(variants={'color=silver':dict(model='botania:silver')}))
        add('models/block/silver',dict(parent='minecraft:block/cross',textures=dict(cross=sprite('silver'))))
        add('blockstates/runealtar',dict(variants=dict(normal=dict(model='botania:altar'))))
        add('models/block/altar',dict(textures=dict(bottom=sprite('bottom')),elements=[
            {'from':[0,0,0],'to':[16,4,16],'faces':{'down':{'texture':'bottom'}}}]))
        add('blockstates/felpumpkin',dict(variants={'facing=south':dict(model='botania:pumpkin')}))
        add('models/block/pumpkin',dict(parent='minecraft:block/orientable',textures=dict(
            front=sprite('face'),side='minecraft:blocks/pumpkin_side',top='minecraft:blocks/pumpkin_top')))
    ids={'felpumpkin':0,'doubleflower1':0,'doubleflower2':15,'mushroom':8,'runealtar':0,'specialflower':0,'unknown':1}
    rows={'test:'+k:dict(legacy='botania:'+k,variant=v) for k,v in ids.items()}
    traits={k:{} for k in rows}
    out={}
    digest=hashlib.sha256(path.read_bytes()).hexdigest()
    module['adapt'](path,rows,traits,root,out.__setitem__,dict(sha256=digest))
    def model(stem):
        return out[root/'models/block'/(stem+'.json')]
    for stem in ('doubleflower1','doubleflower2'):
        assert model(stem)['textures']['cross']==refs[stem]
    assert model('felpumpkin')['textures']['bottom']=='minecraft:block/pumpkin_top'
    assert model('runealtar')['elements'][0]['faces']['down']['texture']=='#bottom'
    assert traits['test:mushroom']['light']==rows['test:mushroom']['light']==3
    assert model('mushroom')['textures']['cross']==refs['silver']
    assert traits['test:specialflower']['surface']=='botania_flower'
    entry=rows['test:specialflower']
    assert entry['botaniaFlower'] and entry['botania'] and entry['family']=='plant'
    assert entry['original']['archiveSha256']==digest
    assert not rows['test:unknown'].get('botania')
    states=out[root/'blockstates/specialflower.json']['variants']
    for i,stem in enumerate(['specialflower','endoflame','puredaisy']):
        suffix='_flower_'+str(i) if i else ''
        assert states['flower='+str(i)]['model']=='forge_unification:block/specialflower'+suffix
        assert model('specialflower'+suffix)['textures']['cross']==refs[stem]
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
