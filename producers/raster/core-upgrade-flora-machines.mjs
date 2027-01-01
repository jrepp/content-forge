// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Wave 5 Core Texture Upgrade — Shard 3: replaces 207 flora, coral, machine,
// sculk, spawner, and soil/utility block diffuse textures with identity-specific
// multi-stop pixel art and synced LabPBR 1.3 _n / _s companions.
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {basename, dirname, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {makeCanvas, makeRng, shadeRgb, mixRgb, DYE_PALETTE} from './pixel-canvas.mjs';
import {decodePNG, encodePNG} from './png.mjs';
import {buildPbrCompanions} from './core-pbr-and-lang.mjs';
import {loadConfig, repoRoot} from '../../scripts/config.mjs';
import {containedPath} from '../../scripts/asset-files.mjs';

const SHARD = 'core-upgrade-flora-machines';
const PRODUCER = 'core-upgrade-flora-machines';
const SHARD_PATH = join(repoRoot, 'work/wave-5-20261226/shard-3-flora-machines.json');
const RECEIPT_PATH = join(repoRoot, 'work/wave-5-20261226/result-shard-3.json');

const clamp = (v, lo = 0, hi = 255) => Math.max(lo, Math.min(hi, Math.round(v)));

// ---------- Shared Canvas Helpers ----------

function paintWoodPlanks(c, rng, baseRgb, {horizontal = true, plankRows = [0, 4, 8, 12]} = {}) {
    c.fill(baseRgb);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const coord = horizontal ? x : y;
            const perp = horizontal ? y : x;
            const grain = Math.sin((coord + perp * 2.4) * 0.7) * 8 + (rng() - 0.5) * 12;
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
    c.fill(shadeRgb(baseRgb, -24));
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
            c.put(x, y, shadeRgb(c.get(x, y), (rng() - 0.5) * 10));
        }
    }
}

function paintSmoothStone(c, rng, baseRgb = [138, 140, 144]) {
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const d = (rng() - 0.5) * 12 + (y === 0 ? 12 : y === 15 ? -14 : 0);
            c.put(x, y, shadeRgb(baseRgb, d));
        }
    }
    c.boxOutline(0, 0, 16, 16, shadeRgb(baseRgb, -24));
    c.rect(1, 1, 14, 1, shadeRgb(baseRgb, 16));
}

function paintSpeckledField(c, rng, baseRgb, accentA, accentB, count = 24) {
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            c.put(x, y, shadeRgb(baseRgb, (rng() - 0.5) * 20));
        }
    }
    for (let i = 0; i < count; i++) {
        const x = Math.floor(rng() * 16);
        const y = Math.floor(rng() * 16);
        c.put(x, y, rng() > 0.5 ? accentA : accentB);
    }
}

function enforceBinaryAlpha(c) {
    for (let i = 0; i < c.data.length; i += 4) {
        c.data[i + 3] = c.data[i + 3] >= 128 ? 255 : 0;
    }
    return c.toPNG();
}

// ---------- Flora: Saplings, Azalea, Ferns, Grasses, Flowers, Crops ----------

function texSapling(rng, species) {
    const c = makeCanvas(16, 16);
    const styles = {
        oak: {bark: [110, 74, 42], barkHi: [136, 94, 56], leaf: [66, 128, 42], leafHi: [104, 174, 62], leafDk: [42, 88, 26]},
        spruce: {bark: [72, 48, 30], barkHi: [96, 66, 42], leaf: [44, 88, 62], leafHi: [68, 124, 86], leafDk: [28, 58, 40]},
        birch: {bark: [224, 222, 214], barkHi: [48, 46, 44], leaf: [104, 166, 58], leafHi: [144, 204, 84], leafDk: [72, 124, 38]},
        jungle: {bark: [108, 84, 48], barkHi: [134, 112, 62], leaf: [52, 146, 44], leafHi: [88, 192, 68], leafDk: [32, 98, 28]},
        acacia: {bark: [104, 96, 88], barkHi: [136, 114, 92], leaf: [128, 144, 46], leafHi: [174, 182, 62], leafDk: [86, 98, 28]},
        dark_oak: {bark: [66, 44, 26], barkHi: [88, 60, 36], leaf: [44, 96, 34], leafHi: [72, 134, 52], leafDk: [26, 62, 20]},
        cherry: {bark: [68, 42, 52], barkHi: [98, 62, 74], leaf: [236, 152, 186], leafHi: [252, 204, 224], leafDk: [188, 96, 138]},
    }[species];

    if (species === 'acacia') {
        // Crooked gray-brown trunk + wide flat umbrella canopy
        c.rect(7, 11, 2, 5, styles.bark);
        c.rect(6, 8, 2, 4, styles.barkHi);
        c.rect(8, 6, 2, 4, styles.bark);
        c.rect(2, 4, 12, 3, styles.leaf);
        c.rect(4, 2, 8, 2, styles.leafHi);
        c.rect(3, 6, 10, 1, styles.leafDk);
    } else if (species === 'spruce') {
        // Conical tiered pine silhouette
        c.rect(7, 12, 2, 4, styles.bark);
        for (const [y, halfW] of [[2, 1], [3, 1], [4, 2], [5, 3], [6, 2], [7, 4], [8, 5], [9, 3], [10, 5], [11, 6]]) {
            for (let x = 8 - halfW; x < 8 + halfW; x++) {
                const col = y % 3 === 0 ? styles.leafDk : (x === 7 || x === 8) ? styles.leafHi : styles.leaf;
                c.put(x, y, shadeRgb(col, (rng() - 0.5) * 16));
            }
        }
    } else if (species === 'birch') {
        // White bark with dark horizontal lenticels + ovoid lime crown
        c.rect(7, 8, 2, 8, styles.bark);
        c.put(7, 10, styles.barkHi);
        c.put(8, 13, styles.barkHi);
        c.disc(7.5, 5.5, 4.2, styles.leaf);
        c.disc(6.5, 4.5, 2.5, styles.leafHi);
        c.rect(5, 8, 6, 1, styles.leafDk);
    } else if (species === 'cherry') {
        // Dark plum trunk with forked branches & pink blossom puffs
        c.rect(7, 9, 2, 7, styles.bark);
        c.line(7, 9, 5, 6, styles.barkHi);
        c.line(8, 9, 10, 6, styles.barkHi);
        c.disc(5, 5, 3.2, styles.leaf);
        c.disc(10, 5, 3.2, styles.leaf);
        c.disc(7.5, 3.5, 3.0, styles.leafHi);
        c.put(4, 6, styles.leafDk);
        c.put(11, 6, styles.leafDk);
    } else if (species === 'dark_oak') {
        // Sturdy 2px+ dark trunk & broad deep green crown
        c.rect(6, 9, 4, 7, styles.bark);
        c.rect(7, 9, 1, 7, styles.barkHi);
        c.disc(7.5, 6, 5.0, styles.leaf);
        c.disc(6.5, 4.5, 3.0, styles.leafHi);
        c.rect(4, 9, 8, 1, styles.leafDk);
    } else if (species === 'jungle') {
        // Slender mossy stem & broad tropical fronds
        c.rect(7, 6, 2, 10, styles.bark);
        c.put(7, 9, styles.barkHi);
        c.rect(2, 4, 5, 2, styles.leaf);
        c.rect(9, 4, 5, 2, styles.leaf);
        c.rect(4, 2, 8, 3, styles.leafHi);
        c.rect(3, 7, 4, 2, styles.leafDk);
        c.rect(9, 7, 4, 2, styles.leafDk);
    } else {
        // Classic oak sapling
        c.rect(7, 9, 2, 7, styles.bark);
        c.put(7, 11, styles.barkHi);
        c.disc(7.5, 5.5, 4.5, styles.leaf);
        c.disc(6.5, 4, 2.5, styles.leafHi);
        c.rect(5, 8, 6, 1, styles.leafDk);
    }
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const p = c.get(x, y);
            if (p[3] > 0) c.put(x, y, shadeRgb(p, (rng() - 0.5) * 14));
        }
    }
    return enforceBinaryAlpha(c);
}

function texBambooSapling(rng) {
    const c = makeCanvas(16, 16);
    c.rect(7, 4, 2, 12, [104, 158, 48]);
    c.rect(7, 8, 2, 1, [68, 114, 30]);
    c.rect(7, 13, 2, 1, [68, 114, 30]);
    c.line(8, 5, 12, 3, [132, 192, 64]);
    c.line(7, 9, 4, 7, [122, 182, 58]);
    c.put(8, 2, [156, 212, 82]);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = c.get(x, y);
        if (p[3] > 0) c.put(x, y, shadeRgb(p, (rng() - 0.5) * 12));
    }
    return enforceBinaryAlpha(c);
}

function texAzalea(rng, flowering, isLeaves) {
    const c = makeCanvas(16, 16);
    const leafDk = [46, 94, 34];
    const leaf = [76, 138, 52];
    const leafHi = [116, 182, 74];
    const blossom = DYE_PALETTE.magenta;
    const petalHi = [246, 168, 232];
    if (isLeaves) {
        c.fill(leaf);
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const n = ((x * 5 + y * 3) % 7 === 0) ? leafDk : ((x + y * 2) % 5 === 0) ? leafHi : leaf;
                c.put(x, y, shadeRgb(n, (rng() - 0.5) * 18));
            }
        }
        if (flowering) {
            for (const [fx, fy] of [[2, 2], [9, 3], [5, 8], [12, 10], [2, 13]]) {
                c.rect(fx, fy, 3, 2, blossom);
                c.put(fx + 1, fy, petalHi);
            }
        }
        return enforceBinaryAlpha(c);
    }
    // Azalea sapling/bush cutout
    c.rect(7, 11, 2, 5, [98, 66, 38]);
    c.disc(7.5, 7, 5.2, leaf);
    c.disc(6.5, 5.5, 3.2, leafHi);
    c.rect(4, 10, 8, 2, leafDk);
    if (flowering) {
        for (const [fx, fy] of [[4, 4], [9, 5], [6, 8], [10, 9]]) {
            c.rect(fx, fy, 2, 2, blossom);
            c.put(fx, fy, petalHi);
        }
    }
    return enforceBinaryAlpha(c);
}

function texFern(rng, neutralGrayscale) {
    const c = makeCanvas(16, 16);
    const pal = neutralGrayscale
        ? [[178, 178, 178], [208, 208, 208], [238, 238, 238]]
        : [[48, 104, 38], [76, 148, 54], [116, 188, 76]];
    const [dk, mid, hi] = pal;
    // Radiating fern fronds from bottom center
    c.rect(7, 11, 2, 5, dk);
    c.line(7, 13, 2, 6, mid);
    c.line(8, 13, 13, 6, mid);
    c.line(7, 11, 3, 3, hi);
    c.line(8, 11, 12, 3, hi);
    c.line(7, 12, 7, 2, hi);
    c.line(8, 12, 8, 2, mid);
    for (const [px, py] of [[3, 5], [12, 5], [4, 8], [11, 8], [5, 10], [10, 10], [6, 4], [9, 4]]) {
        const col = shadeRgb(hi, (rng() - 0.5) * 12);
        if (neutralGrayscale) {
            const v = clamp(col[0], 175, 240);
            c.put(px, py, [v, v, v]);
        } else {
            c.put(px, py, col);
        }
    }
    return enforceBinaryAlpha(c);
}

function texTallGrass(rng) {
    const c = makeCanvas(16, 16);
    // Neutral grayscale [175..240] biome-tinted grass blades
    for (const [x0, y0, x1, y1, v] of [
        [3, 15, 2, 4, 198], [5, 15, 6, 2, 224], [8, 15, 7, 1, 236],
        [10, 15, 11, 3, 212], [13, 15, 14, 6, 188],
    ]) {
        c.line(x0, y0, x1, y1, [v, v, v]);
    }
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = c.get(x, y);
        if (p[3] > 0) {
            const v = clamp(p[0] + (rng() - 0.5) * 16, 175, 240);
            c.put(x, y, [v, v, v]);
        }
    }
    return enforceBinaryAlpha(c);
}

function texDeadBush(rng) {
    const c = makeCanvas(16, 16);
    const dk = [92, 62, 36];
    const mid = [126, 86, 52];
    const hi = [154, 112, 68];
    c.rect(7, 11, 2, 5, dk);
    c.line(7, 12, 2, 5, mid);
    c.line(8, 12, 13, 4, mid);
    c.line(4, 7, 4, 2, hi);
    c.line(11, 6, 12, 2, hi);
    c.line(7, 10, 8, 4, mid);
    c.line(8, 8, 11, 7, dk);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = c.get(x, y);
        if (p[3] > 0) c.put(x, y, shadeRgb(p, (rng() - 0.5) * 14));
    }
    return enforceBinaryAlpha(c);
}

