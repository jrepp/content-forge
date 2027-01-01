// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {auditItems} from '../scripts/e2-item-audit.mjs';

test('auditItems reports reachable outputs, asset gaps and optional runtime evidence',t=>{
    const root=mkdtempSync(join(tmpdir(),'item-audit-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
    const resources=join(root,'forge_demo');
    const put=(file,value)=>{const path=join(resources,file);mkdirSync(join(path,'..'),{recursive:true});writeFileSync(path,typeof value==='string'?value:JSON.stringify(value));};
    put('forge_demo-registry.json',{items:['plate','missing'],blocks:[]});
    put('data/forge_demo/recipes/plate.json',{type:'minecraft:crafting_shaped',pattern:['X'],key:{X:{item:'minecraft:iron_ingot'}},result:{item:'forge_demo:plate'}});
    put('assets/forge_demo/models/item/plate.json',{parent:'item/generated',textures:{layer0:'forge_demo:item/plate'}});
    put('assets/forge_demo/textures/item/plate.png','fake');
    put('assets/forge_demo/lang/en_us.json',{'item.forge_demo.plate':'Plate'});
    const mods=[{id:'forge_demo',resources}];
    const report=auditItems(mods);
    assert.deepEqual(report.required,['forge_demo:missing','forge_demo:plate']);
    assert.deepEqual(report.unreachable,['forge_demo:missing']);
    assert.deepEqual(report.items.find(i=>i.id==='forge_demo:plate').gaps,[]);
    assert.equal(report.items.find(i=>i.id==='forge_demo:missing').runtime,'unverified');
    const withRuntime=auditItems(mods,{runtimeRegistry:{items:['forge_demo:plate']}});
    assert.equal(withRuntime.items.find(i=>i.id==='forge_demo:missing').runtime,'absent');
});

test('tag ingredient recipes become reachable through another mod recipe',t=>{
    const root=mkdtempSync(join(tmpdir(),'item-audit-tags-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
    const resources=join(root,'forge_demo');
    const put=(file,value)=>{const path=join(resources,file);mkdirSync(join(path,'..'),{recursive:true});writeFileSync(path,JSON.stringify(value));};
    put('forge_demo-registry.json',{items:['plate','alloy'],blocks:[]});
    put('data/forge_demo/tags/items/ingots.json',{values:['minecraft:iron_ingot']});
    put('data/forge_demo/recipes/plate.json',{ingredient:{tag:'forge_demo:ingots'},result:{item:'forge_demo:plate'}});
    put('data/forge_demo/recipes/alloy.json',{ingredients:[{item:'forge_demo:plate'}],result:{item:'forge_demo:alloy'}});
    const report=auditItems([{id:'forge_demo',resources}]);
    assert.deepEqual(report.unreachable,[]);
});

test('pack filtering preserves nested cross-pack tags, inherited textures and raw ID zero',t=>{
    const root=mkdtempSync(join(tmpdir(),'item-audit-stack-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    const mods=['base','target'].map(id=>({id,resources:join(root,id)}));
    function put(file,value){
        const path=join(root,file);
        mkdirSync(join(path,'..'),{recursive:true});
        writeFileSync(path,JSON.stringify(value));
    }
    put('base/base-registry.json',{items:['alloy']});
    put('base/data/base/recipes/metals/alloy.json',{ingredient:{item:'minecraft:iron_ingot'},result:'base:alloy'});
    put('base/data/c/tags/items/metals.json',{values:['#c:cycle',{id:'base:alloy',required:false}]});
    put('base/data/c/tags/items/cycle.json',{values:['#c:metals']});
    put('target/target-registry.json',{blocks:[{id:'machine'}]});
    put('target/data/target/recipes/machine.json',{key:{M:{tag:'c:metals'}},result:{item:'target:machine'}});
    put('target/assets/target/lang/en_us.json',{'block.target.machine':'Machine'});
    put('target/assets/target/models/item/machine.json',{parent:'target:block/shell'});
    put('target/assets/target/models/block/shell.json',{textures:{side:'target:block/surface',particle:'#side'}});
    const options={pack:'target',runtimeRegistry:{items:{'target:machine':0}}};
    const first=auditItems(mods,options);
    assert.deepEqual(first.required,['target:machine']);
    assert.deepEqual(first.unreachable,[]);
    assert.deepEqual(first.items[0].gaps,['Missing texture target:block/surface']);
    put('target/assets/target/textures/block/surface.png','presence only');
    assert.equal(auditItems(mods,options).summary.withGaps,0);
    put('base/data/c/tags/items/metals.json',{values:['#c:cycle']});
    assert.deepEqual(auditItems(mods,options).unreachable,['target:machine']);
    assert.throws(()=>auditItems(mods,{runtimeRegistry:{blocks:{}}}),/Expected runtime item/);
});
