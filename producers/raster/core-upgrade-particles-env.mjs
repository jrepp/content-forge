// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Wave 5 Core Texture Upgrade — Shard 5 (core-upgrade-particles-env):
// 167 particle sprites & multi-frame sequences, 9 standing wood sign 64x32 UVs,
// and 1 environment snowfall sprite from work/wave-5-20261226/shard-5-particles-entities.json.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    DYE_PALETTE,
    makeCanvas,
    makeRng,
    mixRgb,
    shadeRgb
} from './pixel-canvas.mjs';
import { decodePNG, encodePNG } from './png.mjs';
import { loadConfig, repoRoot } from '../../scripts/config.mjs';
import { containedPath, sha256 } from '../../scripts/asset-files.mjs';

const SHARD_FILE = 'work/wave-5-20261226/shard-5-particles-entities.json';
const RECEIPT_FILE = 'work/wave-5-20261226/result-shard-5.json';

// ---------------------------------------------------------------------------
// Standing Wood Sign UVs (9 wood types, 64x32)
// ---------------------------------------------------------------------------

const WOOD_PALETTES = Object.freeze({
    oak: { plank: [164, 130, 78], dark: [122, 92, 52], bark: [106, 78, 46] },
    spruce: { plank: [114, 84, 48], dark: [82, 58, 32], bark: [64, 46, 28] },
    birch: { plank: [204, 190, 136], dark: [168, 152, 102], bark: [222, 220, 214] },
    jungle: { plank: [162, 114, 82], dark: [124, 84, 56], bark: [96, 74, 44] },
    acacia: { plank: [172, 94, 54], dark: [132, 68, 36], bark: [98, 92, 84] },
    dark_oak: { plank: [72, 48, 28], dark: [50, 32, 18], bark: [58, 42, 26] },
    mangrove: { plank: [124, 58, 52], dark: [92, 38, 36], bark: [86, 62, 48] },
    crimson: { plank: [114, 48, 72], dark: [82, 32, 52], bark: [96, 36, 56] },
    warped: { plank: [44, 112, 108], dark: [28, 82, 80], bark: [42, 98, 96] }
});

function paintBoxUV(c, u, v, w, h, d, paintFace) {
    const regions = [
        [u + d, v, w, d],           // top
        [u + d + w, v, w, d],       // bottom
        [u, v + d, d, h],           // right
        [u + d, v + d, w, h],       // front
        [u + d + w, v + d, d, h],   // left
        [u + d + w + d, v + d, w, h] // back
    ];
    for (const [rx, ry, rw, rh] of regions) {
        paintFace(c, rx, ry, rw, rh);
    }
}

function paintWoodPlanks(c, rx, ry, rw, rh, pal, rng) {
    for (let y = 0; y < rh; y++) {
        for (let x = 0; x < rw; x++) {
            const isPlankGap = y % 4 === 0;
            const isRim = x === 0 || y === 0 || x === rw - 1 || y === rh - 1;
            const grain = Math.sin(x * 0.65 + y * 1.1) * 7;
            const col = (isPlankGap || isRim) ? pal.dark : pal.plank;
            c.put(rx + x, ry + y, shadeRgb(col, grain + Math.round((rng() - 0.5) * 10)), 255);
        }
    }
}

function paintBarkPost(c, rx, ry, rw, rh, pal, rng) {
    for (let y = 0; y < rh; y++) {
        for (let x = 0; x < rw; x++) {
            const isEdge = x === 0 || y === 0 || x === rw - 1 || y === rh - 1;
            const streak = Math.sin(y * 0.9 + x * 1.7) * 6;
            const delta = Math.round((rng() - 0.5) * 12) + streak - (isEdge ? 14 : 0);
            c.put(rx + x, ry + y, shadeRgb(pal.bark, delta), 255);
        }
    }
}

function renderStandingSign(wood) {
    const pal = WOOD_PALETTES[wood];
    if (!pal) throw new Error(`Unknown sign wood '${wood}'`);
    const c = makeCanvas(64, 32);
    const rng = makeRng(`sign-${wood}`);

    // Sign board box 24x12x2 at u=0, v=0 (occupies x=0..51, y=0..13)
    paintBoxUV(c, 0, 0, 24, 12, 2, (canvas, rx, ry, rw, rh) => {
        paintWoodPlanks(canvas, rx, ry, rw, rh, pal, rng);
    });
    // Sign post box 2x14x2 at u=0, v=14 (occupies x=0..7, y=14..29)
    paintBoxUV(c, 0, 14, 2, 14, 2, (canvas, rx, ry, rw, rh) => {
        paintBarkPost(canvas, rx, ry, rw, rh, pal, rng);
    });

    return encodePNG(c.width, c.height, c.data);
}