function texCactus(rng) {
    const c = makeCanvas(16, 16);
    const dk = [48, 92, 32];
    const mid = [82, 136, 48];
    const hi = [114, 168, 66];
    const spine = [228, 224, 198];
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const col = (x % 4 === 0) ? dk : (x % 4 === 2) ? hi : mid;
            c.put(x, y, shadeRgb(col, (rng() - 0.5) * 14));
        }
    }
    for (const [sx, sy] of [[2, 3], [6, 7], [10, 4], [14, 11], [3, 12], [11, 14]]) {
        c.put(sx, sy, spine);
        c.put((sx + 1) % 16, sy, dk);
    }
    return c.toPNG();
}

function texAquaticPlant(rng, kind) {
    const c = makeCanvas(16, 16);
    if (kind === 'seagrass' || kind === 'tall_seagrass') {
        const dk = [32, 108, 56], mid = [54, 152, 78], hi = [88, 194, 104];
        const blades = kind === 'tall_seagrass' ? [[4, 15, 3, 1], [7, 15, 8, 0], [11, 15, 12, 2]] : [[4, 15, 3, 5], [7, 15, 8, 3], [11, 15, 12, 6]];
        for (const [x0, y0, x1, y1] of blades) {
            c.line(x0, y0, x1, y1, mid);
            c.line(x0 + 1, y0, x1 + 1, y1 + 1, dk);
            c.put(x1, y1, hi);
        }
    } else if (kind === 'kelp' || kind === 'kelp_plant') {
        const dk = [36, 76, 28], mid = [58, 112, 42], hi = [84, 146, 56];
        const topY = kind === 'kelp' ? 2 : 0;
        for (let y = topY; y < 16; y++) {
            const x = 7 + Math.round(Math.sin(y * 0.65));
            c.put(x, y, mid);
            c.put(x + 1, y, y % 4 === 0 ? hi : dk);
            if (y % 5 === 2) c.put(x - 1, y, hi);
        }
    } else if (kind === 'sea_pickle') {
        c.rect(6, 5, 4, 10, [86, 134, 52]);
        c.rect(7, 6, 2, 8, [118, 168, 68]);
        c.rect(6, 4, 4, 2, [194, 232, 118]);
        c.put(7, 3, [232, 250, 164]);
    }
    return enforceBinaryAlpha(c);
}

function texSugarCane(rng) {
    const c = makeCanvas(16, 16);
    const stalk = [132, 194, 78];
    const node = [94, 148, 48];
    const leaf = [164, 218, 104];
    for (const sx of [4, 10]) {
        c.rect(sx, 1, 2, 15, stalk);
        for (const ny of [4, 9, 14]) c.rect(sx, ny, 2, 1, node);
    }
    c.line(4, 5, 2, 3, leaf);
    c.line(11, 7, 14, 5, leaf);
    c.line(5, 11, 8, 9, leaf);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = c.get(x, y);
        if (p[3] > 0) c.put(x, y, shadeRgb(p, (rng() - 0.5) * 14));
    }
    return enforceBinaryAlpha(c);
}

function texVineOrLichen(rng, isLichen) {
    const c = makeCanvas(16, 16);
    if (isLichen) {
        const base = [104, 136, 132];
        const glow = [212, 224, 178];
        for (const [x0, y0, x1, y1] of [[2, 2, 7, 7], [7, 7, 13, 4], [7, 7, 4, 13], [8, 9, 13, 13]]) {
            c.line(x0, y0, x1, y1, base);
            c.put(x1, y1, glow);
        }
        c.disc(7, 7, 1.5, glow);
    } else {
        const dk = [38, 86, 28], mid = [64, 126, 44], hi = [96, 164, 62];
        for (const sx of [3, 8, 12]) {
            c.line(sx, 0, sx + (sx === 8 ? -1 : 1), 13, dk);
            for (let y = 1; y < 13; y += 3) {
                c.rect(sx - 1, y, 3, 2, y % 2 === 0 ? mid : hi);
            }
        }
    }
    return enforceBinaryAlpha(c);
}

export function texHangingRoots(rng) {
    const c = makeCanvas(16, 16);
    const dk = [112, 74, 44], lt = [156, 108, 68];
    for (const [x0, y1] of [[2, 10], [5, 14], [8, 12], [11, 15], [14, 9]]) {
        c.line(x0, 0, x0 + (rng() > 0.5 ? 1 : -1), y1, lt);
        // Soil shadow at the attachment, warm growth at the free end.
        for (let y = 0; y <= y1; y++) {
            const tone = y < 2 ? dk : y < 4 ? [135, 89, 54]
                : y === y1 ? [205, 154, 93] : y >= y1 - 2 ? [179, 130, 78] : lt;
            for (let x = x0 - 1; x <= x0 + 1; x++) {
                if (c.get(x, y)[3]) c.put(x, y, tone);
            }
        }
        c.put(x0, Math.floor(y1 / 2), dk);
    }
    return enforceBinaryAlpha(c);
}

function texSporeBlossom(rng) {
    const c = makeCanvas(16, 16);
    c.disc(7.5, 7.5, 6.5, [186, 86, 142]);
    c.disc(7.5, 7.5, 4.5, [224, 128, 184]);
    c.disc(7.5, 7.5, 2.4, [182, 224, 88]);
    c.rect(7, 7, 2, 2, [242, 248, 148]);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = c.get(x, y);
        if (p[3] > 0) c.put(x, y, shadeRgb(p, (rng() - 0.5) * 14));
    }
    return enforceBinaryAlpha(c);
}

function texDripleaf(rng, small) {
    const c = makeCanvas(16, 16);
    const dk = [48, 96, 36], mid = [86, 148, 52], hi = [128, 192, 78];
    if (small) {
        c.rect(7, 8, 2, 8, dk);
        c.rect(2, 5, 5, 4, mid);
        c.rect(9, 6, 5, 4, mid);
        c.rect(3, 5, 3, 2, hi);
        c.rect(10, 6, 3, 2, hi);
    } else {
        c.rect(7, 10, 2, 6, dk);
        c.rect(1, 3, 14, 7, mid);
        c.rect(3, 4, 10, 3, hi);
        c.rect(2, 9, 12, 2, dk);
        c.line(8, 3, 8, 9, dk);
    }
    return enforceBinaryAlpha(c);
}

function texChorus(rng, isFlower) {
    const c = makeCanvas(16, 16);
    const dark = [58, 34, 68];
    const mid = [96, 58, 112];
    const light = [148, 98, 168];
    c.fill(mid);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(mid, (rng() - 0.5) * 18));
    c.boxOutline(0, 0, 16, 16, dark);
    if (isFlower) {
        c.rect(3, 3, 10, 10, light);
        c.rect(5, 5, 6, 6, [242, 232, 214]);
        c.rect(7, 7, 2, 2, [255, 250, 236]);
    } else {
        c.rect(2, 2, 5, 5, light);
        c.rect(9, 9, 5, 5, light);
        c.rect(3, 10, 4, 4, dark);
        c.rect(9, 3, 4, 4, dark);
    }
    return c.toPNG();
}

function texPinkPetals(rng) {
    const c = makeCanvas(16, 16);
    const pink = [242, 168, 202];
    const rose = [218, 112, 164];
    const gold = [244, 214, 78];
    for (const [cx, cy] of [[4, 4], [11, 4], [11, 11], [4, 11]]) {
        c.disc(cx, cy, 2.5, rose);
        c.put(cx - 1, cy - 1, pink);
        c.put(cx + 1, cy - 1, pink);
        c.put(cx - 1, cy + 1, pink);
        c.put(cx, cy, gold);
    }
    return enforceBinaryAlpha(c);
}

function texSweetBerryBush(rng) {
    const c = makeCanvas(16, 16);
    c.disc(7.5, 9, 5.5, [42, 92, 34]);
    c.disc(7.5, 7.5, 4.2, [64, 128, 46]);
    for (const [bx, by] of [[5, 6], [10, 7], [6, 11], [9, 12]]) {
        c.rect(bx, by, 2, 2, [196, 36, 44]);
        c.put(bx, by, [242, 84, 88]);
    }
    return enforceBinaryAlpha(c);
}

function texPitcherPlant(rng) {
    const c = makeCanvas(16, 16);
    c.rect(7, 11, 2, 5, [76, 134, 48]);
    c.rect(5, 5, 6, 7, [58, 118, 136]);
    c.rect(6, 6, 4, 5, [84, 154, 174]);
    c.rect(4, 3, 8, 3, [154, 56, 114]);
    c.rect(6, 4, 4, 1, [206, 98, 158]);
    return enforceBinaryAlpha(c);
}

function texFlower(rng, kind) {
    const c = makeCanvas(16, 16);
    const stem = [74, 132, 44];
    const leaf = [102, 166, 62];
    if (kind === 'wither_rose') {
        c.rect(7, 7, 2, 9, [48, 38, 34]);
        c.put(6, 11, [74, 62, 58]);
        c.disc(7.5, 5, 3.2, [26, 24, 30]);
        c.put(6, 4, [68, 66, 74]);
        c.put(9, 4, [68, 66, 74]);
        return enforceBinaryAlpha(c);
    }
    if (kind === 'sunflower') {
        c.rect(7, 7, 2, 9, stem);
        c.rect(4, 11, 3, 2, leaf);
        c.disc(7.5, 5, 4.5, [246, 206, 44]);
        c.disc(7.5, 5, 2.2, [96, 62, 28]);
        return enforceBinaryAlpha(c);
    }
    if (kind === 'oxeye_daisy') {
        c.rect(7, 7, 2, 9, stem);
        c.disc(7.5, 5, 3.6, [240, 242, 246]);
        c.rect(7, 4, 2, 2, [246, 204, 48]);
        return enforceBinaryAlpha(c);
    }
    if (kind === 'cornflower') {
        c.rect(7, 7, 2, 9, stem);
        c.disc(7.5, 4.5, 3.6, [66, 108, 224]);
        c.put(4, 4, [104, 152, 248]);
        c.put(11, 4, [104, 152, 248]);
        c.rect(7, 4, 2, 2, [34, 48, 126]);
        return enforceBinaryAlpha(c);
    }
    if (kind === 'torchflower') {
        c.rect(7, 8, 2, 8, stem);
        c.rect(5, 11, 6, 2, leaf);
        c.rect(5, 4, 6, 5, [236, 106, 28]);
        c.rect(6, 2, 4, 4, [252, 194, 52]);
        c.put(7, 2, [255, 242, 156]);
        return enforceBinaryAlpha(c);
    }
    if (kind === 'rose_bush') return texRoseBush(rng);
    if (kind === 'peony') return texPeony(rng);
    if (kind === 'lilac') return texLilac(rng);
    // Tulips (orange, pink, red, white)
    const tulipColors = {
        orange_tulip: [[236, 122, 32], [252, 176, 74]],
        pink_tulip: [[234, 134, 176], [252, 194, 220]],
        red_tulip: [[194, 34, 38], [238, 84, 78]],
        white_tulip: [[228, 232, 236], [252, 254, 255]],
    }[kind];
    c.rect(7, 8, 2, 8, stem);
    c.line(7, 13, 4, 10, leaf);
    c.line(8, 13, 11, 10, leaf);
    c.rect(5, 3, 6, 5, tulipColors[0]);
    c.put(5, 3, tulipColors[1]);
    c.put(10, 3, tulipColors[1]);
    c.put(7, 4, tulipColors[1]);
    return enforceBinaryAlpha(c);
}

function texLilac(rng) {
    const c = makeCanvas(16, 16);
    // Tall branching woody-green shrub stem
    c.rect(7, 10, 2, 6, [84, 66, 42]);
    c.line(7, 12, 4, 9, [52, 104, 38]);
    c.line(8, 12, 11, 9, [78, 142, 52]);
    c.rect(3, 10, 3, 2, [64, 126, 46]);
    c.rect(10, 10, 3, 2, [96, 164, 64]);
    // Elongated pyramidal violet-lavender panicle spikes
    const spikes = [
        [7, 1, 2], [6, 2, 4], [6, 3, 4], [5, 4, 6], [5, 5, 6], [6, 6, 4],
        [2, 5, 3], [2, 6, 4], [3, 7, 3],
        [11, 5, 3], [10, 6, 4], [10, 7, 3],
    ];
    const pal = [[112, 68, 154], [148, 98, 192], [184, 134, 222], [216, 174, 244], [242, 214, 255]];
    for (const [sx, sy, sw] of spikes) {
        for (let x = sx; x < sx + sw; x++) {
            const idx = Math.min(4, Math.max(0, Math.floor((x - sx + sy) % 4) + (x === sx ? 0 : 1)));
            c.put(x, sy, shadeRgb(pal[idx], (rng() - 0.5) * 14));
        }
    }
    return enforceBinaryAlpha(c);
}

