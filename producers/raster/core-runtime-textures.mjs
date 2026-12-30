// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Wave 6 Core Runtime Texture Closure:
// - All 22 remaining non-block vanilla PNGs (gui/title, gui/realms, gui/presets, gui/sprites/backup,
//   misc, entity/llama/spit, entity/phantom_eyes, environment/clouds, effect/dither)
// - 23 missing block/fluid diffuse tiles (17 shulker boxes, water/lava still+flow, item frames)
//   plus 46 synced LabPBR 1.3 _n.png / _s.png companions
// - 56 paletted item armor-trim overlays (4 armor slots x 14 trim palettes)
// - 19 stateful/level item sprites (brush_brushing_0..2, light_00..15)
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {decodePNG, encodePNG} from './png.mjs';
import {DYE_PALETTE, makeCanvas, makeRng, mixRgb, shadeRgb} from './pixel-canvas.mjs';
import {loadConfig, repoRoot} from '../../scripts/config.mjs';
import {containedPath, sha256} from '../../scripts/asset-files.mjs';

export const PRODUCER = 'core-runtime-textures';

const clamp = (v, lo = 0, hi = 255) => Math.max(lo, Math.min(hi, Math.round(v)));

const GLYPH_5X7 = Object.freeze({
    A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
    C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
    D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
    E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
    F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
    I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
    J: [0x07, 0x02, 0x02, 0x02, 0x12, 0x12, 0x0c],
    L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
    M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
    N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
    O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
    R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
    S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
    T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
    V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
    ' ': [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]
});

const DIGIT_3X5 = Object.freeze({
    0: [0b111, 0b101, 0b101, 0b101, 0b111],
    1: [0b010, 0b110, 0b010, 0b010, 0b111],
    2: [0b111, 0b001, 0b111, 0b100, 0b111],
    3: [0b111, 0b001, 0b111, 0b001, 0b111],
    4: [0b101, 0b101, 0b111, 0b001, 0b001],
    5: [0b111, 0b100, 0b111, 0b001, 0b111],
    6: [0b111, 0b100, 0b111, 0b101, 0b111],
    7: [0b111, 0b001, 0b010, 0b010, 0b010],
    8: [0b111, 0b101, 0b111, 0b101, 0b111],
    9: [0b111, 0b101, 0b111, 0b001, 0b111]
});

function drawWord(c, text, ox, oy, scale, faceRgb, hiRgb, shRgb) {
    let cursor = ox;
    for (const ch of text) {
        const rows = GLYPH_5X7[ch] || GLYPH_5X7[' '];
        for (let gy = 0; gy < 7; gy++) {
            const mask = rows[gy];
            for (let gx = 0; gx < 5; gx++) {
                if (!((mask >> (4 - gx)) & 1)) continue;
                const px = cursor + gx * scale;
                const py = oy + gy * scale;
                c.rect(px + scale, py + scale, scale, scale, [22, 24, 30], 235);
            }
        }
        for (let gy = 0; gy < 7; gy++) {
            const mask = rows[gy];
            for (let gx = 0; gx < 5; gx++) {
                if (!((mask >> (4 - gx)) & 1)) continue;
                const px = cursor + gx * scale;
                const py = oy + gy * scale;
                const tone = gy <= 1 ? hiRgb : gy >= 5 ? shRgb : faceRgb;
                c.rect(px, py, scale, scale, tone, 255);
            }
        }
        cursor += 6 * scale;
    }
}

// ---------- LabPBR 1.3 Height->Normal & Specular Companion Synthesis ----------

