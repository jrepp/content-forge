// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {p0Plan,p0Report,runP0} from '../scripts/acceptance/p0.mjs';
import {labArgs} from '../scripts/lab-cli.mjs';

function fixture(){
    const mods=['lamp','ui'].map(id=>({id,port:{target:'demo',next:'Test',reasons:[]}}));
    const id='demo:lamp';
    const groups=new Map([['lamp',[{id,source:'lamp:block@1',count:3},{id,source:'lamp:block@0',count:7}]]]);
    const registry={blocks:{[id]:{luminance:12}},items:{[id]:{}}};
    const coverage={summary:()=>({mods:[{id:'lamp',total:2,passed:1,failed:0,untested:1}]})};
    return p0Plan(mods,{groups,registry,coverage});
}

test('P0 retains service gaps, separates placement history and probes, and checks every light source',async()=>{
    const plan=fixture();
    const summary=p0Report(plan.rows,'revision',null);
    assert.equal(summary.phase,'plan');
    assert.equal(summary.sources,2);
    assert.equal(summary.withFixtures,1);
    assert.equal(summary.placements.untested,1);
    assert.equal(summary.rows[1].placement,null);
    assert.equal(summary.probes.total,3);
    assert.equal(plan.cases[0].tests[0].source,'lamp:block@0');
    const ran=await runP0(plan,async(action,sources,observe)=>{
        for(const source of sources)observe({phase:action+'-case',source,id:'demo:lamp',state:'passed'});
        return {phase:'passed',[action==='place'?'placement':'light']:{passed:sources.length}};
    });
    assert.equal(ran,true);
    assert.equal(p0Report(plan.rows,'revision',ran).probes.passed,3);
    assert.throws(()=>labArgs(['coverage','--run']),/only supported/);
    assert.equal(labArgs(['p0','--run']).run,true);
    assert.throws(()=>labArgs(['p0','--publish']),/requires/);
    assert.throws(()=>labArgs(['p0','lamp','--run','--publish']),/without a subset/);
});

test('duplicate events, missing cases or an interrupted worker cannot pass P0',async()=>{
    const plan=fixture();
    const ran=await runP0(plan,async(action,sources,observe)=>{
        for(const source of sources)observe({phase:action+'-case',source:sources[0],id:'demo:lamp',state:'passed'});
        return {phase:'passed',[action==='place'?'placement':'light']:{passed:sources.length}};
    });
    assert.equal(ran,false);
    assert.equal(p0Report(plan.rows,'revision',ran).probes.passed,2);
    assert.equal(await runP0(fixture(),async()=>({phase:'stopped'})),false);
});
