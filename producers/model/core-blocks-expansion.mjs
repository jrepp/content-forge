// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Core expansion shard 1: missing blockstates, missing block models, missing 16x16
// block diffuse textures, and 3D geometry upgrades for non-cube Minecraft blocks.
import {existsSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeCanvas, makeRng, shadeRgb, mixRgb, DYE_PALETTE, writeExpansionOutputs} from '../raster/pixel-canvas.mjs';
import {loadConfig, repoRoot} from '../../scripts/config.mjs';

const SHARD = 'core-blocks-geometry';
const PRODUCER = 'core-blocks-expansion';
const SHARD_PATH = join(repoRoot, 'work/core-expansion-20261226/shard-1-blocks-geometry.json');

const bt = (name) => `minecraft:block/${name}`;
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

const BLOCK_DISPLAY = {
    gui: {rotation: [30, 225, 0], translation: [0, 0, 0], scale: [0.625, 0.625, 0.625]},
    ground: {rotation: [0, 0, 0], translation: [0, 3, 0], scale: [0.25, 0.25, 0.25]},
    fixed: {rotation: [0, 0, 0], translation: [0, 0, 0], scale: [0.5, 0.5, 0.5]},
    thirdperson_righthand: {rotation: [75, 45, 0], translation: [0, 2.5, 0], scale: [0.375, 0.375, 0.375]},
    thirdperson_lefthand: {rotation: [75, 45, 0], translation: [0, 2.5, 0], scale: [0.375, 0.375, 0.375]},
    firstperson_righthand: {rotation: [0, 45, 0], translation: [0, 0, 0], scale: [0.4, 0.4, 0.4]},
    firstperson_lefthand: {rotation: [0, 225, 0], translation: [0, 0, 0], scale: [0.4, 0.4, 0.4]},
};

function loadProtectedSet() {
    if (!existsSync(SHARD_PATH)) return new Set();
    const raw = JSON.parse(readFileSync(SHARD_PATH, 'utf8'));
    return new Set(raw.protectedTargets || []);
}

// ---------- Texture Generators (16x16 PNGs) ----------

function texStone(rng) {
    const c = makeCanvas(16, 16);
    for (let y = 0; y < 16; y++) {
        const band = ((y % 4) - 1.5) * 3;
        for (let x = 0; x < 16; x++) {
            const n = Math.sin((x + y * 0.6) * 0.9) * 5 + (rng() - 0.5) * 18 + band;
            const v = clamp(125 + n);
            c.put(x, y, [v, v, clamp(v + 2)]);
        }
    }
    for (let i = 0; i < 12; i++) {
        const sx = Math.floor(rng() * 14);
        const sy = Math.floor(rng() * 16);
        const len = 2 + Math.floor(rng() * 3);
        const shade = rng() > 0.5 ? 110 : 138;
        for (let dx = 0; dx < len; dx++) c.put((sx + dx) % 16, sy, [shade, shade, shade + 2]);
    }
    return c.toPNG();
}

function texBedrock(rng) {
    const c = makeCanvas(16, 16);
    const tones = [[34, 36, 40], [58, 60, 66], [88, 92, 98], [126, 130, 136]];
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const idx = Math.floor(rng() * tones.length);
            c.put(x, y, shadeRgb(tones[idx], (rng() - 0.5) * 14));
        }
    }
    for (let i = 0; i < 18; i++) {
        const rx = Math.floor(rng() * 16), ry = Math.floor(rng() * 16);
        const rgb = rng() > 0.45 ? [28, 30, 34] : [132, 136, 142];
        c.rect(rx, ry, 2, 1 + Math.floor(rng() * 2), rgb);
    }
    return c.toPNG();
}

function texNetherrack(rng) {
    const c = makeCanvas(16, 16);
    c.fill([96, 42, 42]);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const v = (rng() - 0.5) * 26;
            c.put(x, y, shadeRgb([104, 44, 42], v));
        }
    }
    for (let i = 0; i < 16; i++) {
        const x = Math.floor(rng() * 15), y = Math.floor(rng() * 15);
        c.rect(x, y, 2, 2, rng() > 0.5 ? [128, 56, 50] : [64, 24, 26]);
    }
    return c.toPNG();
}

function texCoarseDirt(rng) {
    const c = makeCanvas(16, 16);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const d = (rng() - 0.5) * 22;
            c.put(x, y, shadeRgb([124, 88, 58], d));
        }
    }
    // Angular gray gravel pebbles
    const pebbles = [[2, 2, 2, 2], [9, 1, 2, 1], [5, 6, 3, 2], [12, 7, 2, 2], [1, 11, 2, 2], [8, 12, 3, 2], [13, 13, 2, 1]];
    for (const [px, py, pw, ph] of pebbles) {
        const base = rng() > 0.5 ? [108, 108, 112] : [136, 132, 126];
        c.rect(px, py, pw, ph, base);
        c.put(px, py, shadeRgb(base, 18));
        c.put(px + pw - 1, py + ph - 1, shadeRgb(base, -22));
    }
    return c.toPNG();
}

function texGrassTop(rng) {
    const c = makeCanvas(16, 16);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const v = clamp(196 + (rng() - 0.5) * 32);
            c.put(x, y, [v, v, v]);
        }
    }
    for (let i = 0; i < 20; i++) {
        const x = Math.floor(rng() * 16), y = Math.floor(rng() * 16);
        const v = rng() > 0.5 ? 216 : 174;
        c.put(x, y, [v, v, v]);
        c.put((x + 1) % 16, y, [clamp(v - 10), clamp(v - 10), clamp(v - 10)]);
    }
    return c.toPNG();
}

function texGrassSide(rng, snowy = false) {
    const c = makeCanvas(16, 16);
    // Dirt base
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const d = (rng() - 0.5) * 20;
            c.put(x, y, shadeRgb([128, 90, 58], d));
        }
    }
    // Gravel flecks in dirt
    for (let i = 0; i < 14; i++) {
        c.put(Math.floor(rng() * 16), 5 + Math.floor(rng() * 11), rng() > 0.5 ? [98, 66, 42] : [148, 108, 72]);
    }
    // Overhang pattern
    const heights = [3, 4, 3, 5, 4, 3, 4, 5, 3, 4, 4, 3, 5, 4, 3, 4];
    for (let x = 0; x < 16; x++) {
        const h = heights[x];
        for (let y = 0; y < h; y++) {
            if (snowy) {
                const v = clamp(238 - y * 5 + (rng() - 0.5) * 10);
                c.put(x, y, [clamp(v - 6), v, clamp(v + 6)]);
            } else {
                const base = y === h - 1 ? [76, 134, 48] : [98, 160, 62];
                c.put(x, y, shadeRgb(base, (rng() - 0.5) * 16));
            }
        }
    }
    return c.toPNG();
}

function texFarmland(rng, moist = false) {
    const c = makeCanvas(16, 16);
    const ridge = moist ? [74, 46, 26] : [138, 96, 62];
    const mid = moist ? [60, 36, 20] : [118, 80, 50];
    const furrow = moist ? [44, 26, 14] : [92, 60, 36];
    for (let y = 0; y < 16; y++) {
        const row = y % 4;
        const base = row === 0 ? furrow : row === 2 ? ridge : mid;
        for (let x = 0; x < 16; x++) {
            c.put(x, y, shadeRgb(base, (rng() - 0.5) * 14));
        }
    }
    return c.toPNG();
}

function texNylium(rng, warped = false) {
    const c = makeCanvas(16, 16);
    const base = warped ? [28, 128, 122] : [136, 36, 38];
    const hi = warped ? [58, 178, 158] : [178, 52, 48];
    const lo = warped ? [20, 86, 88] : [92, 24, 28];
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const p = rng();
            c.put(x, y, shadeRgb(p > 0.72 ? hi : p < 0.25 ? lo : base, (rng() - 0.5) * 14));
        }
    }
    return c.toPNG();
}

function texNyliumSide(rng, warped = false) {
    const c = makeCanvas(16, 16);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            c.put(x, y, shadeRgb([100, 42, 42], (rng() - 0.5) * 22));
        }
    }
    const cap = warped ? [34, 142, 134] : [148, 40, 40];
    const fringe = [3, 4, 5, 3, 4, 3, 5, 4, 3, 4, 5, 3, 4, 3, 4, 5];
    for (let x = 0; x < 16; x++) {
        for (let y = 0; y < fringe[x]; y++) {
            c.put(x, y, shadeRgb(cap, (rng() - 0.5) * 18));
        }
    }
    return c.toPNG();
}

function texGlowstone(rng) {
    const c = makeCanvas(16, 16);
    c.fill([138, 92, 34]);
    const clusters = [[1, 1, 5, 4], [8, 0, 6, 5], [0, 7, 6, 5], [7, 6, 5, 5], [13, 8, 3, 4], [3, 12, 6, 4], [11, 12, 4, 4]];
    for (const [cx, cy, cw, ch] of clusters) {
        c.rect(cx, cy, cw, ch, [218, 164, 58]);
        if (cw > 2 && ch > 2) c.rect(cx + 1, cy + 1, cw - 2, ch - 2, [248, 224, 124]);
        if (cw > 3 && ch > 3) c.put(cx + 1, cy + 1, [255, 246, 198]);
    }
    c.jitter(rng, 10);
    return c.toPNG();
}

function texSeaLantern(rng) {
    const c = makeCanvas(16, 16);
    c.fill([82, 136, 130]);
    c.rect(1, 1, 14, 14, [132, 192, 186]);
    c.rect(2, 2, 12, 12, [178, 226, 220]);
    c.rect(4, 4, 8, 8, [216, 244, 240]);
    c.rect(6, 6, 4, 4, [240, 252, 250]);
    // Prismarine corner knots
    for (const [x, y] of [[0, 0], [14, 0], [0, 14], [14, 14]]) {
        c.rect(x, y, 2, 2, [64, 110, 108]);
    }
    c.jitter(rng, 6);
    return c.toPNG();
}

function texNoteBlock(rng) {
    const c = makeCanvas(16, 16);
    c.fill([108, 66, 42]);
    c.boxOutline(0, 0, 16, 16, [78, 46, 28]);
    c.rect(2, 2, 12, 12, [54, 32, 20]);
    // Diamond lattice grille
    for (let y = 2; y < 14; y++) {
        for (let x = 2; x < 14; x++) {
            const d1 = (x + y) % 4 === 0;
            const d2 = (x - y + 16) % 4 === 0;
            if (d1 || d2) c.put(x, y, [142, 92, 58]);
        }
    }
    c.jitter(rng, 6);
    return c.toPNG();
}

function texCactusSide(rng) {
    const c = makeCanvas(16, 16);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const rib = (x % 4 === 0 || x % 4 === 3) ? -14 : 10;
            c.put(x, y, shadeRgb([78, 134, 46], rib + (rng() - 0.5) * 10));
        }
    }
    for (const [sx, sy] of [[2, 3], [6, 7], [10, 2], [14, 11], [2, 12], [6, 14], [10, 9], [14, 5]]) {
        c.put(sx, sy, [38, 64, 24]);
        c.put(sx + 1, sy, [218, 224, 186]);
    }
    return c.toPNG();
}

function texCactusTop(rng) {
    const c = makeCanvas(16, 16);
    c.fill([72, 124, 42]);
    c.boxOutline(1, 1, 14, 14, [96, 154, 58]);
    c.rect(3, 3, 10, 10, [84, 140, 50]);
    c.rect(5, 5, 6, 6, [108, 166, 68]);
    c.rect(7, 7, 2, 2, [60, 108, 34]);
    c.jitter(rng, 8);
    return c.toPNG();
}

