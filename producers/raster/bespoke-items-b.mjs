// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Bespoke 16x16 raster sprite producer for shard-3-items-b (53 item textures).
import {join} from 'node:path';
import {
    DYE_PALETTE,
    loadShardTargets,
    makeCanvas,
    makeRng,
    mixRgb,
    shadeRgb,
    writeShardOutputs
} from './pixel-canvas.mjs';

const SHARD_FILE = 'work/placeholder-shards/shard-3-items-b.json';

function addSpriteOutline(c, outlineRgb) {
    const {width, height} = c;
    const toOutline = [];
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (c.get(x, y)[3] !== 0) continue;
            const n = [
                c.get(x - 1, y)[3],
                c.get(x + 1, y)[3],
                c.get(x, y - 1)[3],
                c.get(x, y + 1)[3]
            ];
            if (n.some(a => a > 0)) toOutline.push([x, y]);
        }
    }
    for (const [x, y] of toOutline) c.put(x, y, outlineRgb, 255);
}

// ---------------------------------------------------------------------------
// 1. Pottery sherds ("pottery-sherd-v1")
// ---------------------------------------------------------------------------
function drawGrid(c, rows, palette, ox = 0, oy = 0) {
    for (let y = 0; y < rows.length; y++) {
        const row = rows[y];
        for (let x = 0; x < row.length; x++) {
            const ch = row[x];
            if (ch === '.' || ch === ' ') continue;
            const col = palette[ch];
            if (!col) continue;
            c.put(ox + x, oy + y, col, 255);
        }
    }
}

const SHERD_BASE = [
    '................',
    '....OOOOO.OOO...',
    '...OHHHHHHOHO...',
    '..OHBBBBBBBBHO..',
    '..OBBBBBBBBBBS..',
    '.OHBBBBBBBBBBBO.',
    '.OBBBBBBBBBBBBS.',
    '.OBBBBBBBBBBBBS.',
    '..OBBBBBBBBBBS..',
    '.OHBBBBBBBBBBBO.',
    '.OBBBBBBBBBBBBS.',
    '.OBBBBBBBBBBBBO.',
    '..OSBBBBBBBBBS..',
    '...OSSSSSSSSO...',
    '....OOOO.OOO....',
    '................'
];

const SHERD_MOTIFS = {
    miner: [
        '..IIIIII..',
        '.ICCCCCCI.',
        'ICCI..ICCI',
        'II.ICCI.II',
        '...ICCI...',
        '...ICCI...',
        '...ICCI...',
        '...ICCI...',
        '....II....',
        '..........'
    ],
    mourner: [
        '...III....',
        '..ICCCI...',
        '.ICCICCI..',
        '..IICCCI..',
        '..ICCCCCI.',
        '.ICCIICCI.',
        '..ICCCCCI.',
        '..ICCCCI..',
        '.ICCCIII..',
        '..........'
    ],
    plenty: [
        '..IIIIII..',
        '.ICCCCCCI.',
        'ICCCCCCCCI',
        'IIIIIIIIII',
        'ICCICCCICI',
        'ICCCIICCCI',
        'ICCCCCCCCI',
        'ICCCCCCCCI',
        '.IIIIIIII.',
        '..........'
    ],
    prize: [
        '..IIIIII..',
        '.ICCCCCCI.',
        'ICCIICCCCI',
        'ICCI.ICCCI',
        'ICCCCCCCCI',
        '.ICCCCCCI.',
        '..ICCCCI..',
        '...ICCI...',
        '....II....',
        '..........'
    ],
    sheaf: [
        '.II.II.II.',
        'ICI.IC.ICI',
        'ICCIIC.ICI',
        '.ICCCCCCI.',
        '..ICCCCI..',
        '...IIII...',
        '..ICCCCI..',
        '.ICCIICCI.',
        '.II.II.II.',
        '..........'
    ],
    shelter: [
        '...IIII...',
        '..ICCCCI..',
        '.ICCCCCCI.',
        'ICCCICCCCI',
        'ICCCCCCCCI',
        '.IIICCIII.',
        '...ICCI...',
        '...ICCI...',
        '..ICCCCI..',
        '...IIII...'
    ],
    skull: [
        '..IIIIII..',
        '.ICCCCCCI.',
        'ICCCCCCCCI',
        'ICIICCIICI',
        'ICIICCIICI',
        '.ICCIICCI.',
        '.ICCCCCCI.',
        '..ICIICI..',
        '..IIIIII..',
        '..........'
    ],
    snort: [
        '..........',
        '...IIIIII.',
        '..ICCCCCCI',
        '.ICCCICCCI',
        'ICCCCCCCCI',
        'ICCIICCCCI',
        '.IIIIIIII.',
        '..ICCI.II.',
        '..II......',
        '..........'
    ]
};

