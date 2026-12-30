// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Bespoke entity UV raster producer for shard "core-entities-b"
// (237 entity UV textures from work/mega-wave-20261226/shard-3-entities-b.json).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    DYE_PALETTE,
    makeCanvas,
    makeRng,
    shadeRgb,
    writeExpansionOutputs
} from './pixel-canvas.mjs';
import { decodePNG } from './png.mjs';
import { repoRoot } from '../../scripts/config.mjs';

const SHARD_FILE = 'work/mega-wave-20261226/shard-3-entities-b.json';
const RECEIPT_DIR = 'work/mega-wave-20261226';

// ---------------------------------------------------------------------------
// Shared UV & Pixel Art Primitives
// ---------------------------------------------------------------------------

function loadEntitySpecs() {
    const raw = JSON.parse(readFileSync(join(repoRoot, SHARD_FILE), 'utf8'));
    return raw.targets || [];
}

function paintTexturedRect(c, x0, y0, w, h, baseRgb, rng, amp = 10, borderDark = 0) {
    if (w <= 0 || h <= 0) return;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const isEdge = borderDark > 0 && (x === 0 || y === 0 || x === w - 1 || y === h - 1);
            const delta = Math.round((rng() - 0.5) * 2 * amp) - (isEdge ? borderDark : 0);
            c.put(x0 + x, y0 + y, shadeRgb(baseRgb, delta), 255);
        }
    }
}

/**
 * Standard Minecraft cuboid box UV mapper.
 * faces can supply per-face RGB, { rgb, amp, border } or callback(fx, fy, fw, fh, ox, oy).
 */
function paintBoxUV(c, u, v, w, h, d, faces, rng, scale = 1) {
    const su = Math.round(u * scale);
    const sv = Math.round(v * scale);
    const sw = Math.max(1, Math.round(w * scale));
    const sh = Math.max(1, Math.round(h * scale));
    const sd = Math.max(1, Math.round(d * scale));

    const regions = {
        top: [su + sd, sv, sw, sd],
        bottom: [su + sd + sw, sv, sw, sd],
        right: [su, sv + sd, sd, sh],
        front: [su + sd, sv + sd, sw, sh],
        left: [su + sd + sw, sv + sd, sd, sh],
        back: [su + sd + sw + sd, sv + sd, sw, sh]
    };

    const defaultSpec = faces.all || faces.front;
    for (const [key, [rx, ry, rw, rh]] of Object.entries(regions)) {
        const spec = faces[key] !== undefined ? faces[key] : defaultSpec;
        if (!spec) continue;
        if (typeof spec === 'function') {
            spec(rx, ry, rw, rh, c);
        } else if (Array.isArray(spec)) {
            const shadeOffset = key === 'top' ? 12 : key === 'bottom' ? -18 : key === 'back' ? -10 : key === 'left' || key === 'right' ? -4 : 0;
            paintTexturedRect(c, rx, ry, rw, rh, shadeRgb(spec, shadeOffset), rng, 8, 0);
        } else if (spec && spec.rgb) {
            paintTexturedRect(c, rx, ry, rw, rh, spec.rgb, rng, spec.amp ?? 8, spec.border ?? 0);
        }
    }
}

// ---------------------------------------------------------------------------
// 1. Shields (41 shield/* + 2 shield_base*.png = 43 files, 64x64)
// ---------------------------------------------------------------------------

function renderShieldBase(withPattern) {
    const c = makeCanvas(64, 64);
    const rng = makeRng(withPattern ? 'shield_base' : 'shield_base_nopattern');
    const oak = [164, 126, 74];
    const oakDark = [118, 86, 46];
    const iron = [168, 174, 182];
    const ironDark = [104, 108, 118];
    const ironLight = [212, 218, 226];

    // Plate cuboid 12x22x1 at (0,0) -> top (1,0,12,1), bottom (13,0,12,1), right (0,1,1,22), front (1,1,12,22), left (13,1,1,22), back (14,1,12,22)
    paintTexturedRect(c, 1, 0, 12, 1, iron, rng, 8);
    paintTexturedRect(c, 13, 0, 12, 1, ironDark, rng, 8);
    paintTexturedRect(c, 0, 1, 1, 22, iron, rng, 8);
    paintTexturedRect(c, 13, 1, 1, 22, ironDark, rng, 8);

    // Front plate (x=1..12, y=1..22)
    for (let y = 1; y <= 22; y++) {
        for (let x = 1; x <= 12; x++) {
            const isRim = x === 1 || x === 12 || y === 1 || y === 22;
            if (isRim) {
                const isCorner = (x === 1 || x === 12) && (y === 1 || y === 22);
                const isTopLeft = x === 1 || y === 1;
                const col = isCorner ? ironLight : shadeRgb(isTopLeft ? iron : ironDark, Math.round((rng() - 0.5) * 14));
                c.put(x, y, col, 255);
            } else if (withPattern) {
                // Primed light linen/oak canvas ready for banner pattern overlay
                const plank = (x % 3 === 0) ? -10 : 0;
                c.put(x, y, shadeRgb([214, 198, 166], plank + Math.round((rng() - 0.5) * 10)), 255);
            } else {
                // Rich oak planks with vertical grain & iron rivets
                const seam = x === 4 || x === 8;
                const grain = Math.sin(y * 0.7 + x * 1.4) * 8;
                const base = seam ? oakDark : oak;
                c.put(x, y, shadeRgb(base, grain + Math.round((rng() - 0.5) * 10)), 255);
            }
        }
    }
    // Iron rivets on front rim
    for (const [rx, ry] of [[2, 2], [11, 2], [2, 11], [11, 11], [2, 21], [11, 21]]) {
        c.put(rx, ry, ironLight, 255);
    }

    // Back plate (x=14..25, y=1..22)
    for (let y = 1; y <= 22; y++) {
        for (let x = 14; x <= 25; x++) {
            const isRim = x === 14 || x === 25 || y === 1 || y === 22;
            const isBrace = y === 6 || y === 17;
            if (isRim || isBrace) {
                c.put(x, y, shadeRgb(ironDark, Math.round((rng() - 0.5) * 12)), 255);
            } else {
                const seam = (x - 14) % 4 === 0;
                c.put(x, y, shadeRgb(seam ? oakDark : oak, Math.round((rng() - 0.5) * 12)), 255);
            }
        }
    }

    // Handle cuboid 2x6x6 at (26, 0)
    paintBoxUV(c, 26, 0, 2, 6, 6, {
        top: oakDark,
        bottom: oakDark,
        right: oak,
        front: ironDark,
        left: oak,
        back: oakDark
    }, rng, 1);

    return c.toPNG();
}

function renderShieldPattern(patternName) {
    const c = makeCanvas(64, 64);
    const W = 12; // x=1..12
    const H = 20; // y=1..20
    const ox = 1;
    const oy = 1;

    const setMask = (px, py, lum = 255, alpha = 255) => {
        if (px < 0 || px >= W || py < 0 || py >= H) return;
        c.put(ox + px, oy + py, [lum, lum, lum], alpha);
    };
    const fillMask = (pred, lumFn = () => 255) => {
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const res = pred(x, y);
                if (!res) continue;
                if (typeof res === 'number') setMask(x, y, 255, res);
                else setMask(x, y, lumFn(x, y), 255);
            }
        }
    };

    const drawMaskGrid = (rows) => {
        const yOff = Math.floor((H - rows.length) / 2);
        const xOff = Math.floor((W - rows[0].length) / 2);
        for (let y = 0; y < rows.length; y++) {
            for (let x = 0; x < rows[y].length; x++) {
                const ch = rows[y][x];
                if (ch === '#') setMask(xOff + x, yOff + y, 255, 255);
                else if (ch === '+') setMask(xOff + x, yOff + y, 224, 255);
            }
        }
    };

    switch (patternName) {
        case 'base':
            fillMask(() => true, (x, y) => ((x + y) % 2 === 0 ? 255 : 246));
            break;
        case 'border':
            fillMask((x, y) => x < 2 || x >= W - 2 || y < 2 || y >= H - 2);
            break;
        case 'curly_border':
            fillMask((x, y) => {
                if (x === 0 || x === W - 1 || y === 0 || y === H - 1) return true;
                if (x === 1 && y % 2 === 0) return true;
                if (x === W - 2 && y % 2 === 1) return true;
                if (y === 1 && x % 2 === 0) return true;
                if (y === H - 2 && x % 2 === 1) return true;
                return false;
            });
            break;
        case 'bricks':
            fillMask((x, y) => {
                if (y % 4 === 0) return false;
                const row = Math.floor(y / 4);
                const shifted = (x + (row % 2) * 3) % 6;
                return shifted !== 0;
            }, (x, y) => ((y % 4 === 1) ? 255 : 238));
            break;
        case 'circle':
            fillMask((x, y) => {
                const dx = (x - 5.5) / 4.2;
                const dy = (y - 9.5) / 4.8;
                return dx * dx + dy * dy <= 1.0;
            });
            break;
        case 'creeper':
            drawMaskGrid([
                '..........',
                '.###..###.',
                '.###..###.',
                '.###..###.',
                '....##....',
                '...####...',
                '...####...',
                '...#..#...',
                '...#..#...',
                '..........'
            ]);
            break;
        case 'cross':
            fillMask((x, y) => Math.abs(y / 1.67 - x) <= 1.4 || Math.abs(y / 1.67 - (W - 1 - x)) <= 1.4);
            break;
        case 'straight_cross':
            fillMask((x, y) => (x >= 4 && x <= 7) || (y >= 8 && y <= 11));
            break;
        case 'diagonal_left':
            fillMask((x, y) => (x / (W - 1)) + (y / (H - 1)) <= 1.02);
            break;
        case 'diagonal_right':
            fillMask((x, y) => ((W - 1 - x) / (W - 1)) + (y / (H - 1)) <= 1.02);
            break;
        case 'diagonal_up_left':
            fillMask((x, y) => (x / (W - 1)) + ((H - 1 - y) / (H - 1)) <= 1.02);
            break;
        case 'diagonal_up_right':
            fillMask((x, y) => ((W - 1 - x) / (W - 1)) + ((H - 1 - y) / (H - 1)) <= 1.02);
            break;
        case 'flower':
            drawMaskGrid([
                '....##....',
                '.##.##.##.',
                '.########.',
                '..######..',
                '###+##+###',
                '###++++###',
                '..######..',
                '.########.',
                '.##.##.##.',
                '....##....'
            ]);
            break;
        case 'globe':
            drawMaskGrid([
                '..######..',
                '.##++++##.',
                '###+##+###',
                '##++##++##',
                '##########',
                '##++##++##',
                '###+##+###',
                '.##++++##.',
                '..######..'
            ]);
            break;
        case 'gradient':
            fillMask((_x, y) => Math.max(0, Math.round(255 * (1 - y / (H - 1)))));
            break;
        case 'gradient_up':
            fillMask((_x, y) => Math.max(0, Math.round(255 * (y / (H - 1)))));
            break;
        case 'half_horizontal':
            fillMask((_x, y) => y < 10);
            break;
        case 'half_horizontal_bottom':
            fillMask((_x, y) => y >= 10);
            break;
        case 'half_vertical':
            fillMask((x) => x < 6);
            break;
        case 'half_vertical_right':
            fillMask((x) => x >= 6);
            break;
        case 'mojang':
            drawMaskGrid([
                '..######..',
                '.##....##.',
                '##..##..##',
                '##.####.##',
                '##..##..##',
                '.##....##.',
                '..######..'
            ]);
            break;
        case 'piglin':
            drawMaskGrid([
                '.########.',
                '##......##',
                '##.####.##',
                '##.#++#.##',
                '##.####.##',
                '.##....##.',
                '..######..'
            ]);
            break;
        case 'rhombus':
            fillMask((x, y) => Math.abs(x - 5.5) / 5.5 + Math.abs(y - 9.5) / 8.5 <= 1.0);
            break;
        case 'skull':
            drawMaskGrid([
                '..######..',
                '.########.',
                '##..##..##',
                '##..##..##',
                '.########.',
                '..#.##.#..',
                '###....###',
                '.#......#.'
            ]);
            break;
        case 'small_stripes':
            fillMask((x) => x % 3 !== 2);
            break;
        case 'square_top_left':
            fillMask((x, y) => x < 6 && y < 7);
            break;
        case 'square_top_right':
            fillMask((x, y) => x >= 6 && y < 7);
            break;
        case 'square_bottom_left':
            fillMask((x, y) => x < 6 && y >= 13);
            break;
        case 'square_bottom_right':
            fillMask((x, y) => x >= 6 && y >= 13);
            break;
        case 'stripe_bottom':
            fillMask((_x, y) => y >= 15);
            break;
        case 'stripe_top':
            fillMask((_x, y) => y < 5);
            break;
        case 'stripe_middle':
            fillMask((_x, y) => y >= 8 && y <= 11);
            break;
        case 'stripe_left':
            fillMask((x) => x < 4);
            break;
        case 'stripe_right':
            fillMask((x) => x >= 8);
            break;
        case 'stripe_center':
            fillMask((x) => x >= 4 && x <= 7);
            break;
        case 'stripe_downright':
            fillMask((x, y) => Math.abs(y / 1.67 - x) <= 1.45);
            break;
        case 'stripe_downleft':
            fillMask((x, y) => Math.abs(y / 1.67 - (W - 1 - x)) <= 1.45);
            break;
        case 'triangle_bottom':
            fillMask((x, y) => y >= 19 - (5.5 - Math.abs(x - 5.5)) * 1.45);
            break;
        case 'triangle_top':
            fillMask((x, y) => y <= (5.5 - Math.abs(x - 5.5)) * 1.45);
            break;
        case 'triangles_bottom':
            fillMask((x, y) => {
                const tooth = 2 - Math.abs((x % 4) - 1.5);
                return y >= 18 - tooth * 1.8;
            });
            break;
        case 'triangles_top':
            fillMask((x, y) => {
                const tooth = 2 - Math.abs((x % 4) - 1.5);
                return y <= 1 + tooth * 1.8;
            });
            break;
        default:
            fillMask(() => true);
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 2. Shulkers (17 shulker*.png 32x32 + spark.png 64x32)
// ---------------------------------------------------------------------------

function renderShulker(colorName) {
    const c = makeCanvas(32, 32);
    const rng = makeRng(`shulker-${colorName || 'default'}`);
    const shell = colorName ? DYE_PALETTE[colorName] : [148, 102, 148];
    const shellDark = shadeRgb(shell, -32);
    const shellLight = shadeRgb(shell, 24);
    const cream = [242, 232, 198];

    const paintShellFace = (rx, ry, rw, rh) => {
        for (let y = 0; y < rh; y++) {
            for (let x = 0; x < rw; x++) {
                const isOuter = x === 0 || y === 0 || x === rw - 1 || y === rh - 1;
                const isRib = (x === 2 || x === rw - 3) && y > 0 && y < rh - 1;
                const base = isOuter ? shellDark : isRib ? shellLight : shell;
                c.put(rx + x, ry + y, shadeRgb(base, Math.round((rng() - 0.5) * 14)), 255);
            }
        }
    };

    // Half-scale 32x32 UV (vanilla 64x64 * 0.5):
    // Lid 16x12x16 -> 8x6x8 at (0,0)
    paintBoxUV(c, 0, 0, 8, 6, 8, { all: paintShellFace }, rng, 1);
    // Base 16x8x16 -> 8x4x8 at (0,14)
    paintBoxUV(c, 0, 14, 8, 4, 8, { all: paintShellFace }, rng, 1);
    // Inner head 6x6x6 -> 3x3x3 at (0,26)
    paintBoxUV(c, 0, 26, 3, 3, 3, {
        all: cream,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, cream, rng, 6);
            c.put(rx, ry + 1, [32, 28, 36], 255);
            c.put(rx + rw - 1, ry + 1, [32, 28, 36], 255);
        }
    }, rng, 1);

    return c.toPNG();
}

