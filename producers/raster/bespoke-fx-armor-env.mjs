// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Bespoke pixel-art producer for shard-4-fx-armor-env:
// particles (SGA + combat/fluid/emotion), 64x32 armor UV sheets, entity chest/beam,
// environment skies, and misc screen overlays.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    makeCanvas,
    makeRng,
    shadeRgb,
    mixRgb,
    loadShardTargets,
    writeShardOutputs
} from './pixel-canvas.mjs';

const SHARD_FILE = 'work/placeholder-shards/shard-4-fx-armor-env.json';

// 26 authentic Standard Galactic Alphabet 7x7 rune bitmaps placed at (x=4..10, y=4..10)
// with a +1,+1 drop shadow inside x=4..11, y=4..11.
const SGA_GLYPHS = Object.freeze({
    a: [
        '#######',
        '......#',
        '..#...#',
        '..#...#',
        '......#',
        '......#',
        '......#'
    ],
    b: [
        '#......',
        '#..####',
        '#..#...',
        '####...',
        '#..#...',
        '#..####',
        '#......'
    ],
    c: [
        '...####',
        '...#...',
        '.###...',
        '.#.....',
        '.#.....',
        '.#####.',
        '.......'
    ],
    d: [
        '......#',
        '...####',
        '...#..#',
        '......#',
        '......#',
        '......#',
        '#######'
    ],
    e: [
        '#.....#',
        '#..#..#',
        '#..#..#',
        '#..#..#',
        '#######',
        '.......',
        '.......'
    ],
    f: [
        '.......',
        '#######',
        '#..#..#',
        '#..#..#',
        '#.....#',
        '.......',
        '.......'
    ],
    g: [
        '...#...',
        '...#...',
        '#######',
        '#.....#',
        '#.....#',
        '#.....#',
        '.......'
    ],
    h: [
        '#......',
        '#......',
        '#######',
        '#.....#',
        '#.....#',
        '#......',
        '#......'
    ],
    i: [
        '...#...',
        '...#...',
        '.......',
        '...#...',
        '...#...',
        '...#...',
        '...#...'
    ],
    j: [
        '..#####',
        '....#..',
        '....#..',
        '....#..',
        '.......',
        '..#....',
        '..#....'
    ],
    k: [
        '#......',
        '#.#####',
        '#.#....',
        '#.#....',
        '#.#..#.',
        '#......',
        '#......'
    ],
    l: [
        '####...',
        '...#...',
        '...#...',
        '...#...',
        '...#...',
        '...#...',
        '...####'
    ],
    m: [
        '..###..',
        '.#...#.',
        '#..#..#',
        '#.....#',
        '#.....#',
        '.#.....',
        '.......'
    ],
    n: [
        '####...',
        '#..#...',
        '#..#...',
        '#..####',
        '......#',
        '......#',
        '......#'
    ],
    o: [
        '#######',
        '#......',
        '#......',
        '#..###.',
        '#....#.',
        '#....#.',
        '.......'
    ],
    p: [
        '...#...',
        '.#####.',
        '...#...',
        '...#...',
        '.......',
        '...#...',
        '...#...'
    ],
    q: [
        '#######',
        '#.....#',
        '#..#..#',
        '#.....#',
        '#.....#',
        '##...##',
        '.......'
    ],
    r: [
        '..###..',
        '.......',
        '..###..',
        '.......',
        '.#####.',
        '.....#.',
        '.....#.'
    ],
    s: [
        '...####',
        '..#....',
        '.#.....',
        '.#####.',
        '.....#.',
        '....#..',
        '####...'
    ],
    t: [
        '#######',
        '#.....#',
        '#.....#',
        '...#..#',
        '...#..#',
        '...#...',
        '...#...'
    ],
    u: [
        '..#....',
        '..#....',
        '.......',
        '#.#####',
        '......#',
        '......#',
        '..#####'
    ],
    v: [
        '#######',
        '#......',
        '#..#...',
        '#..#...',
        '#......',
        '#######',
        '.......'
    ],
    w: [
        '...#...',
        '..###..',
        '...#...',
        '.......',
        '.#...#.',
        '###.###',
        '.#...#.'
    ],
    x: [
        '..##...',
        '....#..',
        '....#..',
        '#######',
        '....#..',
        '....#..',
        '..##...'
    ],
    y: [
        '..#..#.',
        '..#..#.',
        '..#..#.',
        '..#..#.',
        '..#..#.',
        '..#..#.',
        '..#..#.'
    ],
    z: [
        '#####..',
        '....#..',
        '....###',
        '......#',
        '....###',
        '....#..',
        '..###..'
    ]
});

function buildSgaGlyph(letter) {
    const pattern = SGA_GLYPHS[letter];
    if (!pattern) throw new Error(`Missing SGA pattern for '${letter}'`);
    const c = makeCanvas(16, 16);
    const primary = [238, 234, 250];
    const shadow = [156, 140, 206];
    for (let gy = 0; gy < pattern.length; gy++) {
        for (let gx = 0; gx < pattern[gy].length; gx++) {
            if (pattern[gy][gx] === '#') {
                c.put(4 + gx + 1, 4 + gy + 1, shadow, 255);
            }
        }
    }
    for (let gy = 0; gy < pattern.length; gy++) {
        for (let gx = 0; gx < pattern[gy].length; gx++) {
            if (pattern[gy][gx] === '#') {
                c.put(4 + gx, 4 + gy, primary, 255);
            }
        }
    }
    return c.toPNG();
}

