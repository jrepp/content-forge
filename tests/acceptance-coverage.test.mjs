// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Coverage,fingerprint} from '../scripts/acceptance/coverage.mjs';

const digest='a'.repeat(64);
const sample=(id,source)=>({id,source});
function scratch(t){const root=mkdtempSync(join(tmpdir(),'content-forge-coverage-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return root;}

test('fingerprint is stable, covers inventory/registry/materials, and ignores path fields',()=>{
    const groups=new Map([['mod',[sample('mod:block','archive:block@0')]]]);
    const a=fingerprint(groups,{blocks:{'mod:block':{states:3,path:'/one'}},items:{}},{blocks:{'mod:block':'stone',path:'/one'}});
    const same=fingerprint(new Map([['mod',[sample('mod:block','archive:block@0')]]]),
        {items:{},blocks:{'mod:block':{path:'/two',states:3}}},{path:'/two',blocks:{'mod:block':'stone'}});
    assert.equal(a,same);
    assert.notEqual(a,fingerprint(groups,{blocks:{'mod:block':{states:4}}},{blocks:{'mod:block':'stone'}}));
    assert.notEqual(a,fingerprint(groups,{blocks:{'mod:block':{states:3}}},{blocks:{'mod:block':'dirt'}}));
});

test('coverage persists private per-source results, handles duplicate runtime ids, and reports pages',t=>{
    const root=scratch(t),rows=Array.from({length:25},(_,i)=>sample(i<2?'mod:shared':`mod:block_${i}`,
        i===0?'streams:river/tile.water/2/2@0':i===1?'other:shared@0':`source:block_${i}@0`));
    const groups=new Map([['mod',rows]]),coverage=new Coverage(root,digest,groups);
    assert.equal(coverage.state(rows[0]),'untested');
    coverage.record(rows.slice(0,13),rows.slice(0,13).map((_,i)=>i!==1));
    let summary=coverage.summary();
    assert.deepEqual([summary.total,summary.passed,summary.failed,summary.untested],[25,12,1,12]);
    assert.deepEqual(summary.mods[0],{id:'mod',total:25,passed:12,failed:1,untested:12,firstFailedPage:0,firstUntestedPage:1});
    assert.equal(coverage.state(rows[0]),'passed');
    assert.equal(coverage.state(rows[1]),'failed');
    const data=JSON.parse(readFileSync(join(root,'acceptance-coverage.json'),'utf8'));
    assert.equal(data.results.length,13);
    const persisted=data.results.find(entry=>entry.id===rows[0].id&&entry.source===rows[0].source);
    assert.deepEqual([persisted.id,persisted.source,persisted.passed],[rows[0].id,rows[0].source,true]);
    assert.equal(statSync(join(root,'acceptance-coverage.json')).mode&0o777,0o600);
    const reopened=new Coverage(root,digest,groups);
    assert.equal(reopened.state(rows[0]),'passed');
    assert.equal(reopened.state(rows[1]),'failed');
    assert.equal(reopened.summary().untested,12);
});

test('changed digest invalidates prior results and invalid result batches do not write',t=>{
    const root=scratch(t),rows=[sample('mod:block','src:block@0')],groups=new Map([['mod',rows]]);
    new Coverage(root,digest,groups).record(rows,[true]);
    const changed=new Coverage(root,'b'.repeat(64),groups);
    assert.equal(changed.state(rows[0]),'untested');
    assert.throws(()=>changed.record(rows,[1]),/must be boolean/);
    assert.equal(changed.state(rows[0]),'untested');
    assert.throws(()=>changed.state({id:'mod:block',source:'src:other@0'}),/unknown coverage identity/);
});

test('coverage rejects collisions and corrupt persisted records',t=>{
    const root=scratch(t),row=sample('mod:block','src:block@0'),groups=new Map([['mod',[row]]]);
    assert.throws(()=>new Coverage(root,digest,new Map([['mod',[row,row]]])),/collision/);
    mkdirSync(root,{recursive:true});writeFileSync(join(root,'acceptance-coverage.json'),'{broken');
    assert.throws(()=>new Coverage(root,digest,groups),/corrupt acceptance coverage record/);
});

test('CSV identifies the source and uses one-based review pages',t=>{
    const rows=Array.from({length:13},(_,i)=>sample('mod:alias','src:a@'+i));
    const store=new Coverage(scratch(t),digest,new Map([['src',rows]]));
    store.record([rows[0],rows[12]],[true,false]);
    const lines=store.csv().trim().split('\r\n');
    assert.equal(lines.length,14);
    assert.equal(lines[1],'"src","1","src:a@0","mod:alias","passed"');
    assert.equal(lines[2],'"src","1","src:a@1","mod:alias","untested"');
    assert.equal(lines[13],'"src","2","src:a@12","mod:alias","failed"');
});