function renderPotterySherd(target, kind) {
    const c = makeCanvas(16, 16);
    drawGrid(c, SHERD_BASE, {
        O: [78, 40, 24],
        S: [112, 58, 36],
        B: [156, 88, 56],
        H: [188, 114, 76]
    });
    const grid = SHERD_MOTIFS[kind];
    if (!grid) throw new Error(`Unknown sherd motif: ${kind}`);
    drawGrid(c, grid, {
        I: [104, 52, 32],
        C: [218, 158, 108]
    }, 3, 3);
    return {bytes: c.toPNG(), recipe: 'pottery-sherd-v1'};
}

// ---------------------------------------------------------------------------
// 2. Dyed Beds ("dyed-bed-item-v1")
// ---------------------------------------------------------------------------
function renderDyedBed(target, colorName) {
    const c = makeCanvas(16, 16);
    const wool = DYE_PALETTE[colorName];
    if (!wool) throw new Error(`Unknown bed color: ${colorName}`);
    const woolTop = mixRgb(wool, [255, 255, 255], 0.14);
    const woolLight = mixRgb(wool, [255, 255, 255], 0.30);
    const woolSide = shadeRgb(wool, -34);
    const woolDeep = shadeRgb(wool, -62);

    const oak = [154, 112, 62];
    const oakLight = [186, 142, 86];
    const oakDark = [104, 70, 34];

    const pillow = [242, 244, 248];
    const pillowShade = [194, 200, 212];

    // Headboard (top-left)
    c.rect(2, 4, 2, 7, oakDark);
    c.put(2, 4, oakLight);
    c.put(3, 4, oakLight);
    c.rect(3, 5, 3, 3, oak);
    c.put(4, 5, oakLight);
    c.put(5, 5, oakLight);

    // Crisp white pillow
    c.rect(4, 5, 4, 3, pillow);
    c.put(4, 5, [252, 252, 254]);
    c.put(5, 5, [252, 252, 254]);
    c.put(6, 7, pillowShade);
    c.put(7, 7, pillowShade);

    // Angled isometric wool blanket stretching down-right
    for (let step = 0; step < 6; step++) {
        const x = 6 + step;
        const yTop = 5 + Math.floor(step / 2);
        // White sheet cuff next to pillow
        if (step === 0) {
            c.put(x, yTop, [232, 236, 242]);
            c.put(x, yTop + 1, [210, 216, 224]);
            c.put(x, yTop + 2, woolSide);
            c.put(x, yTop + 3, woolDeep);
            continue;
        }
        c.put(x, yTop, step % 2 === 1 ? woolLight : woolTop);
        c.put(x, yTop + 1, wool);
        c.put(x, yTop + 2, woolSide);
        c.put(x, yTop + 3, woolDeep);
    }
    // Right side extension of blanket
    c.put(12, 8, woolTop);
    c.put(12, 9, woolSide);
    c.put(12, 10, woolDeep);

    // Wooden bed frame rail & footboard + legs
    c.line(3, 9, 12, 12, oakDark);
    c.line(4, 9, 11, 11, oak);
    c.put(12, 10, oak);
    c.put(13, 9, oakLight);
    c.put(13, 10, oak);
    c.put(13, 11, oakDark);

    // Four bed legs
    c.put(2, 10, oakDark);
    c.put(2, 11, oakDark);
    c.put(8, 12, oakDark);
    c.put(13, 12, oakDark);

    addSpriteOutline(c, [36, 26, 20]);
    return {bytes: c.toPNG(), recipe: 'dyed-bed-item-v1'};
}