// ---------------------------------------------------------------------------
// Environment: Snowfall (16x16)
// ---------------------------------------------------------------------------

function renderSnow(width, height) {
    const c = makeCanvas(width, height);
    const rng = makeRng('environment-snow');
    const flakes = [
        [2, 2, 1], [9, 1, 0], [13, 5, 1],
        [5, 7, 1], [11, 10, 0], [1, 12, 0],
        [8, 14, 1], [14, 13, 0], [4, 4, 0]
    ];
    const crisp = DYE_PALETTE.white;
    const ice = [206, 230, 252];

    for (const [fx, fy, big] of flakes) {
        c.put(fx, fy, crisp, 235);
        if (big) {
            c.put((fx + 1) % width, fy, ice, 175);
            c.put(fx, (fy + 1) % height, ice, 175);
            c.put((fx + width - 1) % width, fy, ice, 140);
            c.put(fx, (fy + height - 1) % height, ice, 140);
        } else {
            c.put((fx + 1) % width, (fy + 1) % height, shadeRgb(ice, Math.round((rng() - 0.5) * 14)), 145);
        }
    }
    return encodePNG(c.width, c.height, c.data);
}

// ---------------------------------------------------------------------------
// Particle Helpers
// ---------------------------------------------------------------------------

function paintSoftPuff(c, cx, cy, r, lightRgb, midRgb, darkRgb, alphaScale, rng) {
    const r2 = r * r;
    for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++) {
        for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
            if (x < 0 || y < 0 || x >= c.width || y >= c.height) continue;
            const dx = x - cx;
            const dy = y - cy;
            const d2 = dx * dx + dy * dy;
            if (d2 > r2) continue;
            const normD = Math.sqrt(d2) / Math.max(0.5, r);
            // Directional top-left lighting (-0.7, -0.7)
            const light = (-dx - dy) / Math.max(1, r * 1.414);
            let rgb;
            if (light > 0.25) {
                rgb = mixRgb(midRgb, lightRgb, Math.min(1, (light - 0.25) * 1.4));
            } else if (light < -0.2) {
                rgb = mixRgb(midRgb, darkRgb, Math.min(1, (-light - 0.2) * 1.4));
            } else {
                rgb = midRgb;
            }
            const edgeFade = normD > 0.78 ? Math.max(0.45, 1 - (normD - 0.78) * 2.2) : 1;
            const a = Math.round(255 * alphaScale * edgeFade);
            const cur = c.get(x, y);
            if (a >= cur[3]) {
                c.put(x, y, shadeRgb(rgb, Math.round((rng() - 0.5) * 8)), a);
            }
        }
    }
}

function paintRing(c, cx, cy, rInner, rOuter, innerRgb, outerRgb, alphaMax) {
    for (let y = 0; y < c.height; y++) {
        for (let x = 0; x < c.width; x++) {
            const d = Math.hypot(x - cx, y - cy);
            if (d < rInner || d > rOuter) continue;
            const mid = (rInner + rOuter) * 0.5;
            const half = Math.max(0.4, (rOuter - rInner) * 0.5);
            const t = Math.max(0, 1 - Math.abs(d - mid) / half);
            const radial = (d - rInner) / Math.max(0.5, rOuter - rInner);
            const rgb = mixRgb(innerRgb, outerRgb, radial);
            const a = Math.round(alphaMax * Math.pow(t, 0.65));
            const cur = c.get(x, y);
            if (a > cur[3]) c.put(x, y, rgb, a);
        }
    }
}

function paintStar4(c, cx, cy, armLen, coreRgb, armRgb, tipRgb, alphaMax = 255) {
    const ix = Math.round(cx);
    const iy = Math.round(cy);
    for (let i = -armLen; i <= armLen; i++) {
        const dist = Math.abs(i);
        const t = dist / Math.max(1, armLen);
        const rgb = dist <= 1 ? coreRgb : mixRgb(armRgb, tipRgb, t);
        const a = Math.round(alphaMax * (dist === armLen ? 0.72 : 1 - t * 0.25));
        c.put(ix + i, iy, rgb, a);
        c.put(ix, iy + i, rgb, a);
    }
    if (armLen >= 3) {
        for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            c.put(ix + dx, iy + dy, armRgb, Math.round(alphaMax * 0.85));
        }
    }
    c.put(ix, iy, coreRgb, alphaMax);
}

// ---------------------------------------------------------------------------
// Particle Sequences
// ---------------------------------------------------------------------------

