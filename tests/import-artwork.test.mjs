// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sampleSprite, sampleTile, neutralChannels, importArtwork} from '../scripts/import-artwork.mjs';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {encodePNG} from '../producers/raster/png.mjs';
test('sprite import preserves silhouette aspect and reserves transparent margins',()=>{
    const data=new Uint8Array(32*32*4);
    for(let y=4;y<28;y++)for(let x=10;x<22;x++)data.set([210,40,20,255],(y*32+x)*4);
    const r=sampleSprite({width:32,height:32,data});
    assert.deepEqual(r.bounds,[10,4,21,27]);
    assert.equal(r.data.filter((v,i)=>i%4===3&&v===255).length,7*14);
    for(let i=0;i<16;i++){assert.equal(r.data[(i*16)*4+3],0);assert.equal(r.data[(i*16+15)*4+3],0);}
});
test('sprite import rejects empty art and opaque background images',()=>{
    assert.throws(()=>sampleSprite({width:16,height:16,data:new Uint8Array(1024)}),/Empty artwork/);
    assert.throws(()=>sampleSprite({width:16,height:16,data:new Uint8Array(1024).fill(255)}),/transparent background/);
});
test('terrain sampling preserves edge-to-edge coverage and rejects transparent terrain',()=>{
    const data=new Uint8Array(32*32*4).fill(255);
    const tile=sampleTile({width:32,height:32,data});
    assert.equal(tile.data.length,16*16*4);
    assert.ok(tile.data.every(v=>v===255));
    assert.throws(()=>sampleTile({width:32,height:32,data:new Uint8Array(32*32*4)}),/transparent samples/);
});
test('normal and specular companions are neutral and preserve the cutout alpha',()=>{
    const c=neutralChannels(new Uint8Array([230,20,10,255,0,0,0,0]));
    assert.deepEqual([...c.normal],[128,128,255,255,128,128,255,0]);
    assert.deepEqual([...c.specular],[0,0,0,255,0,0,0,0]);
});
test('artwork promotion is idempotent and conflicting output preserves the complete texture group',()=>{
    const dir=mkdtempSync(join(tmpdir(),'forge-artwork-'));
    try{
        const batch=join(dir,'batch'),out=join(dir,'out'),retainedRoot=join(dir,'sources');
        mkdirSync(join(batch,'originals'),{recursive:true});mkdirSync(out);
        const target='assets/minecraft/textures/item/apple.png';
        writeFileSync(join(batch,'prompts.json'),JSON.stringify({prompts:[{name:'apple',prompt:'test fixture',target}]}));
        const data=new Uint8Array(32*32*4);for(let y=8;y<24;y++)for(let x=8;x<24;x++)data.set([200,40,20,255],(y*32+x)*4);
        writeFileSync(join(batch,'originals/apple.png'),encodePNG(32,32,data));
        const run=()=>importArtwork({batch,out,build:true,retainedRoot});
        assert.deepEqual(run().counts,{imported:1});assert.deepEqual(run().counts,{existing:1});
        const before=readFileSync(join(out,target.replace('.png','_n.png')));
        writeFileSync(join(out,target),'retained-output');
        const report=run();assert.deepEqual(report.counts,{failed:1});assert.match(report.entries[0].error,/preserved output/);
        assert.equal(readFileSync(join(out,target),'utf8'),'retained-output');
        assert.deepEqual(readFileSync(join(out,target.replace('.png','_n.png'))),before);
        assert.ok(existsSync(join(retainedRoot,'originals/apple.png')));
    }finally{rmSync(dir,{recursive:true,force:true});}
});