function renderShulkerSpark() {
    const c = makeCanvas(64, 32);
    const rng = makeRng('shulker-spark');
    const outer = [232, 224, 244];
    const outerRim = [166, 128, 198];
    const inner = [254, 248, 206];
    const innerRim = [232, 184, 242];

    paintBoxUV(c, 0, 0, 8, 8, 8, {
        all: (rx, ry, rw, rh) => {
            for (let y = 0; y < rh; y++) {
                for (let x = 0; x < rw; x++) {
                    const edge = x === 0 || y === 0 || x === rw - 1 || y === rh - 1;
                    c.put(rx + x, ry + y, shadeRgb(edge ? outerRim : outer, Math.round((rng() - 0.5) * 14)), 255);
                }
            }
        }
    }, rng, 1);

    paintBoxUV(c, 0, 16, 8, 8, 8, {
        all: (rx, ry, rw, rh) => {
            for (let y = 0; y < rh; y++) {
                for (let x = 0; x < rw; x++) {
                    const edge = x === 0 || y === 0 || x === rw - 1 || y === rh - 1;
                    c.put(rx + x, ry + y, shadeRgb(edge ? innerRim : inner, Math.round((rng() - 0.5) * 10)), 255);
                }
            }
        }
    }, rng, 1);

    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 3. Signs & Hanging Signs (13 files, 64x32)
// ---------------------------------------------------------------------------

const WOOD_PALETTES = Object.freeze({
    oak: { plank: [164, 130, 78], dark: [122, 92, 52], bark: [106, 78, 46] },
    spruce: { plank: [114, 84, 48], dark: [82, 58, 32], bark: [64, 46, 28] },
    birch: { plank: [204, 190, 136], dark: [168, 152, 102], bark: [222, 220, 214] },
    jungle: { plank: [162, 114, 82], dark: [124, 84, 56], bark: [96, 74, 44] },
    acacia: { plank: [172, 94, 54], dark: [132, 68, 36], bark: [98, 92, 84] },
    cherry: { plank: [224, 174, 172], dark: [186, 132, 134], bark: [78, 48, 56] },
    dark_oak: { plank: [72, 48, 28], dark: [50, 32, 18], bark: [58, 42, 26] },
    mangrove: { plank: [124, 58, 52], dark: [92, 38, 36], bark: [86, 62, 48] },
    bamboo: { plank: [198, 178, 86], dark: [158, 140, 56], bark: [122, 146, 52] },
    crimson: { plank: [114, 48, 72], dark: [82, 32, 52], bark: [96, 36, 56] },
    warped: { plank: [44, 112, 108], dark: [28, 82, 80], bark: [42, 98, 96] }
});

function paintWoodPlanks(c, rx, ry, rw, rh, pal, rng, isBamboo) {
    for (let y = 0; y < rh; y++) {
        for (let x = 0; x < rw; x++) {
            const isPlankGap = y % 4 === 0 || (isBamboo && x % 6 === 0);
            const isRim = x === 0 || y === 0 || x === rw - 1 || y === rh - 1;
            const grain = Math.sin(x * 0.65 + y * 1.1) * 7;
            const col = (isPlankGap || isRim) ? pal.dark : pal.plank;
            c.put(rx + x, ry + y, shadeRgb(col, grain + Math.round((rng() - 0.5) * 10)), 255);
        }
    }
}

function renderStandingSign(wood) {
    const c = makeCanvas(64, 32);
    const rng = makeRng(`sign-${wood}`);
    const pal = WOOD_PALETTES[wood];
    const isBamboo = wood === 'bamboo';

    paintBoxUV(c, 0, 0, 24, 12, 2, {
        all: (rx, ry, rw, rh) => paintWoodPlanks(c, rx, ry, rw, rh, pal, rng, isBamboo)
    }, rng, 1);

    paintBoxUV(c, 0, 14, 2, 14, 2, {
        all: (rx, ry, rw, rh) => paintTexturedRect(c, rx, ry, rw, rh, pal.bark, rng, 10)
    }, rng, 1);

    return c.toPNG();
}

function renderHangingSign(wood) {
    const c = makeCanvas(64, 32);
    const rng = makeRng(`hanging-sign-${wood}`);
    const pal = WOOD_PALETTES[wood];
    const isBamboo = wood === 'bamboo';
    const chain = [74, 78, 86];
    const chainHi = [126, 132, 142];
    const chainDark = [42, 44, 50];

    // Crossbeam / top plank 16x2x4 at (0,0)
    paintBoxUV(c, 0, 0, 16, 2, 4, {
        all: (rx, ry, rw, rh) => paintWoodPlanks(c, rx, ry, rw, rh, pal, rng, isBamboo)
    }, rng, 1);

    // Chains at (0..11, 6..11) and V-chains at (14..21, 6..11)
    for (let y = 6; y < 12; y++) {
        for (const cx of [1, 7, 15, 19]) {
            const link = (y % 2 === 0);
            c.put(cx, y, link ? chainHi : chainDark, 255);
            c.put(cx + 1, y, link ? chain : chainHi, 255);
        }
    }
    c.line(14, 6, 17, 11, chain, 255);
    c.line(21, 6, 18, 11, chainHi, 255);

    // Hanging board 14x10x2 at (0,12)
    paintBoxUV(c, 0, 12, 14, 10, 2, {
        all: (rx, ry, rw, rh) => {
            paintWoodPlanks(c, rx, ry, rw, rh, pal, rng, isBamboo);
            // Iron mounting brackets on top corners of front/back board faces
            if (rw >= 12 && rh >= 8) {
                c.rect(rx + 1, ry, 2, 2, chainDark, 255);
                c.rect(rx + rw - 3, ry, 2, 2, chainDark, 255);
                c.put(rx + 1, ry, chainHi, 255);
                c.put(rx + rw - 2, ry, chainHi, 255);
            }
        }
    }, rng, 1);

    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 4. Player Skins (18 files: player/{slim,wide}/*.png, 64x64)
// ---------------------------------------------------------------------------

const PLAYER_PROFILES = Object.freeze({
    steve: {
        skin: [188, 142, 106], hair: [58, 40, 26], eye: [66, 86, 168],
        shirt: [34, 156, 164], pants: [58, 56, 134], boots: [96, 96, 102], beard: true
    },
    alex: {
        skin: [232, 188, 156], hair: [198, 102, 42], eye: [62, 138, 62],
        shirt: [108, 152, 62], pants: [76, 56, 40], boots: [112, 92, 74], belt: [96, 62, 34]
    },
    ari: {
        skin: [198, 148, 108], hair: [62, 42, 32], eye: [112, 76, 44],
        shirt: [234, 168, 46], pants: [56, 62, 72], boots: [46, 44, 48], belt: [184, 96, 36]
    },
    efe: {
        skin: [192, 138, 92], hair: [42, 32, 28], eye: [76, 52, 38],
        shirt: [152, 102, 186], pants: [222, 212, 188], boots: [184, 144, 52], belt: [222, 178, 54]
    },
    kai: {
        skin: [228, 184, 148], hair: [208, 174, 102], eye: [54, 104, 134],
        shirt: [48, 148, 144], pants: [44, 58, 86], boots: [72, 54, 42], headband: [48, 168, 162]
    },
    makena: {
        skin: [94, 58, 40], hair: [26, 22, 24], eye: [46, 34, 28],
        shirt: [238, 192, 46], pants: [182, 62, 48], boots: [82, 54, 38], headband: [244, 206, 56]
    },
    noor: {
        skin: [168, 124, 88], hair: [58, 32, 28], eye: [86, 68, 42],
        shirt: [174, 62, 54], pants: [76, 54, 42], boots: [52, 40, 36], innerTee: [232, 222, 202]
    },
    sunny: {
        skin: [234, 188, 158], hair: [112, 64, 42], eye: [52, 118, 122],
        shirt: [74, 112, 174], pants: [62, 92, 154], boots: [132, 74, 48], overalls: true
    },
    zuri: {
        skin: [112, 68, 44], hair: [30, 26, 28], eye: [48, 36, 30],
        shirt: [192, 72, 58], pants: [174, 152, 116], boots: [64, 54, 48], innerTee: [236, 228, 214]
    }
});

function renderPlayerSkin(name, isSlim) {
    const c = makeCanvas(64, 64);
    const rng = makeRng(`player-${isSlim ? 'slim' : 'wide'}-${name}`);
    const p = PLAYER_PROFILES[name];
    const armW = isSlim ? 3 : 4;
    const hairDark = shadeRgb(p.hair, -20);

    // Head 8x8x8 at (0,0)
    paintBoxUV(c, 0, 0, 8, 8, 8, {
        top: p.hair,
        back: p.hair,
        bottom: p.skin,
        left: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, p.skin, rng, 6);
            c.rect(rx, ry, rw, 3, p.hair, 255);
            c.rect(rx + rw - 3, ry + 3, 3, 3, hairDark, 255);
        },
        right: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, p.skin, rng, 6);
            c.rect(rx, ry, rw, 3, p.hair, 255);
            c.rect(rx, ry + 3, 3, 3, hairDark, 255);
        },
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, p.skin, rng, 6);
            // Hair bangs
            c.rect(rx, ry, rw, 2, p.hair, 255);
            c.put(rx, ry + 2, hairDark, 255);
            c.put(rx + rw - 1, ry + 2, hairDark, 255);
            // Eyes (y+4)
            c.put(rx + 1, ry + 4, [244, 244, 248], 255);
            c.put(rx + 2, ry + 4, p.eye, 255);
            c.put(rx + 5, ry + 4, p.eye, 255);
            c.put(rx + 6, ry + 4, [244, 244, 248], 255);
            // Nose / mouth
            c.rect(rx + 3, ry + 5, 2, 1, shadeRgb(p.skin, -18), 255);
            if (p.beard) {
                c.rect(rx + 2, ry + 6, 4, 2, hairDark, 255);
                c.rect(rx + 3, ry + 6, 2, 1, shadeRgb(p.skin, -34), 255);
            } else {
                c.rect(rx + 3, ry + 6, 2, 1, shadeRgb(p.skin, -32), 255);
            }
        }
    }, rng, 1);

    // Optional Hat/Headband overlay at (32, 0)
    if (p.headband) {
        c.rect(32, 9, 32, 1, p.headband, 255);
    }

    // Torso 8x12x4 at (16, 16)
    paintBoxUV(c, 16, 16, 8, 12, 4, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, p.shirt, rng, 8);
            if (p.overalls && rw >= 8) {
                c.rect(rx + 1, ry + 6, 6, 6, p.pants, 255);
                c.rect(rx + 1, ry, 2, 6, p.pants, 255);
                c.rect(rx + 5, ry, 2, 6, p.pants, 255);
                c.put(rx + 2, ry + 6, [238, 198, 52], 255);
                c.put(rx + 5, ry + 6, [238, 198, 52], 255);
            } else if (p.innerTee && rw >= 8) {
                c.rect(rx + 2, ry, 4, 4, p.innerTee, 255);
            }
            if (p.belt) {
                c.rect(rx, ry + rh - 2, rw, 2, p.belt, 255);
            }
        }
    }, rng, 1);

    // Arms: Right (40,16), Left (32,48)
    const paintArm = (rx, ry, rw, rh) => {
        paintTexturedRect(c, rx, ry, rw, rh, p.shirt, rng, 7);
        const sleeveH = Math.max(4, Math.floor(rh * 0.45));
        paintTexturedRect(c, rx, ry + sleeveH, rw, rh - sleeveH, p.skin, rng, 6);
    };
    paintBoxUV(c, 40, 16, armW, 12, 4, {
        top: p.shirt,
        bottom: p.skin,
        front: paintArm,
        back: paintArm,
        left: paintArm,
        right: paintArm
    }, rng, 1);
    paintBoxUV(c, 32, 48, armW, 12, 4, {
        top: p.shirt,
        bottom: p.skin,
        front: paintArm,
        back: paintArm,
        left: paintArm,
        right: paintArm
    }, rng, 1);

    // Legs: Right (0,16), Left (16,48)
    const paintLeg = (rx, ry, rw, rh) => {
        paintTexturedRect(c, rx, ry, rw, rh, p.pants, rng, 7);
        paintTexturedRect(c, rx, ry + rh - 3, rw, 3, p.boots, rng, 6);
    };
    paintBoxUV(c, 0, 16, 4, 12, 4, {
        top: p.pants,
        bottom: p.boots,
        front: paintLeg,
        back: paintLeg,
        left: paintLeg,
        right: paintLeg
    }, rng, 1);
    paintBoxUV(c, 16, 48, 4, 12, 4, {
        top: p.pants,
        bottom: p.boots,
        front: paintLeg,
        back: paintLeg,
        left: paintLeg,
        right: paintLeg
    }, rng, 1);

    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 5. Villagers (32x32), Zombie Villagers (64x64), Wandering Trader (64x64), Witch (64x128)
// ---------------------------------------------------------------------------

function renderVillagerBase(width, height, isZombie, isTrader = false) {
    const c = makeCanvas(width, height);
    const scale = width / 64;
    const rng = makeRng(isTrader ? 'wandering_trader' : (isZombie ? 'zombie_villager' : 'villager'));
    const skin = isZombie ? [104, 134, 78] : [188, 138, 104];
    const nose = isZombie ? [86, 114, 64] : [168, 114, 84];
    const eyeCol = isZombie ? [176, 36, 36] : [64, 124, 64];
    const robe = isTrader ? [44, 66, 152] : (isZombie ? [88, 72, 54] : [124, 88, 56]);
    const robeTrim = isTrader ? [232, 184, 52] : shadeRgb(robe, -22);
    const pants = isZombie ? [62, 56, 48] : [78, 58, 42];

    // Head 8x10x8 at (0,0)
    paintBoxUV(c, 0, 0, 8, 10, 8, {
        all: skin,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, skin, rng, 8);
            // Unibrow
            const browY = ry + Math.max(1, Math.round(3 * scale));
            c.rect(rx + Math.round(1 * scale), browY, Math.max(2, rw - Math.round(2 * scale)), Math.max(1, Math.round(1 * scale)), [64, 42, 28], 255);
            // Eyes
            const eyeY = ry + Math.max(2, Math.round(4 * scale));
            const ex1 = rx + Math.max(0, Math.round(1 * scale));
            const ex2 = rx + Math.min(rw - 1, Math.round(5 * scale));
            c.put(ex1, eyeY, [242, 242, 244], 255);
            c.put(ex1 + Math.max(1, Math.round(1 * scale)) - (scale < 1 ? 0 : 0), eyeY, eyeCol, 255);
            c.put(ex2, eyeY, eyeCol, 255);
            if (scale >= 1) c.put(ex2 + 1, eyeY, [242, 242, 244], 255);
            // Trader blue hood frame
            if (isTrader) {
                c.boxOutline(rx, ry, rw, rh, robe, 255);
                c.rect(rx, ry, rw, 2, robe, 255);
                c.rect(rx + 2, ry + 1, rw - 4, 1, robeTrim, 255);
            }
        }
    }, rng, scale);

    // Nose 2x4x2 at (24,0)
    paintBoxUV(c, 24, 0, 2, 4, 2, { all: nose }, rng, scale);

    // Body 8x12x6 at (16, 20)
    paintBoxUV(c, 16, 20, 8, 12, 6, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, robe, rng, 8);
            c.rect(rx, ry + rh - Math.max(1, Math.round(2 * scale)), rw, Math.max(1, Math.round(2 * scale)), robeTrim, 255);
        }
    }, rng, scale);

    // Jacket / Apron 8x18x6 at (0, 38)
    paintBoxUV(c, 0, 38, 8, 18, 6, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, shadeRgb(robe, -8), rng, 8);
            if (isTrader) {
                c.rect(rx, ry, rw, 2, robeTrim, 255);
                c.rect(rx + Math.floor(rw / 2) - 1, ry, 2, rh, robeTrim, 255);
            }
        }
    }, rng, scale);

    // Crossed Arms (44,22) 4x8x4 & (40,38) 8x4x4
    paintBoxUV(c, 44, 22, 4, 8, 4, { all: robe }, rng, scale);
    paintBoxUV(c, 40, 38, 8, 4, 4, { all: skin }, rng, scale);

    // Legs (0,22) 4x12x4
    paintBoxUV(c, 0, 22, 4, 12, 4, { all: pants }, rng, scale);

    return c.toPNG();
}

const VILLAGER_BIOME_STYLES = Object.freeze({
    desert: { robe: [224, 206, 164], trim: [42, 166, 174], hat: [232, 214, 176], hatAccent: [228, 184, 52] },
    jungle: { robe: [176, 118, 68], trim: [68, 152, 58], hat: [82, 156, 62], hatAccent: [224, 178, 48] },
    plains: { robe: [122, 86, 54], trim: [86, 58, 36], hat: null, hatAccent: null },
    savanna: { robe: [188, 72, 48], trim: [234, 172, 46], hat: [204, 88, 52], hatAccent: [242, 198, 56] },
    snow: { robe: [64, 108, 164], trim: [234, 238, 242], hat: [74, 122, 178], hatAccent: [240, 244, 248] },
    swamp: { robe: [94, 64, 118], trim: [68, 114, 56], hat: [58, 106, 48], hatAccent: [194, 124, 178] },
    taiga: { robe: [76, 104, 62], trim: [152, 52, 48], hat: [88, 66, 46], hatAccent: [196, 186, 164] }
});

function renderVillagerTypeOverlay(biome, width, height) {
    const c = makeCanvas(width, height);
    const scale = width / 64;
    const rng = makeRng(`villager-type-${biome}-${width}`);
    const st = VILLAGER_BIOME_STYLES[biome];

    // Body/robe overlay at (16, 20) 8x12x6 & Jacket (0, 38) 8x18x6
    paintBoxUV(c, 16, 20, 8, 12, 6, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, st.robe, rng, 8);
            c.rect(rx, ry, rw, Math.max(1, Math.round(2 * scale)), st.trim, 255);
        }
    }, rng, scale);
    paintBoxUV(c, 0, 38, 8, 18, 6, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, st.robe, rng, 8);
            c.rect(rx, ry + rh - Math.max(1, Math.round(2 * scale)), rw, Math.max(1, Math.round(2 * scale)), st.trim, 255);
        }
    }, rng, scale);

    // Sleeves at (44, 22)
    paintBoxUV(c, 44, 22, 4, 8, 4, { all: st.robe }, rng, scale);

    // Headgear on (32, 0) 8x10x8 if biome has hat/hood
    if (st.hat) {
        paintBoxUV(c, 32, 0, 8, 10, 8, {
            top: st.hat,
            back: st.hat,
            left: (rx, ry, rw, rh) => paintTexturedRect(c, rx, ry, rw, Math.max(1, Math.round(rh * 0.4)), st.hat, rng, 6),
            right: (rx, ry, rw, rh) => paintTexturedRect(c, rx, ry, rw, Math.max(1, Math.round(rh * 0.4)), st.hat, rng, 6),
            front: (rx, ry, rw) => {
                c.rect(rx, ry, rw, Math.max(1, Math.round(3 * scale)), st.hat, 255);
                c.rect(rx, ry + Math.max(1, Math.round(2 * scale)), rw, Math.max(1, Math.round(1 * scale)), st.hatAccent, 255);
            }
        }, rng, scale);
    }
    return c.toPNG();
}

const PROFESSION_STYLES = Object.freeze({
    armorer: { apron: [72, 76, 84], trim: [142, 148, 158], hat: [54, 58, 66], visor: [96, 178, 212] },
    butcher: { apron: [232, 226, 222], trim: [176, 52, 52], hat: [182, 48, 48], visor: null },
    cartographer: { apron: [194, 178, 142], trim: [96, 72, 46], hat: null, monocle: [234, 192, 52] },
    cleric: { apron: [122, 48, 158], trim: [232, 186, 54], hat: null, visor: null },
    farmer: { apron: [134, 96, 58], trim: [84, 58, 34], hat: [216, 184, 88], brim: true },
    fisherman: { apron: [92, 108, 122], trim: [158, 134, 96], hat: [186, 156, 104], brim: true },
    fletcher: { apron: [92, 114, 62], trim: [136, 94, 56], hat: [76, 116, 56], feather: [232, 226, 212] },
    leatherworker: { apron: [138, 76, 44], trim: [92, 48, 28], hat: null, visor: null },
    librarian: { apron: [174, 52, 48], trim: [234, 194, 58], hat: [188, 56, 52], glasses: [228, 232, 238] },
    mason: { apron: [118, 118, 122], trim: [74, 74, 78], hat: null, visor: null },
    nitwit: { apron: [88, 146, 54], trim: [64, 108, 38], hat: null, visor: null },
    shepherd: { apron: [164, 134, 96], trim: [224, 216, 202], hat: [148, 114, 78], brim: true },
    toolsmith: { apron: [58, 56, 60], trim: [118, 122, 128], hat: null, visor: null },
    weaponsmith: { apron: [62, 54, 52], trim: [138, 142, 148], hat: null, eyepatch: [34, 32, 36] }
});

function renderVillagerProfessionOverlay(prof, width, height) {
    const c = makeCanvas(width, height);
    const scale = width / 64;
    const rng = makeRng(`villager-prof-${prof}-${width}`);
    const st = PROFESSION_STYLES[prof];

    // Apron over front torso/jacket (0, 38) 8x18x6
    paintBoxUV(c, 0, 38, 8, 18, 6, {
        front: (rx, ry, rw, rh) => {
            const pad = Math.max(1, Math.round(1 * scale));
            paintTexturedRect(c, rx + pad, ry, Math.max(2, rw - pad * 2), rh - pad, st.apron, rng, 8);
            c.rect(rx, ry + Math.round(5 * scale), rw, Math.max(1, Math.round(1 * scale)), st.trim, 255);
        }
    }, rng, scale);

    // Gloves/cuffs on arms (40, 38)
    paintBoxUV(c, 40, 38, 8, 4, 4, {
        front: (rx, ry, rw, rh) => paintTexturedRect(c, rx, ry, rw, rh, st.trim, rng, 6)
    }, rng, scale);

    // Hat / Goggles / Monocle / Brim on (32, 0) 8x10x8 & brim (30, 47) 16x16
    if (st.hat) {
        paintBoxUV(c, 32, 0, 8, 10, 8, {
            top: st.hat,
            front: (rx, ry, rw) => {
                c.rect(rx, ry, rw, Math.max(1, Math.round(3 * scale)), st.hat, 255);
                if (st.visor) c.rect(rx + 1, ry + Math.max(1, Math.round(2 * scale)), Math.max(2, rw - 2), Math.max(1, Math.round(2 * scale)), st.visor, 255);
                if (st.glasses) {
                    c.put(rx + Math.round(1 * scale), ry + Math.round(4 * scale), st.glasses, 255);
                    c.put(rx + Math.round(5 * scale), ry + Math.round(4 * scale), st.glasses, 255);
                }
                if (st.feather) c.rect(rx + rw - Math.max(1, Math.round(2 * scale)), ry, Math.max(1, Math.round(2 * scale)), Math.max(1, Math.round(3 * scale)), st.feather, 255);
            }
        }, rng, scale);
    }
    if (st.brim) {
        const bx = Math.round(30 * scale);
        const by = Math.round(47 * scale);
        const bs = Math.round(16 * scale);
        paintTexturedRect(c, bx, by, bs, bs, st.hat, rng, 10);
    }
    if (st.monocle) {
        c.put(Math.round(45 * scale), Math.round(12 * scale), st.monocle, 255);
    }
    if (st.eyepatch) {
        c.rect(Math.round(41 * scale), Math.round(11 * scale), Math.max(1, Math.round(2 * scale)), Math.max(1, Math.round(2 * scale)), st.eyepatch, 255);
    }
    return c.toPNG();
}

const BADGE_PALETTES = Object.freeze({
    stone: [132, 134, 138],
    iron: [204, 210, 218],
    gold: [242, 204, 48],
    emerald: [48, 214, 96],
    diamond: [76, 232, 242]
});

function renderVillagerLevelBadge(level, width, height) {
    const c = makeCanvas(width, height);
    const scale = width / 64;
    const gem = BADGE_PALETTES[level];
    const rim = [56, 48, 42];
    const hi = shadeRgb(gem, 36);
    // Belt buckle gem on torso front hip (x=22..25, y=31..35) and jacket hip (x=7..10, y=50..54)
    for (const [bx, by] of [[22, 31], [7, 50]]) {
        const rx = Math.round(bx * scale);
        const ry = Math.round(by * scale);
        const sz = Math.max(2, Math.round(3 * scale));
        c.rect(rx, ry, sz, sz, rim, 255);
        c.rect(rx, ry, Math.max(1, sz - 1), Math.max(1, sz - 1), gem, 255);
        c.put(rx, ry, hi, 255);
    }
    return c.toPNG();
}

function renderWitch() {
    const c = makeCanvas(64, 128);
    const rng = makeRng('witch');
    const skin = [164, 178, 148];
    const robe = [54, 34, 72];
    const hat = [32, 28, 36];
    const band = [76, 128, 56];

    // Base villager body in upper 64x64
    paintBoxUV(c, 0, 0, 8, 10, 8, {
        all: skin,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, skin, rng, 8);
            c.rect(rx + 1, ry + 3, 6, 1, [48, 36, 44], 255);
            c.put(rx + 2, ry + 4, [132, 54, 148], 255);
            c.put(rx + 5, ry + 4, [132, 54, 148], 255);
        }
    }, rng, 1);
    paintBoxUV(c, 24, 0, 2, 4, 2, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, shadeRgb(skin, -16), rng, 6);
            c.put(rx + 2, ry + 3, [96, 114, 74], 255); // witch wart!
        }
    }, rng, 1);
    paintBoxUV(c, 16, 20, 8, 12, 6, { all: robe }, rng, 1);
    paintBoxUV(c, 0, 38, 8, 18, 6, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, shadeRgb(robe, -8), rng, 8);
            c.rect(rx, ry + 6, rw, 2, [42, 92, 48], 255);
        }
    }, rng, 1);
    paintBoxUV(c, 44, 22, 4, 8, 4, { all: robe }, rng, 1);
    paintBoxUV(c, 40, 38, 8, 4, 4, { all: skin }, rng, 1);
    paintBoxUV(c, 0, 22, 4, 12, 4, { all: [40, 32, 44] }, rng, 1);

    // Tall pointed witch hat in lower 64..127 half
    paintBoxUV(c, 0, 64, 10, 2, 10, { all: hat }, rng, 1);
    paintBoxUV(c, 0, 76, 7, 4, 7, {
        all: hat,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, hat, rng, 6);
            c.rect(rx, ry + rh - 2, rw, 2, band, 255);
        }
    }, rng, 1);
    paintBoxUV(c, 0, 87, 4, 4, 4, { all: hat }, rng, 1);
    paintBoxUV(c, 0, 95, 1, 2, 1, { all: hat }, rng, 1);

    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 6. Llamas & Decor (17 files, 128x64)
// ---------------------------------------------------------------------------

function renderLlama(variant) {
    const c = makeCanvas(128, 64);
    const rng = makeRng(`llama-${variant}`);
    const wool = variant === 'gray' ? [146, 150, 156] : [238, 228, 208];
    const snout = variant === 'gray' ? [196, 194, 192] : [214, 182, 156];
    const hoof = [58, 48, 44];

    // Head/Neck 8x18x6 at (0, 0)
    paintBoxUV(c, 0, 0, 8, 18, 6, {
        all: wool,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, wool, rng, 10);
            c.put(rx + 1, ry + 3, [28, 24, 24], 255);
            c.put(rx + 6, ry + 3, [28, 24, 24], 255);
        }
    }, rng, 1);
    // Snout 4x4x3 at (0, 14)
    paintBoxUV(c, 0, 14, 4, 4, 3, {
        all: snout,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, snout, rng, 6);
            c.put(rx + 1, ry + 1, [202, 134, 136], 255);
            c.put(rx + 2, ry + 1, [202, 134, 136], 255);
        }
    }, rng, 1);
    // Ears 3x3x2 at (17, 0)
    paintBoxUV(c, 17, 0, 3, 3, 2, { all: wool }, rng, 1);
    // Body 12x18x10 at (29, 0)
    paintBoxUV(c, 29, 0, 12, 18, 10, { all: wool }, rng, 1);
    // Chests 8x8x3 at (45, 28) & (45, 41)
    paintBoxUV(c, 45, 28, 8, 8, 3, { all: [148, 104, 62] }, rng, 1);
    paintBoxUV(c, 45, 41, 8, 8, 3, { all: [148, 104, 62] }, rng, 1);
    // Legs 4x14x4 at (29, 29)
    paintBoxUV(c, 29, 29, 4, 14, 4, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, wool, rng, 8);
            paintTexturedRect(c, rx, ry + rh - 3, rw, 3, hoof, rng, 4);
        }
    }, rng, 1);

    return c.toPNG();
}

function renderLlamaDecor(name) {
    const c = makeCanvas(128, 64);
    const rng = makeRng(`llama-decor-${name}`);
    const isTrader = name === 'trader_llama';
    const primary = isTrader ? [42, 68, 168] : DYE_PALETTE[name];
    const accent = isTrader ? [234, 186, 52] : shadeRgb(primary, 48);
    const trim = isTrader ? [48, 178, 176] : shadeRgb(primary, -42);

    // Woven carpet over Llama body UV (29, 0) 12x18x10 & bridle on head (0,0) 8x18x6
    paintBoxUV(c, 29, 0, 12, 18, 10, {
        all: (rx, ry, rw, rh) => {
            for (let y = 0; y < rh; y++) {
                for (let x = 0; x < rw; x++) {
                    const isEdge = x <= 1 || y <= 1 || x >= rw - 2 || y >= rh - 2;
                    const isDiamond = ((Math.abs(x - rw / 2) + Math.abs(y - rh / 2)) | 0) % 4 === 0;
                    const col = isEdge ? trim : isDiamond ? accent : primary;
                    c.put(rx + x, ry + y, shadeRgb(col, Math.round((rng() - 0.5) * 10)), 255);
                }
            }
        }
    }, rng, 1);

    // Neck collar & face bridle on (0, 0)
    c.rect(6, 12, 22, 4, primary, 255);
    c.rect(6, 13, 22, 2, accent, 255);
    c.rect(6, 6, 8, 2, trim, 255);

    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 7. Remaining Creatures & Projectiles
// ---------------------------------------------------------------------------

function renderMinecart() {
    const c = makeCanvas(32, 16);
    const rng = makeRng('minecart');
    const iron = [86, 92, 102];
    const ironLight = [128, 136, 148];
    const ironDark = [46, 48, 56];

    // Half-scale 32x16 of 64x32 body (10x8x4 at 0,0)
    paintBoxUV(c, 0, 0, 10, 8, 4, {
        all: (rx, ry, rw, rh) => {
            for (let y = 0; y < rh; y++) {
                for (let x = 0; x < rw; x++) {
                    const seam = x === 0 || y === 0 || x === rw - 1 || y === rh - 1 || y === 2;
                    const rivet = (x === 1 || x === rw - 2) && (y === 1 || y === rh - 2);
                    const col = rivet ? ironLight : seam ? ironDark : iron;
                    c.put(rx + x, ry + y, shadeRgb(col, Math.round((rng() - 0.5) * 10)), 255);
                }
            }
        }
    }, rng, 1);
    // Inner bottom plate at (22, 5)
    paintTexturedRect(c, 18, 5, 12, 10, ironDark, rng, 8);
    return c.toPNG();
}

function renderPanda(variant) {
    const c = makeCanvas(64, 64);
    const rng = makeRng(`panda-${variant}`);
    const isBrown = variant === 'brown_panda';
    const white = isBrown ? [242, 230, 212] : [242, 244, 246];
    const dark = isBrown ? [116, 76, 48] : [28, 30, 34];

    // Head 13x10x9 at (0, 6)
    paintBoxUV(c, 0, 6, 13, 10, 9, {
        all: white,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, white, rng, 6);
            // Eye patches
            c.rect(rx + 2, ry + 3, 3, 3, dark, 255);
            c.rect(rx + 8, ry + 3, 3, 3, dark, 255);
            // Variant eyes & mouth
            if (variant === 'aggressive_panda') {
                c.put(rx + 3, ry + 4, [218, 42, 42], 255);
                c.put(rx + 9, ry + 4, [218, 42, 42], 255);
                c.rect(rx + 4, ry + 8, 5, 2, [238, 238, 240], 255);
            } else if (variant === 'lazy_panda') {
                c.rect(rx + 2, ry + 4, 3, 1, [164, 164, 168], 255);
                c.rect(rx + 8, ry + 4, 3, 1, [164, 164, 168], 255);
            } else if (variant === 'playful_panda') {
                c.put(rx + 3, ry + 4, [242, 242, 244], 255);
                c.put(rx + 9, ry + 4, [242, 242, 244], 255);
                c.rect(rx + 5, ry + 8, 3, 2, [236, 114, 146], 255); // tongue!
            } else if (variant === 'weak_panda') {
                c.put(rx + 3, ry + 4, [154, 186, 212], 255);
                c.put(rx + 9, ry + 4, [154, 186, 212], 255);
                c.put(rx + 6, ry + 8, [142, 212, 164], 255);
            } else if (variant === 'worried_panda') {
                c.put(rx + 3, ry + 4, [242, 242, 244], 255);
                c.put(rx + 9, ry + 4, [242, 242, 244], 255);
                c.put(rx + 2, ry + 2, [196, 196, 200], 255);
                c.put(rx + 10, ry + 2, [196, 196, 200], 255);
            } else {
                c.put(rx + 3, ry + 4, [242, 242, 244], 255);
                c.put(rx + 9, ry + 4, [242, 242, 244], 255);
            }
        }
    }, rng, 1);

    // Snout 5x4x2 at (45, 16), Ears 5x4x1 at (52, 25)
    paintBoxUV(c, 45, 16, 5, 4, 2, {
        all: white,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, white, rng, 4);
            c.rect(rx + 1, ry + 1, 3, 1, dark, 255);
        }
    }, rng, 1);
    paintBoxUV(c, 52, 25, 5, 4, 1, { all: dark }, rng, 1);

    // Body 18x26x12 at (0, 25) with black saddle band
    paintBoxUV(c, 0, 25, 18, 26, 12, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, white, rng, 6);
            c.rect(rx, ry, rw, Math.min(7, rh), dark, 255);
        }
    }, rng, 1);
    // Legs 6x9x6 at (40, 0)
    paintBoxUV(c, 40, 0, 6, 9, 6, { all: dark }, rng, 1);
    return c.toPNG();
}

const PARROT_PALETTES = Object.freeze({
    parrot_blue: { body: [34, 86, 204], wing: [28, 68, 174], chest: [42, 112, 224], crest: [242, 204, 48], cheek: [242, 232, 174] },
    parrot_green: { body: [54, 166, 56], wing: [212, 54, 48], chest: [68, 186, 68], crest: [238, 198, 48], cheek: [242, 242, 242] },
    parrot_grey: { body: [132, 138, 146], wing: [228, 232, 236], chest: [118, 124, 132], crest: [246, 212, 62], cheek: [236, 92, 42] },
    parrot_red_blue: { body: [204, 38, 38], wing: [38, 86, 212], chest: [224, 52, 48], crest: [214, 42, 42], cheek: [246, 242, 234] },
    parrot_yellow_blue: { body: [42, 152, 212], wing: [34, 118, 196], chest: [242, 198, 42], crest: [52, 168, 218], cheek: [248, 244, 232] }
});

function renderParrot(variant) {
    const c = makeCanvas(16, 16);
    const rng = makeRng(`parrot-${variant}`);
    const p = PARROT_PALETTES[variant];

    // Half-scale 16x16 UV (vanilla 32x32 * 0.5)
    paintBoxUV(c, 1, 1, 2, 2, 2, {
        all: p.body,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, p.body, rng, 8);
            c.put(rx, ry + 1, p.cheek, 255);
            c.put(rx + rw - 1, ry + 1, [24, 24, 28], 255);
        }
    }, rng, 1);
    paintBoxUV(c, 1, 4, 3, 3, 2, { all: p.chest }, rng, 1);
    paintBoxUV(c, 9, 4, 1, 2, 2, { all: p.wing }, rng, 1);
    paintBoxUV(c, 11, 0, 1, 4, 1, { all: p.wing }, rng, 1);
    paintBoxUV(c, 1, 9, 1, 2, 2, { all: p.crest }, rng, 1);
    c.rect(5, 3, 3, 2, [58, 56, 62], 255);
    c.rect(7, 9, 3, 3, [126, 114, 96], 255);
    return c.toPNG();
}

function renderPhantom() {
    const c = makeCanvas(64, 64);
    const rng = makeRng('phantom');
    const skin = [84, 98, 126];
    const bone = [226, 222, 206];
    const eye = [108, 246, 78];

    paintBoxUV(c, 0, 0, 7, 3, 5, {
        all: skin,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, skin, rng, 8);
            c.put(rx + 1, ry + 1, eye, 255);
            c.put(rx + rw - 2, ry + 1, eye, 255);
        }
    }, rng, 1);
    paintBoxUV(c, 0, 8, 5, 3, 9, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, skin, rng, 8);
            c.rect(rx + Math.floor(rw / 2), ry, 1, rh, bone, 255);
        }
    }, rng, 1);
    paintBoxUV(c, 23, 12, 6, 2, 9, { all: skin }, rng, 1);
    paintBoxUV(c, 16, 24, 13, 1, 9, { all: shadeRgb(skin, -18) }, rng, 1);
    paintBoxUV(c, 3, 20, 3, 2, 6, { all: skin }, rng, 1);
    paintBoxUV(c, 4, 29, 1, 1, 6, { all: bone }, rng, 1);
    return c.toPNG();
}

function renderPig(isSaddle) {
    const c = makeCanvas(64, 32);
    const rng = makeRng(isSaddle ? 'pig_saddle' : 'pig');
    if (isSaddle) {
        const leather = [138, 78, 38];
        const buckle = [168, 174, 182];
        paintBoxUV(c, 28, 8, 10, 16, 8, {
            all: (rx, ry, rw, rh) => {
                paintTexturedRect(c, rx, ry + 2, rw, Math.max(4, rh - 5), leather, rng, 8);
                c.rect(rx, ry + 4, rw, 2, [96, 52, 24], 255);
                c.put(rx + 2, ry + 4, buckle, 255);
            }
        }, rng, 1);
        return c.toPNG();
    }

    const pink = [238, 162, 164];
    const snout = [218, 124, 128];
    paintBoxUV(c, 0, 0, 8, 8, 8, {
        all: pink,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, pink, rng, 6);
            c.put(rx, ry + 3, [28, 28, 32], 255);
            c.put(rx + 1, ry + 3, [246, 246, 248], 255);
            c.put(rx + 6, ry + 3, [246, 246, 248], 255);
            c.put(rx + 7, ry + 3, [28, 28, 32], 255);
        }
    }, rng, 1);
    paintBoxUV(c, 16, 16, 4, 3, 1, {
        all: snout,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, snout, rng, 4);
            c.put(rx, ry + 1, [142, 68, 72], 255);
            c.put(rx + 3, ry + 1, [142, 68, 72], 255);
        }
    }, rng, 1);
    paintBoxUV(c, 28, 8, 10, 16, 8, { all: pink }, rng, 1);
    paintBoxUV(c, 0, 16, 4, 6, 4, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, pink, rng, 6);
            paintTexturedRect(c, rx, ry + rh - 2, rw, 2, [154, 102, 104], rng, 4);
        }
    }, rng, 1);
    return c.toPNG();
}

function renderPiglin(variant) {
    const c = makeCanvas(64, 64);
    const rng = makeRng(`piglin-${variant}`);
    const isBrute = variant === 'piglin_brute';
    const isZombie = variant === 'zombified_piglin';
    const skin = isZombie ? [118, 142, 74] : isBrute ? [188, 134, 104] : [224, 162, 132];
    const tunic = isBrute ? [48, 44, 48] : [116, 54, 48];
    const gold = [234, 186, 48];

    paintBoxUV(c, 0, 0, 8, 8, 8, {
        all: skin,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, skin, rng, 8);
            if (isZombie) {
                c.rect(rx + 4, ry, 4, 8, [218, 156, 128], 255);
                c.put(rx + 1, ry + 4, [242, 242, 244], 255);
                c.put(rx + 5, ry + 4, [42, 34, 34], 255);
            } else {
                c.put(rx + 1, ry + 4, [244, 244, 246], 255);
                c.put(rx + 6, ry + 4, [244, 244, 246], 255);
                if (isBrute) c.line(rx + 1, ry + 3, rx + 2, ry + 6, [138, 62, 58], 255);
            }
        }
    }, rng, 1);
    paintBoxUV(c, 31, 1, 4, 4, 1, {
        all: shadeRgb(skin, -16),
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, shadeRgb(skin, -12), rng, 6);
            c.put(rx, ry + 2, [244, 240, 224], 255);
            c.put(rx + rw - 1, ry + 2, [244, 240, 224], 255);
        }
    }, rng, 1);
    paintBoxUV(c, 39, 6, 1, 5, 4, { all: skin }, rng, 1);
    paintBoxUV(c, 51, 6, 1, 5, 4, { all: skin }, rng, 1);

    paintBoxUV(c, 16, 16, 8, 12, 4, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, tunic, rng, 8);
            c.rect(rx, ry + rh - 3, rw, 2, gold, 255);
            if (isZombie) c.rect(rx + 1, ry + 2, 3, 5, [224, 218, 198], 255);
        }
    }, rng, 1);
    paintBoxUV(c, 40, 16, 4, 12, 4, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, skin, rng, 6);
            if (isBrute) paintTexturedRect(c, rx, ry + 4, rw, 5, gold, rng, 6);
        }
    }, rng, 1);
    paintBoxUV(c, 32, 48, 4, 12, 4, { all: skin }, rng, 1);
    paintBoxUV(c, 0, 16, 4, 12, 4, { all: [68, 48, 38] }, rng, 1);
    paintBoxUV(c, 16, 48, 4, 12, 4, { all: [68, 48, 38] }, rng, 1);
    return c.toPNG();
}

function renderArrow(variant) {
    const c = makeCanvas(32, 32);
    const rng = makeRng(`arrow-${variant}`);
    const isSpectral = variant === 'spectral_arrow';
    const isTipped = variant === 'tipped_arrow';
    const headCol = isSpectral ? [246, 206, 54] : isTipped ? [245, 245, 245] : [148, 154, 162];
    const shaftCol = isSpectral ? [216, 174, 42] : [144, 102, 58];
    const fletchCol = isSpectral ? [252, 232, 104] : isTipped ? [242, 242, 242] : [224, 224, 228];

    // Shaft UV (0..16, 0..4) + head + fletching
    paintTexturedRect(c, 0, 0, 16, 5, shaftCol, rng, 8);
    paintTexturedRect(c, 0, 0, 5, 5, headCol, rng, 6);
    paintTexturedRect(c, 11, 0, 5, 5, fletchCol, rng, 6);
    // Crossed tail fins at (0..4, 5..9)
    paintTexturedRect(c, 0, 5, 5, 5, fletchCol, rng, 6);
    return c.toPNG();
}

function renderWindCharge() {
    const c = makeCanvas(64, 64);
    const rng = makeRng('wind_charge');
    const wind = [198, 228, 242];
    const windDark = [126, 168, 198];
    const core = [242, 248, 255];

    paintBoxUV(c, 0, 0, 8, 8, 8, {
        all: (rx, ry, rw, rh) => {
            for (let y = 0; y < rh; y++) {
                for (let x = 0; x < rw; x++) {
                    const swirl = ((x + y * 2) % 4 === 0);
                    c.put(rx + x, ry + y, shadeRgb(swirl ? core : wind, Math.round((rng() - 0.5) * 12)), 235);
                }
            }
        }
    }, rng, 1);

    paintBoxUV(c, 0, 32, 12, 6, 12, {
        all: (rx, ry, rw, rh) => {
            for (let y = 0; y < rh; y++) {
                for (let x = 0; x < rw; x++) {
                    if ((x + y * 2) % 3 === 0) {
                        c.put(rx + x, ry + y, shadeRgb(windDark, Math.round((rng() - 0.5) * 16)), 195);
                    }
                }
            }
        }
    }, rng, 1);
    return c.toPNG();
}

const RABBIT_COATS = Object.freeze({
    black: { fur: [38, 36, 40], belly: [58, 56, 62], eye: [24, 22, 26] },
    brown: { fur: [134, 96, 62], belly: [214, 194, 164], eye: [28, 24, 22] },
    caerbannog: { fur: [244, 244, 246], belly: [232, 232, 236], eye: [218, 28, 28], bloody: true },
    gold: { fur: [216, 174, 96], belly: [244, 224, 176], eye: [36, 28, 22] },
    salt: { fur: [164, 152, 134], belly: [218, 212, 198], eye: [32, 28, 24] },
    toast: { fur: [42, 40, 44], belly: [240, 240, 242], eye: [28, 24, 24], dutch: true },
    white: { fur: [244, 244, 246], belly: [234, 234, 238], eye: [226, 86, 114] },
    white_splotched: { fur: [242, 242, 244], belly: [108, 76, 52], eye: [32, 26, 24], splotched: true }
});

function renderRabbit(variant) {
    const c = makeCanvas(64, 32);
    const rng = makeRng(`rabbit-${variant}`);
    const p = RABBIT_COATS[variant];

    const paintFur = (rx, ry, rw, rh) => {
        for (let y = 0; y < rh; y++) {
            for (let x = 0; x < rw; x++) {
                let col = p.fur;
                if (p.dutch && y > 1 && y < rh - 2) col = p.belly;
                if (p.splotched && ((x * 3 + y * 5) % 7 < 2)) col = p.belly;
                c.put(rx + x, ry + y, shadeRgb(col, Math.round((rng() - 0.5) * 14)), 255);
            }
        }
    };

    paintBoxUV(c, 32, 0, 5, 4, 5, {
        all: paintFur,
        front: (rx, ry, rw, rh) => {
            paintFur(rx, ry, rw, rh);
            c.put(rx, ry + 2, p.eye, 255);
            c.put(rx + rw - 1, ry + 2, p.eye, 255);
            if (p.bloody) c.rect(rx + 1, ry + 3, 3, 1, [186, 22, 22], 255);
        }
    }, rng, 1);
    paintBoxUV(c, 52, 0, 2, 5, 1, { all: p.fur }, rng, 1);
    paintBoxUV(c, 58, 0, 2, 5, 1, { all: p.fur }, rng, 1);
    paintBoxUV(c, 0, 0, 6, 5, 8, { all: paintFur }, rng, 1);
    paintBoxUV(c, 52, 6, 3, 3, 2, { all: p.belly }, rng, 1);
    paintBoxUV(c, 0, 15, 2, 7, 2, { all: p.fur }, rng, 1);
    paintBoxUV(c, 8, 15, 2, 7, 2, { all: p.fur }, rng, 1);
    paintBoxUV(c, 16, 15, 2, 4, 5, { all: p.belly }, rng, 1);
    paintBoxUV(c, 26, 15, 2, 4, 5, { all: p.belly }, rng, 1);
    return c.toPNG();
}

function renderSheep(isFur) {
    const c = makeCanvas(64, 32);
    const rng = makeRng(isFur ? 'sheep_fur' : 'sheep');
    if (isFur) {
        const wool = [244, 244, 242];
        const paintWool = (rx, ry, rw, rh) => paintTexturedRect(c, rx, ry, rw, rh, wool, rng, 12);
        paintBoxUV(c, 0, 0, 6, 6, 6, { all: paintWool }, rng, 1);
        paintBoxUV(c, 28, 8, 8, 16, 6, { all: paintWool }, rng, 1);
        paintBoxUV(c, 0, 16, 4, 6, 4, { all: paintWool }, rng, 1);
        return c.toPNG();
    }

    const skin = [226, 194, 166];
    const hoof = [72, 62, 58];
    paintBoxUV(c, 0, 0, 6, 6, 8, {
        all: skin,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, skin, rng, 8);
            c.rect(rx, ry, rw, 2, [242, 240, 234], 255);
            c.put(rx, ry + 2, [24, 24, 28], 255);
            c.put(rx + rw - 1, ry + 2, [24, 24, 28], 255);
        }
    }, rng, 1);
    paintBoxUV(c, 28, 8, 8, 16, 6, { all: skin }, rng, 1);
    paintBoxUV(c, 0, 16, 4, 12, 4, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, skin, rng, 8);
            paintTexturedRect(c, rx, ry + rh - 2, rw, 2, hoof, rng, 4);
        }
    }, rng, 1);
    return c.toPNG();
}

function renderSilverfish() {
    const c = makeCanvas(64, 32);
    const rng = makeRng('silverfish');
    const chitin = [118, 124, 132];
    const dark = [58, 62, 68];

    const segs = [
        [0, 0, 3, 2, 2],
        [0, 4, 4, 3, 2],
        [0, 9, 6, 4, 3],
        [0, 16, 3, 3, 3],
        [0, 22, 2, 2, 3],
        [11, 0, 2, 1, 2],
        [11, 4, 1, 1, 2]
    ];
    for (const [u, v, w, h, d] of segs) {
        paintBoxUV(c, u, v, w, h, d, {
            all: (rx, ry, rw, rh) => paintTexturedRect(c, rx, ry, rw, rh, chitin, rng, 12, 14)
        }, rng, 1);
    }
    paintBoxUV(c, 20, 0, 10, 8, 1, { all: dark }, rng, 1);
    paintBoxUV(c, 20, 11, 6, 4, 1, { all: dark }, rng, 1);
    return c.toPNG();
}

function renderSkeleton(name) {
    const c = makeCanvas(32, 16);
    const rng = makeRng(`skeleton-${name}`);
    const isOverlay = name.endsWith('_overlay');

    if (isOverlay) {
        const isBogged = name === 'bogged_overlay';
        const cloth = isBogged ? [68, 98, 54] : [82, 104, 118];
        const accent = isBogged ? [174, 52, 46] : [196, 224, 236];
        paintBoxUV(c, 0, 0, 4, 4, 4, {
            all: (rx, ry, rw, rh) => {
                for (let y = 0; y < rh; y++) {
                    for (let x = 0; x < rw; x++) {
                        if ((x + y) % 2 === 0 || y === 0) c.put(rx + x, ry + y, cloth, 255);
                    }
                }
                c.put(rx + 1, ry, accent, 255);
            }
        }, rng, 1);
        paintBoxUV(c, 8, 8, 4, 6, 2, {
            all: (rx, ry, rw, rh) => {
                paintTexturedRect(c, rx, ry, rw, rh - 1, cloth, rng, 10);
                c.rect(rx, ry + rh - 1, rw, 1, accent, 255);
            }
        }, rng, 1);
        paintBoxUV(c, 20, 8, 1, 6, 1, { all: cloth }, rng, 1);
        return c.toPNG();
    }

    const bone = name === 'wither_skeleton' ? [38, 36, 40]
        : name === 'stray' ? [162, 178, 188]
        : name === 'bogged' ? [118, 128, 96]
        : [216, 212, 198];
    const socket = name === 'stray' ? [222, 246, 255] : name === 'wither_skeleton' ? [92, 92, 98] : [26, 24, 28];

    // Half-scale 32x16 of 64x32 skeleton
    paintBoxUV(c, 0, 0, 4, 4, 4, {
        all: bone,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, bone, rng, 8);
            c.put(rx + 1, ry + 1, socket, 255);
            c.put(rx + 2, ry + 1, socket, 255);
            c.rect(rx + 1, ry + 3, 2, 1, shadeRgb(bone, -36), 255);
        }
    }, rng, 1);
    paintBoxUV(c, 8, 8, 4, 6, 2, {
        all: (rx, ry, rw, rh) => {
            for (let y = 0; y < rh; y++) {
                for (let x = 0; x < rw; x++) {
                    const rib = y % 2 === 0;
                    c.put(rx + x, ry + y, shadeRgb(bone, rib ? 8 : -28), 255);
                }
            }
        }
    }, rng, 1);
    paintBoxUV(c, 20, 8, 1, 6, 1, { all: bone }, rng, 1);
    paintBoxUV(c, 0, 8, 1, 6, 1, { all: bone }, rng, 1);
    return c.toPNG();
}

function renderSlime(isMagma) {
    const c = makeCanvas(64, 32);
    const rng = makeRng(isMagma ? 'magmacube' : 'slime');

    if (isMagma) {
        const basalt = [44, 26, 26];
        const magma = [248, 166, 36];
        const hot = [255, 232, 98];
        for (let slice = 0; slice < 8; slice++) {
            const v = slice * 4;
            paintBoxUV(c, 0, v, 8, 1, 8, {
                all: (rx, ry, rw, rh) => {
                    for (let y = 0; y < rh; y++) {
                        for (let x = 0; x < rw; x++) {
                            const crack = (slice === 2 || slice === 5) && x % 2 === 0;
                            c.put(rx + x, ry + y, crack ? magma : shadeRgb(basalt, Math.round((rng() - 0.5) * 12)), 255);
                        }
                    }
                },
                front: (rx, ry, rw, rh) => {
                    paintTexturedRect(c, rx, ry, rw, rh, basalt, rng, 10);
                    if (slice === 2) {
                        c.rect(rx + 1, ry, 2, 1, hot, 255);
                        c.rect(rx + 5, ry, 2, 1, hot, 255);
                    }
                }
            }, rng, 1);
        }
        paintBoxUV(c, 0, 16, 4, 4, 4, { all: magma }, rng, 1);
        return c.toPNG();
    }

    const outer = [116, 198, 92];
    const inner = [88, 168, 66];
    paintBoxUV(c, 0, 0, 8, 8, 8, {
        all: (rx, ry, rw, rh) => {
            for (let y = 0; y < rh; y++) {
                for (let x = 0; x < rw; x++) {
                    c.put(rx + x, ry + y, shadeRgb(outer, Math.round((rng() - 0.5) * 14)), 185);
                }
            }
        }
    }, rng, 1);
    paintBoxUV(c, 0, 16, 6, 6, 6, {
        all: inner,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, inner, rng, 8);
            c.rect(rx + 1, ry + 1, 1, 2, [28, 42, 24], 255);
            c.rect(rx + 4, ry + 1, 1, 2, [28, 42, 24], 255);
            c.put(rx + 3, ry + 4, [28, 42, 24], 255);
        }
    }, rng, 1);
    return c.toPNG();
}

function renderSniffer() {
    const c = makeCanvas(192, 192);
    const rng = makeRng('sniffer');
    const moss = [74, 138, 64];
    const mossLight = [164, 196, 78];
    const crimson = [148, 48, 44];
    const teal = [44, 136, 130];
    const cream = [226, 208, 152];

    // Mossy shell & crimson body
    paintBoxUV(c, 62, 68, 40, 24, 29, {
        top: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, moss, rng, 14);
            for (let i = 0; i < 60; i++) {
                c.rect(rx + Math.floor(rng() * (rw - 2)), ry + Math.floor(rng() * (rh - 2)), 2, 2, mossLight, 255);
            }
        },
        all: crimson
    }, rng, 1);
    paintBoxUV(c, 62, 0, 40, 29, 29, { all: moss }, rng, 1);

    // Head + beak + floppy ears
    paintBoxUV(c, 8, 15, 13, 14, 11, {
        all: crimson,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, crimson, rng, 10);
            c.rect(rx + 2, ry + 4, 2, 2, [242, 240, 232], 255);
            c.rect(rx + 9, ry + 4, 2, 2, [242, 240, 232], 255);
        }
    }, rng, 1);
    paintBoxUV(c, 10, 0, 12, 2, 3, { all: teal }, rng, 1);
    paintBoxUV(c, 10, 4, 12, 5, 3, { all: cream }, rng, 1);
    paintBoxUV(c, 2, 0, 2, 19, 7, { all: teal }, rng, 1);
    paintBoxUV(c, 48, 0, 2, 19, 7, { all: teal }, rng, 1);

    // 6 chunky legs
    for (const [lu, lv] of [[0, 87], [0, 105], [0, 123], [32, 87], [32, 105], [32, 123]]) {
        paintBoxUV(c, lu, lv, 7, 10, 8, {
            all: (rx, ry, rw, rh) => {
                paintTexturedRect(c, rx, ry, rw, rh, crimson, rng, 10);
                paintTexturedRect(c, rx, ry + rh - 2, rw, 2, cream, rng, 6);
            }
        }, rng, 1);
    }
    return c.toPNG();
}

function renderSnowGolem() {
    const c = makeCanvas(64, 64);
    const rng = makeRng('snow_golem');
    const snow = [238, 244, 248];
    const coal = [34, 36, 40];
    const twig = [114, 78, 44];

    paintBoxUV(c, 0, 0, 8, 8, 8, {
        all: snow,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, snow, rng, 6);
            c.put(rx + 2, ry + 3, coal, 255);
            c.put(rx + 5, ry + 3, coal, 255);
            c.put(rx + 3, ry + 4, [224, 122, 42], 255);
            c.rect(rx + 2, ry + 6, 4, 1, coal, 255);
        }
    }, rng, 1);
    paintBoxUV(c, 0, 16, 10, 10, 10, {
        all: snow,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, snow, rng, 6);
            c.put(rx + 4, ry + 2, coal, 255);
            c.put(rx + 4, ry + 5, coal, 255);
            c.put(rx + 4, ry + 8, coal, 255);
        }
    }, rng, 1);
    paintBoxUV(c, 0, 36, 12, 12, 12, { all: snow }, rng, 1);
    paintBoxUV(c, 32, 0, 12, 2, 2, { all: twig }, rng, 1);
    return c.toPNG();
}

function renderSpider(variant) {
    const c = makeCanvas(64, 32);
    const rng = makeRng(`spider-${variant}`);
    if (variant === 'spider_eyes') {
        const eye = [238, 34, 34];
        const glow = [255, 118, 118];
        // Head front is at (40, 12) size 8x8
        for (const [ex, ey] of [[41, 14], [46, 14], [42, 16], [45, 16], [41, 18], [46, 18]]) {
            c.put(ex, ey, eye, 255);
            c.put(ex, ey + 1, glow, 220);
        }
        return c.toPNG();
    }

    const isCave = variant === 'cave_spider';
    const chitin = isCave ? [22, 58, 68] : [44, 36, 36];
    const mark = isCave ? [42, 116, 124] : [82, 58, 54];
    const eye = [218, 32, 32];

    paintBoxUV(c, 32, 4, 8, 8, 8, {
        all: chitin,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, chitin, rng, 8);
            c.put(rx + 1, ry + 2, eye, 255);
            c.put(rx + 6, ry + 2, eye, 255);
            c.put(rx + 2, ry + 4, eye, 255);
            c.put(rx + 5, ry + 4, eye, 255);
        }
    }, rng, 1);
    paintBoxUV(c, 0, 0, 6, 6, 6, { all: chitin }, rng, 1);
    paintBoxUV(c, 0, 12, 10, 8, 12, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, chitin, rng, 8);
            c.rect(rx + 2, ry + 2, Math.max(2, rw - 4), 2, mark, 255);
        }
    }, rng, 1);
    paintBoxUV(c, 18, 0, 16, 2, 2, { all: chitin }, rng, 1);
    return c.toPNG();
}

function renderSquid(isGlow) {
    const c = makeCanvas(64, 32);
    const rng = makeRng(isGlow ? 'glow_squid' : 'squid');
    const body = isGlow ? [28, 128, 134] : [46, 64, 96];
    const spot = isGlow ? [124, 252, 232] : [76, 98, 138];
    const eye = isGlow ? [154, 255, 242] : [238, 242, 248];

    paintBoxUV(c, 0, 0, 12, 16, 12, {
        all: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, body, rng, 10);
            for (let i = 0; i < 6; i++) {
                c.rect(rx + Math.floor(rng() * (rw - 2)), ry + Math.floor(rng() * (rh - 2)), 2, 2, spot, 255);
            }
        },
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, body, rng, 10);
            c.rect(rx + 2, ry + 9, 2, 2, eye, 255);
            c.rect(rx + 8, ry + 9, 2, 2, eye, 255);
            c.put(rx + 2, ry + 10, [24, 28, 36], 255);
            c.put(rx + 9, ry + 10, [24, 28, 36], 255);
        }
    }, rng, 1);
    paintBoxUV(c, 48, 0, 2, 18, 2, { all: spot }, rng, 1);
    return c.toPNG();
}

function renderStrider(variant) {
    const c = makeCanvas(64, 128);
    const rng = makeRng(`strider-${variant}`);
    if (variant === 'strider_saddle') {
        const leather = [132, 74, 38];
        const warp = [52, 178, 164];
        paintBoxUV(c, 0, 0, 16, 14, 16, {
            top: (rx, ry, rw, rh) => {
                paintTexturedRect(c, rx + 2, ry + 2, rw - 4, rh - 4, leather, rng, 8);
                c.rect(rx + 5, ry + 5, 6, 6, warp, 255);
            },
            front: (rx, ry, rw) => c.rect(rx, ry + 5, rw, 2, leather, 255),
            left: (rx, ry, rw) => c.rect(rx, ry + 5, rw, 2, leather, 255),
            right: (rx, ry, rw) => c.rect(rx, ry + 5, rw, 2, leather, 255)
        }, rng, 1);
        return c.toPNG();
    }

    const isCold = variant === 'strider_cold';
    const body = isCold ? [124, 134, 166] : [164, 52, 58];
    const leg = isCold ? [72, 76, 102] : [54, 40, 52];
    const bristle = [216, 214, 218];

    paintBoxUV(c, 0, 0, 16, 14, 16, {
        all: body,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, body, rng, 10);
            c.rect(rx + 2, ry + 4, 3, 2, [238, 232, 224], 255);
            c.rect(rx + 11, ry + 4, 3, 2, [238, 232, 224], 255);
            c.put(rx + 3, ry + 5, [34, 28, 32], 255);
            c.put(rx + 12, ry + 5, [34, 28, 32], 255);
        }
    }, rng, 1);
    paintBoxUV(c, 0, 32, 4, 17, 4, { all: leg }, rng, 1);
    paintBoxUV(c, 0, 55, 4, 17, 4, { all: leg }, rng, 1);
    // Strider bristles
    for (const by of [34, 50, 66]) {
        paintTexturedRect(c, 16, by, 24, 6, bristle, rng, 10);
    }
    return c.toPNG();
}

function renderTadpole() {
    const c = makeCanvas(16, 16);
    const rng = makeRng('tadpole');
    const body = [72, 58, 42];
    paintBoxUV(c, 0, 0, 3, 2, 3, {
        all: body,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, body, rng, 6);
            c.put(rx, ry, [218, 198, 96], 255);
            c.put(rx + rw - 1, ry, [218, 198, 96], 255);
        }
    }, rng, 1);
    paintTexturedRect(c, 0, 6, 8, 3, [104, 88, 66], rng, 8);
    return c.toPNG();
}

function renderTrident(isRiptide) {
    if (isRiptide) {
        const c = makeCanvas(64, 64);
        const rng = makeRng('trident_riptide');
        for (let y = 0; y < 64; y++) {
            for (let x = 0; x < 64; x++) {
                const wave = Math.sin(x * 0.25 + y * 0.18);
                if (wave > 0.45) {
                    const col = wave > 0.78 ? [234, 252, 255] : [86, 212, 224];
                    c.put(x, y, shadeRgb(col, Math.round((rng() - 0.5) * 14)), 220);
                }
            }
        }
        return c.toPNG();
    }

    const c = makeCanvas(32, 32);
    const rng = makeRng('trident');
    const cyan = [76, 182, 172];
    const light = [142, 232, 222];
    const gold = [226, 186, 62];
    paintTexturedRect(c, 0, 0, 4, 28, cyan, rng, 8);
    paintTexturedRect(c, 4, 0, 8, 6, light, rng, 8);
    c.rect(0, 6, 8, 2, gold, 255);
    return c.toPNG();
}

function renderSeaTurtle() {
    const c = makeCanvas(128, 64);
    const rng = makeRng('big_sea_turtle');
    const scute = [66, 122, 54];
    const groove = [42, 82, 36];
    const skin = [88, 138, 68];
    const belly = [224, 204, 144];

    paintBoxUV(c, 3, 0, 6, 5, 6, {
        all: skin,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, skin, rng, 8);
            c.put(rx + 1, ry + 2, [28, 32, 28], 255);
            c.put(rx + 4, ry + 2, [28, 32, 28], 255);
        }
    }, rng, 1);
    paintBoxUV(c, 7, 37, 12, 18, 10, {
        all: (rx, ry, rw, rh) => {
            for (let y = 0; y < rh; y++) {
                for (let x = 0; x < rw; x++) {
                    const hex = (x % 6 === 0 || y % 6 === 0);
                    c.put(rx + x, ry + y, shadeRgb(hex ? groove : scute, Math.round((rng() - 0.5) * 10)), 255);
                }
            }
        }
    }, rng, 1);
    paintBoxUV(c, 70, 33, 9, 18, 1, { all: belly }, rng, 1);
    for (const [fu, fv, fw, fh, fd] of [[27, 30, 13, 1, 5], [27, 24, 13, 1, 5], [1, 23, 4, 1, 10], [1, 12, 4, 1, 10]]) {
        paintBoxUV(c, fu, fv, fw, fh, fd, { all: skin }, rng, 1);
    }
    return c.toPNG();
}

function renderWarden(variant) {
    const c = makeCanvas(128, 128);
    const rng = makeRng(`warden-${variant}`);
    const glow = [42, 228, 242];
    const glowBright = [174, 252, 255];

    if (variant === 'warden_bioluminescent_layer') {
        // Luminous cyan tendrils & runes across ears, head, arms, torso
        c.rect(12, 14, 14, 16, glow, 220);
        c.rect(14, 16, 10, 12, [0, 0, 0], 0);
        c.rect(58, 2, 18, 18, glow, 235);
        c.rect(48, 56, 6, 16, glowBright, 200);
        c.rect(8, 66, 6, 16, glowBright, 200);
        return c.toPNG();
    }
    if (variant === 'warden_heart') {
        paintTexturedRect(c, 14, 16, 10, 10, glowBright, rng, 12);
        c.boxOutline(13, 15, 12, 12, glow, 255);
        return c.toPNG();
    }
    if (variant === 'warden_pulsating_spots_1' || variant === 'warden_pulsating_spots_2') {
        const count = 48;
        for (let i = 0; i < count; i++) {
            const sx = 6 + Math.floor(rng() * 88);
            const sy = 6 + Math.floor(rng() * 88);
            c.rect(sx, sy, 2, 2, variant === 'warden_pulsating_spots_1' ? glow : glowBright, 235);
        }
        return c.toPNG();
    }

    const sculk = [14, 38, 48];
    const sculkDark = [8, 20, 28];
    const bone = [202, 196, 174];
    paintBoxUV(c, 0, 0, 18, 21, 11, {
        all: sculk,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, sculk, rng, 10);
            for (let rib = 2; rib < rh - 3; rib += 4) {
                c.rect(rx + 2, ry + rib, rw - 4, 2, bone, 255);
            }
            c.rect(rx + 6, ry + 6, 6, 6, glow, 255);
        }
    }, rng, 1);
    paintBoxUV(c, 0, 32, 16, 16, 10, {
        all: sculkDark,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, sculkDark, rng, 8);
            c.rect(rx + 2, ry + 2, rw - 4, 4, bone, 255);
            c.rect(rx + 4, ry + 10, rw - 8, 4, glow, 255);
        }
    }, rng, 1);
    paintBoxUV(c, 58, 0, 10, 10, 1, { all: glow }, rng, 1);
    paintBoxUV(c, 58, 12, 10, 10, 1, { all: glow }, rng, 1);
    paintBoxUV(c, 44, 50, 8, 28, 8, { all: sculk }, rng, 1);
    paintBoxUV(c, 0, 58, 8, 28, 8, { all: sculk }, rng, 1);
    paintBoxUV(c, 76, 48, 6, 13, 6, { all: sculkDark }, rng, 1);
    paintBoxUV(c, 76, 76, 6, 13, 6, { all: sculkDark }, rng, 1);
    return c.toPNG();
}

function renderWither(variant) {
    const c = makeCanvas(64, 64);
    const rng = makeRng(`wither-${variant}`);
    if (variant === 'wither_armor') {
        for (let y = 0; y < 64; y++) {
            for (let x = 0; x < 64; x++) {
                if ((x + y * 2) % 7 === 0 || (x * 3 - y) % 11 === 0) {
                    c.put(x, y, [132, 198, 248], 210);
                }
            }
        }
        return c.toPNG();
    }

    const isInvuln = variant === 'wither_invulnerable';
    const bone = isInvuln ? [144, 158, 182] : [30, 28, 34];
    const rib = isInvuln ? [216, 232, 252] : [132, 128, 138];
    const eye = isInvuln ? [174, 236, 255] : [224, 228, 234];

    const paintHead = (u, v, sz) => {
        paintBoxUV(c, u, v, sz, sz, sz, {
            all: bone,
            front: (rx, ry, rw, rh) => {
                paintTexturedRect(c, rx, ry, rw, rh, bone, rng, 8);
                c.put(rx + 1, ry + 2, eye, 255);
                c.put(rx + rw - 2, ry + 2, eye, 255);
                c.rect(rx + 1, ry + rh - 2, rw - 2, 1, rib, 255);
            }
        }, rng, 1);
    };
    paintHead(0, 0, 8);
    paintHead(32, 0, 6);
    paintBoxUV(c, 0, 16, 3, 10, 3, { all: bone }, rng, 1);
    paintBoxUV(c, 0, 22, 11, 2, 2, { all: rib }, rng, 1);
    paintBoxUV(c, 12, 22, 3, 6, 3, { all: bone }, rng, 1);
    return c.toPNG();
}

function renderWolf(variant) {
    if (variant === 'wolf_collar') {
        const c = makeCanvas(64, 32);
        const rng = makeRng('wolf_collar');
        paintBoxUV(c, 21, 0, 8, 6, 7, {
            all: (rx, ry, rw, rh) => {
                paintTexturedRect(c, rx, ry, rw, 2, [246, 246, 246], rng, 6);
            }
        }, rng, 1);
        return c.toPNG();
    }

    const c = makeCanvas(32, 16);
    const rng = makeRng(`wolf-${variant}`);
    const fur = variant === 'wolf_angry' ? [156, 152, 148] : [206, 204, 198];
    const dark = [108, 104, 100];
    const eye = variant === 'wolf_angry' ? [226, 32, 32] : [28, 28, 32];

    // Half-scale 32x16 of 64x32 wolf
    paintBoxUV(c, 0, 0, 3, 3, 2, {
        all: fur,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, fur, rng, 8);
            c.put(rx, ry + 1, eye, 255);
            c.put(rx + rw - 1, ry + 1, eye, 255);
        }
    }, rng, 1);
    paintBoxUV(c, 0, 5, 2, 2, 2, { all: dark }, rng, 1);
    paintBoxUV(c, 10, 0, 4, 3, 4, { all: shadeRgb(fur, -14) }, rng, 1);
    paintBoxUV(c, 9, 7, 3, 5, 3, { all: fur }, rng, 1);
    paintBoxUV(c, 0, 9, 1, 4, 1, { all: fur }, rng, 1);
    paintBoxUV(c, 5, 9, 1, 4, 1, { all: fur }, rng, 1);
    return c.toPNG();
}

function renderZombie(variant) {
    const isHalf = variant === 'zombie';
    const size = isHalf ? 32 : 64;
    const scale = isHalf ? 0.5 : 1;
    const c = makeCanvas(size, size);
    const rng = makeRng(`zombie-${variant}`);

    if (variant === 'drowned_outer_layer') {
        const moss = [52, 142, 118];
        const glow = [106, 248, 224];
        paintBoxUV(c, 0, 0, 8, 8, 8, {
            all: (rx, ry, rw, rh) => {
                for (let y = 0; y < rh; y += 2) {
                    for (let x = 0; x < rw; x += 2) {
                        if (rng() > 0.55) c.put(rx + x, ry + y, rng() > 0.8 ? glow : moss, 220);
                    }
                }
            }
        }, rng, 1);
        paintBoxUV(c, 16, 32, 8, 12, 4, {
            all: (rx, ry, rw, rh) => {
                for (let y = 0; y < rh; y += 2) {
                    for (let x = 0; x < rw; x += 2) {
                        if (rng() > 0.6) c.put(rx + x, ry + y, moss, 210);
                    }
                }
            }
        }, rng, 1);
        return c.toPNG();
    }

    const skin = variant === 'drowned' ? [68, 118, 114] : variant === 'husk' ? [164, 146, 110] : [92, 134, 72];
    const shirt = variant === 'drowned' ? [56, 94, 88] : variant === 'husk' ? [114, 94, 68] : [44, 128, 136];
    const pants = variant === 'drowned' ? [44, 68, 72] : variant === 'husk' ? [82, 68, 52] : [54, 52, 122];
    const eye = variant === 'drowned' ? [112, 250, 232] : [28, 32, 28];

    paintBoxUV(c, 0, 0, 8, 8, 8, {
        all: skin,
        front: (rx, ry, rw, rh) => {
            paintTexturedRect(c, rx, ry, rw, rh, skin, rng, 10);
            c.put(rx + Math.max(0, Math.round(1 * scale)), ry + Math.round(4 * scale), eye, 255);
            c.put(rx + Math.min(rw - 1, Math.round(5 * scale)), ry + Math.round(4 * scale), eye, 255);
        }
    }, rng, scale);
    paintBoxUV(c, 16, 16, 8, 12, 4, { all: shirt }, rng, scale);
    paintBoxUV(c, 40, 16, 4, 12, 4, { all: skin }, rng, scale);
    paintBoxUV(c, 32, 48, 4, 12, 4, { all: skin }, rng, scale);
    paintBoxUV(c, 0, 16, 4, 12, 4, { all: pants }, rng, scale);
    paintBoxUV(c, 16, 48, 4, 12, 4, { all: pants }, rng, scale);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

function renderTarget(spec) {
    const { target, width, height } = spec;
    const rel = target.replace(/^assets\/minecraft\/textures\/entity\//, '');

    if (rel === 'shield_base.png') return { bytes: renderShieldBase(true), recipe: 'shield-base-v1' };
    if (rel === 'shield_base_nopattern.png') return { bytes: renderShieldBase(false), recipe: 'shield-base-v1' };
    if (rel.startsWith('shield/')) {
        const pat = rel.slice('shield/'.length, -'.png'.length);
        return { bytes: renderShieldPattern(pat), recipe: 'shield-heraldry-mask-v1' };
    }

    if (rel === 'shulker/spark.png') return { bytes: renderShulkerSpark(), recipe: 'shulker-spark-v1' };
    if (rel.startsWith('shulker/')) {
        const base = rel.slice('shulker/'.length, -'.png'.length);
        const color = base === 'shulker' ? null : base.replace(/^shulker_/, '');
        return { bytes: renderShulker(color), recipe: 'shulker-shell-v1' };
    }

    if (rel.startsWith('signs/hanging/')) {
        const wood = rel.slice('signs/hanging/'.length, -'.png'.length);
        return { bytes: renderHangingSign(wood), recipe: 'hanging-sign-uv-v1' };
    }
    if (rel.startsWith('signs/')) {
        const wood = rel.slice('signs/'.length, -'.png'.length);
        return { bytes: renderStandingSign(wood), recipe: 'standing-sign-uv-v1' };
    }

    const playerMatch = rel.match(/^player\/(slim|wide)\/([a-z]+)\.png$/);
    if (playerMatch) {
        return { bytes: renderPlayerSkin(playerMatch[2], playerMatch[1] === 'slim'), recipe: 'player-skin-uv-v1' };
    }

    if (rel === 'villager/villager.png') return { bytes: renderVillagerBase(width, height, false), recipe: 'villager-base-uv-v1' };
    if (rel === 'zombie_villager/zombie_villager.png') return { bytes: renderVillagerBase(width, height, true), recipe: 'zombie-villager-base-uv-v1' };
    if (rel === 'wandering_trader.png') return { bytes: renderVillagerBase(width, height, false, true), recipe: 'wandering-trader-uv-v1' };
    if (rel === 'witch.png') return { bytes: renderWitch(), recipe: 'witch-uv-v1' };

    const villTypeMatch = rel.match(/^(villager|zombie_villager)\/type\/([a-z_]+)\.png$/);
    if (villTypeMatch) {
        return { bytes: renderVillagerTypeOverlay(villTypeMatch[2], width, height), recipe: `${villTypeMatch[1]}-biome-type-v1` };
    }
    const villProfMatch = rel.match(/^(villager|zombie_villager)\/profession\/([a-z_]+)\.png$/);
    if (villProfMatch) {
        return { bytes: renderVillagerProfessionOverlay(villProfMatch[2], width, height), recipe: `${villProfMatch[1]}-profession-v1` };
    }
    const villLevelMatch = rel.match(/^(villager|zombie_villager)\/profession_level\/([a-z_]+)\.png$/);
    if (villLevelMatch) {
        return { bytes: renderVillagerLevelBadge(villLevelMatch[2], width, height), recipe: `${villLevelMatch[1]}-level-badge-v1` };
    }

    if (rel.startsWith('llama/decor/')) {
        const name = rel.slice('llama/decor/'.length, -'.png'.length);
        return { bytes: renderLlamaDecor(name), recipe: 'llama-decor-carpet-v1' };
    }
    if (rel.startsWith('llama/')) {
        const variant = rel.slice('llama/'.length, -'.png'.length);
        return { bytes: renderLlama(variant), recipe: 'llama-coat-uv-v1' };
    }

    if (rel === 'minecart.png') return { bytes: renderMinecart(), recipe: 'minecart-iron-uv-v1' };
    if (rel.startsWith('panda/')) return { bytes: renderPanda(rel.slice('panda/'.length, -'.png'.length)), recipe: 'panda-coat-uv-v1' };
    if (rel.startsWith('parrot/')) return { bytes: renderParrot(rel.slice('parrot/'.length, -'.png'.length)), recipe: 'parrot-plumage-uv-v1' };
    if (rel === 'phantom.png') return { bytes: renderPhantom(), recipe: 'phantom-uv-v1' };
    if (rel === 'pig/pig.png') return { bytes: renderPig(false), recipe: 'pig-uv-v1' };
    if (rel === 'pig/pig_saddle.png') return { bytes: renderPig(true), recipe: 'pig-saddle-uv-v1' };
    if (rel.startsWith('piglin/')) return { bytes: renderPiglin(rel.slice('piglin/'.length, -'.png'.length)), recipe: 'piglin-uv-v1' };

    if (rel === 'projectiles/wind_charge.png') return { bytes: renderWindCharge(), recipe: 'wind-charge-uv-v1' };
    if (rel.startsWith('projectiles/')) return { bytes: renderArrow(rel.slice('projectiles/'.length, -'.png'.length)), recipe: 'arrow-projectile-uv-v1' };

    if (rel.startsWith('rabbit/')) return { bytes: renderRabbit(rel.slice('rabbit/'.length, -'.png'.length)), recipe: 'rabbit-coat-uv-v1' };
    if (rel === 'sheep/sheep.png') return { bytes: renderSheep(false), recipe: 'sheep-skin-uv-v1' };
    if (rel === 'sheep/sheep_fur.png') return { bytes: renderSheep(true), recipe: 'sheep-wool-uv-v1' };
    if (rel === 'silverfish.png') return { bytes: renderSilverfish(), recipe: 'silverfish-uv-v1' };
    if (rel.startsWith('skeleton/')) return { bytes: renderSkeleton(rel.slice('skeleton/'.length, -'.png'.length)), recipe: 'skeleton-uv-v1' };
    if (rel === 'slime/slime.png') return { bytes: renderSlime(false), recipe: 'slime-uv-v1' };
    if (rel === 'slime/magmacube.png') return { bytes: renderSlime(true), recipe: 'magmacube-uv-v1' };
    if (rel === 'sniffer/sniffer.png') return { bytes: renderSniffer(), recipe: 'sniffer-uv-v1' };
    if (rel === 'snow_golem.png') return { bytes: renderSnowGolem(), recipe: 'snow-golem-uv-v1' };
    if (rel === 'spider_eyes.png') return { bytes: renderSpider('spider_eyes'), recipe: 'spider-eyes-uv-v1' };
    if (rel.startsWith('spider/')) return { bytes: renderSpider(rel.slice('spider/'.length, -'.png'.length)), recipe: 'spider-uv-v1' };
    if (rel === 'squid/squid.png') return { bytes: renderSquid(false), recipe: 'squid-uv-v1' };
    if (rel === 'squid/glow_squid.png') return { bytes: renderSquid(true), recipe: 'glow-squid-uv-v1' };
    if (rel.startsWith('strider/')) return { bytes: renderStrider(rel.slice('strider/'.length, -'.png'.length)), recipe: 'strider-uv-v1' };
    if (rel === 'tadpole/tadpole.png') return { bytes: renderTadpole(), recipe: 'tadpole-uv-v1' };
    if (rel === 'trident.png') return { bytes: renderTrident(false), recipe: 'trident-uv-v1' };
    if (rel === 'trident_riptide.png') return { bytes: renderTrident(true), recipe: 'trident-riptide-uv-v1' };
    if (rel === 'turtle/big_sea_turtle.png') return { bytes: renderSeaTurtle(), recipe: 'sea-turtle-uv-v1' };
    if (rel.startsWith('warden/')) return { bytes: renderWarden(rel.slice('warden/'.length, -'.png'.length)), recipe: 'warden-sculk-uv-v1' };
    if (rel.startsWith('wither/')) return { bytes: renderWither(rel.slice('wither/'.length, -'.png'.length)), recipe: 'wither-uv-v1' };
    if (rel.startsWith('wolf/')) return { bytes: renderWolf(rel.slice('wolf/'.length, -'.png'.length)), recipe: 'wolf-uv-v1' };
    if (rel.startsWith('zombie/')) return { bytes: renderZombie(rel.slice('zombie/'.length, -'.png'.length)), recipe: 'zombie-uv-v1' };

    throw new Error(`Unhandled shard target: ${target}`);
}

export function buildCoreEntitiesB({ outDir } = {}) {
    const specs = loadEntitySpecs();
    const entries = specs.map((spec) => {
        const { bytes, recipe } = renderTarget(spec);
        const decoded = decodePNG(bytes);
        if (decoded.width !== spec.width || decoded.height !== spec.height) {
            throw new Error(`Dimension mismatch on ${spec.target}: expected ${spec.width}x${spec.height}, got ${decoded.width}x${decoded.height}`);
        }
        return { target: spec.target, bytes, recipe };
    });

    const opts = {
        shard: 'core-entities-b',
        producer: 'core-entities-b',
        entries,
        receiptDir: RECEIPT_DIR
    };
    if (outDir !== undefined) opts.outDir = outDir;
    return writeExpansionOutputs(opts);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const result = buildCoreEntitiesB();
    console.log(JSON.stringify(result, null, 2));
}