function renderExplosion(frame) {
    const c = makeCanvas(16, 16);
    const rng = makeRng(`explosion-${frame}`);
    const t = frame / 15;

    if (frame <= 2) {
        // White-hot flash core expanding
        const r = 3.0 + frame * 1.4;
        paintSoftPuff(c, 7.5, 7.5, r + 1.0, [252, 224, 152], [238, 178, 86], [164, 118, 92], 0.92, rng);
        paintSoftPuff(c, 7.5, 7.5, r * 0.72, [255, 254, 244], [254, 242, 198], [244, 206, 132], 1.0, rng);
    } else if (frame <= 8) {
        // Billowing shaded smoke cloud
        const localT = (frame - 2) / 6;
        const lobes = [
            [7.5 - 1.6 * localT, 6.4, 3.6 + 1.4 * localT],
            [8.8 + 1.2 * localT, 7.2, 3.4 + 1.2 * localT],
            [6.4, 9.0 + 0.8 * localT, 3.2 + 1.0 * localT],
            [9.2, 9.2, 2.8 + 0.9 * localT]
        ];
        const hi = mixRgb([246, 240, 226], [226, 228, 232], localT);
        const mid = mixRgb([188, 184, 180], [156, 160, 166], localT);
        const dark = mixRgb([118, 114, 114], [92, 96, 104], localT);
        for (const [lx, ly, lr] of lobes) {
            paintSoftPuff(c, lx, ly, lr, hi, mid, dark, 0.96 - localT * 0.08, rng);
        }
        if (frame <= 4) {
            paintSoftPuff(c, 7.2, 7.0, 2.2 - (frame - 3) * 0.7, [255, 246, 206], [248, 208, 134], [198, 152, 110], 0.9, rng);
        }
    } else {
        // Dissipating curling smoke wisps
        const localT = (frame - 8) / 7;
        const wisps = [
            [4.8 - localT * 1.3, 4.8 - localT * 1.2, 2.8 - localT * 1.2],
            [10.8 + localT * 1.2, 5.2 - localT * 0.8, 2.5 - localT * 1.1],
            [5.4 - localT * 0.8, 10.6 + localT * 0.9, 2.4 - localT * 1.0],
            [10.4 + localT * 1.0, 10.2 + localT * 0.8, 2.3 - localT * 1.0]
        ];
        const alpha = Math.max(0.28, 0.84 - localT * 0.56);
        for (const [wx, wy, wr] of wisps) {
            if (wr > 0.6) {
                paintSoftPuff(c, wx, wy, wr, [212, 214, 220], [152, 156, 164], [98, 102, 110], alpha, rng);
            }
        }
    }
    void t;
    return encodePNG(c.width, c.height, c.data);
}

function renderSonicBoom(frame) {
    const c = makeCanvas(16, 16);
    const t = frame / 15;
    const rOuter = 2.4 + t * 5.1;
    const thickness = Math.max(1.2, 2.5 - t * 1.2);
    const rInner = Math.max(0.4, rOuter - thickness);
    const bone = [228, 250, 246];
    const cyan = [44, 222, 220];
    const deep = [18, 106, 126];
    const alpha = Math.round(250 - t * 135);

    if (frame <= 10) {
        paintRing(c, 7.5, 7.5, rInner, rOuter, frame < 4 ? bone : cyan, deep, alpha);
        if (frame < 5) {
            paintRing(c, 7.5, 7.5, Math.max(0, rInner - 0.8), rInner + 0.4, bone, cyan, Math.round(alpha * 0.75));
        }
    } else {
        // Breaking outer shockwave arcs
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const dx = x - 7.5;
                const dy = y - 7.5;
                const d = Math.hypot(dx, dy);
                if (d < rInner || d > rOuter) continue;
                const ang = Math.atan2(dy, dx);
                const wave = Math.sin(ang * 4 + frame * 0.5);
                if (wave < -0.25) continue;
                c.put(x, y, mixRgb(cyan, deep, (d - rInner) / thickness), Math.round(alpha * (0.65 + 0.35 * wave)));
            }
        }
    }
    return encodePNG(c.width, c.height, c.data);
}

