// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {validatePackBlocks} from '../scripts/validate-pack-blocks.mjs';
import {encodePNG} from '../producers/raster/png.mjs';

function fixture(t) {
    const resources = mkdtempSync(join(tmpdir(),'forge-validate-'));
    t.after(() => rmSync(resources,{recursive:true,force:true}));
    const pack = {resources, namespaces:['hut'], overrides:[], kind:'mod', id:'hut'};
    const save = (name,data) => {
        const path = join(resources,'assets/hut',name);
        mkdirSync(dirname(path),{recursive:true});
        writeFileSync(path, Buffer.isBuffer(data) ? data : JSON.stringify(data));
    };
    const element = {from:[0,0,0],to:[16,16,16],faces:{north:{texture:'#all',uv:[16,0,0,16]}}};
    save('models/block/template.json',{elements:[element],textures:{all:'#wood'}});
    save('models/block/log.json',{parent:'hut:block/template',textures:{wood:'hut:block/oak'}});
    save('blockstates/log.json',{multipart:[{apply:[{model:'hut:block/log',y:90,weight:2}]}]});
    save('models/item/log.json',{parent:'hut:block/log'});
    save('models/item/tonic.json',{parent:'minecraft:item/generated',textures:{layer0:'hut:block/oak'}});
    save('textures/block/oak.png',encodePNG(1,1,new Uint8Array(4).fill(255)));
    return {save,element,check: options=>validatePackBlocks(pack,options)};
}

test('multipart, local parents, aliases and unrelated item icons resolve in the pack',t=>{
    const {check}=fixture(t);
    const result=check({expectBlocks:1});
    assert.deepEqual(result.errors,[]);
    assert.deepEqual(result.external,['assets/minecraft/models/item/generated.json']);
    assert.deepEqual(result.unreferenced,[]);
    assert.equal(result.items,2);
    assert.equal(result.textures,1);
    assert.equal(check({expectBlocks:2}).ok,false);
});

test('reports broken state alternatives, parent cycles, texture chains and geometry together',t=>{
    const {check,save,element}=fixture(t);
    save('blockstates/missing.json',{variants:{'':[{model:'hut:block/nope',x:45}]}});
    save('models/item/loop.json',{parent:'hut:item/loop'});
    save('models/item/invalid.json',{parent:'hut:../escape'});
    save('models/block/log.json',{textures:{a:'#b',b:'#a',layer:'hut:block/missing'},
        elements:[{...element,from:[25,0,0],faces:{east:{texture:'#unbound',uv:[0,0,18,8]}}}]});
    const result=check();
    assert.equal(result.ok,false);
    for (const phrase of ['missing block item','missing assets/hut/models/block/nope.json','invalid x rotation',
        'cyclic parent','invalid models reference','cyclic texture','undefined texture slot #unbound',
        'from/to','UV coordinates','missing assets/hut/textures/block/missing.png'])
        assert.ok(result.errors.some(e=>e.includes(phrase)),phrase);
});

test('reports truncated texture and malformed JSON without dropping other diagnostics',t=>{
    const {check,save}=fixture(t);
    save('textures/block/oak.png',Buffer.from('PNG'));
    save('models/item/oil.json',Buffer.from('{'));
    save('blockstates/log.json',{variants:{'':[]}});
    const result=check();
    assert.ok(result.errors.some(e=>e.includes('invalid or truncated PNG')));
    assert.ok(result.errors.some(e=>e.includes('oil.json')));
    assert.ok(result.errors.some(e=>e.includes('empty model alternatives')));
    assert.deepEqual(result.unreferenced,[]);
});

test('flags orphan models for review without invalidating valid resources',t=>{
    const {check,save}=fixture(t);
    save('models/block/unplaced.json',{parent:'hut:block/log'});
    assert.deepEqual(check().unreferenced,['assets/hut/models/block/unplaced.json']);
    assert.equal(check().ok,true);
});