function drawBitmapSprite(c, ox, oy, rows, palette) {
    for (let y = 0; y < rows.length; y++) {
        const row = rows[y];
        for (let x = 0; x < row.length; x++) {
            const ch = row[x];
            if (ch === '.' || !palette[ch]) continue;
            const entry = palette[ch];
            const rgb = entry.rgb || entry;
            const a = entry.a ?? 255;
            c.put(ox + x, oy + y, rgb, a);
        }
    }
}

function buildParticleFx(name) {
    const c = makeCanvas(16, 16);
    switch (name) {
        case 'heart': {
            const rows = [
                '..OOO...OOO..',
                '.ORRRRORRRRO.',
                'ORWHRRRRRRRRO',
                'ORWRRRRRRRDSO',
                'ORRRRRRRRRDSO',
                'ORRRRRRRRDSSO',
                '.ORRRRRRDSSO.',
                '..ORRRRDSSO..',
                '...ORRDSSO...',
                '....ORSSO....',
                '.....OOO.....'
            ];
            drawBitmapSprite(c, 1, 3, rows, {
                O: [96, 12, 18],
                R: [220, 28, 36],
                D: [184, 20, 28],
                S: [148, 16, 24],
                W: [252, 244, 246],
                H: [242, 134, 138]
            });
            break;
        }
        case 'damage': {
            const rows = [
                '.K.OOO...OOO..',
                '..ORRRROCRRO.F',
                '.ORRRRRCRRRRO.',
                'ORRRRRCRRRRDSO',
                'ORRRRCRRRRRDSO',
                '.ORRRCRRRRDSS.',
                '..ORRCRRCDSSO.',
                'F..ORRRCRSSO..',
                '....ORCRSSO.K.',
                '.....OCO.....',
                '......O......'
            ];
            drawBitmapSprite(c, 1, 2, rows, {
                O: [72, 10, 14],
                R: [164, 22, 28],
                D: [128, 14, 20],
                S: [98, 10, 14],
                C: [26, 8, 12],
                F: [242, 92, 42],
                K: [248, 172, 64]
            });
            break;
        }
        case 'angry': {
            const rows = [
                '...OOOO..Y...',
                '..OCCCCOYFO..',
                '.OCCMCCCYFO..',
                'OCMMCCCYYFFO.',
                'OCMMCCYYRRCCO',
                'OCCCCCYYCCCCO',
                '.OCMMCCCCCCCO',
                '..OOOOOOOOOO.'
            ];
            drawBitmapSprite(c, 1, 4, rows, {
                O: [30, 24, 34],
                C: [68, 60, 74],
                M: [98, 88, 106],
                Y: [252, 224, 68],
                F: [242, 146, 38],
                R: [222, 58, 34]
            });
            c.put(12, 2, [252, 214, 64], 255);
            c.put(11, 3, [238, 102, 34], 255);
            c.put(13, 11, [242, 146, 38], 255);
            break;
        }
        case 'critical_hit': {
            const core = [254, 246, 196];
            const mid = [244, 186, 48];
            const tip = [196, 112, 24];
            const halo = [232, 154, 36];
            // Vertical & horizontal arms
            c.line(7, 2, 7, 13, mid, 255);
            c.line(8, 2, 8, 13, mid, 255);
            c.line(2, 7, 13, 7, mid, 255);
            c.line(2, 8, 13, 8, mid, 255);
            // Tapered tips
            for (const [x, y] of [[7, 1], [8, 1], [7, 14], [8, 14], [1, 7], [1, 8], [14, 7], [14, 8]]) {
                c.put(x, y, tip, 235);
            }
            // Diagonal inner flare
            for (const [x, y] of [[5, 5], [10, 5], [5, 10], [10, 10]]) {
                c.put(x, y, halo, 230);
            }
            for (const [x, y] of [[6, 6], [9, 6], [6, 9], [9, 9]]) {
                c.put(x, y, mid, 255);
            }
            // Bright core
            c.rect(7, 6, 2, 4, core, 255);
            c.rect(6, 7, 4, 2, core, 255);
            break;
        }
        case 'enchanted_hit': {
            const core = [236, 252, 255];
            const cyan = [92, 224, 248];
            const violet = [164, 88, 242];
            const deep = [118, 52, 198];
            c.line(7, 2, 7, 13, cyan, 255);
            c.line(8, 2, 8, 13, cyan, 255);
            c.line(2, 7, 13, 7, cyan, 255);
            c.line(2, 8, 13, 8, cyan, 255);
            for (const [x, y] of [[7, 1], [8, 1], [7, 14], [8, 14], [1, 7], [1, 8], [14, 7], [14, 8]]) {
                c.put(x, y, violet, 240);
            }
            for (const [x, y] of [[4, 4], [11, 4], [4, 11], [11, 11]]) {
                c.put(x, y, deep, 220);
            }
            for (const [x, y] of [[6, 6], [9, 6], [6, 9], [9, 9]]) {
                c.put(x, y, violet, 255);
            }
            c.rect(7, 6, 2, 4, core, 255);
            c.rect(6, 7, 4, 2, core, 255);
            break;
        }
        case 'drip_hang': {
            const rows = [
                'EEEEEEEE',
                'EWWBBBB.',
                'EWBBBBSS',
                '.EBBBBS.',
                '..ESSS..'
            ];
            drawBitmapSprite(c, 4, 1, rows, {
                W: [252, 252, 255],
                B: [228, 232, 238],
                S: [192, 196, 204],
                E: [158, 164, 174]
            });
            break;
        }
        case 'drip_fall': {
            const rows = [
                '..EE..',
                '..EB..',
                '.EWBE.',
                'EWBBBS',
                'EBBBBS',
                'EBBBSS',
                '.ESSS.',
                '..EE..'
            ];
            drawBitmapSprite(c, 5, 4, rows, {
                W: [252, 252, 255],
                B: [228, 232, 238],
                S: [192, 196, 204],
                E: [158, 164, 174]
            });
            break;
        }
        case 'drip_land': {
            const rows = [
                '.E......E.',
                'EB......BS',
                '..........',
                '..EWBBBE..',
                'EEWBBBBSEE',
                '.SSSSSSSS.'
            ];
            drawBitmapSprite(c, 3, 7, rows, {
                W: [252, 252, 255],
                B: [228, 232, 238],
                S: [192, 196, 204],
                E: [158, 164, 174]
            });
            break;
        }
        case 'nautilus': {
            const rows = [
                '...OOOOOO...',
                '.OOWCCRRCOO.',
                'OWWCCRCCCCRO',
                'OWCRCOOOOCCO',
                'OCCROOWCRCCO',
                'OCCROODCCCOO',
                'OWCCROOOOOO.',
                'ORCCCRCCCRO.',
                '.OORCCCCRO..',
                '..OOOOOOOO..'
            ];
            drawBitmapSprite(c, 2, 3, rows, {
                O: [86, 50, 42],
                W: [248, 240, 222],
                C: [236, 218, 188],
                R: [212, 106, 78],
                D: [132, 66, 50]
            });
            break;
        }
        case 'shriek': {
            const cx = 7.5, cy = 7.5;
            for (let y = 0; y < 16; y++) {
                for (let x = 0; x < 16; x++) {
                    const d = Math.hypot(x - cx, y - cy);
                    if (d >= 5.2 && d <= 6.8) {
                        const t = 1 - Math.abs(d - 6.0) / 1.0;
                        c.put(x, y, [32, 158, 172], Math.round(145 * Math.max(0.25, t)));
                    } else if (d >= 3.6 && d < 5.2) {
                        const t = 1 - Math.abs(d - 4.4) / 0.9;
                        c.put(x, y, [88, 242, 238], Math.round(245 * Math.max(0.45, t)));
                    } else if (d >= 1.9 && d <= 2.9) {
                        c.put(x, y, [188, 254, 250], 195);
                    }
                }
            }
            break;
        }
        default:
            throw new Error(`Unknown particle fx '${name}'`);
    }
    return c.toPNG();
}

