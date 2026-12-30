// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Core entities raster producer for work/mega-wave-20261226/shard-2-entities-a.json:
// 237 entity, block-entity, banner, bed, boat, cat, horse, dragon, illager, and aquatic UVs.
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

const SHARD_FILE = 'work/mega-wave-20261226/shard-2-entities-a.json';
const RECEIPT_DIR = 'work/mega-wave-20261226';

// ---------------------------------------------------------------------------
// Shared UV Box & Pixel Art Helpers
// ---------------------------------------------------------------------------

function clamp(v, lo = 0, hi = 255) {
    return Math.max(lo, Math.min(hi, Math.round(v)));
}

/**
 * Paint a textured rectangular UV face with optional edge seam and material noise.
 */
function paintFace(c, x0, y0, w, h, baseRgb, rng, opts = {}) {
    if (w <= 0 || h <= 0) return;
    const {
        noise = 10,
        alpha = 255,
        edgeDelta = -18,
        hiDelta = 12,
        grain = null, // 'wood' | 'fur' | 'cloth' | 'scale' | 'stone' | 'metal'
        seamEvery = 4
    } = opts;
    for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
            const onBorder = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
            const onTopHi = (dx === 1 || dy === 1) && !onBorder && w > 2 && h > 2;
            let delta = Math.round((rng() - 0.5) * 2 * noise);
            if (onBorder) delta += edgeDelta;
            else if (onTopHi) delta += hiDelta;

            if (grain === 'wood') {
                if (dy % seamEvery === 0) delta -= 20;
                else delta += Math.round(Math.sin((dx + dy * 2) * 0.65) * 8);
            } else if (grain === 'fur') {
                if ((dx + dy) % 3 === 0) delta += 6;
                if ((dx * 3 + dy) % 5 === 0) delta -= 7;
            } else if (grain === 'cloth') {
                delta += ((dx + dy) % 2 === 0 ? 5 : -5);
            } else if (grain === 'scale') {
                const checker = ((Math.floor(dx / 2) + Math.floor(dy / 2)) % 2 === 0);
                delta += checker ? 8 : -8;
            } else if (grain === 'stone') {
                if ((dx * 5 + dy * 3) % 7 === 0) delta -= 10;
            } else if (grain === 'metal') {
                if (dx === dy || dx + dy === w - 1) delta += 8;
            }
            c.put(x0 + dx, y0 + dy, shadeRgb(baseRgb, delta), alpha);
        }
    }
}

/**
 * Paint a standard Minecraft UV cuboid of size (w, h, d) anchored at (u, v).
 * Scales cleanly if target canvas is half-res (e.g., scale=0.5).
 */
function paintUvBox(c, u, v, w, h, d, baseRgb, rng, opts = {}) {
    const scale = opts.scale ?? 1;
    const su = Math.round(u * scale);
    const sv = Math.round(v * scale);
    const sw = Math.max(1, Math.round(w * scale));
    const sh = Math.max(1, Math.round(h * scale));
    const sd = Math.max(1, Math.round(d * scale));

    const topRgb = shadeRgb(baseRgb, 14);
    const botRgb = shadeRgb(baseRgb, -24);
    const frontRgb = baseRgb;
    const sideRgb = shadeRgb(baseRgb, -10);
    const backRgb = shadeRgb(baseRgb, -16);

    paintFace(c, su + sd, sv, sw, sd, topRgb, rng, opts);
    paintFace(c, su + sd + sw, sv, sw, sd, botRgb, rng, opts);
    paintFace(c, su, sv + sd, sd, sh, sideRgb, rng, opts);
    paintFace(c, su + sd, sv + sd, sw, sh, frontRgb, rng, opts);
    paintFace(c, su + sd + sw, sv + sd, sd, sh, sideRgb, rng, opts);
    paintFace(c, su + sd + sw + sd, sv + sd, sw, sh, backRgb, rng, opts);
}

function drawBitmap(c, x0, y0, rows, pal, alpha = 255) {
    for (let y = 0; y < rows.length; y++) {
        const row = rows[y];
        for (let x = 0; x < row.length; x++) {
            const ch = row[x];
            if (ch !== '.' && pal[ch]) {
                c.put(x0 + x, y0 + y, pal[ch], alpha);
            }
        }
    }
}

function drawEyes(c, lx, ly, rx, ry, w, h, eyeRgb, pupilRgb = null) {
    c.rect(lx, ly, w, h, eyeRgb, 255);
    c.rect(rx, ry, w, h, eyeRgb, 255);
    if (pupilRgb && w >= 2) {
        c.put(lx + Math.floor(w / 2), ly, pupilRgb, 255);
        c.put(rx, ry, pupilRgb, 255);
    }
}

// ---------------------------------------------------------------------------
// 1. Banners (base + 39 neutral white grayscale alpha masks, 64x64)
// ---------------------------------------------------------------------------

function buildBannerBase() {
    const c = makeCanvas(64, 64);
    const rng = makeRng('banner-base');
    const cloth = [234, 228, 214];
    const clothEdge = [204, 196, 180];
    // Cloth front (x=1..20, y=1..40) and back (x=22..41, y=1..40)
    paintFace(c, 1, 1, 20, 40, cloth, rng, { grain: 'cloth', noise: 6, edgeDelta: -8, hiDelta: 6 });
    paintFace(c, 22, 1, 20, 40, shadeRgb(cloth, -8), rng, { grain: 'cloth', noise: 6, edgeDelta: -8, hiDelta: 4 });
    // Cloth thin side/top/bottom edges
    c.rect(0, 1, 1, 40, clothEdge, 255);
    c.rect(21, 1, 1, 40, clothEdge, 255);
    c.rect(42, 1, 1, 40, clothEdge, 255);
    c.rect(1, 0, 20, 1, clothEdge, 255);
    c.rect(22, 0, 20, 1, clothEdge, 255);
    c.rect(1, 41, 20, 1, clothEdge, 255);
    c.rect(22, 41, 20, 1, clothEdge, 255);
    // Pole & crossbar wood UVs
    const oak = [164, 122, 72];
    paintUvBox(c, 44, 0, 2, 42, 2, oak, rng, { grain: 'wood', noise: 8 });
    paintUvBox(c, 0, 42, 20, 2, 2, oak, rng, { grain: 'wood', noise: 8 });
    return c.toPNG();
}

function patternAlphaAt(name, u, v) {
    // u in 0..19 (width 20), v in 0..39 (height 40)
    const cx = 9.5;
    const cy = 19.5;
    switch (name) {
        case 'border':
            return (u < 2 || u > 17 || v < 2 || v > 37) ? 255 : 0;
        case 'curly_border': {
            if (u === 0 || u === 19 || v === 0 || v === 39) return 255;
            if ((u < 3 || u > 16) && (v % 4 < 2)) return 255;
            if ((v < 3 || v > 36) && (u % 4 < 2)) return 255;
            return 0;
        }
        case 'bricks': {
            const row = Math.floor(v / 5);
            const off = (row % 2) * 3;
            const onH = v % 5 === 0;
            const onV = (u + off) % 6 === 0;
            return (onH || onV) ? 35 : 235;
        }
        case 'circle':
            return Math.hypot(u - cx, (v - cy) * 0.72) <= 5.6 ? 255 : 0;
        case 'rhombus':
            return (Math.abs(u - cx) / 9.5 + Math.abs(v - cy) / 14.5) <= 1.0 ? 255 : 0;
        case 'cross': {
            const d1 = Math.abs(u / 19 - v / 39);
            const d2 = Math.abs((19 - u) / 19 - v / 39);
            return (d1 <= 0.14 || d2 <= 0.14) ? 255 : 0;
        }
        case 'straight_cross':
            return (u >= 8 && u <= 11) || (v >= 17 && v <= 22) ? 255 : 0;
        case 'diagonal_left':
            return (u / 20 + v / 40) <= 1.0 ? 255 : 0;
        case 'diagonal_right':
            return ((19 - u) / 20 + v / 40) <= 1.0 ? 255 : 0;
        case 'diagonal_up_left':
            return (u / 20 + (39 - v) / 40) <= 1.0 ? 255 : 0;
        case 'diagonal_up_right':
            return ((19 - u) / 20 + (39 - v) / 40) <= 1.0 ? 255 : 0;
        case 'gradient':
            return clamp(255 * (1 - v / 39));
        case 'gradient_up':
            return clamp(255 * (v / 39));
        case 'half_horizontal':
            return v < 20 ? 255 : 0;
        case 'half_horizontal_bottom':
            return v >= 20 ? 255 : 0;
        case 'half_vertical':
            return u < 10 ? 255 : 0;
        case 'half_vertical_right':
            return u >= 10 ? 255 : 0;
        case 'small_stripes':
            return (u % 5 < 2) ? 255 : 0;
        case 'square_bottom_left':
            return (u < 10 && v >= 30) ? 255 : 0;
        case 'square_bottom_right':
            return (u >= 10 && v >= 30) ? 255 : 0;
        case 'square_top_left':
            return (u < 10 && v < 10) ? 255 : 0;
        case 'square_top_right':
            return (u >= 10 && v < 10) ? 255 : 0;
        case 'stripe_bottom':
            return v >= 30 ? 255 : 0;
        case 'stripe_top':
            return v < 10 ? 255 : 0;
        case 'stripe_left':
            return u < 5 ? 255 : 0;
        case 'stripe_right':
            return u >= 15 ? 255 : 0;
        case 'stripe_center':
            return (u >= 7 && u <= 12) ? 255 : 0;
        case 'stripe_middle':
            return (v >= 16 && v <= 23) ? 255 : 0;
        case 'stripe_downleft':
            return Math.abs((19 - u) / 19 - v / 39) <= 0.14 ? 255 : 0;
        case 'stripe_downright':
            return Math.abs(u / 19 - v / 39) <= 0.14 ? 255 : 0;
        case 'triangle_bottom':
            return v >= 39 - (9.5 - Math.abs(u - cx)) * 1.45 ? 255 : 0;
        case 'triangle_top':
            return v <= (9.5 - Math.abs(u - cx)) * 1.45 ? 255 : 0;
        case 'triangles_bottom':
            return v >= 35 + Math.abs((u % 5) - 2) * 2 ? 255 : 0;
        case 'triangles_top':
            return v <= 4 - Math.abs((u % 5) - 2) * 2 ? 255 : 0;
        case 'creeper': {
            const x = u - 4, y = v - 12;
            if (x < 0 || x >= 12 || y < 0 || y >= 14) return 0;
            // Eyes
            if (y >= 1 && y <= 4 && ((x >= 1 && x <= 4) || (x >= 7 && x <= 10))) return 255;
            // Nose bridge
            if (y >= 5 && y <= 7 && x >= 4 && x <= 7) return 255;
            // Mouth
            if (y >= 7 && y <= 12 && (x >= 2 && x <= 9)) {
                if (y >= 10 && x >= 4 && x <= 7) return 0;
                return 255;
            }
            return 0;
        }
        case 'flower': {
            const dx = u - cx;
            const dy = (v - cy) * 0.85;
            const r = Math.hypot(dx, dy);
            if (r < 2.2) return 0;
            if (r <= 3.1) return 245;
            const ang = Math.atan2(dy, dx);
            const petal = 4.6 + 2.4 * Math.cos(ang * 8);
            return r <= petal ? 255 : 0;
        }
        case 'globe': {
            const dx = u - cx;
            const dy = (v - cy) * 0.8;
            const r = Math.hypot(dx, dy);
            if (r > 6.5) return 0;
            if (r > 5.3) return 255;
            if (Math.abs(dx) < 1.2 || Math.abs(dy) < 1.1) return 225;
            if ((dx < -1 && dy < 0) || (dx > 1.2 && dy > 0.5)) return 255;
            return 75;
        }
        case 'mojang': {
            const dx = u - cx;
            const dy = (v - cy) * 0.85;
            const r = Math.hypot(dx, dy);
            if (r > 6.8) return 0;
            if (r > 4.8 && dy > -3.5) return 255;
            if (Math.abs(dx) < 1.8 && dy > -5 && dy < 2.5) return 255;
            if (dx > 0.5 && dy < -1.5 && r < 5.5) return 255;
            return 0;
        }
        case 'piglin': {
            const x = u - 3, y = v - 13;
            if (x < 0 || x >= 14 || y < 0 || y >= 12) return 0;
            // Snout outer silhouette with tusks & nostrils
            const inSnout = x >= 2 && x <= 11 && y >= 3 && y <= 10;
            const inEars = y <= 3 && (x <= 3 || x >= 10);
            const inTusks = y >= 8 && y <= 11 && (x === 1 || x === 12);
            const inNostril = y >= 5 && y <= 7 && (x === 4 || x === 9);
            if (inNostril) return 0;
            return (inSnout || inEars || inTusks) ? 255 : 0;
        }
        case 'skull': {
            const x = u - 4, y = v - 11;
            if (x < 0 || x >= 12 || y < 0 || y >= 16) return 0;
            // Cranium
            if (y >= 0 && y <= 8 && x >= 2 && x <= 9) {
                if (y >= 3 && y <= 5 && (x === 3 || x === 4 || x === 7 || x === 8)) return 0;
                if (y === 7 && (x === 5 || x === 6)) return 0;
                return 255;
            }
            // Jaw/teeth
            if (y >= 9 && y <= 10 && (x === 3 || x === 5 || x === 6 || x === 8)) return 255;
            // Crossbones
            if (y >= 11 && y <= 15 && (Math.abs(x - (y - 10)) <= 1 || Math.abs((11 - x) - (y - 10)) <= 1)) return 255;
            return 0;
        }
        default:
            return 0;
    }
}