function makeLabPbrCompanions(diffuseBytes, {
    roughness = 0.55,
    f0 = 10,
    porosity = 40,
    emissive = 0,
    bumpStrength = 1.6
} = {}) {
    const img = decodePNG(diffuseBytes);
    const {width: w, height: h, data} = img;
    const lum = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
        const o = i * 4;
        lum[i] = (data[o] * 0.299 + data[o + 1] * 0.587 + data[o + 2] * 0.114) / 255;
    }
    const nData = new Uint8Array(w * h * 4);
    const sData = new Uint8Array(w * h * 4);
    const smoothness = clamp((1 - roughness) * 255, 1, 254);

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const idx = y * w + x;
            const o = idx * 4;
            const l = lum[y * w + ((x - 1 + w) % w)];
            const r = lum[y * w + ((x + 1) % w)];
            const u = lum[((y - 1 + h) % h) * w + x];
            const d = lum[((y + 1) % h) * w + x];
            const dx = (l - r) * bumpStrength;
            const dy = (u - d) * bumpStrength;
            const dz = 1.0;
            const inv = 1 / Math.hypot(dx, dy, dz);
            const nx = dx * inv, ny = dy * inv;
            const ao = clamp(210 + (lum[idx] - 0.5) * 70, 128, 255);
            const heightByte = clamp(128 + (lum[idx] - 0.5) * 180, 1, 255);

            nData[o] = clamp((nx * 0.5 + 0.5) * 255);
            nData[o + 1] = clamp((ny * 0.5 + 0.5) * 255);
            nData[o + 2] = ao;
            nData[o + 3] = heightByte;

            const localEmissive = emissive > 0 ? clamp(emissive * (0.55 + lum[idx] * 0.65), 1, 254) : 255;
            sData[o] = clamp(smoothness + (lum[idx] - 0.5) * 22, 1, 254);
            sData[o + 1] = clamp(f0, 0, 229);
            sData[o + 2] = clamp(porosity, 0, 255);
            sData[o + 3] = localEmissive;
        }
    }
    return {
        normal: encodePNG(w, h, nData),
        specular: encodePNG(w, h, sData)
    };
}

// ---------- 1. Direct Engine Non-Block PNGs (22 files) ----------

function drawTitleWordmark(word) {
    const c = makeCanvas(256, 64);
    // Faceted stone backing plinth + carved letterforms
    c.rect(10, 12, 236, 40, [44, 48, 56], 235);
    c.boxOutline(10, 12, 236, 40, [24, 26, 32], 255);
    c.rect(12, 14, 232, 3, [112, 118, 130], 255);
    c.rect(12, 47, 232, 3, [30, 32, 38], 255);
    drawWord(c, word, 20, 18, 4, [176, 182, 192], [228, 234, 242], [116, 122, 134]);
    return c.toPNG();
}

function drawTitleEdition() {
    const c = makeCanvas(128, 16);
    c.rect(4, 2, 120, 12, [52, 44, 34], 240);
    c.boxOutline(4, 2, 120, 12, [212, 174, 84], 255);
    drawWord(c, 'JAVA EDITION', 28, 5, 1, [238, 214, 132], [252, 242, 188], [186, 146, 64]);
    return c.toPNG();
}

function drawTitleRealms() {
    const c = makeCanvas(128, 32);
    c.rect(6, 4, 116, 24, [38, 28, 58], 240);
    c.boxOutline(6, 4, 116, 24, [224, 182, 86], 255);
    drawWord(c, 'REALMS', 28, 9, 2, [238, 202, 102], [254, 238, 168], [184, 136, 48]);
    return c.toPNG();
}

function drawPanoramaOverlay() {
    const c = makeCanvas(16, 128);
    for (let y = 0; y < 128; y++) {
        const t = y / 127;
        const edge = Math.pow(Math.abs(t - 0.5) * 2, 1.8);
        const a = clamp(18 + edge * 138);
        for (let x = 0; x < 16; x++) c.put(x, y, [16, 20, 30], a);
    }
    return c.toPNG();
}