const ARMOR_MATERIALS = Object.freeze({
    iron: {
        base: [208, 214, 222],
        hi: [238, 242, 248],
        mid: [176, 184, 194],
        seam: [116, 124, 136],
        accent: [244, 248, 252]
    },
    diamond: {
        base: [74, 232, 224],
        hi: [182, 252, 248],
        mid: [48, 198, 196],
        seam: [26, 134, 144],
        accent: [224, 255, 254]
    },
    netherite: {
        base: [68, 62, 66],
        hi: [98, 92, 98],
        mid: [52, 46, 50],
        seam: [34, 30, 34],
        accent: [148, 112, 72]
    },
    turtle: {
        base: [58, 158, 78],
        hi: [108, 206, 116],
        mid: [44, 128, 62],
        seam: [26, 92, 40],
        accent: [152, 226, 142]
    },
    chainmail: {
        base: [182, 188, 196],
        hi: [224, 230, 238],
        mid: [146, 152, 162],
        seam: [94, 100, 110],
        accent: [206, 212, 220]
    },
    leather: {
        base: [206, 206, 206],
        hi: [234, 234, 234],
        mid: [182, 182, 182],
        seam: [146, 146, 146],
        accent: [222, 222, 222]
    }
});

function fillArmorRegion(c, x0, y0, w, h, matName, rng, { border = true } = {}) {
    const pal = ARMOR_MATERIALS[matName];
    for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++) {
            const onEdge = border && (x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1);
            if (matName === 'chainmail') {
                const ring = (x + y) % 2 === 0;
                const linkHole = !ring && ((x % 2 === 1 && y % 2 === 0) || (x % 2 === 0 && y % 2 === 1));
                if (onEdge) {
                    c.put(x, y, (x + y) % 2 === 0 ? pal.seam : pal.mid, 255);
                } else if (linkHole) {
                    // Leave transparent alpha=0 holes in the chainmail mesh
                    continue;
                } else {
                    const shade = ((x * 3 + y * 5) % 3 === 0) ? pal.hi : pal.base;
                    c.put(x, y, shadeRgb(shade, Math.round((rng() - 0.5) * 14)), 255);
                }
                continue;
            }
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

function buildArmorLayer(material, layerNum, isOverlay) {
    const c = makeCanvas(64, 32);
    const rng = makeRng(`armor-${material}-${layerNum}-${isOverlay ? 'ov' : 'base'}`);

    if (isOverlay) {
        const stitch = [94, 58, 34];
        const stitchHi = [132, 86, 52];
        const brass = [220, 174, 72];
        const brassDark = [152, 110, 36];

        if (layerNum === 1) {
            // Helmet brow & side straps
            c.rect(8, 9, 8, 1, stitch, 255);
            c.rect(0, 12, 8, 1, stitch, 255);
            c.rect(16, 12, 8, 1, stitch, 255);
            c.rect(24, 12, 8, 1, stitch, 255);
            c.put(11, 9, brass, 255);
            c.put(12, 9, brass, 255);
            // Chestplate collar stitching + belt + brass buckle
            c.rect(20, 20, 8, 1, stitchHi, 255);
            c.rect(20, 27, 8, 2, stitch, 255);
            c.rect(16, 27, 4, 2, stitch, 255);
            c.rect(28, 27, 4, 2, stitch, 255);
            c.rect(32, 27, 8, 2, stitch, 255);
            c.rect(23, 27, 2, 2, brass, 255);
            c.put(23, 28, brassDark, 255);
            // Pauldron trim stitching
            c.rect(40, 20, 16, 1, stitchHi, 255);
            c.rect(40, 25, 16, 1, stitch, 255);
            c.put(45, 22, brass, 255);
            c.put(50, 22, brass, 255);
            // Boot cuffs & toe stitching
            c.rect(0, 24, 16, 1, stitchHi, 255);
            c.rect(0, 30, 16, 1, stitch, 255);
            c.put(5, 25, brass, 255);
            c.put(6, 25, brass, 255);
        } else {
            // Waist belt & brass buckle
            c.rect(16, 20, 24, 2, stitch, 255);
            c.rect(20, 16, 16, 1, stitchHi, 255);
            c.rect(23, 20, 2, 2, brass, 255);
            c.put(24, 21, brassDark, 255);
            // Knee pads & leg seams
            c.rect(0, 24, 16, 2, stitch, 255);
            c.rect(4, 24, 4, 2, stitchHi, 255);
            c.put(5, 24, brass, 255);
            c.put(6, 24, brass, 255);
            c.rect(0, 28, 16, 1, stitch, 255);
        }
        return c.toPNG();
    }

    const pal = ARMOR_MATERIALS[material];
    if (layerNum === 1) {
        // 1. Helmet UV box (x=0..31, y=0..15): top 8..15,0..7; sides/front/back 0..31,8..15
        fillArmorRegion(c, 8, 0, 8, 8, material, rng);
        fillArmorRegion(c, 0, 8, 8, 8, material, rng);
        fillArmorRegion(c, 8, 8, 8, 8, material, rng);
        fillArmorRegion(c, 16, 8, 8, 8, material, rng);
        fillArmorRegion(c, 24, 8, 8, 8, material, rng);
        // Helmet crest / brow ridge & turtle scute markings
        if (material === 'turtle') {
            c.rect(10, 2, 4, 4, pal.hi, 255);
            c.rect(9, 9, 6, 1, pal.accent, 255);
        } else if (material === 'netherite') {
            c.rect(11, 1, 2, 7, pal.seam, 255);
            c.put(11, 9, pal.accent, 255);
            c.put(12, 9, pal.accent, 255);
        } else if (material !== 'chainmail') {
            c.rect(9, 9, 6, 1, pal.hi, 255);
        }
        // Keep face cutout (10..13, 11..15) completely open!
        c.rect(10, 11, 4, 5, [0, 0, 0], 0);

        // 2. Chestplate body (x=16..39, y=16..31)
        fillArmorRegion(c, 20, 16, 8, 4, material, rng);
        fillArmorRegion(c, 28, 16, 8, 4, material, rng);
        fillArmorRegion(c, 16, 20, 4, 12, material, rng);
        fillArmorRegion(c, 20, 20, 8, 12, material, rng);
        fillArmorRegion(c, 28, 20, 4, 12, material, rng);
        fillArmorRegion(c, 32, 20, 8, 12, material, rng);
        // Collar neckline opening & chest plate accent
        c.rect(22, 20, 4, 2, [0, 0, 0], 0);
        if (material !== 'chainmail') {
            c.rect(22, 23, 4, 3, pal.hi, 255);
            c.rect(21, 28, 6, 1, pal.seam, 255);
            if (material === 'netherite') {
                c.put(21, 22, pal.accent, 255);
                c.put(26, 22, pal.accent, 255);
                c.put(35, 22, pal.accent, 255);
                c.put(36, 22, pal.accent, 255);
            }
        }

        // 3. Right/Left shoulder pauldrons (x=40..55, y=16..31)
        fillArmorRegion(c, 44, 16, 4, 4, material, rng);
        fillArmorRegion(c, 48, 16, 4, 4, material, rng);
        fillArmorRegion(c, 40, 20, 16, 8, material, rng);
        // Forearm cuff band at y=28..31
        fillArmorRegion(c, 40, 28, 16, 4, material, rng);
        if (material !== 'chainmail') {
            c.rect(41, 21, 14, 1, pal.hi, 255);
            if (material === 'netherite') {
                c.put(45, 23, pal.accent, 255);
                c.put(50, 23, pal.accent, 255);
            }
        }

        // 4. Boots lower legs (x=0..15, y=24..31)
        fillArmorRegion(c, 0, 24, 4, 8, material, rng);
        fillArmorRegion(c, 4, 24, 4, 8, material, rng);
        fillArmorRegion(c, 8, 24, 4, 8, material, rng);
        fillArmorRegion(c, 12, 24, 4, 8, material, rng);
        if (material !== 'chainmail') {
            c.rect(0, 25, 16, 1, pal.hi, 255);
            c.rect(0, 30, 16, 2, pal.seam, 255);
            if (material === 'netherite') {
                c.put(5, 26, pal.accent, 255);
                c.put(6, 26, pal.accent, 255);
            }
        }
    } else {
        // layer_2: Waist belt (x=16..39, y=16..21 + belt band down to y=24)
        fillArmorRegion(c, 20, 16, 8, 4, material, rng);
        fillArmorRegion(c, 28, 16, 8, 4, material, rng);
        fillArmorRegion(c, 16, 20, 24, 5, material, rng);
        if (material !== 'chainmail') {
            c.rect(16, 20, 24, 2, pal.mid, 255);
            c.rect(23, 20, 2, 2, pal.accent, 255);
        }

        // Leggings greaves (x=0..15, y=16..29)
        fillArmorRegion(c, 4, 16, 4, 4, material, rng);
        fillArmorRegion(c, 8, 16, 4, 4, material, rng);
        fillArmorRegion(c, 0, 20, 4, 10, material, rng);
        fillArmorRegion(c, 4, 20, 4, 10, material, rng);
        fillArmorRegion(c, 8, 20, 4, 10, material, rng);
        fillArmorRegion(c, 12, 20, 4, 10, material, rng);
        if (material !== 'chainmail') {
            c.rect(4, 24, 4, 2, pal.hi, 255);
            if (material === 'netherite') {
                c.put(5, 24, pal.accent, 255);
                c.put(6, 24, pal.accent, 255);
            }
        }
    }

    return c.toPNG();
}

function buildBeaconBeam() {
    const c = makeCanvas(16, 16);
    const rng = makeRng('beacon-beam');
    for (let y = 0; y < 16; y++) {
        const wave = Math.sin((y / 16) * Math.PI * 2) * 8;
        for (let x = 0; x < 16; x++) {
            const dist = Math.abs(x - 7.5);
            if (x >= 4 && x <= 11) {
                const coreT = Math.max(0, 1 - dist / 4.2);
                const rgb = mixRgb([238, 236, 246], [255, 254, 246], coreT);
                const a = x === 4 || x === 11 ? 228 : 255;
                c.put(x, y, shadeRgb(rgb, Math.round(wave * 0.4 + (rng() - 0.5) * 8)), a);
            } else {
                const falloff = Math.max(0, 1 - (dist - 3.5) / 4.5);
                const alpha = Math.round(150 * falloff * falloff);
                if (alpha > 4) {
                    c.put(x, y, [226, 232, 248], alpha);
                }
            }
        }
    }
    return c.toPNG();
}

function paintWoodBox(c, x0, y0, w, h, rng, { ironTop = true, ironBottom = true, ironLeft = true, ironRight = true }) {
    const wood = [166, 116, 56];
    const woodHi = [190, 138, 74];
    const plankSeam = [122, 82, 36];
    const iron = [44, 34, 24];
    const ironHi = [78, 66, 56];

    for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++) {
            const ly = y - y0;
            const lx = x - x0;
            const onBorder =
                (ironTop && ly <= 1) ||
                (ironBottom && ly >= h - 2) ||
                (ironLeft && lx <= 1) ||
                (ironRight && lx >= w - 2);
            if (onBorder) {
                const rivet = (lx === 1 || lx === w - 2) && (ly === 1 || ly === h - 2);
                c.put(x, y, rivet ? ironHi : shadeRgb(iron, Math.round((rng() - 0.5) * 10)), 255);
            } else {
                const isSeam = ly % 4 === 0;
                const grain = Math.sin((x + (ly % 4) * 3) * 0.45) * 6 + (rng() - 0.5) * 12;
                const base = isSeam ? plankSeam : (ly % 4 === 1 ? woodHi : wood);
                c.put(x, y, shadeRgb(base, Math.round(grain)), 255);
            }
        }
    }
}

