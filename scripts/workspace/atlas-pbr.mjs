// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {decodePNG,encodePNG} from '../../producers/raster/png.mjs';
import {buildPbrCompanions} from '../../producers/raster/core-pbr-and-lang.mjs';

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
    const [side,materials] = palettes.get(id);
    const columns = Math.ceil(Math.sqrt(materials.length));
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
