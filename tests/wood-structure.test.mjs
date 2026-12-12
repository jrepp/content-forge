// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {woodStructureModels,WOOD_STRUCTURE_MEMBERS} from '../producers/model/wood-structure.mjs';
import {buildWoodStructure} from '../scripts/wood-structure-pack.mjs';
import {auditPack} from '../scripts/audit.mjs';
import {decodePNG} from '../producers/raster/png.mjs';

const occupied=(elements,p)=>elements.some(e=>e.from.every((v,i)=>p[i]>v&&p[i]<e.to[i]));
const rotate=(p,y)=>{let [x,h,z]=p;for(let i=0;i<y/90;i++)[x,z]=[16-z,x];return [x,h,z];};
const inverse=(p,y)=>rotate(p,(360-y)%360);
const selected=(state,props)=>state.multipart.filter(part=>!part.when || Object.entries(part.when).every(([k,v])=>props[k]===v));
test('every stair state selects one solid of the intended orientation and waterlogging is invariant',()=>{
    const {models,states}=woodStructureModels();let checked=0;
    for(const name of ['oak_stairs','spruce_stairs'])for(const [facing,turn] of [['north',0],['east',90],['south',180],['west',270]]) {
        for(const half of ['bottom','top'])for(const shape of ['straight','inner_left','inner_right','outer_left','outer_right'])for(const waterlogged of ['false','true']) {
            const matches=selected(states.get(name),{facing,half,shape,waterlogged});assert.equal(matches.length,1);
            const apply=matches[0].apply,model=models.get(apply.model.replace('minecraft:block/',''));assert.ok(model);
            let voxels=0;
            for(let x=1;x<16;x+=2)for(let y=1;y<16;y+=2)for(let z=1;z<16;z+=2) {
                const [a,h,b]=inverse([x,y,z],turn),height=half==='top'?16-h:h;
                const front=b<8,side=shape.endsWith('_left')?a<8:a>8;
                const step=shape==='straight'?front:shape.startsWith('inner')?(front||side):(front&&side);
                const expected=height<8||step;
                const actual=occupied(model.elements,inverse([x,y,z],apply.y||0));
                assert.equal(actual,expected,`${name} ${facing}/${half}/${shape} at ${x},${y},${z}`);if(actual)voxels++;
            }
            assert.equal(voxels,shape==='straight'?384:shape.startsWith('inner')?448:320);
            checked++;
        }
    }
    assert.equal(checked,160);
});
test('stair faces separate occupied and empty space without internal or duplicate surfaces',()=>{
    const {models}=woodStructureModels(),axis={west:0,east:0,down:1,up:1,north:2,south:2};
    for(const [name,model] of models) {
        const seen=new Set();
        for(const e of model.elements)for(const [direction,face] of Object.entries(e.faces)) {
            const i=axis[direction],positive=['east','up','south'].includes(direction);
            const p=e.from.map((v,j)=>(v+e.to[j])/2);p[i]=positive?e.to[i]:e.from[i];
            const inside=p.slice(),outside=p.slice();inside[i]+=positive?-0.01:0.01;outside[i]+=positive?0.01:-0.01;
            assert.ok(occupied(model.elements,inside),`${name}/${direction} lacks a solid inside`);
            assert.equal(occupied(model.elements,outside),false,`${name}/${direction} has an internal face`);
            const key=JSON.stringify([direction,e.from,e.to]);assert.ok(!seen.has(key));seen.add(key);
            if(face.cullface)assert.equal(p[i],positive?16:0,`${name} inset face cannot be culled`);
            assert.equal(face.texture,'#all');
        }
    }
});
test('candidate publication pins demand and sources, resolves dependencies and stays unapproved',async()=>{
    const temp=mkdtempSync(join(tmpdir(),'wood-cohort-'));
    try {
        const queuePath=join(temp,'queue.json');
        const queue={fingerprint:'fixture-demand',entries:WOOD_STRUCTURE_MEMBERS.map(name=>({target:`assets/minecraft/blockstates/${name}.json`,disposition:'generate'}))};
        writeFileSync(queuePath,JSON.stringify(queue));
        const request={queuePath,outputRoot:join(temp,'candidates')};
        const first=await buildWoodStructure(request),second=await buildWoodStructure(request);assert.deepEqual(first,second);
        const provenance=JSON.parse(readFileSync(join(first.output,'provenance.json')));
        assert.equal(provenance.status,'candidate');assert.equal(provenance.queueFingerprint,'fixture-demand');
        assert.match(provenance.inputs.textureCore,/^[a-f0-9]{64}$/);assert.ok(provenance.queueSha256);
        assert.deepEqual(auditPack(first.output).issues,[]);
        for(const wood of ['oak','spruce']) {
            const prefix=join(first.output,`assets/minecraft/textures/block/${wood}_planks`);
            const image=decodePNG(readFileSync(prefix+'.png'));assert.equal(image.width,16);assert.equal(image.height,16);
            const material=decodePNG(readFileSync(prefix+'_s.png'));
            for(let i=0;i<material.data.length;i+=4)assert.deepEqual([...material.data.slice(i,i+4)],[0,0,0,255]);
        }
        queue.entries.pop();writeFileSync(queuePath,JSON.stringify(queue));
        await assert.rejects(buildWoodStructure(request),/lacks actionable consumer demand/);
        const entry=provenance.targets.find(t=>t.target.endsWith('spruce_planks.json'));
        writeFileSync(join(first.output,entry.target),'{}');writeFileSync(queuePath,JSON.stringify({...queue,entries:WOOD_STRUCTURE_MEMBERS.map(name=>({target:`assets/minecraft/blockstates/${name}.json`,disposition:'generate'}))}));
        await assert.rejects(buildWoodStructure(request),/Immutable candidate changed/);
    } finally {rmSync(temp,{recursive:true,force:true});}
});