function buildDoubleChest(kind, side) {
    const c = makeCanvas(64, 64);
    const rng = makeRng(`chest-${kind}-${side}`);
    const isLeft = side === 'left';
    const isTrapped = kind === 'trapped';

    // Lid UV: top & bottom faces at x=14..28, y=0..13 and x=29..43, y=0..13 (15x14 each)
    paintWoodBox(c, 14, 0, 15, 14, rng, {
        ironLeft: isLeft,
        ironRight: !isLeft
    });
    paintWoodBox(c, 29, 0, 15, 14, rng, {
        ironLeft: !isLeft,
        ironRight: isLeft
    });
    // Lid 4-side horizontal wrap strip across x=0..57, y=14..18 (14 + 15 + 14 + 15 = 58 cols)
    paintWoodBox(c, 0, 14, 14, 5, rng, { ironLeft: true, ironRight: true });
    paintWoodBox(c, 14, 14, 15, 5, rng, { ironLeft: isLeft, ironRight: !isLeft });
    paintWoodBox(c, 29, 14, 14, 5, rng, { ironLeft: true, ironRight: true });
    paintWoodBox(c, 43, 14, 15, 5, rng, { ironLeft: !isLeft, ironRight: isLeft });

    // Base UV: top & bottom faces at x=14..28, y=19..32 and x=29..43, y=19..32 (15x14 each)
    paintWoodBox(c, 14, 19, 15, 14, rng, {
        ironLeft: isLeft,
        ironRight: !isLeft
    });
    paintWoodBox(c, 29, 19, 15, 14, rng, {
        ironLeft: !isLeft,
        ironRight: isLeft
    });
    // Base 4-side horizontal wrap strip across x=0..57, y=33..42 (58 cols x 10 rows)
    paintWoodBox(c, 0, 33, 14, 10, rng, { ironLeft: true, ironRight: true });
    paintWoodBox(c, 14, 33, 15, 10, rng, { ironLeft: isLeft, ironRight: !isLeft });
    paintWoodBox(c, 29, 33, 14, 10, rng, { ironLeft: true, ironRight: true });
    paintWoodBox(c, 43, 33, 15, 10, rng, { ironLeft: !isLeft, ironRight: isLeft });

    // Half-latch UV at x=0..3, y=0..4 (4x5 metallic silver latch)
    const silver = [196, 204, 214];
    const silverHi = [238, 244, 250];
    const silverDark = [98, 104, 114];
    const redstone = [198, 38, 32];
    const redstoneGlow = [244, 86, 68];

    c.rect(0, 0, 4, 5, silver, 255);
    c.boxOutline(0, 0, 4, 5, isTrapped ? redstone : silverDark, 255);
    c.rect(1, 1, 2, 1, silverHi, 255);
    c.put(1, 2, silverDark, 255);
    c.put(2, 2, silverDark, 255);
    if (isTrapped) {
        c.put(0, 0, redstoneGlow, 255);
        c.put(3, 0, redstoneGlow, 255);
        c.put(0, 4, redstoneGlow, 255);
        c.put(3, 4, redstoneGlow, 255);
        // Crimson redstone trim along lid-base seam y=18 & y=33
        c.rect(0, 18, 58, 1, redstone, 255);
        c.rect(0, 33, 58, 1, redstone, 255);
        // Redstone accent at latch mounting edge on front/back faces
        c.rect(isLeft ? 27 : 14, 16, 2, 2, redstoneGlow, 255);
        c.rect(isLeft ? 43 : 56, 16, 2, 2, redstoneGlow, 255);
    }

    return c.toPNG();
}

