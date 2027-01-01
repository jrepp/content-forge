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