// ---------------------------------------------------------------------------
// 3. Shulker Boxes ("dyed-shulker-item-v1")
// ---------------------------------------------------------------------------
function renderShulkerBox(target, colorName) {
    const c = makeCanvas(16, 16);
    const base = colorName ? DYE_PALETTE[colorName] : [146, 102, 148];
    if (!base) throw new Error(`Unknown shulker color: ${colorName}`);

    const topFace = mixRgb(base, [255, 255, 255], 0.24);
    const topRim = mixRgb(base, [255, 255, 255], 0.42);
    const leftFace = base;
    const rightFace = shadeRgb(base, -26);
    const seamDark = mixRgb(shadeRgb(base, -80), [24, 16, 28], 0.45);
    const lowerLeft = shadeRgb(base, -18);
    const lowerRight = shadeRgb(base, -44);
    const outline = mixRgb(shadeRgb(base, -98), [22, 16, 26], 0.45);

    // Top isometric lid diamond (y: 2..6, x: 2..13)
    const lidRows = [
        [6, 9],
        [4, 11],
        [2, 13],
        [2, 13],
        [4, 11]
    ];
    for (let i = 0; i < lidRows.length; i++) {
        const y = 2 + i;
        const [x0, x1] = lidRows[i];
        for (let x = x0; x <= x1; x++) {
            c.put(x, y, y === 2 || x === x0 ? topRim : topFace);
        }
    }
    // Spiral / square center seal on top lid
    c.boxOutline(6, 3, 4, 3, shadeRgb(base, -22));
    c.put(7, 4, topRim);
    c.put(8, 4, topRim);

    // Upper shell walls (y: 6..9)
    for (let y = 6; y <= 9; y++) {
        const xStart = y === 6 ? 2 : 2;
        const xEnd = 13;
        for (let x = xStart; x <= xEnd; x++) {
            if (y === 6 && x >= 4 && x <= 11) continue; // keep lid front edge
            const isLeft = x < 8;
            c.put(x, y, isLeft ? leftFace : rightFace);
        }
    }
    // Front vertical ridge on upper lid
    c.put(7, 6, topRim);
    c.put(8, 6, topRim);
    c.put(7, 7, mixRgb(leftFace, topRim, 0.35));
    c.put(8, 7, mixRgb(rightFace, topRim, 0.35));

    // Crenellated mid-shell overlap seam (y: 8..9)
    for (let x = 2; x <= 13; x++) {
        const tooth = (x % 2 === 0);
        c.put(x, tooth ? 9 : 8, seamDark);
        if (tooth) {
            c.put(x, 8, x < 8 ? leftFace : rightFace);
        } else {
            c.put(x, 9, x < 8 ? lowerLeft : lowerRight);
        }
    }

    // Lower shell walls (y: 10..13), slightly tapered bottom
    for (let y = 10; y <= 13; y++) {
        const inset = y === 13 ? 4 : 3;
        for (let x = inset; x <= 15 - inset; x++) {
            let rgb = x < 8 ? lowerLeft : lowerRight;
            if (y === 13) rgb = seamDark;
            c.put(x, y, rgb);
        }
    }
    c.put(7, 13, seamDark);
    c.put(8, 13, seamDark);

    addSpriteOutline(c, outline);
    return {bytes: c.toPNG(), recipe: 'dyed-shulker-item-v1'};
}

// ---------------------------------------------------------------------------
// 4. Music Discs ("music-disc-v1")
// ---------------------------------------------------------------------------
function renderMusicDisc(target, discId) {
    const c = makeCanvas(16, 16);
    const styles = {
        '5': {
            vinyl: [28, 36, 44],
            groove: [40, 52, 62],
            sheen: [66, 94, 108],
            labelA: [42, 212, 218],
            labelB: [18, 126, 146],
            cracked: true
        },
        otherside: {
            vinyl: [30, 32, 38],
            groove: [44, 48, 56],
            sheen: [76, 84, 96],
            labelA: [56, 206, 98],
            labelB: [64, 178, 232],
            splitRing: true
        },
        pigstep: {
            vinyl: [86, 24, 30],
            groove: [58, 16, 22],
            sheen: [138, 48, 54],
            labelA: [246, 198, 58],
            labelB: [198, 134, 28]
        },
        relic: {
            vinyl: [138, 72, 46],
            groove: [96, 48, 30],
            sheen: [184, 104, 68],
            labelA: [48, 184, 168],
            labelB: [28, 118, 112]
        }
    };
    const st = styles[discId];
    if (!st) throw new Error(`Unknown music disc: ${discId}`);

    const cx = 7.5;
    const cy = 7.5;
    for (let y = 1; y <= 14; y++) {
        for (let x = 1; x <= 14; x++) {
            const dx = x - cx;
            const dy = y - cy;
            const r = Math.sqrt((dx / 6.3) ** 2 + (dy / 5.4) ** 2);
            if (r > 1.0) continue;
            // Cracked notch on disc 5
            if (st.cracked && ((x === 12 && y === 4) || (x === 3 && y === 10))) continue;

            if (r > 0.88) {
                c.put(x, y, shadeRgb(st.vinyl, -18));
            } else if (r > 0.40) {
                // Groove rings + diagonal specular sheen
                const diag = (dx * dy > 0 && Math.abs(dx + dy) > 1.5);
                let rgb = r > 0.62 && r < 0.74 ? st.groove : st.vinyl;
                if (diag && (dx < 0 && dy < 0 || dx > 0 && dy > 0)) {
                    rgb = mixRgb(rgb, st.sheen, 0.65);
                }
                c.put(x, y, rgb);
            } else if (r > 0.16) {
                const useB = st.splitRing ? (y > 7) : (r > 0.28);
                c.put(x, y, useB ? st.labelB : st.labelA);
            } else {
                // Transparent spindle hole
                c.put(x, y, [0, 0, 0], 0);
            }
        }
    }
    if (st.cracked) {
        // Subtle cyan sculk fissure across upper-right
        c.put(10, 4, st.labelB);
        c.put(11, 5, st.labelA);
    }
    return {bytes: c.toPNG(), recipe: 'music-disc-v1'};
}

