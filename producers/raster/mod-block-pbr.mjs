// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {decodePNG,encodePNG} from './png.mjs';
import {buildPbrCompanions} from './core-pbr-and-lang.mjs';

// Row-major palette order from croft.py, cabin.py, blood.py and carve.py.
// A glass tile can be shared by a window and a lamp, so it cannot be an emitter
// for every model that uses the atlas.
const palettes = new Map([
    ['lantern_road:croft', [16, [
        'stone','stone','stone','stone','chalk',
        'dirt','grass','grass','moss','oak_planks',
        'oak_planks','oak_planks','oak_log','oak_planks','oak_planks',
        'iron_block','gold_block','glass','glass','glass',
        'terracotta','terracotta','linen','linen','stone'
    ]]],
    ['seven_kettles:hearth', [32, [
        'pitch','oak_planks','oak_planks','oak_planks',
        'bamboo','moss','linen','wax',
        'copper_block','gold_block','patina','glass',
        'ink','pearl','berry','orchid'
    ]]],
    ['seven_kettles:garnet', [32, [
        'basalt','deepslate','iron_block','stone',
        'gold_block','parchment','oxblood','polished_stone',
        'polished_stone','glass'
    ]]],
    ['veilstone:strata', [32, [
        'stone','basalt','deepslate','stone',
        'stone','bone_block','copper_block','gold_block',
        'patina','glass'
    ]]]
]);

export function atlasCompanions(id, {width,height,data}) {
    if (!palettes.has(id)) return null;
    const [masterSide,materials] = palettes.get(id);
    const columns = Math.ceil(Math.sqrt(materials.length));
    const side = width === 16*columns ? 16 : masterSide;
    if (width !== side*columns || height !== width || data.length !== width*height*4)
        throw Error('Unexpected material atlas dimensions for '+id);
    const normal = new Uint8Array(data.length), specular = new Uint8Array(data.length);
    // Generate each tile in isolation. Height gradients wrap to the opposite
    // edge of that material, never to the next swatch in the palette.
    for (let i=0; i<columns*columns; i++) {
        const tile = new Uint8Array(side*side*4);
        const offset = 4*((i%columns)*side + Math.floor(i/columns)*side*width);
        for (let y=0; y<side; y++) {
            const start = offset+y*width*4;
            tile.set(data.subarray(start,start+side*4),y*side*4);
        }
        const maps = buildPbrCompanions(materials[i]??'unused',{width:side,height:side,data:tile});
        for (const [dest,bytes] of [[normal,maps.normalBytes],[specular,maps.specularBytes]]) {
            const pixels = decodePNG(bytes).data;
            for (let y=0; y<side; y++)
                dest.set(pixels.subarray(y*side*4,(y+1)*side*4),offset+y*width*4);
        }
    }
    return {material:'atlas',normalBytes:encodePNG(width,height,normal),specularBytes:encodePNG(width,height,specular)};
}

// Material-classify modpack block textures and emit missing LabPBR 1.3 _n.png / _s.png shader maps.
function classifyModBlockForPbr(name) {
    // The reactor's viewing panel is glass, even when its frame has indicators.
    if (name === 'reactor_glass') return {proxyName: 'glass', forceEmissive: false};
    if (/(smelter|infuser|flux|reactor|core_cell|controller|terminal|fluix|hologram|computer|obelisk|energy_core|beacon|lantern|crystal|essence_farmland)/.test(name)) {
        return {proxyName: 'copper_bulb_lit', forceEmissive: true};
    }
    if (/(steel|iron|machine|compressor|turtle|launchpad|launch_pad|turbine|cable|tube|casing|chest|can|grate|drain|faucet|port|tap)/.test(name)) {
        return {proxyName: 'iron_block', forceEmissive: false};
    }
    if (/(copper|bronze|gold|plinth_gold|plinth_bronze)/.test(name)) {
        return {proxyName: 'copper_block', forceEmissive: false};
    }
    if (/(glass|tank|window)/.test(name)) {
        return {proxyName: 'glass', forceEmissive: false};
    }
    if (/(wood|plank|drawer|carpenter|hive|crate|lectern|oak)/.test(name)) {
        return {proxyName: 'oak_planks', forceEmissive: false};
    }
    if (/(farmland|soil|dirt)/.test(name)) {
        return {proxyName: 'farmland', forceEmissive: false};
    }
    return {proxyName: 'polished_deepslate', forceEmissive: false};
}

// Pixel Painter and the stack-wide shader sync must agree on a material.
export function buildModBlockPbr(namespace, stem, decoded) {
    return atlasCompanions(namespace + ':' + stem, decoded)
        ?? buildPbrCompanions(classifyModBlockForPbr(stem).proxyName, decoded);
}