function texAllium(rng) {
    const c = makeCanvas(16, 16);
    const stem = [72, 136, 52];
    c.line(8, 6, 8, 15, stem);
    c.line(7, 13, 5, 11, [90, 158, 64]);
    c.line(8, 12, 10, 10, [90, 158, 64]);
    c.disc(7.5, 4.5, 3.2, [168, 104, 206]);
    c.disc(7, 4, 2, [198, 140, 232]);
    for (const [px, py] of [[6, 2], [9, 3], [5, 5], [10, 5], [8, 6]]) c.put(px, py, [224, 180, 246]);
    c.jitter(rng, 7);
    return c.toPNG();
}

function texAzureBluet(rng) {
    const c = makeCanvas(16, 16);
    const stem = [74, 140, 54];
    c.line(8, 9, 8, 15, stem);
    c.line(8, 11, 5, 7, stem);
    c.line(8, 10, 11, 6, stem);
    const bloom = (cx, cy) => {
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) c.put(cx + dx, cy + dy, [224, 238, 248]);
        c.put(cx, cy, [242, 204, 58]);
    };
    bloom(5, 6);
    bloom(11, 5);
    bloom(8, 9);
    c.jitter(rng, 5);
    return c.toPNG();
}

function texBlueOrchid(rng) {
    const c = makeCanvas(16, 16);
    c.line(7, 7, 8, 15, [68, 134, 52]);
    c.line(8, 13, 5, 11, [86, 154, 62]);
    c.line(8, 12, 11, 10, [86, 154, 62]);
    const petal = (cx, cy) => {
        c.disc(cx, cy, 1.8, [56, 178, 232]);
        c.put(cx, cy - 1, [122, 218, 248]);
        c.put(cx, cy, [238, 246, 252]);
    };
    petal(8, 4);
    petal(5, 7);
    petal(10, 8);
    c.jitter(rng, 6);
    return c.toPNG();
}

function texDandelion(rng) {
    const c = makeCanvas(16, 16);
    c.line(8, 8, 8, 15, [72, 138, 48]);
    c.line(7, 14, 4, 12, [92, 162, 62]);
    c.line(9, 14, 12, 12, [92, 162, 62]);
    c.disc(8, 6, 2.5, [244, 204, 42]);
    for (const [px, py] of [[6, 4], [8, 3], [10, 4], [5, 6], [11, 6]]) c.put(px, py, [252, 224, 82]);
    c.put(8, 6, [218, 158, 24]);
    c.jitter(rng, 6);
    return c.toPNG();
}

function texLilyOfTheValley(rng) {
    const c = makeCanvas(16, 16);
    c.line(6, 15, 6, 5, [68, 132, 48]);
    c.line(6, 5, 10, 4, [68, 132, 48]);
    c.rect(8, 10, 3, 5, [86, 156, 60]);
    c.put(10, 9, [86, 156, 60]);
    const bell = (bx, by) => {
        c.rect(bx, by, 2, 2, [242, 246, 248]);
        c.put(bx, by + 2, [218, 228, 232]);
    };
    bell(9, 5);
    bell(7, 7);
    bell(11, 7);
    c.jitter(rng, 5);
    return c.toPNG();
}

function texPoppy(rng) {
    const c = makeCanvas(16, 16);
    c.line(8, 7, 8, 15, [70, 136, 48]);
    c.line(7, 13, 5, 11, [88, 158, 62]);
    c.line(9, 12, 11, 11, [88, 158, 62]);
    c.disc(8, 5, 2.8, [206, 38, 34]);
    c.rect(7, 4, 2, 2, [42, 34, 34]);
    c.put(6, 3, [238, 68, 54]);
    c.put(10, 3, [238, 68, 54]);
    c.jitter(rng, 6);
    return c.toPNG();
}

function texGrayGrassTuft(rng, tallMode) {
    const c = makeCanvas(16, 16);
    const blades = tallMode === 'bottom'
        ? [[3, 15, 2, 0], [6, 15, 5, 0], [8, 15, 8, 0], [10, 15, 11, 0], [13, 15, 14, 0], [4, 15, 4, 3], [11, 15, 12, 2]]
        : tallMode === 'top'
            ? [[2, 15, 1, 4], [5, 15, 4, 2], [8, 15, 8, 1], [11, 15, 12, 3], [14, 15, 14, 6]]
            : [[3, 15, 2, 7], [5, 15, 5, 5], [8, 15, 7, 4], [10, 15, 11, 5], [13, 15, 14, 8]];
    for (const [x0, y0, x1, y1] of blades) {
        const steps = Math.max(Math.abs(y1 - y0), 1);
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const x = Math.round(x0 + (x1 - x0) * t);
            const y = Math.round(y0 + (y1 - y0) * t);
            const v = clamp(182 + t * 34 + (rng() - 0.5) * 16);
            c.put(x, y, [v, v, v]);
        }
    }
    return c.toPNG();
}

function texLargeFern(rng, topHalf) {
    const c = makeCanvas(16, 16);
    const yStart = topHalf ? 2 : 0;
    for (let y = yStart; y < 16; y++) {
        const shade = clamp(180 + (15 - y) * 2 + (rng() - 0.5) * 12);
        c.put(7, y, [shade, shade, shade]);
        c.put(8, y, [clamp(shade - 10), clamp(shade - 10), clamp(shade - 10)]);
        if (y % 2 === 0) {
            const span = topHalf ? Math.max(1, Math.floor((y - 1) / 2.2)) : 5;
            for (let dx = 1; dx <= span; dx++) {
                const lv = clamp(196 - dx * 5 + (rng() - 0.5) * 14);
                c.put(7 - dx, y, [lv, lv, lv]);
                c.put(8 + dx, y, [lv, lv, lv]);
            }
        }
    }
    return c.toPNG();
}

function texLilyPad(rng) {
    const c = makeCanvas(16, 16);
    for (let y = 1; y < 15; y++) {
        for (let x = 1; x < 15; x++) {
            const dx = x - 7.5, dy = y - 7.5;
            if (dx * dx + dy * dy <= 42 && !(x >= 8 && y >= 7 && y <= 8 && x <= 13)) {
                const v = clamp(192 + (rng() - 0.5) * 20);
                c.put(x, y, [v, v, v]);
            }
        }
    }
    return c.toPNG();
}

function texMushroom(rng, kind) {
    const c = makeCanvas(16, 16);
    const stalk = kind === 'crimson' || kind === 'warped' ? [216, 206, 186] : [224, 214, 194];
    c.rect(7, 10, 2, 6, stalk);
    if (kind === 'brown') {
        c.rect(4, 7, 8, 3, [142, 102, 68]);
        c.rect(5, 6, 6, 1, [164, 122, 84]);
    } else if (kind === 'red') {
        c.rect(4, 7, 8, 3, [196, 46, 38]);
        c.rect(5, 6, 6, 1, [212, 58, 48]);
        for (const [sx, sy] of [[5, 8], [7, 7], [10, 8], [9, 9]]) c.put(sx, sy, [242, 238, 232]);
    } else if (kind === 'crimson') {
        c.rect(3, 7, 10, 3, [152, 34, 42]);
        c.rect(4, 5, 8, 2, [176, 46, 52]);
        for (const [sx, sy] of [[4, 8], [7, 6], [10, 7], [11, 9]]) c.put(sx, sy, [242, 162, 52]);
    } else {
        c.rect(3, 7, 10, 3, [26, 138, 134]);
        c.rect(4, 5, 8, 2, [42, 174, 164]);
        for (const [sx, sy] of [[4, 8], [7, 6], [10, 7], [11, 9]]) c.put(sx, sy, [244, 152, 46]);
    }
    c.jitter(rng, 7);
    return c.toPNG();
}

function texNetherSproutOrRoots(rng, roots) {
    const c = makeCanvas(16, 16);
    const strands = roots
        ? [[3, 15, 2, 7], [6, 15, 5, 4], [8, 15, 9, 3], [11, 15, 13, 6], [13, 15, 14, 9]]
        : [[4, 15, 4, 10], [7, 15, 6, 8], [9, 15, 10, 8], [12, 15, 12, 11]];
    for (const [x0, y0, x1, y1] of strands) {
        c.line(x0, y0, x1, y1, [26, 148, 146]);
        c.put(x1, y1, [74, 214, 204]);
    }
    c.jitter(rng, 8);
    return c.toPNG();
}

function texDoubleFlower(rng, kind, topHalf) {
    const c = makeCanvas(16, 16);
    const stem = [66, 128, 46];
    const leaf = [86, 154, 58];
    const yTop = topHalf ? 4 : 0;
    c.line(7, yTop, 7, 15, stem);
    c.line(8, yTop + 1, 9, 15, stem);
    for (let y = yTop + 2; y < 15; y += 4) {
        c.rect(4, y, 3, 2, leaf);
        c.rect(9, y + 1, 3, 2, leaf);
    }
    if (kind === 'rose_bush') {
        const rose = (rx, ry) => { c.disc(rx, ry, 1.8, [184, 32, 34]); c.put(rx, ry, [228, 72, 64]); };
        if (topHalf) { rose(5, 5); rose(10, 4); rose(8, 8); }
        else { rose(5, 9); rose(11, 7); }
    } else if (kind === 'peony') {
        const bloom = (bx, by) => { c.disc(bx, by, 2.1, [228, 134, 182]); c.put(bx, by, [248, 186, 216]); };
        if (topHalf) { bloom(5, 5); bloom(10, 5); bloom(8, 9); }
        else { bloom(5, 10); }
    } else if (kind === 'lilac') {
        if (topHalf) {
            c.rect(4, 1, 4, 8, [174, 122, 204]);
            c.rect(8, 2, 4, 8, [192, 142, 222]);
            c.put(5, 2, [218, 182, 242]);
            c.put(10, 3, [218, 182, 242]);
        }
    }
    c.jitter(rng, 7);
    return c.toPNG();
}

function texSunflower(rng, part) {
    const c = makeCanvas(16, 16);
    if (part === 'bottom' || part === 'top') {
        const y0 = part === 'top' ? 5 : 0;
        c.rect(7, y0, 2, 16 - y0, [74, 138, 48]);
        c.rect(4, y0 + 4, 3, 2, [92, 162, 60]);
        c.rect(9, y0 + 6, 3, 2, [92, 162, 60]);
        if (part === 'top') c.rect(6, 4, 4, 2, [92, 162, 60]);
    } else {
        // sunflower_front
        c.disc(7.5, 7.5, 6.2, [244, 198, 38]);
        for (let a = 0; a < 12; a++) {
            const ang = (a / 12) * Math.PI * 2;
            c.put(7.5 + Math.cos(ang) * 6, 7.5 + Math.sin(ang) * 6, [252, 226, 86]);
        }
        c.disc(7.5, 7.5, 3.3, [86, 54, 28]);
        c.disc(7.5, 7.5, 2.0, [62, 38, 18]);
    }
    c.jitter(rng, 6);
    return c.toPNG();
}

function texTallSeagrass(rng, topHalf) {
    const c = makeCanvas(16, 16);
    const blades = [3, 6, 9, 12];
    for (const bx of blades) {
        const yStart = topHalf ? 2 + (bx % 3) : 0;
        for (let y = yStart; y < 16; y++) {
            const sway = Math.round(Math.sin(y * 0.6 + bx) * 0.8);
            const col = topHalf ? [52, 152, 92] : [42, 128, 76];
            c.put(bx + sway, y, shadeRgb(col, (rng() - 0.5) * 18));
        }
    }
    return c.toPNG();
}

