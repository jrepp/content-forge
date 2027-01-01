// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Core expansion shard 1 (workstations): 55 missing sub-models, multi-face
// workstation/redstone/pillar textures (only when absent in out/), and upgraded
// directional/axis block models & blockstates.
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeCanvas, makeRng, shadeRgb, mixRgb, writeExpansionOutputs} from '../raster/pixel-canvas.mjs';
import {loadConfig, repoRoot} from '../../scripts/config.mjs';

const SHARD = 'core-workstations';
const PRODUCER = 'core-workstations';
const SHARD_PATH = join(repoRoot, 'work/mega-wave-20261226/shard-1-workstations.json');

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

// ---------- Shared Texture Drawing Helpers ----------

function paintWoodPlanks(c, rng, baseRgb, {horizontal = true, plankRows = [0, 4, 8, 12]} = {}) {
    c.fill(baseRgb);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const coord = horizontal ? x : y;
            const perp = horizontal ? y : x;
            const grain = Math.sin((coord + perp * 2.5) * 0.65) * 7 + (rng() - 0.5) * 12;
            c.put(x, y, shadeRgb(baseRgb, grain));
        }
    }
    const seam = shadeRgb(baseRgb, -28);
    const hilite = shadeRgb(baseRgb, 16);
    for (const p of plankRows) {
        if (horizontal) {
            c.rect(0, p, 16, 1, seam);
            c.rect(0, (p + 1) % 16, 16, 1, hilite);
        } else {
            c.rect(p, 0, 1, 16, seam);
            c.rect((p + 1) % 16, 0, 1, 16, hilite);
        }
    }
}

function paintCobbleStone(c, rng, baseRgb = [122, 124, 128]) {
    c.fill(shadeRgb(baseRgb, -22));
    const blocks = [
        [0, 0, 7, 5], [8, 0, 8, 4], [0, 5, 5, 5], [6, 4, 6, 6],
        [12, 4, 4, 6], [0, 10, 8, 6], [8, 10, 8, 6],
    ];
    for (const [bx, by, bw, bh] of blocks) {
        const tone = shadeRgb(baseRgb, (rng() - 0.5) * 18);
        c.rect(bx, by, bw - 1, bh - 1, tone);
        c.rect(bx, by, bw - 1, 1, shadeRgb(tone, 14));
        c.rect(bx, by + bh - 2, bw - 1, 1, shadeRgb(tone, -14));
    }
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const p = c.get(x, y);
            c.put(x, y, shadeRgb(p, (rng() - 0.5) * 10));
        }
    }
}

function paintSmoothStoneBase(c, rng, baseRgb = [142, 144, 148]) {
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const d = (rng() - 0.5) * 12 + (y === 0 ? 12 : y === 15 ? -14 : 0);
            c.put(x, y, shadeRgb(baseRgb, d));
        }
    }
    c.boxOutline(0, 0, 16, 16, shadeRgb(baseRgb, -24));
    c.rect(1, 1, 14, 1, shadeRgb(baseRgb, 18));
}

// ---------- Workstation Textures ----------

function texCraftingTableTop(rng) {
    const c = makeCanvas(16, 16);
    const oak = [154, 114, 68];
    const frame = [96, 64, 34];
    const trim = [132, 94, 52];
    const groove = [72, 46, 24];
    const peg = [62, 66, 74];
    paintWoodPlanks(c, rng, oak, {horizontal: true, plankRows: [0, 4, 8, 12]});
    // Outer dark frame & beveled inner rim
    c.boxOutline(0, 0, 16, 16, frame);
    c.boxOutline(1, 1, 14, 14, trim);
    for (let i = 1; i < 15; i++) {
        c.put(i, 1, shadeRgb(trim, (rng() - 0.5) * 14 + 12));
        c.put(1, i, shadeRgb(trim, (rng() - 0.5) * 14 + 10));
        c.put(i, 14, shadeRgb(trim, (rng() - 0.5) * 14 - 12));
        c.put(14, i, shadeRgb(trim, (rng() - 0.5) * 14 - 10));
    }
    // Corner iron/dark-wood joinery pegs
    for (const [px, py] of [[0, 0], [1, 1], [15, 0], [14, 1], [0, 15], [1, 14], [15, 15], [14, 14]]) {
        c.put(px, py, peg);
    }
    // 3x3 crafting grid cells inside [2..13]: [2..4], 5, [6..9], 10, [11..13]
    const spans = [[2, 4], [6, 9], [11, 13]];
    const cellShifts = [-6, 8, -2, 6, -4, 10, -8, 4, -2];
    c.boxOutline(2, 2, 12, 12, groove);
    for (const k of [5, 10]) {
        c.rect(k, 2, 1, 12, groove);
        c.rect(2, k, 12, 1, groove);
    }
    let idx = 0;
    for (const [y0, y1] of spans) {
        for (const [x0, x1] of spans) {
            const shift = cellShifts[idx++];
            for (let y = y0; y <= y1; y++) {
                for (let x = x0; x <= x1; x++) {
                    const grain = Math.sin((x + idx * 1.7 + y * 1.9) * 0.9) * 8 + (rng() - 0.5) * 10;
                    let col = shadeRgb([166, 126, 78], shift + grain);
                    if (y === y0 || x === x0) col = shadeRgb(col, 16);
                    if (y === y1 || x === x1) col = shadeRgb(col, -16);
                    c.put(x, y, col);
                }
            }
        }
    }
    return c.toPNG();
}

function texCraftingTableSide(rng, withTools) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [154, 114, 68]);
    // Dark frame corners and top trim
    const frame = [96, 64, 34];
    c.rect(0, 0, 16, 3, frame);
    c.rect(0, 3, 2, 13, frame);
    c.rect(14, 3, 2, 13, frame);
    c.rect(2, 3, 12, 1, [122, 86, 48]);
    const iron = [186, 192, 198];
    const steel = [124, 130, 138];
    const handle = [104, 68, 36];
    if (withTools) {
        // Saw on left, hammer on right
        c.rect(3, 5, 2, 6, iron);
        c.rect(4, 5, 1, 5, steel);
        c.rect(3, 11, 3, 2, handle);
        c.rect(9, 5, 4, 2, steel);
        c.rect(10, 7, 2, 6, handle);
    } else {
        // Tongs / pliers & square ruler
        c.rect(4, 5, 1, 8, steel);
        c.rect(6, 5, 1, 8, steel);
        c.rect(4, 7, 3, 2, iron);
        c.rect(10, 5, 3, 1, iron);
        c.rect(12, 5, 1, 7, iron);
    }
    return c.toPNG();
}

function texFurnaceTop(rng) {
    const c = makeCanvas(16, 16);
    paintSmoothStoneBase(c, rng, [132, 134, 138]);
    return c.toPNG();
}

function texFurnaceSide(rng) {
    const c = makeCanvas(16, 16);
    paintCobbleStone(c, rng, [126, 128, 132]);
    c.rect(0, 0, 16, 2, [110, 112, 116]);
    c.rect(0, 14, 16, 2, [98, 100, 104]);
    return c.toPNG();
}

function texFurnaceFront(rng, lit) {
    const c = makeCanvas(16, 16);
    paintCobbleStone(c, rng, [124, 126, 130]);
    // Top fuel/smelt slot
    c.rect(3, 3, 10, 3, [44, 46, 50]);
    c.rect(4, 4, 8, 1, [26, 28, 32]);
    // Bottom firebox arch
    c.rect(3, 9, 10, 6, [34, 34, 38]);
    c.rect(4, 8, 8, 1, [54, 56, 60]);
    if (lit) {
        c.rect(4, 10, 8, 4, [238, 112, 24]);
        c.rect(5, 11, 6, 3, [252, 198, 56]);
        c.rect(6, 12, 4, 2, [255, 244, 152]);
        c.rect(4, 4, 8, 1, [214, 82, 20]);
    } else {
        c.rect(4, 10, 8, 4, [18, 18, 22]);
        c.rect(5, 13, 6, 1, [48, 44, 42]);
    }
    return c.toPNG();
}

function texBlastFurnaceTop(rng) {
    const c = makeCanvas(16, 16);
    paintSmoothStoneBase(c, rng, [104, 106, 112]);
    c.rect(3, 3, 10, 10, [78, 80, 86]);
    c.boxOutline(3, 3, 10, 10, [52, 54, 60]);
    return c.toPNG();
}

function texBlastFurnaceSide(rng) {
    const c = makeCanvas(16, 16);
    paintSmoothStoneBase(c, rng, [108, 110, 116]);
    c.rect(0, 6, 16, 4, [72, 74, 80]);
    c.rect(0, 7, 16, 2, [58, 60, 66]);
    return c.toPNG();
}

function texBlastFurnaceFront(rng, lit) {
    const c = makeCanvas(16, 16);
    paintSmoothStoneBase(c, rng, [102, 104, 110]);
    // Iron rivets and vent louvers
    c.rect(2, 2, 12, 4, [62, 64, 70]);
    for (let x = 3; x <= 11; x += 2) c.rect(x, 3, 1, 2, [26, 28, 32]);
    c.rect(3, 8, 10, 7, [38, 40, 44]);
    c.rect(4, 9, 8, 5, lit ? [244, 126, 28] : [20, 22, 26]);
    if (lit) {
        c.rect(5, 10, 6, 3, [255, 224, 96]);
        c.rect(6, 11, 4, 2, [255, 250, 196]);
    }
    return c.toPNG();
}

function texSmokerTop(rng) {
    const c = makeCanvas(16, 16);
    paintSmoothStoneBase(c, rng, [120, 116, 110]);
    c.rect(4, 4, 8, 8, [34, 34, 36]);
    c.boxOutline(4, 4, 8, 8, [72, 70, 66]);
    return c.toPNG();
}

function texSmokerBottom(rng) {
    const c = makeCanvas(16, 16);
    paintCobbleStone(c, rng, [114, 110, 104]);
    return c.toPNG();
}

function texSmokerSide(rng) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [112, 82, 52], {horizontal: false, plankRows: [0, 5, 11]});
    c.rect(2, 2, 12, 12, [124, 122, 118]);
    c.boxOutline(2, 2, 12, 12, [64, 52, 42]);
    c.rect(4, 4, 8, 8, [96, 94, 90]);
    return c.toPNG();
}

function texSmokerFront(rng, lit) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [112, 82, 52], {horizontal: false, plankRows: [0, 5, 11]});
    c.rect(2, 2, 12, 12, [120, 118, 114]);
    c.boxOutline(2, 2, 12, 12, [64, 52, 42]);
    c.rect(4, 6, 8, 7, [26, 26, 30]);
    if (lit) {
        c.rect(5, 8, 6, 4, [242, 116, 26]);
        c.rect(6, 9, 4, 3, [255, 214, 82]);
    } else {
        c.rect(5, 10, 6, 2, [48, 42, 38]);
    }
    return c.toPNG();
}

function texLoomTop(rng) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [166, 130, 88]);
    c.rect(3, 4, 10, 8, [224, 216, 198]);
    for (let x = 4; x < 12; x += 2) c.rect(x, 4, 1, 8, [164, 154, 138]);
    return c.toPNG();
}

function texLoomBottom(rng) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [142, 106, 68]);
    return c.toPNG();
}

function texLoomSide(rng) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [156, 118, 76]);
    c.rect(0, 0, 16, 2, [114, 82, 48]);
    c.rect(0, 14, 16, 2, [114, 82, 48]);
    return c.toPNG();
}

function texLoomFront(rng) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [156, 118, 76]);
    c.rect(2, 2, 12, 12, [96, 68, 42]);
    // Vertical loom threads
    for (let x = 3; x <= 12; x += 2) {
        c.rect(x, 3, 1, 10, [228, 222, 206]);
    }
    // Crossbars and shuttle
    c.rect(2, 6, 12, 2, [142, 102, 64]);
    c.rect(4, 10, 8, 2, [196, 86, 64]);
    return c.toPNG();
}

function texSmithingTop(rng) {
    const c = makeCanvas(16, 16);
    c.fill([58, 60, 68]);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb([58, 60, 68], (rng() - 0.5) * 14));
    c.boxOutline(0, 0, 16, 16, [36, 38, 44]);
    c.rect(3, 3, 10, 10, [76, 80, 90]);
    c.boxOutline(3, 3, 10, 10, [42, 44, 50]);
    return c.toPNG();
}

function texSmithingBottom(rng) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [84, 54, 42]);
    return c.toPNG();
}

function texSmithingFront(rng) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [92, 58, 44]);
    c.rect(0, 0, 16, 4, [54, 56, 64]);
    c.rect(0, 4, 16, 1, [34, 36, 42]);
    // Hanging hammer & tongs
    c.rect(4, 6, 4, 2, [170, 176, 184]);
    c.rect(5, 8, 2, 5, [126, 88, 52]);
    c.rect(10, 6, 2, 7, [156, 162, 170]);
    return c.toPNG();
}

function texSmithingSide(rng) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [92, 58, 44]);
    c.rect(0, 0, 16, 4, [54, 56, 64]);
    c.rect(0, 4, 16, 1, [34, 36, 42]);
    c.rect(5, 7, 6, 5, [68, 70, 78]);
    return c.toPNG();
}

function texFletchingTop(rng) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [214, 198, 148]);
    c.boxOutline(0, 0, 16, 16, [154, 134, 88]);
    c.rect(3, 3, 10, 10, [188, 168, 118]);
    return c.toPNG();
}

function texFletchingFront(rng) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [210, 194, 144]);
    c.rect(0, 0, 16, 3, [156, 136, 90]);
    // Arrow & feather emblem
    c.line(3, 12, 12, 4, [118, 84, 48]);
    c.rect(11, 4, 2, 2, [174, 182, 190]);
    c.rect(3, 11, 2, 2, [238, 240, 242]);
    return c.toPNG();
}

function texFletchingSide(rng) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [210, 194, 144]);
    c.rect(0, 0, 16, 3, [156, 136, 90]);
    // Target bullseye & bow
    c.rect(5, 6, 6, 6, [232, 226, 212]);
    c.rect(6, 7, 4, 4, [196, 54, 46]);
    c.rect(7, 8, 2, 2, [236, 228, 216]);
    return c.toPNG();
}