function drawPresetIsles(rng) {
    const c = makeCanvas(256, 256);
    for (let y = 0; y < 256; y++) {
        const t = y / 255;
        const sky = mixRgb([76, 138, 214], [182, 222, 248], t);
        for (let x = 0; x < 256; x++) c.put(x, y, sky, 255);
    }
    // Soft cloud bands
    for (const [cx, cy, rw, rh] of [[54, 52, 42, 10], [188, 66, 48, 12], [116, 198, 56, 11]]) {
        c.rect(cx - rw, cy - rh, rw * 2, rh * 2, [242, 246, 252], 220);
    }
    // Floating grass-topped stone islands + cascading waterfall
    const islands = [[128, 108, 62, 44], [58, 152, 34, 26], [198, 144, 38, 28]];
    for (const [ix, iy, rx, ry] of islands) {
        for (let y = iy; y < iy + ry; y++) {
            const taper = 1 - (y - iy) / ry;
            const half = Math.max(3, Math.round(rx * Math.pow(taper, 0.65)));
            for (let x = ix - half; x <= ix + half; x++) {
                const isGrass = y < iy + 7;
                const isDirt = y >= iy + 7 && y < iy + 14;
                const base = isGrass ? [92, 166, 66] : isDirt ? [126, 88, 56] : [112, 116, 124];
                c.put(x, y, shadeRgb(base, (rng() - 0.5) * 18 + (x < ix ? 10 : -10)), 255);
            }
        }
    }
    // Waterfall ribbon from main isle
    for (let y = 115; y < 236; y++) {
        for (let x = 142; x < 152; x++) {
            const foam = (y + x) % 7 === 0 ? 32 : 0;
            c.put(x, y, [62 + foam, 148 + foam, 232], 235);
        }
    }
    c.boxOutline(0, 0, 256, 256, [34, 40, 52], 255);
    return c.toPNG();
}

function drawBackupChanges(highlighted) {
    const c = makeCanvas(17, 10);
    const border = highlighted ? [246, 208, 92] : [64, 70, 82];
    const fill = highlighted ? [68, 58, 36] : [38, 42, 50];
    const lineCol = highlighted ? [255, 242, 176] : [192, 202, 216];
    c.rect(0, 0, 17, 10, fill, 255);
    c.boxOutline(0, 0, 17, 10, border, 255);
    c.rect(3, 2, 7, 1, lineCol, 255);
    c.rect(3, 4, 11, 1, lineCol, 255);
    c.rect(3, 6, 9, 1, lineCol, 255);
    c.put(13, 2, [106, 214, 118], 255);
    c.put(13, 7, [232, 112, 96], 255);
    return c.toPNG();
}

function drawRealmsCard(theme, rng) {
    const c = makeCanvas(130, 64);
    const palettes = {
        adventure: {skyTop: [42, 26, 68], skyBot: [118, 58, 96], ground: [58, 46, 62], accent: [236, 168, 64]},
        experience: {skyTop: [16, 24, 58], skyBot: [46, 82, 138], ground: [36, 52, 68], accent: [124, 232, 198]},
        inspiration: {skyTop: [68, 116, 186], skyBot: [198, 216, 238], ground: [86, 128, 72], accent: [216, 208, 192]},
        new_world: {skyTop: [84, 148, 224], skyBot: [238, 196, 128], ground: [88, 154, 62], accent: [252, 220, 112]},
        survival_spawn: {skyTop: [58, 112, 178], skyBot: [158, 202, 232], ground: [76, 136, 58], accent: [164, 112, 64]},
        upload: {skyTop: [28, 44, 78], skyBot: [64, 114, 176], ground: [44, 62, 86], accent: [116, 224, 248]}
    };
    const pal = palettes[theme];
    for (let y = 0; y < 44; y++) {
        const col = mixRgb(pal.skyTop, pal.skyBot, y / 43);
        for (let x = 0; x < 130; x++) c.put(x, y, col, 255);
    }
    for (let y = 44; y < 64; y++) {
        for (let x = 0; x < 130; x++) {
            c.put(x, y, shadeRgb(pal.ground, (rng() - 0.5) * 16 - (y - 44)), 255);
        }
    }
    // Theme focal silhouette
    if (theme === 'adventure') {
        c.rect(52, 18, 26, 26, [34, 28, 44], 255);
        c.rect(58, 24, 14, 20, pal.accent, 255);
    } else if (theme === 'experience') {
        for (let i = 0; i < 24; i++) c.put(8 + (i * 19) % 114, 6 + (i * 11) % 28, [244, 248, 255], 255);
        c.disc(65, 30, 10, pal.accent, 255);
    } else if (theme === 'inspiration') {
        c.rect(48, 16, 10, 28, pal.accent, 255);
        c.rect(60, 10, 14, 34, shadeRgb(pal.accent, -16), 255);
        c.rect(76, 20, 10, 24, pal.accent, 255);
    } else if (theme === 'new_world') {
        c.disc(65, 36, 11, pal.accent, 255);
        c.rect(22, 34, 16, 10, [64, 118, 48], 255);
        c.rect(92, 32, 18, 12, [64, 118, 48], 255);
    } else if (theme === 'survival_spawn') {
        c.rect(50, 28, 30, 16, pal.accent, 255);
        c.rect(46, 24, 38, 5, [118, 62, 42], 255);
        c.rect(62, 34, 6, 10, [78, 48, 28], 255);
    } else if (theme === 'upload') {
        c.rect(61, 20, 8, 20, pal.accent, 255);
        for (let dy = 0; dy < 9; dy++) c.rect(65 - dy, 12 + dy, dy * 2 + 1, 1, pal.accent, 255);
    }
    c.boxOutline(0, 0, 130, 64, [24, 28, 38], 255);
    return c.toPNG();
}