function texAmethyst(rng, stage) {
    const c = makeCanvas(16, 16);
    // stage: 0=small, 1=medium, 2=large, 3=cluster
    const heights = [4, 7, 10, 14];
    const h = heights[stage];
    const spires = stage === 0
        ? [[6, 3], [9, 4]]
        : stage === 1
            ? [[5, 5], [7, 7], [10, 4]]
            : stage === 2
                ? [[4, 6], [7, 10], [10, 7]]
                : [[3, 8], [6, 14], [9, 12], [12, 7]];
    for (const [sx, sh] of spires) {
        const top = 16 - Math.min(h, sh);
        for (let y = top; y < 16; y++) {
            const w = y === top ? 1 : 2;
            for (let dx = 0; dx < w; dx++) {
                const col = y === top ? [232, 194, 252] : dx === 0 ? [184, 108, 232] : [132, 60, 186];
                c.put(sx + dx, y, shadeRgb(col, (rng() - 0.5) * 10));
            }
        }
    }
    c.rect(4, 14, 8, 2, [112, 48, 164]);
    return c.toPNG();
}

function texWheatStage(rng, stage) {
    const c = makeCanvas(16, 16);
    const h = 2 + Math.round((stage / 7) * 12);
    const ripe = stage >= 5;
    const stalkCol = stage >= 6 ? [186, 152, 58] : [92, 148, 48];
    const headCol = stage === 7 ? [226, 186, 74] : stage >= 5 ? [196, 174, 72] : [126, 182, 68];
    for (const x of [3, 6, 10, 13]) {
        const top = 16 - h + (x % 2);
        c.line(x, 15, x, top, stalkCol);
        if (stage >= 2) {
            c.rect(x, top, 2, ripe ? 4 : 2, headCol);
        }
    }
    c.jitter(rng, 7);
    return c.toPNG();
}

function texLeafCropStage(rng, kind, stage) {
    const c = makeCanvas(16, 16);
    const heights = [4, 7, 10, 12];
    const h = heights[stage];
    const leaf = kind === 'beetroots' ? [68, 128, 52] : [76, 152, 54];
    for (const bx of [3, 7, 11]) {
        const top = 16 - h + (bx % 2);
        c.line(bx, 15, bx, top, leaf);
        if (stage >= 1) {
            c.put(bx - 1, top + 2, shadeRgb(leaf, 18));
            c.put(bx + 1, top + 1, shadeRgb(leaf, 18));
        }
        if (kind === 'potatoes' && stage === 2) c.put(bx, top + 1, [242, 242, 246]);
        if (stage === 3) {
            const root = kind === 'carrots' ? [236, 126, 34] : kind === 'beetroots' ? [156, 38, 66] : [196, 162, 84];
            c.rect(bx, 14, 2, 2, root);
        }
    }
    c.jitter(rng, 7);
    return c.toPNG();
}

function texNetherWartStage(rng, stage) {
    const c = makeCanvas(16, 16);
    const h = [4, 8, 12][stage];
    for (const bx of [3, 7, 11]) {
        const top = 16 - h + (bx % 2);
        c.rect(bx, top + 2, 2, 14 - top, [132, 28, 34]);
        c.rect(bx - 1, top, 3, 3, [176, 42, 46]);
        c.put(bx, top, [212, 68, 58]);
    }
    c.jitter(rng, 7);
    return c.toPNG();
}

function texTorchflowerCrop(rng, stage) {
    const c = makeCanvas(16, 16);
    if (stage === 0) {
        c.rect(7, 12, 2, 4, [52, 118, 76]);
        c.put(6, 12, [74, 146, 94]);
        c.put(9, 12, [74, 146, 94]);
    } else {
        c.rect(7, 9, 2, 7, [52, 118, 76]);
        c.rect(5, 11, 6, 2, [74, 146, 94]);
        c.rect(6, 6, 4, 3, [238, 128, 34]);
        c.rect(7, 5, 2, 2, [252, 204, 64]);
    }
    c.jitter(rng, 5);
    return c.toPNG();
}

function texRailCorner(rng) {
    const c = makeCanvas(16, 16);
    // Curved oak sleepers along quarter arc centered at (15, 15)
    for (const r of [4, 8, 12]) {
        for (let a = 0.15; a <= 1.42; a += 0.12) {
            const x = Math.round(15 - Math.cos(a) * r);
            const y = Math.round(15 - Math.sin(a) * r);
            c.rect(x, y, 2, 2, [126, 92, 54]);
        }
    }
    // Two metallic curved iron rails at r=4.5 and r=11.5
    for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * (Math.PI / 2);
        for (const r of [4.2, 11.5]) {
            const x = Math.round(15 - Math.cos(a) * r);
            const y = Math.round(15 - Math.sin(a) * r);
            c.put(x, y, [176, 182, 190]);
            c.put(x + (r < 8 ? 1 : 0), y, [124, 128, 136]);
        }
    }
    c.jitter(rng, 6);
    return c.toPNG();
}

function texActiveSpecialRail(rng, kind) {
    const c = makeCanvas(16, 16);
    // Oak sleepers
    for (const y of [1, 5, 9, 13]) c.rect(1, y, 14, 2, [124, 88, 52]);
    // Outer rails (gold for powered, iron for detector/activator)
    const railCol = kind === 'powered' ? [226, 184, 58] : [176, 182, 190];
    c.rect(2, 0, 2, 16, railCol);
    c.rect(12, 0, 2, 16, railCol);
    // Glowing active redstone center
    c.rect(6, 0, 4, 16, [158, 22, 18]);
    c.rect(7, 0, 2, 16, [248, 58, 36]);
    if (kind === 'detector') {
        c.rect(5, 5, 6, 6, [118, 122, 128]);
        c.rect(6, 6, 4, 4, [252, 68, 42]);
    } else if (kind === 'activator') {
        c.rect(7, 6, 2, 4, [255, 164, 96]);
    }
    c.jitter(rng, 6);
    return c.toPNG();
}

function texGlassPaneTop() {
    const c = makeCanvas(16, 16);
    for (let y = 0; y < 16; y++) {
        const isBorder = y === 0 || y === 15;
        c.put(7, y, isBorder ? [212, 240, 246] : [184, 224, 234], isBorder ? 255 : 210);
        c.put(8, y, isBorder ? [212, 240, 246] : [168, 212, 224], isBorder ? 255 : 210);
    }
    return c.toPNG();
}

function texTorch(rng) {
    const c = makeCanvas(16, 16);
    // Wooden handle at x=7..8, y=8..15
    c.rect(7, 8, 2, 8, [132, 92, 52]);
    c.put(7, 9, [104, 70, 38]);
    c.put(8, 12, [104, 70, 38]);
    // Flame head at x=7..8, y=6..8 + top wisp y=4..5
    c.rect(7, 6, 2, 2, [252, 198, 54]);
    c.put(7, 6, [255, 238, 146]);
    c.put(8, 7, [238, 124, 34]);
    c.put(7, 5, [248, 162, 44]);
    c.put(8, 5, [255, 226, 98]);
    c.jitter(rng, 5);
    return c.toPNG();
}

// ---------- Model & Blockstate Builders ----------

const ALL_DIRS = ['north', 'south', 'east', 'west', 'up', 'down'];

function boxFaces(tex, uvs = {}, cull = false, tint = undefined) {
    const out = {};
    for (const dir of ALL_DIRS) {
        const f = {texture: tex};
        if (uvs[dir]) f.uv = uvs[dir];
        if (cull) f.cullface = dir;
        if (tint !== undefined) f.tintindex = tint;
        out[dir] = f;
    }
    return out;
}

function cubeModel(tex, extraFaces = {}) {
    const faces = boxFaces('#all', {}, true);
    for (const [k, v] of Object.entries(extraFaces)) faces[k] = {...faces[k], ...v};
    return {
        credit: 'content-forge (core expansion cube)',
        textures: {all: bt(tex), particle: bt(tex)},
        display: BLOCK_DISPLAY,
        elements: [{from: [0, 0, 0], to: [16, 16, 16], faces}],
    };
}

function crossModel(tex, {tint = false, shade = false} = {}) {
    const f = (t) => (tint ? {uv: [0, 0, 16, 16], texture: t, tintindex: 0} : {uv: [0, 0, 16, 16], texture: t});
    return {
        credit: 'content-forge (core expansion cross)',
        ambientocclusion: false,
        textures: {cross: bt(tex), particle: bt(tex)},
        elements: [
            {
                from: [0.8, 0, 8],
                to: [15.2, 16, 8],
                rotation: {origin: [8, 8, 8], axis: 'y', angle: 45},
                shade,
                faces: {north: f('#cross'), south: f('#cross')},
            },
            {
                from: [0.8, 0, 8],
                to: [15.2, 16, 8],
                rotation: {origin: [8, 8, 8], axis: 'y', angle: -45},
                shade,
                faces: {north: f('#cross'), south: f('#cross')},
            },
        ],
    };
}

function cropModel(tex) {
    const f = {uv: [0, 0, 16, 16], texture: '#crop'};
    return {
        credit: 'content-forge (core expansion crop)',
        ambientocclusion: false,
        textures: {crop: bt(tex), particle: bt(tex)},
        elements: [
            {from: [4, 0, 0], to: [4, 16, 16], shade: false, faces: {west: f, east: f}},
            {from: [12, 0, 0], to: [12, 16, 16], shade: false, faces: {west: f, east: f}},
            {from: [0, 0, 4], to: [16, 16, 4], shade: false, faces: {north: f, south: f}},
            {from: [0, 0, 12], to: [16, 16, 12], shade: false, faces: {north: f, south: f}},
        ],
    };
}

function singleVariantState(modelName) {
    return {variants: {'': {model: bt(modelName)}}};
}

function facing4State(modelName) {
    return {
        variants: {
            'facing=north': {model: bt(modelName)},
            'facing=east': {model: bt(modelName), y: 90},
            'facing=south': {model: bt(modelName), y: 180},
            'facing=west': {model: bt(modelName), y: 270},
        },
    };
}

function facing6State(modelName) {
    return {
        variants: {
            'facing=up': {model: bt(modelName)},
            'facing=down': {model: bt(modelName), x: 180},
            'facing=north': {model: bt(modelName), x: 90},
            'facing=east': {model: bt(modelName), x: 90, y: 90},
            'facing=south': {model: bt(modelName), x: 90, y: 180},
            'facing=west': {model: bt(modelName), x: 90, y: 270},
        },
    };
}

function candleStick(x0, z0, x1, z1, h) {
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const sideUv = [7, 14 - h, 10, 14];
    const wickFace = {uv: [8, 4, 9, 5], texture: '#all'};
    return [
        {
            from: [x0, 0, z0],
            to: [x1, h, z1],
            faces: {
                north: {uv: sideUv, texture: '#all'},
                south: {uv: sideUv, texture: '#all'},
                east: {uv: sideUv, texture: '#all'},
                west: {uv: sideUv, texture: '#all'},
                up: {uv: [7, 5, 10, 8], texture: '#all'},
                down: {uv: [7, 11, 10, 14], texture: '#all', cullface: 'down'},
            },
        },
        {
            from: [cx - 0.5, h, cz],
            to: [cx + 0.5, h + 1.5, cz],
            rotation: {origin: [cx, h, cz], axis: 'y', angle: 45},
            shade: false,
            faces: {north: wickFace, south: wickFace},
        },
        {
            from: [cx - 0.5, h, cz],
            to: [cx + 0.5, h + 1.5, cz],
            rotation: {origin: [cx, h, cz], axis: 'y', angle: -45},
            shade: false,
            faces: {north: wickFace, south: wickFace},
        },
    ];
}

