// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Core expansion raster producer for shard-4-colormaps-trims-fx:
// biome colormaps, gold armor UV sheets, 51 armor trim palettes/masks/UVs,
// map backgrounds/icons, misc HUD overlays, and 26 particle sprites.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    DYE_PALETTE,
    makeCanvas,
    makeRng,
    shadeRgb,
    mixRgb,
    loadShardTargets,
    writeExpansionOutputs
} from './pixel-canvas.mjs';

const SHARD_FILE = 'work/core-expansion-20261226/shard-4-colormaps-trims-fx.json';

// Reference grayscale levels in trims/color_palettes/trim_palette.png (brightest 0 -> darkest 7)
const TRIM_KEY_LEVELS = Object.freeze([240, 214, 188, 162, 136, 110, 84, 58]);
const TRIM_GRAY = Object.freeze(TRIM_KEY_LEVELS.map((v) => [v, v, v]));

// ---------------------------------------------------------------------------
// A. Biome Colormaps (256x256, alpha = 255)
// ---------------------------------------------------------------------------

function buildClimateColormap(c00, c10, c11) {
    const size = 256;
    const c = makeCanvas(size, size);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            let u = x / 255;
            let v = y / 255;
            // Mirror lower-left triangle across the diagonal so out-of-triangle lookups never hit black.
            if (v > u) {
                const tmp = u;
                u = v;
                v = tmp;
            }
            const w00 = 1 - u;
            const w10 = u - v;
            const w11 = v;
            const r = c00[0] * w00 + c10[0] * w10 + c11[0] * w11;
            const g = c00[1] * w00 + c10[1] * w10 + c11[1] * w11;
            const b = c00[2] * w00 + c10[2] * w10 + c11[2] * w11;
            c.put(x, y, [r, g, b], 255);
        }
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// B. Gold Armor UV Sheets (64x32) matching bespoke-fx-armor-env.mjs UVs
// ---------------------------------------------------------------------------

const GOLD_ARMOR_PAL = Object.freeze({
    base: [248, 212, 72],
    hi: [255, 246, 164],
    mid: [220, 172, 42],
    seam: [184, 126, 24],
    accent: [255, 250, 204]
});

function fillGoldArmorRegion(c, x0, y0, w, h, rng) {
    const pal = GOLD_ARMOR_PAL;
    for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++) {
            const onEdge = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1;
            if (onEdge) {
                c.put(x, y, pal.seam, 255);
            } else {
                const topHighlight = y === y0 + 1 || x === x0 + 1;
                const baseCol = topHighlight ? mixRgb(pal.base, pal.hi, 0.55) : pal.base;
                const delta = Math.round((rng() - 0.5) * 12);
                c.put(x, y, shadeRgb(baseCol, delta), 255);
            }
        }
    }
}

