// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('Mekanism static models preserve saved metadata, machine faces, glass and invisible bounds',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import hashlib, io, json, runpy, tempfile, zipfile
from pathlib import Path
from PIL import Image
driver=runpy.run_path('scripts/e2-adapters.py')
adapt=driver['adapt']
spec=next(s for s in driver['definitions']() if s['namespace']=='mekanism')
adapt.__globals__['definitions']=lambda:[spec]
with tempfile.TemporaryDirectory() as temp:
    root=Path(temp)
    (root/'textures/block').mkdir(parents=True)
    (root/'jars').mkdir()
    jar=root/'jars'/spec['archive']
    refs={}
    with zipfile.ZipFile(jar,'w') as archive:
        def doc(name,body):
            archive.writestr('assets/mekanism/'+name+'.json',json.dumps(body))
        for i,stem in enumerate(('OsmiumOre','CopperOre','TinOre','steel','front','glass','casing')):
            buf=io.BytesIO()
            Image.new('RGB',(16,16),(10,i,120)).save(buf,format='PNG')
            archive.writestr('assets/mekanism/textures/blocks/'+stem.lower()+'.png',buf.getvalue())
            refs[stem]='forge_unification:block/source_'+hashlib.sha256(buf.getvalue()).hexdigest()
        doc('models/block/basic_cube',dict(parent='block/cube_all'))
        doc('blockstates/oreblock',dict(defaults=dict(model='mekanism:basic_cube'),
            variants=dict(type={name:dict(textures=dict(all='mekanism:blocks/'+name.title()+'Ore'))
                                for name in ('osmium','copper','tin')})))
        def state(name,model,**textures):
            doc('blockstates/'+name,dict(defaults=dict(model='mekanism:'+model,
                textures={key:'mekanism:blocks/'+path for key,path in textures.items()})))
        state('structural_glass','basic_cube',all='glass')
        state('boiler_casing','basic_cube',all='casing')
        state('boundingblock','nothing')
        doc('models/block/nothing',dict(textures=dict(particle='mekanism:blocks/steel')))
        state('logistical_sorter','logistical_sorter',all='steel',front='front')
        faces=dict(east=dict(texture='#side',uv=[1,2,3,4]),north=dict(texture='#front'))
        doc('models/block/logistical_sorter',dict(textures=dict(side='#all'),
            elements=[{'from':[0,0,0],'to':[16,10,16],'faces':faces}]))
    spec['sha256']=hashlib.sha256(jar.read_bytes()).hexdigest()
    rows={}
    for key,meta in [('oreblock',0),('oreblock',1),('oreblock',2),('basicblock',10),('basicblock2',7),
                     ('machineblock',15),('boundingblock',0),('glowpanel',0),('machineblock',5),('basicblock',6)]:
        rows['forge_unification:'+key+str(meta)]=dict(legacy='mekanism:'+key,variant=meta,
            shape='cube',placements={'mekanism:'+key+'@'+str(meta):1})
    traits={key:{} for key in rows}
    out={}
    report=adapt(root/'lab',rows,traits,root,lambda p,m:out.update({p.stem:m}))
    assert report['adapters'][0]['unhandledIds']==3
    assert len(out)==7
    for i,stem in enumerate(['OsmiumOre','CopperOre','TinOre']):
        assert out['oreblock'+str(i)]['textures']['all']==refs[stem]
    assert out['basicblock10']['textures']['all']==refs['glass']
    assert out['basicblock27']['textures']['all']==refs['casing']
    assert traits['forge_unification:basicblock10']['surface']=='glass'
    assert out['boundingblock0']['parent']=='minecraft:block/block'
    assert out['machineblock15']['elements'][0]['faces']==faces
    assert out['machineblock15']['textures']['side']==refs['steel']
    assert out['machineblock15']['textures']['front']==refs['front']
    assert 'glowpanel0' not in out and 'machineblock5' not in out and 'basicblock6' not in out
    for name in out:
        row=rows['forge_unification:'+name]
        assert row['mekanism'] and row['original']['archiveSha256']==spec['sha256']
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