function renderSweep(frame) {
    const c = makeCanvas(16, 16);
    const t = frame / 7;
    const headAng = -2.2 + t * 3.1;
    const tailAng = headAng - (1.85 - t * 0.55);
    const rCenter = 5.6 + t * 0.6;
    const halfWidth = Math.max(0.75, 2.0 * Math.sin(Math.PI * (0.18 + t * 0.72)));
    const edgeHi = [252, 254, 255];
    const blade = [198, 224, 242];
    const trail = [126, 162, 196];

    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const dx = x - 7.5;
            const dy = y - 7.5;
            const d = Math.hypot(dx, dy);
            const ang = Math.atan2(dy, dx);
            // Unwrap relative to arc midpoint
            let rel = ang - headAng;
            while (rel > Math.PI) rel -= Math.PI * 2;
            while (rel < -Math.PI) rel += Math.PI * 2;
            const arcSpan = headAng - tailAng;
            if (rel > 0.12 || rel < -arcSpan) continue;
            const prog = 1 + rel / arcSpan; // 1 at head, 0 at tail
            const localThick = halfWidth * Math.sin(prog * Math.PI * 0.85);
            if (Math.abs(d - rCenter) > Math.max(0.65, localThick)) continue;
            const isOuter = d >= rCenter - 0.35;
            const rgb = prog > 0.72 && isOuter ? edgeHi : mixRgb(trail, blade, prog);
            const a = Math.round((130 + 125 * prog) * (1 - t * 0.35));
            c.put(x, y, rgb, a);
        }
    }
    return encodePNG(c.width, c.height, c.data);
}

function renderNeutralPuff(frame, total, prefix) {
    const c = makeCanvas(16, 16);
    const rng = makeRng(`${prefix}-${frame}`);
    const t = frame / Math.max(1, total - 1);
    const r = prefix === 'big_smoke'
        ? (t < 0.4 ? 4.2 + t * 4.5 : 6.0 - (t - 0.4) * 5.2)
        : (t < 0.35 ? 3.2 + t * 5.2 : 5.0 - (t - 0.35) * 4.6);

    const hi = prefix === 'big_smoke' ? [242, 244, 246] : [254, 254, 254];
    const mid = prefix === 'big_smoke' ? [196, 200, 206] : [232, 232, 232];
    const dark = prefix === 'big_smoke' ? [138, 142, 150] : [200, 200, 200];
    const alpha = Math.max(0.32, 1 - t * 0.62);

    if (t < 0.68) {
        const lobes = [
            [7.4, 7.2, r],
            [5.8, 8.2, r * 0.72],
            [9.2, 8.0, r * 0.70],
            [7.8, 5.8, r * 0.66]
        ];
        for (const [lx, ly, lr] of lobes) {
            paintSoftPuff(c, lx, ly, Math.max(1.2, lr), hi, mid, dark, alpha, rng);
        }
    } else {
        const wisps = [
            [5.4, 5.8, Math.max(1.1, r * 0.75)],
            [9.8, 6.6, Math.max(1.0, r * 0.70)],
            [7.2, 10.0, Math.max(1.0, r * 0.68)]
        ];
        for (const [wx, wy, wr] of wisps) {
            paintSoftPuff(c, wx, wy, wr, hi, mid, dark, alpha, rng);
        }
    }
    return encodePNG(c.width, c.height, c.data);
}

function renderCherryPetal(frame) {
    const c = makeCanvas(16, 16);
    const rng = makeRng(`cherry-${frame}`);
    const angle = (frame / 12) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const cx = 7.5 + Math.sin(angle * 2) * 1.1;
    const cy = 7.5 + Math.cos(angle) * 0.8;

    const hi = [255, 226, 238];
    const base = [244, 156, 192];
    const shadow = [210, 102, 148];

    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const dx = x - cx;
            const dy = y - cy;
            const u = dx * cos + dy * sin;
            const v = -dx * sin + dy * cos;
            // Heart-petal shape
            const normU = u / 3.4;
            const normV = v / 2.4;
            const notch = normU > 0.2 ? Math.abs(normV) * 0.35 : 0;
            const d = normU * normU + normV * normV - notch;
            if (d <= 1.0) {
                const rgb = u < -0.6 && v < 0.4 ? hi : (u > 1.0 || v > 0.8 ? shadow : base);
                c.put(x, y, shadeRgb(rgb, Math.round((rng() - 0.5) * 10)), 255);
            }
        }
    }
    return encodePNG(c.width, c.height, c.data);
}

function renderSculkCharge(frame) {
    const c = makeCanvas(16, 16);
    const t = frame / 6;
    const r = 4.6 - t * 1.5;
    const cyan = [48, 236, 226];
    const bone = [218, 248, 242];
    const deep = [16, 84, 102];

    paintRing(c, 7.5, 7.5, Math.max(0.8, r - 1.5), r + 1.2, bone, deep, 245);
    // Rotating energy nodes
    for (let k = 0; k < 3; k++) {
        const a = t * Math.PI * 2 + (k * Math.PI * 2) / 3;
        const nx = Math.round(7.5 + Math.cos(a) * r);
        const ny = Math.round(7.5 + Math.sin(a) * r);
        c.put(nx, ny, bone, 255);
        c.put(nx + 1, ny, cyan, 210);
    }
    c.rect(7, 7, 2, 2, bone, Math.round(180 + t * 75));
    return encodePNG(c.width, c.height, c.data);
}

