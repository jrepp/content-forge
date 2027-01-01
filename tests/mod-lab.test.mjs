// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {inventory,plan,texture} from '../scripts/workspace/mod-lab.mjs';
import {conveyor} from '../scripts/acceptance/conveyor.mjs';

const registry={blocks:{'lab:one':{states:[{},{}]},'lab:two':{states:[{}]},'other:three':{states:[{}]}}};
const materials={blocks:{'lab:one':{placements:{'a:ore@1':5},original:{archiveSha256:'pinned'}},
    'lab:two':{placements:{'a:ore@2':8}},'lab:missing':{placements:{'b:cable@0':3}}}};
test('mod lab preserves metadata and distinguishes original, matched, missing and module blocks',()=>{
    const groups=inventory(registry,materials,['pinned']);
    assert.deepEqual([...groups.keys()],['a','b','other']);
    const suite=plan(groups,['a','other']);
    assert.deepEqual(suite.samples.map(r=>r.source),['a:ore@2','a:ore@1','other:three']);
    assert.deepEqual(suite.samples.map(r=>r.art),['Review','Server match','Module']);
    assert.equal(plan(inventory(registry,materials),['a']).samples[1].art,'Source');
    assert.equal(suite.checks[0].states,3);
    assert.equal(plan(groups,['b']).checks[0].missing,1);
});
test('multi-mod pages retain small groups and provide distinct fixture positions',()=>{
    const groups=new Map([['a',Array.from({length:14},(_,i)=>({id:'a:b'+i,states:1}))],['b',[{id:'b:c',states:1}]]]);
    const last=plan(groups,['a','b'],2);
    assert.equal(last.pages,3);
    assert.deepEqual(last.samples.map(r=>r.id),['a:b12','a:b13','b:c']);
    assert.equal(new Set(last.samples.map(r=>[r.x,r.y,r.z].join())).size,3);
    for(const args of [[[]],[['a','a']],[['missing']],[['a'],-1],[['a'],2],[['a'],0.5]])
        assert.throws(()=>plan(groups,...args));
    assert.throws(()=>texture('.','lab:../../bad'));
    assert.throws(()=>inventory({blocks:{'lab:air run stop':{}}},{blocks:{}}));
});
test('Cyclic probe uses the GameTest corner and requires the raised finish cell',async()=>{
    const sent=[];
    await conveyor(async commands=>{
        assert.ok(commands.length<=16);
        sent.push(...commands);
        return [{response:'Test passed'}];
    });
    assert.ok(sent.some(c=>c.includes('plate_push_med_angle[facing=south,flipped=false]')));
    assert.ok(sent.some(c=>c.startsWith('summon minecraft:item ')));
    assert.ok(sent.at(-1).includes('x=20,y=91,z=4'));
});
test('conveyor carries the selected module item and rejects command fragments',async()=>{
    const commands=[];
    const run=async list=>{commands.push(...list);return [{response:'Test passed'}];};
    await conveyor(run,'lab:marble');
    assert.ok(commands.some(c=>c.includes('id:"lab:marble"')));
    await assert.rejects(conveyor(run,'lab:marble\nstop'),/Invalid conveyor cargo/);
});

test('launch detects stale pair hashes on either side before connecting',async t=>{
    const {verifiedLabPairs}=await import('../scripts/workspace/mod-lab.mjs');
    const {mkdtempSync,mkdirSync,writeFileSync,rmSync}=await import('node:fs');
    const {tmpdir}=await import('node:os');
    const {join}=await import('node:path');
    const {createHash}=await import('node:crypto');
    const root=mkdtempSync(join(tmpdir(),'forge-pairs-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    const home=join(root,'restored');
    const files=[join(root,'pack/mods'),join(home,'server/mods')].map(dir=>{
        mkdirSync(dir,{recursive:true});
        const file=join(dir,'demo.jar');
        writeFileSync(file,'current');
        return file;
    });
    const pairs=[{id:'demo',version:'1',hash:createHash('sha256').update('current').digest('hex')}];
    writeFileSync(join(home,'test-pairs.json'),JSON.stringify(pairs));
    assert.deepEqual(verifiedLabPairs(root,home),pairs);
    for(const file of files){
        writeFileSync(file,'old');
        assert.throws(()=>verifiedLabPairs(root,home),/Mismatched modules: demo/);
        writeFileSync(file,'current');
    }
});
