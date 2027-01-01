// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {p0Report} from '../scripts/acceptance/p0.mjs';
import {checkLock,distribution,groupHash,validateFull,validateP0} from '../scripts/distribution.mjs';

function fixture(t){
    const root=mkdtempSync(join(tmpdir(),'distribution-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    mkdirSync(join(root,'assets'));
    writeFileSync(join(root,'assets','face.png'),'a');
    writeFileSync(join(root,'registry.json'),'{}');
    writeFileSync(join(root,'level.dat'),'private');
    return root;
}

test('distribution files are relocatable, independently copied and insensitive to input order',t=>{
    const root=fixture(t),out=join(root,'copy'),paths=['registry.json','assets'];
    const group=groupHash(root,paths,out);
    assert.equal(group.files,2);
    assert.equal(existsSync(join(out,'level.dat')),false);
    assert.deepEqual(groupHash(out,paths.reverse()),group);
    writeFileSync(join(out,'assets','face.png'),'b');
    assert.equal(readFileSync(join(root,'assets','face.png'),'utf8'),'a');
    const lock=client=>({groups:{client},environment:{}});
    assert.throws(()=>checkLock(lock(group),lock(groupHash(out,paths))),/drift: client/);
    writeFileSync(join(out,'assets','face.png'),'a');
    writeFileSync(join(out,'assets','extra.png'),'a');
    assert.notDeepEqual(groupHash(out,paths),group);
});

test('distribution rejects nested links and linked input ancestors',t=>{
    const root=fixture(t);
    symlinkSync('../level.dat',join(root,'assets','alias'));
    assert.throws(()=>groupHash(root,['assets']),/regular distribution/);
    symlinkSync('assets',join(root,'link'));
    assert.throws(()=>groupHash(root,['link/face.png']),/Linked distribution/);
});

test('environment drift and unrecognised identity fields fail verification',()=>{
    const lock={groups:{},environment:{installation:'a'}};
    assert.doesNotThrow(()=>checkLock(lock,structuredClone(lock)));
    assert.throws(()=>checkLock(lock,{...lock,environment:{installation:'b'}}),/installation/);
    assert.throws(()=>checkLock(lock,{...lock,extra:true}),/drift/);
});

test('distribution rejects arbitrary destinations and lab option injection before accessing private data',async()=>{
    for(const args of [['build','e2','other'],['verify','e2','../x'],['launch','e2','0'.repeat(64),'--run']])
        await assert.rejects(distribution({},args),/--help/);
});

test('distribution input paths cannot escape the staging directory',t=>{
    const root=fixture(t);
    for(const name of ['../private','assets/../level.dat','/absolute','assets//face.png','.'])
        assert.throws(()=>groupHash(root,[name]),/Invalid distribution input/);
});

test('receipts require all distinct stations and the full placement run',()=>{
    const stations=['conveyor','fluids','routing','smeltery','crusher'].map(id=>({id,state:'passed'}));
    const full={phase:'passed',placement:{checked:1,total:1,placed:1,failedCount:0},stations};
    validateFull(full);
    assert.throws(()=>validateFull({...full,stations:stations.slice(1)}));
    assert.throws(()=>validateFull({...full,stations:[stations[1],...stations.slice(1)]}));
    assert.throws(()=>validateFull({...full,stations:[{...stations[0],state:'skipped'},...stations.slice(1)]}));
    assert.throws(()=>validateFull({...full,phase:'stopped'}));
    assert.throws(()=>validateFull({...full,placement:{...full.placement,total:2}}));
});

test('P0 receipts reconcile totals with unique rows and allow explicit fixture gaps',()=>{
    const counts={total:1,passed:1,failed:0,untested:0};
    const rows=[{id:'forestry',placement:counts,probes:[{probe:'light',...counts}]},
        {id:'jei',placement:null,probes:[]}];
    const report=p0Report(rows,'v1',true);
    validateP0(report,'v1');
    assert.throws(()=>validateP0(report,'v2'));
    assert.throws(()=>validateP0({...report,placements:{...counts,untested:1}},'v1'));
    assert.throws(()=>validateP0({...report,withFixtures:2},'v1'));
    assert.throws(()=>validateP0({...report,probes:{total:2,passed:2,failed:0}},'v1'));
    assert.throws(()=>validateP0(p0Report([rows[0],rows[0]],'v1',true),'v1'));
    assert.throws(()=>validateP0({...report,rows:[{...rows[0],probes:[{...counts,passed:0}]},rows[1]]},'v1'));
});