function renderSculkChargePop(frame) {
    const c = makeCanvas(16, 16);
    const t = frame / 3;
    const r = 2.6 + t * 3.8;
    const cyan = [48, 236, 226];
    const bone = [218, 248, 242];
    const deep = [16, 84, 102];
    paintRing(c, 7.5, 7.5, Math.max(0.8, r - 1.4), r + 0.8, cyan, deep, Math.round(240 - t * 110));
    for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 + t * 0.4;
        const sx = Math.round(7.5 + Math.cos(a) * (r + 1.2));
        const sy = Math.round(7.5 + Math.sin(a) * (r + 1.2));
        c.put(sx, sy, bone, Math.round(245 - t * 115));
    }
    return encodePNG(c.width, c.height, c.data);
}

function renderSoulSprite(frame, isSculk) {
    const c = makeCanvas(16, 16);
    const t = frame / 10;
    const sway = Math.round(Math.sin(t * Math.PI * 2) * 1.2);
    const yOff = Math.round(2 - t * 2);
    const alpha = Math.round(255 * (t > 0.65 ? Math.max(0.28, 1 - (t - 0.65) * 2.0) : 1));

    const core = isSculk ? [188, 250, 246] : [132, 238, 246];
    const aura = isSculk ? [44, 208, 206] : [64, 180, 206];
    const dark = isSculk ? [16, 76, 92] : [26, 82, 108];

    const cx = 7 + sway;
    const cy = 6 + yOff;
    // Ghostly head & wisp tail
    c.disc(cx, cy, 3.3, aura, Math.round(alpha * 0.88));
    c.disc(cx, cy, 2.3, core, alpha);
    // Hollow eyes & mouth
    c.put(cx - 1, cy, dark, alpha);
    c.put(cx + 1, cy, dark, alpha);
    if (frame % 3 !== 2) c.put(cx, cy + 1, dark, alpha);
    // Rising wisp tail below
    c.rect(cx - 1, cy + 3, 2, 2, aura, Math.round(alpha * 0.72));
    c.put(cx + (frame % 2 === 0 ? -1 : 1), cy + 5, aura, Math.round(alpha * 0.5));
    c.put(cx, cy + 6, dark, Math.round(alpha * 0.35));
    return encodePNG(c.width, c.height, c.data);
}

function renderEffectSwirl(frame) {
    const c = makeCanvas(16, 16);
    const t = frame / 7;
    const r = 5.4 - t * 3.1;
    const ringAlpha = Math.round(235 - t * 90);
    // Neutral white/silver so potion & status tinting works cleanly
    for (let k = 0; k < 14; k++) {
        const a = t * Math.PI * 2 + (k / 14) * Math.PI * 2;
        if (k % 5 === 0) continue;
        const px = Math.round(7.5 + Math.cos(a) * r);
        const py = Math.round(7.5 + Math.sin(a) * r);
        c.put(px, py, k % 2 === 0 ? [252, 252, 252] : [218, 222, 228], ringAlpha);
    }
    if (frame < 5) {
        c.put(7, 7, [242, 242, 242], Math.round(ringAlpha * 0.65));
    }
    return encodePNG(c.width, c.height, c.data);
}

function renderSpellSparkle(frame) {
    const c = makeCanvas(16, 16);
    const arm = Math.max(1, 5 - Math.floor(frame * 0.6));
    const alpha = Math.round(255 - frame * 20);
    paintStar4(c, 7.5, 7.5, arm, [255, 255, 255], [234, 236, 242], [198, 204, 214], alpha);
    if (frame % 2 === 0 && arm >= 3) {
        for (const [dx, dy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
            c.put(7 + dx, 7 + dy, [224, 228, 236], Math.round(alpha * 0.55));
        }
    }
    return encodePNG(c.width, c.height, c.data);
}

function renderGlitter(frame) {
    const c = makeCanvas(16, 16);
    const phase = frame % 4;
    const arm = phase === 1 || phase === 2 ? 4 : 2;
    const alpha = Math.round(250 - frame * 16);
    paintStar4(c, 7.5, 7.5, arm, [255, 255, 255], [236, 240, 246], [202, 210, 222], alpha);
    // Secondary twinkle motes
    const ox = (frame * 3) % 5;
    c.put(3 + ox, 4, [246, 248, 252], Math.round(alpha * 0.75));
    c.put(12 - ox, 11, [232, 236, 242], Math.round(alpha * 0.65));
    return encodePNG(c.width, c.height, c.data);
}

function renderSpark(frame) {
    const c = makeCanvas(16, 16);
    const t = frame / 7;
    const alpha = Math.round(255 - t * 115);
    const arm = Math.max(1, Math.round(2 + (1 - t) * 3));
    if (frame <= 3) {
        paintStar4(c, 7.5, 7.5, arm, [255, 255, 255], [244, 246, 250], [214, 218, 226], alpha);
    }
    const radius = 1.6 + t * 5.2;
    for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4 + 0.25;
        const px = Math.round(7.5 + Math.cos(a) * radius);
        const py = Math.round(7.5 + Math.sin(a) * radius);
        c.put(px, py, k % 2 === 0 ? [255, 255, 255] : [224, 228, 234], alpha);
    }
    return encodePNG(c.width, c.height, c.data);
}

