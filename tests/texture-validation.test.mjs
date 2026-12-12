// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,mkdirSync,rmSync,chmodSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {encodePNG,decodePNG} from '../producers/raster/png.mjs';
import {hash,hashFile,validateCohort,metrics,export16,evidencePanel,pairPanel,parseJudge,stablePreference} from '../scripts/texture-validation/core.mjs';
const raster=(size,rgba)=>encodePNG(size,size,new Uint8Array(Array.from({length:size*size},()=>rgba).flat()));
const asset={id:'sample',role:'item',target:'assets/minecraft/textures/item/sample.png',seed:123,brief:'A useful sample',caption:'An original sample object'};

test('role contracts distinguish alpha and grayscale requirements without universal art scores',()=>{
    const gray=raster(16,[80,80,80,255]);assert.deepEqual(metrics(gray,'opaque-tile').issues,[]);
    assert.deepEqual(metrics(gray,'tinted-cutout').issues,[]);
    assert.ok(metrics(raster(16,[255,0,0,255]),'tinted-cutout').issues.includes('colored-tint-carrier'));
    assert.ok(metrics(raster(16,[80,80,80,128]),'cutout').issues.includes('nonbinary-alpha'));
    assert.ok(metrics(raster(16,[0,0,0,0]),'opaque-tile').issues.includes('empty-silhouette'));
    assert.ok(metrics(raster(8,[80,80,80,255]),'item').issues.includes('wrong-dimensions'));
    assert.ok(metrics(gray,'item').warnings.includes('no-transparent-background'));
});
test('64px export preserves binary alpha and sampling coordinates; panels do not alter source bytes',()=>{
    const data=new Uint8Array(64*64*4);data.set([200,30,20,255],(2*64+2)*4);
    const native=encodePNG(64,64,data),before=hash(native),small=export16(native);
    assert.deepEqual([...decodePNG(small).data.subarray(0,4)],[200,30,20,255]);
    assert.equal(metrics(small,'item').coverage,1/256);
    assert.deepEqual([decodePNG(evidencePanel(native,small,'item')).width,decodePNG(evidencePanel(native,small,'item')).height],[768,512]);
    assert.equal(hash(native),before);assert.throws(()=>export16(small),/64×64/);
});
test('item fitting restores sparse silhouettes while palette-area retains grayscale and opacity contracts',()=>{
    const data=new Uint8Array(64*64*4);
    for(let y=24;y<40;y++)for(let x=24;x<40;x++)data.set([120,120,120,255],(y*64+x)*4);
    const native=encodePNG(64,64,data),nearest=metrics(export16(native),'item'),fitted=metrics(export16(native,{method:'fit-sprite'}),'item');
    assert.ok(fitted.coverage>nearest.coverage*5);
    const area=export16(native,{method:'palette-area'});assert.deepEqual(metrics(area,'tinted-cutout').issues,[]);
    assert.deepEqual(metrics(export16(raster(64,[80,80,80,255]),{method:'palette-area'}),'opaque-tile').issues,[]);
    assert.throws(()=>export16(native,{method:'unknown'}),/Unknown export/);
});
test('judge parsing fails closed on prose, missing scores and invalid preferences',()=>{
    assert.throws(()=>parseJudge('Looks fine','assess'),/invalid JSON/);
    assert.throws(()=>parseJudge('{"assessment":"promising","scores":{},"issues":[]}','assess'),/Invalid score/);
    assert.throws(()=>parseJudge('{"winner":"C","reason":"fine"}','compare'),/Invalid comparison/);
    assert.equal(parseJudge('```json\n{"winner":"tie","reason":"same"}\n```','compare').winner,'tie');
    assert.equal(stablePreference({winner:'B'},{winner:'A'}),'candidate');
    assert.equal(stablePreference({winner:'A'},{winner:'A'}),'disagreement');
    assert.equal(stablePreference({winner:'tie'},{winner:'tie'}),'tie');
    assert.equal(stablePreference({winner:'A'},{winner:'B'}),'original');
});
test('comparison columns use matched backgrounds and preserve left/right identity',()=>{
    const image=decodePNG(pairPanel(raster(16,[255,0,0,255]),raster(16,[0,0,255,255]),'item'));
    assert.deepEqual([image.width,image.height],[512,544]);
    const pixel=(x,y)=>[...image.data.subarray((y*image.width+x)*4,(y*image.width+x)*4+4)];
    assert.deepEqual(pixel(128,128),[255,0,0,255]);assert.deepEqual(pixel(384,128),[0,0,255,255]);
    assert.deepEqual(pixel(128,400),[255,0,0,255]);assert.deepEqual(pixel(384,400),[0,0,255,255]);
});
test('cohorts reject escaped targets, unsupported roles and duplicate identities',()=>{
    assert.throws(()=>validateCohort({schema:1,assets:[{...asset,target:'assets/minecraft/textures/../../x.png'}]}),/target/);
    assert.throws(()=>validateCohort({schema:1,assets:[{...asset,role:'translucent'}]}),/Unsupported/);
    assert.throws(()=>validateCohort({schema:1,assets:[asset,asset]}),/duplicate/);
});
test('driver freezes source bytes, rejects stale inputs and keeps pack content unchanged',async()=>{
    const dir=mkdtempSync(join(tmpdir(),'forge-texture-pilot-'));
    try{
        const out=join(dir,'pack'),target=join(out,asset.target);mkdirSync(join(out,'assets/minecraft/textures/item'),{recursive:true});
        const bytes=raster(16,[80,80,80,255]);writeFileSync(target,bytes);
        assert.equal(await hashFile(target),hash(bytes));
        const config=join(dir,'config.json');writeFileSync(config,JSON.stringify({out}));
        const cohort=join(dir,'cohort.json');writeFileSync(cohort,JSON.stringify({schema:1,assets:[asset]}));
        const run=join(dir,'run');
        const invoke=command=>spawnSync(process.execPath,[resolve('scripts/texture-validation.mjs'),command,'--cohort',cohort,'--run',run],{encoding:'utf8',env:{...process.env,FORGE_CONFIG:config}});
        assert.equal(invoke('init').status,0);assert.equal(invoke('report').status,0);
        assert.equal(hash(readFileSync(target)),hash(bytes));
        writeFileSync(target,raster(16,[0,0,0,0]));const stale=invoke('report');assert.notEqual(stale.status,0);assert.match(stale.stderr,/Input changed/);
    }finally{rmSync(dir,{recursive:true,force:true});}
});
test('a hanging inference adapter is terminated without changing pack bytes',()=>{
    const dir=mkdtempSync(join(tmpdir(),'forge-texture-timeout-'));
    try{
        const out=join(dir,'pack'),target=join(out,asset.target);mkdirSync(join(out,'assets/minecraft/textures/item'),{recursive:true});
        const bytes=raster(16,[80,80,80,255]);writeFileSync(target,bytes);
        const packConfig=join(dir,'pack-config.json');writeFileSync(packConfig,JSON.stringify({out}));
        const cohort=join(dir,'cohort.json');writeFileSync(cohort,JSON.stringify({schema:1,assets:[asset]}));
        const run=join(dir,'run'),fake=join(dir,'fixture-python');
        writeFileSync(fake,'#!/usr/bin/env node\nif(process.argv.includes("-c"))console.log("{}");else setInterval(()=>{},1000);\n');chmodSync(fake,0o755);
        const environment=join(dir,'environment.json');writeFileSync(environment,'{}');
        const manifest=join(dir,'model.json');writeFileSync(manifest,JSON.stringify({files:[{path:'cohort.json',sha256:hash(readFileSync(cohort))}]}));
        const runtime={python:fake,runtime:resolve('.'),weights:dir,model:dir,manifest,environment};
        const config=join(dir,'runtime.json');writeFileSync(config,JSON.stringify({rdflow:runtime,qwen:runtime}));
        const invoke=(command,args=[])=>spawnSync(process.execPath,[resolve('scripts/texture-validation.mjs'),command,'--cohort',cohort,'--run',run,...args],{encoding:'utf8',timeout:10000,env:{...process.env,FORGE_CONFIG:packConfig}});
        assert.equal(invoke('init').status,0);
        const timed=invoke('generate',['--config',config,'--timeout-ms','100']);assert.notEqual(timed.status,0);assert.match(timed.stderr,/timed out/);
        assert.equal(hash(readFileSync(target)),hash(bytes));
    }finally{rmSync(dir,{recursive:true,force:true});}
});