function buildSun() {
    const c = makeCanvas(32, 32);
    const rng = makeRng('environment-sun');
    for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
            const dx = Math.max(0, 8 - x, x - 23);
            const dy = Math.max(0, 8 - y, y - 23);
            if (dx === 0 && dy === 0) {
                const edgeDist = Math.min(x - 8, 23 - x, y - 8, 23 - y);
                const t = Math.min(1, edgeDist / 4);
                const rgb = mixRgb([254, 224, 118], [255, 252, 232], t);
                c.put(x, y, shadeRgb(rgb, Math.round((rng() - 0.5) * 8)), 255);
            } else {
                const dist = Math.hypot(dx, dy);
                if (dist <= 8.5) {
                    const t = Math.max(0, 1 - dist / 8.5);
                    const rgb = mixRgb([238, 136, 42], [254, 212, 92], t);
                    const alpha = Math.round(188 * t * t);
                    if (alpha > 2) c.put(x, y, rgb, alpha);
                }
            }
        }
    }
    return c.toPNG();
}

function buildMoonPhases() {
    const c = makeCanvas(128, 64);
    const rng = makeRng('environment-moon-phases');
    const silver = [234, 238, 248];
    const hi = [248, 250, 255];
    const crater = [188, 196, 214];
    const craterDark = [160, 168, 188];
    const earthshine = [28, 32, 46];
    const earthCrater = [20, 24, 36];
    const earthRim = [38, 44, 62];

    const craters = [
        { x: -3.2, y: -2.6, r: 2.0 },
        { x: 3.1, y: -3.4, r: 1.5 },
        { x: 2.2, y: 2.8, r: 2.3 },
        { x: -3.6, y: 3.4, r: 1.6 },
        { x: 0.0, y: 0.2, r: 1.4 }
    ];

    // 8 phases in 4x2 grid of 32x32 cells; solid opaque 16x16 lunar square/disc at x=8..23, y=8..23
    for (let phase = 0; phase < 8; phase++) {
        const col = phase % 4;
        const row = Math.floor(phase / 4);
        const ox = col * 32;
        const oy = row * 32;

        for (let py = 8; py <= 23; py++) {
            for (let px = 8; px <= 23; px++) {
                const lx = px - 15.5;
                const ly = py - 15.5;
                const u = lx / 7.5;
                const v = ly / 7.5;
                const span = Math.sqrt(Math.max(0.15, 1 - v * v * 0.55));

                let lit = false;
                if (phase === 0) {
                    lit = true; // Full moon
                } else if (phase === 1) {
                    lit = u <= 0.44 * span; // Waning gibbous
                } else if (phase === 2) {
                    lit = u <= 0; // Third quarter
                } else if (phase === 3) {
                    lit = u <= -0.44 * span; // Waning crescent
                } else if (phase === 4) {
                    lit = false; // New moon (earthshine disc)
                } else if (phase === 5) {
                    lit = u >= 0.44 * span; // Waxing crescent
                } else if (phase === 6) {
                    lit = u >= 0; // First quarter
                } else if (phase === 7) {
                    lit = u >= -0.44 * span; // Waxing gibbous
                }

                const onEdge = px === 8 || px === 23 || py === 8 || py === 23;
                let inCrater = false;
                let deepCrater = false;
                for (const cr of craters) {
                    const cd = Math.hypot(lx - cr.x, ly - cr.y);
                    if (cd <= cr.r) {
                        inCrater = true;
                        deepCrater = cd <= cr.r * 0.55;
                        break;
                    }
                }

                if (lit) {
                    let rgb = onEdge ? crater : silver;
                    if (inCrater) {
                        rgb = deepCrater ? craterDark : crater;
                    } else if (!onEdge && lx < -1.5 && ly < -1.5) {
                        rgb = hi;
                    }
                    c.put(ox + px, oy + py, shadeRgb(rgb, Math.round((rng() - 0.5) * 8)), 255);
                } else {
                    const rgb = inCrater ? earthCrater : (onEdge ? earthRim : earthshine);
                    c.put(ox + px, oy + py, shadeRgb(rgb, Math.round((rng() - 0.5) * 4)), 255);
                }
            }
        }
    }
    return c.toPNG();
}

