// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Wave 7 Core Parity Raster Producer:
// - Closes all 331 remaining vanilla 1.20.4 textures/block/*.png targets (reaching 990/990 = 100%)
//   with material-classified 16x16 procedural pixel art + 662 synced LabPBR 1.3 _n.png / _s.png maps
// - Emits all 78 remaining high-granularity dial frames (clock_16..63, compass_17..31, recovery_compass_17..31)
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {decodePNG, encodePNG} from './png.mjs';
import {DYE_PALETTE, makeCanvas, makeRng, mixRgb, shadeRgb} from './pixel-canvas.mjs';
import {loadConfig, repoRoot} from '../../scripts/config.mjs';
import {containedPath, sha256} from '../../scripts/asset-files.mjs';

export const PRODUCER = 'core-parity-textures';

const clamp = (v, lo = 0, hi = 255) => Math.max(lo, Math.min(hi, Math.round(v)));

const WOOD_TONES = Object.freeze({
    oak: [164, 132, 82],
    spruce: [112, 82, 48],
    birch: [204, 188, 134],
    jungle: [164, 118, 82],
    acacia: [172, 94, 52],
    dark_oak: [72, 48, 24],
    mangrove: [118, 54, 46],
    bamboo: [196, 176, 82],
    cherry: [224, 176, 170],
    crimson: [108, 48, 72],
    warped: [44, 112, 106]
});

const COPPER_TIERS = Object.freeze({
    copper: [188, 104, 74],
    exposed_copper: [162, 124, 104],
    weathered_copper: [106, 152, 114],
    oxidized_copper: [82, 166, 136]
});

function makeLabPbr(diffuseBytes, {roughness = 0.58, f0 = 10, porosity = 48, emissive = 0, metalCode = null} = {}) {
    const img = decodePNG(diffuseBytes);
    const {width: w, height: h, data} = img;
    const lum = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
        const o = i * 4;
        lum[i] = data[o + 3] === 0 ? 0 : (data[o] * 0.299 + data[o + 1] * 0.587 + data[o + 2] * 0.114) / 255;
    }
    const nData = new Uint8Array(w * h * 4);
    const sData = new Uint8Array(w * h * 4);
    const smoothness = clamp((1 - roughness) * 255, 1, 254);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const idx = y * w + x;
            const o = idx * 4;
            if (data[o + 3] === 0) {
                nData[o] = 128;
                nData[o + 1] = 128;
                nData[o + 2] = 255;
                nData[o + 3] = 128;
                sData[o] = 1;
                sData[o + 1] = 4;
                sData[o + 2] = 0;
                sData[o + 3] = 255;
                continue;
            }
            const l = lum[y * w + ((x - 1 + w) % w)];
            const r = lum[y * w + ((x + 1) % w)];
            const u = lum[((y - 1 + h) % h) * w + x];
            const d = lum[((y + 1) % h) * w + x];
            const dx = (l - r) * 1.5, dy = (u - d) * 1.5, dz = 1.0;
            const inv = 1 / Math.hypot(dx, dy, dz);
            nData[o] = clamp((dx * inv * 0.5 + 0.5) * 255);
            nData[o + 1] = clamp((dy * inv * 0.5 + 0.5) * 255);
            nData[o + 2] = clamp(210 + (lum[idx] - 0.5) * 70, 128, 255);
            nData[o + 3] = clamp(128 + (lum[idx] - 0.5) * 170, 1, 255);

            const isEmissive = emissive > 0 && lum[idx] > 0.35;
            const gVal = isEmissive ? clamp(f0, 0, 229) : (metalCode ?? clamp(f0, 0, 229));
            sData[o] = clamp(smoothness + (lum[idx] - 0.5) * 20, 1, 254);
            sData[o + 1] = gVal;
            sData[o + 2] = gVal >= 230 ? 0 : clamp(porosity, 0, 255);
            sData[o + 3] = isEmissive ? clamp(emissive * (0.55 + lum[idx] * 0.5), 1, 254) : 255;
        }
    }
    return {normal: encodePNG(w, h, nData), specular: encodePNG(w, h, sData)};
}

