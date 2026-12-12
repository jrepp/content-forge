// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {encodePNG} from '../producers/raster/png.mjs';

test('geometry feedback hashes the configured baseline and candidate, not unmounted out/',t=>{
    const root=mkdtempSync(join(tmpdir(),'forge-feedback-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
    const write=(name,bytes)=>{const p=join(root,name);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,bytes);};
    for(const name of ['scripts/visual-feedback.mjs','scripts/config.mjs','producers/raster/png.mjs'])write(name,readFileSync(resolve(name)));
    write('db/visual-feedback.json',JSON.stringify({schema:1,entries:[]}));
    const target='assets/minecraft/blockstates/spruce_planks.json',before='{"variants":{}}',after='{"multipart":[{"apply":{"model":"minecraft:block/spruce_planks"}}]}';
    write('baseline/'+target,before);write('candidate/'+target,after);write('out/'+target,'unmounted catalog');
    write('frame.png',encodePNG(1,1,new Uint8Array([0,0,0,255])));
    const config=join(root,'forge.json');const cli=(args,out)=>{
        writeFileSync(config,JSON.stringify({out:join(root,out)}));
        const result=spawnSync(process.execPath,['scripts/visual-feedback.mjs',...args],{cwd:root,env:{...process.env,FORGE_CONFIG:config},encoding:'utf8'});
        assert.equal(result.status,0,result.stderr);return JSON.parse(readFileSync(join(root,'db/visual-feedback.json'))).entries[0];
    };
    const hash=x=>createHash('sha256').update(x).digest('hex');
    const imported=cli(['ingest','frame.png','--target',target,'--issue','missing-geometry','--note','fixture baseline'],'baseline');
    assert.equal(imported.targets[0].beforeSha256,hash(before));
    const candidate=cli(['candidate',imported.id,'--note','fixture correction'],'candidate');
    assert.equal(candidate.state,'candidate');assert.equal(candidate.candidate.changedTargets,1);
    assert.equal(candidate.targets[0].candidateSha256,hash(after));assert.equal(candidate.verification,undefined);
});
