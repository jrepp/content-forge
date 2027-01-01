// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {modelOverrides} from '../scripts/e2-model-overrides.mjs';

test('E2 overlays apply only to broken references with available core replacements',t=>{
    const dir=mkdtempSync(join(tmpdir(),'e2-overlay-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const path=(pack,name)=>join(dir,pack,'assets/minecraft',name);
    function put(pack,name,data){
        const dest=path(pack,name);
        mkdirSync(dirname(dest),{recursive:true});
        writeFileSync(dest,JSON.stringify(data));
    }
    const check=()=>modelOverrides(join(dir,'pack'),join(dir,'core'),join(dir,'overlay'));
    const model={elements:[{}],textures:{all:'minecraft:block/leaf'}};
    const lily='models/block/lily_pad',state='blockstates/lily_pad.json';
    put('pack',lily+'/5.json',{texture:'#missing'});
    put('core',lily+'.json',model);
    put('core',state,{variants:{'':{model:'minecraft:block/lily_pad'}}});
    put('pack','models/block/observer_on.json',{parent:'block/observerextra'});
    put('core','models/block/observer_on.json',model);
    put('pack','models/block/wall_torch.json',model);
    put('core','models/block/wall_torch.json',model);
    assert.deepEqual(check(),[]);
    put('pack','textures/block/leaf.png','available');
    assert.deepEqual(check(),['blockstates/lily_pad',lily,'models/block/observer_on']);
    assert.deepEqual(readFileSync(path('overlay',state)),readFileSync(path('core',state)));
    assert.match(readFileSync(path('pack',lily+'/5.json'),'utf8'),/#missing/);
    put('pack',lily+'/5.json',model);
    put('pack','models/block/observerextra.json',model);
    assert.deepEqual(check(),[]);
});

test('orientable has a default bottom even on older staged packs',t=>{
    const dir=mkdtempSync(join(tmpdir(),'e2-orientable-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const model='assets/minecraft/models/block/orientable.json';
    const original=join(dir,model);
    mkdirSync(dirname(original),{recursive:true});
    const template={parent:'minecraft:block/cube',textures:{down:'#bottom',up:'#top'}};
    writeFileSync(original,JSON.stringify(template));
    const overlay=join(dir,'overlay');
    assert.deepEqual(modelOverrides(dir,dir,overlay),['models/block/orientable']);
    assert.equal(JSON.parse(readFileSync(join(overlay,model))).textures.bottom,'#top');
    assert.deepEqual(JSON.parse(readFileSync(original)),template);
    template.textures.bottom='minecraft:block/stone';
    writeFileSync(original,JSON.stringify(template));
    assert.deepEqual(modelOverrides(dir,dir,overlay),[]);
});