function resolveColorPrefix(name) {
    for (const dye of Object.keys(DYE_PALETTE).sort((a, b) => b.length - a.length)) {
        if (name.startsWith(`${dye}_`)) return {dye, rgb: DYE_PALETTE[dye], rest: name.slice(dye.length + 1)};
    }
    return null;
}

// ---------- Material-Aware 16x16 Block Texture Synthesis ----------

export function paintBlockTexture(name, rng) {
    const c = makeCanvas(16, 16);

    // 1. Doors & Trapdoors
    const doorMatch = name.match(/^(.+)_door_(top|bottom)$/);
    if (doorMatch) {
        const [, mat, half] = doorMatch;
        const base = mat === 'iron' ? [196, 200, 206] : (COPPER_TIERS[mat] || WOOD_TONES[mat] || [154, 118, 76]);
        const isMetal = mat === 'iron' || Boolean(COPPER_TIERS[mat]);
        c.fill(base, 255);
        c.jitter(rng, 7);
        c.boxOutline(0, 0, 16, 16, shadeRgb(base, -32), 255);
        c.boxOutline(1, 1, 14, 14, shadeRgb(base, 16), 255);
        if (half === 'top' && !['spruce', 'dark_oak', 'crimson', 'warped'].includes(mat)) {
            // Cutout upper window grille
            for (const [wx, wy, ww, wh] of [[3, 3, 4, 4], [9, 3, 4, 4], [3, 9, 4, 4], [9, 9, 4, 4]]) {
                c.rect(wx, wy, ww, wh, [0, 0, 0], 0);
            }
        } else {
            // Recessed stiles & panels
            c.boxOutline(3, 3, 10, 10, shadeRgb(base, -24), 255);
            c.rect(4, 4, 8, 8, shadeRgb(base, -10), 255);
        }
        // Latch / handle
        c.rect(12, half === 'top' ? 13 : 1, 2, 2, isMetal ? [92, 96, 104] : [188, 176, 132], 255);
        return {
            png: c.toPNG(),
            pbr: {roughness: isMetal ? 0.34 : 0.62, metalCode: mat === 'iron' ? 230 : (mat === 'copper' ? 231 : null), f0: 10}
        };
    }

    const trapMatch = name.match(/^(.+)_trapdoor$/);
    if (trapMatch) {
        const mat = trapMatch[1];
        const base = WOOD_TONES[mat] || [154, 118, 76];
        c.fill(base, 255);
        c.jitter(rng, 7);
        c.boxOutline(0, 0, 16, 16, shadeRgb(base, -32), 255);
        c.boxOutline(1, 1, 14, 14, shadeRgb(base, 16), 255);
        if (!['spruce', 'dark_oak'].includes(mat)) {
            for (const [wx, wy] of [[3, 3], [9, 3], [3, 9], [9, 9]]) c.rect(wx, wy, 4, 4, [0, 0, 0], 0);
        } else {
            for (let y = 3; y <= 12; y += 3) c.rect(2, y, 12, 1, shadeRgb(base, -26), 255);
        }
        return {png: c.toPNG(), pbr: {roughness: 0.62, f0: 10}};
    }

    // 2. Lit candles & Stained glass pane tops
    if (name === 'candle_lit' || name.endsWith('_candle_lit')) {
        const pref = resolveColorPrefix(name);
        const wax = pref ? pref.rgb : [232, 214, 176];
        c.rect(5, 6, 6, 10, wax, 255);
        c.rect(5, 6, 2, 10, shadeRgb(wax, 20), 255);
        c.rect(9, 6, 2, 10, shadeRgb(wax, -22), 255);
        c.rect(7, 4, 2, 2, [44, 36, 32], 255);
        c.rect(7, 1, 2, 3, [255, 224, 104], 255);
        c.put(7, 2, [255, 252, 224], 255);
        return {png: c.toPNG(), pbr: {roughness: 0.45, emissive: 220}};
    }

    if (name.endsWith('_stained_glass_pane_top')) {
        const pref = resolveColorPrefix(name);
        const glass = pref ? pref.rgb : [200, 224, 238];
        c.rect(7, 0, 2, 16, shadeRgb(glass, 24), 196);
        for (let y = 0; y < 16; y += 4) c.rect(7, y, 2, 1, shadeRgb(glass, 52), 235);
        return {png: c.toPNG(), pbr: {roughness: 0.08, f0: 8, porosity: 0}};
    }

    // 3. Copper bulbs, Crafters & Trial spawners
    const bulbMatch = name.match(/^(?:(exposed|weathered|oxidized)_)?copper_bulb_(lit|powered|lit_powered)$/);
    if (bulbMatch) {
        const tierKey = bulbMatch[1] ? `${bulbMatch[1]}_copper` : 'copper';
        const state = bulbMatch[2];
        const frame = COPPER_TIERS[tierKey];
        const isLit = state.includes('lit');
        const isPow = state.includes('powered');
        c.fill(shadeRgb(frame, -22), 255);
        c.boxOutline(0, 0, 16, 16, shadeRgb(frame, -44), 255);
        c.boxOutline(1, 1, 14, 14, shadeRgb(frame, 18), 255);
        c.rect(4, 4, 8, 8, isLit ? [252, 198, 86] : [62, 46, 38], 255);
        if (isLit) c.rect(6, 6, 4, 4, [255, 244, 184], 255);
        // Cross grate bars
        c.rect(7, 2, 2, 12, frame, 255);
        c.rect(2, 7, 12, 2, frame, 255);
        if (isPow) c.rect(7, 7, 2, 2, [238, 48, 38], 255);
        return {png: c.toPNG(), pbr: {roughness: 0.36, metalCode: tierKey === 'copper' ? 231 : null, emissive: isLit ? 232 : (isPow ? 160 : 0)}};
    }

    if (name.startsWith('crafter_')) {
        c.fill([108, 112, 120], 255);
        c.jitter(rng, 7);
        c.boxOutline(0, 0, 16, 16, [58, 62, 68], 255);
        c.boxOutline(2, 2, 12, 12, [148, 124, 78], 255);
        const active = name.includes('crafting') || name.includes('triggered');
        c.rect(5, 5, 6, 6, active ? [232, 86, 54] : [68, 52, 44], 255);
        if (name.includes('crafting')) c.rect(7, 7, 2, 2, [255, 224, 124], 255);
        return {png: c.toPNG(), pbr: {roughness: 0.4, metalCode: 230, emissive: active ? 190 : 0}};
    }

    if (name.startsWith('trial_spawner_')) {
        const active = name.includes('active') || name.includes('ejecting');
        const glow = name.includes('ejecting') ? [255, 212, 92] : (active ? [246, 128, 46] : [52, 88, 96]);
        c.fill([38, 46, 54], 255);
        c.boxOutline(0, 0, 16, 16, [24, 30, 36], 255);
        c.boxOutline(1, 1, 14, 14, [88, 118, 116], 255);
        c.rect(4, 4, 8, 8, glow, 255);
        for (let x = 4; x <= 12; x += 4) c.rect(x, 2, 1, 12, [64, 78, 84], 255);
        return {png: c.toPNG(), pbr: {roughness: 0.42, emissive: active ? 220 : 0}};
    }

    // 4. Sculk, Calibrated Sculk & Reinforced Deepslate
    if (name.includes('sculk') || name.startsWith('reinforced_deepslate')) {
        c.fill([14, 30, 38], 255);
        c.jitter(rng, 8);
        for (let i = 0; i < 14; i++) {
            c.put(Math.floor(rng() * 16), Math.floor(rng() * 16), [42, 198, 206], 255);
        }
        if (name.includes('amethyst') || name.startsWith('calibrated_')) {
            c.rect(6, 3, 4, 10, [166, 108, 216], 255);
            c.rect(7, 4, 2, 8, [218, 178, 248], 255);
        }
        if (name.includes('shrieker') || name.startsWith('reinforced_deepslate')) {
            c.boxOutline(0, 0, 16, 16, [206, 202, 182], 255);
            c.boxOutline(2, 2, 12, 12, [148, 144, 126], 255);
        }
        if (name.includes('tendril')) {
            c.fill([0, 0, 0], 0);
            const col = name.includes('active') ? [72, 242, 246] : [26, 98, 112];
            for (const x of [3, 7, 11]) c.line(x, 15, x + 1, 4, col, 255);
        }
        return {png: c.toPNG(), pbr: {roughness: 0.5, emissive: 196}};
    }

    // 5. Fire, Soul Fire, Campfire & Magma
    if (name.includes('fire') || name === 'magma' || name.startsWith('campfire')) {
        const isSoul = name.includes('soul');
        if (name === 'magma') {
            c.fill([72, 28, 24], 255);
            c.jitter(rng, 10);
            for (const [x0, y0, x1, y1] of [[1, 3, 14, 6], [3, 12, 13, 9], [7, 1, 9, 14]]) {
                c.line(x0, y0, x1, y1, [246, 142, 34], 255);
            }
            c.put(8, 6, [255, 228, 112], 255);
            return {png: c.toPNG(), pbr: {roughness: 0.64, emissive: 224}};
        }
        if (name.includes('log')) {
            c.fill([92, 66, 42], 255);
            c.jitter(rng, 10);
            if (name.includes('lit')) {
                const ember = isSoul ? [78, 228, 236] : [248, 146, 42];
                for (let x = 2; x < 14; x += 2) c.rect(x, 6, 2, 4, ember, 255);
            }
            return {png: c.toPNG(), pbr: {roughness: 0.7, emissive: name.includes('lit') ? 210 : 0}};
        }
        // Cutout flame tongues
        const outer = isSoul ? [36, 162, 184] : [228, 96, 24];
        const mid = isSoul ? [86, 228, 238] : [252, 176, 46];
        const core = isSoul ? [204, 252, 255] : [255, 244, 166];
        for (let x = 1; x < 15; x++) {
            const h = 6 + Math.round((Math.sin(x * 1.3) * 0.5 + 0.5) * 8);
            for (let y = 15; y >= 16 - h; y--) {
                const t = (15 - y) / Math.max(1, h);
                c.put(x, y, t < 0.35 ? core : t < 0.7 ? mid : outer, 255);
            }
        }
        return {png: c.toPNG(), pbr: {roughness: 0.3, emissive: 245}};
    }

    // 6. Sniffer & Turtle Eggs
    if (name.startsWith('sniffer_egg_') || name.startsWith('turtle_egg_')) {
        const isTurtle = name.startsWith('turtle_egg_');
        const cracks = name.includes('very_cracked') ? 5 : name.includes('slightly_cracked') ? 2 : 0;
        const shell = isTurtle ? [226, 224, 198] : [148, 54, 48];
        c.fill(shell, 255);
        c.jitter(rng, 9);
        if (!isTurtle) {
            if (name.endsWith('_top')) {
                // The top is the moss cap of the shell. Keep its full opaque
                // coverage, but use restrained clustered value shifts so the
                // cap reads as organic moss instead of a single flat swatch.
                const moss = [86, 134, 62];
                for (let y = 0; y < 16; y++) {
                    for (let x = 0; x < 16; x++) {
                        const broad = Math.sin((x + 2 * y) * Math.PI / 8) * 4
                            + Math.cos((2 * x - y) * Math.PI / 8) * 3;
                        c.put(x, y, shadeRgb(moss, broad + (rng() - 0.5) * 10), 255);
                    }
                }
                c.disc(4, 4, 2.4, [72, 120, 54], 255);
                c.disc(11, 9, 2.8, [98, 146, 68], 255);
                c.disc(6, 13, 1.8, [76, 124, 56], 255);
                for (const [x, y] of [[3, 4], [10, 8], [12, 10], [6, 12]]) {
                    c.put(x, y, [112, 158, 76], 255);
                }
            } else {
                c.rect(0, 0, 16, 5, [86, 134, 62], 255);
            }
        } else {
            for (const [sx, sy] of [[4, 6], [11, 9], [7, 12]]) c.rect(sx, sy, 2, 2, [74, 152, 132], 255);
        }
        for (let k = 0; k < cracks; k++) {
            const cx = 3 + k * 2;
            c.line(cx, 3, cx + 2, 12, [36, 26, 24], 255);
        }
        return {png: c.toPNG(), pbr: {roughness: 0.6}};
    }

    // 7. Pointed Dripstone Cutouts
    if (name.startsWith('pointed_dripstone_')) {
        const isUp = name.includes('_up_');
        const halfW = name.includes('_base') ? 6 : name.includes('_frustum') ? 5 : name.includes('_middle') ? 4 : 2;
        for (let y = 0; y < 16; y++) {
            const prog = isUp ? (15 - y) / 15 : y / 15;
            const w = Math.max(1, Math.round(halfW * (name.includes('tip') ? (1 - prog * 0.6) : 1)));
            for (let x = 8 - w; x < 8 + w; x++) {
                c.put(x, y, shadeRgb([152, 124, 108], (rng() - 0.5) * 18 + (x < 8 ? 10 : -10)), 255);
            }
        }
        return {png: c.toPNG(), pbr: {roughness: 0.66}};
    }

    // 8. Grayscale Tint Masks (grass_block_side_overlay, redstone_dust_*)
    if (name === 'grass_block_side_overlay') {
        for (let x = 0; x < 16; x++) {
            const drop = 3 + Math.floor(rng() * 5);
            for (let y = 0; y < drop; y++) {
                const v = clamp(202 + (rng() - 0.5) * 28);
                c.put(x, y, [v, v, v], 255);
            }
        }
        return {png: c.toPNG(), pbr: {roughness: 0.74}};
    }

    if (name.startsWith('redstone_dust_')) {
        if (name.endsWith('_overlay')) {
            // Untinted overlay intentionally empty/subtle highlight
            c.put(7, 7, [255, 255, 255], 32);
            return {png: c.toPNG(), pbr: {roughness: 0.6}};
        }
        if (name.endsWith('_dot')) {
            c.disc(7.5, 7.5, 3.2, [224, 224, 224], 255);
        } else if (name.endsWith('line0')) {
            c.rect(6, 0, 4, 16, [222, 222, 222], 255);
        } else {
            c.rect(0, 6, 16, 4, [222, 222, 222], 255);
        }
        return {png: c.toPNG(), pbr: {roughness: 0.55}};
    }

    // 9. Command, Structure, Jigsaw & Debug Blocks
    if (name.includes('command_block') || name.startsWith('structure_block') || name.startsWith('jigsaw') || name.startsWith('debug')) {
        const base = name.startsWith('chain_')
            ? [108, 168, 146]
            : name.startsWith('repeating_')
                ? [118, 92, 176]
                : name.includes('command_block')
                    ? [188, 126, 86]
                    : name.startsWith('debug')
                        ? [164, 72, 176]
                        : [78, 68, 82];
        c.fill(base, 255);
        c.jitter(rng, 8);
        c.boxOutline(0, 0, 16, 16, shadeRgb(base, -36), 255);
        c.boxOutline(2, 2, 12, 12, [168, 172, 180], 255);
        c.rect(5, 5, 6, 6, [44, 48, 56], 255);
        for (const [px, py, col] of [[6, 6, [244, 96, 82]], [9, 6, [98, 228, 146]], [6, 9, [104, 198, 248]], [9, 9, [248, 214, 92]]]) {
            c.put(px, py, col, 255);
        }
        return {png: c.toPNG(), pbr: {roughness: 0.44, emissive: 165}};
    }

    // 10. Cutout Flora, Bamboo, Crops, Roots & Vines
    if (/(azalea|bamboo|dripleaf|cocoa|pitcher|sweet_berry|propagule|cave_vines|roots_pot|seagrass|kelp|sunflower|spore_blossom|chorus|scaffolding)/.test(name)) {
        const isCutout = /(plant|singleleaf|leaves|stage|propagule|cave_vines|roots_pot|sunflower|scaffolding)/.test(name) && !name.includes('dried_kelp') && !name.includes('azalea_top') && !name.includes('azalea_side');
        const foliage = name.includes('crimson')
            ? [156, 42, 58]
            : name.includes('warped')
                ? [36, 148, 134]
                : name.includes('dried_kelp')
                    ? [52, 62, 44]
                    : name.includes('scaffolding')
                        ? [196, 168, 86]
                        : name.includes('chorus')
                            ? [98, 76, 108]
                            : [78, 142, 54];
        if (!isCutout) {
            c.fill(foliage, 255);
            c.jitter(rng, 12);
            if (name.includes('flowering')) {
                for (const [fx, fy] of [[3, 4], [11, 3], [7, 9], [12, 12]]) c.rect(fx, fy, 2, 2, [218, 98, 182], 255);
            }
            if (name.includes('dried_kelp')) {
                c.rect(0, 7, 16, 2, [214, 206, 178], 255);
                c.rect(7, 0, 2, 16, [214, 206, 178], 255);
            }
        } else if (name.includes('scaffolding')) {
            c.boxOutline(0, 0, 16, 16, foliage, 255);
            c.boxOutline(1, 1, 14, 14, shadeRgb(foliage, -20), 255);
            c.line(1, 1, 14, 14, foliage, 255);
            c.line(14, 1, 1, 14, foliage, 255);
        } else {
            // Organic stem + leaf clusters on crisp transparent canvas
            c.rect(7, 2, 2, 14, shadeRgb(foliage, -18), 255);
            for (const [lx, ly, lw, lh] of [[3, 4, 4, 3], [9, 5, 4, 3], [2, 9, 5, 3], [9, 10, 5, 3]]) {
                c.rect(lx, ly, lw, lh, shadeRgb(foliage, (rng() - 0.5) * 20), 255);
            }
            if (name.includes('cave_vines') && name.includes('lit')) {
                c.rect(6, 7, 3, 3, [252, 204, 88], 255);
                return {png: c.toPNG(), pbr: {roughness: 0.55, emissive: 215}};
            }
            if (name.includes('sweet_berry_bush_stage2') || name.includes('sweet_berry_bush_stage3') || name.includes('cocoa')) {
                const berry = name.includes('cocoa') ? [168, 104, 46] : [188, 34, 42];
                for (const [bx, by] of [[5, 6], [10, 8], [6, 11]]) c.rect(bx, by, 2, 2, berry, 255);
            }
        }
        return {png: c.toPNG(), pbr: {roughness: 0.72}};
    }

    // 11. Honey, Frosted Ice, Respawn Anchor, Bell & Workstations/Terrain Remainder
    if (name.startsWith('honey_block_')) {
        c.fill([238, 168, 42], 212);
        c.boxOutline(1, 1, 14, 14, [252, 198, 76], 232);
        return {png: c.toPNG(), pbr: {roughness: 0.14, f0: 10, porosity: 0}};
    }

    if (name.startsWith('frosted_ice_')) {
        const stage = Number(name.at(-1)) || 0;
        c.fill([142, 188, 242], 210);
        c.jitter(rng, 8);
        for (let i = 0; i <= stage * 2 + 1; i++) {
            c.line(2 + i * 2, 1, (5 + i * 5) % 15, 14, [226, 244, 255], 235);
        }
        return {png: c.toPNG(), pbr: {roughness: 0.12, f0: 8, porosity: 0}};
    }

    if (name.startsWith('respawn_anchor_')) {
        c.fill([30, 18, 46], 255);
        c.jitter(rng, 8);
        const charges = name.match(/side(\d)$/)?.[1];
        const lit = name === 'respawn_anchor_top' || Number(charges) > 0;
        if (name === 'respawn_anchor_top') {
            c.disc(7.5, 7.5, 4.5, [156, 74, 232], 255);
            c.disc(7.5, 7.5, 2.2, [232, 182, 255], 255);
        } else if (charges !== undefined) {
            const n = Number(charges);
            for (let i = 0; i < n; i++) c.rect(3 + i * 3, 7, 2, 4, [248, 206, 84], 255);
        }
        return {png: c.toPNG(), pbr: {roughness: 0.45, emissive: lit ? 210 : 0}};
    }

    if (name.startsWith('bell_')) {
        c.fill([236, 194, 68], 255);
        c.jitter(rng, 8);
        c.boxOutline(1, 1, 14, 14, [252, 226, 118], 255);
        return {png: c.toPNG(), pbr: {roughness: 0.22, metalCode: 232}};
    }

    // Material-classified stone / wood / metal / soil tile fallback (no generic_ prefix!)
    const isIron = /(anvil|cauldron|hopper|stonecutter_saw)/.test(name);
    const isQuartz = name.includes('quartz');
    const isSand = /(sand|sandstone)/.test(name);
    const isDarkStone = /(blackstone|deepslate|enchanting_table)/.test(name);
    const isWood = /(composter|lectern|daylight_detector|stem_top|mushroom|podzol|dirt_path|mycelium|roots)/.test(name);
    const base = isIron
        ? [132, 136, 144]
        : isQuartz
            ? [234, 228, 218]
            : isSand
                ? [214, 194, 148]
                : isDarkStone
                    ? [58, 58, 66]
                    : isWood
                        ? [134, 96, 62]
                        : [138, 136, 134];
    c.fill(base, 255);
    c.jitter(rng, 10);
    if (name.endsWith('_top') && name.includes('stem')) {
        c.boxOutline(2, 2, 12, 12, shadeRgb(base, 22), 255);
        c.boxOutline(5, 5, 6, 6, shadeRgb(base, -18), 255);
    } else if (name === 'smooth_stone_slab_side') {
        c.boxOutline(0, 0, 16, 16, shadeRgb(base, -24), 255);
        c.rect(0, 7, 16, 2, shadeRgb(base, -34), 255);
    } else if (name === 'cake_inner') {
        c.rect(0, 0, 16, 5, [244, 238, 228], 255);
        c.rect(0, 5, 16, 11, [196, 136, 74], 255);
        for (let x = 2; x < 15; x += 4) c.rect(x, 7, 2, 2, [212, 54, 58], 255);
    } else {
        c.boxOutline(0, 0, 16, 16, shadeRgb(base, -22), 255);
        c.boxOutline(2, 2, 12, 12, shadeRgb(base, 14), 255);
    }
    return {
        png: c.toPNG(),
        pbr: {roughness: isIron ? 0.34 : 0.64, metalCode: isIron ? 230 : null, f0: 10}
    };
}