function buildBannerPattern(name) {
    const c = makeCanvas(64, 64);
    const white = [255, 255, 255];
    for (let v = 0; v < 40; v++) {
        for (let u = 0; u < 20; u++) {
            const a = patternAlphaAt(name, u, v);
            if (a > 0) {
                c.put(1 + u, 1 + v, white, a);
                c.put(22 + u, 1 + v, white, a);
            }
        }
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 2. Beds (16 dyed UV sheets, 64x64)
// ---------------------------------------------------------------------------

function buildBed(color) {
    const c = makeCanvas(64, 64);
    const rng = makeRng(`bed-${color}`);
    const dye = DYE_PALETTE[color] || DYE_PALETTE.red;
    const blanket = color === 'white' ? [216, 222, 230] : dye;
    const pillow = [244, 245, 248];
    const oak = [164, 122, 72];
    const frame = [138, 98, 54];

    // Head piece (x=0..43, y=0..21)
    paintFace(c, 6, 0, 16, 6, oak, rng, { grain: 'wood', noise: 8 });
    paintFace(c, 22, 0, 16, 6, frame, rng, { grain: 'wood', noise: 8 });
    // Pillow top (y=6..15) + blanket fold (y=16..21)
    paintFace(c, 6, 6, 16, 10, pillow, rng, { grain: 'cloth', noise: 6, edgeDelta: -10, hiDelta: 10 });
    paintFace(c, 6, 16, 16, 2, [232, 234, 238], rng, { grain: 'cloth', noise: 4 });
    paintFace(c, 6, 18, 16, 4, blanket, rng, { grain: 'cloth', noise: 8 });
    // Side walls of head
    paintFace(c, 0, 6, 6, 10, shadeRgb(pillow, -12), rng, { grain: 'cloth', noise: 5 });
    paintFace(c, 0, 16, 6, 6, shadeRgb(blanket, -12), rng, { grain: 'cloth', noise: 7 });
    paintFace(c, 22, 6, 6, 10, shadeRgb(pillow, -12), rng, { grain: 'cloth', noise: 5 });
    paintFace(c, 22, 16, 6, 6, shadeRgb(blanket, -12), rng, { grain: 'cloth', noise: 7 });
    paintFace(c, 28, 6, 16, 16, frame, rng, { grain: 'wood', noise: 8 });

    // Foot piece (x=0..43, y=22..43)
    paintFace(c, 6, 22, 16, 6, oak, rng, { grain: 'wood', noise: 8 });
    paintFace(c, 6, 28, 16, 16, blanket, rng, { grain: 'cloth', noise: 9, edgeDelta: -14, hiDelta: 10 });
    paintFace(c, 0, 28, 6, 13, shadeRgb(blanket, -10), rng, { grain: 'cloth', noise: 7 });
    paintFace(c, 0, 41, 6, 3, oak, rng, { grain: 'wood', noise: 6 });
    paintFace(c, 22, 28, 6, 13, shadeRgb(blanket, -10), rng, { grain: 'cloth', noise: 7 });
    paintFace(c, 22, 41, 6, 3, oak, rng, { grain: 'wood', noise: 6 });
    paintFace(c, 28, 28, 16, 16, frame, rng, { grain: 'wood', noise: 8 });

    // 4 standard MC bed leg UVs at x=50..61, y=0..23
    for (let i = 0; i < 4; i++) {
        paintUvBox(c, 50, i * 6, 3, 3, 3, oak, rng, { grain: 'wood', noise: 7 });
    }
    // Additional oak wooden slats/legs strip in y=45..59 cleanly boxed
    for (let i = 0; i < 4; i++) {
        paintFace(c, 2 + i * 10, 46, 8, 12, oak, rng, { grain: 'wood', noise: 8 });
    }
    paintFace(c, 42, 46, 18, 10, frame, rng, { grain: 'wood', noise: 8 });
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 3. Boats & Chest Boats (9 wood species)
// ---------------------------------------------------------------------------

const WOOD_PALETTES = Object.freeze({
    oak: { base: [164, 128, 76], trim: [122, 92, 52], accent: [188, 152, 96] },
    spruce: { base: [118, 84, 52], trim: [84, 58, 34], accent: [142, 104, 66] },
    birch: { base: [212, 198, 148], trim: [166, 154, 112], accent: [232, 222, 178] },
    jungle: { base: [168, 118, 84], trim: [126, 84, 58], accent: [192, 142, 104] },
    acacia: { base: [176, 94, 52], trim: [132, 66, 34], accent: [204, 118, 68] },
    cherry: { base: [222, 172, 168], trim: [172, 116, 116], accent: [242, 196, 194] },
    dark_oak: { base: [74, 48, 28], trim: [48, 30, 16], accent: [96, 66, 40] },
    mangrove: { base: [136, 58, 48], trim: [94, 38, 32], accent: [164, 78, 66] },
    bamboo: { base: [214, 188, 88], trim: [154, 134, 54], accent: [236, 214, 118] }
});

function buildBoat(wood, isChestBoat, width, height) {
    const c = makeCanvas(width, height);
    const rng = makeRng(`boat-${wood}-${isChestBoat}`);
    const pal = WOOD_PALETTES[wood] || WOOD_PALETTES.oak;
    const scale = width / 128;
    const isBamboo = wood === 'bamboo';
    const grain = isBamboo ? 'wood' : 'wood';

    // Bottom deck (0, 0, 28, 20, 3)
    paintUvBox(c, 0, 0, 28, 20, 3, pal.base, rng, { grain, scale, noise: 9 });
    // Port & starboard sides
    paintUvBox(c, 0, 19, 18, 6, 4, pal.trim, rng, { grain, scale, noise: 8 });
    paintUvBox(c, 0, 27, 28, 6, 2, pal.base, rng, { grain, scale, noise: 8 });
    paintUvBox(c, 0, 35, 28, 6, 2, pal.base, rng, { grain, scale, noise: 8 });
    paintUvBox(c, 0, 43, 18, 6, 4, pal.trim, rng, { grain, scale, noise: 8 });

    if (isBamboo) {
        // Vertical bamboo culm node bands across hull
        const hullW = Math.round(58 * scale);
        for (let x = 2; x < hullW; x += Math.max(2, Math.round(6 * scale))) {
            c.rect(x, 0, 1, Math.round(48 * scale), pal.trim, 255);
        }
    }

    // Left & right paddles
    paintUvBox(c, 62, 0, 2, 18, 2, pal.accent, rng, { grain: 'wood', scale, noise: 6 });
    paintUvBox(c, 62, 20, 2, 18, 2, pal.accent, rng, { grain: 'wood', scale, noise: 6 });

    if (isChestBoat) {
        // Oak chest UV block placed in bottom-right region (scaled onto 64x64)
        const oak = WOOD_PALETTES.oak;
        paintUvBox(c, 0, 64, 14, 5, 14, oak.base, rng, { grain: 'wood', scale, noise: 8 });
        paintUvBox(c, 0, 84, 14, 10, 14, oak.trim, rng, { grain: 'wood', scale, noise: 8 });
        // Iron & gold chest latch
        const lx = Math.round(14 * scale);
        const ly = Math.round(78 * scale);
        c.rect(lx, ly, Math.max(2, Math.round(4 * scale)), Math.max(2, Math.round(6 * scale)), [228, 198, 72], 255);
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 4. Cats & Ocelot (12 breeds + collar)
// ---------------------------------------------------------------------------

const CAT_BREEDS = Object.freeze({
    all_black: { base: [28, 28, 34], sec: [20, 20, 26], belly: [36, 36, 44], eye: [244, 174, 42], nose: [44, 38, 44], pattern: 'solid' },
    black: { base: [28, 28, 34], sec: [232, 236, 240], belly: [228, 232, 236], eye: [118, 214, 72], nose: [230, 152, 162], pattern: 'tuxedo' },
    british_shorthair: { base: [138, 144, 156], sec: [114, 120, 132], belly: [174, 180, 190], eye: [234, 162, 46], nose: [188, 132, 142], pattern: 'shorthair' },
    calico: { base: [236, 228, 212], sec: [216, 118, 44], patch: [36, 34, 40], belly: [242, 238, 228], eye: [126, 204, 72], nose: [232, 154, 164], pattern: 'calico' },
    jellie: { base: [148, 154, 164], sec: [238, 240, 244], belly: [238, 240, 244], eye: [106, 216, 86], nose: [232, 154, 164], pattern: 'tuxedo' },
    ocelot: { base: [226, 174, 82], sec: [96, 62, 34], belly: [242, 224, 182], eye: [124, 212, 74], nose: [214, 132, 128], pattern: 'spots' },
    persian: { base: [234, 204, 172], sec: [210, 172, 138], belly: [246, 232, 212], eye: [94, 184, 236], nose: [228, 152, 158], pattern: 'mask' },
    ragdoll: { base: [242, 234, 222], sec: [96, 74, 62], belly: [246, 242, 234], eye: [82, 168, 238], nose: [112, 82, 72], pattern: 'points' },
    red: { base: [220, 122, 46], sec: [176, 82, 24], belly: [242, 232, 218], eye: [124, 214, 78], nose: [232, 148, 154], pattern: 'tabby' },
    siamese: { base: [226, 210, 184], sec: [78, 58, 48], belly: [238, 226, 204], eye: [76, 172, 244], nose: [84, 62, 52], pattern: 'points' },
    tabby: { base: [148, 108, 72], sec: [74, 50, 32], belly: [224, 212, 194], eye: [124, 214, 78], nose: [214, 136, 136], pattern: 'tabby' },
    white: { base: [240, 242, 246], sec: [218, 222, 228], belly: [248, 248, 250], eye: [92, 186, 242], eyeR: [238, 186, 62], nose: [236, 158, 168], pattern: 'solid' }
});

function buildCat(breed, width, height) {
    const c = makeCanvas(width, height);
    if (breed === 'cat_collar') {
        const rng = makeRng('cat-collar');
        const white = [255, 255, 255];
        // Collar band around neck/torso front & sides (64x32 layout)
        paintFace(c, 20, 6, 20, 4, white, rng, { noise: 6, edgeDelta: -20, hiDelta: 10 });
        paintFace(c, 5, 4, 5, 2, white, rng, { noise: 6 });
        c.rect(26, 8, 2, 2, [235, 235, 235], 255); // silver bell clasp
        return c.toPNG();
    }

    const pal = CAT_BREEDS[breed] || CAT_BREEDS.tabby;
    const rng = makeRng(`cat-${breed}`);
    const scale = width / 64;

    // Head (0, 0, 5, 4, 5), Muzzle (0, 24, 3, 2, 1), Ears (0, 10 & 6, 10)
    paintUvBox(c, 0, 0, 5, 4, 5, pal.base, rng, { grain: 'fur', scale, noise: 8 });
    paintUvBox(c, 0, 24, 3, 2, 1, pal.belly, rng, { grain: 'fur', scale, noise: 5 });
    paintUvBox(c, 0, 10, 1, 1, 2, pal.sec, rng, { grain: 'fur', scale, noise: 6 });
    paintUvBox(c, 6, 10, 1, 1, 2, pal.sec, rng, { grain: 'fur', scale, noise: 6 });

    // Torso (20, 0, 4, 16, 6)
    paintUvBox(c, 20, 0, 4, 16, 6, pal.base, rng, { grain: 'fur', scale, noise: 8 });
    // Tail1 (0, 15) & Tail2 (4, 15)
    paintUvBox(c, 0, 15, 1, 8, 1, pal.sec, rng, { grain: 'fur', scale, noise: 7 });
    paintUvBox(c, 4, 15, 1, 8, 1, pal.base, rng, { grain: 'fur', scale, noise: 7 });
    // Front legs (40, 0, 2, 10, 2) & Back legs (8, 13, 2, 6, 2)
    paintUvBox(c, 40, 0, 2, 10, 2, pal.base, rng, { grain: 'fur', scale, noise: 7 });
    paintUvBox(c, 8, 13, 2, 6, 2, pal.base, rng, { grain: 'fur', scale, noise: 7 });

    // Breed coat markings on torso & head
    const sx = (x) => Math.round(x * scale);
    const sy = (y) => Math.round(y * scale);
    if (pal.pattern === 'tabby') {
        for (let ty = sy(8); ty < sy(22); ty += Math.max(2, sy(3))) {
            c.rect(sx(20), ty, Math.max(2, sx(18)), Math.max(1, sy(1)), pal.sec, 255);
        }
        c.rect(sx(26), sy(6), Math.max(2, sx(4)), Math.max(4, sy(14)), pal.belly, 255);
    } else if (pal.pattern === 'spots') {
        for (const [px, py] of [[22, 8], [26, 12], [31, 9], [34, 16], [28, 19], [23, 17], [6, 6]]) {
            c.rect(sx(px), sy(py), Math.max(1, sx(2)), Math.max(1, sy(2)), pal.sec, 255);
        }
    } else if (pal.pattern === 'calico') {
        c.rect(sx(21), sy(7), Math.max(2, sx(5)), Math.max(2, sy(5)), pal.sec, 255);
        c.rect(sx(30), sy(11), Math.max(2, sx(6)), Math.max(2, sy(5)), pal.patch, 255);
        c.rect(sx(5), sy(5), Math.max(1, sx(2)), Math.max(1, sy(2)), pal.sec, 255);
        c.rect(sx(8), sy(5), Math.max(1, sx(2)), Math.max(1, sy(2)), pal.patch, 255);
    } else if (pal.pattern === 'points' || pal.pattern === 'mask') {
        c.rect(sx(6), sy(6), Math.max(2, sx(3)), Math.max(1, sy(2)), pal.sec, 255);
        c.rect(sx(42), sy(8), Math.max(1, sx(4)), Math.max(1, sy(4)), pal.sec, 255);
        c.rect(sx(10), sy(17), Math.max(1, sx(4)), Math.max(1, sy(4)), pal.sec, 255);
    } else if (pal.pattern === 'tuxedo') {
        c.rect(sx(26), sy(6), Math.max(2, sx(4)), Math.max(4, sy(14)), pal.belly, 255);
        c.rect(sx(42), sy(10), Math.max(1, sx(4)), Math.max(1, sy(2)), pal.belly, 255);
        c.rect(sx(10), sy(19), Math.max(1, sx(4)), Math.max(1, sy(2)), pal.belly, 255);
    }

    // Crisp feline eyes & pink/dark nose on head front (x=5..9, y=5..8)
    const eyeY = sy(6);
    c.put(sx(5), eyeY, pal.eye, 255);
    c.put(sx(9), eyeY, pal.eyeR || pal.eye, 255);
    if (width >= 64) {
        c.put(sx(6), eyeY, [20, 22, 26], 255);
        c.put(sx(8), eyeY, [20, 22, 26], 255);
    }
    c.put(sx(7), sy(7), pal.nose, 255);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 5. Decorated Pots & 20 Sherds
// ---------------------------------------------------------------------------

const SHERD_GLYPHS = Object.freeze({
    angler: [
        '..........',
        '..####....',
        '.######.#.',
        '########..',
        '#.#####.#.',
        '..####....',
        '....##....',
        '..........'
    ],
    archer: [
        '...###....',
        '..#...#.#.',
        '.#..##.##.',
        '.#.#...#..',
        '.#..##....',
        '..#...#...',
        '...###....',
        '..........'
    ],
    arms_up: [
        '#...##...#',
        '.#..##..#.',
        '..######..',
        '....##....',
        '....##....',
        '...#..#...',
        '..#....#..',
        '..........'
    ],
    blade: [
        '.......##.',
        '......###.',
        '.....###..',
        '....###...',
        '.#.###....',
        '..###.....',
        '.#.#......',
        '#.........'
    ],
    brewer: [
        '....##....',
        '....##....',
        '...####...',
        '..#....#..',
        '.#..##..#.',
        '.#.####.#.',
        '..######..',
        '..........'
    ],
    burn: [
        '....#.....',
        '...###....',
        '..#####...',
        '.##.#.##..',
        '.###.###..',
        '.#######..',
        '..#####...',
        '..........'
    ],
    danger: [
        '.##....##.',
        '.##....##.',
        '....##....',
        '..######..',
        '..######..',
        '..##..##..',
        '..........',
        '..........'
    ],
    explorer: [
        '...####...',
        '.##....##.',
        '.#.####.#.',
        '.#..##..#.',
        '.#.####.#.',
        '.##....##.',
        '...####...',
        '..........'
    ],
    friend: [
        '..######..',
        '.########.',
        '.#.#..#.#.',
        '.########.',
        '..#....#..',
        '..######..',
        '..........',
        '..........'
    ],
    heart: [
        '.##....##.',
        '####..####',
        '##########',
        '##########',
        '.########.',
        '..######..',
        '...####...',
        '....##....'
    ],
    heartbreak: [
        '.##....##.',
        '####..####',
        '###.##.###',
        '####..####',
        '.###..###.',
        '..##.###..',
        '...#..#...',
        '....#.....'
    ],
    howl: [
        '.#......#.',
        '.###..###.',
        '.########.',
        '.#.#..#.#.',
        '..######..',
        '..#....#..',
        '....##....',
        '..........'
    ],
    miner: [
        '..######..',
        '.##.##.##.',
        '#...##...#',
        '....##....',
        '....##....',
        '....##....',
        '....##....',
        '..........'
    ],
    mourner: [
        '.########.',
        '.##.##.##.',
        '.########.',
        '..#.##.#..',
        '..######..',
        '..#....#..',
        '..#....#..',
        '..........'
    ],
    plenty: [
        '....##....',
        '..######..',
        '.########.',
        '.##.##.##.',
        '.########.',
        '..######..',
        '..........',
        '..........'
    ],
    prize: [
        '..######..',
        '.########.',
        '##########',
        '.########.',
        '..######..',
        '...####...',
        '....##....',
        '..........'
    ],
    sheaf: [
        '..#.##.#..',
        '.##.##.##.',
        '..######..',
        '...####...',
        '..######..',
        '..#.##.#..',
        '....##....',
        '..........'
    ],
    shelter: [
        '...####...',
        '.########.',
        '##########',
        '.########.',
        '....##....',
        '....##....',
        '..######..',
        '..........'
    ],
    skull: [
        '..######..',
        '.########.',
        '.#.#..#.#.',
        '.########.',
        '..##..##..',
        '..#.##.#..',
        '..........',
        '..........'
    ],
    snort: [
        '.########.',
        '##########',
        '##.#..#.##',
        '##########',
        '..##..##..',
        '..........',
        '..........',
        '..........'
    ]
});

function buildDecoratedPot(name, width, height) {
    const c = makeCanvas(width, height);
    const rng = makeRng(`pot-${name}`);
    const clay = [182, 102, 74];
    const recess = [108, 52, 36];
    const relief = [212, 136, 104];

    if (name === 'decorated_pot_base') {
        // Neck & collar & bottom base UV boxes on 32x32
        paintUvBox(c, 0, 0, 8, 3, 8, clay, rng, { grain: 'stone', noise: 8 });
        paintUvBox(c, 0, 12, 6, 1, 6, shadeRgb(clay, -14), rng, { grain: 'stone', noise: 6 });
        paintUvBox(c, 0, 16, 14, 14, 1, shadeRgb(clay, -10), rng, { grain: 'stone', noise: 7 });
        return c.toPNG();
    }

    paintFace(c, 0, 0, 16, 16, clay, rng, { grain: 'stone', noise: 8, edgeDelta: -18, hiDelta: 12 });
    // Subtle wheel-thrown clay rim bands
    c.rect(1, 1, 14, 1, relief, 255);
    c.rect(1, 14, 14, 1, recess, 255);

    if (name === 'decorated_pot_side') {
        c.boxOutline(2, 2, 12, 12, shadeRgb(clay, -12), 255);
        return c.toPNG();
    }

    const key = name.replace(/_pottery_pattern$/, '');
    const rows = SHERD_GLYPHS[key] || SHERD_GLYPHS.heart;
    c.boxOutline(2, 2, 12, 12, recess, 255);
    for (let y = 0; y < rows.length; y++) {
        for (let x = 0; x < rows[y].length; x++) {
            if (rows[y][x] === '#') {
                c.put(3 + x, 4 + y, recess, 255);
                if (y > 0 && rows[y - 1][x] !== '#') {
                    c.put(3 + x, 4 + y - 1, relief, 255);
                }
            }
        }
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 6. Horses, Donkeys, Mules, Markings & Horse Armor (64x64)
// ---------------------------------------------------------------------------

const HORSE_COATS = Object.freeze({
    horse_black: { body: [32, 34, 40], mane: [18, 18, 24], hoof: [22, 22, 26], muzzle: [44, 44, 52] },
    horse_brown: { body: [138, 80, 44], mane: [38, 28, 22], hoof: [32, 26, 22], muzzle: [108, 62, 36] },
    horse_chestnut: { body: [164, 84, 44], mane: [122, 54, 24], hoof: [58, 38, 28], muzzle: [136, 68, 38] },
    horse_creamy: { body: [216, 184, 122], mane: [238, 224, 186], hoof: [126, 108, 84], muzzle: [198, 162, 112] },
    horse_darkbrown: { body: [78, 44, 28], mane: [28, 20, 18], hoof: [24, 18, 16], muzzle: [62, 36, 24] },
    horse_gray: { body: [152, 156, 162], mane: [108, 112, 118], hoof: [68, 70, 76], muzzle: [124, 126, 134] },
    horse_white: { body: [236, 238, 242], mane: [220, 224, 230], hoof: [164, 158, 152], muzzle: [226, 182, 178] },
    donkey: { body: [128, 114, 98], mane: [64, 54, 46], hoof: [46, 40, 36], muzzle: [186, 172, 152] },
    mule: { body: [114, 74, 48], mane: [52, 36, 26], hoof: [38, 28, 22], muzzle: [164, 136, 112] },
    horse_zombie: { body: [94, 134, 74], mane: [46, 72, 38], hoof: [52, 66, 44], muzzle: [74, 108, 60] },
    horse_skeleton: { body: [216, 214, 198], mane: [168, 164, 148], hoof: [156, 152, 138], muzzle: [198, 194, 178] }
});

function buildHorse(name) {
    const c = makeCanvas(64, 64);
    const rng = makeRng(`horse-${name}`);

    if (name.startsWith('horse_markings_')) {
        const isBlack = name === 'horse_markings_blackdots';
        const core = isBlack ? [30, 30, 38] : [244, 246, 250];
        const edge = isBlack ? [58, 56, 64] : [214, 218, 224];
        if (name === 'horse_markings_white') {
            // Blaze down face & 4 white stockings
            paintFace(c, 9, 18, 2, 12, core, rng, { noise: 5, edgeDelta: -16 });
            paintFace(c, 48, 30, 16, 6, core, rng, { noise: 6, edgeDelta: -18 });
        } else if (name === 'horse_markings_whitefield') {
            paintFace(c, 18, 42, 14, 10, core, rng, { noise: 6, edgeDelta: -18 });
            paintFace(c, 36, 44, 12, 12, core, rng, { noise: 6, edgeDelta: -18 });
            paintFace(c, 4, 36, 8, 8, core, rng, { noise: 5, edgeDelta: -16 });
            paintFace(c, 48, 28, 14, 8, core, rng, { noise: 6, edgeDelta: -18 });
        } else {
            // Appaloosa white or black dots
            for (let i = 0; i < 42; i++) {
                const px = 2 + Math.floor(rng() * 58);
                const py = 14 + Math.floor(rng() * 44);
                c.put(px, py, core, 245);
                c.put(px + 1, py, edge, 210);
                c.put(px, py + 1, edge, 210);
            }
        }
        return c.toPNG();
    }

    if (name.startsWith('armor/')) {
        const mat = name.replace('armor/horse_armor_', '');
        const armorPal = {
            leather: { base: [216, 216, 216], hi: [242, 242, 242], trim: [158, 158, 158] },
            iron: { base: [192, 200, 210], hi: [232, 238, 244], trim: [122, 130, 142] },
            gold: { base: [242, 202, 52], hi: [255, 244, 148], trim: [184, 54, 48] },
            diamond: { base: [74, 224, 218], hi: [176, 252, 248], trim: [34, 158, 162] }
        }[mat];
        // Chamfron head armor, neck armor, body barding & leg greaves
        paintUvBox(c, 0, 13, 6, 5, 7, armorPal.base, rng, { grain: 'metal', noise: 8 });
        paintUvBox(c, 0, 35, 4, 10, 7, armorPal.base, rng, { grain: 'metal', noise: 8 });
        paintUvBox(c, 0, 32, 10, 10, 22, armorPal.base, rng, { grain: 'metal', noise: 8 });
        paintUvBox(c, 48, 21, 4, 11, 4, armorPal.base, rng, { grain: 'metal', noise: 8 });
        // Trim bands & highlight plates
        c.rect(10, 42, 22, 2, armorPal.trim, 255);
        c.rect(12, 44, 18, 2, armorPal.hi, 255);
        c.rect(7, 20, 6, 2, armorPal.trim, 255);
        // Eye cutouts on chamfron
        c.rect(7, 21, 1, 2, [0, 0, 0], 0);
        c.rect(12, 21, 1, 2, [0, 0, 0], 0);
        return c.toPNG();
    }

    const pal = HORSE_COATS[name] || HORSE_COATS.horse_brown;
    const isLongEar = name === 'donkey' || name === 'mule';
    // Body (0, 32, 10, 10, 22), Neck (0, 35, 4, 12, 7), Head (0, 13, 6, 5, 7), Muzzle (0, 25, 4, 5, 5)
    paintUvBox(c, 0, 32, 10, 10, 22, pal.body, rng, { grain: 'fur', noise: 8 });
    paintUvBox(c, 0, 35, 4, 12, 7, pal.body, rng, { grain: 'fur', noise: 7 });
    paintUvBox(c, 0, 13, 6, 5, 7, pal.body, rng, { grain: 'fur', noise: 7 });
    paintUvBox(c, 0, 25, 4, 5, 5, pal.muzzle, rng, { grain: 'fur', noise: 6 });
    // Ears, Mane, Tail, Legs
    paintUvBox(c, 19, 16, 2, isLongEar ? 7 : 3, 1, pal.body, rng, { grain: 'fur', noise: 6 });
    paintUvBox(c, 56, 36, 2, 16, 2, pal.mane, rng, { grain: 'fur', noise: 9 });
    paintUvBox(c, 42, 36, 3, 14, 4, pal.mane, rng, { grain: 'fur', noise: 9 });
    paintUvBox(c, 48, 21, 4, 11, 4, pal.body, rng, { grain: 'fur', noise: 7 });
    // Hooves & Saddle accents
    c.rect(48, 33, 16, 3, pal.hoof, 255);
    paintUvBox(c, 26, 0, 10, 9, 9, [112, 64, 34], rng, { grain: 'cloth', noise: 7 });
    paintUvBox(c, 32, 2, 1, 1, 1, [196, 198, 206], rng, { noise: 4 });

    // Eyes + nostrils
    const eyeCol = name === 'horse_zombie' ? [18, 22, 18] : (name === 'horse_skeleton' ? [26, 26, 30] : [22, 22, 28]);
    c.rect(7, 21, 1, 2, eyeCol, 255);
    c.rect(12, 21, 1, 2, eyeCol, 255);
    c.put(6, 32, [34, 28, 28], 255);
    c.put(8, 32, [34, 28, 28], 255);

    if (name === 'horse_skeleton' || name === 'horse_zombie') {
        const ribCol = name === 'horse_skeleton' ? [24, 24, 28] : [168, 172, 152];
        for (let rx = 14; rx <= 28; rx += 3) {
            c.rect(rx, 45, 1, 7, ribCol, 255);
        }
    }
    if (name === 'horse_gray') {
        for (let i = 0; i < 24; i++) {
            c.rect(12 + Math.floor(rng() * 38), 38 + Math.floor(rng() * 20), 2, 2, [206, 210, 216], 255);
        }
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 7. Aquatic, Airborne, & Exotic Creatures
// ---------------------------------------------------------------------------

function buildAllay() {
    const c = makeCanvas(32, 32);
    const rng = makeRng('allay');
    const spirit = [78, 218, 244];
    const glow = [174, 248, 255];
    paintUvBox(c, 0, 0, 5, 5, 5, spirit, rng, { scale: 0.5, noise: 8 });
    paintUvBox(c, 0, 10, 3, 6, 2, shadeRgb(spirit, -16), rng, { scale: 0.5, noise: 8 });
    paintUvBox(c, 22, 0, 1, 4, 2, glow, rng, { scale: 0.5, noise: 6 });
    // Glowing cyan fairy wings
    paintFace(c, 8, 7, 6, 7, glow, rng, { alpha: 205, noise: 10 });
    paintFace(c, 15, 7, 6, 7, glow, rng, { alpha: 205, noise: 10 });
    // Bright white/aqua eyes
    drawEyes(c, 3, 3, 5, 3, 1, 2, [238, 254, 255]);
    return c.toPNG();
}

function buildArmorStand() {
    const c = makeCanvas(64, 64);
    const rng = makeRng('armorstand');
    const oak = [166, 128, 78];
    const stone = [146, 148, 152];
    paintUvBox(c, 0, 32, 12, 1, 12, stone, rng, { grain: 'stone', noise: 9 });
    paintUvBox(c, 0, 0, 2, 12, 2, oak, rng, { grain: 'wood', noise: 8 });
    paintUvBox(c, 0, 26, 12, 2, 2, oak, rng, { grain: 'wood', noise: 8 });
    paintUvBox(c, 40, 16, 2, 12, 2, oak, rng, { grain: 'wood', noise: 8 });
    paintUvBox(c, 16, 0, 2, 7, 2, oak, rng, { grain: 'wood', noise: 8 });
    paintUvBox(c, 8, 0, 2, 11, 2, oak, rng, { grain: 'wood', noise: 8 });
    return c.toPNG();
}

function buildAxolotl(morph) {
    const c = makeCanvas(64, 64);
    const rng = makeRng(`axolotl-${morph}`);
    const pal = {
        axolotl_lucy: { body: [244, 174, 206], gill: [204, 48, 118], belly: [252, 214, 232] },
        axolotl_wild: { body: [134, 96, 68], gill: [86, 48, 36], belly: [174, 142, 112] },
        axolotl_gold: { body: [244, 204, 64], gill: [228, 118, 28], belly: [254, 234, 142] },
        axolotl_cyan: { body: [188, 236, 242], gill: [106, 134, 218], belly: [228, 250, 254] },
        axolotl_blue: { body: [82, 108, 204], gill: [232, 118, 72], belly: [142, 166, 236] }
    }[morph];
    paintUvBox(c, 0, 1, 8, 5, 5, pal.body, rng, { noise: 7 });
    paintUvBox(c, 0, 13, 8, 4, 9, pal.body, rng, { noise: 8 });
    paintUvBox(c, 2, 19, 1, 4, 12, shadeRgb(pal.body, 12), rng, { alpha: 230, noise: 6 });
    paintUvBox(c, 2, 13, 3, 5, 0, pal.body, rng, { noise: 5 });
    // Frilly side/top gills
    paintFace(c, 0, 40, 3, 7, pal.gill, rng, { noise: 10 });
    paintFace(c, 11, 40, 3, 7, pal.gill, rng, { noise: 10 });
    paintFace(c, 3, 37, 8, 3, pal.gill, rng, { noise: 10 });
    // Cute eyes + smile
    drawEyes(c, 6, 7, 11, 7, 1, 1, [24, 24, 30]);
    c.rect(7, 9, 4, 1, shadeRgb(pal.body, -28), 255);
    return c.toPNG();
}

function buildBat() {
    const c = makeCanvas(32, 32);
    const rng = makeRng('bat');
    const fur = [82, 62, 52];
    const wing = [54, 44, 46];
    paintUvBox(c, 0, 0, 6, 6, 6, fur, rng, { scale: 0.5, grain: 'fur', noise: 8 });
    paintUvBox(c, 0, 16, 6, 12, 6, shadeRgb(fur, -10), rng, { scale: 0.5, grain: 'fur', noise: 8 });
    paintFace(c, 21, 0, 10, 12, wing, rng, { noise: 9 });
    paintFace(c, 12, 14, 18, 12, wing, rng, { noise: 9 });
    drawEyes(c, 4, 4, 6, 4, 1, 1, [244, 212, 104]);
    return c.toPNG();
}

function buildPolarBear() {
    const c = makeCanvas(128, 64);
    const rng = makeRng('polarbear');
    const fur = [236, 240, 244];
    paintUvBox(c, 0, 0, 7, 7, 7, fur, rng, { grain: 'fur', noise: 6 });
    paintUvBox(c, 0, 44, 5, 3, 3, shadeRgb(fur, -8), rng, { grain: 'fur', noise: 5 });
    paintUvBox(c, 0, 19, 14, 14, 11, fur, rng, { grain: 'fur', noise: 7 });
    paintUvBox(c, 39, 19, 12, 12, 10, shadeRgb(fur, -6), rng, { grain: 'fur', noise: 7 });
    paintUvBox(c, 50, 0, 4, 10, 6, fur, rng, { grain: 'fur', noise: 6 });
    paintUvBox(c, 50, 22, 4, 10, 8, fur, rng, { grain: 'fur', noise: 6 });
    paintUvBox(c, 26, 0, 2, 2, 1, shadeRgb(fur, -14), rng, { grain: 'fur', noise: 4 });
    drawEyes(c, 8, 9, 12, 9, 1, 1, [22, 24, 30]);
    c.rect(4, 48, 2, 1, [26, 26, 32], 255);
    return c.toPNG();
}

function buildBee(name, width, height) {
    const c = makeCanvas(width, height);
    const rng = makeRng(`bee-${name}`);
    if (name === 'bee_stinger') {
        drawBitmap(c, 5, 4, [
            '...OO...',
            '..OSSO..',
            '..OBBO..',
            '...BB...',
            '...SS...',
            '...DD...',
            '....D...',
            '....D...'
        ], { O: [58, 38, 24], S: [194, 142, 68], B: [132, 86, 42], D: [72, 46, 26] });
        return c.toPNG();
    }
    const isAngry = name.includes('angry');
    const hasNectar = name.includes('nectar');
    const yellow = [242, 192, 48];
    const black = [34, 30, 32];
    paintUvBox(c, 0, 0, 7, 7, 10, yellow, rng, { grain: 'fur', noise: 9 });
    // Iconic bee stripes across torso faces
    for (const sx of [10, 14, 24]) {
        c.rect(sx, 10, 2, 7, black, 255);
    }
    c.rect(10, 0, 7, 10, black, 255);
    c.rect(12, 2, 3, 6, yellow, 255);
    // Wings (0, 18)
    paintFace(c, 0, 18, 18, 12, [228, 244, 252], rng, { alpha: 185, noise: 8 });
    // Antennae & legs
    paintUvBox(c, 0, 32, 1, 2, 3, black, rng, { noise: 4 });
    paintUvBox(c, 26, 1, 1, 2, 1, black, rng, { noise: 4 });
    // Eyes
    const eyeCol = isAngry ? [232, 36, 36] : [26, 26, 34];
    drawEyes(c, 10, 12, 15, 12, 2, 2, eyeCol);
    if (hasNectar) {
        for (let i = 0; i < 24; i++) {
            c.put(10 + Math.floor(rng() * 14), 8 + Math.floor(rng() * 12), [255, 244, 144], 255);
        }
    }
    return c.toPNG();
}

function buildBellBody() {
    const c = makeCanvas(32, 32);
    const rng = makeRng('bell-body');
    const gold = [242, 194, 48];
    paintUvBox(c, 0, 0, 6, 7, 6, gold, rng, { grain: 'metal', noise: 9 });
    paintUvBox(c, 0, 13, 8, 2, 8, shadeRgb(gold, 14), rng, { grain: 'metal', noise: 8 });
    c.rect(6, 11, 6, 1, [168, 116, 24], 255);
    return c.toPNG();
}

function buildBlaze() {
    const c = makeCanvas(32, 16);
    const rng = makeRng('blaze');
    const gold = [246, 164, 34];
    const rod = [255, 212, 58];
    paintUvBox(c, 0, 0, 8, 8, 8, gold, rng, { scale: 0.5, noise: 12 });
    paintUvBox(c, 0, 16, 2, 8, 2, rod, rng, { scale: 0.5, noise: 10 });
    paintUvBox(c, 8, 16, 2, 8, 2, shadeRgb(rod, -20), rng, { scale: 0.5, noise: 10 });
    drawEyes(c, 5, 6, 7, 6, 1, 1, [255, 252, 206]);
    c.rect(4, 5, 4, 1, [164, 48, 16], 255);
    return c.toPNG();
}

function buildBreeze(isWind, width, height) {
    const c = makeCanvas(width, height);
    const rng = makeRng(`breeze-${isWind}`);
    if (isWind) {
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const wave = Math.sin((x + y * 0.5) * 0.12) + Math.cos((y - x * 0.3) * 0.08);
                if (wave > 0.35) {
                    const a = clamp((wave - 0.35) * 145);
                    c.put(x, y, mixRgb([142, 216, 236], [234, 248, 255], Math.min(1, wave - 0.35)), a);
                }
            }
        }
        return c.toPNG();
    }
    const slate = [132, 144, 196];
    const cloak = [94, 102, 152];
    paintUvBox(c, 0, 0, 8, 8, 8, slate, rng, { scale: 0.5, noise: 8 });
    paintUvBox(c, 0, 32, 8, 8, 8, cloak, rng, { scale: 0.5, noise: 9 });
    paintUvBox(c, 0, 16, 4, 12, 4, cloak, rng, { scale: 0.5, noise: 8 });
    paintUvBox(c, 42, 48, 2, 8, 2, [192, 224, 244], rng, { scale: 0.5, noise: 6 });
    // Glowing cyan eyebrows & eyes
    drawEyes(c, 5, 6, 7, 6, 1, 1, [118, 248, 255]);
    c.rect(4, 5, 4, 1, [68, 74, 118], 255);
    return c.toPNG();
}

function buildCamel() {
    const c = makeCanvas(128, 128);
    const rng = makeRng('camel');
    const sand = [214, 172, 102];
    const saddle = [184, 54, 46];
    // Body + Hump + Neck + Head + Ears + Legs + Tail
    paintUvBox(c, 0, 25, 16, 12, 29, sand, rng, { grain: 'fur', noise: 9 });
    paintUvBox(c, 74, 0, 10, 5, 16, shadeRgb(sand, 10), rng, { grain: 'fur', noise: 8 });
    paintUvBox(c, 21, 0, 7, 14, 19, sand, rng, { grain: 'fur', noise: 8 });
    paintUvBox(c, 50, 0, 5, 5, 7, shadeRgb(sand, 8), rng, { grain: 'fur', noise: 7 });
    paintUvBox(c, 0, 65, 5, 23, 5, sand, rng, { grain: 'fur', noise: 7 });
    paintUvBox(c, 20, 65, 5, 23, 5, sand, rng, { grain: 'fur', noise: 7 });
    paintUvBox(c, 45, 5, 3, 1, 2, shadeRgb(sand, -14), rng, { grain: 'fur', noise: 5 });
    // Ornate red-and-gold saddle & bridle
    paintUvBox(c, 0, 96, 16, 6, 20, saddle, rng, { grain: 'cloth', noise: 8 });
    c.rect(20, 102, 20, 2, [242, 198, 62], 255);
    // Gentle dark eyes
    drawEyes(c, 26, 20, 32, 20, 2, 1, [24, 22, 26]);
    return c.toPNG();
}

function buildChest(name, width, height) {
    const c = makeCanvas(width, height);
    const rng = makeRng(`chest-${name}`);
    if (name === 'christmas') {
        // Full-scale 64x64 single-chest UV islands across x=0..55, y=0..42
        const redWrap = [176, 36, 38];
        const greenTrim = [38, 114, 52];
        const goldRibbon = [242, 198, 56];
        const goldHi = [255, 240, 148];
        const brassLatch = [232, 188, 56];

        // Lid box (14x5x14 -> x=0..55, y=0..18) and Base box (14x10x14 -> x=0..55, y=19..42)
        paintUvBox(c, 0, 0, 14, 5, 14, redWrap, rng, { grain: 'cloth', scale: 1, noise: 8 });
        paintUvBox(c, 0, 19, 14, 10, 14, redWrap, rng, { grain: 'cloth', scale: 1, noise: 8 });

        // Festive evergreen trim bands along lid rim and base edges
        c.rect(0, 18, 56, 1, greenTrim, 255);
        c.rect(0, 33, 56, 1, greenTrim, 255);
        c.rect(0, 42, 56, 1, greenTrim, 255);
        for (const bx of [14, 28, 42]) {
            c.rect(bx, 1, 1, 40, greenTrim, 255);
        }

        // Gold ribbon crossbands across lid top/bottom, base top/bottom, and 4 side faces
        c.rect(19, 0, 4, 43, goldRibbon, 255);
        c.rect(20, 0, 2, 43, goldHi, 255);
        c.rect(33, 0, 4, 43, goldRibbon, 255);
        c.rect(34, 0, 2, 43, goldHi, 255);
        c.rect(14, 5, 28, 4, goldRibbon, 255);
        c.rect(14, 6, 28, 2, goldHi, 255);
        c.rect(14, 24, 28, 4, goldRibbon, 255);
        c.rect(14, 25, 28, 2, goldHi, 255);
        c.rect(0, 15, 56, 2, goldRibbon, 255);
        c.rect(0, 37, 56, 2, goldRibbon, 255);

        // Festive bow detail on lid top center (x=19..22, y=5..8)
        c.rect(18, 4, 6, 6, goldHi, 255);
        c.boxOutline(18, 4, 6, 6, [172, 118, 22], 255);

        // Brass latch UV box (2x4x1 -> x=0..5, y=0..4)
        paintUvBox(c, 0, 0, 2, 4, 1, brassLatch, rng, { grain: 'metal', scale: 1, noise: 6 });
        c.put(2, 2, goldHi, 255);
        return c.toPNG();
    }

    const isDouble = name.startsWith('christmas_');
    const scale = isDouble ? 1 : 0.5;
    const isChristmas = name.startsWith('christmas');
    const isEnder = name === 'ender';
    const isTrapped = name === 'trapped';

    const wood = isChristmas
        ? [174, 42, 42]
        : (isEnder ? [24, 30, 36] : [166, 118, 58]);
    const trim = isChristmas
        ? [238, 196, 54]
        : (isEnder ? [38, 162, 146] : (isTrapped ? [168, 46, 38] : [58, 44, 30]));
    const latch = isEnder ? [108, 242, 198] : (isTrapped ? [216, 54, 44] : [204, 208, 216]);

    // Lid + Base
    paintUvBox(c, 0, 0, 14, 5, 14, wood, rng, { grain: isChristmas ? 'cloth' : 'wood', scale, noise: 8 });
    paintUvBox(c, 0, 19, 14, 10, 14, wood, rng, { grain: isChristmas ? 'cloth' : 'wood', scale, noise: 8 });
    // Trim border / ribbon crossband
    const bx = Math.round(14 * scale);
    const by = Math.round(14 * scale);
    const bw = Math.round(28 * scale);
    c.rect(Math.round(20 * scale), 0, Math.max(2, Math.round(4 * scale)), Math.round(43 * scale), trim, 255);
    c.rect(bx, by, bw, Math.max(1, Math.round(2 * scale)), trim, 255);
    // Latch
    paintUvBox(c, 0, 0, 2, 4, 1, latch, rng, { grain: 'metal', scale, noise: 6 });
    return c.toPNG();
}

function buildChicken() {
    const c = makeCanvas(32, 16);
    const rng = makeRng('chicken');
    const feather = [238, 240, 244];
    paintUvBox(c, 0, 0, 4, 6, 3, feather, rng, { scale: 0.5, grain: 'fur', noise: 6 });
    paintUvBox(c, 14, 0, 4, 2, 2, [238, 168, 36], rng, { scale: 0.5, noise: 6 }); // Beak
    paintUvBox(c, 14, 4, 2, 2, 2, [206, 38, 38], rng, { scale: 0.5, noise: 5 }); // Wattle
    paintUvBox(c, 0, 9, 6, 8, 6, feather, rng, { scale: 0.5, grain: 'fur', noise: 6 });
    paintUvBox(c, 26, 0, 3, 5, 3, [232, 166, 44], rng, { scale: 0.5, noise: 5 }); // Legs
    paintUvBox(c, 24, 13, 1, 4, 6, shadeRgb(feather, -10), rng, { scale: 0.5, noise: 6 }); // Wing
    drawEyes(c, 1, 2, 3, 2, 1, 1, [22, 22, 28]);
    return c.toPNG();
}

function buildConduit(name, width, height) {
    const c = makeCanvas(width, height);
    const rng = makeRng(`conduit-${name}`);
    const prism = [74, 152, 146];
    const shell = [214, 198, 178];

    if (name === 'base') {
        paintUvBox(c, 0, 0, 6, 6, 6, shell, rng, { scale: 0.5, grain: 'stone', noise: 9 });
        c.rect(5, 5, 3, 3, prism, 255);
        return c.toPNG();
    }
    if (name === 'cage') {
        paintUvBox(c, 0, 0, 8, 8, 8, prism, rng, { scale: 0.5, grain: 'stone', noise: 8 });
        // Cut out open lattice windows on front/sides
        c.rect(5, 5, 2, 2, [0, 0, 0], 0);
        c.rect(9, 5, 2, 2, [0, 0, 0], 0);
        return c.toPNG();
    }
    if (name === 'break_particle') {
        for (const [bx, by, col] of [[3, 3, shell], [9, 4, prism], [4, 10, prism], [10, 10, shell]]) {
            c.rect(bx, by, 3, 3, col, 255);
        }
        return c.toPNG();
    }
    if (name === 'closed_eye' || name === 'open_eye') {
        paintFace(c, 0, 0, 16, 16, prism, rng, { grain: 'stone', noise: 9 });
        if (name === 'closed_eye') {
            c.rect(2, 7, 12, 2, [28, 62, 62], 255);
        } else {
            c.disc(7.5, 7.5, 5.2, [238, 248, 244], 255);
            c.disc(7.5, 7.5, 3.2, [46, 196, 178], 255);
            c.rect(7, 5, 2, 6, [18, 36, 44], 255);
        }
        return c.toPNG();
    }
    // wind / wind_vertical (64x704 = 22 stacked 64x32 frames)
    const vertical = name === 'wind_vertical';
    for (let frame = 0; frame < 22; frame++) {
        const oy = frame * 32;
        const phase = (frame / 22) * Math.PI * 2;
        for (let y = 0; y < 32; y++) {
            for (let x = 0; x < 64; x++) {
                const coord = vertical ? y : x;
                const band = Math.sin(coord * 0.25 + phase) * 0.5 + 0.5;
                if (band > 0.45) {
                    const a = clamp((band - 0.45) * 320);
                    c.put(x, oy + y, mixRgb([54, 176, 184], [198, 248, 246], band), a);
                }
            }
        }
    }
    return c.toPNG();
}

function buildCow(kind) {
    const c = makeCanvas(64, 32);
    const rng = makeRng(`cow-${kind}`);
    const base = kind === 'cow' ? [72, 54, 42] : (kind === 'red_mooshroom' ? [168, 38, 34] : [132, 92, 58]);
    const patch = kind === 'cow' ? [226, 224, 218] : [234, 224, 210];
    paintUvBox(c, 0, 0, 8, 8, 6, base, rng, { grain: 'fur', noise: 8 });
    paintUvBox(c, 18, 4, 12, 18, 10, base, rng, { grain: 'fur', noise: 9 });
    paintUvBox(c, 0, 16, 4, 12, 4, base, rng, { grain: 'fur', noise: 8 });
    paintUvBox(c, 22, 0, 1, 3, 1, [204, 198, 184], rng, { noise: 5 }); // Horns
    paintUvBox(c, 52, 0, 4, 6, 1, [238, 178, 188], rng, { noise: 5 }); // Udder
    // Patches
    c.rect(28, 14, 7, 7, patch, 255);
    c.rect(42, 18, 6, 8, patch, 255);
    c.rect(6, 10, 6, 3, [226, 178, 172], 255); // Snout
    drawEyes(c, 6, 8, 12, 8, 2, 1, [240, 242, 244], [22, 22, 28]);
    return c.toPNG();
}

function buildCreeper(isArmor) {
    const c = makeCanvas(32, 16);
    const rng = makeRng(`creeper-${isArmor}`);
    if (isArmor) {
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 32; x++) {
                const v = Math.sin(x * 0.8 + y * 1.1) + Math.cos(x * 0.5 - y * 0.9);
                if (v > 0.65) {
                    c.put(x, y, [126, 226, 252], clamp((v - 0.65) * 210));
                }
            }
        }
        return c.toPNG();
    }
    const green = [86, 174, 66];
    paintUvBox(c, 0, 0, 8, 8, 8, green, rng, { scale: 0.5, grain: 'stone', noise: 18 });
    paintUvBox(c, 16, 16, 8, 12, 4, green, rng, { scale: 0.5, grain: 'stone', noise: 18 });
    paintUvBox(c, 0, 16, 4, 6, 4, shadeRgb(green, -14), rng, { scale: 0.5, grain: 'stone', noise: 16 });
    // Iconic black creeper face on head front (x=4..7, y=4..7)
    c.put(4, 5, [18, 20, 18], 255);
    c.put(7, 5, [18, 20, 18], 255);
    c.rect(5, 6, 2, 1, [18, 20, 18], 255);
    c.put(4, 7, [18, 20, 18], 255);
    c.put(7, 7, [18, 20, 18], 255);
    return c.toPNG();
}

function buildDolphin() {
    const c = makeCanvas(64, 64);
    const rng = makeRng('dolphin');
    const slate = [112, 142, 168];
    const belly = [212, 224, 232];
    paintUvBox(c, 0, 0, 6, 7, 6, slate, rng, { noise: 7 });
    paintUvBox(c, 0, 13, 2, 2, 4, shadeRgb(slate, -8), rng, { noise: 5 });
    paintUvBox(c, 22, 0, 8, 7, 13, slate, rng, { noise: 8 });
    paintUvBox(c, 0, 19, 4, 5, 11, slate, rng, { noise: 7 });
    paintUvBox(c, 19, 20, 16, 1, 6, shadeRgb(slate, -10), rng, { noise: 6 }); // Flukes
    paintUvBox(c, 48, 20, 1, 4, 7, slate, rng, { noise: 6 }); // Flippers
    paintUvBox(c, 51, 0, 1, 4, 5, slate, rng, { noise: 6 }); // Dorsal fin
    c.rect(30, 18, 8, 5, belly, 255);
    drawEyes(c, 6, 8, 10, 8, 1, 1, [20, 24, 32]);
    return c.toPNG();
}

function buildElytra() {
    const c = makeCanvas(32, 16);
    const rng = makeRng('elytra');
    paintUvBox(c, 22, 0, 10, 20, 2, [118, 120, 138], rng, { scale: 0.5, grain: 'metal', noise: 8 });
    c.boxOutline(12, 1, 5, 10, [74, 76, 92], 255);
    return c.toPNG();
}

function buildEnchantingBook() {
    const c = makeCanvas(32, 16);
    const rng = makeRng('enchanting-book');
    const cover = [146, 36, 44];
    const page = [234, 226, 202];
    paintUvBox(c, 0, 0, 6, 10, 1, cover, rng, { scale: 0.5, grain: 'cloth', noise: 7 });
    paintUvBox(c, 14, 0, 6, 10, 1, cover, rng, { scale: 0.5, grain: 'cloth', noise: 7 });
    paintUvBox(c, 12, 0, 2, 10, 1, [214, 174, 54], rng, { scale: 0.5, noise: 5 });
    paintUvBox(c, 0, 10, 5, 8, 1, page, rng, { scale: 0.5, noise: 5 });
    paintUvBox(c, 12, 10, 5, 8, 1, page, rng, { scale: 0.5, noise: 5 });
    c.rect(2, 6, 2, 1, [76, 56, 44], 255);
    return c.toPNG();
}

function buildEndCrystal(name, width, height) {
    const c = makeCanvas(width, height);
    const rng = makeRng(`end-crystal-${name}`);
    if (name === 'end_crystal_beam') {
        for (let y = 0; y < height; y++) {
            const wave = Math.sin(y * 0.35) * 0.5 + 0.5;
            for (let x = 0; x < width; x++) {
                const edge = x === 0 || x === width - 1;
                const rgb = edge ? [174, 94, 228] : mixRgb([214, 162, 248], [255, 246, 255], wave);
                c.put(x, y, rgb, edge ? 180 : 255);
            }
        }
        return c.toPNG();
    }
    if (name === 'end_crystal_e') {
        paintUvBox(c, 32, 0, 8, 8, 8, [238, 114, 246], rng, { noise: 10 });
        return c.toPNG();
    }
    // end_crystal.png (64x32): glass frame + core + obsidian base
    paintUvBox(c, 0, 0, 8, 8, 8, [214, 232, 246], rng, { alpha: 150, noise: 6 });
    paintUvBox(c, 32, 0, 8, 8, 8, [218, 76, 228], rng, { noise: 10 });
    paintUvBox(c, 0, 16, 12, 4, 12, [28, 22, 38], rng, { grain: 'stone', noise: 8 });
    return c.toPNG();
}

function buildEndPortalOrBeam(name, width, height) {
    const c = makeCanvas(width, height);
    const rng = makeRng(`end-${name}`);
    if (name === 'end_gateway_beam') {
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const dist = Math.abs(x - 3.5) / 3.5;
                c.put(x, y, mixRgb([246, 224, 255], [148, 54, 212], dist), clamp(255 * (1 - dist * 0.45)));
            }
        }
        return c.toPNG();
    }
    // end_portal (8x64)
    c.fill([10, 12, 20], 255);
    const stars = [[64, 198, 218], [164, 96, 224], [84, 228, 186], [218, 228, 248]];
    for (let i = 0; i < 42; i++) {
        c.put(Math.floor(rng() * width), Math.floor(rng() * height), stars[i % stars.length], 255);
    }
    return c.toPNG();
}

function buildEnderDragon(name, width, height) {
    const c = makeCanvas(width, height);
    const rng = makeRng(`dragon-${name}`);
    const scale = width / 256;
    const sx = (v) => Math.round(v * scale);
    if (name === 'dragon_fireball') {
        c.disc(3.5, 3.5, 3.6, [142, 38, 188], 220);
        c.disc(3.5, 3.5, 2.2, [224, 108, 252], 255);
        c.disc(3.5, 3.5, 1.0, [255, 236, 255], 255);
        return c.toPNG();
    }
    if (name === 'dragon_eyes') {
        drawEyes(c, sx(120), sx(44), sx(134), sx(44), Math.max(1, sx(4)), Math.max(1, sx(3)), [228, 84, 255], [255, 212, 255]);
        return c.toPNG();
    }
    const isExploding = name === 'dragon_exploding';
    const scaleCol = isExploding ? [232, 214, 248] : [28, 26, 36];
    const wingMem = isExploding ? [246, 236, 255] : [48, 42, 62];
    const spine = isExploding ? [255, 255, 255] : [132, 126, 146];

    // Head, snout, body, neck/tail, wings, legs scaled to width (256 or 128)
    paintUvBox(c, 112, 30, 16, 16, 16, scaleCol, rng, { scale, grain: 'scale', noise: 10 });
    paintUvBox(c, 176, 44, 12, 5, 16, shadeRgb(scaleCol, 8), rng, { scale, grain: 'scale', noise: 8 });
    paintUvBox(c, 0, 0, 24, 24, 64, scaleCol, rng, { scale, grain: 'scale', noise: 10 });
    paintUvBox(c, 192, 104, 10, 10, 10, scaleCol, rng, { scale, grain: 'scale', noise: 9 });
    paintUvBox(c, 48, 0, 4, 6, 12, spine, rng, { scale, noise: 6 }); // Dorsal spine plates
    // Wing struts & membranes
    paintUvBox(c, 112, 88, 56, 4, 4, shadeRgb(scaleCol, 14), rng, { scale, noise: 8 });
    paintFace(c, 0, sx(88), sx(56), sx(56), wingMem, rng, { grain: 'cloth', noise: 10 });
    paintFace(c, 0, sx(144), sx(56), sx(56), shadeRgb(wingMem, -8), rng, { grain: 'cloth', noise: 10 });
    // Limbs
    paintUvBox(c, 112, 136, 8, 24, 8, scaleCol, rng, { scale, grain: 'scale', noise: 9 });
    paintUvBox(c, 0, 200, 16, 32, 16, shadeRgb(scaleCol, -6), rng, { scale, grain: 'scale', noise: 9 });

    if (!isExploding) {
        drawEyes(c, sx(120), sx(44), sx(134), sx(44), Math.max(1, sx(4)), Math.max(1, sx(3)), [218, 72, 248]);
    }
    return c.toPNG();
}

function buildEnderman(name) {
    const c = makeCanvas(32, 16);
    const rng = makeRng(`enderman-${name}`);
    if (name === 'enderman_eyes' || name === 'enderman_e') {
        c.put(4, 5, [216, 82, 248], 255);
        c.put(5, 5, [252, 224, 255], 255);
        c.put(7, 5, [252, 224, 255], 255);
        c.put(8, 5, [216, 82, 248], 255);
        return c.toPNG();
    }
    const obsidian = [22, 22, 28];
    paintUvBox(c, 0, 0, 8, 8, 8, obsidian, rng, { scale: 0.5, grain: 'stone', noise: 6 });
    paintUvBox(c, 32, 16, 8, 12, 4, obsidian, rng, { scale: 0.5, grain: 'stone', noise: 6 });
    paintUvBox(c, 56, 0, 2, 30, 2, obsidian, rng, { scale: 0.5, noise: 5 });
    drawEyes(c, 4, 5, 7, 5, 1, 1, [238, 122, 255]);
    return c.toPNG();
}

function buildEndermite() {
    const c = makeCanvas(32, 16);
    const rng = makeRng('endermite');
    const mite = [68, 52, 88];
    paintUvBox(c, 0, 0, 4, 3, 2, mite, rng, { scale: 0.5, grain: 'scale', noise: 10 });
    paintUvBox(c, 0, 5, 6, 4, 5, shadeRgb(mite, 12), rng, { scale: 0.5, grain: 'scale', noise: 10 });
    paintUvBox(c, 0, 14, 3, 3, 1, shadeRgb(mite, -12), rng, { scale: 0.5, noise: 8 });
    c.put(2, 2, [218, 64, 148], 255);
    return c.toPNG();
}

function buildExperienceOrb() {
    const c = makeCanvas(64, 64);
    for (let cell = 0; cell < 16; cell++) {
        const ox = (cell % 4) * 16;
        const oy = Math.floor(cell / 4) * 16;
        const t = cell / 15;
        // Smooth pulsing orb radius across the 16 frames, leaving clean transparent cell borders
        const pulse = Math.sin(t * Math.PI * 2) * 0.5 + 0.5;
        const bodyR = 3.6 + pulse * 1.3;
        const haloR = bodyR + 1.9;
        const cx = ox + 7.5;
        const cy = oy + 7.5;
        const rimRgb = mixRgb([36, 152, 34], [148, 174, 24], t);
        const midRgb = mixRgb([124, 232, 54], [242, 218, 46], t);
        const coreRgb = mixRgb([238, 254, 168], [255, 254, 216], t);
        const haloRgb = mixRgb([96, 224, 58], [244, 222, 68], t);

        for (let py = 1; py < 15; py++) {
            for (let px = 1; px < 15; px++) {
                const x = ox + px;
                const y = oy + py;
                const d = Math.hypot(x - cx, y - cy);
                if (d > haloR) continue;
                if (d > bodyR) {
                    const falloff = 1 - (d - bodyR) / (haloR - bodyR);
                    const alpha = clamp(185 * falloff * falloff);
                    if (alpha > 4) c.put(x, y, haloRgb, alpha);
                } else {
                    const norm = d / bodyR;
                    // Offset highlight slightly up-left for 3D luminous sphere feel
                    const hiD = Math.hypot(x - (cx - 0.8), y - (cy - 0.8)) / bodyR;
                    let rgb;
                    if (hiD < 0.42) {
                        rgb = mixRgb(coreRgb, midRgb, hiD / 0.42 * 0.35);
                    } else if (norm < 0.78) {
                        rgb = mixRgb(coreRgb, midRgb, 0.35 + ((norm - 0.25) / 0.53) * 0.65);
                    } else {
                        rgb = mixRgb(midRgb, rimRgb, (norm - 0.78) / 0.22);
                    }
                    c.put(x, y, rgb, 255);
                }
            }
        }
    }
    return c.toPNG();
}

function buildFish(name) {
    const c = makeCanvas(32, 32);
    const rng = makeRng(`fish-${name}`);
    if (name === 'cod') {
        const tan = [174, 142, 102];
        paintUvBox(c, 0, 0, 2, 4, 7, tan, rng, { grain: 'scale', noise: 9 });
        paintUvBox(c, 11, 0, 2, 4, 3, shadeRgb(tan, 16), rng, { noise: 7 });
        paintUvBox(c, 22, 3, 0, 4, 4, shadeRgb(tan, -16), rng, { noise: 7 }); // Tail
        c.put(12, 5, [22, 22, 28], 255);
        return c.toPNG();
    }
    if (name === 'salmon') {
        const silver = [132, 148, 152];
        const coral = [184, 74, 68];
        paintUvBox(c, 0, 0, 4, 5, 8, coral, rng, { grain: 'scale', noise: 9 });
        paintUvBox(c, 0, 13, 4, 5, 8, silver, rng, { grain: 'scale', noise: 8 });
        paintUvBox(c, 20, 10, 0, 6, 6, shadeRgb(coral, -18), rng, { noise: 7 });
        c.put(24, 5, [22, 22, 28], 255);
        return c.toPNG();
    }
    if (name === 'pufferfish') {
        const gold = [228, 186, 74];
        const belly = [244, 228, 178];
        paintUvBox(c, 0, 0, 8, 8, 8, gold, rng, { grain: 'scale', noise: 10 });
        c.rect(8, 13, 8, 3, belly, 255);
        drawEyes(c, 9, 10, 14, 10, 1, 2, [22, 22, 28]);
        for (const [sx, sy] of [[2, 18], [8, 18], [14, 18], [20, 18]]) {
            paintFace(c, sx, sy, 4, 3, shadeRgb(gold, -28), rng, { noise: 8 });
        }
        return c.toPNG();
    }
    // Tropical fish A/B + 6 pattern masks each
    const isPattern = name.includes('_pattern_');
    if (!isPattern) {
        const white = [238, 240, 244];
        const w = name === 'tropical_a' ? 2 : 6;
        const h = name === 'tropical_a' ? 3 : 6;
        paintUvBox(c, 0, 0, w, h, 6, white, rng, { grain: 'scale', noise: 6 });
        paintUvBox(c, 22, 0, 1, 6, 4, [218, 222, 228], rng, { noise: 5 });
        c.put(8, 8, [22, 22, 28], 255);
        return c.toPNG();
    }
    const patIdx = Number(name.slice(-1));
    for (let y = 0; y < 14; y++) {
        for (let x = 0; x < 16; x++) {
            let draw = false;
            if (patIdx === 1) draw = x % 3 === 0;
            else if (patIdx === 2) draw = y >= 5 && y <= 8;
            else if (patIdx === 3) draw = (x + y) % 4 === 0;
            else if (patIdx === 4) draw = x >= 11;
            else if (patIdx === 5) draw = y <= 4;
            else draw = ((x + y) % 5 === 0) || (x < 3);
            if (draw) {
                const shade = x % 2 === 0 ? 255 : 232;
                c.put(x, y, [shade, shade, shade], 245);
            }
        }
    }
    return c.toPNG();
}

function buildFishingHook() {
    const c = makeCanvas(8, 8);
    drawBitmap(c, 0, 0, [
        '..RRRR..',
        '.RRRRRR.',
        '.RRRRRR.',
        '.WWWWWW.',
        '.WWWWWW.',
        '..WWWW..',
        '....S...',
        '...SS...'
    ], { R: [216, 44, 38], W: [244, 246, 248], S: [152, 162, 174] });
    return c.toPNG();
}

function buildFox(name) {
    const c = makeCanvas(48, 32);
    const rng = makeRng(`fox-${name}`);
    const isSnow = name.includes('snow');
    const isSleep = name.includes('sleep');
    const fur = isSnow ? [234, 240, 246] : [224, 114, 36];
    const paw = isSnow ? [184, 198, 214] : [38, 32, 30];
    const tip = [244, 246, 250];

    paintUvBox(c, 1, 5, 8, 6, 6, fur, rng, { grain: 'fur', noise: 7 });
    paintUvBox(c, 6, 18, 4, 2, 3, tip, rng, { noise: 5 }); // Snout
    paintUvBox(c, 24, 15, 6, 11, 6, fur, rng, { grain: 'fur', noise: 8 });
    paintUvBox(c, 30, 0, 4, 9, 5, fur, rng, { grain: 'fur', noise: 7 });
    c.rect(34, 9, 5, 3, tip, 255); // White tail tip
    paintUvBox(c, 4, 24, 2, 6, 2, paw, rng, { grain: 'fur', noise: 6 });
    paintUvBox(c, 13, 24, 2, 6, 2, paw, rng, { grain: 'fur', noise: 6 });
    c.put(9, 20, [24, 22, 26], 255); // Nose
    if (isSleep) {
        c.rect(7, 13, 2, 1, [34, 30, 32], 255);
        c.rect(12, 13, 2, 1, [34, 30, 32], 255);
    } else {
        drawEyes(c, 7, 13, 12, 13, 2, 1, [244, 246, 248], isSnow ? [64, 138, 214] : [34, 118, 44]);
    }
    return c.toPNG();
}

function buildFrog(name) {
    const c = makeCanvas(48, 48);
    const rng = makeRng(`frog-${name}`);
    const pal = {
        temperate_frog: { body: [204, 132, 62], belly: [238, 216, 168], spot: [122, 74, 34] },
        warm_frog: { body: [228, 212, 198], belly: [246, 240, 234], spot: [184, 154, 134] },
        cold_frog: { body: [78, 152, 92], belly: [192, 224, 178], spot: [42, 96, 56] }
    }[name];
    paintUvBox(c, 3, 1, 7, 3, 9, pal.body, rng, { noise: 8 });
    paintUvBox(c, 26, 20, 7, 3, 9, pal.belly, rng, { noise: 6 });
    paintUvBox(c, 0, 5, 7, 3, 3, pal.body, rng, { noise: 7 });
    paintUvBox(c, 1, 24, 3, 3, 4, pal.body, rng, { noise: 7 });
    paintUvBox(c, 18, 32, 3, 3, 4, pal.body, rng, { noise: 7 });
    c.rect(14, 14, 2, 2, pal.spot, 255);
    c.rect(19, 12, 2, 2, pal.spot, 255);
    drawEyes(c, 2, 8, 9, 8, 2, 2, [242, 212, 82], [22, 22, 26]);
    return c.toPNG();
}

function buildGhast(isShooting) {
    const c = makeCanvas(128, 64);
    const rng = makeRng(`ghast-${isShooting}`);
    const body = [238, 242, 246];
    paintUvBox(c, 0, 0, 16, 16, 16, body, rng, { noise: 6 });
    paintUvBox(c, 0, 32, 2, 12, 2, shadeRgb(body, -14), rng, { noise: 6 });
    // Tear streaks
    c.rect(19, 23, 2, 5, [176, 192, 208], 255);
    c.rect(27, 23, 2, 5, [176, 192, 208], 255);
    if (isShooting) {
        drawEyes(c, 18, 20, 27, 20, 3, 2, [222, 36, 36]);
        c.rect(22, 25, 4, 5, [186, 32, 28], 255);
        c.rect(23, 26, 2, 3, [252, 148, 44], 255);
    } else {
        c.rect(18, 21, 3, 1, [96, 102, 112], 255);
        c.rect(27, 21, 3, 1, [96, 102, 112], 255);
        c.rect(22, 26, 4, 1, [118, 124, 134], 255);
    }
    return c.toPNG();
}

function buildGoat() {
    const c = makeCanvas(64, 64);
    const rng = makeRng('goat');
    const wool = [236, 232, 222];
    const horn = [58, 52, 48];
    paintUvBox(c, 1, 1, 9, 11, 16, wool, rng, { grain: 'fur', noise: 9 });
    paintUvBox(c, 34, 46, 5, 7, 10, shadeRgb(wool, 4), rng, { grain: 'fur', noise: 8 });
    paintUvBox(c, 12, 55, 2, 7, 2, horn, rng, { grain: 'stone', noise: 6 });
    paintUvBox(c, 36, 52, 3, 6, 3, shadeRgb(wool, -16), rng, { grain: 'fur', noise: 6 });
    paintUvBox(c, 49, 29, 3, 6, 3, shadeRgb(wool, -16), rng, { grain: 'fur', noise: 6 });
    drawEyes(c, 44, 58, 48, 58, 2, 1, [224, 198, 96], [24, 24, 28]);
    return c.toPNG();
}

function buildGuardian(name, width, height) {
    const c = makeCanvas(width, height);
    const rng = makeRng(`guardian-${name}`);
    if (name === 'guardian_beam') {
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const d = Math.abs(x - 7.5) / 7.5;
                c.put(x, y, mixRgb([255, 244, 148], [62, 218, 228], d), clamp(255 * (1 - d * 0.4)));
            }
        }
        return c.toPNG();
    }
    const isElder = name.includes('elder');
    const isEmissive = name.endsWith('_e');
    if (isEmissive) {
        c.rect(11, 11, 3, 3, [104, 202, 248], 255);
        c.put(12, 12, [218, 248, 255], 255);
        return c.toPNG();
    }
    const body = isElder ? [204, 202, 216] : [78, 138, 130];
    const spine = isElder ? [96, 102, 142] : [216, 114, 48];
    paintUvBox(c, 0, 0, 12, 12, 12, body, rng, { scale: 0.5, grain: 'scale', noise: 9 });
    paintUvBox(c, 0, 28, 16, 12, 12, shadeRgb(body, -10), rng, { scale: 0.5, grain: 'scale', noise: 9 });
    paintUvBox(c, 0, 0, 2, 9, 2, spine, rng, { scale: 0.5, noise: 8 }); // Spines
    paintUvBox(c, 48, 0, 4, 4, 8, shadeRgb(body, 10), rng, { scale: 0.5, noise: 7 }); // Tail
    // Big cyclops eye
    c.rect(10, 10, 4, 4, [242, 244, 246], 255);
    c.rect(11, 11, 2, 2, isElder ? [96, 186, 242] : [216, 118, 48], 255);
    c.put(12, 12, [20, 22, 28], 255);
    return c.toPNG();
}

function buildHoglin(isZoglin) {
    const c = makeCanvas(128, 64);
    const rng = makeRng(`hoglin-${isZoglin}`);
    const hide = isZoglin ? [116, 148, 88] : [176, 94, 74];
    const mane = isZoglin ? [62, 74, 52] : [48, 34, 34];
    paintUvBox(c, 1, 1, 16, 14, 26, hide, rng, { grain: 'fur', noise: 10 });
    paintUvBox(c, 61, 1, 16, 6, 19, shadeRgb(hide, 10), rng, { grain: 'fur', noise: 9 });
    paintUvBox(c, 1, 13, 2, 11, 2, [238, 228, 198], rng, { noise: 6 }); // Tusks
    paintUvBox(c, 90, 33, 6, 1, 19, mane, rng, { grain: 'fur', noise: 8 });
    paintUvBox(c, 66, 42, 6, 14, 6, shadeRgb(hide, -12), rng, { grain: 'fur', noise: 8 });
    if (isZoglin) {
        c.rect(68, 24, 14, 12, [192, 108, 122], 255); // Zombified flesh patch
    }
    drawEyes(c, 84, 22, 92, 22, 2, 2, isZoglin ? [226, 46, 46] : [244, 244, 246], [22, 22, 26]);
    return c.toPNG();
}

function buildIllager(name, width, height) {
    const c = makeCanvas(width, height);
    const rng = makeRng(`illager-${name}`);
    if (name === 'evoker_fangs') {
        paintUvBox(c, 0, 0, 5, 12, 5, [86, 66, 104], rng, { grain: 'stone', noise: 8 });
        paintUvBox(c, 40, 0, 4, 14, 1, [236, 232, 214], rng, { noise: 6 });
        return c.toPNG();
    }
    if (name === 'vex' || name === 'vex_charging') {
        const isCharging = name === 'vex_charging';
        const spirit = isCharging ? [196, 132, 144] : [156, 192, 222];
        paintUvBox(c, 0, 0, 8, 8, 8, spirit, rng, { scale: 0.5, noise: 8 });
        paintUvBox(c, 16, 16, 8, 12, 4, shadeRgb(spirit, -16), rng, { scale: 0.5, noise: 8 });
        paintFace(c, 0, 16, 14, 12, [218, 236, 250], rng, { alpha: 185, noise: 8 });
        drawEyes(c, 4, 5, 6, 5, 1, 1, isCharging ? [242, 48, 48] : [48, 96, 152]);
        return c.toPNG();
    }
    if (name === 'ravager') {
        const iron = [86, 88, 96];
        paintUvBox(c, 0, 0, 16, 20, 16, iron, rng, { grain: 'stone', noise: 10 });
        paintUvBox(c, 0, 55, 16, 20, 22, shadeRgb(iron, -10), rng, { grain: 'stone', noise: 10 });
        paintUvBox(c, 74, 55, 2, 14, 4, [224, 218, 196], rng, { noise: 7 }); // Horns
        paintUvBox(c, 64, 0, 8, 37, 8, shadeRgb(iron, -16), rng, { grain: 'stone', noise: 9 });
        drawEyes(c, 18, 20, 28, 20, 2, 2, [238, 218, 84], [24, 24, 28]);
        return c.toPNG();
    }
    // Humanoid illagers: evoker, illusioner, pillager, vindicator (64x64)
    const skin = [148, 154, 152];
    const robePal = {
        evoker: { coat: [34, 34, 42], trim: [224, 182, 54], eye: [118, 204, 114] },
        illusioner: { coat: [46, 82, 154], trim: [112, 196, 228], eye: [86, 168, 232] },
        pillager: { coat: [108, 46, 48], trim: [68, 52, 44], eye: [88, 142, 92] },
        vindicator: { coat: [44, 56, 62], trim: [68, 134, 142], eye: [88, 182, 112] }
    }[name];
    paintUvBox(c, 0, 0, 8, 10, 8, skin, rng, { noise: 7 });
    paintUvBox(c, 24, 0, 2, 4, 2, shadeRgb(skin, -12), rng, { noise: 5 }); // Nose
    paintUvBox(c, 16, 20, 8, 12, 4, robePal.coat, rng, { grain: 'cloth', noise: 8 });
    paintUvBox(c, 0, 38, 8, 18, 6, shadeRgb(robePal.coat, -10), rng, { grain: 'cloth', noise: 8 });
    paintUvBox(c, 40, 46, 4, 12, 4, robePal.coat, rng, { grain: 'cloth', noise: 7 });
    paintUvBox(c, 0, 22, 4, 12, 4, [52, 44, 38], rng, { grain: 'cloth', noise: 7 });
    c.rect(20, 24, 8, 2, robePal.trim, 255);
    c.rect(9, 10, 6, 1, [34, 36, 40], 255); // Unibrow
    drawEyes(c, 9, 12, 13, 12, 2, 1, [242, 244, 246], robePal.eye);
    return c.toPNG();
}

function buildIronGolem(name) {
    const c = makeCanvas(128, 128);
    const rng = makeRng(`iron-golem-${name}`);
    if (name.startsWith('iron_golem_crackiness_')) {
        const level = name.replace('iron_golem_crackiness_', '');
        const count = level === 'low' ? 14 : (level === 'medium' ? 32 : 56);
        const crack = [34, 32, 36];
        const rust = [92, 64, 52];
        for (let i = 0; i < count; i++) {
            let x = 4 + Math.floor(rng() * 116);
            let y = 4 + Math.floor(rng() * 116);
            for (let step = 0; step < 5; step++) {
                c.put(x, y, crack, 240);
                c.put(x + 1, y, rust, 185);
                x += Math.floor(rng() * 3) - 1;
                y += 1;
            }
        }
        return c.toPNG();
    }
    const iron = [214, 214, 216];
    paintUvBox(c, 0, 0, 8, 10, 8, iron, rng, { grain: 'metal', noise: 8 });
    paintUvBox(c, 0, 40, 18, 12, 11, iron, rng, { grain: 'metal', noise: 9 });
    paintUvBox(c, 0, 70, 9, 5, 6, shadeRgb(iron, -14), rng, { grain: 'metal', noise: 8 });
    paintUvBox(c, 60, 21, 4, 30, 6, iron, rng, { grain: 'metal', noise: 8 });
    paintUvBox(c, 37, 0, 6, 16, 5, shadeRgb(iron, -10), rng, { grain: 'metal', noise: 8 });
    // Vine clusters
    for (const [vx, vy] of [[14, 54], [22, 58], [66, 34], [72, 42]]) {
        c.rect(vx, vy, 5, 3, [76, 146, 54], 255);
    }
    drawEyes(c, 9, 11, 13, 11, 2, 1, [208, 46, 38]);
    return c.toPNG();
}

function buildLeadKnot() {
    const c = makeCanvas(32, 32);
    const rng = makeRng('lead-knot');
    paintUvBox(c, 0, 0, 6, 8, 6, [196, 158, 96], rng, { grain: 'cloth', noise: 10 });
    c.boxOutline(7, 7, 4, 6, [132, 98, 52], 255);
    return c.toPNG();
}

function buildLlama(name) {
    const c = makeCanvas(128, 64);
    const rng = makeRng(`llama-${name}`);
    if (name.startsWith('decor/')) {
        const color = name.replace('decor/', '');
        const cloth = color === 'black' ? [34, 36, 44] : [54, 72, 184];
        const accent = color === 'black' ? [214, 174, 54] : [234, 198, 72];
        paintUvBox(c, 29, 0, 12, 18, 10, cloth, rng, { grain: 'cloth', noise: 8 });
        c.boxOutline(41, 12, 8, 14, accent, 255);
        c.rect(43, 16, 4, 6, [224, 68, 62], 255);
        return c.toPNG();
    }
    const fur = name === 'brown' ? [146, 98, 62] : [234, 218, 186];
    paintUvBox(c, 0, 0, 8, 18, 6, fur, rng, { grain: 'fur', noise: 9 });
    paintUvBox(c, 0, 14, 4, 4, 3, shadeRgb(fur, 14), rng, { grain: 'fur', noise: 6 });
    paintUvBox(c, 29, 0, 12, 18, 10, fur, rng, { grain: 'fur', noise: 9 });
    paintUvBox(c, 29, 29, 4, 14, 4, fur, rng, { grain: 'fur', noise: 8 });
    paintUvBox(c, 17, 0, 3, 3, 2, fur, rng, { grain: 'fur', noise: 6 });
    drawEyes(c, 7, 10, 11, 10, 1, 1, [24, 24, 30]);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// Target Router & Exported Runner
// ---------------------------------------------------------------------------

function renderTarget(item) {
    const { target, width, height } = item;
    const rel = target.replace(/^assets\/minecraft\/textures\/entity\//, '');

    if (rel === 'allay/allay.png') return { bytes: buildAllay(), recipe: 'entity-allay-uv-v1' };
    if (rel === 'armorstand/wood.png') return { bytes: buildArmorStand(), recipe: 'entity-armorstand-uv-v1' };
    if (rel.startsWith('axolotl/')) {
        return { bytes: buildAxolotl(rel.slice(8, -4)), recipe: 'entity-axolotl-uv-v1' };
    }
    if (rel === 'banner/base.png' || rel === 'banner_base.png') {
        return { bytes: buildBannerBase(), recipe: 'entity-banner-base-v1' };
    }
    if (rel.startsWith('banner/')) {
        return { bytes: buildBannerPattern(rel.slice(7, -4)), recipe: 'entity-banner-mask-v1' };
    }
    if (rel === 'bat.png') return { bytes: buildBat(), recipe: 'entity-bat-uv-v1' };
    if (rel === 'bear/polarbear.png') return { bytes: buildPolarBear(), recipe: 'entity-polarbear-uv-v1' };
    if (rel.startsWith('bed/')) return { bytes: buildBed(rel.slice(4, -4)), recipe: 'entity-bed-uv-v1' };
    if (rel.startsWith('bee/')) return { bytes: buildBee(rel.slice(4, -4), width, height), recipe: 'entity-bee-uv-v1' };
    if (rel === 'bell/bell_body.png') return { bytes: buildBellBody(), recipe: 'entity-bell-uv-v1' };
    if (rel === 'blaze.png') return { bytes: buildBlaze(), recipe: 'entity-blaze-uv-v1' };
    if (rel.startsWith('boat/')) {
        return { bytes: buildBoat(rel.slice(5, -4), false, width, height), recipe: 'entity-boat-uv-v1' };
    }
    if (rel.startsWith('chest_boat/')) {
        return { bytes: buildBoat(rel.slice(11, -4), true, width, height), recipe: 'entity-chest-boat-uv-v1' };
    }
    if (rel.startsWith('breeze/')) {
        return { bytes: buildBreeze(rel.includes('wind'), width, height), recipe: 'entity-breeze-uv-v1' };
    }
    if (rel === 'camel/camel.png') return { bytes: buildCamel(), recipe: 'entity-camel-uv-v1' };
    if (rel.startsWith('cat/')) return { bytes: buildCat(rel.slice(4, -4), width, height), recipe: 'entity-cat-uv-v1' };
    if (rel.startsWith('chest/')) return { bytes: buildChest(rel.slice(6, -4), width, height), recipe: 'entity-chest-uv-v1' };
    if (rel === 'chicken.png') return { bytes: buildChicken(), recipe: 'entity-chicken-uv-v1' };
    if (rel.startsWith('conduit/')) return { bytes: buildConduit(rel.slice(8, -4), width, height), recipe: 'entity-conduit-uv-v1' };
    if (rel.startsWith('cow/')) return { bytes: buildCow(rel.slice(4, -4)), recipe: 'entity-cow-uv-v1' };
    if (rel.startsWith('creeper/')) return { bytes: buildCreeper(rel.includes('armor')), recipe: 'entity-creeper-uv-v1' };
    if (rel.startsWith('decorated_pot/')) {
        return { bytes: buildDecoratedPot(rel.slice(14, -4), width, height), recipe: 'entity-decorated-pot-v1' };
    }
    if (rel === 'dolphin.png') return { bytes: buildDolphin(), recipe: 'entity-dolphin-uv-v1' };
    if (rel === 'dragon_temp.png') return { bytes: buildEnderDragon('dragon', width, height), recipe: 'entity-dragon-uv-v1' };
    if (rel === 'elytra.png') return { bytes: buildElytra(), recipe: 'entity-elytra-uv-v1' };
    if (rel === 'enchanting_table_book.png') return { bytes: buildEnchantingBook(), recipe: 'entity-book-uv-v1' };
    if (rel.startsWith('end_crystal/')) {
        return { bytes: buildEndCrystal(rel.slice(12, -4), width, height), recipe: 'entity-end-crystal-v1' };
    }
    if (rel === 'end_gateway_beam.png' || rel === 'end_portal.png') {
        return { bytes: buildEndPortalOrBeam(rel.slice(0, -4), width, height), recipe: 'entity-end-portal-v1' };
    }
    if (rel.startsWith('enderdragon/')) {
        return { bytes: buildEnderDragon(rel.slice(12, -4), width, height), recipe: 'entity-dragon-uv-v1' };
    }
    if (rel.startsWith('enderman/')) return { bytes: buildEnderman(rel.slice(9, -4)), recipe: 'entity-enderman-uv-v1' };
    if (rel === 'endermite.png') return { bytes: buildEndermite(), recipe: 'entity-endermite-uv-v1' };
    if (rel === 'experience_orb.png') return { bytes: buildExperienceOrb(), recipe: 'entity-xp-orb-v1' };
    if (rel.startsWith('fish/')) return { bytes: buildFish(rel.slice(5, -4)), recipe: 'entity-fish-uv-v1' };
    if (rel === 'fishing_hook.png') return { bytes: buildFishingHook(), recipe: 'entity-fishing-hook-v1' };
    if (rel.startsWith('fox/')) return { bytes: buildFox(rel.slice(4, -4)), recipe: 'entity-fox-uv-v1' };
    if (rel.startsWith('frog/')) return { bytes: buildFrog(rel.slice(5, -4)), recipe: 'entity-frog-uv-v1' };
    if (rel.startsWith('ghast/')) return { bytes: buildGhast(rel.includes('shooting')), recipe: 'entity-ghast-uv-v1' };
    if (rel === 'goat/goat.png') return { bytes: buildGoat(), recipe: 'entity-goat-uv-v1' };
    if (rel.startsWith('guardian')) return { bytes: buildGuardian(rel.slice(0, -4), width, height), recipe: 'entity-guardian-uv-v1' };
    if (rel.startsWith('hoglin/')) return { bytes: buildHoglin(rel.includes('zoglin')), recipe: 'entity-hoglin-uv-v1' };
    if (rel.startsWith('horse/')) return { bytes: buildHorse(rel.slice(6, -4)), recipe: 'entity-horse-uv-v1' };
    if (rel.startsWith('illager/')) return { bytes: buildIllager(rel.slice(8, -4), width, height), recipe: 'entity-illager-uv-v1' };
    if (rel.startsWith('iron_golem/')) return { bytes: buildIronGolem(rel.slice(11, -4)), recipe: 'entity-iron-golem-uv-v1' };
    if (rel === 'lead_knot.png') return { bytes: buildLeadKnot(), recipe: 'entity-lead-knot-v1' };
    if (rel.startsWith('llama/')) return { bytes: buildLlama(rel.slice(6, -4)), recipe: 'entity-llama-uv-v1' };

    throw new Error(`Unhandled shard target: ${target}`);
}

export function buildCoreEntitiesA({ outDir } = {}) {
    const targets = loadShardTargets(SHARD_FILE);
    const entries = targets.map((item) => {
        const { bytes, recipe } = renderTarget(item);
        return { target: item.target, bytes, recipe };
    });

    const opts = {
        shard: 'core-entities-a',
        producer: 'core-entities-a',
        entries,
        receiptDir: RECEIPT_DIR
    };
    if (outDir !== undefined) opts.outDir = outDir;
    return writeExpansionOutputs(opts);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const result = buildCoreEntitiesA();
    console.log(JSON.stringify(result, null, 2));
}
