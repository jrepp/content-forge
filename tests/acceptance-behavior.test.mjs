// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {doorCycles,runBehavior} from '../scripts/acceptance/behavior.mjs';

const groups=new Map([['example',['door','door','hatch','marker'].map((key,i)=>({id:'test:'+key,source:'example:'+key+'@'+i}))]]);
const registry={blocks:{'test:door':{geometry:'sliding'},'test:hatch':{geometry:'hatch'},'test:marker':{geometry:'cube'}}};
const cases=player=>doorCycles(groups,registry,['example'],{player});
const ok=commands=>commands.map(()=>({response:'Test passed'}));

test('door probes deduplicate runtime identities and check both halves before and after power',()=>{
    const [door,hatch]=cases(false);
    assert.equal(cases(false).length,2);
    assert.equal(door.steps[1].expected.length,2);
    assert.match(door.steps[1].expected[1],/half=upper.*open=true,powered=true/);
    assert.deepEqual(door.steps[0].expected,door.steps[2].expected);
    assert.equal(hatch.steps[0].expected.length,1);
    assert.match(hatch.steps[0].expected[0],/half=bottom.*waterlogged=false/);
});

test('a stuck upper half fails the case without masking later cases',async()=>{
    const log=[];
    const run=commands=>ok(commands).map((row,i)=>commands[i].includes('half=upper')&&commands[i].includes('open=true')?{response:'Test failed'}:row);
    assert.deepEqual(await runBehavior(cases(false),run,x=>log.push(x)),{passed:1,failed:1,total:2});
    assert.equal(log[0].failedStep,'powered');
    assert.equal(log[0].expected.length,1);
    assert.equal(log[1].passedSteps,3);
});

test('player use opens without power and closes through the upper half',async()=>{
    const clicks=[];
    const probes=cases(true);
    assert.match(probes[0].steps[1].expected[0],/open=true,powered=false/);
    await runBehavior(probes,ok,()=>{},()=>false,(...pos)=>clicks.push(pos));
    assert.deepEqual(clicks.map(pos=>pos[1]),[90,91,90,90]);
    await assert.rejects(runBehavior([],ok,()=>{}),/No supported/);
    await assert.rejects(runBehavior(probes,()=>[],()=>{}),/Incomplete/);
    assert.equal(await runBehavior(probes,ok,()=>{},()=>true),undefined);
});

test('agent assignments include runnable probes only for supported fixtures',async()=>{
    const {agentBrief}=await import('../scripts/acceptance/brief.mjs');
    const coverage={summary:()=>({mods:[{id:'example',passed:4,failed:0,untested:0}]})};
    const {probes}=agentBrief({groups,registry,coverage}).commands[0];
    assert.equal(probes.doors,2);
    assert.equal(probes.player,'node scripts/mod-lab.mjs interact example');
    assert.equal(probes.power,'node scripts/mod-lab.mjs behavior example');
});

test('crop probe checks early harvest, yield identity, reset and repeat clicks',async()=>{
    const {behaviorCases}=await import('../scripts/acceptance/behavior.mjs');
    const id='forge_unification:rice';
    const crops=new Map([[id,'produce_rice']]);
    const groups=new Map([['example',[{id,source:'example:rice@3'}]]]);
    const registry={blocks:{[id]:{states:[0,6,7].map(age=>({age:String(age)}))}},items:{'forge_unification:produce_rice':{}}};
    const plan=player=>behaviorCases(groups,registry,['example'],{player,crops});
    assert.equal(plan(false).length,0);
    const cases=plan(true);
    assert.equal(cases[0].probe,'crop-harvest');
    const sent=[],clicked=[],reports=[];
    const run=commands=>{
        sent.push(...commands);
        return ok(commands).map((row,i)=>clicked.length===3&&commands[i].includes('Count:1b')?{response:'Test failed'}:row);
    };
    const result=await runBehavior(cases,run,row=>reports.push(row),()=>false,(...pos)=>clicked.push(pos));
    assert.equal(result.failed,1);
    assert.equal(reports[0].failedStep,'no-repeat-yield');
    assert.equal(clicked.length,3);
    assert.ok(sent.some(s=>s.includes('unless data entity ForgeDoorProbe Inventory[]')));
    assert.ok(sent.some(s=>s.includes('id:"forge_unification:produce_rice",Count:1b')));
    assert.ok(sent.some(s=>s.includes('rice[age=0]')));
    crops.set(id,'produce_rice\nstop');
    assert.throws(()=>plan(true),/Invalid crop/);
    crops.set(id,'produce_unknown');
    assert.throws(()=>plan(true),/Incomplete crop/);
});