// ---------------------------------------------------------------------------
// 5. Smithing Templates ("smithing-template-v1")
// ---------------------------------------------------------------------------
function renderSmithingTemplate(target, kind) {
    const c = makeCanvas(16, 16);
    const palettes = {
        netherite_upgrade: {
            body: [68, 42, 46],
            hi: [104, 62, 68],
            lo: [42, 24, 28],
            inlayA: [204, 54, 62],
            inlayB: [132, 224, 232]
        },
        raiser_armor_trim: {
            body: [164, 114, 82],
            hi: [204, 148, 110],
            lo: [106, 68, 46],
            inlayA: [62, 188, 174],
            inlayB: [236, 190, 68]
        },
        shaper_armor_trim: {
            body: [176, 134, 88],
            hi: [212, 168, 116],
            lo: [114, 80, 46],
            inlayA: [56, 176, 168],
            inlayB: [238, 196, 74]
        }
    };
    const p = palettes[kind];
    if (!p) throw new Error(`Unknown smithing template: ${kind}`);

    // Beveled stone/netherrack tablet (x: 2..13, y: 1..14)
    c.rect(2, 1, 12, 14, p.body);
    // Cut corners for beveled tablet look
    for (const [cx, cy] of [[2, 1], [13, 1], [2, 14], [13, 14]]) {
        c.put(cx, cy, [0, 0, 0], 0);
    }
    // Top/left bevel highlight & bottom/right shadow
    c.line(3, 1, 12, 1, p.hi);
    c.line(2, 2, 2, 13, p.hi);
    c.line(3, 14, 12, 14, p.lo);
    c.line(13, 2, 13, 13, p.lo);
    c.boxOutline(3, 2, 10, 12, shadeRgb(p.lo, 10));

    if (kind === 'netherite_upgrade') {
        // Upward crimson upgrade arrow + cyan diamond core
        c.line(7, 4, 8, 4, p.inlayA);
        c.line(6, 5, 9, 5, p.inlayA);
        c.line(5, 6, 10, 6, p.inlayA);
        c.rect(7, 7, 2, 5, p.inlayA);
        c.put(7, 9, p.inlayB);
        c.put(8, 9, p.inlayB);
        c.rect(5, 11, 6, 1, p.inlayA);
    } else if (kind === 'raiser_armor_trim') {
        // Raised shoulder/chestplate trim channels
        c.rect(5, 4, 6, 1, p.inlayB);
        c.rect(4, 5, 2, 3, p.inlayA);
        c.rect(10, 5, 2, 3, p.inlayA);
        c.rect(6, 6, 4, 2, p.inlayB);
        c.rect(5, 9, 6, 1, p.inlayA);
        c.rect(6, 11, 4, 1, p.inlayB);
    } else {
        // Geometric chisel & bracket trim channels
        c.rect(4, 4, 8, 1, p.inlayA);
        c.rect(4, 5, 1, 6, p.inlayA);
        c.rect(11, 5, 1, 6, p.inlayA);
        c.rect(6, 6, 4, 2, p.inlayB);
        c.rect(7, 8, 2, 2, p.inlayB);
        c.rect(4, 11, 8, 1, p.inlayA);
    }

    addSpriteOutline(c, [28, 20, 22]);
    return {bytes: c.toPNG(), recipe: 'smithing-template-v1'};
}

// ---------------------------------------------------------------------------
// 6. Banner Pattern Scrolls ("banner-pattern-scroll-v1")
// ---------------------------------------------------------------------------
function renderBannerPattern(target, emblem) {
    const c = makeCanvas(16, 16);
    const paper = [226, 206, 162];
    const paperHi = [244, 230, 194];
    const paperMid = [194, 170, 124];
    const rollDark = [142, 118, 82];
    const ink = [56, 42, 34];

    // Top cylindrical scroll bar
    c.rect(2, 2, 12, 3, paperMid);
    c.line(3, 2, 12, 2, paperHi);
    c.line(2, 4, 13, 4, rollDark);
    c.put(2, 3, rollDark);
    c.put(13, 3, rollDark);

    // Open central parchment sheet
    c.rect(3, 5, 10, 6, paper);
    c.line(3, 5, 3, 10, paperMid);
    c.line(12, 5, 12, 10, paperMid);

    // Bottom cylindrical scroll bar
    c.rect(2, 11, 12, 3, paperMid);
    c.line(3, 11, 12, 11, paperHi);
    c.line(2, 13, 13, 13, rollDark);
    c.put(2, 12, rollDark);
    c.put(13, 12, rollDark);

    // Dark ink emblem on parchment (x: 4..11, y: 5..10)
    const inkPts = {
        mojang: [
            [5, 6], [6, 6], [9, 6], [10, 6],
            [5, 7], [7, 7], [8, 7], [10, 7],
            [6, 8], [7, 8], [8, 8], [9, 8],
            [5, 9], [10, 9]
        ],
        piglin: [
            [5, 6], [6, 6], [7, 6], [8, 6], [9, 6], [10, 6],
            [5, 7], [10, 7],
            [5, 8], [6, 8], [9, 8], [10, 8],
            [4, 9], [5, 9], [6, 9], [7, 9], [8, 9], [9, 9], [10, 9], [11, 9]
        ],
        skull: [
            [6, 6], [7, 6], [8, 6], [9, 6],
            [6, 7], [9, 7],
            [7, 8], [8, 8],
            [5, 9], [7, 9], [8, 9], [10, 9]
        ]
    }[emblem];
    if (!inkPts) throw new Error(`Unknown banner emblem: ${emblem}`);
    for (const [x, y] of inkPts) c.put(x, y, ink);

    addSpriteOutline(c, [84, 64, 40]);
    return {bytes: c.toPNG(), recipe: 'banner-pattern-scroll-v1'};
}