function renderGust(frame) {
    const c = makeCanvas(16, 16);
    const t = frame / 11;
    const hi = [246, 252, 255];
    const mid = [194, 224, 244];
    const deep = [146, 186, 218];
    const alpha = Math.round(240 - t * 110);

    // Spiraling breeze wind-ribbon arcs
    for (let i = 0; i < 26; i++) {
        const prog = i / 25;
        const ang = t * Math.PI * 3 + prog * Math.PI * 2.1;
        const r = 1.4 + prog * (4.8 + Math.sin(t * Math.PI) * 1.2);
        const px = Math.round(7.5 + Math.cos(ang) * r);
        const py = Math.round(7.5 + Math.sin(ang) * r * 0.78);
        const rgb = prog > 0.65 ? hi : mixRgb(deep, mid, prog / 0.65);
        c.put(px, py, rgb, Math.round(alpha * (0.45 + 0.55 * prog)));
        if (prog > 0.35 && prog < 0.85) {
            c.put(px, py + 1, mid, Math.round(alpha * 0.55));
        }
    }
    return encodePNG(c.width, c.height, c.data);
}

function renderSplash(frame) {
    const c = makeCanvas(16, 16);
    const t = frame / 3;
    const white = [252, 254, 255];
    const aqua = [184, 222, 248];
    const spread = 1.8 + t * 3.8;
    const dropY = Math.round(11 - Math.sin((0.25 + t * 0.75) * Math.PI) * 6.5);
    const alpha = Math.round(245 - t * 80);

    for (const dir of [-1, -0.45, 0.45, 1]) {
        const px = Math.round(7.5 + dir * spread);
        const py = Math.round(dropY + Math.abs(dir) * (1 + t * 2));
        c.put(px, py, white, alpha);
        c.put(px, py + 1, aqua, Math.round(alpha * 0.8));
    }
    c.rect(6, 12, 4, 1, aqua, Math.round(alpha * 0.65));
    return encodePNG(c.width, c.height, c.data);
}

function renderBubble() {
    const c = makeCanvas(16, 16);
    const cx = 7.5;
    const cy = 7.5;
    const rim = [78, 174, 226];
    const body = [154, 218, 252];
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const d = Math.hypot(x - cx, y - cy);
            if (d <= 5.6 && d >= 4.2) {
                c.put(x, y, rim, 235);
            } else if (d < 4.2) {
                c.put(x, y, body, 86);
            }
        }
    }
    // Crisp specular glint
    c.put(5, 4, [254, 255, 255], 255);
    c.put(6, 4, [242, 250, 255], 235);
    c.put(4, 5, [242, 250, 255], 235);
    return encodePNG(c.width, c.height, c.data);
}

function renderBubblePop(frame) {
    const c = makeCanvas(16, 16);
    const t = frame / 4;
    const r = 4.6 + t * 2.4;
    const rim = [92, 188, 238];
    const glint = [242, 252, 255];
    const alpha = Math.round(230 - t * 120);

    for (let k = 0; k < 12; k++) {
        if (frame >= 2 && k % 2 === 1) continue;
        const a = (k / 12) * Math.PI * 2;
        const px = Math.round(7.5 + Math.cos(a) * r);
        const py = Math.round(7.5 + Math.sin(a) * r);
        c.put(px, py, k % 3 === 0 ? glint : rim, alpha);
    }
    return encodePNG(c.width, c.height, c.data);
}

function renderTrialSpawnerDetection(frame) {
    const c = makeCanvas(16, 16);
    const t = frame / 4;
    const core = [254, 230, 146];
    const flame = [238, 128, 42];
    const ember = [186, 68, 24];
    const yCenter = Math.round(9 - t * 3);
    const half = Math.max(1, 3 - Math.floor(frame * 0.4));

    for (let dy = -half; dy <= half; dy++) {
        for (let dx = -half; dx <= half; dx++) {
            const manhattan = Math.abs(dx) + Math.abs(dy);
            if (manhattan > half + 1) continue;
            const rgb = manhattan <= 1 ? core : (manhattan === half ? ember : flame);
            c.put(7 + dx, yCenter + dy, rgb, Math.round(250 - t * 45));
        }
    }
    c.put(7, yCenter - half - 1, ember, 185);
    return encodePNG(c.width, c.height, c.data);
}