function buildGoldArmorLayer(layerNum) {
    const c = makeCanvas(64, 32);
    const rng = makeRng(`armor-gold-${layerNum}-base`);
    const pal = GOLD_ARMOR_PAL;

    if (layerNum === 1) {
        // 1. Helmet UV box (x=0..31, y=0..15)
        fillGoldArmorRegion(c, 8, 0, 8, 8, rng);
        fillGoldArmorRegion(c, 0, 8, 8, 8, rng);
        fillGoldArmorRegion(c, 8, 8, 8, 8, rng);
        fillGoldArmorRegion(c, 16, 8, 8, 8, rng);
        fillGoldArmorRegion(c, 24, 8, 8, 8, rng);
        c.rect(9, 9, 6, 1, pal.hi, 255);
        c.rect(11, 2, 2, 5, pal.hi, 255);
        // Face cutout (10..13, 11..15) completely open
        c.rect(10, 11, 4, 5, [0, 0, 0], 0);

        // 2. Chestplate body (x=16..39, y=16..31)
        fillGoldArmorRegion(c, 20, 16, 8, 4, rng);
        fillGoldArmorRegion(c, 28, 16, 8, 4, rng);
        fillGoldArmorRegion(c, 16, 20, 4, 12, rng);
        fillGoldArmorRegion(c, 20, 20, 8, 12, rng);
        fillGoldArmorRegion(c, 28, 20, 4, 12, rng);
        fillGoldArmorRegion(c, 32, 20, 8, 12, rng);
        c.rect(22, 20, 4, 2, [0, 0, 0], 0);
        c.rect(22, 23, 4, 3, pal.hi, 255);
        c.rect(21, 28, 6, 1, pal.seam, 255);

        // 3. Pauldrons & forearm cuffs (x=40..55, y=16..31)
        fillGoldArmorRegion(c, 44, 16, 4, 4, rng);
        fillGoldArmorRegion(c, 48, 16, 4, 4, rng);
        fillGoldArmorRegion(c, 40, 20, 16, 8, rng);
        fillGoldArmorRegion(c, 40, 28, 16, 4, rng);
        c.rect(41, 21, 14, 1, pal.hi, 255);

        // 4. Boots lower legs (x=0..15, y=24..31)
        fillGoldArmorRegion(c, 0, 24, 4, 8, rng);
        fillGoldArmorRegion(c, 4, 24, 4, 8, rng);
        fillGoldArmorRegion(c, 8, 24, 4, 8, rng);
        fillGoldArmorRegion(c, 12, 24, 4, 8, rng);
        c.rect(0, 25, 16, 1, pal.hi, 255);
        c.rect(0, 30, 16, 2, pal.seam, 255);
    } else {
        // Waist belt (x=16..39, y=16..24)
        fillGoldArmorRegion(c, 20, 16, 8, 4, rng);
        fillGoldArmorRegion(c, 28, 16, 8, 4, rng);
        fillGoldArmorRegion(c, 16, 20, 24, 5, rng);
        c.rect(16, 20, 24, 2, pal.mid, 255);
        c.rect(23, 20, 2, 2, pal.accent, 255);

        // Leggings greaves (x=0..15, y=16..29)
        fillGoldArmorRegion(c, 4, 16, 4, 4, rng);
        fillGoldArmorRegion(c, 8, 16, 4, 4, rng);
        fillGoldArmorRegion(c, 0, 20, 4, 10, rng);
        fillGoldArmorRegion(c, 4, 20, 4, 10, rng);
        fillGoldArmorRegion(c, 8, 20, 4, 10, rng);
        fillGoldArmorRegion(c, 12, 20, 4, 10, rng);
        c.rect(4, 24, 4, 2, pal.hi, 255);
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// C. Armor Trims: 15 Palettes (8x1), 4 Item Overlays (16x16), 32 UV Patterns (64x32)
// ---------------------------------------------------------------------------

const TRIM_PALETTES = Object.freeze({
    trim_palette: TRIM_GRAY,
    amethyst: [
        [248, 212, 254], [228, 174, 248], [204, 134, 236], [176, 98, 216],
        [146, 70, 188], [116, 48, 156], [86, 32, 120], [58, 18, 84]
    ],
    copper: [
        [248, 198, 164], [234, 162, 118], [216, 130, 82], [192, 102, 58],
        [164, 78, 42], [134, 58, 32], [104, 42, 24], [74, 28, 16]
    ],
    diamond: [
        [220, 254, 252], [164, 246, 242], [106, 234, 228], [62, 212, 208],
        [38, 182, 184], [24, 148, 156], [16, 114, 124], [10, 80, 92]
    ],
    diamond_darker: [
        [152, 224, 224], [104, 196, 198], [64, 166, 170], [38, 136, 142],
        [24, 108, 116], [16, 82, 92], [10, 58, 68], [6, 38, 48]
    ],
    emerald: [
        [192, 254, 202], [122, 242, 144], [64, 222, 98], [34, 192, 70],
        [20, 156, 52], [14, 122, 38], [10, 88, 28], [6, 58, 18]
    ],
    gold: [
        [255, 250, 186], [254, 232, 120], [248, 206, 62], [232, 174, 34],
        [204, 142, 22], [170, 108, 16], [134, 78, 10], [96, 52, 6]
    ],
    gold_darker: [
        [236, 204, 114], [214, 176, 76], [190, 146, 48], [164, 118, 32],
        [136, 92, 22], [108, 68, 16], [82, 48, 10], [56, 32, 6]
    ],
    iron: [
        [248, 250, 252], [228, 232, 238], [204, 210, 218], [178, 184, 194],
        [148, 154, 164], [118, 124, 134], [88, 94, 104], [60, 66, 74]
    ],
    iron_darker: [
        [196, 202, 210], [170, 176, 186], [144, 150, 160], [118, 124, 134],
        [94, 100, 110], [72, 78, 86], [52, 56, 64], [34, 38, 44]
    ],
    lapis: [
        [168, 198, 254], [118, 156, 248], [76, 118, 234], [52, 88, 210],
        [38, 66, 178], [28, 48, 144], [20, 34, 110], [14, 22, 78]
    ],
    netherite: [
        [138, 128, 134], [114, 104, 110], [92, 84, 90], [74, 66, 72],
        [58, 52, 56], [44, 38, 42], [32, 28, 30], [22, 18, 20]
    ],
    netherite_darker: [
        [108, 100, 106], [88, 80, 86], [70, 64, 68], [56, 50, 54],
        [44, 38, 42], [34, 30, 32], [24, 20, 22], [16, 14, 16]
    ],
    quartz: [
        [254, 252, 246], [244, 238, 226], [230, 220, 204], [212, 198, 180],
        [190, 174, 154], [164, 148, 128], [136, 120, 102], [108, 92, 76]
    ],
    redstone: [
        [254, 164, 152], [246, 102, 86], [226, 54, 42], [194, 32, 26],
        [158, 20, 18], [122, 14, 14], [88, 8, 10], [58, 4, 6]
    ]
});

function buildTrimPalette(name) {
    const stops = TRIM_PALETTES[name];
    if (!stops) throw new Error(`Unknown trim palette '${name}'`);
    const c = makeCanvas(8, 1);
    for (let x = 0; x < 8; x++) {
        c.put(x, 0, stops[x], 255);
    }
    return c.toPNG();
}

// 16x16 item trim overlays using ONLY levels [240, 214, 188, 162] (indices 0..3)
const TRIM_ITEM_PAL = Object.freeze({
    H: TRIM_GRAY[0], // 240
    B: TRIM_GRAY[1], // 214
    M: TRIM_GRAY[2], // 188
    D: TRIM_GRAY[3]  // 162
});

function buildTrimItemMask(slot) {
    const c = makeCanvas(16, 16);
    const bitmaps = {
        helmet: [
            '.......HH.......',
            '......HBBH......',
            '......BMMB......',
            '...MM.BMMB.MM...',
            '..HBBHMMMMHBBH..',
            '..MDDMMMMMMBBM..',
            '..M..........M..',
            '..D..........D..'
        ],
        chestplate: [
            '..HBB......BBH..',
            '..BMM......MMB..',
            '..M.DHBBBBHD.M..',
            '.....BMMMMB.....',
            '......HBBH......',
            '......BMMB......',
            '......BMMB......',
            '...HBBBBBBBBH...',
            '...DDDDDDDDDD...'
        ],
        leggings: [
            '...HBBBBBBBBH...',
            '...BMMHBBHMMB...',
            '...DDD.DD.DDD...',
            '................',
            '....HB....BH....',
            '....MD....DM....',
            '................',
            '...HBB....BBH...',
            '...DDD....DDD...'
        ],
        boots: [
            '...HBB....BBH...',
            '...MDD....DDM...',
            '................',
            '................',
            '..HBBB....BBBH..',
            '..MDDD....DDDM..'
        ]
    };
    const offsets = {
        helmet: [0, 2],
        chestplate: [0, 3],
        leggings: [0, 3],
        boots: [0, 6]
    };
    const rows = bitmaps[slot];
    const [ox, oy] = offsets[slot];
    if (!rows) throw new Error(`Unknown trim item slot '${slot}'`);
    for (let y = 0; y < rows.length; y++) {
        for (let x = 0; x < rows[y].length; x++) {
            const ch = rows[y][x];
            if (ch !== '.' && TRIM_ITEM_PAL[ch]) {
                c.put(ox + x, oy + y, TRIM_ITEM_PAL[ch], 255);
            }
        }
    }
    return c.toPNG();
}

function isValidLayer1Uv(x, y) {
    if (x >= 8 && x < 16 && y >= 0 && y < 8) return true;
    if (x >= 0 && x < 32 && y >= 8 && y < 16) {
        if (x >= 10 && x < 14 && y >= 11 && y < 16) return false; // open face cutout
        return true;
    }
    if (x >= 20 && x < 36 && y >= 16 && y < 20) return true;
    if (x >= 16 && x < 40 && y >= 20 && y < 32) {
        if (x >= 22 && x < 26 && y >= 20 && y < 22) return false; // collar neckline
        return true;
    }
    if (x >= 44 && x < 52 && y >= 16 && y < 20) return true;
    if (x >= 40 && x < 56 && y >= 20 && y < 32) return true;
    if (x >= 0 && x < 16 && y >= 24 && y < 32) return true;
    return false;
}

function isValidLayer2Uv(x, y) {
    if (x >= 20 && x < 36 && y >= 16 && y < 20) return true;
    if (x >= 16 && x < 40 && y >= 20 && y < 25) return true;
    if (x >= 4 && x < 12 && y >= 16 && y < 20) return true;
    if (x >= 0 && x < 16 && y >= 20 && y < 30) return true;
    return false;
}

function makeUvWriter(c, validFn) {
    const put = (x, y, lvl = 1) => {
        const ix = Math.round(x);
        const iy = Math.round(y);
        if (!validFn(ix, iy)) return;
        const idx = Math.max(0, Math.min(7, lvl));
        c.put(ix, iy, TRIM_GRAY[idx], 255);
    };
    const hLine = (x0, x1, y, lvl = 1) => {
        for (let x = x0; x <= x1; x++) put(x, y, lvl);
    };
    const vLine = (x, y0, y1, lvl = 1) => {
        for (let y = y0; y <= y1; y++) put(x, y, lvl);
    };
    const box = (x0, y0, x1, y1, lvl = 1) => {
        hLine(x0, x1, y0, lvl);
        hLine(x0, x1, y1, lvl);
        vLine(x0, y0, y1, lvl);
        vLine(x1, y0, y1, lvl);
    };
    const stamp = (ox, oy, rows, lvlMap = { '#': 1, '+': 0, '-': 3, '=': 5 }) => {
        for (let y = 0; y < rows.length; y++) {
            for (let x = 0; x < rows[y].length; x++) {
                const ch = rows[y][x];
                if (ch !== '.' && lvlMap[ch] !== undefined) {
                    put(ox + x, oy + y, lvlMap[ch]);
                }
            }
        }
    };
    return { put, hLine, vLine, box, stamp };
}

function drawTrimPatternLayer1(pattern, u) {
    switch (pattern) {
        case 'coast':
            // Crisp nautical horizontal bands & double cuffs
            u.hLine(0, 31, 9, 0);
            u.hLine(0, 31, 10, 2);
            u.hLine(16, 39, 22, 1);
            u.hLine(16, 39, 28, 0);
            u.hLine(16, 39, 29, 3);
            u.hLine(40, 55, 21, 0);
            u.hLine(40, 55, 27, 2);
            u.hLine(0, 15, 25, 0);
            u.hLine(0, 15, 29, 2);
            break;
        case 'dune':
            // Desert chevron waves across brow, chest, arms & boots
            for (let x = 0; x < 32; x++) {
                const wave = Math.abs((x % 6) - 3);
                u.put(x, 8 + Math.min(2, wave), wave === 0 ? 0 : 2);
            }
            for (let x = 20; x < 28; x++) {
                const dy = Math.abs(x - 23.5) < 1 ? 0 : (Math.abs(x - 23.5) < 2 ? 1 : 2);
                u.put(x, 24 + dy, dy === 0 ? 0 : 2);
                u.put(x, 27 + dy, 3);
            }
            for (let x = 32; x < 40; x++) {
                const dy = Math.floor(Math.abs(x - 35.5));
                u.put(x, 24 + Math.min(3, dy), 2);
            }
            for (let x = 40; x < 56; x++) {
                u.put(x, 22 + ((x % 4) < 2 ? 0 : 1), 1);
                u.put(x, 26 + ((x % 4) < 2 ? 1 : 0), 3);
            }
            for (let x = 0; x < 16; x++) {
                u.put(x, 26 + ((x % 4) < 2 ? 0 : 1), 1);
            }
            break;
        case 'eye':
            // Circular oculus emblem on chest/helmet/pauldrons
            u.box(10, 2, 13, 5, 1);
            u.put(11, 3, 0); u.put(12, 3, 0);
            u.hLine(8, 15, 9, 2);
            u.stamp(21, 23, [
                '.+##+.',
                '+----+',
                '+-++-+.',
                '+----+',
                '.+##+.'
            ]);
            u.stamp(33, 23, ['.+##+.', '+----+', '+----+', '.+##+.']);
            u.box(44, 22, 47, 25, 1); u.put(45, 23, 0); u.put(46, 23, 0);
            u.box(4, 25, 7, 28, 1); u.put(5, 26, 0); u.put(6, 26, 0);
            break;
        case 'host':
            // Quiet geometric trail-ruins bracket motifs
            u.hLine(8, 15, 8, 1); u.vLine(9, 10, 14, 2); u.vLine(14, 10, 14, 2);
            u.box(21, 22, 26, 29, 2);
            u.hLine(22, 25, 25, 0);
            u.box(33, 22, 38, 29, 3);
            u.hLine(41, 54, 23, 1); u.hLine(41, 54, 28, 2);
            u.hLine(1, 14, 25, 1); u.vLine(5, 26, 30, 0); u.vLine(6, 26, 30, 2);
            break;
        case 'raiser':
            // Stepped ascending terrace bars
            for (let i = 0; i < 4; i++) {
                u.hLine(8 + i, 15 - i, 10 - Math.min(2, i), i === 0 ? 2 : 0);
            }
            u.hLine(22, 25, 23, 0);
            u.hLine(21, 26, 25, 1);
            u.hLine(20, 27, 27, 2);
            u.hLine(21, 26, 29, 4);
            u.hLine(33, 38, 24, 1); u.hLine(32, 39, 26, 2);
            u.hLine(42, 53, 21, 0); u.hLine(40, 55, 24, 2); u.hLine(42, 53, 28, 3);
            u.hLine(2, 13, 26, 0); u.hLine(0, 15, 28, 2);
            break;
        case 'rib':
            // Skeletal ribcage bars on chest & back, bone bands on limbs
            u.vLine(11, 2, 7, 0); u.vLine(12, 2, 7, 2);
            u.hLine(9, 14, 9, 1);
            for (const ry of [23, 25, 27, 29]) {
                u.hLine(20, 22, ry, 0); u.hLine(25, 27, ry, 0);
                u.put(23, ry + 1, 3); u.put(24, ry + 1, 3);
                u.hLine(33, 35, ry, 2); u.hLine(36, 38, ry, 2);
            }
            u.vLine(23, 22, 30, 1); u.vLine(24, 22, 30, 2);
            for (const ry of [21, 24, 27]) {
                u.hLine(41, 54, ry, 1);
            }
            u.hLine(1, 14, 25, 0); u.hLine(1, 14, 28, 2);
            break;
        case 'sentry':
            // Bold guard stripes & vertical shoulder/helmet piping
            u.vLine(9, 8, 15, 0); u.vLine(14, 8, 15, 0);
            u.hLine(8, 15, 8, 2);
            u.vLine(21, 20, 31, 0); u.vLine(26, 20, 31, 0);
            u.vLine(34, 20, 31, 1); u.vLine(37, 20, 31, 1);
            u.vLine(41, 20, 31, 0); u.vLine(45, 20, 31, 1); u.vLine(49, 20, 31, 1); u.vLine(53, 20, 31, 0);
            u.vLine(5, 24, 31, 0); u.vLine(6, 24, 31, 2);
            u.hLine(0, 15, 29, 1);
            break;
        case 'shaper':
            // Sculpted diamond-lozenge medallions
            u.stamp(10, 2, ['.##.', '#++#', '#++#', '.##.']);
            u.hLine(0, 31, 10, 2);
            u.stamp(22, 23, ['.+.', '+##+', '+##+', '.+.']);
            u.stamp(22, 27, ['.+.', '+--+', '.+.']);
            u.stamp(34, 24, ['.+.', '+##+', '.+.']);
            u.box(44, 21, 47, 24, 0);
            u.box(52, 21, 55, 24, 2);
            u.hLine(0, 15, 26, 1); u.put(5, 27, 0); u.put(6, 27, 0);
            break;
        case 'silence':
            // Ornate full sculk filigree across almost every plate surface
            for (let y = 1; y <= 6; y++) {
                for (let x = 9; x <= 14; x++) {
                    u.put(x, y, ((x + y) % 2 === 0) ? 0 : 3);
                }
            }
            u.hLine(0, 31, 9, 0); u.hLine(0, 31, 12, 2); u.hLine(0, 31, 14, 4);
            for (let y = 21; y <= 30; y++) {
                for (let x = 17; x <= 38; x++) {
                    if ((x + y) % 2 === 0 || x === 20 || x === 27) {
                        u.put(x, y, (y % 3 === 0) ? 0 : ((x % 2 === 0) ? 2 : 5));
                    }
                }
            }
            for (let y = 20; y <= 30; y++) {
                for (let x = 40; x <= 55; x++) {
                    if ((x * 3 + y * 5) % 3 !== 0) u.put(x, y, (y % 2 === 0) ? 1 : 4);
                }
            }
            for (let y = 24; y <= 31; y++) {
                for (let x = 0; x <= 15; x++) {
                    if ((x + y) % 2 === 0) u.put(x, y, y < 27 ? 0 : 3);
                }
            }
            break;
        case 'snout':
            // Bastion piglin heavy collar, snout plate & brassy buckle block
            u.hLine(8, 15, 9, 0); u.hLine(8, 15, 10, 1);
            u.put(9, 12, 0); u.put(14, 12, 0);
            u.hLine(20, 27, 22, 0); u.hLine(20, 27, 23, 2);
            u.box(22, 26, 25, 29, 0);
            u.hLine(32, 39, 22, 1); u.hLine(32, 39, 28, 3);
            u.hLine(40, 55, 20, 0); u.hLine(40, 55, 21, 2);
            u.hLine(0, 15, 24, 0); u.hLine(0, 15, 30, 3);
            break;
        case 'spire':
            // End-city vertical gothic spires & pointed tips
            for (let x = 8; x < 16; x += 2) {
                u.vLine(x, 8, 10, 0);
            }
            u.vLine(11, 1, 6, 0); u.vLine(12, 1, 6, 1);
            u.vLine(21, 22, 30, 2);
            u.vLine(23, 22, 29, 0); u.vLine(24, 22, 29, 0);
            u.vLine(26, 22, 30, 2);
            u.vLine(35, 22, 30, 1); u.vLine(36, 22, 30, 1);
            for (let x = 41; x < 56; x += 3) {
                u.vLine(x, 21, 29, 0);
            }
            for (let x = 1; x < 16; x += 3) {
                u.vLine(x, 25, 30, 0);
            }
            break;
        case 'tide':
            // Ocean monument prismarine wave crests
            for (let x = 0; x < 32; x++) {
                const y = 9 + Math.round(Math.sin(x * 0.9));
                u.put(x, y, 0);
                u.put(x, y + 1, 3);
            }
            for (let x = 16; x < 40; x++) {
                const y1 = 23 + Math.round(Math.sin(x * 0.8));
                const y2 = 28 + Math.round(Math.cos(x * 0.8));
                u.put(x, y1, 0);
                u.put(x, y2, 2);
            }
            for (let x = 40; x < 56; x++) {
                u.put(x, 23 + ((x % 3 === 0) ? 0 : 1), 0);
                u.put(x, 28 + ((x % 3 === 0) ? 1 : 0), 2);
            }
            for (let x = 0; x < 16; x++) {
                u.put(x, 26 + ((x % 3 === 0) ? 0 : 1), 0);
            }
            break;
        case 'vex':
            // Winged V chevrons across brow, chest & pauldrons
            u.put(8, 8, 0); u.put(9, 9, 0); u.put(10, 10, 1);
            u.put(15, 8, 0); u.put(14, 9, 0); u.put(13, 10, 1);
            for (let i = 0; i < 4; i++) {
                u.put(20 + i, 22 + i, 0); u.put(27 - i, 22 + i, 0);
                u.put(20 + i, 25 + i, 2); u.put(27 - i, 25 + i, 2);
                u.put(32 + i, 22 + i, 1); u.put(39 - i, 22 + i, 1);
            }
            u.put(44, 22, 0); u.put(45, 23, 0); u.put(46, 23, 0); u.put(47, 22, 0);
            u.put(4, 26, 0); u.put(5, 27, 0); u.put(6, 27, 0); u.put(7, 26, 0);
            break;
        case 'ward':
            // Deep-dark central shield crest & heavy frame
            u.box(8, 8, 15, 10, 0);
            u.stamp(21, 22, [
                '+####+',
                '+----+',
                '+-++-+.',
                '.+--+-',
                '..++..'
            ]);
            u.box(33, 22, 38, 28, 2);
            u.box(41, 21, 46, 25, 0); u.box(49, 21, 54, 25, 0);
            u.box(4, 25, 7, 29, 1);
            break;
        case 'wayfinder':
            // Compass rose & cardinal trail markings
            u.put(11, 3, 0); u.put(12, 3, 0); u.put(11, 4, 2); u.put(12, 4, 2);
            u.hLine(8, 15, 9, 1);
            u.put(23, 23, 0); u.put(24, 23, 0);
            u.hLine(21, 26, 25, 1);
            u.vLine(23, 22, 29, 2); u.vLine(24, 22, 29, 2);
            u.put(35, 25, 0); u.put(36, 25, 0);
            u.hLine(40, 55, 24, 1); u.vLine(45, 21, 27, 0);
            u.hLine(0, 15, 27, 1); u.put(5, 27, 0);
            break;
        case 'wild':
            // Jungle vine-leaf asymmetrical organic curls
            u.stamp(8, 8, ['+#.+..#+', '.+#..#+.', '......#.']);
            u.stamp(20, 22, [
                '+#....#+',
                '.+#..#+.',
                '..+##+..',
                '.+#..#+.',
                '+#....#+'
            ]);
            u.stamp(32, 22, ['.#..#.', '..##..', '.#..#.']);
            u.stamp(40, 21, ['+#..#+..+#..#+..', '.+##+....+##+...']);
            u.stamp(0, 25, ['+#..#+..+#..#+..', '.+##+....+##+...']);
            break;
        default:
            throw new Error(`Unknown trim pattern '${pattern}'`);
    }
}

function drawTrimPatternLayer2(pattern, u) {
    switch (pattern) {
        case 'coast':
            u.hLine(16, 39, 21, 0); u.hLine(16, 39, 23, 2);
            u.hLine(0, 15, 23, 0); u.hLine(0, 15, 27, 2);
            break;
        case 'dune':
            for (let x = 16; x < 40; x++) u.put(x, 21 + ((x % 4) < 2 ? 0 : 1), 1);
            for (let x = 0; x < 16; x++) u.put(x, 24 + ((x % 4) < 2 ? 0 : 1), 0);
            break;
        case 'eye':
            u.box(22, 20, 25, 23, 1); u.put(23, 21, 0); u.put(24, 21, 0);
            u.box(4, 23, 7, 26, 1); u.put(5, 24, 0); u.put(6, 24, 0);
            break;
        case 'host':
            u.hLine(17, 38, 21, 1); u.vLine(23, 20, 24, 0); u.vLine(24, 20, 24, 2);
            u.vLine(4, 20, 28, 1); u.vLine(7, 20, 28, 1);
            break;
        case 'raiser':
            u.hLine(18, 37, 20, 0); u.hLine(16, 39, 22, 2);
            u.hLine(0, 15, 22, 0); u.hLine(1, 14, 25, 2);
            break;
        case 'rib':
            u.hLine(16, 39, 21, 1);
            for (const ry of [21, 24, 27]) u.hLine(1, 14, ry, 0);
            break;
        case 'sentry':
            // 3-stop (240, 188, 136) shaded waist-belt trim & dual thigh guard bands
            u.hLine(20, 35, 17, 2); u.hLine(20, 35, 18, 0); u.hLine(20, 35, 19, 4);
            u.hLine(16, 39, 20, 0); u.hLine(16, 39, 21, 2); u.hLine(16, 39, 22, 4);
            u.vLine(20, 20, 24, 0); u.vLine(21, 20, 24, 2);
            u.vLine(26, 20, 24, 2); u.vLine(27, 20, 24, 0);
            u.vLine(34, 20, 24, 0); u.vLine(37, 20, 24, 4);
            u.hLine(4, 11, 18, 0); u.hLine(4, 11, 19, 2);
            u.hLine(0, 15, 20, 0); u.hLine(0, 15, 21, 2); u.hLine(0, 15, 22, 4);
            u.hLine(0, 15, 24, 0); u.hLine(0, 15, 25, 4);
            u.vLine(4, 20, 28, 0); u.vLine(5, 20, 28, 2);
            u.vLine(6, 20, 28, 4); u.vLine(7, 20, 28, 0);
            break;
        case 'shaper':
            u.stamp(22, 20, ['.##.', '#++#', '.##.']);
            u.box(4, 22, 7, 25, 0); u.box(12, 22, 15, 25, 2);
            break;
        case 'silence':
            for (let y = 20; y <= 24; y++) {
                for (let x = 16; x < 40; x++) if ((x + y) % 2 === 0) u.put(x, y, y === 21 ? 0 : 3);
            }
            for (let y = 20; y <= 28; y++) {
                for (let x = 0; x < 16; x++) if ((x + y) % 2 === 0) u.put(x, y, y < 24 ? 1 : 4);
            }
            break;
        case 'snout':
            u.hLine(16, 39, 20, 0); u.hLine(16, 39, 21, 2);
            u.box(22, 20, 25, 23, 0);
            u.hLine(0, 15, 27, 1);
            break;
        case 'spire':
            // 3-stop (240 ridge, 188 bevel, 110 shadow) vertical gothic spire points
            for (const cx of [22, 25, 30, 33]) {
                u.vLine(cx, 17, 19, 0);
                u.vLine(cx - 1, 18, 19, 2);
                u.vLine(cx + 1, 18, 19, 5);
            }
            for (const cx of [18, 22, 25, 29, 34, 37]) {
                u.vLine(cx, 20, 24, 0);
                u.vLine(cx - 1, 21, 24, 2);
                u.vLine(cx + 1, 21, 24, 5);
            }
            u.vLine(5, 18, 19, 0); u.put(4, 19, 2); u.put(6, 19, 5);
            u.vLine(9, 18, 19, 0); u.put(8, 19, 2); u.put(10, 19, 5);
            for (const cx of [2, 5, 9, 13]) {
                u.vLine(cx, 20, 28, 0);
                u.vLine(cx - 1, 22, 28, 2);
                u.vLine(cx + 1, 22, 28, 5);
            }
            break;
        case 'tide':
            for (let x = 16; x < 40; x++) u.put(x, 22 + Math.round(Math.sin(x * 0.8)), 0);
            for (let x = 0; x < 16; x++) u.put(x, 24 + Math.round(Math.sin(x * 0.9)), 1);
            break;
        case 'vex':
            // 3-stop (240, 188, 136) winged V-chevron waist belt & outer thigh plates
            u.put(21, 17, 2); u.put(22, 18, 0); u.put(23, 19, 0);
            u.put(24, 19, 0); u.put(25, 18, 0); u.put(26, 17, 2);
            u.put(29, 17, 2); u.put(30, 18, 4); u.put(31, 19, 2);
            u.put(32, 19, 2); u.put(33, 18, 4); u.put(34, 17, 2);
            for (let i = 0; i < 4; i++) {
                u.put(20 + i, 20 + i, 0); u.put(27 - i, 20 + i, 0);
                u.put(20 + i, 21 + i, 2); u.put(27 - i, 21 + i, 2);
                if (i > 0) {
                    u.put(19 + i, 21 + i, 4);
                    u.put(28 - i, 21 + i, 4);
                }
                u.put(32 + i, 20 + i, 0); u.put(39 - i, 20 + i, 0);
                u.put(32 + i, 21 + i, 2); u.put(39 - i, 21 + i, 2);
            }
            u.hLine(16, 19, 20, 2); u.hLine(17, 19, 21, 4);
            u.hLine(28, 31, 20, 2); u.hLine(28, 30, 21, 4);
            u.hLine(4, 11, 17, 4); u.hLine(4, 11, 18, 2);
            u.put(5, 19, 0); u.put(6, 19, 0);
            for (const bx of [0, 8, 12]) {
                u.put(bx, 21, 2); u.put(bx + 1, 22, 0); u.put(bx + 2, 22, 0); u.put(bx + 3, 21, 2);
                u.put(bx + 1, 23, 4); u.put(bx + 2, 23, 4);
            }
            u.put(4, 21, 0); u.put(5, 22, 0); u.put(6, 22, 0); u.put(7, 21, 0);
            u.put(4, 22, 2); u.put(5, 23, 2); u.put(6, 23, 2); u.put(7, 22, 2);
            u.put(4, 24, 0); u.put(5, 25, 0); u.put(6, 25, 0); u.put(7, 24, 0);
            u.put(4, 25, 4); u.put(5, 26, 4); u.put(6, 26, 4); u.put(7, 25, 4);
            break;
        case 'ward':
            u.box(21, 20, 26, 24, 0);
            u.box(4, 22, 7, 26, 1);
            break;
        case 'wayfinder':
            u.hLine(16, 39, 21, 1); u.put(23, 21, 0); u.put(24, 21, 0);
            u.vLine(5, 21, 27, 0); u.hLine(4, 7, 24, 2);
            break;
        case 'wild':
            u.stamp(16, 20, ['+#..#+..+#..#+..+#..#+..', '.+##+....+##+....+##+...']);
            u.stamp(0, 22, ['+#..#+..+#..#+..', '.+##+....+##+...']);
            break;
        default:
            throw new Error(`Unknown trim pattern '${pattern}'`);
    }
}

function buildTrimArmorPattern(pattern, isLeggings) {
    const c = makeCanvas(64, 32);
    const validFn = isLeggings ? isValidLayer2Uv : isValidLayer1Uv;
    const u = makeUvWriter(c, validFn);
    if (isLeggings) {
        drawTrimPatternLayer2(pattern, u);
    } else {
        drawTrimPatternLayer1(pattern, u);
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// D. Map Sheets (3 files)
// ---------------------------------------------------------------------------

function buildMapBackground(checkerboard) {
    const c = makeCanvas(64, 64);
    const rng = makeRng(checkerboard ? 'map-bg-checker' : 'map-bg');
    const paper = [218, 198, 152];
    const gridA = [204, 184, 138];
    const gridB = [222, 202, 156];
    const borderLight = [184, 156, 108];
    const borderMid = [154, 128, 86];
    const borderDark = [116, 94, 60];

    for (let y = 2; y < 62; y++) {
        for (let x = 2; x < 62; x++) {
            const dEdge = Math.min(x - 2, y - 2, 61 - x, 61 - y);
            if (dEdge === 0) {
                c.put(x, y, borderDark, 255);
            } else if (dEdge === 1 || dEdge === 2) {
                const topLeft = x < 5 || y < 5;
                c.put(x, y, shadeRgb(topLeft ? borderLight : borderMid, Math.round((rng() - 0.5) * 10)), 255);
            } else if (dEdge === 3) {
                c.put(x, y, borderDark, 255);
            } else {
                let col = paper;
                if (checkerboard) {
                    const gx = Math.floor((x - 6) / 8);
                    const gy = Math.floor((y - 6) / 8);
                    col = ((gx + gy) % 2 === 0) ? gridA : gridB;
                    if ((x - 6) % 8 === 0 && (y - 6) % 8 === 0) {
                        col = shadeRgb(borderMid, 12);
                    }
                } else {
                    const fiber = Math.sin(x * 0.45 + y * 0.25) * 4 + (rng() - 0.5) * 10;
                    col = shadeRgb(paper, Math.round(fiber));
                }
                c.put(x, y, col, 255);
            }
        }
    }

    if (checkerboard) {
        // Subtle compass ticks on the 4 parchment inner edges
        for (const [tx, ty] of [[31, 6], [32, 6], [31, 57], [32, 57], [6, 31], [6, 32], [57, 31], [57, 32]]) {
            c.put(tx, ty, borderDark, 255);
        }
    }
    return c.toPNG();
}

function drawMapMarker(c, col, row, rows, pal) {
    const ox = col * 8;
    const oy = row * 8;
    for (let y = 0; y < rows.length; y++) {
        for (let x = 0; x < rows[y].length; x++) {
            const ch = rows[y][x];
            if (ch !== '.' && pal[ch]) {
                c.put(ox + x, oy + y, pal[ch], 255);
            }
        }
    }
}

function buildMapIcons() {
    const c = makeCanvas(128, 128);
    const arrow = [
        '...OO...',
        '..OLLO..',
        '.OLWWLO.',
        '.OLWWLO.',
        'OLWWWWLO',
        'OLW..WLO',
        '.OO..OO.',
        '........'
    ];
    // (0,0) white player pointer
    drawMapMarker(c, 0, 0, arrow, { O: [24, 24, 28], L: [204, 208, 216], W: [252, 252, 254] });
    // (1,0) green frame pointer
    drawMapMarker(c, 1, 0, arrow, { O: [18, 56, 22], L: [84, 196, 72], W: [162, 244, 134] });
    // (2,0) red pointer
    drawMapMarker(c, 2, 0, arrow, { O: [72, 16, 16], L: [204, 54, 46], W: [248, 134, 118] });
    // (3,0) blue pointer
    drawMapMarker(c, 3, 0, arrow, { O: [20, 28, 76], L: [74, 112, 224], W: [148, 192, 252] });
    // (4,0) white X
    const xRows = [
        'OO....OO',
        'OWO..OWO',
        '.OWOOWO.',
        '..OWWO..',
        '..OWWO..',
        '.OWOOWO.',
        'OWO..OWO',
        'OO....OO'
    ];
    drawMapMarker(c, 4, 0, xRows, { O: [36, 36, 40], W: [248, 248, 252] });
    // (5,0) red treasure X
    drawMapMarker(c, 5, 0, xRows, { O: [96, 16, 16], W: [228, 46, 38] });
    // (6,0) small player dot
    drawMapMarker(c, 6, 0, [
        '........',
        '..OOOO..',
        '.OWWWWO.',
        '.OWWWWO.',
        '.OWWWWO.',
        '..OOOO..',
        '........',
        '........'
    ], { O: [24, 24, 28], W: [252, 252, 254] });
    // (7,0) off-map circle
    drawMapMarker(c, 7, 0, [
        '..OOOO..',
        '.OWWWWO.',
        'OWO..OWO',
        'OW....WO',
        'OW....WO',
        'OWO..OWO',
        '.OWWWWO.',
        '..OOOO..'
    ], { O: [28, 28, 32], W: [238, 240, 244] });
    // (8,0) woodland mansion house icon
    drawMapMarker(c, 8, 0, [
        '...OO...',
        '..ORRO..',
        '.ORRRRO.',
        'ORRRRRRO',
        '.OCCCCO.',
        '.OCWWCO.',
        '.OCDDCO.',
        '.OOOOOO.'
    ], {
        O: [46, 30, 18],
        R: [122, 74, 42],
        C: [188, 152, 108],
        W: [232, 224, 198],
        D: [74, 48, 26]
    });
    // (9,0) ocean monument temple icon
    drawMapMarker(c, 9, 0, [
        '...OO...',
        '..OLLO..',
        '.OTTTTO.',
        'OTTTTTTO',
        'OTDTTDTO',
        'OTTTTTTO',
        'OTDTTDTO',
        'OOOOOOOO'
    ], {
        O: [22, 64, 62],
        L: [148, 236, 214],
        T: [72, 178, 158],
        D: [36, 112, 102]
    });

    // Coloured banner flags across (10,0)..(15,0) and (0,1)..(9,1) for all 16 dyes
    const bannerRows = [
        '.OOOOO..',
        '.OBBBBO.',
        '.OBHBBO.',
        '.OBBBBO.',
        '.OOOOO..',
        '.OP.....',
        '.OP.....',
        '.OO.....'
    ];
    const dyeNames = Object.keys(DYE_PALETTE);
    dyeNames.forEach((name, idx) => {
        const col = (10 + idx) % 16;
        const row = Math.floor((10 + idx) / 16);
        const rgb = DYE_PALETTE[name];
        drawMapMarker(c, col, row, bannerRows, {
            O: [32, 32, 36],
            B: rgb,
            H: shadeRgb(rgb, 36),
            P: [146, 108, 64]
        });
    });

    // Extra target / structure markers in remaining row 1 slots (10,1)..(15,1)
    drawMapMarker(c, 10, 1, [
        '..OOOO..',
        '.OGGGGO.',
        'OGYGGYGO',
        'OGGGGGGO',
        'OGYGGYGO',
        '.OGGGGO.',
        '..OOOO..',
        '........'
    ], { O: [44, 34, 18], G: [212, 178, 98], Y: [242, 134, 34] });
    drawMapMarker(c, 11, 1, [
        '..OOOO..',
        '.OCWWCO.',
        'OCWWWWCO',
        'OCWDDWCO',
        'OCWWWWCO',
        '.OCWWCO.',
        '..OOOO..',
        '........'
    ], { O: [24, 52, 54], C: [92, 174, 168], W: [198, 232, 224], D: [218, 122, 46] });

    return c.toPNG();
}

// ---------------------------------------------------------------------------
// E. Misc HUD Overlays (5 files)
// ---------------------------------------------------------------------------

function buildEnchantedGlint() {
    const size = 64;
    const c = makeCanvas(size, size);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const p1 = (x + y) % 64;
            const p2 = (x * 2 + y) % 64;
            const s1 = Math.pow(Math.max(0, Math.cos((p1 / 64) * Math.PI * 4)), 4);
            const s2 = Math.pow(Math.max(0, Math.sin((p2 / 64) * Math.PI * 2)), 6);
            const intensity = Math.min(1, s1 * 0.72 + s2 * 0.52);
            const rgb = mixRgb([124, 36, 176], [238, 152, 255], intensity);
            const alpha = Math.round(40 + intensity * 195);
            c.put(x, y, rgb, alpha);
        }
    }
    return c.toPNG();
}

function buildPowderSnowOutline() {
    const size = 128;
    const c = makeCanvas(size, size);
    const rng = makeRng('powder-snow-outline');
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const edgeDist = Math.min(x, y, size - 1 - x, size - 1 - y);
            const spike =
                Math.sin(x * 0.35) * 6 +
                Math.cos(y * 0.38) * 6 +
                Math.sin((x + y) * 0.22) * 5 +
                (rng() - 0.5) * 4;
            const reach = 22 + spike;
            if (edgeDist < reach) {
                const t = 1 - edgeDist / Math.max(1, reach);
                const crisp = Math.pow(t, 0.85);
                const rgb = mixRgb([168, 224, 248], [244, 252, 255], crisp);
                const alpha = Math.round(Math.min(255, crisp * 245));
                c.put(x, y, rgb, alpha);
            }
        }
    }
    return c.toPNG();
}

