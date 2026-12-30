// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Bespoke raster & item-model expansion producer for shard "core-items"
// (173 missing textures/item/*.png + 45 missing models/item/*.json).
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {
    DYE_PALETTE,
    makeCanvas,
    mixRgb,
    shadeRgb,
    writeExpansionOutputs
} from './pixel-canvas.mjs';
import {loadConfig, repoRoot} from '../../scripts/config.mjs';

const SHARD_FILE = 'work/core-expansion-20261226/shard-2-items.json';

// Standard generated display transforms matching producers/blockbench/items/ingots/family.json
const GENERATED_DISPLAY = {
    gui: {rotation: [0, 0, 0], translation: [0, 0, 0], scale: [1, 1, 1]},
    ground: {rotation: [0, 0, 0], translation: [0, 2, 0], scale: [0.5, 0.5, 0.5]},
    fixed: {rotation: [0, 180, 0], translation: [0, 0, 0], scale: [1, 1, 1]},
    firstperson_righthand: {rotation: [0, -90, 25], translation: [1.13, 3.2, 1.13], scale: [0.68, 0.68, 0.68]},
    firstperson_lefthand: {rotation: [0, 90, -25], translation: [1.13, 3.2, 1.13], scale: [0.68, 0.68, 0.68]},
    thirdperson_righthand: {rotation: [0, 0, 0], translation: [0, 3, 1], scale: [0.55, 0.55, 0.55]},
    thirdperson_lefthand: {rotation: [0, 0, 0], translation: [0, 3, 1], scale: [0.55, 0.55, 0.55]}
};

// Standard handheld display transforms for melee/polearm tools (mace, handheld_mace)
const HANDHELD_DISPLAY = {
    gui: {rotation: [0, 0, 0], translation: [0, 0, 0], scale: [1, 1, 1]},
    ground: {rotation: [0, 0, 0], translation: [0, 2, 0], scale: [0.5, 0.5, 0.5]},
    fixed: {rotation: [0, 180, 0], translation: [0, 0, 0], scale: [1, 1, 1]},
    firstperson_righthand: {rotation: [0, -90, 25], translation: [1.13, 3.2, 1.13], scale: [0.68, 0.68, 0.68]},
    firstperson_lefthand: {rotation: [0, 90, -25], translation: [1.13, 3.2, 1.13], scale: [0.68, 0.68, 0.68]},
    thirdperson_righthand: {rotation: [0, -90, 55], translation: [0, 4.0, 0.5], scale: [0.85, 0.85, 0.85]},
    thirdperson_lefthand: {rotation: [0, 90, -55], translation: [0, 4.0, 0.5], scale: [0.85, 0.85, 0.85]}
};

function basenameOf(target, ext) {
    const file = target.split('/').pop() || '';
    return file.endsWith(ext) ? file.slice(0, -ext.length) : file;
}

function drawGrid(canvas, rows, palette, ox = 0, oy = 0) {
    for (let y = 0; y < rows.length; y++) {
        const row = rows[y];
        for (let x = 0; x < row.length; x++) {
            const ch = row[x];
            if (ch === '.' || ch === ' ') continue;
            const col = palette[ch];
            if (!col) continue;
            if (col.length === 4) {
                canvas.put(ox + x, oy + y, [col[0], col[1], col[2]], col[3]);
            } else {
                canvas.put(ox + x, oy + y, col, 255);
            }
        }
    }
}

function addSpriteOutline(canvas, outlineRgb) {
    const {width, height} = canvas;
    const edges = [];
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (canvas.get(x, y)[3] !== 0) continue;
            if (
                canvas.get(x - 1, y)[3] > 0 ||
                canvas.get(x + 1, y)[3] > 0 ||
                canvas.get(x, y - 1)[3] > 0 ||
                canvas.get(x, y + 1)[3] > 0
            ) {
                edges.push([x, y]);
            }
        }
    }
    for (const [x, y] of edges) {
        canvas.put(x, y, outlineRgb, 255);
    }
}