function texCartographyTop(rng) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [84, 58, 36]);
    // Parchment map on top
    c.rect(2, 2, 12, 12, [224, 206, 162]);
    c.boxOutline(2, 2, 12, 12, [148, 122, 78]);
    c.rect(4, 4, 4, 3, [116, 164, 92]);
    c.rect(9, 6, 3, 5, [86, 136, 188]);
    c.put(6, 10, [186, 52, 44]);
    return c.toPNG();
}

function texCartographySide(rng, variant) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [86, 58, 36]);
    c.rect(0, 0, 16, 3, [62, 42, 26]);
    if (variant === 1) {
        // Rolled maps + compass
        c.rect(3, 5, 10, 3, [222, 204, 160]);
        c.rect(4, 9, 8, 3, [198, 178, 132]);
    } else if (variant === 2) {
        // Globe / spyglass motif
        c.disc(8, 9, 4, [82, 138, 186]);
        c.rect(6, 7, 3, 3, [104, 162, 82]);
        c.boxOutline(4, 5, 9, 9, [192, 162, 86]);
    } else {
        // Hanging scroll
        c.rect(4, 4, 8, 9, [218, 200, 156]);
        c.rect(3, 4, 10, 1, [138, 104, 62]);
        c.rect(3, 12, 10, 1, [138, 104, 62]);
    }
    return c.toPNG();
}

function texBeehive(rng, face) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [186, 146, 88], {horizontal: true, plankRows: [0, 4, 8, 12]});
    if (face === 'end') {
        c.boxOutline(0, 0, 16, 16, [138, 104, 56]);
    } else if (face === 'front' || face === 'front_honey') {
        c.rect(3, 4, 10, 2, [58, 42, 24]);
        c.rect(3, 10, 10, 2, [58, 42, 24]);
        if (face === 'front_honey') {
            c.rect(4, 5, 8, 2, [242, 184, 34]);
            c.rect(5, 7, 2, 2, [248, 204, 58]);
            c.rect(10, 7, 2, 3, [236, 174, 28]);
            c.rect(4, 11, 8, 2, [242, 184, 34]);
        }
    }
    return c.toPNG();
}

function texBeeNest(rng, face) {
    const c = makeCanvas(16, 16);
    const base = [212, 158, 66];
    const ridge = [168, 118, 42];
    const light = [234, 186, 88];
    for (let y = 0; y < 16; y++) {
        const band = y % 4 === 0 ? ridge : y % 4 === 1 ? light : base;
        for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(band, (rng() - 0.5) * 16));
    }
    if (face === 'top' || face === 'bottom') {
        c.disc(8, 8, 5, ridge);
        c.disc(8, 8, 3, [98, 66, 28]);
    } else if (face === 'front' || face === 'front_honey') {
        c.rect(5, 6, 6, 5, [62, 40, 18]);
        if (face === 'front_honey') {
            c.rect(5, 9, 6, 3, [246, 194, 42]);
            c.rect(6, 12, 2, 3, [238, 176, 30]);
        }
    }
    return c.toPNG();
}

function texChiseledBookshelf(rng, kind) {
    const c = makeCanvas(16, 16);
    if (kind === 'top') {
        paintWoodPlanks(c, rng, [166, 128, 76]);
        c.boxOutline(0, 0, 16, 16, [118, 86, 46]);
        return c.toPNG();
    }
    if (kind === 'side') {
        paintWoodPlanks(c, rng, [160, 122, 72]);
        return c.toPNG();
    }
    paintWoodPlanks(c, rng, [156, 118, 70]);
    c.boxOutline(0, 0, 16, 16, [106, 76, 40]);
    // 2 shelves x 3 slots
    for (const sy of [2, 9]) {
        for (const sx of [2, 6, 10]) {
            c.rect(sx, sy, 4, 5, [48, 34, 20]);
            if (kind === 'occupied') {
                const colors = [[182, 54, 48], [54, 116, 176], [86, 152, 64], [164, 104, 178], [204, 158, 52], [68, 162, 156]];
                const col = colors[(sx + sy) % colors.length];
                c.rect(sx, sy, 3, 5, col);
                c.rect(sx, sy + 1, 3, 1, [232, 220, 164]);
            }
        }
    }
    return c.toPNG();
}

function texJukebox(rng, isTop) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [108, 66, 46]);
    c.boxOutline(0, 0, 16, 16, [72, 42, 28]);
    if (isTop) {
        c.rect(4, 7, 8, 2, [28, 24, 26]);
        c.boxOutline(3, 3, 10, 10, [138, 88, 58]);
    } else {
        c.rect(2, 3, 12, 10, [92, 54, 38]);
        c.boxOutline(2, 3, 12, 10, [68, 38, 24]);
    }
    return c.toPNG();
}

function texLodestone(rng, isTop) {
    const c = makeCanvas(16, 16);
    paintSmoothStoneBase(c, rng, [134, 138, 144]);
    c.boxOutline(1, 1, 14, 14, [96, 100, 108]);
    if (isTop) {
        c.rect(4, 4, 8, 8, [88, 92, 102]);
        c.rect(6, 6, 4, 4, [176, 182, 192]);
    } else {
        c.rect(3, 3, 10, 10, [110, 114, 122]);
        c.rect(5, 5, 6, 6, [76, 80, 88]);
        c.rect(6, 6, 4, 4, [164, 170, 180]);
    }
    return c.toPNG();
}

function texTarget(rng, isTop) {
    const c = makeCanvas(16, 16);
    const cream = [228, 206, 174];
    const red = [192, 46, 42];
    c.fill(cream);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const dx = Math.abs(x - 7.5);
            const dy = Math.abs(y - 7.5);
            const r = Math.max(dx, dy);
            const ring = r < 2.1 || (r >= 4.2 && r < 6.1);
            c.put(x, y, shadeRgb(ring ? red : cream, (rng() - 0.5) * 12));
        }
    }
    if (isTop) {
        c.boxOutline(0, 0, 16, 16, shadeRgb(cream, -20));
    }
    return c.toPNG();
}

function texSculkCatalyst(rng, face) {
    const c = makeCanvas(16, 16);
    const bone = [212, 206, 188];
    const dark = [14, 34, 46];
    const cyan = [24, 158, 172];
    if (face === 'bottom') {
        c.fill(bone);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(bone, (rng() - 0.5) * 16));
        c.boxOutline(1, 1, 14, 14, [168, 162, 144]);
        return c.toPNG();
    }
    if (face === 'top') {
        c.fill(dark);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
            const d = Math.hypot(x - 7.5, y - 7.5);
            if (d < 4.5) c.put(x, y, shadeRgb(cyan, (rng() - 0.5) * 20));
            else c.put(x, y, shadeRgb(dark, (rng() - 0.5) * 14));
        }
        c.rect(6, 6, 4, 4, [96, 224, 228]);
        return c.toPNG();
    }
    c.fill(bone);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(bone, (rng() - 0.5) * 14));
    c.rect(0, 0, 16, 4, dark);
    for (let x = 0; x < 16; x += 2) c.rect(x, 4, 1, 2 + (x % 3), dark);
    c.rect(3, 6, 10, 7, dark);
    c.rect(5, 8, 6, 3, cyan);
    c.put(6, 9, [108, 232, 236]);
    c.put(9, 9, [108, 232, 236]);
    return c.toPNG();
}

function texCrafter(rng, face) {
    const c = makeCanvas(16, 16);
    paintSmoothStoneBase(c, rng, [122, 124, 130]);
    const trim = [74, 76, 82];
    const copper = [184, 102, 68];
    const red = [186, 38, 34];
    c.boxOutline(0, 0, 16, 16, trim);
    if (face === 'top') {
        c.rect(2, 2, 12, 12, [154, 118, 74]);
        for (const k of [5, 10]) {
            c.rect(k, 2, 1, 12, trim);
            c.rect(2, k, 12, 1, trim);
        }
        c.boxOutline(2, 2, 12, 12, trim);
    } else if (face === 'north') {
        c.rect(3, 3, 10, 5, [34, 36, 42]);
        c.rect(4, 10, 8, 3, [54, 56, 62]);
        c.rect(5, 11, 6, 1, red);
    } else if (face === 'bottom') {
        c.rect(3, 3, 10, 10, [94, 96, 102]);
        c.boxOutline(3, 3, 10, 10, trim);
    } else if (face === 'east' || face === 'west') {
        c.rect(3, 3, 10, 10, [148, 114, 72]);
        c.rect(5, 5, 6, 6, copper);
        c.rect(7, 7, 2, 2, red);
    } else {
        c.rect(3, 4, 10, 8, [92, 94, 100]);
        c.rect(6, 7, 4, 2, red);
    }
    return c.toPNG();
}

function texBarrel(rng, face) {
    const c = makeCanvas(16, 16);
    const spruce = [132, 94, 56];
    const hoop = [68, 70, 76];
    if (face === 'side') {
        paintWoodPlanks(c, rng, spruce, {horizontal: false, plankRows: [0, 4, 8, 12]});
        c.rect(0, 2, 16, 2, hoop);
        c.rect(0, 12, 16, 2, hoop);
        return c.toPNG();
    }
    paintWoodPlanks(c, rng, spruce);
    c.boxOutline(0, 0, 16, 16, hoop);
    c.boxOutline(1, 1, 14, 14, shadeRgb(spruce, -24));
    if (face === 'top') {
        c.rect(4, 4, 2, 2, hoop);
    } else if (face === 'top_open') {
        c.boxOutline(1, 1, 14, 14, [96, 66, 36]);
        c.rect(1, 1, 14, 1, [142, 102, 60]);
        c.rect(1, 1, 1, 14, [136, 98, 56]);
        for (let y = 2; y <= 13; y++) {
            for (let x = 2; x <= 13; x++) {
                const stavePos = (x - 2) % 3;
                const isSeam = stavePos === 2;
                const grain = Math.sin((y * 1.15 + x * 0.65)) * 7 + (rng() - 0.5) * 12;
                const base = isSeam ? [24, 16, 10] : stavePos === 0 ? [68, 46, 28] : [56, 38, 22];
                // Deep recessed rim shadow at top/left, softening toward bottom-right interior
                const rimDepth = (y === 2 || x === 2) ? -24 : (y === 3 || x === 3) ? -14 : (y === 13 || x === 13) ? -8 : 4;
                const ringJoint = (y === 11) ? -8 : 0;
                c.put(x, y, shadeRgb(base, grain + rimDepth + ringJoint));
            }
        }
    }
    return c.toPNG();
}

// ---------- Redstone & Mechanism Textures ----------

function texRedstoneLampOn(rng) {
    const c = makeCanvas(16, 16);
    const frame = [92, 54, 26];
    const glow = [244, 198, 98];
    const core = [255, 240, 176];
    c.fill(glow);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const dist = Math.hypot(x - 7.5, y - 7.5);
            const col = dist < 4 ? core : dist < 7 ? glow : [206, 142, 54];
            c.put(x, y, shadeRgb(col, (rng() - 0.5) * 14));
        }
    }
    c.boxOutline(0, 0, 16, 16, frame);
    c.line(0, 0, 15, 15, frame);
    c.line(15, 0, 0, 15, frame);
    c.boxOutline(3, 3, 10, 10, [156, 98, 38]);
    return c.toPNG();
}

function texObserver(rng, face) {
    const c = makeCanvas(16, 16);
    paintCobbleStone(c, rng, [96, 98, 104]);
    if (face === 'front') {
        // Stone observer face (eyes & stern mouth)
        c.rect(2, 2, 12, 12, [108, 110, 118]);
        c.boxOutline(2, 2, 12, 12, [58, 60, 66]);
        c.rect(3, 5, 3, 3, [26, 26, 30]);
        c.rect(10, 5, 3, 3, [26, 26, 30]);
        c.put(4, 6, [186, 190, 198]);
        c.put(11, 6, [186, 190, 198]);
        c.rect(5, 10, 6, 3, [34, 34, 40]);
    } else if (face === 'top') {
        // Directional arrow pointing north (y=0)
        c.rect(6, 2, 4, 11, [54, 56, 62]);
        c.rect(4, 4, 8, 2, [54, 56, 62]);
        c.rect(7, 3, 2, 9, [154, 44, 40]);
    } else if (face === 'back' || face === 'back_on') {
        c.boxOutline(1, 1, 14, 14, [56, 58, 64]);
        c.rect(5, 5, 6, 6, [38, 40, 44]);
        c.rect(6, 6, 4, 4, face === 'back_on' ? [252, 64, 48] : [116, 26, 24]);
    }
    return c.toPNG();
}