function texPeony(rng) {
    const c = makeCanvas(16, 16);
    // Lush broad-leaved green bush
    c.rect(7, 11, 2, 5, [76, 58, 36]);
    c.disc(7.5, 9.5, 5.5, [42, 92, 34]);
    c.disc(6.5, 8.5, 4.2, [66, 132, 48]);
    c.disc(9.5, 10, 3.5, [98, 168, 66]);
    for (const [lx, ly] of [[3, 10], [11, 11], [6, 5], [9, 6]]) {
        c.put(lx, ly, [132, 196, 88]);
    }
    // 3 large round layered blush-pink/magenta peony blossoms
    for (const [bx, by] of [[4, 6], [11, 5], [7, 10]]) {
        c.disc(bx, by, 2.3, [176, 62, 122]);
        c.rect(bx - 1, by - 1, 3, 3, [216, 98, 158]);
        c.put(bx - 1, by - 1, [242, 148, 194]);
        c.put(bx + 1, by - 1, [254, 206, 228]);
        c.put(bx, by + 1, [242, 148, 194]);
        c.put(bx, by, [248, 216, 96]);
    }
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = c.get(x, y);
        if (p[3] > 0) c.put(x, y, shadeRgb(p, (rng() - 0.5) * 12));
    }
    return enforceBinaryAlpha(c);
}

function texRoseBush(rng) {
    const c = makeCanvas(16, 16);
    // Irregular thorny dark-green bramble bush
    c.rect(7, 11, 2, 5, [86, 56, 34]);
    c.line(7, 12, 3, 7, [96, 62, 38]);
    c.line(8, 11, 12, 6, [96, 62, 38]);
    c.disc(7.5, 8.5, 5.4, [32, 74, 26]);
    c.disc(6, 7.5, 3.8, [52, 112, 38]);
    c.disc(10, 8.5, 3.4, [78, 144, 54]);
    for (const [tx, ty] of [[4, 12], [11, 12], [6, 14], [10, 4]]) c.put(tx, ty, [118, 82, 48]);
    // 5 spiraled deep-crimson/scarlet rosebuds
    for (const [rx, ry] of [[4, 5], [10, 4], [7, 7], [3, 10], [11, 10]]) {
        c.rect(rx, ry, 3, 3, [116, 18, 28]);
        c.rect(rx, ry, 2, 2, [168, 28, 38]);
        c.put(rx + 1, ry, [216, 48, 56]);
        c.put(rx, ry + 1, [246, 98, 98]);
        c.put(rx + 1, ry + 1, [255, 164, 156]);
    }
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = c.get(x, y);
        if (p[3] > 0) c.put(x, y, shadeRgb(p, (rng() - 0.5) * 12));
    }
    return enforceBinaryAlpha(c);
}

function texCarrots(rng) {
    const c = makeCanvas(16, 16);
    // Feathered emerald carrot foliage over tapered orange crowns
    const greens = [[38, 96, 32], [62, 138, 44], [94, 176, 62], [132, 206, 88]];
    const oranges = [[142, 58, 12], [184, 82, 18], [224, 112, 24], [248, 154, 48]];
    for (const [cx, topY] of [[3, 4], [8, 2], [12, 5]]) {
        // Feathered foliage
        c.line(cx, 11, cx - 1, topY + 2, greens[1]);
        c.line(cx, 11, cx + 1, topY + 1, greens[2]);
        c.line(cx, 10, cx, topY, greens[3]);
        c.put(cx - 2, topY + 3, greens[0]);
        c.put(cx + 2, topY + 2, greens[2]);
        c.put(cx - 1, topY + 1, greens[3]);
        // Tapered orange carrot body
        c.rect(cx - 1, 11, 3, 2, oranges[2]);
        c.put(cx - 1, 11, oranges[3]);
        c.put(cx + 1, 12, oranges[0]);
        c.rect(cx, 13, 2, 2, oranges[1]);
        c.put(cx, 15, oranges[0]);
    }
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = c.get(x, y);
        if (p[3] > 0) c.put(x, y, shadeRgb(p, (rng() - 0.5) * 12));
    }
    return enforceBinaryAlpha(c);
}

function texPotatoes(rng) {
    const c = makeCanvas(16, 16);
    const greens = [[46, 96, 32], [72, 142, 46], [104, 178, 64], [138, 204, 88]];
    const tubers = [[112, 82, 40], [148, 110, 56], [186, 144, 78], [218, 178, 106]];
    // Branching leafy potato stems
    c.rect(4, 6, 2, 6, greens[0]);
    c.rect(10, 5, 2, 7, greens[0]);
    c.disc(5, 7, 3.2, greens[1]);
    c.disc(11, 6, 3.2, greens[2]);
    c.rect(3, 5, 3, 2, greens[3]);
    c.rect(9, 4, 3, 2, greens[3]);
    // Pale cream-white blossoms with yellow anthers
    for (const [bx, by] of [[3, 3], [11, 3]]) {
        c.put(bx, by, [246, 246, 232]);
        c.put(bx + 1, by, [236, 198, 74]);
        c.put(bx + 1, by + 1, [246, 246, 232]);
    }
    // Shaded golden-tan rounded tubers at base
    for (const [tx, ty] of [[2, 12], [7, 11], [11, 12]]) {
        c.rect(tx, ty, 4, 3, tubers[1]);
        c.rect(tx, ty, 3, 2, tubers[2]);
        c.put(tx + 1, ty, tubers[3]);
        c.put(tx + 2, ty + 2, tubers[0]);
    }
    return enforceBinaryAlpha(c);
}

function texBeetroots(rng) {
    const c = makeCanvas(16, 16);
    const greens = [[44, 98, 34], [68, 142, 48], [102, 178, 68], [134, 206, 92]];
    const reds = [[88, 16, 36], [138, 28, 54], [186, 48, 76], [224, 96, 118]];
    for (const [bx, topY] of [[4, 3], [11, 4]]) {
        // Serrated leafy tops with crimson petioles
        c.rect(bx, 8, 1, 3, reds[2]);
        c.line(bx, 9, bx - 2, topY + 2, greens[1]);
        c.line(bx, 8, bx + 2, topY + 1, greens[2]);
        c.line(bx, 8, bx, topY, greens[3]);
        c.put(bx - 2, topY + 4, greens[0]);
        c.put(bx + 2, topY + 3, greens[0]);
        // Tapered crimson beetroot bulb & fine rootlet
        c.rect(bx - 2, 10, 5, 3, reds[1]);
        c.rect(bx - 1, 10, 3, 2, reds[2]);
        c.put(bx - 1, 10, reds[3]);
        c.rect(bx - 1, 13, 3, 1, reds[0]);
        c.put(bx, 14, reds[1]);
        c.put(bx, 15, reds[0]);
    }
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = c.get(x, y);
        if (p[3] > 0) c.put(x, y, shadeRgb(p, (rng() - 0.5) * 12));
    }
    return enforceBinaryAlpha(c);
}

function texNetherWart(rng) {
    const c = makeCanvas(16, 16);
    const stalkDk = [64, 14, 22];
    const stalkMd = [98, 20, 30];
    const capDk = [132, 24, 34];
    const capMd = [176, 36, 46];
    const capHi = [216, 68, 66];
    const gloss = [244, 114, 98];
    const fleck = [194, 142, 82];
    // 5 distinct bulbous shaded nether wart caps on varied stalks
    const warts = [
        {x: 2, topY: 7, w: 3, h: 4},
        {x: 5, topY: 3, w: 4, h: 5},
        {x: 9, topY: 6, w: 3, h: 4},
        {x: 12, topY: 8, w: 3, h: 4},
    ];
    for (const wt of warts) {
        c.rect(wt.x + 1, wt.topY + wt.h - 1, 1, 16 - (wt.topY + wt.h - 1), stalkMd);
        if (wt.w >= 4) c.rect(wt.x + 2, wt.topY + wt.h, 1, 16 - (wt.topY + wt.h), stalkDk);
        c.rect(wt.x, wt.topY + 1, wt.w, wt.h - 1, capDk);
        c.rect(wt.x, wt.topY, wt.w - 1, wt.h - 1, capMd);
        c.rect(wt.x + 1, wt.topY, Math.max(1, wt.w - 2), 2, capHi);
        c.put(wt.x + 1, wt.topY, gloss);
    }
    c.put(6, 5, fleck);
    c.put(10, 8, fleck);
    c.put(3, 9, fleck);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = c.get(x, y);
        if (p[3] > 0) c.put(x, y, shadeRgb(p, (rng() - 0.5) * 16));
    }
    return enforceBinaryAlpha(c);
}

function texCaveVines(rng, isPlant) {
    const c = makeCanvas(16, 16);
    const stem = [34, 78, 28];
    const leafDk = [56, 118, 42];
    const leafMd = [84, 154, 58];
    const leafHi = [118, 188, 76];
    const endY = isPlant ? 15 : 13;
    for (let y = 0; y <= endY; y++) {
        const sx = 7 + Math.round(Math.sin(y * 0.75 + (isPlant ? 0.5 : 0)));
        c.put(sx, y, stem);
        if (y % 3 === 1) {
            c.rect(sx - 2, y, 2, 2, leafDk);
            c.put(sx - 2, y, leafMd);
            c.put(sx - 1, y, leafHi);
        } else if (y % 3 === 2) {
            c.rect(sx + 1, y, 2, 2, leafMd);
            c.put(sx + 2, y, leafHi);
        }
    }
    if (isPlant) {
        // Small unripe olive-amber buds on continuous vertical stem
        for (const [bx, by] of [[4, 4], [10, 10]]) {
            c.rect(bx, by, 2, 2, [156, 148, 48]);
            c.put(bx, by, [208, 162, 52]);
            c.put(bx + 1, by, [238, 196, 88]);
        }
    } else {
        // Glowing warm amber-gold glow berries
        for (const [bx, by] of [[4, 5], [9, 9], [6, 12]]) {
            c.rect(bx, by, 3, 3, [194, 98, 22]);
            c.rect(bx, by, 2, 2, [236, 148, 38]);
            c.put(bx + 1, by, [252, 204, 76]);
            c.put(bx, by + 1, [255, 244, 168]);
        }
    }
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = c.get(x, y);
        if (p[3] > 0) c.put(x, y, shadeRgb(p, (rng() - 0.5) * 14));
    }
    return enforceBinaryAlpha(c);
}

function texCrop(rng, kind) {
    if (kind === 'carrots') return texCarrots(rng);
    if (kind === 'potatoes') return texPotatoes(rng);
    if (kind === 'beetroots') return texBeetroots(rng);
    if (kind === 'nether_wart') return texNetherWart(rng);
    const c = makeCanvas(16, 16);
    if (kind === 'wheat') {
        for (const sx of [3, 7, 11, 13]) {
            c.rect(sx, 7, 1, 9, [168, 146, 54]);
            c.rect(sx, 2, 2, 6, [224, 186, 56]);
            c.put(sx, 3, [246, 218, 104]);
        }
    } else if (kind === 'pitcher_crop') {
        c.rect(6, 10, 4, 6, [54, 118, 126]);
        c.rect(5, 7, 6, 3, [86, 162, 168]);
        c.rect(7, 5, 2, 2, [164, 68, 124]);
    } else {
        // torchflower_crop
        c.rect(7, 9, 2, 7, [74, 132, 46]);
        c.rect(5, 11, 6, 2, [102, 168, 62]);
        c.rect(6, 5, 4, 4, [238, 132, 36]);
        c.put(7, 5, [252, 214, 88]);
    }
    return enforceBinaryAlpha(c);
}

// ---------- Nether Flora, Mushroom Blocks, Roots ----------