function candleModel(tex, count) {
    const elements = count === 1
        ? candleStick(7, 7, 9, 9, 6)
        : count === 2
            ? [...candleStick(5, 7, 7, 9, 6), ...candleStick(9, 6, 11, 8, 5)]
            : count === 3
                ? [...candleStick(5, 6, 7, 8, 6), ...candleStick(9, 6, 11, 8, 4), ...candleStick(7, 9, 9, 11, 5)]
                : [...candleStick(5, 5, 7, 7, 6), ...candleStick(9, 5, 11, 7, 5), ...candleStick(5, 9, 7, 11, 4), ...candleStick(9, 9, 11, 11, 5)];
    return {
        credit: 'content-forge (core expansion candle)',
        ambientocclusion: false,
        textures: {all: bt(tex), particle: bt(tex)},
        display: BLOCK_DISPLAY,
        elements,
    };
}

function cauldronModel(tex, fillLevel = 0) {
    const rimUv = [0, 0, 16, 4];
    const bodyUv = [0, 2, 16, 14];
    const elements = [
        // 4 legs
        {from: [0, 0, 0], to: [4, 3, 4], faces: boxFaces('#side', {north: [0, 13, 4, 16], south: [0, 13, 4, 16], east: [0, 13, 4, 16], west: [0, 13, 4, 16], down: [0, 12, 4, 16]})},
        {from: [12, 0, 0], to: [16, 3, 4], faces: boxFaces('#side', {north: [12, 13, 16, 16], south: [12, 13, 16, 16], east: [12, 13, 16, 16], west: [12, 13, 16, 16], down: [12, 12, 16, 16]})},
        {from: [0, 0, 12], to: [4, 3, 16], faces: boxFaces('#side', {north: [0, 13, 4, 16], south: [0, 13, 4, 16], east: [0, 13, 4, 16], west: [0, 13, 4, 16], down: [0, 12, 4, 16]})},
        {from: [12, 0, 12], to: [16, 3, 16], faces: boxFaces('#side', {north: [12, 13, 16, 16], south: [12, 13, 16, 16], east: [12, 13, 16, 16], west: [12, 13, 16, 16], down: [12, 12, 16, 16]})},
        // Floor
        {from: [0, 3, 0], to: [16, 4, 16], faces: boxFaces('#side', {up: [0, 0, 16, 16], down: [0, 0, 16, 16]})},
        // 4 walls
        {from: [0, 4, 0], to: [16, 16, 2], faces: boxFaces('#side', {north: bodyUv, south: bodyUv, up: rimUv})},
        {from: [0, 4, 14], to: [16, 16, 16], faces: boxFaces('#side', {north: bodyUv, south: bodyUv, up: rimUv})},
        {from: [0, 4, 2], to: [2, 16, 14], faces: boxFaces('#side', {east: bodyUv, west: bodyUv, up: [0, 2, 2, 14]})},
        {from: [14, 4, 2], to: [16, 16, 14], faces: boxFaces('#side', {east: bodyUv, west: bodyUv, up: [14, 2, 16, 14]})},
    ];
    if (fillLevel > 0) {
        const yTop = fillLevel === 1 ? 9 : fillLevel === 2 ? 12 : 15;
        elements.push({
            from: [2, 4, 2],
            to: [14, yTop, 14],
            faces: {
                up: {uv: [4, 6, 12, 11], texture: '#fill'},
            },
        });
    }
    return {
        credit: 'content-forge (core expansion cauldron)',
        textures: {side: bt('cauldron'), fill: bt(tex), particle: bt('cauldron')},
        display: BLOCK_DISPLAY,
        elements,
    };
}

function flowerPotElements(plantTex = null) {
    const potFace = {uv: [5, 9, 11, 15], texture: '#flowerpot'};
    const rimFace = {uv: [5, 9, 11, 10], texture: '#flowerpot'};
    const elements = [
        {from: [5, 0, 5], to: [11, 6, 6], faces: {north: potFace, south: potFace, east: potFace, west: potFace, up: rimFace, down: rimFace}},
        {from: [5, 0, 10], to: [11, 6, 11], faces: {north: potFace, south: potFace, east: potFace, west: potFace, up: rimFace, down: rimFace}},
        {from: [5, 0, 6], to: [6, 6, 10], faces: {north: potFace, south: potFace, east: potFace, west: potFace, up: rimFace, down: rimFace}},
        {from: [10, 0, 6], to: [11, 6, 10], faces: {north: potFace, south: potFace, east: potFace, west: potFace, up: rimFace, down: rimFace}},
        {from: [6, 0, 6], to: [10, 1, 10], faces: {up: potFace, down: potFace}},
        {from: [6, 1, 6], to: [10, 4, 10], faces: {up: {uv: [0, 0, 16, 16], texture: '#dirt'}}},
    ];
    if (plantTex) {
        const pf = {uv: [0, 0, 16, 16], texture: '#plant'};
        elements.push(
            {from: [3, 4, 8], to: [13, 16, 8], rotation: {origin: [8, 8, 8], axis: 'y', angle: 45}, shade: false, faces: {north: pf, south: pf}},
            {from: [3, 4, 8], to: [13, 16, 8], rotation: {origin: [8, 8, 8], axis: 'y', angle: -45}, shade: false, faces: {north: pf, south: pf}},
        );
    }
    return elements;
}