function drawEnchantedGlint() {
    const c = makeCanvas(64, 64);
    for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
            const wave1 = Math.sin(((x + y * 2) / 64) * Math.PI * 4);
            const wave2 = Math.cos(((x * 2 - y) / 64) * Math.PI * 2);
            const v = Math.max(0, wave1 * 0.65 + wave2 * 0.35);
            const r = clamp(54 + v * 176);
            const g = clamp(24 + v * 108);
            const b = clamp(88 + v * 167);
            c.put(x, y, [r, g, b], 255);
        }
    }
    return c.toPNG();
}

function drawNauseaOverlay() {
    const c = makeCanvas(64, 64);
    for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
            const dx = x - 31.5, dy = y - 31.5;
            const dist = Math.hypot(dx, dy);
            const angle = Math.atan2(dy, dx);
            const swirl = 0.5 + 0.5 * Math.sin(dist * 0.45 + angle * 3);
            c.put(x, y, [clamp(36 + swirl * 110), clamp(68 + swirl * 145), clamp(42 + swirl * 88)], 255);
        }
    }
    return c.toPNG();
}

function drawUnknownServer() {
    const c = makeCanvas(64, 64);
    c.fill([34, 38, 46], 255);
    c.boxOutline(2, 2, 60, 60, [84, 92, 108], 255);
    c.rect(24, 14, 16, 4, [212, 182, 102], 255);
    c.rect(36, 18, 4, 10, [212, 182, 102], 255);
    c.rect(28, 28, 12, 4, [212, 182, 102], 255);
    c.rect(28, 32, 4, 8, [212, 182, 102], 255);
    c.rect(28, 44, 4, 5, [212, 182, 102], 255);
    return c.toPNG();
}

function drawMiscWhite() {
    const c = makeCanvas(16, 16);
    c.fill([255, 255, 255], 255);
    return c.toPNG();
}

function drawLlamaSpit(rng) {
    const c = makeCanvas(64, 32);
    // Frothy saliva UV cluster in top-left 16x16 cuboid region
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 32; x++) {
            const v = clamp(224 + (rng() - 0.5) * 34);
            c.put(x, y, [clamp(v - 10), v, clamp(v + 6)], 235);
        }
    }
    return c.toPNG();
}

function drawPhantomEyes() {
    const c = makeCanvas(64, 64);
    // Emissive green phantom eye pixels on head front UV (transparent elsewhere)
    c.rect(6, 10, 2, 1, [120, 255, 138], 255);
    c.rect(11, 10, 2, 1, [120, 255, 138], 255);
    c.put(7, 10, [224, 255, 228], 255);
    c.put(11, 10, [224, 255, 228], 255);
    return c.toPNG();
}