function buildRain() {
    const c = makeCanvas(16, 64);
    const rng = makeRng('environment-rain');
    const streaks = [
        { x: 2, y: 3, len: 11 },
        { x: 6, y: 20, len: 13 },
        { x: 10, y: 9, len: 10 },
        { x: 14, y: 35, len: 12 },
        { x: 4, y: 44, len: 11 },
        { x: 9, y: 53, len: 12 },
        { x: 13, y: 14, len: 9 },
        { x: 1, y: 29, len: 10 }
    ];
    for (const st of streaks) {
        for (let i = 0; i < st.len; i++) {
            const px = (st.x + Math.floor(i / 4)) % 16;
            const py = (st.y + i) % 64;
            const tipFade = Math.sin(((i + 0.5) / st.len) * Math.PI);
            const alpha = Math.round(90 + 95 * tipFade);
            const rgb = mixRgb([186, 218, 250], [238, 246, 255], tipFade * 0.7 + rng() * 0.2);
            c.put(px, py, rgb, alpha);
        }
    }
    return c.toPNG();
}

function buildEndSky() {
    const c = makeCanvas(16, 16);
    const rng = makeRng('environment-end-sky');
    const base = [16, 12, 24];
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const noise = Math.round((rng() - 0.5) * 10);
            const wave = Math.round(Math.sin((x + y * 2) * 0.785) * 3);
            c.put(x, y, shadeRgb(base, noise + wave), 255);
        }
    }
    // Subtle dark starlight flecks
    for (const [sx, sy, col] of [
        [2, 4, [52, 42, 76]],
        [11, 2, [44, 36, 66]],
        [7, 10, [58, 46, 84]],
        [14, 13, [46, 38, 68]],
        [4, 14, [38, 30, 56]]
    ]) {
        c.put(sx, sy, col, 255);
    }
    return c.toPNG();
}