function buildPumpkinBlur() {
    const size = 128;
    const c = makeCanvas(size, size);
    const rng = makeRng('pumpkinblur');
    const inTriangle = (px, py, ax, ay, bx, by, cx, cy) => {
        const s1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
        const s2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
        const s3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
        return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
    };
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const leftEye = inTriangle(x, y, 20, 56, 52, 56, 34, 28);
            const rightEye = inTriangle(x, y, 76, 56, 108, 56, 94, 28);
            const nose = inTriangle(x, y, 56, 76, 72, 76, 64, 58);
            const inMouth =
                y >= 88 && y <= 108 && x >= 24 && x <= 104 &&
                !((x >= 44 && x <= 54 && y <= 96) || (x >= 74 && x <= 84 && y <= 96));
            if (leftEye || rightEye || nose || inMouth) continue;

            const nx = (x - 63.5) / 63.5;
            const ny = (y - 63.5) / 63.5;
            const r = Math.hypot(nx, ny);
            const rib = Math.sin(x * 0.16) * 8;
            const base = mixRgb([64, 28, 6], [16, 8, 4], Math.min(1, r * 0.9));
            c.put(x, y, shadeRgb(base, Math.round(rib + (rng() - 0.5) * 8)), 255);
        }
    }
    return c.toPNG();
}