export function texNetherSproutOrRoot(rng, isCrimson) {
    const c = makeCanvas(16, 16);
    const dk = isCrimson ? [116, 24, 28] : [20, 116, 114];
    const hi = isCrimson ? [196, 52, 52] : [48, 204, 186];
    for (const [x0, y0, x1, y1] of [[3, 15, 2, 6], [6, 15, 5, 3], [8, 15, 9, 2], [11, 15, 13, 5]]) {
        c.line(x0, y0, x1, y1, dk);
        if (isCrimson) {
            // Short and tall shoots both transition to scarlet below their tips.
            for (let y = y1 + 2; y < y0 - 2; y++) {
                const tone = y < y1 + 4 ? [174, 42, 48] : [146, 33, 40];
                for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
                    if (c.get(x, y)[3]) c.put(x, y, tone);
                }
            }
        }
        c.put(x1, y1, hi);
        c.put(x1, y1 + 1, hi);
    }
    return enforceBinaryAlpha(c);
}

function texNetherVine(rng, isTwisting, isPlant) {
    const c = makeCanvas(16, 16);
    const dk = isTwisting ? [18, 108, 112] : [112, 20, 26];
    const mid = isTwisting ? [32, 158, 152] : [162, 34, 44];
    const hi = isTwisting ? [74, 224, 202] : [214, 68, 68];
    const startY = (isTwisting && !isPlant) ? 3 : 0;
    const endY = (!isTwisting && !isPlant) ? 13 : 16;
    for (let y = startY; y < endY; y++) {
        const x = 7 + Math.round(Math.sin(y * 0.9));
        c.put(x, y, mid);
        c.put(x + 1, y, y % 3 === 0 ? hi : dk);
        if (y % 4 === 1) c.put(x - 1, y, hi);
    }
    return enforceBinaryAlpha(c);
}

function texMushroomBlock(rng, kind) {
    const c = makeCanvas(16, 16);
    if (kind === 'stem') {
        c.fill([208, 198, 182]);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
            const stripe = x % 3 === 0 ? -10 : 6;
            c.put(x, y, shadeRgb([208, 198, 182], stripe + (rng() - 0.5) * 14));
        }
        return c.toPNG();
    }
    if (kind === 'brown') {
        paintSpeckledField(c, rng, [152, 112, 76], [174, 132, 92], [126, 90, 58], 28);
        return c.toPNG();
    }
    // red mushroom block with crisp cream spots
    paintSpeckledField(c, rng, [196, 44, 42], [216, 62, 54], [156, 30, 32], 18);
    for (const [sx, sy, sw, sh] of [[2, 2, 3, 3], [10, 1, 3, 3], [6, 7, 4, 3], [1, 11, 3, 3], [11, 11, 3, 3]]) {
        c.rect(sx, sy, sw, sh, [238, 230, 218]);
    }
    return c.toPNG();
}

function texWartBlock(rng, isWarped) {
    const c = makeCanvas(16, 16);
    const base = isWarped ? [24, 134, 132] : [116, 22, 24];
    const hi = isWarped ? [52, 184, 174] : [162, 38, 42];
    const dk = isWarped ? [14, 88, 92] : [76, 12, 14];
    paintSpeckledField(c, rng, base, hi, dk, 40);
    return c.toPNG();
}

function texMangroveRoots(rng, muddy) {
    const c = makeCanvas(16, 16);
    if (muddy) {
        paintSpeckledField(c, rng, [66, 60, 62], [52, 46, 48], [82, 74, 76], 28);
    }
    const bark = [78, 56, 38];
    const barkHi = [108, 78, 52];
    c.boxOutline(0, 0, 16, 16, bark);
    c.rect(3, 0, 2, 16, barkHi);
    c.rect(10, 0, 2, 16, bark);
    c.rect(0, 4, 16, 2, bark);
    c.rect(0, 11, 16, 2, barkHi);
    c.line(1, 1, 14, 14, bark);
    return muddy ? c.toPNG() : enforceBinaryAlpha(c);
}

// ---------- 5 Coral Species (Living & Dead) ----------

const CORAL_PALETTES = {
    tube: [[48, 86, 208], [82, 132, 244], [28, 52, 148]],
    brain: [[218, 92, 162], [244, 136, 196], [164, 54, 118]],
    bubble: [[166, 46, 178], [208, 84, 214], [116, 26, 132]],
    fire: [[196, 44, 52], [238, 82, 72], [140, 24, 34]],
    horn: [[222, 182, 44], [248, 220, 88], [164, 126, 22]],
    dead: [[126, 122, 120], [156, 152, 148], [88, 84, 84]],
};

function texCoralBlock(rng, species, dead) {
    const c = makeCanvas(16, 16);
    const [mid, hi, dk] = dead ? CORAL_PALETTES.dead : CORAL_PALETTES[species];
    c.fill(mid);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            let v = mid;
            if (species === 'brain') {
                v = ((x + Math.floor(y / 2)) % 4 === 0 || (y + Math.floor(x / 3)) % 4 === 0) ? dk : hi;
            } else if (species === 'tube') {
                v = (x % 4 === 1 && y % 4 === 1) ? dk : (x % 4 === 0 || y % 4 === 0) ? mid : hi;
            } else if (species === 'bubble') {
                v = (Math.hypot((x % 5) - 2, (y % 5) - 2) < 1.6) ? hi : dk;
            } else if (species === 'fire') {
                v = ((x + y) % 3 === 0) ? hi : ((x * 2 + y) % 5 === 0) ? dk : mid;
            } else {
                v = (x % 3 === 0 || y % 4 === 0) ? hi : dk;
            }
            c.put(x, y, shadeRgb(v, (rng() - 0.5) * 18));
        }
    }
    return c.toPNG();
}

function texCoralCutout(rng, species, dead, variant) {
    const c = makeCanvas(16, 16);
    const [mid, hi, dk] = dead ? CORAL_PALETTES.dead : CORAL_PALETTES[species];
    if (variant === 'fan' || variant === 'wall_fan') {
        const cy = variant === 'wall_fan' ? 8 : 14;
        for (const angleDeg of [-60, -35, -12, 12, 35, 60]) {
            const rad = (angleDeg - 90) * Math.PI / 180;
            const len = variant === 'wall_fan' ? 7 : 10;
            const x1 = Math.round(7.5 + Math.cos(rad) * len);
            const y1 = Math.round(cy + Math.sin(rad) * len);
            c.line(7, cy, x1, y1, mid);
            c.put(x1, y1, hi);
        }
        c.disc(7.5, cy, 2, dk);
    } else {
        // Branching coral sprig
        c.rect(7, 10, 2, 6, dk);
        c.line(7, 11, 3, 4, mid);
        c.line(8, 11, 12, 4, mid);
        c.line(7, 10, 7, 2, hi);
        c.line(4, 7, 2, 3, hi);
        c.line(11, 7, 13, 3, hi);
    }
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = c.get(x, y);
        if (p[3] > 0) c.put(x, y, shadeRgb(p, (rng() - 0.5) * 14));
    }
    return enforceBinaryAlpha(c);
}

// ---------- Machines, Command/Structure, Spawners, Sculk ----------

function texCommandBlock(rng, kind) {
    const c = makeCanvas(16, 16);
    const frame = kind === 'chain' ? [108, 174, 152] : kind === 'repeating' ? [122, 102, 182] : [206, 134, 86];
    const trim = shadeRgb(frame, -34);
    const hi = shadeRgb(frame, 24);
    c.fill(frame);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(frame, (rng() - 0.5) * 12));
    c.boxOutline(0, 0, 16, 16, trim);
    c.boxOutline(1, 1, 14, 14, hi);
    // Corner rivets
    for (const [rx, ry] of [[2, 2], [13, 2], [2, 13], [13, 13]]) c.put(rx, ry, trim);
    // Central console & LED status grid
    c.rect(4, 4, 8, 8, [34, 34, 42]);
    c.boxOutline(4, 4, 8, 8, trim);
    const leds = [[96, 224, 118], [86, 198, 244], [244, 206, 68], [238, 76, 68]];
    for (let i = 0; i < 4; i++) {
        c.put(5 + (i % 2) * 4, 5 + Math.floor(i / 2) * 4, leds[i]);
    }
    // Directional arrow motif
    c.rect(7, 5, 2, 6, hi);
    c.rect(6, 6, 4, 1, hi);
    return c.toPNG();
}

function texStructureBlock(rng, isVoid) {
    const c = makeCanvas(16, 16);
    if (isVoid) {
        c.disc(7.5, 7.5, 3.2, [156, 72, 214]);
        c.rect(6, 6, 4, 4, [96, 196, 248]);
        c.rect(7, 7, 2, 2, [238, 248, 255]);
        return enforceBinaryAlpha(c);
    }
    c.fill([44, 32, 50]);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb([44, 32, 50], (rng() - 0.5) * 10));
    c.boxOutline(0, 0, 16, 16, [28, 20, 34]);
    c.boxOutline(2, 2, 12, 12, [186, 124, 224]);
    // Technical 'S' glyph
    const glyph = [232, 198, 248];
    c.rect(5, 4, 6, 1, glyph);
    c.rect(5, 5, 1, 3, glyph);
    c.rect(5, 7, 6, 1, glyph);
    c.rect(10, 8, 1, 3, glyph);
    c.rect(5, 11, 6, 1, glyph);
    return c.toPNG();
}

function texJigsaw(rng) {
    const c = makeCanvas(16, 16);
    c.fill([64, 48, 72]);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb([64, 48, 72], (rng() - 0.5) * 12));
    c.boxOutline(0, 0, 16, 16, [38, 28, 44]);
    const glyph = [194, 152, 218];
    c.boxOutline(3, 3, 10, 10, glyph);
    c.rect(7, 1, 2, 3, glyph);
    c.rect(6, 5, 4, 4, [132, 92, 158]);
    c.rect(7, 6, 2, 2, [238, 214, 248]);
    return c.toPNG();
}

function texSpawnerCage(rng, isTrial) {
    const c = makeCanvas(16, 16);
    const bar = isTrial ? [78, 86, 94] : [42, 48, 58];
    const hi = isTrial ? [184, 114, 72] : [74, 86, 104];
    const glow = isTrial ? [246, 146, 46] : [132, 174, 206];
    // Ornate perimeter bars with cutout interior lattice
    c.boxOutline(0, 0, 16, 16, bar);
    c.boxOutline(1, 1, 14, 14, hi);
    for (const k of [5, 10]) {
        c.rect(k, 1, 1, 14, bar);
        c.rect(1, k, 14, 1, bar);
    }
    if (isTrial) {
        // Glowing copper/amber trial keyhole center
        c.rect(6, 5, 4, 6, [154, 86, 52]);
        c.rect(7, 6, 2, 3, glow);
        c.put(7, 9, [255, 224, 136]);
    } else {
        // Corner skull rivets & center cross
        for (const [rx, ry] of [[2, 2], [13, 2], [2, 13], [13, 13]]) c.put(rx, ry, glow);
    }
    return enforceBinaryAlpha(c);
}

function texIronBarsOrChain(rng, isChain) {
    const c = makeCanvas(16, 16);
    const iron = [122, 126, 134];
    const hi = [182, 188, 198];
    const dk = [62, 66, 74];
    if (isChain) {
        for (const [y0, h] of [[1, 4], [5, 4], [9, 4], [13, 3]]) {
            c.rect(6, y0, 4, h, iron);
            c.rect(7, y0 + 1, 2, Math.max(1, h - 2), [0, 0, 0], 0);
            c.put(6, y0, hi);
            c.put(9, y0 + h - 1, dk);
        }
        c.rect(7, 4, 2, 2, hi);
        c.rect(7, 8, 2, 2, iron);
        c.rect(7, 12, 2, 2, hi);
        return enforceBinaryAlpha(c);
    }
    // Iron bars: solid vertical rod at x=7..8 plus crossbars
    c.rect(7, 0, 2, 16, iron);
    c.rect(7, 0, 1, 16, hi);
    c.rect(2, 0, 1, 16, dk);
    c.rect(13, 0, 1, 16, dk);
    for (const ry of [3, 8, 13]) {
        c.rect(0, ry, 16, 1, iron);
        c.put(7, ry, hi);
    }
    return enforceBinaryAlpha(c);
}