function buildMiscOverlay(name) {
    switch (name) {
        case 'enchanted_glint_entity': {
            const c = makeCanvas(32, 32);
            const rng = makeRng('misc-enchanted-glint');
            for (let y = 0; y < 32; y++) {
                for (let x = 0; x < 32; x++) {
                    const phase1 = ((x + y) % 16) / 16;
                    const phase2 = ((x * 2 + y + 7) % 32) / 32;
                    const band = Math.pow(0.5 + 0.5 * Math.sin(phase1 * Math.PI * 2), 2);
                    const sub = 0.5 + 0.5 * Math.cos(phase2 * Math.PI * 2);
                    const t = Math.min(1, band * 0.75 + sub * 0.25);
                    const rgb = mixRgb([34, 14, 58], [216, 106, 248], t);
                    const sparkle = rng() > 0.94 ? 26 : 0;
                    c.put(x, y, shadeRgb(rgb, sparkle), 255);
                }
            }
            return c.toPNG();
        }
        case 'forcefield': {
            const c = makeCanvas(16, 16);
            for (let y = 0; y < 16; y++) {
                for (let x = 0; x < 16; x++) {
                    const m = (x + y) % 8;
                    if (m === 1 || m === 2) {
                        c.put(x, y, [88, 242, 252], 240);
                    } else if (m === 0 || m === 3) {
                        c.put(x, y, [42, 186, 214], 165);
                    } else {
                        c.put(x, y, [22, 114, 142], 48);
                    }
                }
            }
            return c.toPNG();
        }
        case 'underwater': {
            const c = makeCanvas(16, 16);
            const rng = makeRng('misc-underwater');
            for (let y = 0; y < 16; y++) {
                for (let x = 0; x < 16; x++) {
                    const w1 = Math.sin((x * 0.785) + Math.sin(y * 0.392) * 1.4);
                    const w2 = Math.cos((y * 0.785) - Math.cos(x * 0.392) * 1.2);
                    const caustic = Math.max(0, (w1 + w2) * 0.5);
                    const rgb = mixRgb([24, 92, 152], [96, 198, 238], Math.pow(caustic, 1.4));
                    c.put(x, y, shadeRgb(rgb, Math.round((rng() - 0.5) * 10)), 190);
                }
            }
            return c.toPNG();
        }
        case 'vignette': {
            const c = makeCanvas(32, 32);
            for (let y = 0; y < 32; y++) {
                for (let x = 0; x < 32; x++) {
                    const nx = (x - 15.5) / 15.5;
                    const ny = (y - 15.5) / 15.5;
                    const r = Math.min(1.414, Math.hypot(nx, ny));
                    const t = Math.max(0, (r - 0.35) / (1.414 - 0.35));
                    const alpha = Math.round(220 * Math.pow(t, 1.65));
                    c.put(x, y, [14, 16, 22], alpha);
                }
            }
            return c.toPNG();
        }
        case 'etf_nose': {
            const c = makeCanvas(16, 16);
            const rows = [
                'HHHH',
                'HBBB',
                'BBBB',
                'BBBS',
                'SSSD',
                'ODDO'
            ];
            drawBitmapSprite(c, 6, 5, rows, {
                H: [232, 180, 142],
                B: [210, 154, 116],
                S: [176, 120, 84],
                D: [142, 92, 62],
                O: [112, 68, 44]
            });
            return c.toPNG();
        }
        default:
            throw new Error(`Unknown misc overlay '${name}'`);
    }
}