function buildSpyglassScope() {
    const size = 128;
    const c = makeCanvas(size, size);
    const cx = 63.5;
    const cy = 63.5;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const dx = x - cx;
            const dy = y - cy;
            const r = Math.hypot(dx, dy);
            if (r < 48) {
                continue; // transparent circular viewport
            }
            if (r <= 54.5) {
                // Beveled copper-and-amethyst brass bezel
                const t = (r - 48) / 6.5;
                const bevel = t < 0.35
                    ? [228, 184, 82]
                    : (t < 0.72 ? [204, 122, 74] : [110, 62, 34]);
                // 4 cardinal amethyst gem rivets
                const nearCardinal =
                    (Math.abs(dx) < 2.2 && Math.abs(Math.abs(dy) - 51.2) < 2.2) ||
                    (Math.abs(dy) < 2.2 && Math.abs(Math.abs(dx) - 51.2) < 2.2);
                c.put(x, y, nearCardinal ? [178, 96, 238] : bevel, 255);
            } else {
                c.put(x, y, [0, 0, 0], 255);
            }
        }
    }
    return c.toPNG();
}

function buildUnknownPack() {
    const size = 64;
    const c = makeCanvas(size, size);
    const rng = makeRng('unknown-pack');
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const v = Math.round(44 + (rng() - 0.5) * 14);
            c.put(x, y, [v, v + 2, v + 6], 255);
        }
    }
    c.boxOutline(2, 2, 60, 60, [86, 90, 98], 255);
    // Miniature isometric dirt-and-grass block
    for (let py = 0; py < 28; py++) {
        for (let px = -24; px <= 24; px++) {
            const sx = 32 + px;
            const sy = 20 + py;
            const isoY = py - Math.abs(px) * 0.5;
            if (isoY >= 0 && isoY <= 12) {
                const topCol = shadeRgb([118, 178, 66], Math.round((rng() - 0.5) * 16));
                c.put(sx, sy, topCol, 255);
            } else if (isoY > 12 && isoY <= 28) {
                const isGrassLip = isoY <= 15.5;
                const sideBase = isGrassLip
                    ? (px < 0 ? [98, 152, 54] : [76, 122, 42])
                    : (px < 0 ? [142, 98, 62] : [108, 72, 44]);
                c.put(sx, sy, shadeRgb(sideBase, Math.round((rng() - 0.5) * 14)), 255);
            }
        }
    }
    // Bold '?' emblem centered in front
    const qMark = [
        '.####.',
        '##..##',
        '....##',
        '...##.',
        '..##..',
        '..##..',
        '......',
        '..##..'
    ];
    for (let y = 0; y < qMark.length; y++) {
        for (let x = 0; x < qMark[y].length; x++) {
            if (qMark[y][x] === '#') {
                c.rect(26 + x * 2 + 1, 14 + y * 2 + 1, 2, 2, [22, 24, 30], 255);
                c.rect(26 + x * 2, 14 + y * 2, 2, 2, [246, 244, 232], 255);
            }
        }
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// F. 26 Missing Particle Sprites
// ---------------------------------------------------------------------------

function buildCritParticle(frame) {
    const c = makeCanvas(8, 8);
    if (frame === 0) {
        c.line(1, 6, 6, 1, [252, 246, 212], 255);
        c.line(1, 1, 6, 6, [244, 198, 72], 255);
        c.rect(3, 3, 2, 2, [255, 252, 236], 255);
    } else {
        c.put(1, 1, [238, 174, 52], 220);
        c.put(6, 1, [238, 174, 52], 220);
        c.put(1, 6, [238, 174, 52], 220);
        c.put(6, 6, [238, 174, 52], 220);
        c.put(3, 3, [252, 234, 152], 240);
        c.put(4, 4, [252, 234, 152], 240);
    }
    return c.toPNG();
}

function buildDustParticle(frame) {
    const c = makeCanvas(16, 16);
    const rng = makeRng(`dust-${frame}`);
    // Frame 0 = small wispy dissipate -> Frame 7 = dense billow, strictly grayscale [180..244]
    const radius = 1.6 + frame * 0.65;
    const blobs = [
        [7.5, 7.5, radius],
        [7.5 - radius * 0.42, 7.5 + radius * 0.25, radius * 0.68],
        [7.5 + radius * 0.42, 7.5 - radius * 0.22, radius * 0.68]
    ];
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            let inside = false;
            let minD = 99;
            for (const [bx, by, br] of blobs) {
                const d = Math.hypot(x - bx, y - by) / br;
                if (d <= 1.0) inside = true;
                if (d < minD) minD = d;
            }
            if (!inside) continue;
            const shade = Math.round(244 - minD * 44 - (7 - frame) * 3 + (rng() - 0.5) * 12);
            const v = Math.max(180, Math.min(244, shade));
            const alpha = Math.round(Math.min(255, (140 + frame * 16) * (1.05 - minD * 0.45)));
            c.put(x, y, [v, v, v], alpha);
        }
    }
    return c.toPNG();
}