// ---------------------------------------------------------------------------
// 7. Individual Bespoke Items ("bespoke-item-sprite-v1")
// ---------------------------------------------------------------------------
function renderPhantomMembrane() {
    const c = makeCanvas(16, 16);
    const body = [226, 222, 238];
    const light = [244, 242, 252];
    const vein = [184, 174, 208];
    const edge = [134, 124, 162];

    const rows = [
        [8, 12],
        [5, 13],
        [3, 13],
        [2, 13],
        [2, 12],
        [3, 11],
        [3, 9],
        [4, 7]
    ];
    for (let i = 0; i < rows.length; i++) {
        const y = 3 + i;
        const [x0, x1] = rows[i];
        for (let x = x0; x <= x1; x++) {
            const isTop = (i <= 1 || x === x0);
            const alpha = (i >= 4 && x > x0 + 1 && x < x1) ? 215 : 245;
            c.put(x, y, isTop ? light : body, alpha);
        }
    }
    // Wing rib veins
    c.line(12, 4, 4, 9, vein);
    c.line(11, 6, 7, 10, vein);
    c.line(9, 4, 4, 6, vein);
    // Scalloped lower edge accent
    c.put(5, 11, edge);
    c.put(9, 9, edge);
    c.put(12, 7, edge);
    addSpriteOutline(c, edge);
    return c.toPNG();
}

function drawIronBucketBase(c) {
    const rim = [204, 212, 222];
    const metal = [168, 176, 186];
    const shade = [112, 120, 130];
    const dark = [66, 72, 82];

    // Bucket bowl (y: 5..13)
    c.rect(3, 5, 10, 2, rim);
    c.rect(4, 7, 8, 5, metal);
    c.rect(5, 12, 6, 2, shade);
    // Left highlight & right shading
    c.line(4, 7, 4, 11, rim);
    c.line(10, 7, 10, 11, shade);
    c.line(11, 7, 11, 11, dark);
    c.line(3, 6, 12, 6, shade);
    c.line(5, 13, 10, 13, dark);
    // Bail handle nubs
    c.put(3, 4, dark);
    c.put(12, 4, dark);
}

function renderPowderSnowBucket() {
    const c = makeCanvas(16, 16);
    drawIronBucketBase(c);
    // Fluffy powder snow crest at top
    const snow = [248, 252, 255];
    const snowShade = [196, 218, 236];
    c.rect(4, 3, 8, 3, snow);
    c.rect(5, 2, 6, 1, snow);
    c.put(6, 5, snowShade);
    c.put(8, 5, snowShade);
    c.put(10, 4, snowShade);
    c.put(7, 6, snow);
    c.put(8, 6, snow);
    addSpriteOutline(c, [52, 58, 68]);
    return c.toPNG();
}

function renderTadpoleBucket() {
    const c = makeCanvas(16, 16);
    drawIronBucketBase(c);
    // Water surface
    const water = [54, 136, 222];
    const ripple = [126, 196, 248];
    c.rect(4, 4, 8, 2, water);
    c.put(5, 4, ripple);
    c.put(10, 4, ripple);
    // Tiny dark tadpole swimming at top
    c.rect(6, 3, 3, 2, [68, 52, 40]);
    c.put(7, 3, [232, 226, 196]); // tiny eye highlight
    c.line(9, 4, 11, 5, [86, 68, 54]); // tail
    addSpriteOutline(c, [46, 52, 62]);
    return c.toPNG();
}

function renderRabbitHide() {
    const c = makeCanvas(16, 16);
    const tan = [188, 146, 102];
    const dark = [146, 106, 68];
    const cream = [222, 188, 144];
    // Central pelt
    c.rect(4, 3, 8, 10, tan);
    // Four stretched paw tabs
    c.rect(2, 3, 2, 2, dark);
    c.rect(12, 3, 2, 2, dark);
    c.rect(2, 11, 2, 2, dark);
    c.rect(12, 11, 2, 2, dark);
    // Inner cream fluff
    c.rect(6, 5, 4, 6, cream);
    // Tail & neck notches
    c.put(7, 3, [0, 0, 0], 0);
    c.put(8, 3, [0, 0, 0], 0);
    c.put(7, 12, dark);
    c.put(8, 12, dark);
    addSpriteOutline(c, [88, 58, 34]);
    return c.toPNG();
}