function renderTarget(target) {
    const sgaMatch = target.match(/^assets\/minecraft\/textures\/particle\/sga_([a-z])\.png$/);
    if (sgaMatch) {
        return { bytes: buildSgaGlyph(sgaMatch[1]), recipe: 'particle-sga-glyph-v1' };
    }

    const particleMatch = target.match(/^assets\/minecraft\/textures\/particle\/([a-z0-9_]+)\.png$/);
    if (particleMatch) {
        return { bytes: buildParticleFx(particleMatch[1]), recipe: 'particle-fx-sprite-v1' };
    }

    const armorMatch = target.match(/^assets\/minecraft\/textures\/models\/armor\/([a-z]+)_layer_(1|2)(_overlay)?\.png$/);
    if (armorMatch) {
        const [, material, layerStr, overlaySuffix] = armorMatch;
        return {
            bytes: buildArmorLayer(material, Number(layerStr), Boolean(overlaySuffix)),
            recipe: 'armor-uv-sheet-v1'
        };
    }

    if (target === 'assets/minecraft/textures/entity/beacon_beam.png') {
        return { bytes: buildBeaconBeam(), recipe: 'entity-beacon-beam-v1' };
    }

    const chestMatch = target.match(/^assets\/minecraft\/textures\/entity\/chest\/(normal|trapped)_(left|right)\.png$/);
    if (chestMatch) {
        return { bytes: buildDoubleChest(chestMatch[1], chestMatch[2]), recipe: 'entity-double-chest-uv-v1' };
    }

    if (target === 'assets/minecraft/textures/environment/sun.png') {
        return { bytes: buildSun(), recipe: 'environment-sky-v1' };
    }
    if (target === 'assets/minecraft/textures/environment/moon_phases.png') {
        return { bytes: buildMoonPhases(), recipe: 'environment-sky-v1' };
    }
    if (target === 'assets/minecraft/textures/environment/rain.png') {
        return { bytes: buildRain(), recipe: 'environment-sky-v1' };
    }
    if (target === 'assets/minecraft/textures/environment/end_sky.png') {
        return { bytes: buildEndSky(), recipe: 'environment-sky-v1' };
    }

    if (target === 'assets/minecraft/textures/etf_nose.png') {
        return { bytes: buildMiscOverlay('etf_nose'), recipe: 'misc-screen-overlay-v1' };
    }

    const miscMatch = target.match(/^assets\/minecraft\/textures\/misc\/([a-z0-9_]+)\.png$/);
    if (miscMatch) {
        return { bytes: buildMiscOverlay(miscMatch[1]), recipe: 'misc-screen-overlay-v1' };
    }

    throw new Error(`Unhandled shard target: ${target}`);
}

export function buildBespokeFxArmorEnv({ outDir } = {}) {
    // Verify all 26 SGA glyphs are distinct before emitting
    const uniqueGlyphs = new Set(Object.values(SGA_GLYPHS).map((rows) => rows.join('|')));
    if (uniqueGlyphs.size !== 26) {
        throw new Error(`Expected 26 distinct SGA glyphs, got ${uniqueGlyphs.size}`);
    }

    const targets = loadShardTargets(SHARD_FILE);
    const entries = targets.map((target) => {
        const { bytes, recipe } = renderTarget(target);
        return { target, bytes, recipe };
    });

    const opts = { shard: 'fx-armor-env', producer: 'bespoke-raster', entries };
    if (outDir !== undefined) opts.outDir = outDir;
    return writeShardOutputs(opts);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const result = buildBespokeFxArmorEnv();
    console.log(JSON.stringify(result, null, 2));
}