function rgbLuminance([r, g, b]) {
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function makeDyeRamp(dye) {
    const lum = rgbLuminance(dye);
    if (lum < 70) {
        return {
            hi: mixRgb(dye, [255, 255, 255], 0.28),
            top: mixRgb(dye, [255, 255, 255], 0.16),
            mid: mixRgb(dye, [255, 255, 255], 0.06),
            side: dye,
            dark: shadeRgb(dye, -14),
            out: [14, 15, 18]
        };
    }
    const floorRgb = ([r, g, b], floor = 16) => [
        Math.max(floor, r),
        Math.max(floor, g),
        Math.max(floor, b)
    ];
    return {
        hi: shadeRgb(dye, 44),
        top: shadeRgb(dye, 22),
        mid: dye,
        side: shadeRgb(dye, -24),
        dark: shadeRgb(dye, -44),
        out: floorRgb(shadeRgb(dye, -76), 16)
    };
}

// ---------------------------------------------------------------------------
// 1. Candles ("candle-item-sprite-v1")
// ---------------------------------------------------------------------------
function renderCandle(name) {
    const c = makeCanvas(16, 16);
    const colorName = name === 'candle' ? null : name.replace(/_candle$/, '');
    const baseRgb = colorName ? DYE_PALETTE[colorName] : [234, 214, 162];
    const ramp = makeDyeRamp(baseRgb);

    // Cylindrical wax candle (x=6..9, y=5..14)
    for (let y = 5; y <= 14; y++) {
        c.put(6, y, ramp.top);
        c.put(7, y, ramp.mid);
        c.put(8, y, ramp.side);
        c.put(9, y, ramp.dark);
    }
    // Top melted rim & drip highlight
    c.put(6, 5, ramp.hi);
    c.put(7, 5, ramp.top);
    c.put(8, 5, ramp.mid);
    c.put(9, 5, ramp.side);
    c.put(7, 6, ramp.hi);
    c.put(7, 7, ramp.hi);
    c.put(8, 6, ramp.top);
    c.put(6, 14, ramp.side);
    c.put(7, 14, ramp.side);
    c.put(8, 14, ramp.dark);
    c.put(9, 14, ramp.dark);

    // Dark outline around wax cylinder before adding delicate wick
    addSpriteOutline(c, ramp.out);

    // Dark 2px cotton wick (y=3..4)
    c.put(7, 4, [42, 36, 34]);
    c.put(7, 3, [68, 56, 48]);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 2. Clock 16..63 ("clock-extended-dial-v1")
// ---------------------------------------------------------------------------
const CLOCK_BEZEL_MASK = [
    '.....OOOOOO.....',
    '...OOHGGGGGOO...',
    '..OHGG....GGSO..',
    '..OGG......GGSO.',
    '.OHG........GSO.',
    '.OGG........GSO.',
    '.OGG........GSO.',
    '.OGG........GSO.',
    '.OSG........GSO.',
    '..OGG......GSO..',
    '..OSG......GSO..',
    '...OOSGGGGSOO...',
    '.....OOOOOO.....'
];

function renderClockFrame(suffix) {
    const c = makeCanvas(16, 16);
    const step = Number(suffix) / 64;
    const angle = step * 2 * Math.PI;
    const sx = Math.sin(angle);
    const sy = -Math.cos(angle);

    const cx = 7.5;
    const cy = 7.5;
    const daySky = [86, 168, 242];
    const dayBright = [118, 192, 250];
    const nightSky = [22, 30, 74];
    const nightDeep = [16, 22, 56];
    const sunCol = [254, 226, 68];
    const sunCore = [255, 248, 164];
    const moonCol = [226, 232, 248];

    const sunX = cx + sx * 2.55;
    const sunY = cy + sy * 2.55;
    const moonX = cx - sx * 2.55;
    const moonY = cy - sy * 2.55;

    // Fill inner dial disc
    for (let y = 3; y <= 12; y++) {
        for (let x = 3; x <= 12; x++) {
            const dx = x - cx;
            const dy = y - cy;
            if (dx * dx + dy * dy > 23) continue;
            const proj = dx * sx + dy * sy;
            const isDay = proj >= 0;
            let col = isDay ? (proj > 2.2 ? dayBright : daySky) : (proj < -2.2 ? nightDeep : nightSky);
            const dSun = Math.hypot(x - sunX, y - sunY);
            const dMoon = Math.hypot(x - moonX, y - moonY);
            if (dSun <= 0.65) col = sunCore;
            else if (dSun <= 1.15) col = sunCol;
            else if (dMoon <= 1.05) col = moonCol;
            c.put(x, y, col);
        }
    }

    // Center horizon notch / pivot
    c.put(7, 7, [168, 124, 28]);
    c.put(8, 8, [204, 158, 42]);

    // Gold watch bezel on top (centered at y=1..13)
    drawGrid(c, CLOCK_BEZEL_MASK, {
        O: [86, 58, 14],
        G: [236, 192, 54],
        H: [252, 232, 124],
        S: [168, 124, 28]
    }, 0, 1);

    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 3. Compass 16..31 & Recovery Compass 16..31 ("compass-extended-needle-v1")
// ---------------------------------------------------------------------------
function renderCompassFrame(name, suffix) {
    const c = makeCanvas(16, 16);
    const isRecovery = name.startsWith('recovery_compass');
    const step = Number(suffix) / 32;
    const angle = step * 2 * Math.PI;
    const nx = Math.sin(angle);
    const ny = -Math.cos(angle);

    const cx = 7.5;
    const cy = 7.5;

    if (!isRecovery) {
        // Solid circular dial face (r2 <= 25) and closed iron bezel ring (25 < r2 <= 38)
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const dx = x - cx;
                const dy = y - cy;
                const r2 = dx * dx + dy * dy;
                if (r2 <= 25) {
                    c.put(x, y, [38, 42, 48], 255);
                } else if (r2 <= 38) {
                    const bevel = dx + dy;
                    const col = bevel < -3.5
                        ? [232, 236, 244]
                        : (bevel > 3.5 ? [118, 124, 136] : [192, 198, 208]);
                    c.put(x, y, col, 255);
                }
            }
        }
        addSpriteOutline(c, [52, 56, 64]);

        // Straight subpixel-sampled line needle from center (7.5, 7.5) without kinked offsets
        const tx = Math.round(cx + nx * 3.8);
        const ty = Math.round(cy + ny * 3.8);
        const bx = Math.round(cx - nx * 3.2);
        const by = Math.round(cy - ny * 3.2);
        c.line(7.5, 7.5, bx, by, [224, 228, 236]);
        c.line(7.5, 7.5, tx, ty, [222, 48, 42]);
        c.put(tx, ty, [248, 96, 86]);
        c.put(7, 7, [188, 194, 204]);
        c.put(8, 7, [168, 174, 184]);
        return c.toPNG();
    }

    // Dial face (recovery_compass unchanged)
    const face = [18, 24, 34];
    c.disc(cx, cy, 4.4, face);

    // Draw tail & pointer smoothly with 1.5px thickness near hub
    const px = -ny;
    const py = nx;
    for (let t = -3.2; t <= 3.6; t += 0.35) {
        const bx = cx + nx * t;
        const by = cy + ny * t;
        const isFront = t >= 0;
        const col = isFront ? (t > 1.8 ? [150, 252, 252] : [64, 236, 236]) : [28, 124, 136];
        c.put(bx, by, col);
        if (Math.abs(t) < 1.6) {
            c.put(bx + px * 0.55, by + py * 0.55, col);
        }
    }
    // Center pivot
    c.put(7, 7, [202, 255, 255]);
    c.put(8, 7, [202, 255, 255]);

    // Bezel ring matching recovery_compass_00..15
    const bezelGrid = [
        '.....OOOOOO.....',
        '...OOHBBBBBOO...',
        '..OHBB....BBSO..',
        '..OBB......BBSO.',
        '.OHB........BSO.',
        '.OBB........BSO.',
        '.OBB........BSO.',
        '.OBB........BSO.',
        '.OSB........BSO.',
        '..OBB......BSO..',
        '..OSB......BSO..',
        '...OOSBBBBSOO...',
        '.....OOOOOO.....'
    ];
    const bezelPal = {O: [14, 18, 24], B: [42, 62, 74], H: [74, 108, 118], S: [26, 40, 50]};
    drawGrid(c, bezelGrid, bezelPal, 0, 1);

    for (const [x, y] of [[7, 2], [8, 2], [7, 13], [8, 13], [2, 7], [2, 8], [13, 7], [13, 8]]) {
        c.put(x, y, [74, 108, 118]);
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 4. Light Level Icons light_00..15 & light ("light-level-icon-v1")
// ---------------------------------------------------------------------------
const DIGIT_3X5 = {
    '0': ['111', '101', '101', '101', '111'],
    '1': ['010', '110', '010', '010', '111'],
    '2': ['111', '001', '111', '100', '111'],
    '3': ['111', '001', '111', '001', '111'],
    '4': ['101', '101', '111', '001', '001'],
    '5': ['111', '100', '111', '001', '111'],
    '6': ['111', '100', '111', '101', '111'],
    '7': ['111', '001', '010', '010', '010'],
    '8': ['111', '101', '111', '101', '111'],
    '9': ['111', '101', '111', '001', '111']
};

const DIGIT_1_NARROW = ['11', '01', '01', '01', '11'];

function stampDigit(c, glyph, ox, oy) {
    const h = glyph.length;
    const w = glyph[0].length;
    // Contrast backing
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (glyph[y][x] !== '1') continue;
            for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
                c.put(ox + x + dx, oy + y + dy, [20, 22, 30], 235);
            }
        }
    }
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (glyph[y][x] === '1') {
                c.put(ox + x, oy + y, [250, 252, 255], 255);
            }
        }
    }
}