// ---------- High-Granularity 64-Step Clock & 32-Step Compass Sprites ----------

function drawClockDial64(step) {
    const c = makeCanvas(16, 16);
    const angle = (step / 64) * Math.PI * 2;
    for (let y = 1; y <= 14; y++) {
        for (let x = 1; x <= 14; x++) {
            const dx = x - 7.5, dy = y - 7.5, r2 = dx * dx + dy * dy;
            if (r2 > 42) continue;
            if (r2 >= 26) {
                const hi = dx + dy < 0 ? 24 : -18;
                c.put(x, y, [218 + hi, 174 + hi, 58 + Math.max(-10, hi)], 255);
            } else {
                const isDay = Math.sin(Math.atan2(dy, dx) - angle) >= 0;
                c.put(x, y, isDay ? [96, 168, 236] : [26, 32, 64], 255);
            }
        }
    }
    c.put(7 + Math.round(Math.cos(angle) * 3), 7 + Math.round(Math.sin(angle) * 3), [252, 232, 92], 255);
    return c.toPNG();
}

function drawCompassDial32(step, recovery) {
    const c = makeCanvas(16, 16);
    const angle = (step / 32) * Math.PI * 2 - Math.PI / 2;
    const bezel = recovery ? [34, 62, 70] : [156, 164, 174];
    const face = recovery ? [14, 28, 34] : [48, 52, 60];
    const tip = recovery ? [72, 236, 238] : [236, 56, 48];
    for (let y = 1; y <= 14; y++) {
        for (let x = 1; x <= 14; x++) {
            const dx = x - 7.5, dy = y - 7.5, r2 = dx * dx + dy * dy;
            if (r2 > 42) continue;
            c.put(x, y, r2 >= 26 ? shadeRgb(bezel, dx + dy < 0 ? 20 : -16) : face, 255);
        }
    }
    c.line(7.5, 7.5, 7.5 + Math.cos(angle) * 4.2, 7.5 + Math.sin(angle) * 4.2, tip, 255);
    c.put(7, 7, [224, 228, 234], 255);
    return c.toPNG();
}