function texSculk(rng, kind) {
    const c = makeCanvas(16, 16);
    const deep = [8, 24, 34];
    const mid = [16, 48, 62];
    const cyan = [32, 184, 196];
    const bright = [118, 242, 244];
    const bone = [212, 206, 188];

    if (kind === 'vein') {
        for (const [x0, y0, x1, y1] of [[1, 3, 7, 7], [7, 7, 14, 3], [7, 7, 4, 14], [8, 8, 13, 13]]) {
            c.line(x0, y0, x1, y1, mid);
            c.put(x1, y1, cyan);
        }
        c.disc(7.5, 7.5, 2.5, deep);
        c.rect(7, 7, 2, 2, bright);
        return enforceBinaryAlpha(c);
    }
    if (kind === 'sculk') {
        c.fill(deep);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(deep, (rng() - 0.5) * 14));
        for (const [cx, cy] of [[3, 3], [11, 2], [7, 8], [2, 12], [12, 13]]) {
            c.rect(cx, cy, 2, 2, cyan);
            c.put(cx, cy, bright);
        }
        return c.toPNG();
    }
    if (kind === 'catalyst') {
        c.fill(bone);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(bone, (rng() - 0.5) * 14));
        c.rect(0, 0, 16, 4, deep);
        c.rect(3, 6, 10, 7, deep);
        c.rect(5, 8, 6, 3, cyan);
        c.put(6, 9, bright);
        c.put(9, 9, bright);
        return c.toPNG();
    }
    if (kind === 'shrieker') {
        // Textured dark sculk base (y=9..15), carved curved bone-ivory acoustic ribs/horns (y=1..9), swirling soul-cyan vortex
        c.fill(deep);
        for (let y = 9; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const n = ((x * 3 + y * 5) % 7 === 0) ? mid : deep;
                c.put(x, y, shadeRgb(n, (rng() - 0.5) * 14));
            }
        }
        c.rect(2, 11, 2, 2, cyan);
        c.rect(12, 12, 2, 2, cyan);
        c.rect(0, 9, 16, 2, [148, 142, 124]);
        c.rect(0, 8, 16, 1, [218, 212, 192]);
        // Curved bone acoustic ribs/horns framing soul vortex
        const marrow = [118, 108, 92];
        const boneHi = [238, 234, 216];
        const boneMd = [186, 180, 160];
        for (const [hx, dir] of [[1, 1], [14, -1]]) {
            c.rect(hx, 3, 2, 6, boneMd);
            c.put(hx + dir, 2, boneHi);
            c.put(hx + dir * 2, 1, boneHi);
            c.put(hx, 5, marrow);
        }
        c.rect(4, 2, 2, 6, boneMd);
        c.rect(10, 2, 2, 6, boneMd);
        c.put(4, 1, boneHi);
        c.put(11, 1, boneHi);
        // Swirling soul-cyan inner vortex
        c.disc(7.5, 5.5, 2.8, [24, 148, 164]);
        c.rect(6, 4, 4, 3, [58, 212, 222]);
        c.put(7, 4, [142, 246, 248]);
        c.put(8, 5, [222, 255, 254]);
        c.put(6, 6, [142, 246, 248]);
        return c.toPNG();
    }
    // sensor or calibrated_sculk_sensor
    c.fill(deep);
    for (let y = 7; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const col = ((x + y * 2) % 5 === 0) ? [22, 62, 78] : mid;
            c.put(x, y, shadeRgb(col, (rng() - 0.5) * 14));
        }
    }
    c.boxOutline(0, 7, 16, 9, deep);
    // Bone-ivory corner speckles or bronze/gold calibration trim
    if (kind === 'calibrated') {
        c.rect(0, 7, 16, 2, [148, 108, 44]);
        c.rect(2, 7, 12, 1, [196, 154, 68]);
        c.put(4, 7, [232, 196, 104]);
        c.put(11, 7, [232, 196, 104]);
        c.rect(2, 12, 2, 2, [196, 154, 68]);
        c.rect(12, 12, 2, 2, [196, 154, 68]);
    } else {
        for (const [bx, by] of [[1, 8], [14, 8], [1, 14], [14, 14]]) c.put(bx, by, [216, 210, 190]);
        c.rect(4, 10, 2, 2, cyan);
        c.rect(10, 11, 2, 2, cyan);
    }
    // Curved glowing cyan sensory tendrils waving above
    for (const [tx, bend] of [[2, 1], [12, -1]]) {
        c.rect(tx, 4, 2, 3, [22, 112, 128]);
        c.put(tx + bend, 3, cyan);
        c.put(tx + bend, 2, [104, 236, 238]);
        c.put(tx, 1, [192, 254, 252]);
    }
    if (kind === 'calibrated') {
        // Faceted amethyst calibration crystal spire rising from center
        c.rect(6, 3, 4, 5, [92, 42, 148]);
        c.rect(6, 2, 3, 5, [138, 68, 196]);
        c.rect(7, 1, 2, 4, [184, 116, 236]);
        c.put(7, 0, [228, 178, 255]);
        c.put(7, 2, [250, 232, 255]);
        c.put(8, 1, [228, 178, 255]);
    } else {
        for (const tx of [6, 9]) {
            c.rect(tx, 3, 2, 4, cyan);
            c.put(tx, 2, bright);
        }
    }
    return c.toPNG();
}

function texDaylightDetector(rng) {
    const c = makeCanvas(16, 16);
    paintWoodPlanks(c, rng, [156, 118, 72]);
    c.boxOutline(0, 0, 16, 16, [98, 68, 38]);
    // 3x3 quartz photocell grid
    c.rect(2, 2, 12, 12, [68, 74, 84]);
    for (const py of [3, 7, 11]) {
        for (const px of [3, 7, 11]) {
            c.rect(px, py, 3, 3, [196, 212, 228]);
            c.put(px, py, [232, 242, 252]);
        }
    }
    return c.toPNG();
}

function texTargetBlock(rng) {
    const c = makeCanvas(16, 16);
    const cream = [228, 206, 174];
    const red = [194, 44, 40];
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const r = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
            const isRed = r < 2.1 || (r >= 4.2 && r < 6.1);
            c.put(x, y, shadeRgb(isRed ? red : cream, (rng() - 0.5) * 14));
        }
    }
    return c.toPNG();
}

function texNoteOrJukebox(rng, isJukebox) {
    const c = makeCanvas(16, 16);
    const wood = isJukebox ? [108, 66, 46] : [132, 88, 56];
    paintWoodPlanks(c, rng, wood);
    c.boxOutline(0, 0, 16, 16, shadeRgb(wood, -32));
    if (isJukebox) {
        c.boxOutline(3, 3, 10, 10, [146, 94, 62]);
        c.rect(4, 7, 8, 2, [24, 22, 26]);
    } else {
        c.rect(3, 3, 10, 10, shadeRgb(wood, -14));
        c.rect(6, 5, 4, 6, [48, 32, 22]);
    }
    return c.toPNG();
}

function texRespawnAnchor(rng) {
    const c = makeCanvas(16, 16);
    c.fill([28, 20, 42]);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb([28, 20, 42], (rng() - 0.5) * 14));
    c.boxOutline(0, 0, 16, 16, [58, 42, 84]);
    // Portal charge slots & gold trim
    c.rect(2, 4, 12, 8, [44, 28, 68]);
    c.rect(3, 5, 10, 6, [156, 58, 232]);
    c.rect(5, 6, 6, 4, [216, 134, 255]);
    c.rect(1, 3, 14, 1, [204, 164, 64]);
    c.rect(1, 12, 14, 1, [204, 164, 64]);
    return c.toPNG();
}

function texRedstoneLampOff(rng) {
    const c = makeCanvas(16, 16);
    const frame = [78, 44, 22];
    const amber = [118, 68, 34];
    c.fill(amber);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(amber, (rng() - 0.5) * 16));
    c.boxOutline(0, 0, 16, 16, frame);
    c.line(0, 0, 15, 15, frame);
    c.line(15, 0, 0, 15, frame);
    c.boxOutline(4, 4, 8, 8, [146, 92, 44]);
    return c.toPNG();
}

function texSponge(rng, wet) {
    const c = makeCanvas(16, 16);
    const base = wet ? [156, 152, 48] : [208, 198, 72];
    const pore = wet ? [86, 84, 26] : [138, 122, 34];
    const hi = wet ? [178, 174, 64] : [232, 222, 98];
    paintSpeckledField(c, rng, base, hi, base, 20);
    for (const [px, py] of [[2, 2], [9, 3], [5, 7], [12, 8], [2, 12], [9, 13]]) {
        c.rect(px, py, 2, 2, pore);
        c.put(px + 2, py + 1, hi);
    }
    return c.toPNG();
}

function texHoneyOrSlime(rng, isSlime) {
    const c = makeCanvas(16, 16);
    const outer = isSlime ? [116, 194, 92] : [234, 164, 46];
    const core = isSlime ? [138, 222, 108] : [252, 204, 78];
    c.fill(outer, 210);
    c.rect(2, 2, 12, 12, core, 235);
    c.boxOutline(2, 2, 12, 12, shadeRgb(core, 22), 245);
    c.rect(4, 4, 3, 2, [255, 255, 235], 240);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = c.get(x, y);
        c.put(x, y, shadeRgb(p, (rng() - 0.5) * 10), p[3]);
    }
    return c.toPNG();
}

function texHoneycombBlock(rng) {
    const c = makeCanvas(16, 16);
    const wax = [226, 146, 38];
    const ridge = [248, 188, 66];
    const cell = [184, 102, 22];
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const hex = ((x + (y >> 2) * 2) % 4 === 0 || y % 4 === 0) ? ridge : ((x + y) % 4 === 2) ? cell : wax;
            c.put(x, y, shadeRgb(hex, (rng() - 0.5) * 14));
        }
    }
    return c.toPNG();
}

function texHayOrKelpBlock(rng, isKelp) {
    const c = makeCanvas(16, 16);
    if (isKelp) {
        paintSpeckledField(c, rng, [44, 66, 34], [58, 86, 44], [28, 44, 22], 32);
        c.rect(0, 6, 16, 2, [196, 188, 164]);
        return c.toPNG();
    }
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        c.put(x, y, shadeRgb(x % 2 === 0 ? [196, 168, 48] : [172, 144, 38], (rng() - 0.5) * 16));
    }
    c.rect(0, 3, 16, 2, [172, 44, 36]);
    c.rect(0, 11, 16, 2, [172, 44, 36]);
    return c.toPNG();
}

function texBoneBlock(rng) {
    const c = makeCanvas(16, 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        c.put(x, y, shadeRgb(x % 4 === 0 ? [184, 178, 152] : [226, 222, 198], (rng() - 0.5) * 12));
    }
    return c.toPNG();
}

function texScaffolding(rng) {
    const c = makeCanvas(16, 16);
    const bamboo = [194, 168, 82];
    const dark = [138, 114, 48];
    // Corner posts at x=1..2 and x=13..14 + top/bottom rails at y=0..1 and y=14..15
    c.rect(1, 0, 2, 16, bamboo);
    c.rect(13, 0, 2, 16, bamboo);
    c.rect(0, 0, 16, 2, bamboo);
    c.rect(0, 14, 16, 2, dark);
    c.line(2, 2, 13, 13, dark);
    c.line(13, 2, 2, 13, dark);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = c.get(x, y);
        if (p[3] > 0) c.put(x, y, shadeRgb(p, (rng() - 0.5) * 12));
    }
    return enforceBinaryAlpha(c);
}

function texSnifferEggOrFrogspawn(rng, isFrogspawn) {
    const c = makeCanvas(16, 16);
    if (isFrogspawn) {
        for (const [cx, cy] of [[4, 4], [10, 5], [6, 11], [11, 11]]) {
            c.disc(cx, cy, 2.5, [178, 196, 164]);
            c.put(cx, cy, [28, 32, 28]);
        }
        return enforceBinaryAlpha(c);
    }
    // Sniffer egg: curved 3D-shaded terracotta/crimson dinosaur egg shell with organic lichen & verdigris blotches
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const dx = (x - 6.0) / 8.5;
            const dy = (y - 5.5) / 8.5;
            const sphere = Math.max(0, 1 - Math.hypot(dx, dy));
            const base = sphere > 0.65 ? [216, 108, 86] : sphere > 0.42 ? [184, 76, 60] : sphere > 0.22 ? [146, 54, 44] : [104, 38, 34];
            c.put(x, y, shadeRgb(base, (rng() - 0.5) * 16));
        }
    }
    // Organic weathered verdigris-teal blotches
    const blotches = [[3, 3, 2.2], [11, 5, 2.4], [5, 11, 2.5], [12, 12, 1.8]];
    for (const [bx, by, rad] of blotches) {
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const d = Math.hypot(x - bx, y - by);
                if (d < rad + (rng() - 0.5) * 0.8) {
                    const col = d < rad * 0.45 ? [112, 192, 176] : d < rad * 0.8 ? [64, 144, 134] : [42, 102, 96];
                    c.put(x, y, shadeRgb(col, (rng() - 0.5) * 14));
                }
            }
        }
    }
    // Fine dark shell crack lines & speckled lichen highlights
    c.line(6, 2, 8, 6, [68, 24, 22]);
    c.line(8, 6, 11, 8, [68, 24, 22]);
    c.line(3, 8, 6, 10, [78, 28, 26]);
    for (const [lx, ly] of [[2, 5], [9, 2], [7, 13], [14, 9]]) c.put(lx, ly, [152, 212, 186]);
    return c.toPNG();
}

