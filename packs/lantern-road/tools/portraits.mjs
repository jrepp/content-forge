// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {decodePNG, encodePNG} from '../../../producers/raster/png.mjs';
import {label} from '../../../scripts/review/block-sheet.mjs';

const pack = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(process.argv[2] ?? join(pack, 'build/proofs/company.png'));
const company = [
    ['wizard', 'Wizard'], ['pip', 'Pip'], ['clover', 'Clover'], ['bramble', 'Bramble'],
    ['fen', 'Fen'], ['rue', 'Rue'], ['moss', 'Moss'], ['lark', 'Lark'],
    ['cinderhart', 'Cinderhart'], ['orc_scout', 'Orc Scout'],
    ['orc_guard', 'Orc Guard'], ['orc_chief', 'Orc Chief'],
];

const columns = 4;
const margin = 32;
const gap = 14;
const cardWidth = 270;
const cardHeight = 280;
const masthead = 108;
const width = 2 * margin + columns * cardWidth + (columns - 1) * gap;
const rows = Math.ceil(company.length / columns);
const height = masthead + rows * cardHeight + (rows - 1) * gap + margin;
const pixels = new Uint8Array(width * height * 4);

function box(x, y, w, h, color) {
    const row = new Uint8Array(w * 4);
    for (let i = 0; i < w; i++) row.set(color, i * 4);
    for (let j = 0; j < h; j++) pixels.set(row, ((y + j) * width + x) * 4);
}

function portrait(source, center, floor, maxWidth, maxHeight) {
    const {width: sw, height: sh, data} = decodePNG(readFileSync(source));
    let left = sw, top = sh, right = -1, bottom = -1;
    for (let j = 0; j < sh; j++) {
        for (let i = 0; i < sw; i++) {
            if (data[(j * sw + i) * 4 + 3] === 0) continue;
            left = Math.min(left, i);
            top = Math.min(top, j);
            right = Math.max(right, i);
            bottom = Math.max(bottom, j);
        }
    }
    if (right < left) throw new Error('Empty Blockbench studio portrait: ' + source);
    const span = right - left + 1;
    const rise = bottom - top + 1;
    const scale = Math.min(maxWidth / span, maxHeight / rise);
    const w = Math.floor(span * scale), h = Math.floor(rise * scale);
    const x = center - Math.floor(w / 2);
    const y = floor - h;
    for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
            const srcX = left + Math.floor((i + .5) * span / w);
            const srcY = top + Math.floor((j + .5) * rise / h);
            const src = (srcY * sw + srcX) * 4;
            const dst = ((y + j) * width + x + i) * 4;
            const alpha = data[src + 3] / 255;
            for (let c = 0; c < 3; c++)
                pixels[dst + c] = Math.round(data[src + c] * alpha + pixels[dst + c] * (1 - alpha));
        }
    }
}

box(0, 0, width, height, [19, 21, 24, 255]);
label(pixels, width, width / 2, 28, 'LANTERN ROAD', 4, [219, 195, 152, 255]);
label(pixels, width, width / 2, 68, 'BLOCKBENCH STUDIO PORTRAITS', 2, [167, 169, 156, 255]);
box(margin, 92, width - 2 * margin, 1, [70, 66, 59, 255]);

for (const [index, [id, name]] of company.entries()) {
    const x = margin + index % columns * (cardWidth + gap);
    const y = masthead + Math.floor(index / columns) * (cardHeight + gap);
    const center = x + cardWidth / 2;
    box(x, y, cardWidth, cardHeight, [59, 59, 56, 255]);
    box(x + 1, y + 1, cardWidth - 2, cardHeight - 2, [27, 29, 33, 255]);
    for (let j = 1; j < 236; j++) {
        const light = Math.round(4 * Math.sin(Math.PI * (j - 1) / 235));
        box(x + 1, y + j, cardWidth - 2, 1, [34 + light, 36 + light, 41 + light, 255]);
    }

    // A dim floor shadow visually anchors the alpha-composited character crop.
    for (let j = -5; j <= 5; j++) {
        const radius = Math.round(36 * Math.sqrt(1 - (j / 6) ** 2));
        box(center - radius, y + 224 + j, radius * 2, 1, [27, 29, 33, 255]);
    }
    portrait(join(pack, 'source/entities', id, 'studio.png'), center, y + 225, 224, 211);
    box(x + 1, y + 236, cardWidth - 2, 1, [67, 64, 57, 255]);
    label(pixels, width, center, y + 252, name, 2, [220, 211, 189, 255]);
}

mkdirSync(dirname(output), {recursive: true});
writeFileSync(output, encodePNG(width, height, pixels));
console.log(`Rendered ${company.length} Blockbench portraits to ${output}`);