function renderLightIcon(name) {
    const c = makeCanvas(16, 16);
    const hasNum = name !== 'light';
    const level = hasNum ? Number(name.split('_')[1]) : 15;
    const t = level / 15;

    // Bulb glow palette interpolating from dim filament (00) to golden-white (15)
    const rimCol = mixRgb([84, 92, 108], [244, 202, 74], t);
    const bodyCol = mixRgb([46, 52, 64], [250, 226, 118], t);
    const coreCol = mixRgb([124, 78, 38], [255, 252, 214], Math.pow(t, 0.75));
    const outlineCol = mixRgb([28, 32, 40], [126, 84, 22], t);
    const glassAlpha = Math.round(190 + 65 * t);

    // Glass globe
    const cx = 7.5;
    const cy = 6.0;
    for (let y = 2; y <= 10; y++) {
        for (let x = 3; x <= 12; x++) {
            const dx = x - cx;
            const dy = y - cy;
            const d2 = dx * dx + dy * dy;
            if (y <= 9 && d2 <= 18.5) {
                const col = d2 <= 5.5 ? coreCol : (d2 <= 12.0 ? bodyCol : rimCol);
                c.put(x, y, col, glassAlpha);
            } else if (y === 10 && x >= 5 && x <= 10) {
                c.put(x, y, rimCol, glassAlpha);
            }
        }
    }
    // Specular glass glint
    c.put(5, 4, [255, 255, 255], Math.round(150 + 100 * t));
    c.put(5, 5, [255, 255, 255], Math.round(110 + 90 * t));

    // Threaded screw base
    for (let x = 6; x <= 9; x++) {
        c.put(x, 11, [146, 152, 164], 255);
        c.put(x, 12, [104, 110, 122], 255);
        c.put(x, 13, [146, 152, 164], 255);
    }
    c.put(7, 14, [72, 76, 86], 255);
    c.put(8, 14, [72, 76, 86], 255);

    addSpriteOutline(c, outlineCol);

    // Subtle radiant rays outside the outlined bulb for brighter levels
    if (level >= 8) {
        const rayAlpha = Math.round(135 + 115 * ((level - 8) / 7));
        const rayCol = mixRgb([244, 194, 68], [255, 246, 164], (level - 8) / 7);
        for (const [x, y] of [[7, 0], [8, 0], [1, 5], [1, 6], [14, 5], [14, 6], [2, 2], [13, 2]]) {
            c.put(x, y, rayCol, rayAlpha);
        }
    }

    if (hasNum) {
        if (level < 10) {
            stampDigit(c, DIGIT_3X5[String(level)], 11, 10);
        } else {
            stampDigit(c, DIGIT_1_NARROW, 8, 10);
            stampDigit(c, DIGIT_3X5[String(level % 10)], 11, 10);
        }
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 5. GUI Empty Slot Silhouettes ("gui-empty-slot-silhouette-v1")
// ---------------------------------------------------------------------------
const SLOT_PALETTE = {
    D: [52, 56, 62],
    M: [76, 80, 88],
    L: [96, 100, 110]
};

const EMPTY_SLOT_GRIDS = {
    empty_armor_slot_helmet: [
        '................',
        '................',
        '................',
        '.....DDDDDD.....',
        '...DDMMMMMMLL...',
        '..DMMMMMMMMMML..',
        '..DMMMMMMMMMML..',
        '..DMMMDDDDMMML..',
        '..DMMDL..LDMML..',
        '..DMMDL..LDMML..',
        '..DLLL....LLLD..',
        '................',
        '................',
        '................',
        '................',
        '................'
    ],
    empty_armor_slot_chestplate: [
        '................',
        '................',
        '..DDDD....DDDD..',
        '.DMMMMD..DMMMML.',
        '.DMMMMMDDMMMMML.',
        '.DMMMMMMMMMMMML.',
        '.DMMLLMMMMLLMMl.'.replace('l', 'L'),
        '..LL.DMMMMD.LL..',
        '.....DMMMML.....',
        '.....DMMMML.....',
        '.....DMMMML.....',
        '.....DMMMML.....',
        '.....DLLLLL.....',
        '................',
        '................',
        '................'
    ],
    empty_armor_slot_leggings: [
        '................',
        '................',
        '...DDDDDDDDDD...',
        '...DMMMMMMMMML..',
        '...DMMMMMMMMML..',
        '...DMMMDDMMMML..',
        '...DMMDL.LDMML..',
        '...DMMDL.LDMML..',
        '...DMMDL.LDMML..',
        '...DMMDL.LDMML..',
        '...DMMDL.LDMML..',
        '...DMMDL.LDMML..',
        '...DLLL...LLLL..',
        '................',
        '................',
        '................'
    ],
    empty_armor_slot_boots: [
        '................',
        '................',
        '................',
        '................',
        '..DDDD....DDDD..',
        '..DMMML...DMMML.',
        '..DMMML...DMMML.',
        '..DMMML...DMMML.',
        '.DDMMMML.DMMMMLL',
        '.DMMMMML.DMMMMML',
        '.DLLLLLL.LLLLLL.',
        '................',
        '................',
        '................',
        '................',
        '................'
    ],
    empty_armor_slot_shield: [
        '................',
        '...DDDDDDDDDD...',
        '..DMMMMMMMMMML..',
        '..DMMDDDDDDMML..',
        '..DMMDMMMMDMML..',
        '..DMMDMMMMDMML..',
        '..DMMDMMMMDMML..',
        '..DMMDMMMMDMML..',
        '..DMMDMMMMDMML..',
        '..DMMLLLLLLMML..',
        '..DMMMMMMMMMML..',
        '...DMMMMMMMML...',
        '....DMMMMMML....',
        '.....DLLLLD.....',
        '................',
        '................'
    ],
    empty_slot_sword: [
        '................',
        '............DDD.',
        '...........DMMML',
        '..........DMMML.',
        '.........DMMML..',
        '........DMMML...',
        '.......DMMML....',
        '..DD..DMMML.....',
        '..DMMDMMML......',
        '...DMMMML.......',
        '..DMMMMD........',
        '.DMMLLMD........',
        '.DML..LD........',
        '.DL.............',
        '................',
        '................'
    ],
    empty_slot_pickaxe: [
        '................',
        '....DDDDDD......',
        '...DMMMMMMMD....',
        '..DDL....DMMMD..',
        '..........DMMMD.',
        '.........DMMMLML',
        '........DMMML.DL',
        '.......DMMML..DL',
        '......DMMML...DL',
        '.....DMMML......',
        '....DMMML.......',
        '...DMMML........',
        '..DMMML.........',
        '..DLLL..........',
        '................',
        '................'
    ],
    empty_slot_axe: [
        '................',
        '......DDDD......',
        '....DDMMMMDD....',
        '...DMMMMMMMML...',
        '...DMMMMMMMML...',
        '...DMMMMDMMML...',
        '....DLLDMMML....',
        '......DMMML.....',
        '.....DMMML......',
        '....DMMML.......',
        '...DMMML........',
        '..DMMML.........',
        '.DMMML..........',
        '.DLLL...........',
        '................',
        '................'
    ],
    empty_slot_shovel: [
        '................',
        '..........DDDD..',
        '.........DMMMML.',
        '........DMMMMML.',
        '........DMMMMML.',
        '........DMMMML..',
        '.......DMMMLD...',
        '......DMMML.....',
        '.....DMMML......',
        '....DMMML.......',
        '...DMMML........',
        '..DMMML.........',
        '.DMMML..........',
        '.DLLL...........',
        '................',
        '................'
    ],
    empty_slot_hoe: [
        '................',
        '.....DDDDDDD....',
        '...DDMMMMMMML...',
        '..DMMLLLLLMML...',
        '..........DML...',
        '.........DMMML..',
        '........DMMML...',
        '.......DMMML....',
        '......DMMML.....',
        '.....DMMML......',
        '....DMMML.......',
        '...DMMML........',
        '..DMMML.........',
        '..DLLL..........',
        '................',
        '................'
    ],
    empty_slot_ingot: [
        '................',
        '................',
        '................',
        '......DDDDDD....',
        '....DDMMMMMML...',
        '..DDMMMMMMMMML..',
        '.DMMMMMMMMMMMML.',
        '.DMMDDDDDMMMMML.',
        '.DMMMMMMMMMMML..',
        '..DMMMMMMMMML...',
        '...DLLLLLLLD....',
        '................',
        '................',
        '................',
        '................',
        '................'
    ],
    empty_slot_diamond: [
        '................',
        '................',
        '.....DDDDDD.....',
        '...DDMMMMMMLL...',
        '..DMMDDDDDDMML..',
        '..DMDMMMMMMMDL..',
        '..DMDMMMMMMMDL..',
        '..DMDMMMMMMMDL..',
        '..DMMLLLLLLMML..',
        '...DMMMMMMMML...',
        '....DMMMMMML....',
        '.....DLLLLD.....',
        '................',
        '................',
        '................',
        '................'
    ],
    empty_slot_emerald: [
        '................',
        '.....DDDDDD.....',
        '....DMMMMMML....',
        '...DMMDDDDMML...',
        '...DMDMMMMMDL...',
        '...DMDMMMMMDL...',
        '...DMDMMMMMDL...',
        '...DMDMMMMMDL...',
        '...DMDMMMMMDL...',
        '...DMLLLLLLML...',
        '....DMMMMMML....',
        '.....DLLLLD.....',
        '................',
        '................',
        '................',
        '................'
    ],
    empty_slot_lapis_lazuli: [
        '................',
        '................',
        '................',
        '.....DDDDD......',
        '...DDMMMMMML....',
        '..DMMMMMMMMML...',
        '..DMMMMMMMMMML..',
        '..DMMMMMMMMMML..',
        '...DMMMMMMMMML..',
        '....DMMMMMMML...',
        '.....DLLLLLL....',
        '................',
        '................',
        '................',
        '................',
        '................'
    ],
    empty_slot_quartz: [
        '................',
        '.......DDD......',
        '......DMMML.....',
        '.....DMMMMML....',
        '...DDDMMMMMML...',
        '..DMMMDMMMMML...',
        '..DMMMMMMMMMML..',
        '..DMMMMMMMMMML..',
        '...DMMMMMMMML...',
        '...DMMMMMMMML...',
        '....DLLLLLLD....',
        '................',
        '................',
        '................',
        '................',
        '................'
    ],
    empty_slot_amethyst_shard: [
        '................',
        '...........DDD..',
        '..........DMMDL.',
        '.........DMMMML.',
        '........DMMDMML.',
        '....DD..DMDDMML.',
        '...DMMD.DMDMML..',
        '...DMMLDMDMMML..',
        '..DDMMMMDDMML...',
        '..DMMMMDMMML....',
        '..DMMMDMMML.....',
        '..DMMMMMML......',
        '..DLLLLLL.......',
        '................',
        '................',
        '................'
    ],
    empty_slot_redstone_dust: [
        '................',
        '................',
        '................',
        '................',
        '......DDDD......',
        '....DDMMMML.....',
        '...DMMMMMMMDD...',
        '..DMMMMMMMMMML..',
        '..DMMMMMMMMMML..',
        '...DLLLLLLLLL...',
        '.....DD..DDD....',
        '................',
        '................',
        '................',
        '................',
        '................'
    ],
    empty_slot_smithing_template_armor_trim: [
        '................',
        '....DDDDDDDD....',
        '...DMMMMMMMML...',
        '..DMMDDDDDDMML..',
        '..DMDLLLLLLDML..',
        '..DMDLDDDDLDML..',
        '..DMDLD..DLDML..',
        '..DMDLD..DLDML..',
        '..DMDLDDDDLDML..',
        '..DMDMMMMMMDML..',
        '..DMMLLLLLLMML..',
        '...DMMMMMMMML...',
        '....DLLLLLLD....',
        '................',
        '................',
        '................'
    ],
    empty_slot_smithing_template_netherite_upgrade: [
        '................',
        '....DDDDDDDD....',
        '...DMMMMMMMML...',
        '..DMMDDDDDDMML..',
        '..DMDMMLLMMDML..',
        '..DMDML..LMDML..',
        '..DMDL....LDML..',
        '..DMDMMLLMMDML..',
        '..DMDMMLLMMDML..',
        '..DMDMMMMMMDML..',
        '..DMMLLLLLLMML..',
        '...DMMMMMMMML...',
        '....DLLLLLLD....',
        '................',
        '................',
        '................'
    ]
};

function renderEmptySlot(name) {
    const c = makeCanvas(16, 16);
    drawGrid(c, EMPTY_SLOT_GRIDS[name], SLOT_PALETTE);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 6. Distinct Bespoke Item Icons ("core-item-sprite-v1")
// ---------------------------------------------------------------------------
const BESPOKE_GRIDS = {
    bamboo: {
        grid: [
            '................',
            '......OHHO......',
            '.....OHGGGO.....',
            '..OO.OHGGGO.OO..',
            '.OHGGOOGGGOOGHO.',
            '..OOHGGSSGGHOO..',
            '.....ODDDDO.....',
            '.....OHGGGO.....',
            '.....OHGGSO.....',
            '.....ODDDDO.....',
            '..OO.OHGGSO.OO..',
            '.OHGGOHGGSOOGSO.',
            '..OO.ODDDDO.OO..',
            '.....OHGGSO.....',
            '.....OSSSSO.....',
            '......OOOO......'
        ],
        palette: {
            O: [34, 62, 18],
            H: [164, 218, 72],
            G: [118, 178, 42],
            S: [78, 128, 28],
            D: [58, 96, 24]
        }
    },
    barrier: {
        grid: [
            '................',
            '....OOOOOOOO....',
            '..OOHRRRRRRROO..',
            '.OHRRROOOORRRSO.',
            '.ORRRO....ORRRSO',
            'OHRRROO...ORRRSO',
            'ORRRORRO...ORRSO',
            'ORRROORRO..ORRSO',
            'ORRRO.ORRO.ORRSO',
            'ORRRO..ORROORRSO',
            'ORRRSO..OORRRRSO',
            '.ORRSO...ORRRSO.',
            '.OSSSSOOOSSSSSO.',
            '..OOSSSSSSSSOO..',
            '....OOOOOOOO....',
            '................'
        ],
        palette: {
            O: [118, 14, 14],
            R: [224, 34, 34],
            H: [252, 92, 82],
            S: [172, 22, 22]
        }
    },
    bell: {
        grid: [
            '................',
            '..OOOOOOOOOOOO..',
            '.OWWWWWWWWWWWWO.',
            '.OSSSSSSSSSSSSO.',
            '..OOOHGGGGGOOO..',
            '....OHGGGGGO....',
            '...OHGGGGGGSO...',
            '...OGGGGGGGSO...',
            '...OGGGGGGGSO...',
            '..OHGGGGGGGGSO..',
            '..OGGGGGGGGGSO..',
            '..OSSSSSSSSSSO..',
            '......OCCO......',
            '......OCCO......',
            '.......OO.......',
            '................'
        ],
        palette: {
            O: [54, 40, 14],
            W: [148, 108, 62],
            S: [112, 82, 26],
            G: [242, 198, 54],
            H: [255, 238, 134],
            C: [176, 136, 44]
        }
    },
    brewing_stand: {
        grid: [
            '................',
            '......OOOO......',
            '.....OHBBBO.....',
            '......OBBO......',
            '......OBBO......',
            '...OO.OBBO.OO...',
            '..OIIOOBBOOIIO..',
            '.OI..OOBBOO..IO.',
            '.OI..OOBBOO..IO.',
            '.OO..OOBBOO..OO.',
            '......OBBO......',
            '...OO.OBBO.OO...',
            '..OCCOOBBOOCCO..',
            '.OCCCCCCCCCCCCO.',
            '.OSSSSSSSSSSSSO.',
            '..OOOOOOOOOOOO..'
        ],
        palette: {
            O: [38, 28, 24],
            B: [246, 184, 44],
            H: [255, 234, 128],
            I: [134, 140, 152],
            C: [118, 122, 132],
            S: [78, 82, 90]
        }
    },
    broken_elytra: {
        grid: [
            '................',
            '...OOO....OOO...',
            '..OHGGO..OGGHO..',
            '.OHGGGGOOGGGGHO.',
            '.OGGGGSOOSGGGGO.',
            '.OGGGSO..OSGGGO.',
            '.OGGS.O..O.SGGO.',
            '.OGGSO....OSGGO.',
            '.OGGSO....OSGGO.',
            '.OSSO......OSSO.',
            '.OG.O......O.GO.',
            '..OO........OO..',
            '...O........O...',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [26, 28, 36],
            H: [164, 168, 182],
            G: [118, 122, 136],
            S: [78, 82, 94]
        }
    },
    cake: {
        grid: [
            '................',
            '................',
            '................',
            '.....OOOOOO.....',
            '...OOWRRRRWOO...',
            '..OWWWWRWWWWWO..',
            '.OWWRWWWWWRWWWO.',
            '.OWWWWWWWWWWWWO.',
            '.OWWWCWWWWCWWWO.',
            '.OCCCWCCCCWCCCO.',
            '.OCCCCCCCCCCCCO.',
            '.OCSSSSSSSSSSCO.',
            '..OCCCCCCCCCCO..',
            '...OOOOOOOOOO...',
            '................',
            '................'
        ],
        palette: {
            O: [72, 42, 22],
            W: [246, 244, 238],
            R: [212, 38, 42],
            C: [204, 142, 74],
            S: [158, 102, 48]
        }
    },
    cauldron: {
        grid: [
            '................',
            '................',
            '..OOOOOOOOOOOO..',
            '.OIIIIIIIIIIIIO.',
            '.OISSSSSSSSSSIO.',
            '..OIIIIIIIIIIO..',
            '..OIIDDDDDDIIO..',
            '..OIIIIIIIIIIO..',
            '..OIIIIIIIIIIO..',
            '..OIIISSSSIIIO..',
            '...OIIIIIIIIO...',
            '...OIIS..SIIO...',
            '...OIIO..OIIO...',
            '...OOO....OOO...',
            '................',
            '................'
        ],
        palette: {
            O: [20, 22, 26],
            I: [68, 72, 82],
            S: [46, 50, 58],
            D: [28, 30, 36]
        }
    },
    chain: {
        grid: [
            '................',
            '......OOOO......',
            '.....OHIIHO.....',
            '.....OI..IO.....',
            '.....OI..IO.....',
            '......OIIO......',
            '.....OHIIHO.....',
            '.....OI..IO.....',
            '.....OI..IO.....',
            '......OIIO......',
            '.....OHIIHO.....',
            '.....OI..IO.....',
            '.....OI..IO.....',
            '.....OSSSSO.....',
            '......OOOO......',
            '................'
        ],
        palette: {
            O: [22, 26, 32],
            H: [118, 128, 142],
            I: [72, 78, 90],
            S: [48, 52, 62]
        }
    },
    comparator: {
        grid: [
            '................',
            '................',
            '....OO....OO....',
            '...ORRO..ORRO...',
            '...OYYO..OYYO...',
            '....OO....OO....',
            '...OWWO..OWWO...',
            '..OSSSSSSSSSSO..',
            '.OSSSSSSSSSSSSO.',
            '.OSSRRSSSSRRSSO.',
            '.OSSSSSRRSSSSSO.',
            '.OSSSSRYYRSSSSO.',
            '.OSSSSSOOSSSSSO.',
            '.ODDDDDDDDDDDDO.',
            '..OOOOOOOOOOOO..',
            '................'
        ],
        palette: {
            O: [38, 38, 44],
            R: [224, 42, 36],
            Y: [252, 168, 124],
            W: [122, 84, 54],
            S: [158, 160, 166],
            D: [108, 110, 116]
        }
    },
    repeater: {
        grid: [
            '................',
            '................',
            '.......OO.......',
            '......ORRO......',
            '......OYYO......',
            '.......OO.......',
            '......OWWO......',
            '..OSSSSSSSSSSO..',
            '.OSSSSRRSSSSSSO.',
            '.OSSSSRYYRSSSSO.',
            '.OSSSSSRRSSSSSO.',
            '.OSSSSSRRSSSSSO.',
            '.OSSSSSRRSSSSSO.',
            '.ODDDDDDDDDDDDO.',
            '..OOOOOOOOOOOO..',
            '................'
        ],
        palette: {
            O: [38, 38, 44],
            R: [224, 42, 36],
            Y: [252, 168, 124],
            W: [122, 84, 54],
            S: [158, 160, 166],
            D: [108, 110, 116]
        }
    },
    flower_pot: {
        grid: [
            '................',
            '................',
            '................',
            '................',
            '...OOOOOOOOOO...',
            '..OHTTTTTTTTTO..',
            '..OTDDDDDDDDTO..',
            '..OSSSSSSSSSSO..',
            '...OTTTTTTTTO...',
            '...OTTTTTTTSO...',
            '....OTTTTTTO....',
            '....OTTTTTSO....',
            '....OSSSSSSO....',
            '.....OOOOOO.....',
            '................',
            '................'
        ],
        palette: {
            O: [64, 30, 18],
            H: [218, 134, 96],
            T: [186, 102, 68],
            S: [134, 68, 42],
            D: [72, 46, 30]
        }
    },
    goat_horn: {
        grid: [
            '................',
            '..........OOOO..',
            '.........OHPPPO.',
            '........OHPPPO..',
            '.......OHPPPO...',
            '......OCCCCO....',
            '.....OCGCCCGO...',
            '....OCGCCCCGO...',
            '...OCGCCCCSO....',
            '..OCGCCCCSO.....',
            '..OGCCCCSO......',
            '..OCCCCSO.......',
            '..OCCSSO........',
            '...OOOO.........',
            '................',
            '................'
        ],
        palette: {
            O: [24, 24, 28],
            P: [218, 208, 186],
            H: [242, 236, 218],
            C: [96, 92, 88],
            G: [134, 128, 120],
            S: [58, 56, 54]
        }
    },
    hopper: {
        grid: [
            '................',
            '................',
            '.OOOOOOOOOOOOOO.',
            '.OIIIIIIIIIIIIO.',
            '.OIDDDDDDDDDDIO.',
            '.OIIIIIIIIIIIIO.',
            '..OIISSSSSSIIO..',
            '...OIIIIIIIIO...',
            '....OIIISSIO....',
            '.....OIIIIO.....',
            '.....OIIISO.....',
            '......OIIO......',
            '......OISO......',
            '.......OO.......',
            '................',
            '................'
        ],
        palette: {
            O: [22, 24, 28],
            I: [86, 90, 98],
            S: [58, 62, 70],
            D: [34, 36, 42]
        }
    },
    kelp: {
        grid: [
            '................',
            '.......OO.......',
            '......OHGO......',
            '.....OHGGO......',
            '......OGGSO.....',
            '......OGGGO.....',
            '.....OHGGO......',
            '....OHGGO.......',
            '.....OGGSO......',
            '......OGGGO.....',
            '.....OHGGO......',
            '.....OGGSO......',
            '......OGGGO.....',
            '.....OHGGO......',
            '......OSSO......',
            '.......OO.......'
        ],
        palette: {
            O: [24, 52, 20],
            H: [104, 174, 72],
            G: [66, 124, 48],
            S: [44, 86, 34]
        }
    },
    mangrove_propagule: {
        grid: [
            '................',
            '.......OO.......',
            '......OWWO......',
            '......OWWO......',
            '.....OHGGHO.....',
            '....OHGGGGGO....',
            '....OGGGGGSO....',
            '.....OGGGSO.....',
            '.....OHGGO......',
            '.....OGGSO......',
            '......OGGO......',
            '......OGSO......',
            '.......OGO......',
            '.......OSO......',
            '........O.......',
            '................'
        ],
        palette: {
            O: [28, 48, 20],
            W: [122, 74, 44],
            H: [138, 198, 68],
            G: [94, 152, 46],
            S: [58, 102, 32]
        }
    },
    nether_wart: {
        grid: [
            '................',
            '................',
            '......OOO.......',
            '.....OHRRO......',
            '..OO.ORRRO..OO..',
            '.OHROORRSO.OHRO.',
            '.ORRROORRO.ORRO.',
            '.ORRSORRSOORSSO.',
            '..ORRORRRRORRO..',
            '..OSSOORROOSSO..',
            '...ORRRRRRRRO...',
            '...ORRRRRRRSO...',
            '....OSSSSSSO....',
            '.....OOOOOO.....',
            '................',
            '................'
        ],
        palette: {
            O: [54, 12, 16],
            H: [228, 72, 68],
            R: [176, 32, 38],
            S: [118, 20, 26]
        }
    },
    pink_petals: {
        grid: [
            '................',
            '................',
            '...OOO..........',
            '..OHPPO...OOO...',
            '..OPYPO..OHPPO..',
            '...OPPO..OPYPO..',
            '....OO....OPPO..',
            '..OOO......OO...',
            '.OHPPO..OOO.....',
            '.OPYPO.OHPPO....',
            '..OPPO.OPYPO....',
            '...OO...OPPO....',
            '.....OO..OO.....',
            '....OGGO........',
            '.....OO.........',
            '................'
        ],
        palette: {
            O: [138, 62, 94],
            H: [255, 222, 236],
            P: [244, 156, 192],
            Y: [248, 206, 78],
            G: [96, 164, 68]
        }
    },
    pitcher_plant: {
        grid: [
            '................',
            '....OOOOOOOO....',
            '..OOVVVVVVVVOO..',
            '.OVVHCCCCCCCVVO.',
            '.OVCCCCCCCCCCVO.',
            '..OVCCCCCCCCVO..',
            '...OVVCCCCVVO...',
            '....OVCCCCVO....',
            '....OGGGGGGO....',
            '...OGHGGGGSSO...',
            '...OGGGGGGGSO...',
            '....OGGGGGSO....',
            '.....OSSSSO.....',
            '......OOOO......',
            '................',
            '................'
        ],
        palette: {
            O: [34, 42, 62],
            V: [122, 74, 178],
            C: [62, 184, 196],
            H: [138, 232, 240],
            G: [132, 172, 62],
            S: [86, 118, 42]
        }
    },
    pointed_dripstone: {
        grid: [
            '................',
            '....OOOOOOOO....',
            '...OHTTTTTTSO...',
            '...OHTTTTTTSO...',
            '....OTTTTTTO....',
            '....OHTTTTSO....',
            '.....OTTTTO.....',
            '.....OHTTSO.....',
            '......OTTO......',
            '......OTSO......',
            '......OTSO......',
            '.......OO.......',
            '.......OO.......',
            '........O.......',
            '................',
            '................'
        ],
        palette: {
            O: [64, 52, 44],
            H: [182, 154, 128],
            T: [148, 122, 98],
            S: [108, 86, 68]
        }
    },
    sea_pickle: {
        grid: [
            '................',
            '................',
            '......OOOO......',
            '.....OCCCCO.....',
            '.....OCCCCO.....',
            '....OOGGGGOO....',
            '....OHGGGGGO....',
            '....OGGSDGGSO...',
            '....OGGGGGGGSO..',
            '....OGDSGGGSO...',
            '....OHGGGGGGSO..',
            '....OGGGGDSGSO..',
            '....OGGGGGGGSO..',
            '.....OSSSSSSO...',
            '......OOOOOO....',
            '................'
        ],
        palette: {
            O: [32, 54, 24],
            C: [212, 246, 174],
            H: [134, 176, 86],
            G: [94, 134, 58],
            S: [66, 98, 42],
            D: [48, 74, 32]
        }
    },
    seagrass: {
        grid: [
            '................',
            '.......OO.......',
            '..OO..OHGO......',
            '.OHGO..OGGO..OO.',
            '..OGGOOHGGO.OHGO',
            '..OGGSOOGGO.OGGO',
            '...OGGOOGGOOHGGO',
            '...OGSOOGGSOOGGO',
            '....OGOHGGGOOGSO',
            '....OGOGGGSOOGGO',
            '....OGOGGGO.OGSO',
            '....OGOGGSO.OGGO',
            '....OSSSSSSOSSO.',
            '.....OOOOOOOOO..',
            '................',
            '................'
        ],
        palette: {
            O: [22, 58, 28],
            H: [102, 198, 92],
            G: [62, 154, 68],
            S: [42, 108, 48]
        }
    },
    sniffer_egg: {
        grid: [
            '................',
            '................',
            '.....OOOOOO.....',
            '....OOGGGGRO....',
            '...OHGGRRRRSO...',
            '...OHRRRRRKSO...',
            '...ORRRRRKKSO...',
            '...ORRRRKRRSO...',
            '...ORRGGKRRSO...',
            '...ORGGGGGGSO...',
            '...OKRGGGGRSO...',
            '...ORRRRRRRSO...',
            '....ORRRRRSO....',
            '....OSSSSSSO....',
            '.....OOOOOO.....',
            '................'
        ],
        palette: {
            O: [54, 18, 18],
            H: [188, 74, 66],
            R: [156, 52, 46],
            S: [108, 34, 30],
            G: [96, 146, 62],
            K: [68, 22, 22]
        }
    },
    spawn_egg: {
        grid: [
            '................',
            '................',
            '......OOOO......',
            '......OHHO......',
            '.....OHBBBO.....',
            '.....OHBBSO.....',
            '....OHBBBBSO....',
            '....OHBBBBSO....',
            '...OHBBBBBBSO...',
            '...OBBBBBBSSO...',
            '...OBBBBBBSSO...',
            '...OBBBBBSSSO...',
            '....OBBBBSSO....',
            '....OOSSSSOO....',
            '......OOOO......',
            '................'
        ],
        palette: {
            O: [112, 112, 112],
            H: [242, 242, 242],
            B: [216, 216, 216],
            S: [184, 184, 184]
        }
    },
    spawn_egg_overlay: {
        grid: [
            '................',
            '................',
            '.......HH.......',
            '....HH.BB..SS...',
            '...HBB....BSS...',
            '..HBB..HH.......',
            '..BB..HBB...SS..',
            '......BBS..BSS..',
            '..HH........S...',
            '.HBB...HH.......',
            '..BB..HBB..SS...',
            '......BBS..SS...',
            '....SS..........',
            '................',
            '................',
            '................'
        ],
        palette: {
            H: [228, 228, 228],
            B: [208, 208, 208],
            S: [176, 176, 176]
        }
    },
    spyglass_model: {
        grid: [
            '................',
            '..........OOOO..',
            '.........OGPPPO.',
            '........OGPPPPPO',
            '.......OGGGPPPO.',
            '......OCCCCGGO..',
            '.....OCCCCCCCO..',
            '....OCCCCCCO....',
            '...OGGCCCCO.....',
            '..OCCCCGGO......',
            '.OCCCCCCO.......',
            '.OCCCCCO........',
            'OCCCCO..........',
            'OSSO............',
            '.OO.............',
            '................'
        ],
        palette: {
            O: [48, 26, 14],
            C: [198, 108, 64],
            G: [238, 194, 58],
            P: [164, 92, 226],
            S: [124, 64, 36]
        }
    },
    structure_void: {
        grid: [
            '................',
            '................',
            '................',
            '...PPPP..PPPP...',
            '...P..PPPP..P...',
            '...P.CCCCCC.P...',
            '....PCWWWWCP....',
            '....PCWCCWCP....',
            '....PCWCCWCP....',
            '....PCWWWWCP....',
            '...P.CCCCCC.P...',
            '...P..PPPP..P...',
            '...PPPP..PPPP...',
            '................',
            '................',
            '................'
        ],
        palette: {
            P: [236, 112, 188, 210],
            C: [86, 218, 224, 220],
            W: [236, 250, 255, 235]
        }
    },
    sugar_cane: {
        grid: [
            '................',
            '......OO....OO..',
            '..OO.OHGO..OHGO.',
            '.OHGOOGGO..OGGO.',
            '.OGGOODDO..ODDO.',
            '.ODDOOHGO..OHGO.',
            '.OHGOOGGSO.OGGSO',
            '.OGGOODDO..ODDO.',
            '.ODDOOHGO..OHGO.',
            '.OHGOOGGSO.OGGSO',
            '.OGGOODDO..ODDO.',
            '.ODDOOHGO..OHGO.',
            '.OHGOOSSO..OSSO.',
            '.OSSO.OO....OO..',
            '..OO............',
            '................'
        ],
        palette: {
            O: [38, 72, 22],
            H: [172, 228, 96],
            G: [132, 196, 68],
            S: [96, 152, 46],
            D: [74, 122, 34]
        }
    },
    turtle_egg: {
        grid: [
            '................',
            '................',
            '.........OOOO...',
            '........OHCCCO..',
            '.......OHCTCCC..',
            '....OOOOCCCCTCO.',
            '...OHCCCOCCCSCO.',
            '..OHCTCCOSSSSSO.',
            '..OCCCCCOCCSSCO.',
            '..OCCCTCOSSSSSO.',
            '..OCCCCCO.OOOO..',
            '..OCSSSSO.......',
            '...OOOOO........',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [82, 86, 74],
            H: [248, 244, 226],
            C: [232, 224, 198],
            S: [192, 186, 162],
            T: [94, 162, 144]
        }
    },
    warped_door: {
        grid: [
            '................',
            '...OOOOOOOOOO...',
            '..OHWWWWWWWWWO..',
            '..OWDDDDDDDDWO..',
            '..OWDWWDDWWDWO..',
            '..OWDWWDDWWDWO..',
            '..OWDDDDDDDDWO..',
            '..OWWWWWWWWWWO..',
            '..OWDDDDDDDDWO..',
            '..OWDWWDDWWGYO..',
            '..OWDWWDDWWDWO..',
            '..OWDWWDDWWDWO..',
            '..OWDDDDDDDDWO..',
            '..OSSSSSSSSSSO..',
            '...OOOOOOOOOO...',
            '................'
        ],
        palette: {
            O: [14, 48, 48],
            H: [72, 196, 182],
            W: [36, 148, 142],
            D: [22, 98, 96],
            S: [18, 76, 74],
            G: [228, 182, 62],
            Y: [176, 134, 38]
        }
    },
    warped_fungus_on_a_stick: {
        grid: [
            '................',
            '...........OOO..',
            '..........OHWWO.',
            '.........OHWWOO.',
            '........OHWWO.L.',
            '.......OHWWO..L.',
            '......OHWWO...L.',
            '.....OHWWO....L.',
            '....OHWWO...OOOO',
            '...OHWWO...OCCCO',
            '..OHWWO...OCGOGC',
            '.OHWWO....OCCCCO',
            '.OWWO......OSSO.',
            '..OO.......OSSO.',
            '............OO..',
            '................'
        ],
        palette: {
            O: [44, 28, 16],
            H: [164, 114, 64],
            W: [122, 78, 40],
            L: [186, 192, 202],
            C: [32, 168, 162],
            G: [236, 136, 42],
            S: [192, 178, 148]
        }
    },
    weathered_copper_door: {
        grid: [
            '................',
            '...OOOOOOOOOO...',
            '..OHGGGGGGGGGO..',
            '..OGOOOGGOOOGO..',
            '..OGOOOGGOOOGO..',
            '..OGGGGGGGGGGO..',
            '..OGOOOGGOOOGO..',
            '..OGOOOGGOOOGO..',
            '..OGGGGGGGGGGO..',
            '..OGCCCCCCCCGO..',
            '..OGCDGGGGDCGO..',
            '..OGCDGGGGDCGO..',
            '..OGCCCCCCCCGO..',
            '..OSSSSSSSSSSO..',
            '...OOOOOOOOOO...',
            '................'
        ],
        palette: {
            O: [36, 56, 46],
            H: [132, 186, 148],
            G: [98, 152, 122],
            C: [142, 108, 82],
            D: [74, 114, 92],
            S: [64, 96, 78]
        }
    },
    wheat: {
        grid: [
            '................',
            '......OO...OO...',
            '....OOGGO.OGGO..',
            '...OHGGGOOGGHO..',
            '...OGGGSOOGGSO..',
            '....OOGGOOGGO...',
            '....OHGGGGGGO...',
            '....OGGGGGGGSO..',
            '.....OGGGGGSO...',
            '.....OBBBBBBO...',
            '.....OGGGGGSO...',
            '....OHGGGGGGSO..',
            '....OSSSSSSSSO..',
            '.....OOOOOOOO...',
            '................',
            '................'
        ],
        palette: {
            O: [82, 58, 18],
            H: [248, 224, 108],
            G: [222, 184, 64],
            S: [176, 134, 38],
            B: [118, 72, 34]
        }
    }
};

function renderFlameWisp(isSoul) {
    const c = makeCanvas(16, 16);
    const grid = [
        '................',
        '.......OO.......',
        '......OFFO......',
        '.....OFHHFO.....',
        '.....OFHHFO.....',
        '....OFFCCFFO....',
        '...OFFCCCCFFO...',
        '...OFCCCCCCFO...',
        '..OFFCCCCCCFFO..',
        '..OFCCWWWWCCFO..',
        '..OFCCWWWWCCFO..',
        '...OFCWWWWCFO...',
        '...OFFCCCCFFO...',
        '....OOFFFFOO....',
        '......OOOO......',
        '................'
    ];
    const pal = isSoul
        ? {
            O: [18, 66, 78],
            F: [42, 178, 198],
            H: [118, 244, 248],
            C: [92, 232, 242],
            W: [216, 255, 255]
        }
        : {
            O: [96, 28, 12],
            F: [224, 78, 22],
            H: [252, 172, 48],
            C: [252, 198, 62],
            W: [255, 248, 182]
        };
    drawGrid(c, grid, pal);
    return c.toPNG();
}

function renderCampfire(isSoul) {
    const c = makeCanvas(16, 16);
    const grid = [
        '................',
        '.......OO.......',
        '......OFFO......',
        '.....OFCCFO.....',
        '....OFFCCFFO....',
        '....OFCCCCFO....',
        '...OFFCWWCFFO...',
        '...OFCWWWWCFO...',
        '..OLLCWWWWCLLO..',
        '.OLBBBFCCFBBLSO.',
        '.OBBBBBLLBBBBSO.',
        '..OOBBBBBBBSOO..',
        '.OLBBBBBBBBBSLO.',
        '.OSSSSSSSSSSSSO.',
        '..OOOOOOOOOOOO..',
        '................'
    ];
    const pal = isSoul
        ? {
            O: [38, 24, 16],
            B: [108, 68, 38],
            L: [142, 94, 54],
            S: [68, 42, 24],
            F: [42, 176, 196],
            C: [88, 236, 242],
            W: [208, 255, 255]
        }
        : {
            O: [48, 24, 14],
            B: [108, 68, 38],
            L: [142, 94, 54],
            S: [68, 42, 24],
            F: [226, 82, 24],
            C: [252, 182, 46],
            W: [255, 244, 164]
        };
    drawGrid(c, grid, pal);
    return c.toPNG();
}

function renderLantern(isSoul) {
    const c = makeCanvas(16, 16);
    const grid = [
        '................',
        '......OOOO......',
        '.....OIIIIO.....',
        '......OIIO......',
        '....OOOOOOOO....',
        '...OIIIIIIIIO...',
        '...OICCCCCCIO...',
        '...OICWWWWCIO...',
        '...OICWWWWCIO...',
        '...OICWWWWCIO...',
        '...OICWWWWCIO...',
        '...OICCCCCCIO...',
        '...OIIIIIIIIO...',
        '....OSSSSSSO....',
        '.....OOOOOO.....',
        '................'
    ];
    const pal = isSoul
        ? {
            O: [18, 22, 28],
            I: [64, 72, 84],
            S: [42, 48, 56],
            C: [56, 214, 224],
            W: [188, 252, 255]
        }
        : {
            O: [22, 24, 30],
            I: [68, 72, 82],
            S: [44, 48, 56],
            C: [246, 176, 48],
            W: [255, 242, 162]
        };
    drawGrid(c, grid, pal);
    return c.toPNG();
}

function renderMace(emissiveOnly) {
    const c = makeCanvas(16, 16);
    const grid = [
        '................',
        '........OOOOOO..',
        '.......OMMHHMMO.',
        '......OMCCEECCMO',
        '......OMEGGGGEMO',
        '......OMEGGGGEMO',
        '......OMCCEECCMO',
        '.....OOMMMHHMMO.',
        '....OBWO.OOOOO..',
        '...OBWBO........',
        '..OBWBO.........',
        '.OBWBO..........',
        '.OBBO...........',
        '..OO............',
        '................',
        '................'
    ];
    const pal = emissiveOnly
        ? {
            E: [128, 252, 255],
            G: [224, 255, 255],
            C: [62, 208, 226]
        }
        : {
            O: [22, 26, 34],
            M: [72, 78, 92],
            H: [128, 136, 152],
            C: [44, 158, 176],
            E: [98, 238, 246],
            G: [188, 252, 255],
            B: [138, 174, 188],
            W: [216, 238, 246]
        };
    drawGrid(c, grid, pal);
    return c.toPNG();
}

function renderBespokeItem(name) {
    if (name === 'campfire') return renderCampfire(false);
    if (name === 'soul_campfire') return renderCampfire(true);
    if (name === 'flame_in_hand') return renderFlameWisp(false);
    if (name === 'soul_flame_in_hand') return renderFlameWisp(true);
    if (name === 'lantern') return renderLantern(false);
    if (name === 'soul_lantern') return renderLantern(true);
    if (name === 'mace') return renderMace(false);
    if (name === 'mace_e') return renderMace(true);

    const spec = BESPOKE_GRIDS[name];
    if (!spec) {
        throw new Error(`No bespoke renderer defined for item texture '${name}'`);
    }
    const c = makeCanvas(16, 16);
    drawGrid(c, spec.grid, spec.palette);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 7. Item Model Builder ("core-item-model-v1")
// ---------------------------------------------------------------------------
function resolveItemModel(name, {outDir, generatedItemTextures}) {
    if (name === 'mace' || name === 'handheld_mace') {
        return {
            parent: 'minecraft:builtin/generated',
            textures: {layer0: 'minecraft:item/mace'},
            display: HANDHELD_DISPLAY
        };
    }

    if (name === 'spyglass_in_hand') {
        const parentRel = 'assets/minecraft/models/item/spyglass.json';
        if (!existsSync(join(outDir, parentRel))) {
            throw new Error(`Missing parent model for spyglass_in_hand: ${parentRel}`);
        }
        return {parent: 'minecraft:item/spyglass'};
    }

    // Waxed copper doors share item sprites with their unwaxed copper door variants
    if (/^waxed_.*copper_door$/.test(name)) {
        const unwaxed = name.replace(/^waxed_/, '');
        const itemTexRel = `assets/minecraft/textures/item/${unwaxed}.png`;
        if (generatedItemTextures.has(unwaxed) || existsSync(join(outDir, itemTexRel))) {
            return {
                parent: 'minecraft:builtin/generated',
                textures: {layer0: `minecraft:item/${unwaxed}`},
                display: GENERATED_DISPLAY
            };
        }
    }

    // Prefer dedicated item texture if present in outDir or generated in this shard
    const itemTexRel = `assets/minecraft/textures/item/${name}.png`;
    if (generatedItemTextures.has(name) || existsSync(join(outDir, itemTexRel))) {
        return {
            parent: 'minecraft:builtin/generated',
            textures: {layer0: `minecraft:item/${name}`},
            display: GENERATED_DISPLAY
        };
    }

    // Flat block-texture-backed items (stained glass panes, torches, coral fans, torchflower, etc.)
    if (name.endsWith('_stained_glass_pane')) {
        const baseGlass = name.replace(/_pane$/, '');
        if (existsSync(join(outDir, `assets/minecraft/textures/block/${baseGlass}.png`))) {
            return {
                parent: 'minecraft:builtin/generated',
                textures: {layer0: `minecraft:block/${baseGlass}`},
                display: GENERATED_DISPLAY
            };
        }
    }

    const flatBlockFallbackNames = new Set([
        'redstone_torch',
        'soul_torch',
        'torchflower',
        'tube_coral_fan',
        'tall_grass',
        'warped_fungus',
        'warped_roots'
    ]);
    if (flatBlockFallbackNames.has(name)) {
        const blockTex = existsSync(join(outDir, `assets/minecraft/textures/block/${name}.png`))
            ? name
            : (existsSync(join(outDir, `assets/minecraft/textures/block/${name}_top.png`)) ? `${name}_top` : null);
        if (blockTex) {
            return {
                parent: 'minecraft:builtin/generated',
                textures: {layer0: `minecraft:block/${blockTex}`},
                display: GENERATED_DISPLAY
            };
        }
    }

    // 3D block-derived items (slabs, stairs, trapdoors, carpets)
    const blockModelRel = `assets/minecraft/models/block/${name}.json`;
    if (existsSync(join(outDir, blockModelRel))) {
        return {parent: `minecraft:block/${name}`};
    }

    throw new Error(`Unable to resolve model parent or texture for item '${name}'`);
}

// ---------------------------------------------------------------------------
// 8. Main Shard Builder
// ---------------------------------------------------------------------------
export function buildCoreItemsExpansion({outDir = loadConfig().outDir} = {}) {
    const shard = JSON.parse(readFileSync(join(repoRoot, SHARD_FILE), 'utf8'));
    const missingItemTextures = shard.missingItemTextures || [];
    const missingItemModels = shard.missingItemModels || [];

    const entries = [];
    const generatedItemTextures = new Set();

    for (const target of missingItemTextures) {
        const name = basenameOf(target, '.png');
        generatedItemTextures.add(name);

        if (name === 'candle' || name.endsWith('_candle')) {
            entries.push({
                target,
                bytes: renderCandle(name),
                recipe: 'candle-item-sprite-v1',
                itemProducer: 'core-items-expansion'
            });
            continue;
        }

        const clockMatch = /^clock_(\d{2})$/.exec(name);
        if (clockMatch) {
            entries.push({
                target,
                bytes: renderClockFrame(clockMatch[1]),
                recipe: 'clock-extended-dial-v1',
                itemProducer: 'core-items-expansion'
            });
            continue;
        }

        const compassMatch = /^(?:recovery_)?compass_(\d{2})$/.exec(name);
        if (compassMatch) {
            entries.push({
                target,
                bytes: renderCompassFrame(name, compassMatch[1]),
                recipe: 'compass-extended-needle-v1',
                itemProducer: 'core-items-expansion'
            });
            continue;
        }

        if (name === 'light' || /^light_\d{2}$/.test(name)) {
            entries.push({
                target,
                bytes: renderLightIcon(name),
                recipe: 'light-level-icon-v1',
                itemProducer: 'core-items-expansion'
            });
            continue;
        }

        if (name.startsWith('empty_armor_slot_') || name.startsWith('empty_slot_')) {
            entries.push({
                target,
                bytes: renderEmptySlot(name),
                recipe: 'gui-empty-slot-silhouette-v1',
                itemProducer: 'core-items-expansion'
            });
            continue;
        }

        entries.push({
            target,
            bytes: renderBespokeItem(name),
            recipe: 'core-item-sprite-v1',
            itemProducer: 'core-items-expansion'
        });
    }

    for (const target of missingItemModels) {
        const name = basenameOf(target, '.json');
        const modelJson = resolveItemModel(name, {outDir, generatedItemTextures});
        entries.push({
            target,
            json: modelJson,
            recipe: 'core-item-model-v1',
            itemProducer: 'core-items-expansion'
        });
    }

    entries.push(
        {
            target: 'assets/minecraft/models/item/broken_elytra.json',
            json: resolveItemModel('broken_elytra', {outDir, generatedItemTextures}),
            recipe: 'core-item-model-v1',
            itemProducer: 'core-items-expansion'
        },
        {
            target: 'assets/minecraft/models/item/template_spawn_egg.json',
            json: {
                parent: 'minecraft:builtin/generated',
                textures: {
                    layer0: 'minecraft:item/spawn_egg',
                    layer1: 'minecraft:item/spawn_egg_overlay'
                },
                display: resolveItemModel('spawn_egg', {outDir, generatedItemTextures}).display
            },
            recipe: 'core-item-model-v1',
            itemProducer: 'core-items-expansion'
        }
    );

    return writeExpansionOutputs({
        shard: 'core-items',
        producer: 'core-items-expansion',
        entries,
        outDir
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const result = buildCoreItemsExpansion();
    console.log(JSON.stringify(result, null, 2));
}