function drawEnvironmentClouds(rng) {
    const c = makeCanvas(256, 256);
    // Cellular cloud mask (quantized 4x4 macro-cells for crisp blocky cloud strata)
    for (let cy = 0; cy < 64; cy++) {
        for (let cx = 0; cx < 64; cx++) {
            const n = Math.sin(cx * 0.28) * Math.cos(cy * 0.24) + Math.sin((cx + cy) * 0.17) * 0.55 + (rng() - 0.5) * 0.35;
            if (n > 0.18) {
                c.rect(cx * 4, cy * 4, 4, 4, [255, 255, 255], 255);
            }
        }
    }
    return c.toPNG();
}

function drawBayerDither() {
    const bayer4 = [
        [0, 8, 2, 10],
        [12, 4, 14, 6],
        [3, 11, 1, 9],
        [15, 7, 13, 5]
    ];
    const c = makeCanvas(16, 16);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const v = Math.round((bayer4[y % 4][x % 4] / 15) * 255);
            c.put(x, y, [v, v, v], 255);
        }
    }
    return c.toPNG();
}

// ---------- 2. Block & Fluid Diffuse Tiles + LabPBR (23 x 3 = 69 files) ----------

function drawShulkerBoxTile(baseRgb, rng) {
    const c = makeCanvas(16, 16);
    c.fill(baseRgb, 255);
    c.jitter(rng, 8);
    c.boxOutline(0, 0, 16, 16, shadeRgb(baseRgb, -28), 255);
    c.boxOutline(1, 1, 14, 14, shadeRgb(baseRgb, 18), 255);
    // Crenellated shell lid seam across middle
    for (let x = 1; x < 15; x++) {
        const seamY = (x % 4 < 2) ? 8 : 9;
        c.put(x, seamY, shadeRgb(baseRgb, -42), 255);
        c.put(x, seamY - 1, shadeRgb(baseRgb, 22), 255);
    }
    return c.toPNG();
}

function drawWaterTile(flowing, rng) {
    const c = makeCanvas(16, 16);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const phase = flowing ? (y * 0.8 + Math.sin(x * 0.9) * 1.4) : (Math.sin(x * 0.8) + Math.cos(y * 0.8));
            const caustic = Math.sin(phase) * 18 + (rng() - 0.5) * 10;
            c.put(x, y, [clamp(42 + caustic * 0.7), clamp(114 + caustic), clamp(208 + caustic)], 186);
        }
    }
    return c.toPNG();
}

function drawLavaTile(flowing, rng) {
    const c = makeCanvas(16, 16);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const wave = flowing ? Math.sin(x * 0.7 + y * 1.1) : (Math.sin(x * 0.65) * Math.cos(y * 0.65));
            const heat = 0.5 + 0.5 * wave + (rng() - 0.5) * 0.22;
            const rgb = heat > 0.68
                ? [252, 214, 78]
                : heat > 0.36
                    ? [236, 118, 28]
                    : [148, 42, 16];
            c.put(x, y, rgb, 255);
        }
    }
    return c.toPNG();
}

function drawItemFrameBacking(glowing, rng) {
    const c = makeCanvas(16, 16);
    const leather = glowing ? [72, 152, 138] : [132, 82, 48];
    c.fill(leather, 255);
    c.jitter(rng, 10);
    // Birch wood outer frame border
    c.boxOutline(0, 0, 16, 16, [152, 128, 86], 255);
    c.boxOutline(1, 1, 14, 14, [198, 174, 124], 255);
    if (glowing) {
        for (const [gx, gy] of [[4, 4], [11, 5], [6, 10], [10, 11], [8, 7]]) {
            c.put(gx, gy, [176, 248, 226], 255);
        }
    }
    return c.toPNG();
}

// ---------- 3. Paletted Trim Overlays & Brush/Light Sprites ----------

const TRIM_PALETTES = Object.freeze([
    'quartz', 'iron', 'iron_darker', 'netherite', 'netherite_darker',
    'redstone', 'copper', 'gold', 'gold_darker', 'emerald',
    'diamond', 'diamond_darker', 'lapis', 'amethyst'
]);