function buildEffect5Particle() {
    const c = makeCanvas(16, 16);
    const rows = [
        '....HHHHHH....',
        '..HHBBBBBBHH..',
        '.HBB......BBH.',
        'HB....HH....BH',
        'HB...HBBH...BH',
        '.H..HB..BH..H.',
        '....HB..BH....',
        '.....HBBH.....',
        '......HH......'
    ];
    for (let y = 0; y < rows.length; y++) {
        for (let x = 0; x < rows[y].length; x++) {
            const ch = rows[y][x];
            if (ch === 'H') c.put(1 + x, 3 + y, [242, 242, 242], 235);
            else if (ch === 'B') c.put(1 + x, 3 + y, [210, 210, 210], 215);
        }
    }
    return c.toPNG();
}

function buildFlameParticle(isSoul) {
    const c = makeCanvas(16, 16);
    const pal = isSoul
        ? { O: [18, 92, 114], M: [44, 188, 216], B: [112, 242, 248], W: [224, 255, 255] }
        : { O: [182, 56, 16], M: [236, 122, 24], B: [252, 198, 48], W: [255, 248, 178] };
    const rows = [
        '....O....',
        '...OMO...',
        '...MBM...',
        '..MBBBM..',
        '.OMBWBBO.',
        '.MBWWWBM.',
        'OMBWWWBMO',
        'MBWWWWBBO',
        'MBBBBBBMO',
        '.OMMMMMO.',
        '..OOOOO..'
    ];
    for (let y = 0; y < rows.length; y++) {
        for (let x = 0; x < rows[y].length; x++) {
            const ch = rows[y][x];
            if (ch !== '.' && pal[ch]) c.put(3 + x, 2 + y, pal[ch], 255);
        }
    }
    return c.toPNG();
}