function texSoil(rng, kind) {
    const c = makeCanvas(16, 16);
    if (kind === 'clay') {
        paintSpeckledField(c, rng, [158, 166, 178], [174, 182, 194], [136, 144, 156], 24);
    } else if (kind === 'dirt_path') {
        paintSpeckledField(c, rng, [148, 122, 68], [168, 140, 82], [118, 94, 48], 28);
    } else if (kind === 'gravel' || kind === 'suspicious_gravel') {
        paintSpeckledField(c, rng, [130, 128, 126], [162, 158, 154], [94, 92, 90], 42);
        if (kind === 'suspicious_gravel') {
            c.line(4, 3, 10, 6, [74, 70, 68]);
            c.line(10, 6, 12, 12, [74, 70, 68]);
        }
    } else if (kind === 'moss_block') {
        paintSpeckledField(c, rng, [92, 134, 48], [122, 168, 66], [58, 92, 28], 38);
    } else if (kind === 'mycelium') {
        paintSpeckledField(c, rng, [112, 98, 108], [134, 118, 128], [84, 72, 82], 32);
        c.rect(0, 0, 16, 3, [122, 104, 118]);
    } else if (kind === 'sand' || kind === 'suspicious_sand') {
        paintSpeckledField(c, rng, [222, 206, 158], [236, 222, 178], [198, 180, 132], 26);
        if (kind === 'suspicious_sand') {
            c.line(3, 4, 9, 7, [156, 136, 92]);
            c.line(9, 7, 12, 12, [156, 136, 92]);
        }
    } else if (kind === 'red_sand') {
        paintSpeckledField(c, rng, [192, 102, 42], [216, 124, 58], [158, 76, 28], 28);
    } else if (kind === 'rooted_dirt') {
        paintSpeckledField(c, rng, [134, 94, 62], [156, 114, 78], [98, 66, 42], 24);
        c.line(2, 1, 8, 9, [158, 114, 72]);
        c.line(8, 9, 13, 14, [112, 74, 44]);
        c.line(12, 2, 6, 13, [144, 102, 64]);
    } else if (kind === 'soul_sand') {
        paintSpeckledField(c, rng, [82, 62, 50], [98, 76, 62], [58, 42, 34], 24);
        // Subtle ghostly soul faces
        for (const [fx, fy] of [[2, 2], [9, 8]]) {
            c.rect(fx, fy, 5, 5, [62, 46, 36]);
            c.put(fx + 1, fy + 1, [38, 26, 22]);
            c.put(fx + 3, fy + 1, [38, 26, 22]);
            c.rect(fx + 1, fy + 3, 3, 1, [38, 26, 22]);
        }
    } else {
        // soul_soil
        paintSpeckledField(c, rng, [72, 54, 44], [88, 68, 56], [48, 36, 28], 28);
        c.line(1, 4, 14, 6, [54, 40, 32]);
        c.line(2, 11, 13, 13, [54, 40, 32]);
    }
    return c.toPNG();
}

// ---------- Additional Machine / Workstation / Fixture Textures ----------