function renderRecoveryCompass() {
    const c = makeCanvas(16, 16);
    const bezel = [42, 62, 74];
    const bezelHi = [74, 108, 118];
    const face = [18, 24, 34];
    const echo = [64, 236, 236];
    const echoDim = [28, 124, 136];

    c.disc(7.5, 7.5, 5.8, bezel);
    c.disc(7.5, 7.5, 4.3, face);
    // Rim highlight + sculk cardinal ticks
    for (const [x, y] of [[7, 2], [8, 2], [7, 13], [8, 13], [2, 7], [2, 8], [13, 7], [13, 8]]) {
        c.put(x, y, bezelHi);
    }
    c.put(7, 3, echoDim);
    c.put(8, 3, echoDim);
    // Glowing echo-cyan compass needle
    c.line(8, 7, 10, 4, echo);
    c.put(7, 7, [202, 255, 255]);
    c.line(7, 8, 5, 10, echoDim);
    addSpriteOutline(c, [14, 18, 24]);
    return c.toPNG();
}

function renderScute() {
    const c = makeCanvas(16, 16);
    const base = [58, 158, 78];
    const hi = [104, 206, 116];
    const ridge = [34, 102, 48];
    const cx = 7.5, cy = 7.5;
    for (let y = 3; y <= 12; y++) {
        for (let x = 2; x <= 13; x++) {
            const d = ((x - cx) / 5.5) ** 2 + ((y - cy) / 4.5) ** 2;
            if (d <= 1.0) {
                c.put(x, y, d < 0.35 && y < 7 ? hi : base);
            }
        }
    }
    // Hexagonal scute plate seams
    c.line(5, 5, 10, 5, ridge);
    c.line(4, 8, 11, 8, ridge);
    c.line(7, 3, 7, 11, ridge);
    addSpriteOutline(c, [20, 64, 30]);
    return c.toPNG();
}

function renderTurtleHelmet() {
    const c = makeCanvas(16, 16);
    const base = [58, 158, 78];
    const hi = [104, 208, 118];
    const ridge = [34, 104, 48];
    // Dome helmet silhouette (y: 3..12, x: 2..13)
    for (let y = 3; y <= 12; y++) {
        for (let x = 2; x <= 13; x++) {
            const dx = (x - 7.5) / 5.6;
            const dy = (y - 9.5) / 6.2;
            if (y <= 9 && dx * dx + dy * dy <= 1.05) {
                c.put(x, y, y <= 5 && x >= 4 && x <= 10 ? hi : base);
            } else if (y > 9 && (x <= 4 || x >= 11)) {
                c.put(x, y, base);
            }
        }
    }
    // Scute seam lines on dome
    c.line(4, 6, 11, 6, ridge);
    c.line(7, 3, 7, 8, ridge);
    c.line(5, 8, 10, 8, ridge);
    addSpriteOutline(c, [20, 64, 30]);
    return c.toPNG();
}

function renderSeaLantern() {
    const c = makeCanvas(16, 16);
    const bracketTop = [64, 126, 118];
    const bracketLeft = [64, 126, 118];
    const bracketRight = [46, 98, 92];
    const frameLeft = [104, 178, 168];
    const frameRight = [78, 146, 138];
    const aquaTop = [226, 252, 246];
    const aquaFacet = [172, 232, 224];
    const aquaCore = [242, 255, 252];
    const aquaRight = [194, 240, 232];
    const aquaRightFacet = [138, 206, 198];

    // Isometric 3D cube:
    // Top diamond face (y: 1..5, x: 2..13)
    const topRows = [
        [1, 6, 9],
        [2, 4, 11],
        [3, 2, 13],
        [4, 4, 11],
        [5, 6, 9]
    ];
    for (const [y, x0, x1] of topRows) {
        for (let x = x0; x <= x1; x++) {
            const isCorner = (y === 1 || y === 5 || x <= 3 || x >= 12);
            const isRim = (y === 2 && (x <= 5 || x >= 10)) || (y === 4 && (x <= 5 || x >= 10));
            let rgb = aquaTop;
            if (isCorner) rgb = bracketTop;
            else if (isRim) rgb = aquaFacet;
            else if (y === 3 && x >= 6 && x <= 9) rgb = aquaCore;
            c.put(x, y, rgb);
        }
    }

    // Left face (x: 2..7, y: 4..13) & right shaded face (x: 8..13, y: 4..13)
    for (let dx = 0; dx < 6; dx++) {
        const yOff = Math.floor(dx / 2);
        const y0 = 4 + yOff;
        const y1 = 11 + yOff;
        const xl = 2 + dx;
        const xr = 13 - dx;

        for (let y = y0; y <= y1; y++) {
            const row = y - y0; // 0..7
            const inCorner = (dx <= 1 || dx >= 4) && (row <= 1 || row >= 6);
            const inBorder = (dx === 0 || dx === 5 || row === 0 || row === 7);
            const inCore = (dx >= 2 && dx <= 3 && row >= 2 && row <= 5);

            // Left face
            let rgbL = aquaFacet;
            if (inCorner) rgbL = bracketLeft;
            else if (inBorder) rgbL = frameLeft;
            else if (inCore) rgbL = (row >= 3 && row <= 4) ? aquaCore : aquaTop;
            c.put(xl, y, rgbL);

            // Right shaded face
            let rgbR = aquaRightFacet;
            if (inCorner) rgbR = bracketRight;
            else if (inBorder) rgbR = frameRight;
            else if (inCore) rgbR = (row >= 3 && row <= 4) ? aquaTop : aquaRight;
            c.put(xr, y, rgbR);
        }
    }

    addSpriteOutline(c, [24, 54, 52]);
    return c.toPNG();
}