function bakePalettedTrim(maskPng, keyPalettePng, colorPalettePng) {
    const out = new Uint8Array(maskPng.width * maskPng.height * 4);
    const keys = [];
    for (let i = 0; i < keyPalettePng.width; i++) {
        keys.push([keyPalettePng.data[i * 4], keyPalettePng.data[i * 4 + 1], keyPalettePng.data[i * 4 + 2]]);
    }
    const cols = [];
    for (let i = 0; i < colorPalettePng.width; i++) {
        cols.push([
            colorPalettePng.data[i * 4],
            colorPalettePng.data[i * 4 + 1],
            colorPalettePng.data[i * 4 + 2],
            colorPalettePng.data[i * 4 + 3]
        ]);
    }
    for (let i = 0; i < maskPng.width * maskPng.height; i++) {
        const o = i * 4;
        const a = maskPng.data[o + 3];
        if (a === 0) continue;
        const r = maskPng.data[o], g = maskPng.data[o + 1], b = maskPng.data[o + 2];
        let bestIdx = 0, bestDist = Infinity;
        for (let k = 0; k < keys.length; k++) {
            const dr = r - keys[k][0], dg = g - keys[k][1], db = b - keys[k][2];
            const dist = dr * dr + dg * dg + db * db;
            if (dist < bestDist) {
                bestDist = dist;
                bestIdx = k;
            }
        }
        const mapped = cols[Math.min(bestIdx, cols.length - 1)];
        out[o] = mapped[0];
        out[o + 1] = mapped[1];
        out[o + 2] = mapped[2];
        out[o + 3] = clamp((a * mapped[3]) / 255);
    }
    return encodePNG(maskPng.width, maskPng.height, out);
}

function drawBrushBrushing(stage) {
    const c = makeCanvas(16, 16);
    const shift = stage - 1; // -1, 0, +1 bristle sweep deflection
    // Wooden handle
    c.line(3, 13, 8, 8, [138, 92, 52], 255);
    c.line(4, 13, 9, 8, [172, 118, 68], 255);
    // Copper ferrule collar
    c.line(8, 7, 10, 9, [198, 114, 72], 255);
    c.put(9, 7, [232, 152, 104], 255);
    // Sweeping feather bristles deflected by stage
    for (let b = 0; b < 4; b++) {
        c.line(9 + (b >> 1), 7 + (b & 1), 12 + shift, 2 + b, [236, 228, 206], 255);
    }
    return c.toPNG();
}

function drawLightLevelSprite(level) {
    const c = makeCanvas(16, 16);
    const intensity = level / 15;
    const coreRgb = mixRgb([96, 88, 72], [255, 236, 126], intensity);
    const haloRgb = mixRgb([64, 60, 52], [252, 192, 58], intensity);
    if (level > 0) {
        c.disc(7.5, 6.5, 3.2 + intensity * 2.4, haloRgb, clamp(70 + intensity * 120));
    }
    c.disc(7.5, 6.5, 3.2, coreRgb, 255);
    c.boxOutline(6, 10, 4, 3, [142, 148, 158], 255);
    // Crisp level digits at bottom-right
    const label = String(level);
    let dx = label.length === 2 ? 8 : 11;
    for (const ch of label) {
        const glyph = DIGIT_3X5[Number(ch)];
        for (let gy = 0; gy < 5; gy++) {
            for (let gx = 0; gx < 3; gx++) {
                if ((glyph[gy] >> (2 - gx)) & 1) {
                    c.put(dx + gx, 11 + gy, [255, 250, 220], 255);
                }
            }
        }
        dx += 4;
    }
    return c.toPNG();
}