function texDispenserDropperFront(rng, isDropper, vertical) {
    const c = makeCanvas(16, 16);
    if (isDropper && !vertical) {
        paintSmoothStoneBase(c, rng, [126, 128, 134]);
        // Smiling triangular mouth
        c.rect(5, 4, 6, 3, [32, 34, 38]);
        c.rect(6, 8, 4, 4, [24, 26, 30]);
        c.rect(5, 7, 6, 2, [34, 36, 40]);
        return c.toPNG();
    }
    if (!isDropper && !vertical) {
        // Dispenser front: multi-stop cobblestone masonry, raised brow ridge, O-shaped oval mouth
        paintCobbleStone(c, rng, [122, 124, 130]);
        c.rect(3, 2, 10, 2, [148, 150, 156]);
        c.rect(4, 4, 8, 1, [68, 70, 76]);
        for (let y = 5; y <= 13; y++) {
            for (let x = 3; x <= 12; x++) {
                const d = Math.hypot((x - 7.5) / 3.3, (y - 9.5) / 3.6);
                if (d < 0.72) {
                    c.put(x, y, d < 0.42 ? [10, 12, 16] : [18, 20, 24]);
                } else if (d < 1.0) {
                    c.put(x, y, y > 10 ? [58, 60, 66] : [36, 38, 44]);
                } else if (d < 1.28) {
                    c.put(x, y, y > 10 ? [146, 148, 154] : [78, 80, 86]);
                }
            }
        }
        return c.toPNG();
    }
    if (!isDropper && vertical) {
        // Vertical dispenser: octagonal/circular launch aperture with concentric stone rim
        paintCobbleStone(c, rng, [118, 120, 126]);
        c.boxOutline(0, 0, 16, 16, [84, 86, 92]);
        for (let y = 1; y < 15; y++) {
            for (let x = 1; x < 15; x++) {
                const dx = Math.abs(x - 7.5);
                const dy = Math.abs(y - 7.5);
                const oct = Math.max(dx, dy, (dx + dy) * 0.72);
                if (oct < 2.6) {
                    c.put(x, y, oct < 1.6 ? [8, 10, 14] : [16, 18, 22]);
                } else if (oct < 3.6) {
                    c.put(x, y, (x + y > 15) ? [54, 56, 62] : [32, 34, 40]);
                } else if (oct < 4.9) {
                    c.put(x, y, (x + y < 15) ? [152, 154, 160] : [88, 90, 96]);
                } else if (oct < 5.7) {
                    c.put(x, y, [64, 66, 72]);
                }
            }
        }
        return c.toPNG();
    }
    // Vertical dropper: wide curved U-shaped / smiling hopper-chute keyhole aperture
    paintSmoothStoneBase(c, rng, [126, 128, 134]);
    for (const [rx, ry] of [[2, 2], [13, 2], [2, 13], [13, 13]]) c.put(rx, ry, [84, 86, 92]);
    // Brow ridge & lower catchlight lip
    c.rect(4, 4, 8, 1, [156, 158, 164]);
    c.rect(3, 5, 10, 1, [76, 78, 84]);
    // Wide upper smile curving into central U-chute
    c.rect(4, 6, 8, 2, [16, 18, 22]);
    c.put(4, 6, [44, 46, 52]);
    c.put(11, 6, [44, 46, 52]);
    c.put(3, 6, [74, 76, 82]);
    c.put(12, 6, [74, 76, 82]);
    c.rect(5, 8, 6, 2, [16, 18, 22]);
    c.put(4, 8, [56, 58, 64]);
    c.put(11, 8, [56, 58, 64]);
    c.rect(6, 10, 4, 1, [22, 24, 28]);
    c.put(5, 10, [46, 48, 54]);
    c.put(10, 10, [46, 48, 54]);
    c.rect(6, 11, 4, 1, [48, 50, 56]);
    c.rect(6, 12, 4, 1, [152, 154, 160]);
    return c.toPNG();
}

function texPiston(rng, part) {
    const c = makeCanvas(16, 16);
    if (part === 'top' || part === 'top_sticky') {
        paintWoodPlanks(c, rng, [176, 144, 92]);
        c.boxOutline(0, 0, 16, 16, [126, 98, 58]);
        if (part === 'top_sticky') {
            c.rect(2, 2, 12, 12, [122, 184, 72]);
            for (let y = 3; y < 13; y++) {
                for (let x = 3; x < 13; x++) {
                    if (rng() > 0.35) c.put(x, y, shadeRgb([134, 198, 82], (rng() - 0.5) * 24));
                }
            }
        }
        return c.toPNG();
    }
    if (part === 'bottom') {
        paintCobbleStone(c, rng, [112, 114, 120]);
        return c.toPNG();
    }
    if (part === 'inner') {
        paintSmoothStoneBase(c, rng, [92, 94, 100]);
        c.rect(5, 5, 6, 6, [54, 56, 62]);
        c.rect(6, 6, 4, 4, [156, 126, 78]);
        return c.toPNG();
    }
    // piston_side: top wooden rim + iron band + cobblestone body
    paintCobbleStone(c, rng, [116, 118, 124]);
    c.rect(0, 0, 16, 4, [174, 140, 88]);
    c.rect(0, 4, 16, 2, [98, 102, 110]);
    return c.toPNG();
}

function texRepeaterComparatorOn(rng, isComparator) {
    const c = makeCanvas(16, 16);
    paintSmoothStoneBase(c, rng, [154, 152, 152]);
    // Glowing redstone wire traces on slab top
    const litWire = [242, 46, 36];
    const glow = [255, 118, 92];
    if (isComparator) {
        c.rect(3, 11, 2, 2, litWire);
        c.rect(11, 11, 2, 2, litWire);
        c.rect(7, 2, 2, 2, litWire);
        c.rect(4, 9, 8, 1, litWire);
        c.rect(7, 4, 2, 5, glow);
    } else {
        c.rect(7, 2, 2, 12, litWire);
        c.rect(7, 4, 2, 8, glow);
    }
    return c.toPNG();
}

function texBrewingStandBase(rng) {
    const c = makeCanvas(16, 16);
    paintCobbleStone(c, rng, [106, 108, 114]);
    c.boxOutline(0, 0, 16, 16, [66, 68, 74]);
    return c.toPNG();
}

function texEndPortalFrame(rng, face) {
    const c = makeCanvas(16, 16);
    const jade = [74, 134, 118];
    const gold = [178, 198, 142];
    const endStone = [218, 224, 164];
    if (face === 'eye') {
        c.fill([10, 28, 26]);
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const dx = x - 7.5;
                const dy = y - 7.5;
                const ell = Math.hypot(dx / 7.0, dy / 6.2);
                const ang = Math.atan2(dy, dx);
                const radial = Math.sin(ang * 6) * 7 + (rng() - 0.5) * 10;
                if (ell < 0.48) {
                    c.put(x, y, shadeRgb([84, 212, 172], radial));
                } else if (ell < 0.78) {
                    c.put(x, y, shadeRgb([36, 150, 124], radial));
                } else if (ell < 1.02) {
                    c.put(x, y, shadeRgb([18, 86, 74], radial));
                } else {
                    c.put(x, y, shadeRgb([12, 36, 32], (rng() - 0.5) * 8));
                }
            }
        }
        // Vertical dark obsidian slit pupil centered at x=7..8, y=3..12
        for (let y = 3; y <= 12; y++) {
            const halfW = (y === 3 || y === 12) ? 0.6 : 1.1;
            for (let x = 6; x <= 9; x++) {
                if (Math.abs(x - 7.5) < halfW) {
                    c.put(x, y, (y >= 5 && y <= 10) ? [10, 14, 20] : [18, 26, 34]);
                }
            }
        }
        // Bright mint specular gleam & lower-right catchlight
        c.put(5, 4, [222, 255, 242]);
        c.put(6, 4, [162, 248, 216]);
        c.put(5, 5, [154, 242, 208]);
        c.put(10, 10, [126, 234, 196]);
        return c.toPNG();
    }
    if (face === 'top') {
        c.fill(jade);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(jade, (rng() - 0.5) * 18));
        c.boxOutline(1, 1, 14, 14, gold);
        c.rect(4, 4, 8, 8, [34, 72, 64]);
        c.boxOutline(4, 4, 8, 8, gold);
        return c.toPNG();
    }
    // side
    c.fill(endStone);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(endStone, (rng() - 0.5) * 16));
    c.rect(0, 0, 16, 5, jade);
    for (let x = 0; x < 16; x += 2) c.rect(x, 5, 1, 2, jade);
    c.rect(2, 2, 12, 2, gold);
    return c.toPNG();
}

export function texPinkPetalsStem() {
    const c = makeCanvas(16, 16);
    const stem = [82, 138, 48];
    const light = [108, 168, 66];
    c.rect(7, 6, 2, 10, stem);
    c.rect(7, 6, 2, 2, [64, 110, 40]); // Shadow under the blossom.
    c.rect(7, 8, 1, 6, [96, 153, 58]);
    c.rect(7, 14, 2, 2, [55, 96, 36]);
    c.rect(6, 9, 1, 4, light);
    c.rect(9, 11, 1, 3, light);
    return c.toPNG();
}

function texLightningRodOn(rng) {
    const c = makeCanvas(16, 16);
    const bright = [236, 248, 255];
    const copper = [196, 224, 242];
    c.rect(6, 1, 4, 4, bright);
    c.rect(7, 5, 2, 9, copper);
    c.rect(6, 14, 4, 2, shadeRgb(copper, -24));
    for (let y = 1; y < 16; y++) {
        for (let x = 6; x < 10; x++) {
            const p = c.get(x, y);
            if (p[3] > 0) c.put(x, y, shadeRgb(p, (rng() - 0.5) * 14));
        }
    }
    return c.toPNG();
}

function texRedstoneTorchOff() {
    const c = makeCanvas(16, 16);
    const stick = [118, 86, 52];
    const dark = [88, 62, 36];
    const head = [78, 26, 24];
    c.rect(7, 6, 2, 10, stick);
    c.rect(8, 8, 1, 8, dark);
    c.rect(7, 4, 2, 2, head);
    return c.toPNG();
}

function texAnvilTop(rng) {
    const c = makeCanvas(16, 16);
    c.fill([68, 70, 74]);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb([68, 70, 74], (rng() - 0.5) * 14));
    c.boxOutline(2, 1, 12, 14, [44, 46, 50]);
    return c.toPNG();
}

function texCake(rng, face) {
    const c = makeCanvas(16, 16);
    const icing = [246, 240, 234];
    const sponge = [204, 152, 92];
    const berry = [196, 46, 44];
    if (face === 'top') {
        c.fill(icing);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(icing, (rng() - 0.5) * 10));
        for (const [bx, by] of [[3, 4], [10, 3], [6, 8], [12, 10], [4, 12]]) {
            c.rect(bx, by, 2, 2, berry);
        }
        return c.toPNG();
    }
    if (face === 'bottom') {
        c.fill(sponge);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(sponge, (rng() - 0.5) * 16));
        return c.toPNG();
    }
    c.fill(sponge);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(sponge, (rng() - 0.5) * 14));
    c.rect(0, 0, 16, 4, icing);
    for (let x = 0; x < 16; x += 3) c.rect(x, 4, 2, 2, icing);
    return c.toPNG();
}

// ---------- Pillar & Gourd Textures ----------

function texPumpkin(rng, isTop) {
    const c = makeCanvas(16, 16);
    const orange = [208, 122, 32];
    const groove = [156, 82, 20];
    const hilite = [232, 146, 48];
    if (isTop) {
        c.fill(orange);
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const dx = x - 7.5, dy = y - 7.5;
                const ang = Math.atan2(dy, dx);
                const ridge = Math.abs(Math.sin(ang * 4)) < 0.25 ? groove : orange;
                c.put(x, y, shadeRgb(ridge, (rng() - 0.5) * 14));
            }
        }
        c.rect(6, 6, 4, 4, [118, 96, 48]);
        return c.toPNG();
    }
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const col = x % 4 === 0 ? groove : x % 4 === 2 ? hilite : orange;
            c.put(x, y, shadeRgb(col, (rng() - 0.5) * 12));
        }
    }
    return c.toPNG();
}

function texMelon(rng, isTop) {
    const c = makeCanvas(16, 16);
    const light = [132, 174, 52];
    const dark = [72, 108, 28];
    if (isTop) {
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const ang = Math.atan2(y - 7.5, x - 7.5);
                const stripe = Math.abs(Math.sin(ang * 4)) < 0.28 ? dark : light;
                c.put(x, y, shadeRgb(stripe, (rng() - 0.5) * 14));
            }
        }
        c.rect(7, 7, 2, 2, [94, 78, 38]);
        return c.toPNG();
    }
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const stripe = (x % 4 === 0) ? dark : light;
            c.put(x, y, shadeRgb(stripe, (rng() - 0.5) * 14));
        }
    }
    return c.toPNG();
}

function texHayBlock(rng, isTop) {
    const c = makeCanvas(16, 16);
    const straw = [194, 166, 48];
    const dark = [148, 122, 32];
    if (isTop) {
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                c.put(x, y, shadeRgb((x + y) % 3 === 0 ? dark : straw, (rng() - 0.5) * 20));
            }
        }
        return c.toPNG();
    }
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            c.put(x, y, shadeRgb(x % 2 === 0 ? straw : shadeRgb(straw, -14), (rng() - 0.5) * 16));
        }
    }
    // Red twine bindings
    c.rect(0, 3, 16, 2, [168, 42, 34]);
    c.rect(0, 11, 16, 2, [168, 42, 34]);
    return c.toPNG();
}

function texBoneBlock(rng, isTop) {
    const c = makeCanvas(16, 16);
    const ivory = [226, 222, 198];
    const seam = [184, 178, 152];
    if (isTop) {
        c.fill(ivory);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(ivory, (rng() - 0.5) * 12));
        c.boxOutline(2, 2, 12, 12, seam);
        c.rect(6, 6, 4, 4, [152, 146, 124]);
        return c.toPNG();
    }
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const col = (x % 4 === 0) ? seam : ivory;
            c.put(x, y, shadeRgb(col, (rng() - 0.5) * 12));
        }
    }
    return c.toPNG();
}

function texPillarTop(rng, outerRgb, innerRgb) {
    const c = makeCanvas(16, 16);
    c.fill(outerRgb);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(outerRgb, (rng() - 0.5) * 10));
    c.boxOutline(2, 2, 12, 12, shadeRgb(outerRgb, -24));
    c.rect(4, 4, 8, 8, innerRgb);
    c.boxOutline(5, 5, 6, 6, shadeRgb(innerRgb, -18));
    return c.toPNG();
}

function texBasalt(rng, isTop, polished) {
    const c = makeCanvas(16, 16);
    const base = polished ? [92, 94, 102] : [74, 74, 82];
    const dark = polished ? [56, 58, 66] : [46, 46, 54];
    if (isTop) {
        c.fill(base);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(base, (rng() - 0.5) * 16));
        c.boxOutline(2, 2, 12, 12, dark);
        c.boxOutline(5, 5, 6, 6, shadeRgb(base, 14));
        return c.toPNG();
    }
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const stripe = (x % (polished ? 4 : 3) === 0) ? dark : base;
            c.put(x, y, shadeRgb(stripe, (rng() - 0.5) * (polished ? 10 : 18)));
        }
    }
    return c.toPNG();
}

function texFroglight(rng, palette, isTop) {
    const c = makeCanvas(16, 16);
    const [edge, mid, core] = palette;
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const dist = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
            const col = dist < 3.5 ? core : dist < 6 ? mid : edge;
            c.put(x, y, shadeRgb(col, (rng() - 0.5) * 12));
        }
    }
    if (!isTop) {
        c.rect(0, 0, 16, 2, shadeRgb(edge, -16));
        c.rect(0, 14, 16, 2, shadeRgb(edge, -16));
    }
    return c.toPNG();
}