function buildGoldHeartParticle(frame) {
    const c = makeCanvas(16, 16);
    const pal = {
        O: [112, 72, 12],
        G: frame === 0 ? [246, 204, 48] : (frame === 1 ? [252, 224, 88] : [224, 172, 34]),
        D: [194, 138, 22],
        W: [255, 250, 204]
    };
    const rows = [
        '.OOO...OOO.',
        'OGGGO.OGGGO',
        'OWGGGGGGGDO',
        'OWGGGGGGGDO',
        'OGGGGGGGGDO',
        '.OGGGGGDDO.',
        '..OGGGDDO..',
        '...OGDDO...',
        '....OOO....'
    ];
    const oy = frame === 1 ? 3 : 4;
    for (let y = 0; y < rows.length; y++) {
        for (let x = 0; x < rows[y].length; x++) {
            const ch = rows[y][x];
            if (ch !== '.' && pal[ch]) c.put(2 + x, oy + y, pal[ch], 255);
        }
    }
    return c.toPNG();
}

function buildLavaParticle() {
    const c = makeCanvas(16, 16);
    const rng = makeRng('particle-lava');
    c.disc(7.5, 7.5, 4.2, [196, 52, 18], 255);
    c.disc(7.5, 7.5, 2.8, [246, 136, 28], 255);
    c.disc(7.0, 7.0, 1.5, [255, 232, 98], 255);
    for (const [fx, fy] of [[4, 5], [10, 6], [5, 10], [10, 10], [8, 3]]) {
        c.put(fx, fy, shadeRgb([64, 24, 14], Math.round((rng() - 0.5) * 14)), 255);
    }
    return c.toPNG();
}

