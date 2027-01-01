// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sweepPlan} from '../scripts/workspace/mod-lab.mjs';
import {lanes,verifyPages} from '../scripts/acceptance/sweep.mjs';

const rows=(mod,n)=>Array.from({length:n},(_,i)=>({id:'runtime:block_'+i,source:mod+':block@'+i,states:1}));
const groups=new Map([['a',rows('a',25)],['b',rows('b',4)]]);
test('quick and full sweeps have distinct scopes and resume preserves source page numbers',()=>{
    assert.deepEqual(sweepPlan(groups,'sweep').map(p=>p.samples.length),[12,4]);
    const pages=sweepPlan(groups,'full');
    assert.deepEqual(pages.map(p=>p.samples.length),[12,12,1,4]);
    assert.equal(new Set(pages.flatMap(p=>p.samples.map(r=>r.source))).size,29);
    const gaps=sweepPlan(groups,'resume',r=>r.source==='a:block@24'?'failed':r.source==='b:block@0'?'untested':'passed');
    assert.deepEqual(gaps.map(p=>[p.mods[0],p.page,p.samples.length]),[['a',2,1],['b',0,1]]);
    assert.deepEqual(sweepPlan(groups,'resume',()=> 'passed'),[]);
});
test('batching shares one settling interval without overlapping console requests',async()=>{
    const placed=new Set();
    let active=false,waits=0;
    const run=async commands=>{
        assert.ok(!active);
        active=true;
        await Promise.resolve();
        assert.ok(commands.length<=16);
        active=false;
        return commands.map(c=>{
            if(c.startsWith('setblock ')){
                const cell=c.slice(9).split(' ').slice(0,3).join(' ');
                assert.ok(!placed.has(cell));
                placed.add(cell);
                return {response:cell==='2 90 9'?'Could not set block':'Changed the block at '+cell};
            }
            if(c.startsWith('execute '))assert.equal(waits,1);
            return {response:c.startsWith('execute if block 5 96 9 ')?'Test failed':'Test passed'};
        });
    };
    const pages=sweepPlan(groups,'full');
    const results=await verifyPages(run,pages,async()=>{waits++;});
    assert.equal(waits,1);
    assert.equal(placed.size,29);
    assert.equal(results.flat().filter(Boolean).length,27);
    assert.equal(results[0][0],false);
    assert.equal(results[1][1],false);
    await assert.rejects(verifyPages(run,Array(lanes+1).fill(pages[0])),/Invalid page batch/);
});
