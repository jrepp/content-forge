// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('AE2 separates center cable styles from six live links and private mounted parts',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
from pathlib import Path
import hashlib, io, json, runpy, tempfile, zipfile
import nbtlib as n
from PIL import Image
ae=runpy.run_path('scripts/e2-ae2.py')
orient=runpy.run_path('scripts/e2-furnishings.py')['orientations']
driver=runpy.run_path('scripts/e2-adapters.py')
adapt=driver['adapt']
spec=next(s for s in driver['definitions']() if s['namespace']=='appliedenergistics2')
adapt.__globals__['definitions']=lambda:[spec]
wires=['glass','covered','smart','dense_smart','dense_covered','blue_glass','blue_covered']
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    for folder in ['textures/block','jars','dimensions/artemis/test/recovery']:
        (root/folder).mkdir(parents=True)
    tags=[]
    for i,meta in enumerate([16,36,56,76,516,11,31]):
        tag=n.Compound({'id':n.String('appliedenergistics2:blockcablebus'),
            'x':n.Int(-i-1),'y':n.Int(30),'z':n.Int(16),
            'def:6':n.Compound(id=n.String('appliedenergistics2:part'),Damage=n.Short(meta)),
            'def:2':n.Compound(id=n.String('appliedenergistics2:part'),Damage=n.Short(360)),
            'extra:6':n.Compound(private=n.String('omit'))})
        tags.append(tag)
    world=root/'dimensions/artemis/test'
    n.File({'BlockEntities':n.List[n.Compound](tags)}).save(world/'recovery/sample.nbt',gzipped=True)
    orient(root,ae2=True)
    assert json.loads((world/'furnishings/-1.1.json').read_text())==[[-i-1,30,16,w,'ae2_cable'] for i,w in enumerate(wires)]
    for invalid in [{},{'def:6':dict(id='appliedenergistics2:part',Damage=360)},{'def:6':dict(id='other:part',Damage=16)}]:
        try: ae['wire'](invalid)
        except ValueError: continue
        raise AssertionError('unsupported center part silently converted')
    jar=root/'jars'/spec['archive']
    with zipfile.ZipFile(jar,'w') as z:
        for i,stem in enumerate(['glass','covered','smart','dense_smart','dense_covered','core/glass','core/covered','core/dense_smart']):
            for j,color in enumerate(['transparent','blue']):
                data=io.BytesIO()
                Image.new('RGB',(16,16),(i,j,128)).save(data,format='PNG')
                z.writestr('assets/appliedenergistics2/textures/parts/cable/'+stem+'/'+color+'.png',data.getvalue())
    spec['sha256']=hashlib.sha256(jar.read_bytes()).hexdigest()
    key='forge_unification:fixture'
    palette={key:dict(legacy='appliedenergistics2:cable_bus',placements={'appliedenergistics2:cable_bus@0':7},fixture='cable')}
    traits={key:{}}
    models={}
    report=adapt(root/'lab',palette,traits,root,lambda p,v:models.update({str(p.relative_to(root)):v}))
    assert traits[key]['surface']=='ae2_cable' and palette[key]['port']['kind']=='cable'
    assert report['adapters'][0]['families']['appliedenergistics2:cable_bus']['placements']==7
    variants=models['blockstates/fixture.json']['variants']
    assert len(variants)==448
    arms=set()
    for style in wires:
        for mask in range(64):
            model=variants[f'wire={style},links={mask}']['model'].split(':')[1]
            body=models['models/'+model+'.json']
            arms.add(body['textures']['arm'])
            assert len(body['elements'])==mask.bit_count()+1
            for i,axis in enumerate([1,1,2,2,0,0]):
                expected=16 if i%2 else 0
                edge=any(b['to' if i%2 else 'from'][axis]==expected for b in body['elements'])
                assert edge==bool(mask&(1<<i))
    assert len(arms)==7
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
