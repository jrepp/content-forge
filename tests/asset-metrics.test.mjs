// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {measureAsset,assessModelBudget} from '../scripts/asset-metrics.mjs';
import {encodePNG} from '../producers/raster/png.mjs';
const bytes=value=>Buffer.from(JSON.stringify(value));
test('actual geometric faces triangles bones and animation keys are derived from current assets',()=>{
 const m={'minecraft:geometry':[{'bones':[{name:'root',cubes:[{size:[2,3,4],uv:[0,0]},{size:[0,3,4],uv:[0,0]}]},{name:'hand'}]}]};
 const stats=measureAsset('a.geo.json',bytes(m));assert.equal(stats.bones,2);assert.equal(stats.cubes,2);assert.equal(stats.quads,8);assert.equal(stats.triangles,16);
 const animation=measureAsset('a.animation.json',bytes({animations:{idle:{animation_length:2,bones:{hand:{rotation:{'0':[0,0,0],'1':[0,2,0]}}}}}}));assert.equal(animation.animationClips,1);assert.equal(animation.keyframes,2);
 const budget=assessModelBudget(stats,{model:{max_triangles:12,max_bones:8,min_cubes:4}});assert.equal(budget.status,'over-budget');assert.equal(budget.checks.find(c=>c.metric==='cubes').status,'below-target');
 m['minecraft:geometry'][0].bones[0].cubes.push({size:[1,1,1]});assert.equal(measureAsset('a.geo.json',bytes(m)).triangles,28);
});
test('parent and runtime generated models never report misleading zero geometry',()=>{
 const child=bytes({parent:'demo:base'}),parent=bytes({elements:[{from:[0,0,0],to:[1,1,1],faces:{north:{texture:'#all'}}}]});
 assert.equal(measureAsset('child.json',child).triangles,null);assert.equal(measureAsset('child.json',child,{load:()=>parent}).triangles,2);
 const generated=measureAsset('item.json',bytes({parent:'minecraft:item/generated'}));assert.equal(generated.geometryStatus,'runtime-generated');assert.equal(assessModelBudget(generated,{model:{max_triangles:12}}).status,'unmeasured');
 assert.equal(measureAsset('cycle.json',child,{load:()=>child}).geometryStatus,'unresolved-parent');
});
test('texture dimensions memory estimate malformed bounds and Blockbench topology are explicit',()=>{
 const png=encodePNG(8,4,new Uint8Array(128).fill(255));const t=measureAsset('atlas.png',png);assert.equal(t.texels,32);assert.equal(t.estimatedRgbaBytes,128);assert.throws(()=>measureAsset('bad.png',Buffer.alloc(4)),/PNG/);
 const bb={groups:[{uuid:'root'}],outliner:[{uuid:'root',children:[]}],elements:[{type:'cube',from:[0,0,0],to:[1,1,1]},{type:'mesh',vertices:{a:[],b:[],c:[],d:[]},faces:{a:{vertices:['a','b','c','d']}}}],animations:[]};
 const stats=measureAsset('model.bbmodel',bytes(bb));assert.equal(stats.bones,1);assert.equal(stats.cubes,1);assert.equal(stats.meshFaces,1);assert.equal(stats.triangles,14);
 assert.throws(()=>assessModelBudget(stats,{model:{max_triangles:-1}}),/limit/);
});
