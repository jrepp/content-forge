// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {decodePNG, encodePNG} from './png.mjs';
import {atlasCompanions} from './mod-block-pbr.mjs';

// The relief meshes use half-unit geometry. Keep that precision in the mesh
// while filtering only the opaque material swatches to 16 texels per block.
export function sampleMaterialAtlas({width, height, data}, id) {
    // At game scale, distinguish the oak posts from cedar decking and
    // temper the copper highlights on the still. Preserve the source grain.
    // Darken the court's basalt paving against adjoining blackstone stairs.
    const offsets = {
        'seven_kettles:hearth': {1: -6, 2: 5, 8: -3},
        'seven_kettles:garnet': {0: -9}
    }[id] ?? {};
    if (width !== 128 || height !== width || data.length !== width * height * 4)
        throw Error('Expected a 4×4 atlas of 32px material swatches');
    const size = width / 2;
    const pixels = new Uint8Array(size * size * 4);
    const stride = 4 * width;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        // Integer 2×2 footprints align exactly with every material boundary.
        const i = 2 * y * stride + 8 * x;
        const dest = (y * size + x) * 4;
        const shift = offsets[4 * Math.floor(y / 16) + Math.floor(x / 16)] ?? 0;
        for (let c = 0; c < 4; c++) {
            const p = i + c;
            const sum = data[p] + data[p + 4] + data[p + stride] + data[p + stride + 4];
            if (c === 3 && sum !== 1020) throw Error('Expected opaque material swatches');
            pixels[dest + c] = c === 3 ? 255 : Math.max(0, Math.min(255, Math.round(sum / 4) + shift));
        }
    }
    return {width: size, height: size, data: pixels};
}

export function publishAtlas(id, input, directory) {
    const image = sampleMaterialAtlas(decodePNG(readFileSync(input)), id);
    const maps = atlasCompanions(id, image);
    if (!maps) throw Error('Unknown material atlas ' + id);
    const stem = join(directory, id.split(':')[1]);
    writeFileSync(stem + '.png', encodePNG(image.width, image.height, image.data));
    writeFileSync(stem + '_n.png', maps.normalBytes);
    writeFileSync(stem + '_s.png', maps.specularBytes);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    if (process.argv.length !== 5) throw Error('Usage: publish-atlas.mjs namespace:atlas master.png output_dir');
    publishAtlas(...process.argv.slice(2));
}