function texWorkstationOrFixture(rng, name) {
    const c = makeCanvas(16, 16);
    if (name === 'anvil' || name === 'chipped_anvil' || name === 'damaged_anvil') {
        paintSmoothStone(c, rng, [70, 72, 78]);
        if (name !== 'anvil') c.line(2, 3, 8, 9, [34, 36, 40]);
        if (name === 'damaged_anvil') {
            c.line(11, 2, 6, 13, [26, 28, 32]);
            c.line(3, 11, 13, 13, [26, 28, 32]);
        }
        return c.toPNG();
    }
    if (name === 'barrel') {
        paintWoodPlanks(c, rng, [132, 94, 56], {horizontal: false, plankRows: [0, 4, 8, 12]});
        c.rect(0, 2, 16, 2, [68, 70, 76]);
        c.rect(0, 12, 16, 2, [68, 70, 76]);
        return c.toPNG();
    }
    if (name === 'bee_nest') {
        for (let y = 0; y < 16; y++) {
            const band = y % 4 === 0 ? [168, 118, 42] : y % 4 === 1 ? [234, 186, 88] : [212, 158, 66];
            for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(band, (rng() - 0.5) * 14));
        }
        c.rect(5, 6, 6, 5, [62, 40, 18]);
        return c.toPNG();
    }
    if (name === 'beehive') {
        paintWoodPlanks(c, rng, [186, 146, 88]);
        c.rect(3, 4, 10, 2, [58, 42, 24]);
        c.rect(3, 10, 10, 2, [58, 42, 24]);
        return c.toPNG();
    }
    if (name === 'bell') {
        c.fill([224, 186, 64]);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb([224, 186, 64], (rng() - 0.5) * 16));
        c.boxOutline(0, 0, 16, 16, [158, 124, 34]);
        c.rect(2, 2, 2, 12, [252, 224, 112]);
        return c.toPNG();
    }
    if (name === 'blast_furnace') {
        paintSmoothStone(c, rng, [104, 106, 112]);
        c.rect(2, 2, 12, 4, [62, 64, 70]);
        for (let x = 3; x <= 11; x += 2) c.rect(x, 3, 1, 2, [26, 28, 32]);
        c.rect(3, 8, 10, 7, [24, 26, 30]);
        return c.toPNG();
    }
    if (name === 'bookshelf') {
        paintWoodPlanks(c, rng, [158, 120, 74]);
        const spines = [[178, 52, 48], [52, 118, 174], [86, 154, 62], [198, 154, 48], [148, 86, 172]];
        for (const sy of [1, 9]) {
            c.rect(1, sy, 14, 6, [44, 32, 20]);
            for (let bx = 1; bx < 15; bx += 3) {
                const col = spines[(bx + sy) % spines.length];
                c.rect(bx, sy, 2, 6, col);
                c.rect(bx, sy + 1, 2, 1, [236, 222, 162]);
            }
        }
        return c.toPNG();
    }
    if (name === 'brewing_stand') {
        paintSmoothStone(c, rng, [96, 98, 104]);
        c.rect(7, 2, 2, 12, [218, 164, 58]);
        c.rect(4, 9, 8, 2, [142, 146, 156]);
        return c.toPNG();
    }
    if (name === 'cartography_table') {
        paintWoodPlanks(c, rng, [86, 58, 36]);
        c.rect(2, 2, 12, 12, [224, 206, 162]);
        c.rect(4, 4, 4, 4, [112, 164, 88]);
        c.rect(9, 6, 3, 5, [86, 138, 188]);
        return c.toPNG();
    }
    if (name === 'cauldron' || name === 'hopper') {
        paintSmoothStone(c, rng, [78, 82, 88]);
        c.rect(0, 0, 16, 3, [96, 100, 108]);
        for (const rx of [2, 13]) c.put(rx, 5, [126, 130, 138]);
        return c.toPNG();
    }
    if (name === 'water_cauldron') {
        paintSpeckledField(c, rng, [48, 104, 204], [76, 144, 238], [32, 74, 164], 32);
        return c.toPNG();
    }
    if (name === 'lava_cauldron') {
        paintSpeckledField(c, rng, [218, 92, 24], [248, 186, 52], [156, 44, 16], 36);
        return c.toPNG();
    }
    if (name === 'powder_snow_cauldron') {
        paintSpeckledField(c, rng, [232, 242, 248], [248, 252, 255], [198, 218, 234], 26);
        return c.toPNG();
    }
    if (name === 'chiseled_bookshelf') {
        paintWoodPlanks(c, rng, [156, 118, 70]);
        for (const sy of [2, 9]) for (const sx of [2, 6, 10]) c.rect(sx, sy, 3, 5, [46, 32, 18]);
        return c.toPNG();
    }
    if (name === 'composter') {
        paintWoodPlanks(c, rng, [138, 102, 60]);
        c.rect(0, 3, 16, 2, [96, 68, 38]);
        c.rect(0, 11, 16, 2, [96, 68, 38]);
        return c.toPNG();
    }
    if (name === 'conduit') {
        // Carved cream-ivory nautilus shell casing with concentric spiral ridges framing sea-blue/gold Eye of the Sea core
        const shellPal = [[126, 110, 88], [162, 146, 120], [198, 184, 156], [228, 216, 190], [248, 242, 222]];
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const dx = x - 7.5;
                const dy = y - 7.5;
                const r = Math.hypot(dx, dy);
                const spiral = (Math.atan2(dy, dx) + r * 0.55);
                const ridge = Math.sin(spiral * 3) > 0.25 ? 1 : 0;
                const idx = r > 6.5 ? 0 : r > 5.0 ? 1 + ridge : r > 3.5 ? 2 + ridge : 3 + ridge;
                c.put(x, y, shadeRgb(shellPal[Math.min(4, idx)], (rng() - 0.5) * 10));
            }
        }
        c.boxOutline(0, 0, 16, 16, [112, 96, 74]);
        // Golden eye rim & sea-blue Heart of the Sea core
        c.disc(7.5, 7.5, 3.6, [212, 168, 58]);
        c.disc(7.5, 7.5, 2.8, [22, 88, 108]);
        c.rect(6, 6, 4, 4, [52, 178, 194]);
        c.rect(7, 5, 2, 6, [14, 34, 46]);
        c.put(6, 6, [148, 244, 240]);
        c.put(7, 7, [228, 254, 252]);
        return c.toPNG();
    }
    if (name === 'crafter') {
        paintSmoothStone(c, rng, [122, 124, 130]);
        c.rect(3, 3, 10, 5, [34, 36, 42]);
        c.rect(4, 10, 8, 3, [54, 56, 62]);
        c.rect(5, 11, 6, 1, [186, 38, 34]);
        return c.toPNG();
    }
    if (name === 'crafting_table') {
        paintWoodPlanks(c, rng, [154, 114, 68]);
        c.rect(0, 0, 16, 3, [96, 64, 34]);
        c.rect(3, 5, 2, 6, [186, 192, 198]);
        c.rect(9, 5, 4, 2, [124, 130, 138]);
        c.rect(10, 7, 2, 6, [104, 68, 36]);
        return c.toPNG();
    }
    if (name === 'decorated_pot') {
        paintSpeckledField(c, rng, [156, 92, 62], [178, 108, 74], [122, 68, 44], 24);
        c.rect(0, 2, 16, 2, [114, 62, 40]);
        return c.toPNG();
    }
    if (name === 'dispenser' || name === 'dropper') {
        paintCobbleStone(c, rng, [122, 124, 130]);
        if (name === 'dispenser') {
            c.rect(3, 2, 10, 2, [148, 150, 156]);
            c.rect(4, 4, 8, 1, [68, 70, 76]);
            for (let y = 5; y <= 13; y++) {
                for (let x = 3; x <= 12; x++) {
                    const d = Math.hypot((x - 7.5) / 3.3, (y - 9.5) / 3.6);
                    if (d < 0.72) c.put(x, y, d < 0.42 ? [10, 12, 16] : [18, 20, 24]);
                    else if (d < 1.0) c.put(x, y, y > 10 ? [58, 60, 66] : [36, 38, 44]);
                    else if (d < 1.28) c.put(x, y, y > 10 ? [146, 148, 154] : [78, 80, 86]);
                }
            }
        } else {
            c.rect(5, 4, 6, 3, [26, 28, 32]);
            c.rect(6, 8, 4, 4, [20, 22, 26]);
        }
        return c.toPNG();
    }
    if (name === 'enchanting_table') {
        // Faceted obsidian masonry base (y=4..15), draped crimson velvet cloth, gold filigree, cyan diamond corner inlays
        const obs = [[18, 12, 28], [28, 20, 44], [42, 30, 66], [58, 42, 88]];
        for (let y = 4; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const facet = ((x % 5 === 0) || (y % 5 === 4)) ? 0 : ((x + y) % 3 === 0) ? 2 : 1;
                c.put(x, y, shadeRgb(obs[facet], (rng() - 0.5) * 12));
            }
        }
        c.rect(1, 5, 14, 1, obs[3]);
        // Draped crimson velvet altar cloth front flap
        c.rect(0, 0, 16, 5, [156, 32, 42]);
        c.rect(3, 4, 10, 3, [128, 22, 32]);
        c.rect(5, 6, 6, 2, [104, 16, 24]);
        c.rect(2, 1, 12, 2, [194, 52, 58]);
        // Gold filigree trim
        c.rect(0, 4, 3, 1, [226, 184, 66]);
        c.rect(13, 4, 3, 1, [226, 184, 66]);
        c.rect(3, 6, 2, 1, [252, 226, 118]);
        c.rect(11, 6, 2, 1, [252, 226, 118]);
        c.rect(5, 7, 6, 1, [176, 134, 38]);
        // Cyan diamond corner inlays (y=0..4)
        for (const cx of [1, 13]) {
            c.rect(cx, 1, 2, 2, [42, 158, 184]);
            c.put(cx, 1, [98, 222, 244]);
            c.put(cx + 1, 1, [196, 248, 255]);
        }
        return c.toPNG();
    }
    if (name === 'fletching_table') {
        paintWoodPlanks(c, rng, [210, 194, 144]);
        c.rect(0, 0, 16, 3, [156, 136, 90]);
        c.line(3, 12, 12, 4, [118, 84, 48]);
        c.rect(11, 4, 2, 2, [174, 182, 190]);
        return c.toPNG();
    }
    if (name === 'furnace') {
        paintCobbleStone(c, rng, [124, 126, 130]);
        c.rect(3, 3, 10, 3, [38, 40, 44]);
        c.rect(3, 9, 10, 6, [24, 26, 30]);
        return c.toPNG();
    }
    if (name === 'grindstone') {
        paintSmoothStone(c, rng, [136, 138, 144]);
        c.boxOutline(2, 2, 12, 12, [92, 94, 100]);
        return c.toPNG();
    }
    if (name === 'iron_door') {
        paintSmoothStone(c, rng, [198, 202, 208]);
        c.boxOutline(1, 1, 14, 14, [142, 146, 154]);
        c.rect(3, 3, 10, 6, [98, 102, 110]);
        c.rect(7, 3, 2, 6, [198, 202, 208]);
        c.rect(12, 10, 2, 3, [112, 116, 124]);
        return c.toPNG();
    }
    if (name === 'iron_trapdoor') {
        c.boxOutline(0, 0, 16, 16, [168, 172, 180]);
        c.boxOutline(1, 1, 14, 14, [206, 210, 216]);
        c.rect(7, 2, 2, 12, [168, 172, 180]);
        c.rect(2, 7, 12, 2, [168, 172, 180]);
        return enforceBinaryAlpha(c);
    }
    if (name === 'lantern' || name === 'soul_lantern') {
        const isSoul = name === 'soul_lantern';
        const ironDk = [26, 28, 34];
        const ironMd = [44, 48, 58];
        const ironHi = [78, 84, 96];
        const rivet = [108, 114, 128];
        const glassOuter = isSoul ? [24, 118, 134] : [188, 94, 22];
        const glassMid = isSoul ? [42, 174, 188] : [232, 148, 38];
        const glassGlow = isSoul ? [76, 224, 232] : [252, 204, 72];
        const flameCore = isSoul ? [168, 250, 250] : [255, 238, 152];
        const wick = isSoul ? [232, 255, 255] : [255, 252, 226];
        // Outer wrought-iron lantern frame
        c.fill(ironMd);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(ironMd, (rng() - 0.5) * 10));
        c.boxOutline(0, 0, 16, 16, ironDk);
        c.rect(2, 2, 12, 12, glassOuter);
        c.rect(3, 3, 10, 10, glassMid);
        c.rect(4, 4, 8, 8, glassGlow);
        // Outer corner struts & rivets
        for (const [rx, ry] of [[1, 1], [14, 1], [1, 14], [14, 14]]) c.put(rx, ry, rivet);
        // Auto-UV cap collar region: x=6..9, y=7..8
        c.rect(6, 7, 4, 2, ironMd);
        c.rect(6, 7, 4, 1, ironHi);
        c.put(6, 8, ironDk);
        c.put(9, 8, ironDk);
        // Auto-UV lantern body region: x=5..10, y=9..15
        c.rect(5, 9, 6, 7, ironDk);
        c.rect(5, 9, 6, 1, ironHi);
        c.rect(5, 15, 6, 1, ironMd);
        c.put(5, 10, rivet);
        c.put(10, 10, rivet);
        c.put(5, 14, rivet);
        c.put(10, 14, rivet);
        // Glowing glass pane inside body auto-UV (x=6..9, y=10..14)
        c.rect(6, 10, 4, 5, glassOuter);
        c.rect(6, 11, 4, 3, glassMid);
        c.rect(7, 11, 2, 3, glassGlow);
        c.rect(7, 12, 2, 2, flameCore);
        c.put(7, 12, wick);
        c.put(8, 12, wick);
        return c.toPNG();
    }
    if (name === 'lectern') {
        paintWoodPlanks(c, rng, [166, 128, 78]);
        c.boxOutline(0, 0, 16, 16, [114, 82, 46]);
        return c.toPNG();
    }
    if (name === 'loom') {
        paintWoodPlanks(c, rng, [156, 118, 76]);
        c.rect(2, 2, 12, 12, [96, 68, 42]);
        for (let x = 3; x <= 12; x += 2) c.rect(x, 3, 1, 10, [228, 222, 206]);
        c.rect(4, 10, 8, 2, [196, 86, 64]);
        return c.toPNG();
    }
    if (name === 'observer') {
        paintCobbleStone(c, rng, [96, 98, 104]);
        c.rect(3, 5, 3, 3, [26, 26, 30]);
        c.rect(10, 5, 3, 3, [26, 26, 30]);
        c.rect(5, 10, 6, 3, [34, 34, 40]);
        return c.toPNG();
    }
    if (name === 'piston') {
        // Composite cobblestone piston housing (y=6..15), riveted dark-iron collar (y=4..5), planked wood head (y=0..3)
        paintCobbleStone(c, rng, [114, 116, 122]);
        c.rect(0, 4, 16, 2, [68, 72, 80]);
        c.rect(0, 4, 16, 1, [112, 118, 128]);
        for (const rx of [2, 6, 10, 14]) c.put(rx, 5, [42, 44, 50]);
        for (let y = 0; y < 4; y++) {
            for (let x = 0; x < 16; x++) {
                const grain = Math.sin((x + y * 2.1) * 0.7) * 8 + (rng() - 0.5) * 12;
                const base = y === 3 ? [114, 82, 44] : y === 0 ? [188, 150, 96] : [164, 126, 78];
                c.put(x, y, shadeRgb(base, grain));
            }
        }
        return c.toPNG();
    }
    if (name === 'piston_head') {
        // Beveled oak-plank push-plate face framed by reinforced iron corner brackets & central metallic drive socket
        paintWoodPlanks(c, rng, [168, 130, 80]);
        c.boxOutline(0, 0, 16, 16, [118, 86, 46]);
        c.rect(1, 1, 14, 1, [198, 158, 102]);
        const ironDk = [64, 68, 76];
        const ironMd = [104, 110, 120];
        const ironHi = [148, 154, 164];
        for (const [bx, by] of [[0, 0], [13, 0], [0, 13], [13, 13]]) {
            c.rect(bx, by, 3, 3, ironMd);
            c.put(bx, by, ironHi);
            c.put(bx + 2, by + 2, ironDk);
        }
        // Central metallic drive rod socket
        c.rect(5, 5, 6, 6, ironDk);
        c.rect(6, 6, 4, 4, ironMd);
        c.put(6, 6, ironHi);
        c.put(7, 6, ironHi);
        c.rect(7, 7, 2, 2, [42, 44, 50]);
        return c.toPNG();
    }
    if (name === 'sticky_piston' || name === 'moving_piston') {
        if (name === 'moving_piston') {
            paintSmoothStone(c, rng, [84, 86, 92]);
            c.rect(5, 5, 6, 6, [148, 118, 72]);
            return c.toPNG();
        }
        paintWoodPlanks(c, rng, [176, 144, 92]);
        c.boxOutline(0, 0, 16, 16, [126, 98, 58]);
        c.rect(2, 2, 12, 12, [122, 184, 72]);
        return c.toPNG();
    }
    if (name === 'repeater' || name === 'comparator') {
        paintSmoothStone(c, rng, [152, 150, 150]);
        const trace = [128, 26, 24];
        if (name === 'repeater') {
            c.rect(7, 2, 2, 12, trace);
        } else {
            c.rect(3, 11, 2, 2, trace);
            c.rect(11, 11, 2, 2, trace);
            c.rect(7, 2, 2, 7, trace);
        }
        return c.toPNG();
    }
    if (name === 'smithing_table') {
        paintWoodPlanks(c, rng, [92, 58, 44]);
        c.rect(0, 0, 16, 4, [54, 56, 64]);
        c.rect(4, 6, 4, 2, [170, 176, 184]);
        c.rect(5, 8, 2, 5, [126, 88, 52]);
        return c.toPNG();
    }
    if (name === 'smoker') {
        paintWoodPlanks(c, rng, [112, 82, 52], {horizontal: false, plankRows: [0, 5, 11]});
        c.rect(2, 2, 12, 12, [120, 118, 114]);
        c.rect(4, 6, 8, 7, [26, 26, 30]);
        return c.toPNG();
    }
    if (name === 'stonecutter') {
        paintSmoothStone(c, rng, [134, 136, 140]);
        c.rect(2, 5, 12, 2, [44, 46, 52]);
        c.rect(4, 2, 8, 3, [188, 194, 202]);
        return c.toPNG();
    }
    if (name === 'ochre_froglight' || name === 'pearlescent_froglight' || name === 'verdant_froglight') {
        const pal = name === 'ochre_froglight'
            ? [[236, 202, 108], [254, 244, 202]]
            : name === 'pearlescent_froglight'
                ? [[224, 186, 228], [252, 240, 252]]
                : [[148, 218, 166], [228, 254, 232]];
        c.fill(pal[0]);
        c.rect(3, 3, 10, 10, pal[1]);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(c.get(x, y), (rng() - 0.5) * 14));
        return c.toPNG();
    }
    if (name === 'melon') {
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
            c.put(x, y, shadeRgb(x % 4 === 0 ? [72, 108, 28] : [132, 174, 52], (rng() - 0.5) * 14));
        }
        return c.toPNG();
    }
    // pumpkin
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        c.put(x, y, shadeRgb(x % 4 === 0 ? [156, 82, 20] : [208, 122, 32], (rng() - 0.5) * 14));
    }
    return c.toPNG();
}

// ---------- Explicit 207-Target Dispatch ----------