function buildNoteParticle() {
    const c = makeCanvas(16, 16);
    // Crisp neutral white/grayscale eighth-note for runtime pitch tinting
    const rows = [
        '.....HHHHH',
        '.....HBBBH',
        '.....H...H',
        '.....H....',
        '.....H....',
        '..HHHH....',
        '.HBBBBH...',
        '.HBBBBH...',
        '..HHHH....'
    ];
    for (let y = 0; y < rows.length; y++) {
        for (let x = 0; x < rows[y].length; x++) {
            const ch = rows[y][x];
            if (ch === 'H') c.put(3 + x, 3 + y, [246, 246, 246], 255);
            else if (ch === 'B') c.put(3 + x, 3 + y, [218, 218, 218], 255);
        }
    }
    return c.toPNG();
}

function buildPortalParticle(frame) {
    const c = makeCanvas(16, 16);
    const angle = (frame / 8) * Math.PI * 2;
    const r = 1.6 + (frame % 4) * 0.55;
    c.disc(7.5, 7.5, r + 1.2, [132, 42, 186], 185);
    c.disc(7.5, 7.5, r, [206, 102, 246], 245);
    c.put(7.5 + Math.cos(angle) * 2.5, 7.5 + Math.sin(angle) * 2.5, [246, 206, 255], 255);
    c.put(7.5 - Math.cos(angle) * 2.0, 7.5 - Math.sin(angle) * 2.0, [168, 72, 224], 220);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// Target Router & Runner
// ---------------------------------------------------------------------------

function renderTarget(target) {
    if (target === 'assets/minecraft/textures/colormap/grass.png') {
        return {
            bytes: buildClimateColormap([89, 201, 60], [191, 183, 85], [128, 180, 151]),
            recipe: 'biome-colormap-v1'
        };
    }
    if (target === 'assets/minecraft/textures/colormap/foliage.png') {
        return {
            bytes: buildClimateColormap([48, 182, 28], [174, 164, 42], [96, 161, 123]),
            recipe: 'biome-colormap-v1'
        };
    }

    const goldArmorMatch = target.match(/^assets\/minecraft\/textures\/models\/armor\/gold_layer_(1|2)\.png$/);
    if (goldArmorMatch) {
        return {
            bytes: buildGoldArmorLayer(Number(goldArmorMatch[1])),
            recipe: 'armor-uv-sheet-v1'
        };
    }

    const trimPalMatch = target.match(/^assets\/minecraft\/textures\/trims\/color_palettes\/([a-z0-9_]+)\.png$/);
    if (trimPalMatch) {
        return {
            bytes: buildTrimPalette(trimPalMatch[1]),
            recipe: 'armor-trim-palette-v1'
        };
    }

    const trimItemMatch = target.match(/^assets\/minecraft\/textures\/trims\/items\/(helmet|chestplate|leggings|boots)_trim\.png$/);
    if (trimItemMatch) {
        return {
            bytes: buildTrimItemMask(trimItemMatch[1]),
            recipe: 'armor-trim-item-mask-v1'
        };
    }

    const trimModelMatch = target.match(/^assets\/minecraft\/textures\/trims\/models\/armor\/([a-z]+?)(_leggings)?\.png$/);
    if (trimModelMatch) {
        return {
            bytes: buildTrimArmorPattern(trimModelMatch[1], Boolean(trimModelMatch[2])),
            recipe: 'armor-trim-uv-pattern-v1'
        };
    }

    if (target === 'assets/minecraft/textures/map/map_background.png') {
        return { bytes: buildMapBackground(false), recipe: 'map-ui-sheet-v1' };
    }
    if (target === 'assets/minecraft/textures/map/map_background_checkerboard.png') {
        return { bytes: buildMapBackground(true), recipe: 'map-ui-sheet-v1' };
    }
    if (target === 'assets/minecraft/textures/map/map_icons.png') {
        return { bytes: buildMapIcons(), recipe: 'map-ui-sheet-v1' };
    }

    if (target === 'assets/minecraft/textures/misc/enchanted_item_glint.png') {
        return { bytes: buildEnchantedGlint(), recipe: 'misc-hud-overlay-v1' };
    }
    if (target === 'assets/minecraft/textures/misc/powder_snow_outline.png') {
        return { bytes: buildPowderSnowOutline(), recipe: 'misc-hud-overlay-v1' };
    }
    if (target === 'assets/minecraft/textures/misc/pumpkinblur.png') {
        return { bytes: buildPumpkinBlur(), recipe: 'misc-hud-overlay-v1' };
    }
    if (target === 'assets/minecraft/textures/misc/spyglass_scope.png') {
        return { bytes: buildSpyglassScope(), recipe: 'misc-hud-overlay-v1' };
    }
    if (target === 'assets/minecraft/textures/misc/unknown_pack.png') {
        return { bytes: buildUnknownPack(), recipe: 'misc-hud-overlay-v1' };
    }

    const critMatch = target.match(/^assets\/minecraft\/textures\/particle\/crit_(0|1)\.png$/);
    if (critMatch) {
        return { bytes: buildCritParticle(Number(critMatch[1])), recipe: 'particle-sequence-v1' };
    }
    const dustMatch = target.match(/^assets\/minecraft\/textures\/particle\/dust_([0-7])\.png$/);
    if (dustMatch) {
        return { bytes: buildDustParticle(Number(dustMatch[1])), recipe: 'particle-sequence-v1' };
    }
    if (target === 'assets/minecraft/textures/particle/effect_5.png') {
        return { bytes: buildEffect5Particle(), recipe: 'particle-sequence-v1' };
    }
    if (target === 'assets/minecraft/textures/particle/flame.png') {
        return { bytes: buildFlameParticle(false), recipe: 'particle-sequence-v1' };
    }
    if (target === 'assets/minecraft/textures/particle/soul_fire_flame.png') {
        return { bytes: buildFlameParticle(true), recipe: 'particle-sequence-v1' };
    }
    const goldHeartMatch = target.match(/^assets\/minecraft\/textures\/particle\/goldheart_(0|1|2)\.png$/);
    if (goldHeartMatch) {
        return { bytes: buildGoldHeartParticle(Number(goldHeartMatch[1])), recipe: 'particle-sequence-v1' };
    }
    if (target === 'assets/minecraft/textures/particle/lava.png') {
        return { bytes: buildLavaParticle(), recipe: 'particle-sequence-v1' };
    }
    if (target === 'assets/minecraft/textures/particle/note.png') {
        return { bytes: buildNoteParticle(), recipe: 'particle-sequence-v1' };
    }
    const portalMatch = target.match(/^assets\/minecraft\/textures\/particle\/portal_([0-7])\.png$/);
    if (portalMatch) {
        return { bytes: buildPortalParticle(Number(portalMatch[1])), recipe: 'particle-sequence-v1' };
    }

    throw new Error(`Unhandled shard target: ${target}`);
}

export function buildCoreColormapsTrimsFx({ outDir } = {}) {
    const targets = loadShardTargets(SHARD_FILE);
    const entries = targets.map((target) => {
        const { bytes, recipe } = renderTarget(target);
        return { target, bytes, recipe };
    });

    const opts = { shard: 'core-colormaps-trims-fx', producer: 'core-colormaps-trims-fx', entries };
    if (outDir !== undefined) opts.outDir = outDir;
    return writeExpansionOutputs(opts);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const result = buildCoreColormapsTrimsFx();
    console.log(JSON.stringify(result, null, 2));
}
