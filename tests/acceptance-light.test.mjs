// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {installLightPredicates,measureLight} from '../scripts/acceptance/light.mjs';
import {labArgs,labSummary} from '../scripts/lab-cli.mjs';

test('exact source probes preserve metadata and report failures',()=>{
    for(const action of ['place','light']){
        assert.throws(()=>labArgs([action]));
        assert.throws(()=>labArgs([action,'demo:bad@1;stop']));
        assert.deepEqual(labArgs([action,'demo:lamp@0,demo:lamp@8']).mods,['demo:lamp@0','demo:lamp@8']);
        const record=labSummary(action);
        record({phase:action+'-case',state:'failed',source:'demo:lamp@0'});
        const result=record({phase:action+'-result',total:1,failed:1});
        assert.equal(result.failures.length,1);
        assert.equal((result.placement??result.light).failed,1);
    }
});

test('emission checks require darkness, exact falloff and return to darkness',async()=>{
    const world=mkdtempSync(join(tmpdir(),'light-'));
    try{
        installLightPredicates(world);
        for(let level=0;level<16;level++){
            const file=join(world,'datapacks/forge_lab_light/data/forge_lab/predicates/light_'+level+'.json');
            assert.equal(JSON.parse(readFileSync(file)).predicate.light.light,level);
        }
    }finally{rmSync(world,{recursive:true,force:true});}
    const samples=[],events=[];
    const run=async commands=>{
        if(commands[0].startsWith('execute positioned'))samples.push(commands.map(cmd=>Number(cmd.split('_').at(-1))));
        return commands.map(()=>({response:'Test passed'}));
    };
    const id='demo:lamp';
    const result=await measureLight([{id,source:id+'@0'}],{blocks:{[id]:{luminance:15}}},run,row=>events.push(row));
    assert.deepEqual(samples,[[0,0,0],[15,14,13],[0,0,0]]);
    assert.equal(result.passed,1);
    assert.ok(events[0].lit&&events[0].cleared);
});

test('a floor-mounted panel is supported before its light is sampled',async()=>{
    const id='demo:panel';
    let supported=false;
    const run=async commands=>commands.map(cmd=>{
        if(cmd==='setblock 7 93 7 minecraft:stone')supported=true;
        if(cmd==='setblock 7 94 7 '+id)assert.ok(supported);
        return {response:'Test passed'};
    });
    const result=await measureLight([{id,source:'demo:panel@0'}],{blocks:{[id]:{luminance:15}}},run,()=>{});
    assert.equal(result.passed,1);
    assert.ok(supported);
});
