// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,mkdirSync,rmSync,realpathSync,symlinkSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {swatch,textureAudit} from '../scripts/acceptance/swatch.mjs';
import {labArgs,labSummary} from '../scripts/lab-cli.mjs';

function fixture(t){
    const root=realpathSync(mkdtempSync(join(tmpdir(),'lab-face-')));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    const write=(path,body={})=>{
        const file=join(root,'merged/assets',path);
        mkdirSync(dirname(file),{recursive:true});
        writeFileSync(file,JSON.stringify(body));
        return file;
    };
    return {root,write};
}

test('choose the bound mod face over a vanilla top, unused particle or decoy same-name file',t=>{
    const {root,write}=fixture(t);
    write('demo/blockstates/box.json',{variants:{'':[{model:'demo:block/closed'}]}});
    write('demo/models/block/box.json',{textures:{all:'demo:block/decoy'}});
    write('demo/models/block/closed.json',{parent:'demo:block/base',textures:{side:'#art',art:'demo:block/logo',particle:'demo:block/decoy'}});
    write('demo/models/block/base.json',{textures:{top:'minecraft:block/stone',side:'demo:block/decoy'},elements:[
        {faces:{up:{texture:'#top'},east:{texture:'#side'}}}
    ]});
    write('minecraft/textures/block/stone.png');
    write('demo/textures/block/decoy.png');
    const logo=write('demo/textures/block/logo.png');
    assert.equal(swatch(root,'demo:box').file,logo);
    rmSync(logo);
    assert.equal(swatch(root,'demo:box').kind,'vanilla');
});

test('cycles, unbound namesakes and links cannot substitute a file for a missing face',t=>{
    const {root,write}=fixture(t);
    write('demo/models/block/bad.json',{parent:'demo:block/bad',textures:{side:'#side',all:'demo:block/link'}});
    const decoy=write('demo/textures/block/bad.png');
    symlinkSync(decoy,join(dirname(decoy),'link.png'));
    assert.deepEqual(swatch(root,'demo:bad'),{kind:'unresolved'});
    assert.throws(()=>swatch(root,'demo:../bad'));
});

test('texture audit ranks proxies by occurrences and retains the correct single-mod page',t=>{
    const {root,write}=fixture(t);
    write('demo/models/block/proxy.json',{textures:{all:'forge_unification:block/recovered_demo'}});
    write('forge_unification/textures/block/recovered_demo.png');
    const groups=new Map([['demo',Array.from({length:13},(_,i)=>({id:'demo:proxy',source:'demo:proxy@'+i,count:i}))]]);
    const result=textureAudit(root,groups,[],1);
    assert.equal(result.counts.generated,13);
    assert.equal(result.samples[0].page,1);
    assert.equal(result.samples[0].source,'demo:proxy@12');
    assert.ok(!JSON.stringify(result).includes(root));
});

test('compact worker output preserves failed steps and partial selection coverage',()=>{
    assert.deepEqual(labArgs(['behavior','demo,other','demo']).mods,['demo','other']);
    const report=labSummary('behavior');
    report({phase:'behavior-plan',covered:['demo'],unsupported:['other']});
    report({phase:'behavior-case',failedStep:'powered'});
    report({phase:'behavior-result',passed:0,failed:1,total:1});
    const result=report({phase:'failed',error:'failed'});
    assert.equal(result.behavior.failed,1);
    assert.deepEqual(result.unsupported,['other']);
    assert.equal(result.failures[0].failedStep,'powered');
});