export function buildCoreParityTextures({
    outDir = loadConfig().outDir,
    shardPath = join(repoRoot, 'work/wave-7-20261226/shard-parity.json'),
    overwrite = false
} = {}) {
    const shard = JSON.parse(readFileSync(shardPath, 'utf8'));
    const planned = new Map();
    const put = (target, bytes, recipe) => planned.set(target, {target, bytes, recipe});

    // 1. All 331 missing block diffuse textures + 662 LabPBR _n / _s companions
    for (const name of shard.missingBlockTextures) {
        const {png, pbr} = paintBlockTexture(name, makeRng(`block/${name}`));
        const pbrMaps = makeLabPbr(png, pbr);
        const recipe = name === 'sniffer_egg_not_cracked_top'
            ? 'parity-block-sniffer-egg-not-cracked-top-v2'
            : `parity-block-${name.replace(/[^a-z0-9]+/g, '-')}-v1`;
        put(`assets/minecraft/textures/block/${name}.png`, png, recipe);
        put(`assets/minecraft/textures/block/${name}_n.png`, pbrMaps.normal, `${recipe}-labpbr-n`);
        put(`assets/minecraft/textures/block/${name}_s.png`, pbrMaps.specular, `${recipe}-labpbr-s`);
    }

    // 2. 78 High-Granularity Dial Sprites
    for (let i = 16; i <= 63; i++) {
        const nn = String(i).padStart(2, '0');
        put(`assets/minecraft/textures/item/clock_${nn}.png`, drawClockDial64(i), `parity-clock-dial-${nn}-v1`);
    }
    for (let i = 17; i <= 31; i++) {
        const nn = String(i).padStart(2, '0');
        put(`assets/minecraft/textures/item/compass_${nn}.png`, drawCompassDial32(i, false), `parity-compass-dial-${nn}-v1`);
        put(`assets/minecraft/textures/item/recovery_compass_${nn}.png`, drawCompassDial32(i, true), `parity-recovery-compass-dial-${nn}-v1`);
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

    const receiptPath = join(repoRoot, 'work/wave-7-20261226/result-core-parity-textures.json');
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
    console.log(JSON.stringify(buildCoreParityTextures({overwrite}), null, 2));
}