export function buildCoreBlocksExpansion({outDir = loadConfig().outDir} = {}) {
    const protectedSet = loadProtectedSet();
    const entries = [];
    const seen = new Set();

    const addEntry = (target, payload, recipe, isBinary = false) => {
        if (protectedSet.has(target)) {
            throw new Error(`Refusing to overwrite protected target: ${target}`);
        }
        if (seen.has(target)) return;
        seen.add(target);
        if (isBinary) entries.push({target, bytes: payload, recipe});
        else entries.push({target, json: payload, recipe});
    };

    const addTextureIfMissing = (name, builder, recipe) => {
        const target = `assets/minecraft/textures/block/${name}.png`;
        if (protectedSet.has(target) || existsSync(join(outDir, target))) return;
        const rng = makeRng(target);
        addEntry(target, builder(rng), recipe, true);
    };

    const addModel = (name, model, recipe) => addEntry(`assets/minecraft/models/block/${name}.json`, model, recipe);
    const addState = (name, state, recipe) => addEntry(`assets/minecraft/blockstates/${name}.json`, state, recipe);

    // ---- A. Missing Diffuse Block Textures (only emitted when absent in outDir) ----
    addTextureIfMissing('stone', texStone, 'terrain-stone-strata');
    addTextureIfMissing('bedrock', texBedrock, 'terrain-bedrock-crags');
    addTextureIfMissing('netherrack', texNetherrack, 'terrain-netherrack-cobble');
    addTextureIfMissing('coarse_dirt', texCoarseDirt, 'terrain-coarse-dirt-pebbles');
    addTextureIfMissing('grass_block_top', texGrassTop, 'terrain-grass-top-tinted');
    addTextureIfMissing('grass_block_side', (rng) => texGrassSide(rng, false), 'terrain-grass-side-overhang');
    addTextureIfMissing('grass_block_snow', (rng) => texGrassSide(rng, true), 'terrain-grass-snow-overhang');
    addTextureIfMissing('farmland', (rng) => texFarmland(rng, false), 'terrain-farmland-dry');
    addTextureIfMissing('farmland_moist', (rng) => texFarmland(rng, true), 'terrain-farmland-moist');
    addTextureIfMissing('crimson_nylium', (rng) => texNylium(rng, false), 'terrain-crimson-nylium');
    addTextureIfMissing('crimson_nylium_side', (rng) => texNyliumSide(rng, false), 'terrain-crimson-nylium-side');
    addTextureIfMissing('warped_nylium', (rng) => texNylium(rng, true), 'terrain-warped-nylium');
    addTextureIfMissing('warped_nylium_side', (rng) => texNyliumSide(rng, true), 'terrain-warped-nylium-side');
    addTextureIfMissing('glowstone', texGlowstone, 'terrain-glowstone-crystal');
    addTextureIfMissing('sea_lantern', texSeaLantern, 'terrain-sea-lantern-crystal');
    addTextureIfMissing('note_block', texNoteBlock, 'terrain-note-block-grille');
    addTextureIfMissing('cactus_side', texCactusSide, 'flora-cactus-side-ribbed');
    addTextureIfMissing('cactus_top', texCactusTop, 'flora-cactus-top-crown');

    addTextureIfMissing('allium', texAllium, 'flora-flower-allium');
    addTextureIfMissing('azure_bluet', texAzureBluet, 'flora-flower-azure-bluet');
    addTextureIfMissing('blue_orchid', texBlueOrchid, 'flora-flower-blue-orchid');
    addTextureIfMissing('dandelion', texDandelion, 'flora-flower-dandelion');
    addTextureIfMissing('lily_of_the_valley', texLilyOfTheValley, 'flora-flower-lily-of-valley');
    addTextureIfMissing('poppy', texPoppy, 'flora-flower-poppy');
    addTextureIfMissing('short_grass', (rng) => texGrayGrassTuft(rng, 'short'), 'flora-short-grass-tinted');
    addTextureIfMissing('tall_grass_bottom', (rng) => texGrayGrassTuft(rng, 'bottom'), 'flora-tall-grass-bottom');
    addTextureIfMissing('tall_grass_top', (rng) => texGrayGrassTuft(rng, 'top'), 'flora-tall-grass-top');
    addTextureIfMissing('large_fern_bottom', (rng) => texLargeFern(rng, false), 'flora-large-fern-bottom');
    addTextureIfMissing('large_fern_top', (rng) => texLargeFern(rng, true), 'flora-large-fern-top');
    addTextureIfMissing('lily_pad', texLilyPad, 'flora-lily-pad-tinted');
    addTextureIfMissing('brown_mushroom', (rng) => texMushroom(rng, 'brown'), 'flora-mushroom-brown');
    addTextureIfMissing('red_mushroom', (rng) => texMushroom(rng, 'red'), 'flora-mushroom-red');
    addTextureIfMissing('crimson_fungus', (rng) => texMushroom(rng, 'crimson'), 'flora-fungus-crimson');
    addTextureIfMissing('warped_fungus', (rng) => texMushroom(rng, 'warped'), 'flora-fungus-warped');
    addTextureIfMissing('warped_roots', (rng) => texNetherSproutOrRoots(rng, true), 'flora-warped-roots');
    addTextureIfMissing('nether_sprouts', (rng) => texNetherSproutOrRoots(rng, false), 'flora-nether-sprouts');
    addTextureIfMissing('rose_bush_bottom', (rng) => texDoubleFlower(rng, 'rose_bush', false), 'flora-rose-bush-bottom');
    addTextureIfMissing('rose_bush_top', (rng) => texDoubleFlower(rng, 'rose_bush', true), 'flora-rose-bush-top');
    addTextureIfMissing('peony_bottom', (rng) => texDoubleFlower(rng, 'peony', false), 'flora-peony-bottom');
    addTextureIfMissing('peony_top', (rng) => texDoubleFlower(rng, 'peony', true), 'flora-peony-top');
    addTextureIfMissing('lilac_bottom', (rng) => texDoubleFlower(rng, 'lilac', false), 'flora-lilac-bottom');
    addTextureIfMissing('lilac_top', (rng) => texDoubleFlower(rng, 'lilac', true), 'flora-lilac-top');
    addTextureIfMissing('sunflower_bottom', (rng) => texSunflower(rng, 'bottom'), 'flora-sunflower-bottom');
    addTextureIfMissing('sunflower_top', (rng) => texSunflower(rng, 'top'), 'flora-sunflower-top');
    addTextureIfMissing('sunflower_front', (rng) => texSunflower(rng, 'front'), 'flora-sunflower-front');
    addTextureIfMissing('tall_seagrass_bottom', (rng) => texTallSeagrass(rng, false), 'flora-tall-seagrass-bottom');
    addTextureIfMissing('tall_seagrass_top', (rng) => texTallSeagrass(rng, true), 'flora-tall-seagrass-top');

    addTextureIfMissing('small_amethyst_bud', (rng) => texAmethyst(rng, 0), 'crystal-amethyst-small');
    addTextureIfMissing('medium_amethyst_bud', (rng) => texAmethyst(rng, 1), 'crystal-amethyst-medium');
    addTextureIfMissing('large_amethyst_bud', (rng) => texAmethyst(rng, 2), 'crystal-amethyst-large');
    addTextureIfMissing('amethyst_cluster', (rng) => texAmethyst(rng, 3), 'crystal-amethyst-cluster');

    for (let s = 0; s <= 7; s++) addTextureIfMissing(`wheat_stage${s}`, (rng) => texWheatStage(rng, s), `crop-wheat-stage-${s}`);
    for (let s = 0; s <= 3; s++) {
        addTextureIfMissing(`carrots_stage${s}`, (rng) => texLeafCropStage(rng, 'carrots', s), `crop-carrots-stage-${s}`);
        addTextureIfMissing(`potatoes_stage${s}`, (rng) => texLeafCropStage(rng, 'potatoes', s), `crop-potatoes-stage-${s}`);
        addTextureIfMissing(`beetroots_stage${s}`, (rng) => texLeafCropStage(rng, 'beetroots', s), `crop-beetroots-stage-${s}`);
    }
    for (let s = 0; s <= 2; s++) addTextureIfMissing(`nether_wart_stage${s}`, (rng) => texNetherWartStage(rng, s), `crop-nether-wart-stage-${s}`);
    for (let s = 0; s <= 1; s++) addTextureIfMissing(`torchflower_crop_stage${s}`, (rng) => texTorchflowerCrop(rng, s), `crop-torchflower-stage-${s}`);

    addTextureIfMissing('rail_corner', texRailCorner, 'rail-corner-curved');
    addTextureIfMissing('powered_rail_on', (rng) => texActiveSpecialRail(rng, 'powered'), 'rail-powered-on');
    addTextureIfMissing('detector_rail_on', (rng) => texActiveSpecialRail(rng, 'detector'), 'rail-detector-on');
    addTextureIfMissing('activator_rail_on', (rng) => texActiveSpecialRail(rng, 'activator'), 'rail-activator-on');
    addTextureIfMissing('glass_pane_top', () => texGlassPaneTop(), 'pane-glass-edge-strip');
    addTextureIfMissing('torch', texTorch, 'torch-flame-stick');

    // ---- B.1 Full / Orientable / Snowy Terrain Blocks ----
    for (const name of ['stone', 'bedrock', 'netherrack', 'coarse_dirt', 'glowstone', 'sea_lantern', 'note_block']) {
        addModel(name, cubeModel(name), 'model-full-cube');
        addState(name, singleVariantState(name), 'state-single-variant');
    }

    for (const name of ['crimson_nylium', 'warped_nylium']) {
        addModel(name, {
            credit: 'content-forge (core expansion cube_top_bottom)',
            textures: {top: bt(name), bottom: bt('netherrack'), side: bt(`${name}_side`), particle: bt('netherrack')},
            display: BLOCK_DISPLAY,
            elements: [{
                from: [0, 0, 0],
                to: [16, 16, 16],
                faces: {
                    up: {texture: '#top', cullface: 'up'},
                    down: {texture: '#bottom', cullface: 'down'},
                    north: {texture: '#side', cullface: 'north'},
                    south: {texture: '#side', cullface: 'south'},
                    east: {texture: '#side', cullface: 'east'},
                    west: {texture: '#side', cullface: 'west'},
                },
            }],
        }, 'model-nylium-column');
        addState(name, singleVariantState(name), 'state-single-variant');
    }

    addModel('grass_block', {
        credit: 'content-forge (core expansion grass_block)',
        textures: {top: bt('grass_block_top'), bottom: bt('dirt'), side: bt('grass_block_side'), particle: bt('dirt')},
        display: BLOCK_DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: {
                up: {texture: '#top', cullface: 'up', tintindex: 0},
                down: {texture: '#bottom', cullface: 'down'},
                north: {texture: '#side', cullface: 'north'},
                south: {texture: '#side', cullface: 'south'},
                east: {texture: '#side', cullface: 'east'},
                west: {texture: '#side', cullface: 'west'},
            },
        }],
    }, 'model-grass-block-tinted');
    addModel('grass_block_snow', {
        credit: 'content-forge (core expansion grass_block_snow)',
        textures: {top: bt('snow'), bottom: bt('dirt'), side: bt('grass_block_snow'), particle: bt('dirt')},
        display: BLOCK_DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: {
                up: {texture: '#top', cullface: 'up'},
                down: {texture: '#bottom', cullface: 'down'},
                north: {texture: '#side', cullface: 'north'},
                south: {texture: '#side', cullface: 'south'},
                east: {texture: '#side', cullface: 'east'},
                west: {texture: '#side', cullface: 'west'},
            },
        }],
    }, 'model-grass-block-snowy');
    addState('grass_block', {
        variants: {
            'snowy=false': {model: bt('grass_block')},
            'snowy=true': {model: bt('grass_block_snow')},
        },
    }, 'state-snowy-grass');

    const farmlandModel = (topTex) => ({
        credit: 'content-forge (core expansion farmland)',
        textures: {top: bt(topTex), dirt: bt('dirt'), particle: bt('dirt')},
        display: BLOCK_DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 15, 16],
            faces: {
                up: {uv: [0, 0, 16, 16], texture: '#top'},
                down: {uv: [0, 0, 16, 16], texture: '#dirt', cullface: 'down'},
                north: {uv: [0, 1, 16, 16], texture: '#dirt', cullface: 'north'},
                south: {uv: [0, 1, 16, 16], texture: '#dirt', cullface: 'south'},
                east: {uv: [0, 1, 16, 16], texture: '#dirt', cullface: 'east'},
                west: {uv: [0, 1, 16, 16], texture: '#dirt', cullface: 'west'},
            },
        }],
    });
    addModel('farmland', farmlandModel('farmland'), 'model-farmland-dry');
    addModel('farmland_moist', farmlandModel('farmland_moist'), 'model-farmland-moist');
    const farmlandVariants = {};
    for (let m = 0; m <= 6; m++) farmlandVariants[`moisture=${m}`] = {model: bt('farmland')};
    farmlandVariants['moisture=7'] = {model: bt('farmland_moist')};
    addState('farmland', {variants: farmlandVariants}, 'state-farmland-moisture');

    addModel('dirt_path', farmlandModel('dirt_path'), 'model-dirt-path');
    addState('dirt_path', singleVariantState('dirt_path'), 'state-single-variant');

    // Stone brick stairs (multipart + straight/inner/outer models using existing stone_bricks)
    const stairTex = {all: bt('stone_bricks'), particle: bt('stone_bricks')};
    addModel('stone_brick_stairs', {
        credit: 'content-forge (core expansion stairs_straight)',
        textures: stairTex,
        display: BLOCK_DISPLAY,
        elements: [
            {from: [0, 0, 0], to: [16, 8, 16], faces: boxFaces('#all')},
            {from: [0, 8, 0], to: [16, 16, 8], faces: boxFaces('#all')},
        ],
    }, 'model-stairs-straight');
    addModel('stone_brick_stairs_outer', {
        credit: 'content-forge (core expansion stairs_outer)',
        textures: stairTex,
        display: BLOCK_DISPLAY,
        elements: [
            {from: [0, 0, 0], to: [16, 8, 16], faces: boxFaces('#all')},
            {from: [8, 8, 0], to: [16, 16, 8], faces: boxFaces('#all')},
        ],
    }, 'model-stairs-outer');
    addModel('stone_brick_stairs_inner', {
        credit: 'content-forge (core expansion stairs_inner)',
        textures: stairTex,
        display: BLOCK_DISPLAY,
        elements: [
            {from: [0, 0, 0], to: [16, 8, 16], faces: boxFaces('#all')},
            {from: [0, 8, 0], to: [16, 16, 8], faces: boxFaces('#all')},
            {from: [8, 8, 8], to: [16, 16, 16], faces: boxFaces('#all')},
        ],
    }, 'model-stairs-inner');

    const stairFacingY = {north: 0, east: 90, south: 180, west: 270};
    const stairMultipart = [];
    for (const facing of ['north', 'east', 'south', 'west']) {
        const yBase = stairFacingY[facing];
        const yLeft = (yBase + 270) % 360;
        for (const half of ['bottom', 'top']) {
            const xRot = half === 'top' ? 180 : 0;
            const rules = [
                ['straight', 'stone_brick_stairs', yBase],
                ['outer_right', 'stone_brick_stairs_outer', yBase],
                ['outer_left', 'stone_brick_stairs_outer', yLeft],
                ['inner_right', 'stone_brick_stairs_inner', yBase],
                ['inner_left', 'stone_brick_stairs_inner', yLeft],
            ];
            for (const [shape, model, y] of rules) {
                const apply = {model: bt(model), uvlock: true};
                if (xRot) apply.x = xRot;
                if (y) apply.y = y;
                stairMultipart.push({when: {facing, half, shape}, apply});
            }
        }
    }
    addState('stone_brick_stairs', {multipart: stairMultipart}, 'state-stairs-multipart');

    // ---- B.2 Crossed X Cutout Flora, Fungi, Vines, Corals, & Crystals ----
    const crossBlocks = [
        'allium', 'azure_bluet', 'blue_orchid', 'cornflower', 'dandelion', 'lily_of_the_valley', 'oxeye_daisy', 'poppy',
        'orange_tulip', 'pink_tulip', 'red_tulip', 'white_tulip', 'wither_rose', 'torchflower',
        'short_grass', 'grass', 'fern', 'dead_bush', 'brown_mushroom', 'red_mushroom', 'crimson_fungus', 'warped_fungus',
        'crimson_roots', 'warped_roots', 'nether_sprouts', 'hanging_roots', 'sweet_berry_bush', 'sugar_cane',
        'kelp', 'kelp_plant', 'seagrass', 'cave_vines', 'cave_vines_plant', 'weeping_vines', 'weeping_vines_plant',
        'twisting_vines', 'twisting_vines_plant',
        'brain_coral', 'bubble_coral', 'fire_coral', 'horn_coral', 'tube_coral',
        'dead_brain_coral', 'dead_bubble_coral', 'dead_fire_coral', 'dead_horn_coral', 'dead_tube_coral',
        'cobweb', 'pointed_dripstone',
    ];
    const tintedCross = new Set(['short_grass', 'grass', 'fern']);
    for (const name of crossBlocks) {
        const tex = name === 'grass' ? 'short_grass' : name;
        addModel(name, crossModel(tex, {tint: tintedCross.has(name)}), 'model-cross-x');
        addState(name, singleVariantState(name), 'state-single-variant');
    }

    for (const bud of ['amethyst_cluster', 'large_amethyst_bud', 'medium_amethyst_bud', 'small_amethyst_bud']) {
        addModel(bud, crossModel(bud), 'model-cross-amethyst');
        addState(bud, facing6State(bud), 'state-facing-6way');
    }

    // ---- B.3 Double-Tall Plants (half=lower / half=upper) ----
    for (const name of ['tall_grass', 'rose_bush', 'peony', 'lilac', 'tall_seagrass']) {
        const tint = name === 'tall_grass';
        addModel(`${name}_bottom`, crossModel(`${name}_bottom`, {tint}), 'model-double-plant-lower');
        addModel(`${name}_top`, crossModel(`${name}_top`, {tint}), 'model-double-plant-upper');
        addModel(name, crossModel(`${name}_top`, {tint}), 'model-double-plant-base');
        addState(name, {
            variants: {
                'half=lower': {model: bt(`${name}_bottom`)},
                'half=upper': {model: bt(`${name}_top`)},
            },
        }, 'state-double-plant-half');
    }

    addModel('sunflower_bottom', crossModel('sunflower_bottom'), 'model-sunflower-lower');
    addModel('sunflower_top', {
        credit: 'content-forge (core expansion sunflower_top)',
        ambientocclusion: false,
        textures: {cross: bt('sunflower_top'), front: bt('sunflower_front'), particle: bt('sunflower_front')},
        elements: [
            ...crossModel('sunflower_top').elements,
            {
                from: [9.6, 0, 0],
                to: [9.6, 16, 16],
                rotation: {origin: [8, 8, 8], axis: 'z', angle: -22.5},
                shade: false,
                faces: {
                    east: {uv: [0, 0, 16, 16], texture: '#front'},
                    west: {uv: [0, 0, 16, 16], texture: '#cross'},
                },
            },
        ],
    }, 'model-sunflower-upper');
    addModel('sunflower', crossModel('sunflower_front'), 'model-sunflower-base');
    addState('sunflower', {
        variants: {
            'half=lower': {model: bt('sunflower_bottom')},
            'half=upper': {model: bt('sunflower_top')},
        },
    }, 'state-double-plant-half');

    // ---- B.4 4-Plane # Crops (age variants) ----
    const cropDefs = [
        ['wheat', 7, (age) => `wheat_stage${age}`],
        ['carrots', 7, (age) => `carrots_stage${age < 2 ? 0 : age < 4 ? 1 : age < 7 ? 2 : 3}`],
        ['potatoes', 7, (age) => `potatoes_stage${age < 2 ? 0 : age < 4 ? 1 : age < 7 ? 2 : 3}`],
        ['beetroots', 3, (age) => `beetroots_stage${age}`],
        ['nether_wart', 3, (age) => `nether_wart_stage${age === 0 ? 0 : age < 3 ? 1 : 2}`],
        ['torchflower_crop', 1, (age) => `torchflower_crop_stage${age}`],
    ];
    for (const [crop, maxAge, stageTex] of cropDefs) {
        const variants = {};
        const emittedStages = new Set();
        for (let age = 0; age <= maxAge; age++) {
            const mName = stageTex(age);
            if (!emittedStages.has(mName)) {
                emittedStages.add(mName);
                addModel(mName, cropModel(mName), 'model-crop-4plane');
            }
            variants[`age=${age}`] = {model: bt(mName)};
        }
        addModel(crop, cropModel(stageTex(maxAge)), 'model-crop-4plane-base');
        addState(crop, {variants}, 'state-crop-age');
    }

    // ---- B.5 Flat Surface Sheets & Torch ----
    addModel('lily_pad', {
        credit: 'content-forge (core expansion lily_pad)',
        ambientocclusion: false,
        textures: {texture: bt('lily_pad'), particle: bt('lily_pad')},
        display: BLOCK_DISPLAY,
        elements: [{
            from: [0, 0.25, 0],
            to: [16, 0.25, 16],
            faces: {
                up: {uv: [0, 0, 16, 16], texture: '#texture', tintindex: 0},
                down: {uv: [0, 0, 16, 16], texture: '#texture', tintindex: 0},
            },
        }],
    }, 'model-flat-sheet-tinted');
    addState('lily_pad', singleVariantState('lily_pad'), 'state-single-variant');

    addModel('frogspawn', {
        credit: 'content-forge (core expansion frogspawn)',
        ambientocclusion: false,
        textures: {texture: bt('frogspawn'), particle: bt('frogspawn')},
        display: BLOCK_DISPLAY,
        elements: [{
            from: [0, 0.5, 0],
            to: [16, 0.5, 16],
            faces: {
                up: {uv: [0, 0, 16, 16], texture: '#texture'},
                down: {uv: [0, 0, 16, 16], texture: '#texture'},
            },
        }],
    }, 'model-flat-sheet');
    addState('frogspawn', singleVariantState('frogspawn'), 'state-single-variant');

    addModel('torch', {
        credit: 'content-forge (core expansion torch)',
        ambientocclusion: false,
        textures: {torch: bt('torch'), particle: bt('torch')},
        display: BLOCK_DISPLAY,
        elements: [{
            from: [7, 0, 7],
            to: [9, 10, 9],
            shade: false,
            faces: {
                north: {uv: [7, 6, 9, 16], texture: '#torch'},
                south: {uv: [7, 6, 9, 16], texture: '#torch'},
                east: {uv: [7, 6, 9, 16], texture: '#torch'},
                west: {uv: [7, 6, 9, 16], texture: '#torch'},
                up: {uv: [7, 6, 9, 8], texture: '#torch'},
                down: {uv: [7, 14, 9, 16], texture: '#torch'},
            },
        }],
    }, 'model-torch-upright');
    addState('torch', singleVariantState('torch'), 'state-single-variant');

    // ---- B.6 Flat & Sloped Rails ----
    const railFlat = (tex) => ({
        credit: 'content-forge (core expansion rail_flat)',
        ambientocclusion: false,
        textures: {rail: bt(tex), particle: bt(tex)},
        elements: [{
            from: [0, 0.5, 0],
            to: [16, 0.5, 16],
            shade: false,
            faces: {
                up: {uv: [0, 0, 16, 16], texture: '#rail'},
                down: {uv: [0, 0, 16, 16], texture: '#rail'},
            },
        }],
    });
    const railRaised = (tex, angle) => ({
        credit: 'content-forge (core expansion rail_raised)',
        ambientocclusion: false,
        textures: {rail: bt(tex), particle: bt(tex)},
        elements: [{
            from: [0, 8, 0],
            to: [16, 8, 16],
            rotation: {origin: [8, 8, 8], axis: 'x', angle, rescale: true},
            shade: false,
            faces: {
                up: {uv: [0, 0, 16, 16], texture: '#rail'},
                down: {uv: [0, 0, 16, 16], texture: '#rail'},
            },
        }],
    });

    addModel('rail', railFlat('rail'), 'model-rail-flat');
    addModel('rail_corner', railFlat('rail_corner'), 'model-rail-corner');
    addModel('rail_raised_ne', railRaised('rail', 45), 'model-rail-raised');
    addModel('rail_raised_sw', railRaised('rail', -45), 'model-rail-raised');
    addState('rail', {
        variants: {
            'shape=north_south': {model: bt('rail')},
            'shape=east_west': {model: bt('rail'), y: 90},
            'shape=ascending_north': {model: bt('rail_raised_ne')},
            'shape=ascending_south': {model: bt('rail_raised_sw')},
            'shape=ascending_east': {model: bt('rail_raised_ne'), y: 90},
            'shape=ascending_west': {model: bt('rail_raised_sw'), y: 90},
            'shape=south_east': {model: bt('rail_corner')},
            'shape=south_west': {model: bt('rail_corner'), y: 90},
            'shape=north_west': {model: bt('rail_corner'), y: 180},
            'shape=north_east': {model: bt('rail_corner'), y: 270},
        },
    }, 'state-rail-10way');

    for (const sRail of ['powered_rail', 'detector_rail', 'activator_rail']) {
        addModel(sRail, railFlat(sRail), 'model-rail-flat');
        addModel(`${sRail}_raised_ne`, railRaised(sRail, 45), 'model-rail-raised');
        addModel(`${sRail}_raised_sw`, railRaised(sRail, -45), 'model-rail-raised');
        addModel(`${sRail}_on`, railFlat(`${sRail}_on`), 'model-rail-flat');
        addModel(`${sRail}_on_raised_ne`, railRaised(`${sRail}_on`, 45), 'model-rail-raised');
        addModel(`${sRail}_on_raised_sw`, railRaised(`${sRail}_on`, -45), 'model-rail-raised');
        const variants = {};
        for (const p of [false, true]) {
            const suf = p ? '_on' : '';
            variants[`powered=${p},shape=north_south`] = {model: bt(`${sRail}${suf}`)};
            variants[`powered=${p},shape=east_west`] = {model: bt(`${sRail}${suf}`), y: 90};
            variants[`powered=${p},shape=ascending_north`] = {model: bt(`${sRail}${suf}_raised_ne`)};
            variants[`powered=${p},shape=ascending_south`] = {model: bt(`${sRail}${suf}_raised_sw`)};
            variants[`powered=${p},shape=ascending_east`] = {model: bt(`${sRail}${suf}_raised_ne`), y: 90};
            variants[`powered=${p},shape=ascending_west`] = {model: bt(`${sRail}${suf}_raised_sw`), y: 90};
        }
        addState(sRail, {variants}, 'state-special-rail');
    }

    // ---- B.7 Connected Panes & Iron Bars ----
    const panePostModel = (edgeTex, paneTex, edgeU = 7) => ({
        credit: 'content-forge (core expansion pane_post)',
        ambientocclusion: false,
        textures: {edge: bt(edgeTex), pane: bt(paneTex), particle: bt(paneTex)},
        display: BLOCK_DISPLAY,
        elements: [{
            from: [7, 0, 7],
            to: [9, 16, 9],
            faces: {
                north: {uv: [edgeU, 0, edgeU + 1, 16], texture: '#edge'},
                south: {uv: [edgeU, 0, edgeU + 1, 16], texture: '#edge'},
                east: {uv: [edgeU, 0, edgeU + 1, 16], texture: '#edge'},
                west: {uv: [edgeU, 0, edgeU + 1, 16], texture: '#edge'},
                up: {uv: [edgeU, 7, edgeU + 1, 9], texture: '#edge', cullface: 'up'},
                down: {uv: [edgeU, 7, edgeU + 1, 9], texture: '#edge', cullface: 'down'},
            },
        }],
    });
    const paneSideModel = (edgeTex, paneTex, edgeU = 7) => ({
        credit: 'content-forge (core expansion pane_side)',
        ambientocclusion: false,
        textures: {edge: bt(edgeTex), pane: bt(paneTex), particle: bt(paneTex)},
        elements: [{
            from: [7, 0, 0],
            to: [9, 16, 7],
            faces: {
                north: {uv: [edgeU, 0, edgeU + 1, 16], texture: '#edge', cullface: 'north'},
                east: {uv: [0, 0, 7, 16], texture: '#pane'},
                west: {uv: [9, 0, 16, 16], texture: '#pane'},
                up: {uv: [edgeU, 0, edgeU + 1, 7], texture: '#edge', cullface: 'up'},
                down: {uv: [edgeU, 0, edgeU + 1, 7], texture: '#edge', cullface: 'down'},
            },
        }],
    });
    const paneMultipart = (name) => ({
        multipart: [
            {apply: {model: bt(`${name}_post`)}},
            {when: {north: 'true'}, apply: {model: bt(`${name}_side`)}},
            {when: {east: 'true'}, apply: {model: bt(`${name}_side`), y: 90}},
            {when: {south: 'true'}, apply: {model: bt(`${name}_side`), y: 180}},
            {when: {west: 'true'}, apply: {model: bt(`${name}_side`), y: 270}},
        ],
    });

    addModel('glass_pane', panePostModel('glass_pane_top', 'glass_pane', 7), 'model-pane-post');
    addModel('glass_pane_post', panePostModel('glass_pane_top', 'glass_pane', 7), 'model-pane-post');
    addModel('glass_pane_side', paneSideModel('glass_pane_top', 'glass_pane', 7), 'model-pane-side');
    addState('glass_pane', paneMultipart('glass_pane'), 'state-pane-multipart');

    // iron_bars.png has solid vertical bar at x=8
    addModel('iron_bars', panePostModel('iron_bars', 'iron_bars', 8), 'model-bars-post');
    addModel('iron_bars_post', panePostModel('iron_bars', 'iron_bars', 8), 'model-bars-post');
    addModel('iron_bars_side', paneSideModel('iron_bars', 'iron_bars', 8), 'model-bars-side');
    addState('iron_bars', paneMultipart('iron_bars'), 'state-pane-multipart');

    // ---- B.8 3D Candles (candle + 16 dyed *_candles) ----
    const candleNames = ['candle', ...Object.keys(DYE_PALETTE).map((d) => `${d}_candle`)];
    for (const cName of candleNames) {
        addModel(cName, candleModel(cName, 1), 'model-candle-1');
        addModel(`${cName}_one_candle`, candleModel(cName, 1), 'model-candle-1');
        addModel(`${cName}_two_candles`, candleModel(cName, 2), 'model-candle-2');
        addModel(`${cName}_three_candles`, candleModel(cName, 3), 'model-candle-3');
        addModel(`${cName}_four_candles`, candleModel(cName, 4), 'model-candle-4');
        const variants = {};
        const suffixes = ['one_candle', 'two_candles', 'three_candles', 'four_candles'];
        for (let count = 1; count <= 4; count++) {
            for (const lit of [false, true]) {
                variants[`candles=${count},lit=${lit}`] = {model: bt(`${cName}_${suffixes[count - 1]}`)};
            }
        }
        addState(cName, {variants}, 'state-candle-count-lit');
    }

    // ---- B.9 3D Functional Blocks ----
    // Lantern & Soul Lantern
    for (const lName of ['lantern', 'soul_lantern']) {
        addModel(lName, {
            credit: 'content-forge (core expansion lantern)',
            textures: {lantern: bt(lName), chain: bt('chain'), particle: bt(lName)},
            display: BLOCK_DISPLAY,
            elements: [
                {from: [5, 0, 5], to: [11, 7, 11], faces: boxFaces('#lantern')},
                {from: [6, 7, 6], to: [10, 9, 10], faces: boxFaces('#lantern')},
                {from: [6.5, 9, 7.5], to: [9.5, 11, 8.5], faces: boxFaces('#chain', {north: [6, 1, 10, 5], south: [6, 1, 10, 5], east: [7, 1, 9, 5], west: [7, 1, 9, 5], up: [6, 1, 10, 3], down: [6, 1, 10, 3]})},
            ],
        }, 'model-lantern-standing');
        addModel(`${lName}_hanging`, {
            credit: 'content-forge (core expansion lantern_hanging)',
            textures: {lantern: bt(lName), chain: bt('chain'), particle: bt(lName)},
            display: BLOCK_DISPLAY,
            elements: [
                {from: [5, 1, 5], to: [11, 8, 11], faces: boxFaces('#lantern')},
                {from: [6, 8, 6], to: [10, 10, 10], faces: boxFaces('#lantern')},
                {from: [6.5, 10, 8], to: [9.5, 16, 8], rotation: {origin: [8, 13, 8], axis: 'y', angle: 45}, shade: false, faces: {north: {uv: [6, 1, 10, 16], texture: '#chain'}, south: {uv: [6, 1, 10, 16], texture: '#chain'}}},
                {from: [6.5, 10, 8], to: [9.5, 16, 8], rotation: {origin: [8, 13, 8], axis: 'y', angle: -45}, shade: false, faces: {north: {uv: [6, 1, 10, 16], texture: '#chain'}, south: {uv: [6, 1, 10, 16], texture: '#chain'}}},
            ],
        }, 'model-lantern-hanging');
        addState(lName, {
            variants: {
                'hanging=false': {model: bt(lName)},
                'hanging=true': {model: bt(`${lName}_hanging`)},
            },
        }, 'state-lantern-hanging');
    }

    // Bell
    addModel('bell', {
        credit: 'content-forge (core expansion bell)',
        textures: {bell: bt('bell'), bar: bt('dark_oak_planks'), post: bt('stone_bricks'), particle: bt('bell')},
        display: BLOCK_DISPLAY,
        elements: [
            {from: [4, 2, 4], to: [12, 4, 12], faces: boxFaces('#bell')},
            {from: [5, 4, 5], to: [11, 11, 11], faces: boxFaces('#bell')},
            {from: [7, 11, 7], to: [9, 12, 9], faces: boxFaces('#bell')},
            {from: [0, 12, 6.5], to: [16, 15, 9.5], faces: boxFaces('#bar')},
            {from: [0, 0, 6], to: [2, 16, 10], faces: boxFaces('#post')},
            {from: [14, 0, 6], to: [16, 16, 10], faces: boxFaces('#post')},
        ],
    }, 'model-bell');
    addState('bell', facing4State('bell'), 'state-facing-4way');

    // Hopper
    const hopperCore = [
        {from: [0, 10, 0], to: [16, 16, 2], faces: boxFaces('#hopper')},
        {from: [0, 10, 14], to: [16, 16, 16], faces: boxFaces('#hopper')},
        {from: [0, 10, 2], to: [2, 16, 14], faces: boxFaces('#hopper')},
        {from: [14, 10, 2], to: [16, 16, 14], faces: boxFaces('#hopper')},
        {from: [2, 10, 2], to: [14, 11, 14], faces: boxFaces('#hopper')},
        {from: [4, 4, 4], to: [12, 10, 12], faces: boxFaces('#hopper')},
    ];
    addModel('hopper', {
        credit: 'content-forge (core expansion hopper)',
        textures: {hopper: bt('hopper'), particle: bt('hopper')},
        display: BLOCK_DISPLAY,
        elements: [...hopperCore, {from: [6, 0, 6], to: [10, 4, 10], faces: boxFaces('#hopper')}],
    }, 'model-hopper-down');
    addModel('hopper_side', {
        credit: 'content-forge (core expansion hopper_side)',
        textures: {hopper: bt('hopper'), particle: bt('hopper')},
        display: BLOCK_DISPLAY,
        elements: [...hopperCore, {from: [6, 4, 0], to: [10, 8, 4], faces: boxFaces('#hopper')}],
    }, 'model-hopper-side');
    addState('hopper', {
        variants: {
            'facing=down': {model: bt('hopper')},
            'facing=north': {model: bt('hopper_side')},
            'facing=east': {model: bt('hopper_side'), y: 90},
            'facing=south': {model: bt('hopper_side'), y: 180},
            'facing=west': {model: bt('hopper_side'), y: 270},
        },
    }, 'state-hopper-facing');

    // Composter
    const composterWalls = [
        {from: [0, 0, 0], to: [16, 2, 16], faces: boxFaces('#side')},
        {from: [0, 0, 0], to: [16, 16, 2], faces: boxFaces('#side')},
        {from: [0, 0, 14], to: [16, 16, 16], faces: boxFaces('#side')},
        {from: [0, 0, 2], to: [2, 16, 14], faces: boxFaces('#side')},
        {from: [14, 0, 2], to: [16, 16, 14], faces: boxFaces('#side')},
    ];
    addModel('composter', {
        credit: 'content-forge (core expansion composter)',
        textures: {side: bt('composter'), particle: bt('composter')},
        display: BLOCK_DISPLAY,
        elements: composterWalls,
    }, 'model-composter');
    const composterVariants = {'level=0': {model: bt('composter')}};
    for (let lvl = 1; lvl <= 8; lvl++) {
        const mName = `composter_contents${lvl}`;
        addModel(mName, {
            credit: 'content-forge (core expansion composter_contents)',
            textures: {side: bt('composter'), inside: bt(lvl >= 7 ? 'podzol' : 'dirt'), particle: bt('composter')},
            display: BLOCK_DISPLAY,
            elements: [
                ...composterWalls,
                {from: [2, 2, 2], to: [14, 2 + Math.round(lvl * 1.625), 14], faces: {up: {texture: '#inside'}}},
            ],
        }, 'model-composter-contents');
        composterVariants[`level=${lvl}`] = {model: bt(mName)};
    }
    addState('composter', {variants: composterVariants}, 'state-composter-level');

    // Grindstone
    addModel('grindstone', {
        credit: 'content-forge (core expansion grindstone)',
        textures: {round: bt('grindstone'), pivot: bt('dark_oak_planks'), leg: bt('oak_planks'), particle: bt('grindstone')},
        display: BLOCK_DISPLAY,
        elements: [
            {from: [4, 4, 2], to: [12, 16, 14], faces: boxFaces('#round')},
            {from: [2, 6, 6], to: [4, 12, 10], faces: boxFaces('#pivot')},
            {from: [12, 6, 6], to: [14, 12, 10], faces: boxFaces('#pivot')},
            {from: [2, 0, 6], to: [4, 6, 10], faces: boxFaces('#leg')},
            {from: [12, 0, 6], to: [14, 6, 10], faces: boxFaces('#leg')},
        ],
    }, 'model-grindstone');
    const grindVariants = {};
    for (const [face, x] of [['floor', 0], ['wall', 90], ['ceiling', 180]]) {
        for (const [facing, y] of [['north', 0], ['east', 90], ['south', 180], ['west', 270]]) {
            const apply = {model: bt('grindstone')};
            if (x) apply.x = x;
            if (y) apply.y = y;
            grindVariants[`face=${face},facing=${facing}`] = apply;
        }
    }
    addState('grindstone', {variants: grindVariants}, 'state-grindstone-face-facing');

    // Lectern
    addModel('lectern', {
        credit: 'content-forge (core expansion lectern)',
        textures: {lectern: bt('lectern'), wood: bt('oak_planks'), particle: bt('lectern')},
        display: BLOCK_DISPLAY,
        elements: [
            {from: [0, 0, 0], to: [16, 2, 16], faces: boxFaces('#wood')},
            {from: [4, 2, 4], to: [12, 14, 12], faces: boxFaces('#wood')},
            {from: [0, 12, 0], to: [16, 16, 16], rotation: {origin: [8, 14, 8], axis: 'x', angle: 22.5}, faces: boxFaces('#lectern')},
            {from: [0, 14, 14], to: [16, 17, 16], rotation: {origin: [8, 14, 8], axis: 'x', angle: 22.5}, faces: boxFaces('#wood')},
        ],
    }, 'model-lectern');
    addState('lectern', facing4State('lectern'), 'state-facing-4way');

    // Scaffolding
    const scaffoldPostUvs = {north: [1, 2, 3, 16], south: [1, 2, 3, 16], east: [1, 2, 3, 16], west: [1, 2, 3, 16], up: [1, 0, 3, 2], down: [1, 0, 3, 2]};
    const scaffoldDeckUvs = {north: [0, 0, 16, 2], south: [0, 0, 16, 2], east: [0, 0, 16, 2], west: [0, 0, 16, 2], up: [0, 1, 16, 2], down: [0, 1, 16, 2]};
    const scaffoldPosts = [
        {from: [0, 0, 0], to: [2, 14, 2], faces: boxFaces('#scaffolding', scaffoldPostUvs)},
        {from: [14, 0, 0], to: [16, 14, 2], faces: boxFaces('#scaffolding', scaffoldPostUvs)},
        {from: [0, 0, 14], to: [2, 14, 16], faces: boxFaces('#scaffolding', scaffoldPostUvs)},
        {from: [14, 0, 14], to: [16, 14, 16], faces: boxFaces('#scaffolding', scaffoldPostUvs)},
        {from: [0, 14, 0], to: [16, 16, 16], faces: boxFaces('#scaffolding', scaffoldDeckUvs)},
    ];
    addModel('scaffolding', {
        credit: 'content-forge (core expansion scaffolding)',
        textures: {scaffolding: bt('scaffolding'), particle: bt('scaffolding')},
        display: BLOCK_DISPLAY,
        elements: scaffoldPosts,
    }, 'model-scaffolding-stable');
    addModel('scaffolding_unstable', {
        credit: 'content-forge (core expansion scaffolding_unstable)',
        textures: {scaffolding: bt('scaffolding'), particle: bt('scaffolding')},
        display: BLOCK_DISPLAY,
        elements: [
            ...scaffoldPosts,
            {from: [0, 0, 0], to: [16, 2, 16], faces: boxFaces('#scaffolding', scaffoldDeckUvs)},
        ],
    }, 'model-scaffolding-unstable');
    addState('scaffolding', {
        variants: {
            'bottom=false': {model: bt('scaffolding')},
            'bottom=true': {model: bt('scaffolding_unstable')},
        },
    }, 'state-scaffolding-bottom');

    // Anvil, Chipped Anvil, Damaged Anvil
    for (const aName of ['anvil', 'chipped_anvil', 'damaged_anvil']) {
        addModel(aName, {
            credit: 'content-forge (core expansion anvil)',
            textures: {body: bt(aName), particle: bt(aName)},
            display: BLOCK_DISPLAY,
            elements: [
                {from: [2, 0, 2], to: [14, 4, 14], faces: boxFaces('#body')},
                {from: [3, 4, 4], to: [13, 5, 12], faces: boxFaces('#body')},
                {from: [4, 5, 6], to: [12, 10, 10], faces: boxFaces('#body')},
                {from: [0, 10, 3], to: [16, 16, 13], faces: boxFaces('#body')},
            ],
        }, 'model-anvil');
        addState(aName, facing4State(aName), 'state-facing-4way');
    }

    // Cauldrons
    addModel('cauldron', cauldronModel('cauldron', 0), 'model-cauldron-empty');
    addState('cauldron', singleVariantState('cauldron'), 'state-single-variant');

    addModel('lava_cauldron', cauldronModel('lava_cauldron', 3), 'model-cauldron-lava');
    addState('lava_cauldron', singleVariantState('lava_cauldron'), 'state-single-variant');

    for (const cName of ['water_cauldron', 'powder_snow_cauldron']) {
        addModel(`${cName}_level1`, cauldronModel(cName, 1), 'model-cauldron-filled');
        addModel(`${cName}_level2`, cauldronModel(cName, 2), 'model-cauldron-filled');
        addModel(`${cName}_full`, cauldronModel(cName, 3), 'model-cauldron-filled');
        addModel(cName, cauldronModel(cName, 3), 'model-cauldron-filled');
        addState(cName, {
            variants: {
                'level=1': {model: bt(`${cName}_level1`)},
                'level=2': {model: bt(`${cName}_level2`)},
                'level=3': {model: bt(`${cName}_full`)},
            },
        }, 'state-cauldron-level');
    }

    // Campfire & Soul Campfire
    const campfireLogs = [
        {from: [0, 0, 1], to: [16, 4, 5], faces: boxFaces('#log')},
        {from: [0, 0, 11], to: [16, 4, 15], faces: boxFaces('#log')},
        {from: [1, 3, 0], to: [5, 7, 16], faces: boxFaces('#log')},
        {from: [11, 3, 0], to: [15, 7, 16], faces: boxFaces('#log')},
    ];
    for (const [cfName, fireTex] of [['campfire', 'fire'], ['soul_campfire', 'soul_fire']]) {
        const ff = {uv: [0, 0, 16, 16], texture: '#fire'};
        const emberFaces = {
            up: {uv: [1, 5, 15, 11], texture: '#embers'},
            down: {uv: [1, 5, 15, 11], texture: '#embers'},
            east: {uv: [5, 15, 11, 16], texture: '#embers'},
            west: {uv: [5, 15, 11, 16], texture: '#embers'}
        };
        const unlitBedFaces = {
            up: {uv: [1, 5, 15, 11], texture: '#log'},
            down: {uv: [1, 5, 15, 11], texture: '#log'},
            east: {uv: [5, 15, 11, 16], texture: '#log'},
            west: {uv: [5, 15, 11, 16], texture: '#log'}
        };
        addModel(cfName, {
            credit: 'content-forge (core expansion campfire_lit)',
            ambientocclusion: false,
            textures: {log: bt('oak_log'), embers: bt(cfName), fire: bt(fireTex), particle: bt(cfName)},
            display: BLOCK_DISPLAY,
            elements: [
                ...campfireLogs,
                {from: [1, 0, 5], to: [15, 1, 11], faces: emberFaces},
                {from: [0.8, 1, 8], to: [15.2, 16, 8], rotation: {origin: [8, 8, 8], axis: 'y', angle: 45}, shade: false, faces: {north: ff, south: ff}},
                {from: [0.8, 1, 8], to: [15.2, 16, 8], rotation: {origin: [8, 8, 8], axis: 'y', angle: -45}, shade: false, faces: {north: ff, south: ff}},
            ],
        }, 'model-campfire-lit');
        addModel(`${cfName}_off`, {
            credit: 'content-forge (core expansion campfire_off)',
            textures: {log: bt('oak_log'), particle: bt('oak_log')},
            display: BLOCK_DISPLAY,
            elements: [
                ...campfireLogs,
                {from: [1, 0, 5], to: [15, 1, 11], faces: unlitBedFaces},
            ],
        }, 'model-campfire-off');
        const variants = {};
        for (const lit of [false, true]) {
            const m = lit ? cfName : `${cfName}_off`;
            for (const [facing, y] of [['north', 0], ['east', 90], ['south', 180], ['west', 270]]) {
                variants[`facing=${facing},lit=${lit}`] = y ? {model: bt(m), y} : {model: bt(m)};
            }
        }
        addState(cfName, {variants}, 'state-campfire-lit-facing');
    }

    // Chest, Trapped Chest, Ender Chest
    for (const [chName, latchTex] of [['chest', 'iron_block'], ['trapped_chest', 'gold_block'], ['ender_chest', 'obsidian']]) {
        addModel(chName, {
            credit: 'content-forge (core expansion chest)',
            textures: {chest: bt(chName), latch: bt(latchTex), particle: bt(chName)},
            display: BLOCK_DISPLAY,
            elements: [
                {from: [1, 0, 1], to: [15, 14, 15], faces: boxFaces('#chest')},
                {from: [7, 7, 0], to: [9, 11, 1], faces: boxFaces('#latch')},
            ],
        }, 'model-chest-latch');
        addState(chName, facing4State(chName), 'state-facing-4way');
    }

    // Flower Pot + Potted Mushrooms & Fungi
    addModel('flower_pot', {
        credit: 'content-forge (core expansion flower_pot)',
        textures: {flowerpot: bt('flower_pot'), dirt: bt('dirt'), particle: bt('flower_pot')},
        display: BLOCK_DISPLAY,
        elements: flowerPotElements(null),
    }, 'model-flower-pot');
    addState('flower_pot', singleVariantState('flower_pot'), 'state-single-variant');

    for (const plant of ['brown_mushroom', 'red_mushroom', 'crimson_fungus', 'warped_fungus']) {
        const pName = `potted_${plant}`;
        addModel(pName, {
            credit: 'content-forge (core expansion potted_fungus)',
            ambientocclusion: false,
            textures: {flowerpot: bt('flower_pot'), dirt: bt('dirt'), plant: bt(plant), particle: bt('flower_pot')},
            display: BLOCK_DISPLAY,
            elements: flowerPotElements(plant),
        }, 'model-potted-cross');
        addState(pName, singleVariantState(pName), 'state-single-variant');
    }

    // Decorated Pot
    addModel('decorated_pot', {
        credit: 'content-forge (core expansion decorated_pot)',
        textures: {pot: bt('decorated_pot'), particle: bt('decorated_pot')},
        display: BLOCK_DISPLAY,
        elements: [
            {from: [1, 0, 1], to: [15, 13, 15], faces: boxFaces('#pot')},
            {from: [5, 13, 5], to: [11, 14, 11], faces: boxFaces('#pot')},
            {from: [4, 14, 4], to: [12, 16, 12], faces: boxFaces('#pot')},
        ],
    }, 'model-decorated-pot');
    addState('decorated_pot', facing4State('decorated_pot'), 'state-facing-4way');

    // End Rod & Lightning Rod
    addModel('end_rod', {
        credit: 'content-forge (core expansion end_rod)',
        textures: {rod: bt('end_rod'), particle: bt('end_rod')},
        display: BLOCK_DISPLAY,
        elements: [
            {from: [6, 0, 6], to: [10, 1, 10], faces: boxFaces('#rod', {north: [6, 13, 10, 16], south: [6, 13, 10, 16], east: [6, 13, 10, 16], west: [6, 13, 10, 16], up: [6, 13, 10, 15], down: [6, 13, 10, 15]})},
            {from: [7, 1, 7], to: [9, 16, 9], faces: boxFaces('#rod', {north: [7, 0, 9, 13], south: [7, 0, 9, 13], east: [7, 0, 9, 13], west: [7, 0, 9, 13], up: [7, 0, 9, 2], down: [7, 0, 9, 2]})},
        ],
    }, 'model-end-rod');
    addState('end_rod', facing6State('end_rod'), 'state-facing-6way');

    addModel('lightning_rod', {
        credit: 'content-forge (core expansion lightning_rod)',
        textures: {rod: bt('lightning_rod'), particle: bt('lightning_rod')},
        display: BLOCK_DISPLAY,
        elements: [
            {from: [6, 0, 6], to: [10, 2, 10], faces: boxFaces('#rod', {north: [6, 14, 10, 16], south: [6, 14, 10, 16], east: [6, 14, 10, 16], west: [6, 14, 10, 16], up: [6, 14, 10, 16], down: [6, 14, 10, 16]})},
            {from: [7, 2, 7], to: [9, 12, 9], faces: boxFaces('#rod', {north: [7, 6, 9, 14], south: [7, 6, 9, 14], east: [7, 6, 9, 14], west: [7, 6, 9, 14], up: [7, 6, 9, 8], down: [7, 12, 9, 14]})},
            {from: [6, 12, 6], to: [10, 16, 10], faces: boxFaces('#rod', {north: [6, 1, 10, 5], south: [6, 1, 10, 5], east: [6, 1, 10, 5], west: [6, 1, 10, 5], up: [6, 1, 10, 5], down: [6, 1, 10, 5]})},
        ],
    }, 'model-lightning-rod');
    addState('lightning_rod', facing6State('lightning_rod'), 'state-facing-6way');

    // Cactus
    addModel('cactus', {
        credit: 'content-forge (core expansion cactus)',
        textures: {side: bt('cactus_side'), top: bt('cactus_top'), particle: bt('cactus_side')},
        display: BLOCK_DISPLAY,
        elements: [{
            from: [1, 0, 1],
            to: [15, 16, 15],
            faces: {
                up: {uv: [1, 1, 15, 15], texture: '#top', cullface: 'up'},
                down: {uv: [1, 1, 15, 15], texture: '#top', cullface: 'down'},
                north: {uv: [1, 0, 15, 16], texture: '#side'},
                south: {uv: [1, 0, 15, 16], texture: '#side'},
                east: {uv: [1, 0, 15, 16], texture: '#side'},
                west: {uv: [1, 0, 15, 16], texture: '#side'},
            },
        }],
    }, 'model-cactus-inset');
    addState('cactus', singleVariantState('cactus'), 'state-single-variant');

    return writeExpansionOutputs({shard: SHARD, producer: PRODUCER, entries, outDir});
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const res = buildCoreBlocksExpansion();
    console.log(`[${PRODUCER}] emitted ${res.count} outputs -> ${res.receiptPath}`);
}