function renderSingleParticle(name) {
    const c = makeCanvas(16, 16);
    switch (name) {
        case 'flash': {
            for (let y = 0; y < 16; y++) {
                for (let x = 0; x < 16; x++) {
                    const d = Math.hypot(x - 7.5, y - 7.5);
                    if (d > 7.4) continue;
                    const t = Math.max(0, 1 - d / 7.4);
                    const rgb = mixRgb([252, 232, 178], [255, 255, 250], t);
                    c.put(x, y, rgb, Math.round(255 * Math.pow(t, 1.5)));
                }
            }
            break;
        }
        case 'glint': {
            paintStar4(c, 7.5, 7.5, 6, [255, 255, 255], [224, 244, 255], [164, 214, 252], 255);
            break;
        }
        case 'glow': {
            for (let y = 0; y < 16; y++) {
                for (let x = 0; x < 16; x++) {
                    const d = Math.hypot(x - 7.5, y - 7.5);
                    if (d <= 6.2) {
                        const t = Math.max(0, 1 - d / 6.2);
                        const a = Math.round(135 * Math.pow(t, 2.0));
                        if (a > 4) c.put(x, y, [242, 246, 252], a);
                    }
                }
            }
            paintStar4(c, 7.5, 7.5, 4, [255, 255, 255], [244, 248, 252], [218, 228, 240], 255);
            break;
        }
        case 'vibration': {
            const bone = [208, 252, 248];
            const cyan = [46, 232, 222];
            const deep = [20, 114, 134];
            // Directional curved sound-wave arcs
            for (let dy = -5; dy <= 5; dy++) {
                const curve = Math.round(Math.abs(dy) * 0.45);
                c.put(10 - curve, 7 + dy, bone, 250);
                c.put(9 - curve, 7 + dy, cyan, 220);
                if (Math.abs(dy) <= 3) {
                    c.put(6 - Math.round(Math.abs(dy) * 0.4), 7 + dy, cyan, 235);
                    c.put(5 - Math.round(Math.abs(dy) * 0.4), 7 + dy, deep, 185);
                }
            }
            c.rect(2, 7, 2, 2, bone, 255);
            break;
        }
        default:
            throw new Error(`Unhandled single particle '${name}'`);
    }
    return encodePNG(c.width, c.height, c.data);
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

function renderEntry(entry) {
    const { target, width, height } = entry;
    const rel = target.replace(/^assets\/minecraft\/textures\//, '');

    if (rel.startsWith('entity/signs/')) {
        const wood = rel.slice('entity/signs/'.length, -'.png'.length);
        // Upgrade standing sign entity UVs to proper 64x32 standing-sign UV layout
        return { bytes: renderStandingSign(wood), recipe: 'standing-sign-uv-v1' };
    }

    if (rel === 'environment/snow.png') {
        return { bytes: renderSnow(width, height), recipe: 'environment-snowfall-v1' };
    }

    if (rel.startsWith('particle/')) {
        const name = rel.slice('particle/'.length, -'.png'.length);
        const seqMatch = name.match(/^([a-z_]+)_(\d+)$/);
        if (seqMatch) {
            const [, family, frameStr] = seqMatch;
            const frame = Number(frameStr);
            switch (family) {
                case 'explosion':
                    return { bytes: renderExplosion(frame), recipe: 'particle-explosion-seq-v1' };
                case 'sonic_boom':
                    return { bytes: renderSonicBoom(frame), recipe: 'particle-sonic-boom-seq-v1' };
                case 'sweep':
                    return { bytes: renderSweep(frame), recipe: 'particle-sweep-arc-v1' };
                case 'generic':
                    return { bytes: renderNeutralPuff(frame, 8, 'generic'), recipe: 'particle-puff-seq-v1' };
                case 'big_smoke':
                    return { bytes: renderNeutralPuff(frame, 12, 'big_smoke'), recipe: 'particle-smoke-plume-v1' };
                case 'cherry':
                    return { bytes: renderCherryPetal(frame), recipe: 'particle-cherry-petal-v1' };
                case 'sculk_charge':
                    return { bytes: renderSculkCharge(frame), recipe: 'particle-sculk-charge-v1' };
                case 'sculk_charge_pop':
                    return { bytes: renderSculkChargePop(frame), recipe: 'particle-sculk-pop-v1' };
                case 'sculk_soul':
                    return { bytes: renderSoulSprite(frame, true), recipe: 'particle-sculk-soul-v1' };
                case 'soul':
                    return { bytes: renderSoulSprite(frame, false), recipe: 'particle-soul-wisp-v1' };
                case 'effect':
                    return { bytes: renderEffectSwirl(frame), recipe: 'particle-effect-swirl-v1' };
                case 'spell':
                    return { bytes: renderSpellSparkle(frame), recipe: 'particle-spell-sparkle-v1' };
                case 'glitter':
                    return { bytes: renderGlitter(frame), recipe: 'particle-glitter-seq-v1' };
                case 'spark':
                    return { bytes: renderSpark(frame), recipe: 'particle-spark-burst-v1' };
                case 'gust':
                    return { bytes: renderGust(frame), recipe: 'particle-wind-gust-v1' };
                case 'splash':
                    return { bytes: renderSplash(frame), recipe: 'particle-water-splash-v1' };
                case 'bubble_pop':
                    return { bytes: renderBubblePop(frame), recipe: 'particle-bubble-pop-v1' };
                case 'trial_spawner_detection':
                    return { bytes: renderTrialSpawnerDetection(frame), recipe: 'particle-trial-spark-v1' };
                default:
                    throw new Error(`Unhandled sequence particle family '${family}'`);
            }
        }
        if (name === 'bubble') {
            return { bytes: renderBubble(), recipe: 'particle-bubble-orb-v1' };
        }
        if (name === 'flash') {
            return { bytes: renderSingleParticle('flash'), recipe: 'particle-radial-flash-v1' };
        }
        if (name === 'glint') {
            return { bytes: renderSingleParticle('glint'), recipe: 'particle-glint-star-v1' };
        }
        if (name === 'glow') {
            return { bytes: renderSingleParticle('glow'), recipe: 'particle-glow-orb-v1' };
        }
        if (name === 'vibration') {
            return { bytes: renderSingleParticle('vibration'), recipe: 'particle-vibration-wave-v1' };
        }
    }

    throw new Error(`Unhandled shard-5 target: ${target}`);
}

export function buildCoreUpgradeParticlesEnv({ outDir = loadConfig().outDir } = {}) {
    const manifest = JSON.parse(readFileSync(join(repoRoot, SHARD_FILE), 'utf8'));
    const protectedSet = new Set(manifest.protectedTargets || []);
    const entries = manifest.entries || [];
    const producer = 'core-upgrade-particles-env';
    const lineage = {};
    const summary = [];

    for (const entry of entries) {
        if (protectedSet.has(entry.target)) {
            throw new Error(`Refusing to overwrite protected target: ${entry.target}`);
        }
        const { bytes, recipe } = renderEntry(entry);
        if (/generic_|placeholder/i.test(recipe)) {
            throw new Error(`Invalid recipe name '${recipe}'`);
        }
        const decoded = decodePNG(bytes);
        const expectedW = entry.target.startsWith('assets/minecraft/textures/entity/signs/') ? 64 : entry.width;
        const expectedH = entry.target.startsWith('assets/minecraft/textures/entity/signs/') ? 32 : entry.height;
        if (decoded.width !== expectedW || decoded.height !== expectedH) {
            throw new Error(`Dimension mismatch on ${entry.target}: got ${decoded.width}x${decoded.height}, expected ${expectedW}x${expectedH}`);
        }
        let nonEmptyPixels = 0;
        for (let i = 3; i < decoded.data.length; i += 4) {
            if (decoded.data[i] > 0) nonEmptyPixels++;
        }
        if (nonEmptyPixels === 0) {
            throw new Error(`Empty image emitted for ${entry.target}`);
        }

        const dest = containedPath(outDir, entry.target);
        mkdirSync(dirname(dest), { recursive: true });
        writeFileSync(dest, bytes);
        lineage[entry.target] = { producer, recipe };
        summary.push({
            target: entry.target,
            producer,
            recipe,
            width: decoded.width,
            height: decoded.height,
            sha256: sha256(bytes)
        });
    }

    const receiptPath = join(repoRoot, RECEIPT_FILE);
    mkdirSync(dirname(receiptPath), { recursive: true });
    writeFileSync(
        receiptPath,
        JSON.stringify(
            {
                schema: 1,
                shard: 'core-upgrade-particles-env',
                producer,
                count: summary.length,
                lineage,
                entries: summary
            },
            null,
            2
        ) + '\n'
    );

    return { shard: 'core-upgrade-particles-env', count: summary.length, receiptPath };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const result = buildCoreUpgradeParticlesEnv();
    console.log(JSON.stringify(result, null, 2));
}
