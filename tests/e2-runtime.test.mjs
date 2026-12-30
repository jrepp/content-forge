// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {scaffoldForgeModPacks} from '../scripts/forge-mod-scaffold.mjs';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {machineBench} from '../scripts/e2-machine-check.mjs';
import {loadConfig} from '../scripts/config.mjs';
import {resolveStackReadiness} from '../scripts/packs.mjs';
import {selectContentPack} from '../scripts/content-packs.mjs';
import {validatePackBlocks} from '../scripts/validate-pack-blocks.mjs';

const config=loadConfig();
const mods=resolveStackReadiness(config,'enigmatica_2_179').packs.filter(p=>p.id.startsWith('forge_'))
    .map(p=>selectContentPack(config,p.id));
const read=file=>JSON.parse(readFileSync(file,'utf8'));

test('E2 tech modules have consistent block and item assets',()=>{
    assert.equal(mods.length,8);
    for(const pack of mods){
        const result=validatePackBlocks(pack);
        assert.ok(result.ok,result.errors.join('\n'));
    }
});

test('E2 tech recipes reach every registered output starting from vanilla ingredients',()=>{
    const required=new Set(), recipes=[], available=new Set();
    for(const {id,resources} of mods){
        const spec=read(join(resources,id+'-registry.json'));
        for(const name of [...spec.blocks.map(b=>b.id),...spec.items])required.add(id+':'+name);
        const dir=join(resources,'data',id,'recipes');
        for(const file of readdirSync(dir).filter(f=>f.endsWith('.json'))){
            const r=read(join(dir,file));
            const needs=r.ingredients??(r.key?Object.values(r.key):[r.ingredient]);
            recipes.push({needs,result:r.result.item??r.result});
        }
    }
    function reachable(id){return id.startsWith('minecraft:')||available.has(id);}
    function satisfied(input){
        if(Array.isArray(input))return input.some(satisfied);
        if(input.item)return reachable(input.item);
        const [namespace,path]=input.tag.split(':');
        const root=mods.find(m=>m.id==='forge_unification').resources;
        return read(join(root,'data',namespace,'tags/items',path+'.json')).values.some(v=>reachable(v.id??v));
    }
    let before;
    do{
        before=available.size;
        for(const {needs,result} of recipes)if(needs.every(satisfied))available.add(result);
    }while(before!==available.size);
    assert.ok(required.size>=134);
    assert.deepEqual([...required].filter(id=>!available.has(id)),[]);
});

test('refreshing the registry preserves custom Java, build dependencies and port entrypoints',t=>{
    const repoRoot=mkdtempSync(join(tmpdir(),'e2-scaffold-'));
    t.after(()=>rmSync(repoRoot,{recursive:true,force:true}));
    const dir=join(repoRoot,'packs/forge-probe');
    for(const sub of ['res','source','requests'])mkdirSync(join(dir,sub),{recursive:true});
    writeFileSync(join(dir,'content-pack.json'),JSON.stringify({
        schema:1,id:'forge_probe',kind:'mod',name:'Probe',namespaces:['forge_probe'],
        resources:'res',sources:'source',requests:'requests'
    }));
    scaffoldForgeModPacks({repoRoot});
    const manifest=join(dir,'res/fabric.mod.json');
    const meta=read(manifest);
    meta.entrypoints['content-forge:neoports']=['probe.Adapter'];
    meta.depends.forge_unification='*';
    writeFileSync(manifest,JSON.stringify(meta));
    const files=['src/main/java/forge/probe/ForgeProbeMod.java','build.gradle.kts','settings.gradle.kts','gradle.properties'];
    for(const file of files)writeFileSync(join(dir,file),'custom');
    scaffoldForgeModPacks({repoRoot});
    for(const file of files)assert.equal(readFileSync(join(dir,file),'utf8'),'custom');
    assert.deepEqual(read(manifest),meta);
});

test('machine bench releases its own chunks on failure and preserves preexisting force loads',async()=>{
    const sent=[];
    async function commands(list){
        sent.push(...list);
        return list.map(cmd=>({response:cmd==='forceload query 46 69'?'Chunk is marked for force loading':
            cmd.startsWith('forceload add')?'Marked chunk':'Test failed'}));
    }
    await assert.rejects(machineBench(commands,true),/clear sky/);
    assert.deepEqual(sent.filter(cmd=>cmd.startsWith('forceload remove')),['forceload remove 48 69']);
    assert.ok(!sent.some(cmd=>cmd.startsWith('fill ')||cmd.startsWith('setblock ')));
});