function texBambooTop(rng, stripped) {
    const c = makeCanvas(16, 16);
    const rind = stripped ? [196, 178, 92] : [118, 154, 52];
    const pith = [212, 196, 118];
    c.fill(rind);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(rind, (rng() - 0.5) * 14));
    for (const [bx, by] of [[1, 1], [8, 1], [1, 8], [8, 8]]) {
        c.rect(bx, by, 7, 7, rind);
        c.rect(bx + 1, by + 1, 5, 5, pith);
        c.rect(bx + 2, by + 2, 3, 3, shadeRgb(pith, -24));
    }
    return c.toPNG();
}

function texAncientDebris(rng, isTop) {
    const c = makeCanvas(16, 16);
    const outer = [96, 74, 64];
    const core = [64, 44, 38];
    const metal = [142, 116, 102];
    if (isTop) {
        c.fill(outer);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(outer, (rng() - 0.5) * 16));
        c.boxOutline(2, 2, 12, 12, core);
        c.rect(5, 5, 6, 6, metal);
        return c.toPNG();
    }
    c.fill(outer);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const band = (y >= 4 && y <= 11) ? core : outer;
            c.put(x, y, shadeRgb(band, (rng() - 0.5) * 16));
        }
    }
    c.rect(2, 6, 12, 4, metal);
    c.rect(4, 7, 8, 2, shadeRgb(metal, 20));
    return c.toPNG();
}

function texTnt(rng, face) {
    const c = makeCanvas(16, 16);
    if (face === 'top' || face === 'bottom') {
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const isRed = (x >= 2 && x <= 13 && y >= 2 && y <= 13) ? false : true;
                const col = isRed ? [184, 52, 42] : [142, 104, 68];
                c.put(x, y, shadeRgb(col, (rng() - 0.5) * 14));
            }
        }
        if (face === 'top') {
            c.rect(5, 5, 6, 6, [44, 44, 48]);
            c.rect(7, 4, 2, 2, [212, 202, 178]);
        }
        return c.toPNG();
    }
    // TNT side: red sticks top/bottom, white banner with TNT letters
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const stick = x % 4 === 0 ? [152, 38, 30] : [192, 54, 44];
            c.put(x, y, shadeRgb(stick, (rng() - 0.5) * 12));
        }
    }
    c.rect(0, 5, 16, 6, [232, 228, 220]);
    const ink = [26, 26, 30];
    // T
    c.rect(2, 6, 3, 1, ink);
    c.rect(3, 6, 1, 4, ink);
    // N
    c.rect(6, 6, 1, 4, ink);
    c.put(7, 7, ink);
    c.put(8, 8, ink);
    c.rect(9, 6, 1, 4, ink);
    // T
    c.rect(11, 6, 3, 1, ink);
    c.rect(12, 6, 1, 4, ink);
    return c.toPNG();
}

// ---------- Model & Blockstate Helpers ----------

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

function cubeFaces6({up, down, north, south, east, west, particle}, tint = undefined) {
    const textures = {up: bt(up), down: bt(down), north: bt(north), south: bt(south), east: bt(east), west: bt(west), particle: bt(particle || north)};
    const face = (dir) => (tint !== undefined ? {texture: `#${dir}`, cullface: dir, tintindex: tint} : {texture: `#${dir}`, cullface: dir});
    return {
        credit: 'content-forge (core workstations multi-face cube)',
        textures,
        display: BLOCK_DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: {
                up: face('up'),
                down: face('down'),
                north: face('north'),
                south: face('south'),
                east: face('east'),
                west: face('west'),
            },
        }],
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

function axisState(verticalModel, horizontalModel = verticalModel) {
    return {
        variants: {
            'axis=y': {model: bt(verticalModel)},
            'axis=z': {model: bt(horizontalModel), x: 90},
            'axis=x': {model: bt(horizontalModel), x: 90, y: 90},
        },
    };
}