function buildTargetRegistry() {
    const map = new Map();
    const reg = (name, recipe, fn) => map.set(name, {recipe, fn});

    // Saplings & potted saplings
    for (const sp of ['acacia', 'birch', 'cherry', 'dark_oak', 'jungle', 'oak', 'spruce']) {
        reg(`${sp}_sapling`, `flora-sapling-${sp}`, (rng) => texSapling(rng, sp));
        reg(`potted_${sp}_sapling`, `flora-potted-sapling-${sp}`, (rng) => texSapling(rng, sp));
    }
    reg('bamboo_sapling', 'flora-bamboo-sapling', texBambooSapling);

    // Azalea & foliage
    reg('azalea', 'flora-azalea-bush', (rng) => texAzalea(rng, false, false));
    reg('flowering_azalea', 'flora-flowering-azalea-bush', (rng) => texAzalea(rng, true, false));
    reg('azalea_leaves', 'foliage-azalea-leaves', (rng) => texAzalea(rng, false, true));
    reg('flowering_azalea_leaves', 'foliage-flowering-azalea-leaves', (rng) => texAzalea(rng, true, true));

    // Ferns, grasses, vines, aquatic, plants
    reg('fern', 'flora-fern-tinted-carrier', (rng) => texFern(rng, true));
    reg('large_fern', 'flora-large-fern', (rng) => texFern(rng, false));
    reg('potted_fern', 'flora-potted-fern', (rng) => texFern(rng, false));
    reg('tall_grass', 'flora-tall-grass-tinted-carrier', texTallGrass);
    reg('dead_bush', 'flora-dead-bush', texDeadBush);
    reg('cactus', 'flora-cactus-ribbed', texCactus);
    reg('seagrass', 'flora-aquatic-seagrass', (rng) => texAquaticPlant(rng, 'seagrass'));
    reg('tall_seagrass', 'flora-aquatic-tall-seagrass', (rng) => texAquaticPlant(rng, 'tall_seagrass'));
    reg('kelp', 'flora-aquatic-kelp-tip', (rng) => texAquaticPlant(rng, 'kelp'));
    reg('kelp_plant', 'flora-aquatic-kelp-stalk', (rng) => texAquaticPlant(rng, 'kelp_plant'));
    reg('sea_pickle', 'flora-aquatic-sea-pickle', (rng) => texAquaticPlant(rng, 'sea_pickle'));
    reg('sugar_cane', 'flora-sugar-cane', texSugarCane);
    reg('vine', 'flora-hanging-vine', (rng) => texVineOrLichen(rng, false));
    reg('glow_lichen', 'flora-glow-lichen', (rng) => texVineOrLichen(rng, true));
    reg('hanging_roots', 'flora-hanging-roots-v2', texHangingRoots);
    reg('spore_blossom', 'flora-spore-blossom', texSporeBlossom);
    reg('big_dripleaf', 'flora-big-dripleaf', (rng) => texDripleaf(rng, false));
    reg('small_dripleaf', 'flora-small-dripleaf', (rng) => texDripleaf(rng, true));
    reg('chorus_plant', 'flora-chorus-plant', (rng) => texChorus(rng, false));
    reg('chorus_flower', 'flora-chorus-flower', (rng) => texChorus(rng, true));
    reg('pink_petals', 'flora-pink-petals', texPinkPetals);
    reg('sweet_berry_bush', 'flora-sweet-berry-bush', texSweetBerryBush);
    reg('pitcher_plant', 'flora-pitcher-plant', texPitcherPlant);
    reg('cave_vines', 'flora-cave-vines-tip', (rng) => texCaveVines(rng, false));
    reg('cave_vines_plant', 'flora-cave-vines-stalk', (rng) => texCaveVines(rng, true));

    // Flowers
    for (const fl of ['cornflower', 'orange_tulip', 'pink_tulip', 'red_tulip', 'white_tulip', 'oxeye_daisy', 'wither_rose', 'lilac', 'peony', 'rose_bush', 'sunflower', 'torchflower']) {
        reg(fl, `flora-flower-${fl.replace(/_/g, '-')}`, (rng) => texFlower(rng, fl));
    }

    // Crops
    for (const cr of ['wheat', 'carrots', 'potatoes', 'beetroots', 'nether_wart', 'pitcher_crop', 'torchflower_crop']) {
        reg(cr, `crop-${cr.replace(/_/g, '-')}`, (rng) => texCrop(rng, cr));
    }

    // Nether flora, mushrooms, roots
    reg('crimson_roots', 'flora-crimson-roots-v2', (rng) => texNetherSproutOrRoot(rng, true));
    reg('nether_sprouts', 'flora-nether-sprouts', (rng) => texNetherSproutOrRoot(rng, false));
    reg('twisting_vines', 'flora-twisting-vines-tip', (rng) => texNetherVine(rng, true, false));
    reg('twisting_vines_plant', 'flora-twisting-vines-stalk', (rng) => texNetherVine(rng, true, true));
    reg('weeping_vines', 'flora-weeping-vines-tip', (rng) => texNetherVine(rng, false, false));
    reg('weeping_vines_plant', 'flora-weeping-vines-stalk', (rng) => texNetherVine(rng, false, true));
    reg('brown_mushroom_block', 'mushroom-brown-cap', (rng) => texMushroomBlock(rng, 'brown'));
    reg('red_mushroom_block', 'mushroom-red-spotted-cap', (rng) => texMushroomBlock(rng, 'red'));
    reg('mushroom_stem', 'mushroom-fibrous-stem', (rng) => texMushroomBlock(rng, 'stem'));
    reg('nether_wart_block', 'nether-wart-block', (rng) => texWartBlock(rng, false));
    reg('warped_wart_block', 'warped-wart-block', (rng) => texWartBlock(rng, true));
    reg('mangrove_roots', 'foliage-mangrove-roots', (rng) => texMangroveRoots(rng, false));
    reg('muddy_mangrove_roots', 'foliage-muddy-mangrove-roots', (rng) => texMangroveRoots(rng, true));

    // 5 Corals x 4 variants x living/dead (40 targets)
    for (const sp of ['tube', 'brain', 'bubble', 'fire', 'horn']) {
        for (const dead of [false, true]) {
            const pfx = dead ? `dead_${sp}` : sp;
            const state = dead ? 'dead' : 'living';
            reg(`${pfx}_coral_block`, `coral-${state}-${sp}-block`, (rng) => texCoralBlock(rng, sp, dead));
            reg(`${pfx}_coral`, `coral-${state}-${sp}-sprig`, (rng) => texCoralCutout(rng, sp, dead, 'sprig'));
            reg(`${pfx}_coral_fan`, `coral-${state}-${sp}-fan`, (rng) => texCoralCutout(rng, sp, dead, 'fan'));
            reg(`${pfx}_coral_wall_fan`, `coral-${state}-${sp}-wall-fan`, (rng) => texCoralCutout(rng, sp, dead, 'wall_fan'));
        }
    }

    // Command, structure, jigsaw, spawners, bars, sculk
    reg('command_block', 'machine-command-block', (rng) => texCommandBlock(rng, 'impulse'));
    reg('chain_command_block', 'machine-chain-command-block', (rng) => texCommandBlock(rng, 'chain'));
    reg('repeating_command_block', 'machine-repeating-command-block', (rng) => texCommandBlock(rng, 'repeating'));
    reg('structure_block', 'machine-structure-block', (rng) => texStructureBlock(rng, false));
    reg('structure_void', 'machine-structure-void-cutout', (rng) => texStructureBlock(rng, true));
    reg('jigsaw', 'machine-jigsaw-block', texJigsaw);
    reg('spawner', 'dungeon-monster-spawner-cage', (rng) => texSpawnerCage(rng, false));
    reg('trial_spawner', 'dungeon-trial-spawner-cage', (rng) => texSpawnerCage(rng, true));
    reg('iron_bars', 'fixture-iron-bars-cutout', (rng) => texIronBarsOrChain(rng, false));
    reg('chain', 'fixture-iron-chain-cutout', (rng) => texIronBarsOrChain(rng, true));
    reg('sculk', 'sculk-deep-tissue', (rng) => texSculk(rng, 'sculk'));
    reg('sculk_vein', 'sculk-creeping-vein', (rng) => texSculk(rng, 'vein'));
    reg('sculk_catalyst', 'sculk-catalyst-frame', (rng) => texSculk(rng, 'catalyst'));
    reg('sculk_sensor', 'sculk-sensor-tendrils', (rng) => texSculk(rng, 'sensor'));
    reg('calibrated_sculk_sensor', 'sculk-calibrated-sensor-amethyst', (rng) => texSculk(rng, 'calibrated'));
    reg('sculk_shrieker', 'sculk-shrieker-jaws', (rng) => texSculk(rng, 'shrieker'));

    // Utility, lights, natural, soils
    reg('daylight_detector', 'machine-daylight-detector', texDaylightDetector);
    reg('target', 'machine-target-bullseye', texTargetBlock);
    reg('note_block', 'machine-note-block', (rng) => texNoteOrJukebox(rng, false));
    reg('jukebox', 'machine-jukebox', (rng) => texNoteOrJukebox(rng, true));
    reg('respawn_anchor', 'machine-respawn-anchor', texRespawnAnchor);
    reg('redstone_lamp', 'machine-redstone-lamp-off', texRedstoneLampOff);
    reg('sponge', 'natural-sponge-dry', (rng) => texSponge(rng, false));
    reg('wet_sponge', 'natural-sponge-wet', (rng) => texSponge(rng, true));
    reg('honey_block', 'natural-honey-block', (rng) => texHoneyOrSlime(rng, false));
    reg('slime_block', 'natural-slime-block', (rng) => texHoneyOrSlime(rng, true));
    reg('honeycomb_block', 'natural-honeycomb-block', texHoneycombBlock);
    reg('hay_block', 'natural-hay-block', (rng) => texHayOrKelpBlock(rng, false));
    reg('dried_kelp_block', 'natural-dried-kelp-block', (rng) => texHayOrKelpBlock(rng, true));
    reg('bone_block', 'natural-bone-block', texBoneBlock);
    reg('scaffolding', 'machine-scaffolding-bamboo', texScaffolding);
    reg('sniffer_egg', 'natural-sniffer-egg', (rng) => texSnifferEggOrFrogspawn(rng, false));
    reg('frogspawn', 'natural-frogspawn-cutout', (rng) => texSnifferEggOrFrogspawn(rng, true));

    for (const soil of ['clay', 'dirt_path', 'gravel', 'moss_block', 'mycelium', 'red_sand', 'rooted_dirt', 'sand', 'soul_sand', 'soul_soil', 'suspicious_gravel', 'suspicious_sand']) {
        reg(soil, `terrain-${soil.replace(/_/g, '-')}`, (rng) => texSoil(rng, soil));
    }

    // Remaining workstations, fixtures, gourds, froglights
    for (const wk of [
        'anvil', 'chipped_anvil', 'damaged_anvil', 'barrel', 'bee_nest', 'beehive', 'bell',
        'blast_furnace', 'bookshelf', 'brewing_stand', 'cartography_table', 'cauldron',
        'water_cauldron', 'lava_cauldron', 'powder_snow_cauldron', 'chiseled_bookshelf',
        'composter', 'conduit', 'crafter', 'crafting_table', 'decorated_pot', 'dispenser',
        'dropper', 'enchanting_table', 'fletching_table', 'furnace', 'grindstone',
        'hopper', 'iron_door', 'iron_trapdoor', 'lantern', 'soul_lantern', 'lectern',
        'loom', 'observer', 'piston', 'sticky_piston', 'piston_head', 'moving_piston',
        'repeater', 'comparator', 'smithing_table', 'smoker', 'stonecutter',
        'ochre_froglight', 'pearlescent_froglight', 'verdant_froglight', 'melon', 'pumpkin',
    ]) {
        reg(wk, `block-upgrade-${wk.replace(/_/g, '-')}`, (rng) => texWorkstationOrFixture(rng, wk));
    }

    return map;
}

// ---------- Main Export ----------

export function buildCoreUpgradeFloraMachines({outDir = loadConfig().outDir} = {}) {
    const shard = JSON.parse(readFileSync(SHARD_PATH, 'utf8'));
    const protectedSet = new Set(shard.protectedTargets || []);
    const registry = buildTargetRegistry();
    const lineage = {};
    let diffuseCount = 0;
    let pbrCount = 0;

    for (const entry of shard.entries) {
        const {target, width, height} = entry;
        if (protectedSet.has(target)) {
            throw new Error(`Refusing to overwrite protected target: ${target}`);
        }
        const base = basename(target, '.png');
        const spec = registry.get(base);
        if (!spec) {
            throw new Error(`Missing texture generator for target: ${target}`);
        }
        if (/generic_|placeholder/i.test(spec.recipe)) {
            throw new Error(`Invalid recipe '${spec.recipe}' for ${target}`);
        }

        const rng = makeRng(target);
        const bytes = spec.fn(rng);
        const decoded = decodePNG(bytes);
        if (decoded.width !== width || decoded.height !== height) {
            throw new Error(`Dimension mismatch on ${target}: expected ${width}x${height}, got ${decoded.width}x${decoded.height}`);
        }

        const dest = containedPath(outDir, target);
        mkdirSync(dirname(dest), {recursive: true});
        writeFileSync(dest, bytes);
        lineage[target] = {producer: PRODUCER, recipe: spec.recipe};
        diffuseCount++;

        const pbr = buildPbrCompanions(base, decoded);
        const nRel = `assets/minecraft/textures/block/${base}_n.png`;
        const sRel = `assets/minecraft/textures/block/${base}_s.png`;
        if (protectedSet.has(nRel) || protectedSet.has(sRel)) {
            throw new Error(`Refusing to overwrite protected PBR target for ${base}`);
        }
        writeFileSync(containedPath(outDir, nRel), pbr.normalBytes);
        writeFileSync(containedPath(outDir, sRel), pbr.specularBytes);
        lineage[nRel] = {producer: PRODUCER, recipe: `labpbr-normal-${pbr.material}-v1`};
        lineage[sRel] = {producer: PRODUCER, recipe: `labpbr-specular-${pbr.material}-v1`};
        pbrCount += 2;
    }

    const count = diffuseCount + pbrCount;
    mkdirSync(dirname(RECEIPT_PATH), {recursive: true});
    writeFileSync(RECEIPT_PATH, JSON.stringify({
        schema: 1,
        shard: SHARD,
        producer: PRODUCER,
        diffuseCount,
        pbrCount,
        count,
        lineage,
    }, null, 2) + '\n');

    return {shard: SHARD, diffuseCount, pbrCount, count, receiptPath: RECEIPT_PATH};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const res = buildCoreUpgradeFloraMachines();
    console.log(JSON.stringify(res));
}
