// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('panel geometry fits all six mounts and only the light is dyed',()=>{
    const check=spawnSync(uvCommand,[...uvPython,'-c',`
import io,runpy,tempfile
from pathlib import Path
from PIL import Image
api=runpy.run_path('scripts/e2-powered-art.py')
raw=io.BytesIO()
Image.new('RGBA',(32,32),'white').save(raw,format='PNG')
plane=['v .25 .1 .25','v .75 .1 .25','v .75 .1 .75','v .25 .1 .75','vt 0 0','vt 1 0','vt 1 1','vt 0 1']
faces=['f 1/1 2/2 3/3 4/4']*6
mesh=chr(10).join(plane+['o frame']+faces+['o light']+faces).encode()
def read(path): return raw.getvalue() if path.endswith('.png') else mesh
with tempfile.TemporaryDirectory() as temp:
    assets=Path(temp)
    (assets/'textures/block').mkdir(parents=True)
    out={}
    api['panel_family'](read,lambda _: 'frame','p',assets,lambda p,b:out.update({str(p.stem)+p.parent.name:b}))
    variants=out['pblockstates']['variants']
    assert len(variants)==96
    for mask in range(96):
        name='p' if not mask else 'p_part_'+str(mask)
        assert variants['panel='+str(mask)]==dict(model='forge_unification:block/'+name)
        model=out[name+'block']
        assert model['textures']['frame']=='frame'
        quads=model['minosoft:quads']
        assert {q['texture'] for q in quads}=={'#frame','#panel'}
        side=mask//16
        for q in quads:
            for v in q['vertices']:
                assert len(v)==8 and abs(v[(1,2,0)[side//2]]-(.9 if side%2 else .1))<.00001
    assert len({v['textures']['panel'] for v in out.values() if 'textures' in v})==16
`],{encoding:'utf8'});
    assert.equal(check.status,0,check.stderr);
});

test('powered art uses named selectors and leaves tile-dependent machines unresolved',()=>{
    const check=spawnSync(uvCommand,[...uvPython,'-c',`
import hashlib,io,json,runpy,tempfile,zipfile
from pathlib import Path
from PIL import Image
adapt=runpy.run_path('scripts/e2-powered-art.py')['adapt']
with tempfile.TemporaryDirectory() as tmp:
    assets=Path(tmp)
    (assets/'textures/block').mkdir(parents=True)
    raw=io.BytesIO()
    Image.new('RGB',(16,16),'brown').save(raw,format='PNG')
    for ns,block,branches in [('ic2','scaffold',{'type':{'iron':{'model':'ic2:iron'},'wood':{'model':'ic2:wood'}}}),
                              ('enderio','block_enderman_skull',{'variant=tormented':{'model':'enderio:other'},'variant=base':{'model':'enderio:wood'}})]:
        jar=assets/(ns+'.zip')
        root='assets/'+ns+'/'
        with zipfile.ZipFile(jar,'w') as z:
            z.writestr(root+'blockstates/'+block+'.json',json.dumps(dict(variants=branches)))
            z.writestr(root+'models/block/wood.json',json.dumps(dict(parent='block/cube_all',textures={'all':'#physical','physical':ns+':blocks/source'})))
            z.writestr(root+'textures/blocks/source.png',raw.getvalue())
        row=dict(legacy=ns+':'+block,variant=0,shape='cube')
        tile=dict(legacy='ic2:te',variant=1,shape='cube')
        other=dict(row,variant=1)
        out={}
        adapt(jar,{'test:yes':row,'test:no':tile,'test:other':other},{},assets,lambda p,b:out.update({p.parent.name:b}),
              {'namespace':ns,'sha256':hashlib.sha256(jar.read_bytes()).hexdigest()})
        assert row['powered_art'] and 'original' not in tile and 'original' not in other
        assert out['block']['textures']['all']=='forge_unification:block/source_'+hashlib.sha256(raw.getvalue()).hexdigest()
`],{encoding:'utf8'});
    assert.equal(check.status,0,check.stderr);
});