function crossModel(tex, {tint = false, shade = false} = {}) {
    const f = (t) => (tint ? {uv: [0, 0, 16, 16], texture: t, tintindex: 0} : {uv: [0, 0, 16, 16], texture: t});
    return {
        credit: 'content-forge (core workstations cross)',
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

// ---------- Main Export ----------

export function buildCoreWorkstations({outDir = loadConfig().outDir} = {}) {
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

    // ---- A. Multi-Face Block Textures (16x16 PNGs, emit ONLY if absent in outDir) ----
    addTextureIfMissing('crafting_table_top', texCraftingTableTop, 'workstation-crafting-table-top');
    addTextureIfMissing('crafting_table_front', (rng) => texCraftingTableSide(rng, true), 'workstation-crafting-table-front');
    addTextureIfMissing('crafting_table_side', (rng) => texCraftingTableSide(rng, false), 'workstation-crafting-table-side');

    addTextureIfMissing('furnace_top', texFurnaceTop, 'workstation-furnace-top');
    addTextureIfMissing('furnace_front', (rng) => texFurnaceFront(rng, false), 'workstation-furnace-front');
    addTextureIfMissing('furnace_front_on', (rng) => texFurnaceFront(rng, true), 'workstation-furnace-front-on');
    addTextureIfMissing('furnace_side', texFurnaceSide, 'workstation-furnace-side');

    addTextureIfMissing('blast_furnace_top', texBlastFurnaceTop, 'workstation-blast-furnace-top');
    addTextureIfMissing('blast_furnace_front', (rng) => texBlastFurnaceFront(rng, false), 'workstation-blast-furnace-front');
    addTextureIfMissing('blast_furnace_front_on', (rng) => texBlastFurnaceFront(rng, true), 'workstation-blast-furnace-front-on');
    addTextureIfMissing('blast_furnace_side', texBlastFurnaceSide, 'workstation-blast-furnace-side');

    addTextureIfMissing('smoker_top', texSmokerTop, 'workstation-smoker-top');
    addTextureIfMissing('smoker_bottom', texSmokerBottom, 'workstation-smoker-bottom');
    addTextureIfMissing('smoker_front', (rng) => texSmokerFront(rng, false), 'workstation-smoker-front');
    addTextureIfMissing('smoker_front_on', (rng) => texSmokerFront(rng, true), 'workstation-smoker-front-on');
    addTextureIfMissing('smoker_side', texSmokerSide, 'workstation-smoker-side');

    addTextureIfMissing('loom_top', texLoomTop, 'workstation-loom-top');
    addTextureIfMissing('loom_bottom', texLoomBottom, 'workstation-loom-bottom');
    addTextureIfMissing('loom_front', texLoomFront, 'workstation-loom-front');
    addTextureIfMissing('loom_side', texLoomSide, 'workstation-loom-side');

    addTextureIfMissing('smithing_table_top', texSmithingTop, 'workstation-smithing-table-top');
    addTextureIfMissing('smithing_table_bottom', texSmithingBottom, 'workstation-smithing-table-bottom');
    addTextureIfMissing('smithing_table_front', texSmithingFront, 'workstation-smithing-table-front');
    addTextureIfMissing('smithing_table_side', texSmithingSide, 'workstation-smithing-table-side');

    addTextureIfMissing('fletching_table_top', texFletchingTop, 'workstation-fletching-table-top');
    addTextureIfMissing('fletching_table_front', texFletchingFront, 'workstation-fletching-table-front');
    addTextureIfMissing('fletching_table_side', texFletchingSide, 'workstation-fletching-table-side');

    addTextureIfMissing('cartography_table_top', texCartographyTop, 'workstation-cartography-table-top');
    addTextureIfMissing('cartography_table_side1', (rng) => texCartographySide(rng, 1), 'workstation-cartography-table-side1');
    addTextureIfMissing('cartography_table_side2', (rng) => texCartographySide(rng, 2), 'workstation-cartography-table-side2');
    addTextureIfMissing('cartography_table_side3', (rng) => texCartographySide(rng, 3), 'workstation-cartography-table-side3');

    addTextureIfMissing('beehive_end', (rng) => texBeehive(rng, 'end'), 'workstation-beehive-end');
    addTextureIfMissing('beehive_front', (rng) => texBeehive(rng, 'front'), 'workstation-beehive-front');
    addTextureIfMissing('beehive_front_honey', (rng) => texBeehive(rng, 'front_honey'), 'workstation-beehive-front-honey');
    addTextureIfMissing('beehive_side', (rng) => texBeehive(rng, 'side'), 'workstation-beehive-side');

    addTextureIfMissing('bee_nest_top', (rng) => texBeeNest(rng, 'top'), 'workstation-bee-nest-top');
    addTextureIfMissing('bee_nest_bottom', (rng) => texBeeNest(rng, 'bottom'), 'workstation-bee-nest-bottom');
    addTextureIfMissing('bee_nest_front', (rng) => texBeeNest(rng, 'front'), 'workstation-bee-nest-front');
    addTextureIfMissing('bee_nest_front_honey', (rng) => texBeeNest(rng, 'front_honey'), 'workstation-bee-nest-front-honey');
    addTextureIfMissing('bee_nest_side', (rng) => texBeeNest(rng, 'side'), 'workstation-bee-nest-side');

    addTextureIfMissing('chiseled_bookshelf_top', (rng) => texChiseledBookshelf(rng, 'top'), 'workstation-chiseled-bookshelf-top');
    addTextureIfMissing('chiseled_bookshelf_side', (rng) => texChiseledBookshelf(rng, 'side'), 'workstation-chiseled-bookshelf-side');
    addTextureIfMissing('chiseled_bookshelf_empty', (rng) => texChiseledBookshelf(rng, 'empty'), 'workstation-chiseled-bookshelf-empty');
    addTextureIfMissing('chiseled_bookshelf_occupied', (rng) => texChiseledBookshelf(rng, 'occupied'), 'workstation-chiseled-bookshelf-occupied');

    addTextureIfMissing('jukebox_top', (rng) => texJukebox(rng, true), 'workstation-jukebox-top');
    addTextureIfMissing('jukebox_side', (rng) => texJukebox(rng, false), 'workstation-jukebox-side');

    addTextureIfMissing('lodestone_top', (rng) => texLodestone(rng, true), 'workstation-lodestone-top');
    addTextureIfMissing('lodestone_side', (rng) => texLodestone(rng, false), 'workstation-lodestone-side');

    addTextureIfMissing('target_top', (rng) => texTarget(rng, true), 'workstation-target-top');
    addTextureIfMissing('target_side', (rng) => texTarget(rng, false), 'workstation-target-side');

    addTextureIfMissing('sculk_catalyst_top', (rng) => texSculkCatalyst(rng, 'top'), 'workstation-sculk-catalyst-top');
    addTextureIfMissing('sculk_catalyst_bottom', (rng) => texSculkCatalyst(rng, 'bottom'), 'workstation-sculk-catalyst-bottom');
    addTextureIfMissing('sculk_catalyst_side', (rng) => texSculkCatalyst(rng, 'side'), 'workstation-sculk-catalyst-side');

    addTextureIfMissing('crafter_top', (rng) => texCrafter(rng, 'top'), 'workstation-crafter-top');
    addTextureIfMissing('crafter_bottom', (rng) => texCrafter(rng, 'bottom'), 'workstation-crafter-bottom');
    addTextureIfMissing('crafter_north', (rng) => texCrafter(rng, 'north'), 'workstation-crafter-north');
    addTextureIfMissing('crafter_side', (rng) => texCrafter(rng, 'side'), 'workstation-crafter-side');
    addTextureIfMissing('crafter_east', (rng) => texCrafter(rng, 'east'), 'workstation-crafter-east');
    addTextureIfMissing('crafter_west', (rng) => texCrafter(rng, 'west'), 'workstation-crafter-west');

    addTextureIfMissing('barrel_top', (rng) => texBarrel(rng, 'top'), 'workstation-barrel-top');
    addTextureIfMissing('barrel_top_open', (rng) => texBarrel(rng, 'top_open'), 'workstation-barrel-top-open');
    addTextureIfMissing('barrel_bottom', (rng) => texBarrel(rng, 'bottom'), 'workstation-barrel-bottom');
    addTextureIfMissing('barrel_side', (rng) => texBarrel(rng, 'side'), 'workstation-barrel-side');

    // Redstone & mechanisms
    addTextureIfMissing('redstone_lamp_on', texRedstoneLampOn, 'mechanism-redstone-lamp-on');
    addTextureIfMissing('observer_top', (rng) => texObserver(rng, 'top'), 'mechanism-observer-top');
    addTextureIfMissing('observer_front', (rng) => texObserver(rng, 'front'), 'mechanism-observer-front');
    addTextureIfMissing('observer_side', (rng) => texObserver(rng, 'side'), 'mechanism-observer-side');
    addTextureIfMissing('observer_back', (rng) => texObserver(rng, 'back'), 'mechanism-observer-back');
    addTextureIfMissing('observer_back_on', (rng) => texObserver(rng, 'back_on'), 'mechanism-observer-back-on');
    addTextureIfMissing('dispenser_front', (rng) => texDispenserDropperFront(rng, false, false), 'mechanism-dispenser-front');
    addTextureIfMissing('dispenser_front_vertical', (rng) => texDispenserDropperFront(rng, false, true), 'mechanism-dispenser-front-vertical');
    addTextureIfMissing('dropper_front', (rng) => texDispenserDropperFront(rng, true, false), 'mechanism-dropper-front');
    addTextureIfMissing('dropper_front_vertical', (rng) => texDispenserDropperFront(rng, true, true), 'mechanism-dropper-front-vertical');
    addTextureIfMissing('piston_top', (rng) => texPiston(rng, 'top'), 'mechanism-piston-top');
    addTextureIfMissing('piston_top_sticky', (rng) => texPiston(rng, 'top_sticky'), 'mechanism-piston-top-sticky');
    addTextureIfMissing('piston_bottom', (rng) => texPiston(rng, 'bottom'), 'mechanism-piston-bottom');
    addTextureIfMissing('piston_side', (rng) => texPiston(rng, 'side'), 'mechanism-piston-side');
    addTextureIfMissing('piston_inner', (rng) => texPiston(rng, 'inner'), 'mechanism-piston-inner');
    addTextureIfMissing('repeater_on', (rng) => texRepeaterComparatorOn(rng, false), 'mechanism-repeater-on');
    addTextureIfMissing('comparator_on', (rng) => texRepeaterComparatorOn(rng, true), 'mechanism-comparator-on');
    addTextureIfMissing('brewing_stand_base', texBrewingStandBase, 'mechanism-brewing-stand-base');
    addTextureIfMissing('end_portal_frame_top', (rng) => texEndPortalFrame(rng, 'top'), 'mechanism-end-portal-frame-top');
    addTextureIfMissing('end_portal_frame_side', (rng) => texEndPortalFrame(rng, 'side'), 'mechanism-end-portal-frame-side');
    addTextureIfMissing('end_portal_frame_eye', (rng) => texEndPortalFrame(rng, 'eye'), 'mechanism-end-portal-frame-eye');
    addTextureIfMissing('pink_petals_stem', () => texPinkPetalsStem(), 'flora-pink-petals-stem-v2');
    addTextureIfMissing('lightning_rod_on', texLightningRodOn, 'mechanism-lightning-rod-on');
    addTextureIfMissing('redstone_torch_off', () => texRedstoneTorchOff(), 'mechanism-redstone-torch-off');
    addTextureIfMissing('anvil_top', texAnvilTop, 'workstation-anvil-top');
    addTextureIfMissing('cake_top', (rng) => texCake(rng, 'top'), 'food-cake-top');
    addTextureIfMissing('cake_side', (rng) => texCake(rng, 'side'), 'food-cake-side');
    addTextureIfMissing('cake_bottom', (rng) => texCake(rng, 'bottom'), 'food-cake-bottom');

    // Pillars & gourds
    addTextureIfMissing('pumpkin_top', (rng) => texPumpkin(rng, true), 'gourd-pumpkin-top');
    addTextureIfMissing('pumpkin_side', (rng) => texPumpkin(rng, false), 'gourd-pumpkin-side');
    addTextureIfMissing('melon_top', (rng) => texMelon(rng, true), 'gourd-melon-top');
    addTextureIfMissing('melon_side', (rng) => texMelon(rng, false), 'gourd-melon-side');
    addTextureIfMissing('hay_block_top', (rng) => texHayBlock(rng, true), 'pillar-hay-block-top');
    addTextureIfMissing('hay_block_side', (rng) => texHayBlock(rng, false), 'pillar-hay-block-side');
    addTextureIfMissing('bone_block_top', (rng) => texBoneBlock(rng, true), 'pillar-bone-block-top');
    addTextureIfMissing('bone_block_side', (rng) => texBoneBlock(rng, false), 'pillar-bone-block-side');
    addTextureIfMissing('quartz_pillar_top', (rng) => texPillarTop(rng, [236, 230, 222], [214, 206, 198]), 'pillar-quartz-top');
    addTextureIfMissing('purpur_pillar_top', (rng) => texPillarTop(rng, [172, 112, 172], [146, 86, 146]), 'pillar-purpur-top');
    addTextureIfMissing('basalt_top', (rng) => texBasalt(rng, true, false), 'pillar-basalt-top');
    addTextureIfMissing('basalt_side', (rng) => texBasalt(rng, false, false), 'pillar-basalt-side');
    addTextureIfMissing('polished_basalt_top', (rng) => texBasalt(rng, true, true), 'pillar-polished-basalt-top');
    addTextureIfMissing('polished_basalt_side', (rng) => texBasalt(rng, false, true), 'pillar-polished-basalt-side');

    const froglightPalettes = {
        ochre: [[236, 202, 108], [248, 226, 152], [254, 244, 202]],
        pearlescent: [[224, 186, 228], [242, 214, 244], [252, 240, 252]],
        verdant: [[148, 218, 166], [188, 242, 198], [228, 254, 232]],
    };
    for (const [kind, pal] of Object.entries(froglightPalettes)) {
        addTextureIfMissing(`${kind}_froglight_top`, (rng) => texFroglight(rng, pal, true), `pillar-${kind}-froglight-top`);
        addTextureIfMissing(`${kind}_froglight_side`, (rng) => texFroglight(rng, pal, false), `pillar-${kind}-froglight-side`);
    }

    addTextureIfMissing('bamboo_block_top', (rng) => texBambooTop(rng, false), 'pillar-bamboo-block-top');
    addTextureIfMissing('stripped_bamboo_block_top', (rng) => texBambooTop(rng, true), 'pillar-stripped-bamboo-block-top');
    addTextureIfMissing('ancient_debris_top', (rng) => texAncientDebris(rng, true), 'pillar-ancient-debris-top');
    addTextureIfMissing('ancient_debris_side', (rng) => texAncientDebris(rng, false), 'pillar-ancient-debris-side');
    addTextureIfMissing('tnt_top', (rng) => texTnt(rng, 'top'), 'mechanism-tnt-top');
    addTextureIfMissing('tnt_bottom', (rng) => texTnt(rng, 'bottom'), 'mechanism-tnt-bottom');
    addTextureIfMissing('tnt_side', (rng) => texTnt(rng, 'side'), 'mechanism-tnt-side');

    // ---- B.1 All 55 Missing Sub-Models + Upgraded Mechanism/Portal/Flora Blockstates ----

    // 1. Brewing Stand + bottle0..2 + empty0..2 + multipart blockstate
    addModel('brewing_stand', {
        credit: 'content-forge (core workstations brewing_stand)',
        ambientocclusion: false,
        textures: {base: bt('brewing_stand_base'), stand: bt('brewing_stand'), particle: bt('brewing_stand')},
        display: BLOCK_DISPLAY,
        elements: [
            {from: [1, 0, 1], to: [15, 2, 15], faces: boxFaces('#base')},
            {from: [7, 2, 7], to: [9, 14, 9], faces: boxFaces('#stand')},
            {from: [6, 14, 6], to: [10, 15, 10], faces: boxFaces('#stand')},
        ],
    }, 'model-brewing-stand-core');

    const brewingSlots = [
        {armFrom: [9, 10, 7], armTo: [14, 12, 9], bodyFrom: [10, 2, 5.5], bodyTo: [15, 8, 10.5], neckFrom: [11.5, 8, 7], neckTo: [13.5, 10, 9], rot: undefined},
        {armFrom: [3, 10, 11], armTo: [7, 12, 13], bodyFrom: [2, 2, 10], bodyTo: [7, 8, 15], neckFrom: [3.5, 8, 11.5], neckTo: [5.5, 10, 13.5], rot: {origin: [5, 11, 12], axis: 'y', angle: 45}},
        {armFrom: [3, 10, 3], armTo: [7, 12, 5], bodyFrom: [2, 2, 1], bodyTo: [7, 8, 6], neckFrom: [3.5, 8, 2.5], neckTo: [5.5, 10, 4.5], rot: {origin: [5, 11, 4], axis: 'y', angle: -45}},
    ];
    for (let i = 0; i < 3; i++) {
        const s = brewingSlots[i];
        const armEl = s.rot ? {from: s.armFrom, to: s.armTo, rotation: s.rot, faces: boxFaces('#stand')} : {from: s.armFrom, to: s.armTo, faces: boxFaces('#stand')};
        addModel(`brewing_stand_bottle${i}`, {
            credit: 'content-forge (core workstations brewing_stand_bottle)',
            ambientocclusion: false,
            textures: {stand: bt('brewing_stand'), bottle: bt('glass'), liquid: bt('water_overlay'), particle: bt('brewing_stand')},
            elements: [
                armEl,
                {from: s.bodyFrom, to: s.bodyTo, faces: boxFaces('#bottle')},
                {from: [s.bodyFrom[0] + 0.5, s.bodyFrom[1] + 0.5, s.bodyFrom[2] + 0.5], to: [s.bodyTo[0] - 0.5, s.bodyTo[1] - 1.5, s.bodyTo[2] - 0.5], faces: boxFaces('#liquid')},
                {from: s.neckFrom, to: s.neckTo, faces: boxFaces('#bottle')},
            ],
        }, 'model-brewing-stand-bottle');
        addModel(`brewing_stand_empty${i}`, {
            credit: 'content-forge (core workstations brewing_stand_empty)',
            ambientocclusion: false,
            textures: {stand: bt('brewing_stand'), particle: bt('brewing_stand')},
            elements: [
                armEl,
                {from: s.neckFrom, to: s.neckTo, faces: boxFaces('#stand')},
            ],
        }, 'model-brewing-stand-empty');
    }
    addState('brewing_stand', {
        multipart: [
            {apply: {model: bt('brewing_stand')}},
            {when: {has_bottle_0: 'true'}, apply: {model: bt('brewing_stand_bottle0')}},
            {when: {has_bottle_0: 'false'}, apply: {model: bt('brewing_stand_empty0')}},
            {when: {has_bottle_1: 'true'}, apply: {model: bt('brewing_stand_bottle1')}},
            {when: {has_bottle_1: 'false'}, apply: {model: bt('brewing_stand_empty1')}},
            {when: {has_bottle_2: 'true'}, apply: {model: bt('brewing_stand_bottle2')}},
            {when: {has_bottle_2: 'false'}, apply: {model: bt('brewing_stand_empty2')}},
        ],
    }, 'state-brewing-stand-multipart');

    // 2. Repeater + 16 delay/on/locked sub-models + blockstate
    const makeRepeaterModel = (delay, on, locked) => {
        const topTex = on ? 'repeater_on' : 'repeater';
        const torchTex = on ? 'redstone_torch' : 'redstone_torch_off';
        const delayZ = 4 + delay * 2;
        const torchFace = {uv: [7, 6, 9, 11], texture: '#lit'};
        const torchTop = {uv: [7, 6, 9, 8], texture: '#lit'};
        const elements = [
            {
                from: [0, 0, 0],
                to: [16, 2, 16],
                faces: {
                    up: {uv: [0, 0, 16, 16], texture: '#top'},
                    down: {uv: [0, 0, 16, 16], texture: '#slab', cullface: 'down'},
                    north: {uv: [0, 14, 16, 16], texture: '#slab', cullface: 'north'},
                    south: {uv: [0, 14, 16, 16], texture: '#slab', cullface: 'south'},
                    east: {uv: [0, 14, 16, 16], texture: '#slab', cullface: 'east'},
                    west: {uv: [0, 14, 16, 16], texture: '#slab', cullface: 'west'},
                },
            },
            {
                from: [7, 2, 2],
                to: [9, 7, 4],
                faces: {north: torchFace, south: torchFace, east: torchFace, west: torchFace, up: torchTop},
            },
        ];
        if (locked) {
            elements.push({
                from: [2, 2, delayZ],
                to: [14, 4, delayZ + 2],
                faces: boxFaces('#lock'),
            });
        } else {
            elements.push({
                from: [7, 2, delayZ],
                to: [9, 7, delayZ + 2],
                faces: {north: torchFace, south: torchFace, east: torchFace, west: torchFace, up: torchTop},
            });
        }
        const textures = {top: bt(topTex), slab: bt('smooth_stone'), lit: bt(torchTex), particle: bt(topTex)};
        if (locked) textures.lock = bt('bedrock');
        return {
            credit: 'content-forge (core workstations repeater)',
            ambientocclusion: false,
            textures,
            display: BLOCK_DISPLAY,
            elements,
        };
    };
    addModel('repeater', makeRepeaterModel(1, false, false), 'model-repeater');
    const repeaterVariants = {};
    const rotY = {north: 0, east: 90, south: 180, west: 270};
    for (let delay = 1; delay <= 4; delay++) {
        for (const powered of [false, true]) {
            for (const locked of [false, true]) {
                const mName = `repeater_${delay}tick${powered ? '_on' : ''}${locked ? '_locked' : ''}`;
                addModel(mName, makeRepeaterModel(delay, powered, locked), 'model-repeater-variant');
                for (const [facing, y] of Object.entries(rotY)) {
                    repeaterVariants[`delay=${delay},facing=${facing},locked=${locked},powered=${powered}`] = y ? {model: bt(mName), y} : {model: bt(mName)};
                }
            }
        }
    }
    addState('repeater', {variants: repeaterVariants}, 'state-repeater-64way');

    // 3. Comparator + 3 sub-models + blockstate
    const makeComparatorModel = (on, subtract) => {
        const topTex = on ? 'comparator_on' : 'comparator';
        const backTorch = on ? 'redstone_torch' : 'redstone_torch_off';
        const frontTorch = subtract ? 'redstone_torch' : 'redstone_torch_off';
        const torchFace = (t) => ({uv: [7, 6, 9, 11], texture: t});
        const torchTop = (t) => ({uv: [7, 6, 9, 8], texture: t});
        const backFaces = {north: torchFace('#lit'), south: torchFace('#lit'), east: torchFace('#lit'), west: torchFace('#lit'), up: torchTop('#lit')};
        const frontFaces = {north: torchFace('#front'), south: torchFace('#front'), east: torchFace('#front'), west: torchFace('#front'), up: torchTop('#front')};
        return {
            credit: 'content-forge (core workstations comparator)',
            ambientocclusion: false,
            textures: {top: bt(topTex), slab: bt('smooth_stone'), lit: bt(backTorch), front: bt(frontTorch), particle: bt(topTex)},
            display: BLOCK_DISPLAY,
            elements: [
                {
                    from: [0, 0, 0],
                    to: [16, 2, 16],
                    faces: {
                        up: {uv: [0, 0, 16, 16], texture: '#top'},
                        down: {uv: [0, 0, 16, 16], texture: '#slab', cullface: 'down'},
                        north: {uv: [0, 14, 16, 16], texture: '#slab', cullface: 'north'},
                        south: {uv: [0, 14, 16, 16], texture: '#slab', cullface: 'south'},
                        east: {uv: [0, 14, 16, 16], texture: '#slab', cullface: 'east'},
                        west: {uv: [0, 14, 16, 16], texture: '#slab', cullface: 'west'},
                    },
                },
                {from: [3, 2, 11], to: [5, 7, 13], faces: backFaces},
                {from: [11, 2, 11], to: [13, 7, 13], faces: backFaces},
                {from: [7, 2, 2], to: [9, subtract ? 7 : 5, 4], faces: frontFaces},
            ],
        };
    };
    addModel('comparator', makeComparatorModel(false, false), 'model-comparator');
    addModel('comparator_on', makeComparatorModel(true, false), 'model-comparator');
    addModel('comparator_subtract', makeComparatorModel(false, true), 'model-comparator');
    addModel('comparator_on_subtract', makeComparatorModel(true, true), 'model-comparator');
    const compVariants = {};
    for (const mode of ['compare', 'subtract']) {
        for (const powered of [false, true]) {
            const mName = `comparator${powered ? '_on' : ''}${mode === 'subtract' ? '_subtract' : ''}`;
            for (const [facing, y] of Object.entries(rotY)) {
                compVariants[`facing=${facing},mode=${mode},powered=${powered}`] = y ? {model: bt(mName), y} : {model: bt(mName)};
            }
        }
    }
    addState('comparator', {variants: compVariants}, 'state-comparator-16way');

    // 4. Dispenser & Dropper (+ _vertical)
    for (const name of ['dispenser', 'dropper']) {
        addModel(name, cubeFaces6({
            up: 'furnace_top',
            down: 'furnace_top',
            north: `${name}_front`,
            south: 'furnace_side',
            east: 'furnace_side',
            west: 'furnace_side',
            particle: `${name}_front`,
        }), `model-${name}`);
        addModel(`${name}_vertical`, cubeFaces6({
            up: `${name}_front_vertical`,
            down: 'furnace_top',
            north: 'furnace_top',
            south: 'furnace_top',
            east: 'furnace_top',
            west: 'furnace_top',
            particle: `${name}_front_vertical`,
        }), `model-${name}-vertical`);
        addState(name, {
            variants: {
                'facing=north': {model: bt(name)},
                'facing=east': {model: bt(name), y: 90},
                'facing=south': {model: bt(name), y: 180},
                'facing=west': {model: bt(name), y: 270},
                'facing=up': {model: bt(`${name}_vertical`)},
                'facing=down': {model: bt(`${name}_vertical`), x: 180},
            },
        }, 'state-dispenser-6way');
    }

    // 5. Observer (+ observer_on)
    for (const [mName, backTex] of [['observer', 'observer_back'], ['observer_on', 'observer_back_on']]) {
        addModel(mName, cubeFaces6({
            up: 'observer_top',
            down: 'observer_top',
            north: 'observer_front',
            south: backTex,
            east: 'observer_side',
            west: 'observer_side',
            particle: 'observer_front',
        }), 'model-observer');
    }
    const obsVariants = {};
    for (const powered of [false, true]) {
        const m = powered ? 'observer_on' : 'observer';
        obsVariants[`facing=north,powered=${powered}`] = {model: bt(m)};
        obsVariants[`facing=east,powered=${powered}`] = {model: bt(m), y: 90};
        obsVariants[`facing=south,powered=${powered}`] = {model: bt(m), y: 180};
        obsVariants[`facing=west,powered=${powered}`] = {model: bt(m), y: 270};
        obsVariants[`facing=up,powered=${powered}`] = {model: bt(m), x: 270};
        obsVariants[`facing=down,powered=${powered}`] = {model: bt(m), x: 90};
    }
    addState('observer', {variants: obsVariants}, 'state-observer-12way');

    // 6. Piston, Sticky Piston, Piston Extended, Piston Head (+ sticky / short_sticky)
    const pistonCube = (topTex) => cubeFaces6({
        up: topTex,
        down: 'piston_bottom',
        north: 'piston_side',
        south: 'piston_side',
        east: 'piston_side',
        west: 'piston_side',
        particle: 'piston_side',
    });
    addModel('piston', pistonCube('piston_top'), 'model-piston');
    addModel('sticky_piston', pistonCube('piston_top_sticky'), 'model-sticky-piston');
    addModel('piston_extended', {
        credit: 'content-forge (core workstations piston_extended)',
        textures: {inside: bt('piston_inner'), bottom: bt('piston_bottom'), side: bt('piston_side'), particle: bt('piston_side')},
        display: BLOCK_DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 12, 16],
            faces: {
                up: {uv: [0, 0, 16, 16], texture: '#inside'},
                down: {uv: [0, 0, 16, 16], texture: '#bottom', cullface: 'down'},
                north: {uv: [0, 4, 16, 16], texture: '#side', cullface: 'north'},
                south: {uv: [0, 4, 16, 16], texture: '#side', cullface: 'south'},
                east: {uv: [0, 4, 16, 16], texture: '#side', cullface: 'east'},
                west: {uv: [0, 4, 16, 16], texture: '#side', cullface: 'west'},
            },
        }],
    }, 'model-piston-extended');

    const pistonHeadModel = (platformTex, short) => ({
        credit: 'content-forge (core workstations piston_head)',
        textures: {platform: bt(platformTex), unsticky: bt('piston_top'), side: bt('piston_side'), particle: bt(platformTex)},
        display: BLOCK_DISPLAY,
        elements: [
            {
                from: [0, 0, 0],
                to: [16, 16, 4],
                faces: {
                    north: {uv: [0, 0, 16, 16], texture: '#platform', cullface: 'north'},
                    south: {uv: [0, 0, 16, 16], texture: '#unsticky'},
                    up: {uv: [0, 0, 16, 4], texture: '#side', cullface: 'up'},
                    down: {uv: [0, 0, 16, 4], texture: '#side', cullface: 'down'},
                    east: {uv: [0, 0, 16, 4], texture: '#side', cullface: 'east', rotation: 90},
                    west: {uv: [0, 0, 16, 4], texture: '#side', cullface: 'west', rotation: 270},
                },
            },
            {
                from: [6, 6, 4],
                to: [10, 10, short ? 16 : 20],
                faces: {
                    up: {uv: [0, 0, 12, 4], texture: '#side', rotation: 90},
                    down: {uv: [0, 0, 12, 4], texture: '#side', rotation: 90},
                    east: {uv: [0, 0, 12, 4], texture: '#side'},
                    west: {uv: [0, 0, 12, 4], texture: '#side'},
                },
            },
        ],
    });
    addModel('piston_head', pistonHeadModel('piston_top', false), 'model-piston-head');
    addModel('piston_head_short', pistonHeadModel('piston_top', true), 'model-piston-head-short');
    addModel('piston_head_sticky', pistonHeadModel('piston_top_sticky', false), 'model-piston-head-sticky');
    addModel('piston_head_short_sticky', pistonHeadModel('piston_top_sticky', true), 'model-piston-head-short-sticky');

    for (const pName of ['piston', 'sticky_piston']) {
        const variants = {};
        for (const extended of [false, true]) {
            const m = extended ? 'piston_extended' : pName;
            variants[`extended=${extended},facing=up`] = {model: bt(m)};
            variants[`extended=${extended},facing=down`] = {model: bt(m), x: 180};
            variants[`extended=${extended},facing=north`] = {model: bt(m), x: 90};
            variants[`extended=${extended},facing=east`] = {model: bt(m), x: 90, y: 90};
            variants[`extended=${extended},facing=south`] = {model: bt(m), x: 90, y: 180};
            variants[`extended=${extended},facing=west`] = {model: bt(m), x: 90, y: 270};
        }
        addState(pName, {variants}, 'state-piston-12way');
    }

    const headVariants = {};
    const headFacing = {
        north: {},
        east: {y: 90},
        south: {y: 180},
        west: {y: 270},
        up: {x: 270},
        down: {x: 90},
    };
    for (const short of [false, true]) {
        for (const type of ['normal', 'sticky']) {
            const m = `piston_head${short ? '_short' : ''}${type === 'sticky' ? '_sticky' : ''}`;
            for (const [facing, rot] of Object.entries(headFacing)) {
                headVariants[`facing=${facing},short=${short},type=${type}`] = {model: bt(m), ...rot};
            }
        }
    }
    addState('piston_head', {variants: headVariants}, 'state-piston-head-24way');

    // 7. Redstone Lamp, Lever, Lightning Rod, End Portal Frame, Nether Portal
    addModel('redstone_lamp', cubeFaces6({up: 'redstone_lamp', down: 'redstone_lamp', north: 'redstone_lamp', south: 'redstone_lamp', east: 'redstone_lamp', west: 'redstone_lamp'}), 'model-redstone-lamp');
    addModel('redstone_lamp_on', cubeFaces6({up: 'redstone_lamp_on', down: 'redstone_lamp_on', north: 'redstone_lamp_on', south: 'redstone_lamp_on', east: 'redstone_lamp_on', west: 'redstone_lamp_on'}), 'model-redstone-lamp-on');
    addState('redstone_lamp', {
        variants: {
            'lit=false': {model: bt('redstone_lamp')},
            'lit=true': {model: bt('redstone_lamp_on')},
        },
    }, 'state-redstone-lamp-lit');

    const leverModel = (angle) => ({
        credit: 'content-forge (core workstations lever)',
        ambientocclusion: false,
        textures: {base: bt('cobblestone'), lever: bt('lever'), particle: bt('cobblestone')},
        display: BLOCK_DISPLAY,
        elements: [
            {from: [5, 0, 4], to: [11, 3, 12], faces: boxFaces('#base')},
            {
                from: [7, 2, 7],
                to: [9, 12, 9],
                rotation: {origin: [8, 2, 8], axis: 'x', angle},
                faces: {
                    north: {uv: [7, 6, 9, 16], texture: '#lever'},
                    south: {uv: [7, 6, 9, 16], texture: '#lever'},
                    east: {uv: [7, 6, 9, 16], texture: '#lever'},
                    west: {uv: [7, 6, 9, 16], texture: '#lever'},
                    up: {uv: [7, 6, 9, 8], texture: '#lever'},
                },
            },
        ],
    });
    addModel('lever', leverModel(-22.5), 'model-lever-off');
    addModel('lever_on', leverModel(22.5), 'model-lever-on');
    const leverVariants = {};
    for (const [face, x] of [['floor', 0], ['wall', 90], ['ceiling', 180]]) {
        for (const [facing, y] of Object.entries(rotY)) {
            for (const powered of [false, true]) {
                const apply = {model: bt(powered ? 'lever_on' : 'lever')};
                if (x) apply.x = x;
                if (y) apply.y = y;
                leverVariants[`face=${face},facing=${facing},powered=${powered}`] = apply;
            }
        }
    }
    addState('lever', {variants: leverVariants}, 'state-lever-24way');

    const lightningRodModel = (tex) => ({
        credit: 'content-forge (core workstations lightning_rod)',
        textures: {rod: bt(tex), particle: bt(tex)},
        display: BLOCK_DISPLAY,
        elements: [
            {from: [6, 0, 6], to: [10, 2, 10], faces: boxFaces('#rod', {north: [6, 14, 10, 16], south: [6, 14, 10, 16], east: [6, 14, 10, 16], west: [6, 14, 10, 16], up: [6, 14, 10, 16], down: [6, 14, 10, 16]})},
            {from: [7, 2, 7], to: [9, 12, 9], faces: boxFaces('#rod', {north: [7, 6, 9, 14], south: [7, 6, 9, 14], east: [7, 6, 9, 14], west: [7, 6, 9, 14], up: [7, 6, 9, 8], down: [7, 12, 9, 14]})},
            {from: [6, 12, 6], to: [10, 16, 10], faces: boxFaces('#rod', {north: [6, 1, 10, 5], south: [6, 1, 10, 5], east: [6, 1, 10, 5], west: [6, 1, 10, 5], up: [6, 1, 10, 5], down: [6, 1, 10, 5]})},
        ],
    });
    addModel('lightning_rod', lightningRodModel('lightning_rod'), 'model-lightning-rod');
    addModel('lightning_rod_on', lightningRodModel('lightning_rod_on'), 'model-lightning-rod-on');
    const rodVariants = {};
    for (const powered of [false, true]) {
        const m = powered ? 'lightning_rod_on' : 'lightning_rod';
        rodVariants[`facing=up,powered=${powered}`] = {model: bt(m)};
        rodVariants[`facing=down,powered=${powered}`] = {model: bt(m), x: 180};
        rodVariants[`facing=north,powered=${powered}`] = {model: bt(m), x: 90};
        rodVariants[`facing=east,powered=${powered}`] = {model: bt(m), x: 90, y: 90};
        rodVariants[`facing=south,powered=${powered}`] = {model: bt(m), x: 90, y: 180};
        rodVariants[`facing=west,powered=${powered}`] = {model: bt(m), x: 90, y: 270};
    }
    addState('lightning_rod', {variants: rodVariants}, 'state-lightning-rod-12way');

    const endFrameElements = [
        {
            from: [0, 0, 0],
            to: [16, 13, 16],
            faces: {
                up: {uv: [0, 0, 16, 16], texture: '#top'},
                down: {uv: [0, 0, 16, 16], texture: '#bottom', cullface: 'down'},
                north: {uv: [0, 3, 16, 16], texture: '#side', cullface: 'north'},
                south: {uv: [0, 3, 16, 16], texture: '#side', cullface: 'south'},
                east: {uv: [0, 3, 16, 16], texture: '#side', cullface: 'east'},
                west: {uv: [0, 3, 16, 16], texture: '#side', cullface: 'west'},
            },
        },
    ];
    addModel('end_portal_frame', {
        credit: 'content-forge (core workstations end_portal_frame)',
        textures: {top: bt('end_portal_frame_top'), side: bt('end_portal_frame_side'), bottom: bt('end_stone'), particle: bt('end_portal_frame_side')},
        display: BLOCK_DISPLAY,
        elements: endFrameElements,
    }, 'model-end-portal-frame');
    addModel('end_portal_frame_filled', {
        credit: 'content-forge (core workstations end_portal_frame_filled)',
        textures: {top: bt('end_portal_frame_top'), side: bt('end_portal_frame_side'), bottom: bt('end_stone'), eye: bt('end_portal_frame_eye'), particle: bt('end_portal_frame_side')},
        display: BLOCK_DISPLAY,
        elements: [
            ...endFrameElements,
            {from: [6, 13, 6], to: [10, 16, 10], faces: boxFaces('#eye')},
        ],
    }, 'model-end-portal-frame-filled');
    const epfVariants = {};
    for (const eye of [false, true]) {
        const m = eye ? 'end_portal_frame_filled' : 'end_portal_frame';
        for (const [facing, y] of Object.entries(rotY)) {
            epfVariants[`eye=${eye},facing=${facing}`] = y ? {model: bt(m), y} : {model: bt(m)};
        }
    }
    addState('end_portal_frame', {variants: epfVariants}, 'state-end-portal-frame-8way');

    const portalBox = (from, to) => ({
        credit: 'content-forge (core workstations nether_portal)',
        ambientocclusion: false,
        textures: {portal: bt('nether_portal'), particle: bt('nether_portal')},
        elements: [{from, to, faces: {north: {uv: [0, 0, 16, 16], texture: '#portal'}, south: {uv: [0, 0, 16, 16], texture: '#portal'}, east: {uv: [0, 0, 16, 16], texture: '#portal'}, west: {uv: [0, 0, 16, 16], texture: '#portal'}}}],
    });
    addModel('nether_portal_ew', portalBox([0, 0, 6], [16, 16, 10]), 'model-nether-portal-ew');
    addModel('nether_portal_ns', portalBox([6, 0, 0], [10, 16, 16]), 'model-nether-portal-ns');
    addModel('nether_portal', portalBox([0, 0, 6], [16, 16, 10]), 'model-nether-portal-ew');
    addState('nether_portal', {
        variants: {
            'axis=x': {model: bt('nether_portal_ew')},
            'axis=z': {model: bt('nether_portal_ns')},
        },
    }, 'state-nether-portal-axis');

    // 8. Pink Petals (1..4) + blockstate
    const petalQuadrants = [
        [0, 0, 8, 8],
        [8, 0, 16, 8],
        [8, 8, 16, 16],
        [0, 8, 8, 16],
    ];
    const pinkPetalsModel = (count) => {
        const elements = [];
        for (let i = 0; i < count; i++) {
            const [x0, z0, x1, z1] = petalQuadrants[i];
            const cx = (x0 + x1) / 2;
            const cz = (z0 + z1) / 2;
            elements.push({
                from: [x0, 3, z0],
                to: [x1, 3, z1],
                shade: false,
                faces: {
                    up: {uv: [x0, z0, x1, z1], texture: '#flowerbed'},
                    down: {uv: [x0, z0, x1, z1], texture: '#flowerbed'},
                },
            });
            elements.push({
                from: [cx - 2, 0, cz],
                to: [cx + 2, 3, cz],
                rotation: {origin: [cx, 1.5, cz], axis: 'y', angle: 45},
                shade: false,
                faces: {north: {uv: [6, 6, 10, 16], texture: '#stem'}, south: {uv: [6, 6, 10, 16], texture: '#stem'}},
            });
            elements.push({
                from: [cx - 2, 0, cz],
                to: [cx + 2, 3, cz],
                rotation: {origin: [cx, 1.5, cz], axis: 'y', angle: -45},
                shade: false,
                faces: {north: {uv: [6, 6, 10, 16], texture: '#stem'}, south: {uv: [6, 6, 10, 16], texture: '#stem'}},
            });
        }
        return {
            credit: 'content-forge (core workstations pink_petals)',
            ambientocclusion: false,
            textures: {flowerbed: bt('pink_petals'), stem: bt('pink_petals_stem'), particle: bt('pink_petals')},
            display: BLOCK_DISPLAY,
            elements,
        };
    };
    for (let amt = 1; amt <= 4; amt++) {
        addModel(`pink_petals_${amt}`, pinkPetalsModel(amt), 'model-pink-petals');
    }
    addModel('pink_petals', pinkPetalsModel(4), 'model-pink-petals');
    const petalVariants = {};
    for (let amt = 1; amt <= 4; amt++) {
        for (const [facing, y] of Object.entries(rotY)) {
            petalVariants[`facing=${facing},flower_amount=${amt}`] = y ? {model: bt(`pink_petals_${amt}`), y} : {model: bt(`pink_petals_${amt}`)};
        }
    }
    addState('pink_petals', {variants: petalVariants}, 'state-pink-petals-16way');

    // 9. Froglights (vertical + horizontal + axis blockstate)
    for (const kind of ['ochre', 'pearlescent', 'verdant']) {
        const name = `${kind}_froglight`;
        addModel(name, cubeFaces6({
            up: `${name}_top`,
            down: `${name}_top`,
            north: `${name}_side`,
            south: `${name}_side`,
            east: `${name}_side`,
            west: `${name}_side`,
            particle: `${name}_side`,
        }), 'model-froglight');
        addModel(`${name}_horizontal`, cubeFaces6({
            up: `${name}_top`,
            down: `${name}_top`,
            north: `${name}_side`,
            south: `${name}_side`,
            east: `${name}_side`,
            west: `${name}_side`,
            particle: `${name}_side`,
        }), 'model-froglight-horizontal');
        addState(name, axisState(name, `${name}_horizontal`), 'state-axis-3way');
    }

    // 10. Remaining 12 missingSubModels
    addModel('large_fern_bottom', crossModel('large_fern_bottom', {tint: true}), 'model-large-fern-bottom');
    addModel('large_fern_top', crossModel('large_fern_top', {tint: true}), 'model-large-fern-top');
    addState('large_fern', {
        variants: {
            'half=lower': {model: bt('large_fern_bottom')},
            'half=upper': {model: bt('large_fern_top')},
        },
    }, 'state-double-plant-half');

    addModel('rail_curved', {
        credit: 'content-forge (core workstations rail_curved)',
        ambientocclusion: false,
        textures: {rail: bt('rail_corner'), particle: bt('rail_corner')},
        elements: [{
            from: [0, 0.5, 0],
            to: [16, 0.5, 16],
            shade: false,
            faces: {
                up: {uv: [0, 0, 16, 16], texture: '#rail'},
                down: {uv: [0, 0, 16, 16], texture: '#rail'},
            },
        }],
    }, 'model-rail-curved');

    addModel('snowy_stone', cubeFaces6({
        up: 'snow',
        down: 'stone',
        north: 'stone',
        south: 'stone',
        east: 'stone',
        west: 'stone',
        particle: 'stone',
    }), 'model-snowy-stone');

    addModel('leaves', cubeFaces6({
        up: 'oak_leaves',
        down: 'oak_leaves',
        north: 'oak_leaves',
        south: 'oak_leaves',
        east: 'oak_leaves',
        west: 'oak_leaves',
        particle: 'oak_leaves',
    }, 0), 'model-leaves-template');

    addModel('template_anvil', {
        credit: 'content-forge (core workstations template_anvil)',
        textures: {body: bt('anvil'), top: bt('anvil_top'), particle: bt('anvil')},
        display: BLOCK_DISPLAY,
        elements: [
            {from: [2, 0, 2], to: [14, 4, 14], faces: boxFaces('#body')},
            {from: [3, 4, 4], to: [13, 5, 12], faces: boxFaces('#body')},
            {from: [4, 5, 6], to: [12, 10, 10], faces: boxFaces('#body')},
            {from: [0, 10, 3], to: [16, 16, 13], faces: {...boxFaces('#body'), up: {uv: [0, 0, 16, 16], texture: '#top'}}},
        ],
    }, 'model-template-anvil');

    addModel('template_cake_with_candle', {
        credit: 'content-forge (core workstations template_cake_with_candle)',
        ambientocclusion: false,
        textures: {bottom: bt('cake_bottom'), top: bt('cake_top'), side: bt('cake_side'), candle: bt('candle'), particle: bt('cake_side')},
        display: BLOCK_DISPLAY,
        elements: [
            {
                from: [1, 0, 1],
                to: [15, 8, 15],
                faces: {
                    up: {uv: [1, 1, 15, 15], texture: '#top'},
                    down: {uv: [1, 1, 15, 15], texture: '#bottom', cullface: 'down'},
                    north: {uv: [1, 8, 15, 16], texture: '#side'},
                    south: {uv: [1, 8, 15, 16], texture: '#side'},
                    east: {uv: [1, 8, 15, 16], texture: '#side'},
                    west: {uv: [1, 8, 15, 16], texture: '#side'},
                },
            },
            {
                from: [7, 8, 7],
                to: [9, 14, 9],
                faces: {
                    north: {uv: [7, 8, 9, 14], texture: '#candle'},
                    south: {uv: [7, 8, 9, 14], texture: '#candle'},
                    east: {uv: [7, 8, 9, 14], texture: '#candle'},
                    west: {uv: [7, 8, 9, 14], texture: '#candle'},
                    up: {uv: [7, 5, 9, 7], texture: '#candle'},
                },
            },
            {
                from: [7.5, 14, 8],
                to: [8.5, 15.5, 8],
                rotation: {origin: [8, 14, 8], axis: 'y', angle: 45},
                shade: false,
                faces: {north: {uv: [8, 4, 9, 5], texture: '#candle'}, south: {uv: [8, 4, 9, 5], texture: '#candle'}},
            },
            {
                from: [7.5, 14, 8],
                to: [8.5, 15.5, 8],
                rotation: {origin: [8, 14, 8], axis: 'y', angle: -45},
                shade: false,
                faces: {north: {uv: [8, 4, 9, 5], texture: '#candle'}, south: {uv: [8, 4, 9, 5], texture: '#candle'}},
            },
        ],
    }, 'model-template-cake-candle');

    const candleTemplate = (elements) => ({
        credit: 'content-forge (core workstations template_candle)',
        ambientocclusion: false,
        textures: {all: bt('candle'), particle: bt('candle')},
        display: BLOCK_DISPLAY,
        elements,
    });
    addModel('template_candle', candleTemplate(candleStick(7, 7, 9, 9, 6)), 'model-template-candle-1');
    addModel('template_two_candles', candleTemplate([...candleStick(5, 7, 7, 9, 6), ...candleStick(9, 6, 11, 8, 5)]), 'model-template-candle-2');
    addModel('template_three_candles', candleTemplate([...candleStick(5, 6, 7, 8, 6), ...candleStick(9, 6, 11, 8, 4), ...candleStick(7, 9, 9, 11, 5)]), 'model-template-candle-3');
    addModel('template_four_candles', candleTemplate([...candleStick(5, 5, 7, 7, 6), ...candleStick(9, 5, 11, 7, 5), ...candleStick(5, 9, 7, 11, 4), ...candleStick(9, 9, 11, 11, 5)]), 'model-template-candle-4');

    addModel('template_chorus_flower', {
        credit: 'content-forge (core workstations template_chorus_flower)',
        textures: {texture: bt('chorus_flower'), particle: bt('chorus_flower')},
        display: BLOCK_DISPLAY,
        elements: [
            {from: [2, 0, 2], to: [14, 14, 14], faces: boxFaces('#texture')},
            {from: [0, 2, 2], to: [16, 12, 14], faces: boxFaces('#texture')},
            {from: [2, 2, 0], to: [14, 12, 16], faces: boxFaces('#texture')},
        ],
    }, 'model-template-chorus-flower');

    const potFace = {uv: [5, 9, 11, 15], texture: '#flowerpot'};
    const rimFace = {uv: [5, 9, 11, 10], texture: '#flowerpot'};
    const tintedCross = {uv: [0, 0, 16, 16], texture: '#plant', tintindex: 0};
    addModel('tinted_flower_pot_cross', {
        credit: 'content-forge (core workstations tinted_flower_pot_cross)',
        ambientocclusion: false,
        textures: {flowerpot: bt('flower_pot'), dirt: bt('dirt'), plant: bt('fern'), particle: bt('flower_pot')},
        display: BLOCK_DISPLAY,
        elements: [
            {from: [5, 0, 5], to: [11, 6, 6], faces: {north: potFace, south: potFace, east: potFace, west: potFace, up: rimFace, down: rimFace}},
            {from: [5, 0, 10], to: [11, 6, 11], faces: {north: potFace, south: potFace, east: potFace, west: potFace, up: rimFace, down: rimFace}},
            {from: [5, 0, 6], to: [6, 6, 10], faces: {north: potFace, south: potFace, east: potFace, west: potFace, up: rimFace, down: rimFace}},
            {from: [10, 0, 6], to: [11, 6, 10], faces: {north: potFace, south: potFace, east: potFace, west: potFace, up: rimFace, down: rimFace}},
            {from: [6, 0, 6], to: [10, 1, 10], faces: {up: potFace, down: potFace}},
            {from: [6, 1, 6], to: [10, 4, 10], faces: {up: {uv: [0, 0, 16, 16], texture: '#dirt'}}},
            {from: [3, 4, 8], to: [13, 16, 8], rotation: {origin: [8, 8, 8], axis: 'y', angle: 45}, shade: false, faces: {north: tintedCross, south: tintedCross}},
            {from: [3, 4, 8], to: [13, 16, 8], rotation: {origin: [8, 8, 8], axis: 'y', angle: -45}, shade: false, faces: {north: tintedCross, south: tintedCross}},
        ],
    }, 'model-tinted-flower-pot-cross');

    // ---- B.2 Upgraded Multi-Face Workstation & Pillar Block Models + Blockstates ----

    // Fixed multi-face cubes
    addModel('crafting_table', cubeFaces6({
        up: 'crafting_table_top',
        down: 'oak_planks',
        north: 'crafting_table_front',
        south: 'crafting_table_side',
        east: 'crafting_table_side',
        west: 'crafting_table_front',
        particle: 'crafting_table_front',
    }), 'model-workstation-crafting-table');
    addState('crafting_table', singleVariantState('crafting_table'), 'state-single-variant');

    addModel('smithing_table', cubeFaces6({
        up: 'smithing_table_top',
        down: 'smithing_table_bottom',
        north: 'smithing_table_front',
        south: 'smithing_table_front',
        east: 'smithing_table_side',
        west: 'smithing_table_side',
        particle: 'smithing_table_front',
    }), 'model-workstation-smithing-table');
    addState('smithing_table', singleVariantState('smithing_table'), 'state-single-variant');

    addModel('fletching_table', cubeFaces6({
        up: 'fletching_table_top',
        down: 'birch_planks',
        north: 'fletching_table_front',
        south: 'fletching_table_front',
        east: 'fletching_table_side',
        west: 'fletching_table_side',
        particle: 'fletching_table_front',
    }), 'model-workstation-fletching-table');
    addState('fletching_table', singleVariantState('fletching_table'), 'state-single-variant');

    addModel('cartography_table', cubeFaces6({
        up: 'cartography_table_top',
        down: 'dark_oak_planks',
        north: 'cartography_table_side3',
        south: 'cartography_table_side1',
        east: 'cartography_table_side3',
        west: 'cartography_table_side2',
        particle: 'cartography_table_side1',
    }), 'model-workstation-cartography-table');
    addState('cartography_table', singleVariantState('cartography_table'), 'state-single-variant');

    addModel('bookshelf', cubeFaces6({
        up: 'oak_planks',
        down: 'oak_planks',
        north: 'bookshelf',
        south: 'bookshelf',
        east: 'bookshelf',
        west: 'bookshelf',
        particle: 'bookshelf',
    }), 'model-workstation-bookshelf');
    addState('bookshelf', singleVariantState('bookshelf'), 'state-single-variant');

    addModel('jukebox', cubeFaces6({
        up: 'jukebox_top',
        down: 'jukebox_side',
        north: 'jukebox_side',
        south: 'jukebox_side',
        east: 'jukebox_side',
        west: 'jukebox_side',
        particle: 'jukebox_side',
    }), 'model-workstation-jukebox');
    addState('jukebox', singleVariantState('jukebox'), 'state-single-variant');

    addModel('lodestone', cubeFaces6({
        up: 'lodestone_top',
        down: 'lodestone_top',
        north: 'lodestone_side',
        south: 'lodestone_side',
        east: 'lodestone_side',
        west: 'lodestone_side',
        particle: 'lodestone_side',
    }), 'model-workstation-lodestone');
    addState('lodestone', singleVariantState('lodestone'), 'state-single-variant');

    addModel('target', cubeFaces6({
        up: 'target_top',
        down: 'target_top',
        north: 'target_side',
        south: 'target_side',
        east: 'target_side',
        west: 'target_side',
        particle: 'target_side',
    }), 'model-workstation-target');
    addState('target', singleVariantState('target'), 'state-single-variant');

    addModel('sculk_catalyst', cubeFaces6({
        up: 'sculk_catalyst_top',
        down: 'sculk_catalyst_bottom',
        north: 'sculk_catalyst_side',
        south: 'sculk_catalyst_side',
        east: 'sculk_catalyst_side',
        west: 'sculk_catalyst_side',
        particle: 'sculk_catalyst_side',
    }), 'model-workstation-sculk-catalyst');
    addState('sculk_catalyst', {
        variants: {
            'bloom=false': {model: bt('sculk_catalyst')},
            'bloom=true': {model: bt('sculk_catalyst')},
        },
    }, 'state-sculk-catalyst-bloom');

    // Lit horizontal-facing workstations (furnace, blast_furnace, smoker)
    for (const [name, bottomTex] of [['furnace', 'furnace_top'], ['blast_furnace', 'blast_furnace_top'], ['smoker', 'smoker_bottom']]) {
        for (const lit of [false, true]) {
            const m = lit ? `${name}_on` : name;
            addModel(m, cubeFaces6({
                up: `${name}_top`,
                down: bottomTex,
                north: lit ? `${name}_front_on` : `${name}_front`,
                south: `${name}_side`,
                east: `${name}_side`,
                west: `${name}_side`,
                particle: `${name}_front`,
            }), `model-workstation-${name}`);
        }
        const variants = {};
        for (const lit of [false, true]) {
            const m = lit ? `${name}_on` : name;
            for (const [facing, y] of Object.entries(rotY)) {
                variants[`facing=${facing},lit=${lit}`] = y ? {model: bt(m), y} : {model: bt(m)};
            }
        }
        addState(name, {variants}, 'state-facing-lit-8way');
    }

    // Loom
    addModel('loom', cubeFaces6({
        up: 'loom_top',
        down: 'loom_bottom',
        north: 'loom_front',
        south: 'loom_side',
        east: 'loom_side',
        west: 'loom_side',
        particle: 'loom_front',
    }), 'model-workstation-loom');
    addState('loom', facing4State('loom'), 'state-facing-4way');

    // Beehive & Bee Nest
    for (const [name, topTex, bottomTex] of [['beehive', 'beehive_end', 'beehive_end'], ['bee_nest', 'bee_nest_top', 'bee_nest_bottom']]) {
        for (const honey of [false, true]) {
            const m = honey ? `${name}_honey` : name;
            addModel(m, cubeFaces6({
                up: topTex,
                down: bottomTex,
                north: honey ? `${name}_front_honey` : `${name}_front`,
                south: `${name}_side`,
                east: `${name}_side`,
                west: `${name}_side`,
                particle: `${name}_front`,
            }), `model-workstation-${name}`);
        }
        const variants = {};
        for (let level = 0; level <= 5; level++) {
            const m = level === 5 ? `${name}_honey` : name;
            for (const [facing, y] of Object.entries(rotY)) {
                variants[`facing=${facing},honey_level=${level}`] = y ? {model: bt(m), y} : {model: bt(m)};
            }
        }
        addState(name, {variants}, 'state-beehive-honey');
    }

    // Chiseled Bookshelf
    addModel('chiseled_bookshelf', cubeFaces6({
        up: 'chiseled_bookshelf_top',
        down: 'chiseled_bookshelf_top',
        north: 'chiseled_bookshelf_empty',
        south: 'chiseled_bookshelf_side',
        east: 'chiseled_bookshelf_side',
        west: 'chiseled_bookshelf_side',
        particle: 'chiseled_bookshelf_empty',
    }), 'model-workstation-chiseled-bookshelf');
    addModel('chiseled_bookshelf_occupied', cubeFaces6({
        up: 'chiseled_bookshelf_top',
        down: 'chiseled_bookshelf_top',
        north: 'chiseled_bookshelf_occupied',
        south: 'chiseled_bookshelf_side',
        east: 'chiseled_bookshelf_side',
        west: 'chiseled_bookshelf_side',
        particle: 'chiseled_bookshelf_occupied',
    }), 'model-workstation-chiseled-bookshelf-occupied');
    const shelfMultipart = [];
    for (const [facing, y] of Object.entries(rotY)) {
        const applyEmpty = y ? {model: bt('chiseled_bookshelf'), y} : {model: bt('chiseled_bookshelf')};
        const applyFull = y ? {model: bt('chiseled_bookshelf_occupied'), y} : {model: bt('chiseled_bookshelf_occupied')};
        shelfMultipart.push({
            when: {
                facing,
                slot_0_occupied: 'false',
                slot_1_occupied: 'false',
                slot_2_occupied: 'false',
                slot_3_occupied: 'false',
                slot_4_occupied: 'false',
                slot_5_occupied: 'false',
            },
            apply: applyEmpty,
        });
        shelfMultipart.push({
            when: {
                AND: [
                    {facing},
                    {OR: [
                        {slot_0_occupied: 'true'},
                        {slot_1_occupied: 'true'},
                        {slot_2_occupied: 'true'},
                        {slot_3_occupied: 'true'},
                        {slot_4_occupied: 'true'},
                        {slot_5_occupied: 'true'},
                    ]},
                ],
            },
            apply: applyFull,
        });
    }
    addState('chiseled_bookshelf', {multipart: shelfMultipart}, 'state-chiseled-bookshelf-multipart');

    // Crafter (12-way orientation)
    addModel('crafter', cubeFaces6({
        up: 'crafter_top',
        down: 'crafter_bottom',
        north: 'crafter_north',
        south: 'crafter_side',
        east: 'crafter_east',
        west: 'crafter_west',
        particle: 'crafter_north',
    }), 'model-workstation-crafter');
    addState('crafter', {
        variants: {
            'orientation=north_up': {model: bt('crafter')},
            'orientation=east_up': {model: bt('crafter'), y: 90},
            'orientation=south_up': {model: bt('crafter'), y: 180},
            'orientation=west_up': {model: bt('crafter'), y: 270},
            'orientation=up_north': {model: bt('crafter'), x: 270},
            'orientation=up_east': {model: bt('crafter'), x: 270, y: 90},
            'orientation=up_south': {model: bt('crafter'), x: 270, y: 180},
            'orientation=up_west': {model: bt('crafter'), x: 270, y: 270},
            'orientation=down_north': {model: bt('crafter'), x: 90, y: 180},
            'orientation=down_east': {model: bt('crafter'), x: 90, y: 270},
            'orientation=down_south': {model: bt('crafter'), x: 90},
            'orientation=down_west': {model: bt('crafter'), x: 90, y: 90},
        },
    }, 'state-crafter-orientation-12way');

    // Barrel (6-way facing x open=false|true)
    for (const open of [false, true]) {
        const m = open ? 'barrel_open' : 'barrel';
        addModel(m, cubeFaces6({
            up: open ? 'barrel_top_open' : 'barrel_top',
            down: 'barrel_bottom',
            north: 'barrel_side',
            south: 'barrel_side',
            east: 'barrel_side',
            west: 'barrel_side',
            particle: 'barrel_side',
        }), 'model-workstation-barrel');
    }
    const barrelVariants = {};
    for (const open of [false, true]) {
        const m = open ? 'barrel_open' : 'barrel';
        barrelVariants[`facing=up,open=${open}`] = {model: bt(m)};
        barrelVariants[`facing=down,open=${open}`] = {model: bt(m), x: 180};
        barrelVariants[`facing=north,open=${open}`] = {model: bt(m), x: 90};
        barrelVariants[`facing=east,open=${open}`] = {model: bt(m), x: 90, y: 90};
        barrelVariants[`facing=south,open=${open}`] = {model: bt(m), x: 90, y: 180};
        barrelVariants[`facing=west,open=${open}`] = {model: bt(m), x: 90, y: 270};
    }
    addState('barrel', {variants: barrelVariants}, 'state-barrel-12way');

    // Gourds & TNT & Ancient Debris
    addModel('pumpkin', cubeFaces6({
        up: 'pumpkin_top',
        down: 'pumpkin_top',
        north: 'pumpkin_side',
        south: 'pumpkin_side',
        east: 'pumpkin_side',
        west: 'pumpkin_side',
        particle: 'pumpkin_side',
    }), 'model-gourd-pumpkin');
    addState('pumpkin', singleVariantState('pumpkin'), 'state-single-variant');

    for (const name of ['carved_pumpkin', 'jack_o_lantern']) {
        addModel(name, cubeFaces6({
            up: 'pumpkin_top',
            down: 'pumpkin_top',
            north: name,
            south: 'pumpkin_side',
            east: 'pumpkin_side',
            west: 'pumpkin_side',
            particle: name,
        }), `model-gourd-${name}`);
        addState(name, facing4State(name), 'state-facing-4way');
    }

    addModel('melon', cubeFaces6({
        up: 'melon_top',
        down: 'melon_top',
        north: 'melon_side',
        south: 'melon_side',
        east: 'melon_side',
        west: 'melon_side',
        particle: 'melon_side',
    }), 'model-gourd-melon');
    addState('melon', singleVariantState('melon'), 'state-single-variant');

    addModel('ancient_debris', cubeFaces6({
        up: 'ancient_debris_top',
        down: 'ancient_debris_top',
        north: 'ancient_debris_side',
        south: 'ancient_debris_side',
        east: 'ancient_debris_side',
        west: 'ancient_debris_side',
        particle: 'ancient_debris_side',
    }), 'model-pillar-ancient-debris');
    addState('ancient_debris', singleVariantState('ancient_debris'), 'state-single-variant');

    addModel('tnt', cubeFaces6({
        up: 'tnt_top',
        down: 'tnt_bottom',
        north: 'tnt_side',
        south: 'tnt_side',
        east: 'tnt_side',
        west: 'tnt_side',
        particle: 'tnt_side',
    }), 'model-mechanism-tnt');
    addState('tnt', singleVariantState('tnt'), 'state-single-variant');

    // Axis pillars
    const axisPillars = [
        ['hay_block', 'hay_block_top', 'hay_block_side'],
        ['bone_block', 'bone_block_top', 'bone_block_side'],
        ['quartz_pillar', 'quartz_pillar_top', 'quartz_pillar'],
        ['purpur_pillar', 'purpur_pillar_top', 'purpur_pillar'],
        ['basalt', 'basalt_top', 'basalt_side'],
        ['polished_basalt', 'polished_basalt_top', 'polished_basalt_side'],
        ['bamboo_block', 'bamboo_block_top', 'bamboo_block'],
        ['stripped_bamboo_block', 'stripped_bamboo_block_top', 'stripped_bamboo_block'],
    ];
    for (const [name, topTex, sideTex] of axisPillars) {
        addModel(name, cubeFaces6({
            up: topTex,
            down: topTex,
            north: sideTex,
            south: sideTex,
            east: sideTex,
            west: sideTex,
            particle: sideTex,
        }), 'model-pillar-axis');
        addState(name, axisState(name), 'state-axis-3way');
    }

    const receiptPath = join(repoRoot, 'work/mega-wave-20261226', `result-${SHARD}.json`);
    const prior = existsSync(receiptPath) ? JSON.parse(readFileSync(receiptPath, 'utf8')) : null;
    const res = writeExpansionOutputs({
        shard: SHARD,
        producer: PRODUCER,
        entries,
        outDir,
        receiptDir: 'work/mega-wave-20261226',
    });
    if (prior?.entries?.length) {
        const current = JSON.parse(readFileSync(receiptPath, 'utf8'));
        const byTarget = new Map(current.entries.map((e) => [e.target, e]));
        const lineage = {...(current.lineage || {})};
        for (const oldEntry of prior.entries) {
            if (!byTarget.has(oldEntry.target) && existsSync(join(outDir, oldEntry.target))) {
                byTarget.set(oldEntry.target, oldEntry);
                lineage[oldEntry.target] = prior.lineage?.[oldEntry.target] || {producer: PRODUCER, recipe: oldEntry.recipe};
            }
        }
        const mergedEntries = [...byTarget.values()].sort((a, b) => a.target.localeCompare(b.target));
        const sortedLineage = Object.fromEntries(Object.entries(lineage).sort(([a], [b]) => a.localeCompare(b)));
        writeFileSync(receiptPath, JSON.stringify({
            schema: 1,
            shard: SHARD,
            producer: PRODUCER,
            count: mergedEntries.length,
            lineage: sortedLineage,
            entries: mergedEntries,
        }, null, 2) + '\n');
        return {...res, count: mergedEntries.length};
    }
    return res;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const res = buildCoreWorkstations();
    console.log(`[${PRODUCER}] emitted ${res.count} outputs -> ${res.receiptPath}`);
}
