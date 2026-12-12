// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {staticRemainderRecipe} from '../producers/model/static-remainder.mjs';
const asset=(name,category='item')=>({target:`assets/minecraft/models/${category}/${name}.json`,category});

test('coral inventory recipes avoid invalid placed rotations and retain named cutout textures',()=>{
    for(const dead of ['', 'dead_'])for(const species of ['brain','bubble','fire','horn','tube']){
        const name=dead+species+'_coral_fan',r=staticRemainderRecipe(asset(name));
        assert.equal(r.model.parent,'minecraft:builtin/generated');
        assert.deepEqual(r.model.textures,{layer0:'minecraft:block/'+name});
        assert.equal(r.model.elements,undefined);
    }
});

test('empty map is static; special behavior never falls through to a generic sprite',()=>{
    assert.equal(staticRemainderRecipe(asset('map')).model.textures.layer0,'minecraft:item/map');
    for(const name of ['bow','crossbow','fishing_rod','shield','trident','clock','compass','recovery_compass','spyglass','bundle','filled_map','potion','splash_potion','lingering_potion','tipped_arrow','firework_star','leather_helmet','leather_chestplate','leather_leggings','leather_boots','leather_horse_armor'])
        assert.equal(staticRemainderRecipe(asset(name)),null,name);
});

test('torch compilation preserves host geometry, tilt, UVs and rescale while binding a texture slot',()=>{
    const raw={textures:{0:'minecraft:block/forge_torch_v1'},elements:[{from:[0,3,7],to:[2,10,9],rotation:{origin:[1,3,8],axis:'z',angle:-22.5,rescale:false},faces:{north:{texture:'#0',uv:[7,6,9,15]}}}]};
    const before=structuredClone(raw);
    const r=staticRemainderRecipe(asset('template_torch_wall','block'),{torchModels:{template_torch_wall:raw}});
    assert.equal(r.parameterized,true);
    assert.deepEqual(r.model.elements[0].rotation,raw.elements[0].rotation);
    assert.deepEqual(r.model.elements[0].faces.north,{texture:'#torch',uv:[7,6,9,15]});
    assert.deepEqual(r.model.textures,{particle:'#torch'});
    assert.deepEqual(raw,before);
    assert.equal(staticRemainderRecipe(asset('template_torch','block')),null);
    const broken=structuredClone(raw);broken.elements[0].faces.north.texture='#missing';
    assert.throws(()=>staticRemainderRecipe(asset('template_torch_wall','block'),{torchModels:{template_torch_wall:broken}}),/Unexpected host texture slot/);
});