export function buildCoreRuntimeTextures({outDir = loadConfig().outDir, overwrite = false} = {}) {
    const planned = new Map();
    const put = (target, bytes, recipe) => planned.set(target, {target, bytes, recipe});

    // 1. 22 Direct Engine Non-Block PNGs
    put('assets/minecraft/textures/gui/title/minecraft.png', drawTitleWordmark('MINECRAFT'), 'gui-title-wordmark-v1');
    put('assets/minecraft/textures/gui/title/minceraft.png', drawTitleWordmark('MINCERAFT'), 'gui-title-wordmark-easter-v1');
    put('assets/minecraft/textures/gui/title/edition.png', drawTitleEdition(), 'gui-title-edition-ribbon-v1');
    put('assets/minecraft/textures/gui/title/realms.png', drawTitleRealms(), 'gui-title-realms-emblem-v1');
    put('assets/minecraft/textures/gui/title/background/panorama_overlay.png', drawPanoramaOverlay(), 'gui-panorama-vignette-v1');
    put('assets/minecraft/textures/gui/presets/isles.png', drawPresetIsles(makeRng('gui/presets/isles')), 'gui-preset-isles-v1');
    put('assets/minecraft/textures/gui/sprites/backup/changes.png', drawBackupChanges(false), 'gui-backup-changes-v1');
    put('assets/minecraft/textures/gui/sprites/backup/changes_highlighted.png', drawBackupChanges(true), 'gui-backup-changes-hi-v1');
    for (const theme of ['adventure', 'experience', 'inspiration', 'new_world', 'survival_spawn', 'upload']) {
        put(`assets/minecraft/textures/gui/realms/${theme}.png`, drawRealmsCard(theme, makeRng(`gui/realms/${theme}`)), `gui-realms-card-${theme}-v1`);
    }
    put('assets/minecraft/textures/misc/enchanted_glint_item.png', drawEnchantedGlint(), 'misc-enchanted-glint-item-v1');
    put('assets/minecraft/textures/misc/nausea.png', drawNauseaOverlay(), 'misc-nausea-swirl-v1');
    put('assets/minecraft/textures/misc/unknown_server.png', drawUnknownServer(), 'misc-unknown-server-crest-v1');
    put('assets/minecraft/textures/misc/white.png', drawMiscWhite(), 'misc-solid-white-mask-v1');
    put('assets/minecraft/textures/entity/llama/spit.png', drawLlamaSpit(makeRng('entity/llama/spit')), 'entity-llama-spit-uv-v1');
    put('assets/minecraft/textures/entity/phantom_eyes.png', drawPhantomEyes(), 'entity-phantom-eyes-emissive-v1');
    put('assets/minecraft/textures/environment/clouds.png', drawEnvironmentClouds(makeRng('environment/clouds')), 'environment-clouds-strata-v1');
    put('assets/minecraft/textures/effect/dither.png', drawBayerDither(), 'effect-bayer-dither-4x4-v1');

    // 2. Shulker boxes, fluids, and item frames + LabPBR _n / _s companions
    const addBlockWithPbr = (name, diffuse, recipe, pbrOpts) => {
        const base = `assets/minecraft/textures/block/${name}`;
        const pbr = makeLabPbrCompanions(diffuse, pbrOpts);
        put(`${base}.png`, diffuse, recipe);
        put(`${base}_n.png`, pbr.normal, `${recipe}-labpbr-n`);
        put(`${base}_s.png`, pbr.specular, `${recipe}-labpbr-s`);
    };

    addBlockWithPbr('shulker_box', drawShulkerBoxTile([148, 104, 148], makeRng('block/shulker_box')), 'shulker-shell-purpur-v1', {roughness: 0.48, f0: 12, porosity: 24});
    for (const [dye, rgb] of Object.entries(DYE_PALETTE)) {
        addBlockWithPbr(`${dye}_shulker_box`, drawShulkerBoxTile(rgb, makeRng(`block/${dye}_shulker_box`)), `shulker-shell-${dye}-v1`, {roughness: 0.48, f0: 12, porosity: 24});
    }
    addBlockWithPbr('water_still', drawWaterTile(false, makeRng('block/water_still')), 'fluid-water-still-v1', {roughness: 0.06, f0: 6, porosity: 0, bumpStrength: 1.1});
    addBlockWithPbr('water_flow', drawWaterTile(true, makeRng('block/water_flow')), 'fluid-water-flow-v1', {roughness: 0.08, f0: 6, porosity: 0, bumpStrength: 1.3});
    addBlockWithPbr('lava_still', drawLavaTile(false, makeRng('block/lava_still')), 'fluid-lava-still-v1', {roughness: 0.35, f0: 14, porosity: 10, emissive: 230});
    addBlockWithPbr('lava_flow', drawLavaTile(true, makeRng('block/lava_flow')), 'fluid-lava-flow-v1', {roughness: 0.32, f0: 14, porosity: 10, emissive: 240});
    addBlockWithPbr('item_frame', drawItemFrameBacking(false, makeRng('block/item_frame')), 'frame-backing-leather-v1', {roughness: 0.68, f0: 8, porosity: 64});
    addBlockWithPbr('glow_item_frame', drawItemFrameBacking(true, makeRng('block/glow_item_frame')), 'frame-backing-glow-v1', {roughness: 0.46, f0: 10, porosity: 32, emissive: 196});

    // 3. 56 Paletted Armor Trim Overlays (4 slots x 14 palettes)
    const keyPath = containedPath(outDir, 'assets/minecraft/textures/trims/color_palettes/trim_palette.png');
    if (existsSync(keyPath)) {
        const keyPng = decodePNG(readFileSync(keyPath));
        for (const slot of ['helmet', 'chestplate', 'leggings', 'boots']) {
            const maskPath = containedPath(outDir, `assets/minecraft/textures/trims/items/${slot}_trim.png`);
            if (!existsSync(maskPath)) continue;
            const maskPng = decodePNG(readFileSync(maskPath));
            for (const pal of TRIM_PALETTES) {
                const palPath = containedPath(outDir, `assets/minecraft/textures/trims/color_palettes/${pal}.png`);
                if (!existsSync(palPath)) continue;
                const palPng = decodePNG(readFileSync(palPath));
                const baked = bakePalettedTrim(maskPng, keyPng, palPng);
                put(`assets/minecraft/textures/trims/items/${slot}_trim_${pal}.png`, baked, `paletted-trim-${slot}-${pal}-v1`);
            }
        }
    }

    // 4. Brush sweeping stages + 16 light-level bulb icons
    for (let s = 0; s < 3; s++) {
        put(`assets/minecraft/textures/item/brush_brushing_${s}.png`, drawBrushBrushing(s), `stateful-brush-brushing-${s}-v1`);
    }
    for (let lvl = 0; lvl <= 15; lvl++) {
        const nn = String(lvl).padStart(2, '0');
        put(`assets/minecraft/textures/item/light_${nn}.png`, drawLightLevelSprite(lvl), `level-light-bulb-${nn}-v1`);
    }

    const producersPath = join(outDir, '.producers.json');
    const producers = existsSync(producersPath) ? JSON.parse(readFileSync(producersPath, 'utf8')) : {};
    let created = 0, updated = 0, preserved = 0;

    for (const item of planned.values()) {
        const dest = containedPath(outDir, item.target);
        if (existsSync(dest) && !overwrite) {
            preserved++;
            continue;
        }
        const existed = existsSync(dest);
        mkdirSync(dirname(dest), {recursive: true});
        writeFileSync(dest, item.bytes);
        producers[item.target] = {producer: PRODUCER, recipe: item.recipe};
        if (existed) updated++;
        else created++;
    }
    writeFileSync(producersPath, JSON.stringify(producers) + '\n');

    const receiptPath = join(repoRoot, 'work/wave-6-20261226/result-core-runtime-textures.json');
    mkdirSync(dirname(receiptPath), {recursive: true});
    writeFileSync(receiptPath, JSON.stringify({
        schema: 1,
        producer: PRODUCER,
        planned: planned.size,
        created,
        updated,
        preserved,
        sampleHashes: [...planned.values()].slice(0, 8).map(x => ({target: x.target, sha256: sha256(x.bytes)}))
    }, null, 2) + '\n');

    return {schema: 1, producer: PRODUCER, planned: planned.size, created, updated, preserved, receiptPath};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const overwrite = process.argv.includes('--overwrite');
    console.log(JSON.stringify(buildCoreRuntimeTextures({overwrite}), null, 2));
}