function renderShield() {
    const c = makeCanvas(16, 16);
    const iron = [122, 128, 138];
    const ironHi = [184, 190, 202];
    const ironDark = [68, 72, 80];
    const oak = [156, 114, 64];
    const oakDark = [122, 86, 44];

    c.rect(3, 2, 10, 12, iron);
    c.rect(4, 3, 8, 10, oak);
    // Vertical oak plank seams
    c.line(6, 3, 6, 12, oakDark);
    c.line(9, 3, 9, 12, oakDark);
    // Taper bottom corner
    c.put(3, 13, [0, 0, 0], 0);
    c.put(12, 13, [0, 0, 0], 0);
    c.put(4, 12, ironDark);
    c.put(11, 12, ironDark);
    // Iron rim highlights & rivets
    c.line(3, 2, 12, 2, ironHi);
    c.line(3, 2, 3, 12, ironHi);
    c.put(4, 3, ironHi);
    c.put(11, 3, ironHi);
    c.put(4, 11, ironHi);
    c.put(11, 11, ironHi);
    // Center iron boss
    c.rect(7, 6, 2, 3, ironDark);
    c.put(7, 6, ironHi);

    addSpriteOutline(c, [36, 38, 44]);
    return c.toPNG();
}

function renderArrow(spectral) {
    const c = makeCanvas(16, 16);
    const shaft = spectral ? [196, 158, 92] : [138, 96, 54];
    const feather = [238, 242, 248];
    const featherShade = [182, 190, 206];
    const head = spectral ? [252, 214, 68] : [204, 72, 196];
    const headHi = spectral ? [255, 246, 164] : [242, 146, 236];
    const headDark = spectral ? [176, 128, 28] : [116, 34, 116];

    // Diagonal shaft
    c.line(3, 12, 10, 5, shaft);
    // Fletching at bottom-left
    c.put(2, 11, feather);
    c.put(3, 11, feather);
    c.put(2, 12, featherShade);
    c.put(3, 13, featherShade);
    c.put(4, 13, feather);
    c.put(4, 12, featherShade);
    // Arrowhead at top-right
    c.rect(10, 3, 3, 3, head);
    c.put(12, 3, headHi);
    c.put(13, 2, headHi);
    c.put(9, 4, headDark);
    c.put(11, 6, headDark);

    addSpriteOutline(c, [48, 36, 32]);
    return c.toPNG();
}

function renderTootingGoatHorn() {
    const c = makeCanvas(16, 16);
    const horn = [68, 70, 76];
    const hornDark = [42, 44, 50];
    const ridge = [104, 108, 116];
    const rim = [164, 154, 138];
    const tip = [208, 196, 174];

    // Curved horn from wide bell (top-right) to tapered tip (bottom-left)
    const span = [
        [9, 2, 13, 4],
        [8, 4, 12, 6],
        [7, 5, 11, 7],
        [6, 7, 10, 9],
        [5, 8, 8, 10],
        [4, 10, 7, 11],
        [3, 11, 5, 12]
    ];
    for (let i = 0; i < span.length; i++) {
        const [x0, y0, x1, y1] = span[i];
        for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
                let rgb = (i % 2 === 1) ? ridge : horn;
                if (y === y1) rgb = hornDark;
                c.put(x, y, rgb);
            }
        }
    }
    // Mouthpiece opening & pale tip
    c.line(10, 2, 13, 4, rim);
    c.put(12, 3, [28, 28, 32]);
    c.put(2, 12, tip);
    c.put(3, 12, tip);
    c.put(3, 11, tip);

    addSpriteOutline(c, [24, 24, 28]);
    return c.toPNG();
}

function renderTorch() {
    const c = makeCanvas(16, 16);
    const wood = [138, 96, 52];
    const woodDark = [92, 60, 30];
    const coal = [54, 48, 46];
    const orange = [238, 112, 28];
    const gold = [252, 198, 56];
    const core = [255, 248, 178];

    // Stick (y: 7..14)
    c.rect(7, 7, 2, 8, wood);
    c.line(8, 7, 8, 14, woodDark);
    // Ember collar
    c.rect(7, 6, 2, 1, coal);
    // Flame (y: 1..5)
    c.rect(6, 3, 4, 3, orange);
    c.rect(7, 2, 2, 4, gold);
    c.put(7, 1, orange);
    c.put(8, 2, orange);
    c.put(7, 4, core);
    c.put(8, 4, core);
    c.put(7, 5, core);

    addSpriteOutline(c, [46, 30, 18]);
    return c.toPNG();
}

