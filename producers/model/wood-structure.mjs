// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Standard cube/stair templates for the bounded underwater structure cohort.
import {prepareModel} from './semantics.mjs';

export const WOOD_STRUCTURE_MEMBERS = ['spruce_planks', 'oak_stairs', 'spruce_stairs'];
const directions = ['down', 'up', 'north', 'south', 'west', 'east'];
const modelRef = name => `minecraft:block/${name}`;
export const constructionDisplay = {
    gui: {rotation:[30,225,0], translation:[0,0,0], scale:[0.625,0.625,0.625]},
    ground: {rotation:[0,0,0], translation:[0,3,0], scale:[0.25,0.25,0.25]},
    fixed: {rotation:[0,0,0], translation:[0,0,0], scale:[0.5,0.5,0.5]},
    thirdperson_righthand: {rotation:[75,45,0], translation:[0,2.5,0], scale:[0.375,0.375,0.375]},
    firstperson_righthand: {rotation:[0,45,0], translation:[0,0,0], scale:[0.4,0.4,0.4]},
};
export function constructionBox(from, to, omit = []) {
    // Omitted UVs use the format's coordinate-derived UVs: eight model units
    // consume eight texture pixels rather than stretching a tile over a riser.
    return {from, to, faces:Object.fromEntries(directions.filter(d=>!omit.includes(d)).map(d=>[d,{texture:'#all'}]))};
}
const box = constructionBox;
export function stairElements(shape) {
    const base = box([0,0,0],[16,8,16],['up']);
    if (shape === 'straight') return [base,
        box([0,8,0],[16,16,8],['down']),
        {from:[0,8,8],to:[16,8,16],faces:{up:{texture:'#all'}}},
    ];
    if (shape === 'inner') return [base,
        box([0,8,0],[16,16,8],['down','south']),
        {from:[0,8,8],to:[8,16,8],faces:{south:{texture:'#all'}}},
        box([8,8,8],[16,16,16],['down','north']),
        {from:[0,8,8],to:[8,8,16],faces:{up:{texture:'#all'}}},
    ];
    if (shape === 'outer') return [base,
        box([8,8,0],[16,16,8],['down']),
        {from:[0,8,8],to:[16,8,16],faces:{up:{texture:'#all'}}},
        {from:[0,8,0],to:[8,8,8],faces:{up:{texture:'#all'}}},
    ];
    throw new Error(`Unsupported stair shape: ${shape}`);
}
export function mirrorHeight(elements) {
    return elements.map(e=>({
        from:[e.from[0],16-e.to[1],e.from[2]], to:[e.to[0],16-e.from[1],e.to[2]],
        faces:Object.fromEntries(Object.entries(e.faces).map(([d,f])=>[d==='up'?'down':d==='down'?'up':d,{...f}])),
    }));
}
function model(material, elements) {
    return prepareModel({credit:'content-forge: wood-structure-v1 standard templates',
        textures:{all:modelRef(material),particle:modelRef(material)}, display:constructionDisplay, elements});
}

export function woodStructureModels() {
    const models = new Map(), states = new Map(), items = new Map();
    for (const wood of ['oak','spruce']) {
        const plank = `${wood}_planks`, stair = `${wood}_stairs`;
        models.set(plank, model(plank,[box([0,0,0],[16,16,16])]));
        if (wood === 'spruce') states.set(plank,{multipart:[{apply:{model:modelRef(plank)}}]});
        for (const shape of ['straight','inner','outer']) for (const half of ['bottom','top']) {
            const name = stair + (shape==='straight'?'':`_${shape}`) + (half==='top'?'_top':'');
            const elements = stairElements(shape);
            models.set(name,model(plank,half==='top'?mirrorHeight(elements):elements));
        }
        const parts = [];
        for (const [facing,rotation] of [['north',0],['east',90],['south',180],['west',270]]) {
            for (const half of ['bottom','top']) for (const shape of ['straight','inner_left','inner_right','outer_left','outer_right']) {
                const y = (rotation+(shape.endsWith('_left')?270:0))%360;
                const suffix = shape==='straight'?'':`_${shape.split('_')[0]}`;
                parts.push({when:{facing,half,shape},apply:{
                    model:modelRef(stair+suffix+(half==='top'?'_top':'')), ...(y?{y}:{}), uvlock:true,
                }});
            }
        }
        // Waterlogging has no solid-geometry variant. The consumer owns fluid
        // geometry; subset selectors resolve exactly once with either value.
        states.set(stair,{multipart:parts});
    }
    for (const name of WOOD_STRUCTURE_MEMBERS) items.set(name,{parent:modelRef(name)});
    return {models,states,items};
}
