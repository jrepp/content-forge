// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('Thermal Foundation keeps solid fluid ores distinct from levelled fluids and preserves animation frames',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
from pathlib import Path
import hashlib, io, json, runpy, tempfile, zipfile
from PIL import Image
adapt=runpy.run_path('scripts/e2-thermal.py')['adapt']
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    (root/'textures/block').mkdir(parents=True)
    path=root/'thermal.jar'
    meta=b'{"animation":{"frametime":4,"interpolate":true,"frames":[0,1,0]}}'
    atlas={}
    with zipfile.ZipFile(path,'w') as jar:
        prefix='assets/thermalfoundation/'
        def add(stem,animated):
            image=io.BytesIO()
            Image.new('RGB',(16,32 if animated else 16),(len(atlas)+10,0,1)).save(image,format='PNG')
            raw=image.getvalue()
            atlas[stem]='source_'+hashlib.sha256(raw).hexdigest()+'.png'
            file=prefix+'textures/blocks/'+stem+'.png'
            jar.writestr(file,raw)
            if animated:
                jar.writestr(file+'.mcmeta',meta)
        # The Forge blockstate puts red sand second. Saved metadata puts gravel second.
        for name,types in [('ore_fluid',['crude_oil_sand','crude_oil_red_sand','crude_oil_gravel','redstone','glowstone','ender']),
                           ('ore',['mithril']),('storage',['silver'])]:
            variants={}
            for t in types:
                stem=('storage' if name=='storage' else 'ore')+'/'+t
                add(stem,name=='ore_fluid')
                variants[t]=dict(textures=dict(all='thermalfoundation:blocks/'+stem))
            jar.writestr(prefix+'blockstates/'+name+'.json',json.dumps(dict(variants=dict(type=variants))))
        for name in ['pyrotheum','redstone','glowstone']:
            for kind in ('still','flow'):
                add('fluid/'+name+'_'+kind,True)
    rows={}
    for block,levels in [('ore_fluid',range(6)), ('storage',[2]), ('ore',[8]),
                         ('fluid_pyrotheum',[0,1]), ('fluid_redstone',[7]), ('fluid_glowstone',[1,2])]:
        for level in levels:
            rows['test:'+block+str(level)]=dict(legacy='thermalfoundation:'+block,variant=level,shape='cube',family='liquid')
    traits={k:{} for k in rows}
    out={}
    adapt(path,rows,traits,root,lambda file,body:out.update({file.stem:body}),dict(sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
    assert len(out)==12 and 'fluid_glowstone2' not in out
    for i,material in enumerate(['crude_oil_sand','crude_oil_gravel','redstone','glowstone','ender','crude_oil_red_sand']):
        key='test:ore_fluid'+str(i)
        assert rows[key]['original']['variant']==material and rows[key]['family']=='ore'
        assert traits[key]==dict(surface='ore',light=[0,0,7,15,3,0][i])
    assert rows['test:storage2']['original']['variant']=='silver'
    assert rows['test:ore8']['original']['variant']=='mithril'
    for name,lower,upper,light in [('fluid_pyrotheum0',0,16,15),('fluid_pyrotheum1',0,12.8,15),
                                   ('fluid_glowstone1',8,16,15),('fluid_redstone7',0,2,7)]:
        element=out[name]['elements'][0]
        assert element['from'][1]==lower and element['to'][1]==upper
        assert traits['test:'+name]==dict(surface='liquid',light=light)
    assert 'cullface' not in out['fluid_glowstone1']['elements'][0]['faces']['down']
    assert 'cullface' not in out['fluid_pyrotheum1']['elements'][0]['faces']['up']
    for stem in ('ore/crude_oil_gravel','fluid/glowstone_still','fluid/redstone_flow'):
        file=root/'textures/block'/atlas[stem]
        assert file.with_suffix('.png.mcmeta').read_bytes()==meta
        assert file.stem=='source_'+hashlib.sha256(file.read_bytes()).hexdigest()
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