function renderTrialKey() {
    const c = makeCanvas(16, 16);
    const bronze = [186, 118, 64];
    const bronzeHi = [226, 162, 98];
    const patina = [72, 168, 142];
    const patinaDark = [42, 112, 96];

    // Ornate trial skull/ring bow (y: 2..6, x: 5..10)
    c.rect(5, 2, 6, 5, patina);
    c.rect(6, 2, 4, 1, bronzeHi);
    c.put(6, 4, patinaDark); // skull eyes
    c.put(9, 4, patinaDark);
    c.line(7, 6, 8, 6, bronze);
    // Key shaft (y: 7..13)
    c.rect(7, 7, 2, 7, bronze);
    c.line(7, 7, 7, 13, bronzeHi);
    // Key teeth
    c.rect(9, 10, 2, 1, patina);
    c.rect(9, 12, 3, 1, bronzeHi);
    c.put(11, 13, patinaDark);

    addSpriteOutline(c, [34, 44, 40]);
    return c.toPNG();
}

function renderTrident() {
    const c = makeCanvas(16, 16);
    const teal = [48, 122, 116];
    const tealDark = [28, 76, 74];
    const prong = [166, 234, 224];
    const prongHi = [226, 252, 248];

    // Diagonal shaft from bottom-left (2,13) to fork collar (9,6)
    c.line(2, 13, 9, 6, teal);
    c.put(3, 13, tealDark);
    c.put(4, 12, tealDark);
    // Fork collar
    c.rect(8, 5, 3, 3, teal);
    c.put(9, 6, prong);
    // Three sharp prongs pointing up-right
    // Center prong
    c.line(10, 5, 13, 2, prong);
    c.put(13, 2, prongHi);
    // Top-left prong
    c.line(8, 5, 8, 3, teal);
    c.line(8, 3, 10, 1, prong);
    c.put(10, 1, prongHi);
    // Bottom-right prong
    c.line(10, 7, 12, 7, teal);
    c.line(12, 7, 14, 5, prong);
    c.put(14, 5, prongHi);

    addSpriteOutline(c, [20, 48, 48]);
    return c.toPNG();
}

const BESPOKE_ITEMS = {
    phantom_membrane: renderPhantomMembrane,
    powder_snow_bucket: renderPowderSnowBucket,
    rabbit_hide: renderRabbitHide,
    recovery_compass: renderRecoveryCompass,
    scute: renderScute,
    sea_lantern: renderSeaLantern,
    shield: renderShield,
    spectral_arrow: () => renderArrow(true),
    tadpole_bucket: renderTadpoleBucket,
    tipped_arrow: () => renderArrow(false),
    tooting_goat_horn: renderTootingGoatHorn,
    torch: renderTorch,
    trial_key: renderTrialKey,
    trident: renderTrident,
    turtle_helmet: renderTurtleHelmet
};

function renderTarget(target) {
    const name = target.split('/').pop().replace(/\.png$/i, '');

    if (name.endsWith('_pottery_sherd')) {
        return renderPotterySherd(target, name.replace(/_pottery_sherd$/, ''));
    }
    if (name.endsWith('_bed')) {
        return renderDyedBed(target, name.replace(/_bed$/, ''));
    }
    if (name === 'shulker_box') {
        return renderShulkerBox(target, null);
    }
    if (name.endsWith('_shulker_box')) {
        return renderShulkerBox(target, name.replace(/_shulker_box$/, ''));
    }
    if (name.startsWith('music_disc_')) {
        return renderMusicDisc(target, name.replace(/^music_disc_/, ''));
    }
    if (name.endsWith('_smithing_template')) {
        return renderSmithingTemplate(target, name.replace(/_smithing_template$/, ''));
    }
    if (name.endsWith('_banner_pattern')) {
        return renderBannerPattern(target, name.replace(/_banner_pattern$/, ''));
    }
    const bespoke = BESPOKE_ITEMS[name];
    if (bespoke) {
        return {bytes: bespoke(), recipe: 'bespoke-item-sprite-v1'};
    }
    throw new Error(`Unhandled shard-3-items-b target: ${target}`);
}

export function buildBespokeItemsB({outDir} = {}) {
    const targets = loadShardTargets(SHARD_FILE);
    const entries = targets.map(target => {
        const {bytes, recipe} = renderTarget(target);
        return {target, bytes, recipe};
    });
    return writeShardOutputs({
        shard: 'items-b',
        producer: 'bespoke-raster',
        entries,
        ...(outDir ? {outDir} : {})
    });
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('bespoke-items-b.mjs')) {
    const result = buildBespokeItemsB();
    console.log(JSON.stringify(result, null, 2));
}
