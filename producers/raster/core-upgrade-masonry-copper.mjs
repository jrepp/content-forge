// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Wave 5 Core Texture Upgrade — Shard 1: 291 masonry, stone, ore, mineral, quartz,
// and 4-stage copper diffuse 16x16 block textures + synced LabPBR 1.3 _n/_s companions.
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {basename, dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeCanvas, makeRng, shadeRgb, mixRgb, DYE_PALETTE} from './pixel-canvas.mjs';
import {encodePNG, decodePNG} from './png.mjs';
import {buildPbrCompanions} from './core-pbr-and-lang.mjs';
import {loadConfig, repoRoot} from '../../scripts/config.mjs';
import {containedPath} from '../../scripts/asset-files.mjs';

const SHARD = 'core-upgrade-masonry-copper';
const PRODUCER = 'core-upgrade-masonry-copper';
const SHARD_PATH = join(repoRoot, 'work/wave-5-20261226/shard-1-masonry-copper.json');
const RECEIPT_PATH = join(repoRoot, 'work/wave-5-20261226/result-shard-1.json');

const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

// ---------- Shared Pixel Helpers ----------

function fillSpeckled(c, rng, base, amp = 14, flecks = []) {
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            c.put(x, y, shadeRgb(base, (rng() - 0.5) * 2 * amp));
        }
    }
    for (const [prob, col] of flecks) {
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                if (rng() < prob) c.put(x, y, shadeRgb(col, (rng() - 0.5) * 12));
            }
        }
    }
}

function drawBeveledPlate(c, rng, base, hi, lo, seam = null) {
    c.fill(base);
    c.jitter(rng, 6);
    for (let i = 0; i < 16; i++) {
        c.put(i, 0, hi);
        c.put(0, i, hi);
        c.put(i, 15, lo);
        c.put(15, i, lo);
    }
    c.put(0, 15, mixRgb(hi, lo, 0.5));
    c.put(15, 0, mixRgb(hi, lo, 0.5));
    if (seam) {
        for (let i = 1; i < 15; i++) {
            c.put(i, 1, shadeRgb(base, 10));
            c.put(1, i, shadeRgb(base, 10));
            c.put(i, 14, seam);
            c.put(14, i, seam);
        }
    }
}

function drawStaggeredBricks(c, rng, brickCol, mortarCol, {rows = 4, cols = 2, cracks = false, mossy = false, hi = 14, lo = -16} = {}) {
    c.fill(mortarCol);
    const rowH = Math.floor(16 / rows);
    const colW = Math.floor(16 / cols);
    for (let r = 0; r < rows; r++) {
        const y0 = r * rowH;
        const bh = rowH - 1;
        const offset = (r % 2) * Math.floor(colW / 2);
        for (let b = -1; b <= cols; b++) {
            const bx0 = b * colW + offset;
            const tone = shadeRgb(brickCol, (rng() - 0.5) * 18);
            for (let dy = 0; dy < bh; dy++) {
                const y = y0 + dy;
                if (y < 0 || y >= 16) continue;
                for (let dx = 0; dx < colW - 1; dx++) {
                    const x = ((bx0 + dx) % 16 + 16) % 16;
                    let px = shadeRgb(tone, (rng() - 0.5) * 8);
                    if (dy === 0) px = shadeRgb(px, hi);
                    else if (dy === bh - 1) px = shadeRgb(px, lo);
                    c.put(x, y, px);
                }
            }
        }
    }
    if (mossy) {
        const mossPts = [[2, 3], [3, 3], [3, 4], [10, 7], [11, 7], [10, 8], [6, 11], [7, 11], [13, 14], [14, 14], [1, 14]];
        for (const [mx, my] of mossPts) {
            c.put(mx, my, shadeRgb([78, 134, 48], (rng() - 0.5) * 18));
            if (rng() > 0.4) c.put((mx + 1) % 16, my, [62, 112, 38]);
        }
    }
    if (cracks) {
        const dark = shadeRgb(mortarCol, -18);
        for (const [x0, y0, x1, y1] of [[2, 1, 6, 6], [6, 6, 5, 9], [10, 4, 14, 10], [3, 11, 8, 15]]) {
            c.line(x0, y0, x1, y1, dark);
        }
    }
}

function drawCobble(c, rng, base, mortar, mossy = false) {
    c.fill(mortar);
    const stones = [
        [0, 0, 7, 4], [8, 0, 8, 5],
        [0, 5, 5, 5], [6, 6, 6, 4], [13, 6, 3, 5],
        [0, 11, 6, 5], [7, 11, 5, 5], [13, 12, 3, 4],
    ];
    for (const [sx, sy, sw, sh] of stones) {
        const tone = shadeRgb(base, (rng() - 0.5) * 24);
        for (let dy = 0; dy < sh - 1; dy++) {
            for (let dx = 0; dx < sw - 1; dx++) {
                const x = sx + dx, y = sy + dy;
                let col = shadeRgb(tone, (rng() - 0.5) * 10);
                if (dy === 0 || dx === 0) col = shadeRgb(col, 14);
                if (dy === sh - 2 || dx === sw - 2) col = shadeRgb(col, -14);
                c.put(x, y, col);
            }
        }
    }
    if (mossy) {
        for (let i = 0; i < 24; i++) {
            const x = Math.floor(rng() * 16), y = Math.floor(rng() * 16);
            c.put(x, y, shadeRgb([78, 134, 48], (rng() - 0.5) * 20));
        }
    }
}

// ---------- 4-Stage Copper Family ----------

const COPPER_STAGES = {
    copper: {
        base: [196, 110, 78],
        hi: [228, 148, 112],
        lo: [148, 76, 52],
        spot: null,
    },
    exposed: {
        base: [162, 116, 92],
        hi: [188, 138, 112],
        lo: [124, 84, 66],
        spot: [92, 152, 132],
    },
    weathered: {
        base: [104, 152, 126],
        hi: [128, 176, 148],
        lo: [78, 118, 98],
        spot: [154, 108, 84],
    },
    oxidized: {
        base: [82, 166, 144],
        hi: [114, 198, 174],
        lo: [58, 126, 110],
        spot: [62, 140, 122],
    },
};

function renderCopper(name, rng) {
    const clean = name.replace(/^waxed_/, '');
    const stageKey = clean.startsWith('exposed_') ? 'exposed'
        : clean.startsWith('weathered_') ? 'weathered'
            : clean.startsWith('oxidized_') ? 'oxidized' : 'copper';
    const st = COPPER_STAGES[stageKey];
    const c = makeCanvas(16, 16);

    const addPatinaSpots = (density = 0.14) => {
        if (!st.spot) return;
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                if (c.get(x, y)[3] === 0) continue;
                if (rng() < density) c.put(x, y, shadeRgb(st.spot, (rng() - 0.5) * 18));
            }
        }
    };

    if (clean.includes('copper_grate')) {
        // Binary-alpha openwork grate
        c.boxOutline(0, 0, 16, 16, st.base);
        c.boxOutline(1, 1, 14, 14, st.lo);
        for (let i = 0; i < 16; i++) {
            c.put(i, 0, st.hi);
            c.put(0, i, st.hi);
        }
        for (let y = 2; y < 14; y++) {
            for (let x = 2; x < 14; x++) {
                const onCross = x === 7 || x === 8 || y === 7 || y === 8 || Math.abs(x - y) <= 1 || Math.abs(x + y - 15) <= 1;
                if (onCross) {
                    const col = (x + y) % 2 === 0 ? st.base : st.hi;
                    c.put(x, y, shadeRgb(col, (rng() - 0.5) * 10));
                }
            }
        }
        addPatinaSpots(0.12);
        return {png: c.toPNG(), recipe: `copper-${stageKey}-grate`};
    }

    if (clean.includes('copper_bulb')) {
        drawBeveledPlate(c, rng, st.lo, st.hi, shadeRgb(st.lo, -14));
        c.boxOutline(2, 2, 12, 12, st.base);
        for (const [rx, ry] of [[2, 2], [13, 2], [2, 13], [13, 13]]) c.put(rx, ry, st.hi);
        // Glowing warm amber/blaze core + redstone dot
        c.rect(4, 4, 8, 8, [238, 152, 42]);
        c.rect(5, 5, 6, 6, [252, 206, 86]);
        c.rect(6, 6, 4, 4, [255, 240, 164]);
        c.rect(7, 7, 2, 2, [208, 42, 34]);
        addPatinaSpots(0.08);
        return {png: c.toPNG(), recipe: `copper-${stageKey}-bulb`};
    }

    if (clean.includes('copper_door')) {
        drawBeveledPlate(c, rng, st.base, st.hi, st.lo);
        // Upper window cutout (y=2..6, x=4..11)
        for (let y = 2; y <= 6; y++) {
            for (let x = 4; x <= 11; x++) {
                c.put(x, y, [0, 0, 0], 0);
            }
        }
        c.boxOutline(3, 1, 10, 7, st.lo);
        c.line(7, 2, 7, 6, st.base);
        // Lower riveted panel
        c.boxOutline(3, 9, 10, 5, st.lo);
        c.rect(4, 10, 8, 3, shadeRgb(st.base, 8));
        // Door handle
        c.rect(12, 7, 2, 2, [242, 212, 146]);
        addPatinaSpots(0.12);
        return {png: c.toPNG(), recipe: `copper-${stageKey}-door`};
    }

    if (clean.includes('copper_trapdoor')) {
        drawBeveledPlate(c, rng, st.base, st.hi, st.lo);
        for (const [wx, wy] of [[3, 3], [9, 3], [3, 9], [9, 9]]) {
            for (let y = wy; y < wy + 4; y++) {
                for (let x = wx; x < wx + 4; x++) {
                    c.put(x, y, [0, 0, 0], 0);
                }
            }
            c.boxOutline(wx - 1, wy - 1, 6, 6, st.lo);
        }
        for (const [rx, ry] of [[1, 1], [14, 1], [1, 14], [14, 14]]) c.put(rx, ry, st.hi);
        addPatinaSpots(0.12);
        return {png: c.toPNG(), recipe: `copper-${stageKey}-trapdoor`};
    }

    if (clean.includes('chiseled_copper')) {
        drawBeveledPlate(c, rng, st.base, st.hi, st.lo);
        c.boxOutline(2, 2, 12, 12, st.lo);
        c.boxOutline(3, 3, 10, 10, st.hi);
        c.boxOutline(5, 5, 6, 6, st.lo);
        c.rect(6, 6, 4, 4, st.hi);
        c.rect(7, 7, 2, 2, st.base);
        addPatinaSpots(0.12);
        return {png: c.toPNG(), recipe: `copper-${stageKey}-chiseled`};
    }

    if (clean.includes('cut_copper')) {
        c.fill(st.base);
        for (const [tx, ty] of [[0, 0], [8, 0], [0, 8], [8, 8]]) {
            const tile = shadeRgb(st.base, (rng() - 0.5) * 10);
            c.rect(tx, ty, 8, 8, tile);
            for (let i = 0; i < 8; i++) {
                c.put(tx + i, ty, st.hi);
                c.put(tx, ty + i, st.hi);
                c.put(tx + i, ty + 7, st.lo);
                c.put(tx + 7, ty + i, st.lo);
            }
        }
        c.jitter(rng, 6);
        addPatinaSpots(0.14);
        return {png: c.toPNG(), recipe: `copper-${stageKey}-cut`};
    }

    // Full copper block: quartered bolted plates
    c.fill(st.base);
    for (const [px, py] of [[0, 0], [8, 0], [0, 8], [8, 8]]) {
        c.rect(px, py, 8, 8, shadeRgb(st.base, (rng() - 0.5) * 8));
        c.boxOutline(px, py, 8, 8, st.lo);
        for (let i = 0; i < 7; i++) {
            c.put(px + i, py, st.hi);
            c.put(px, py + i, st.hi);
        }
        for (const [rx, ry] of [[px + 1, py + 1], [px + 6, py + 1], [px + 1, py + 6], [px + 6, py + 6]]) {
            c.put(rx, ry, st.lo);
        }
    }
    c.jitter(rng, 6);
    addPatinaSpots(0.15);
    return {png: c.toPNG(), recipe: `copper-${stageKey}-plated`};
}

// ---------- Ores & Mineral Blocks ----------

const ORE_VEINS = {
    coal: {primary: [34, 34, 38], accent: [58, 58, 64]},
    iron: {primary: [212, 182, 156], accent: [176, 134, 108]},
    copper: {primary: [216, 122, 74], accent: [76, 168, 138]},
    gold: {primary: [246, 206, 58], accent: [204, 146, 28]},
    redstone: {primary: [226, 36, 28], accent: [252, 92, 78]},
    emerald: {primary: [36, 212, 92], accent: [132, 248, 164]},
    lapis: {primary: [42, 88, 196], accent: [98, 152, 238]},
    diamond: {primary: [74, 232, 226], accent: [182, 252, 248]},
    quartz: {primary: [234, 226, 214], accent: [250, 246, 238]},
};

function renderHostStone(c, rng, host) {
    if (host === 'deepslate') {
        for (let y = 0; y < 16; y++) {
            const band = (y % 4 === 0) ? -8 : (y % 4 === 2) ? 6 : 0;
            for (let x = 0; x < 16; x++) {
                c.put(x, y, shadeRgb([74, 76, 84], band + (rng() - 0.5) * 14));
            }
        }
    } else if (host === 'nether') {
        fillSpeckled(c, rng, [104, 44, 42], 14, [[0.15, [128, 56, 50]], [0.12, [68, 26, 28]]]);
    } else {
        for (let y = 0; y < 16; y++) {
            const band = ((y % 4) - 1.5) * 3;
            for (let x = 0; x < 16; x++) {
                const v = clamp(125 + band + (rng() - 0.5) * 18);
                c.put(x, y, [v, v, clamp(v + 2)]);
            }
        }
    }
}

function renderOre(name, rng) {
    const c = makeCanvas(16, 16);
    const host = name.startsWith('deepslate_') ? 'deepslate' : name.startsWith('nether_') ? 'nether' : 'stone';
    renderHostStone(c, rng, host);
    const key = Object.keys(ORE_VEINS).find((k) => name.includes(k));
    const ore = ORE_VEINS[key];
    const clusters = [[2, 2, 3, 2], [9, 1, 3, 2], [5, 6, 3, 3], [11, 8, 3, 2], [2, 11, 3, 2], [9, 12, 3, 2]];
    for (const [cx, cy, cw, ch] of clusters) {
        c.rect(cx, cy, cw, ch, shadeRgb(ore.primary, (rng() - 0.5) * 12));
        c.put(cx, cy, ore.accent);
        c.put(cx + cw - 1, cy + ch - 1, shadeRgb(ore.primary, -26));
    }
    return {png: c.toPNG(), recipe: `ore-${host}-${key}`};
}

function renderMineralBlock(name, rng) {
    const c = makeCanvas(16, 16);
    if (name === 'amethyst_block' || name === 'budding_amethyst') {
        fillSpeckled(c, rng, [138, 86, 188], 16, [[0.18, [182, 128, 226]], [0.14, [96, 54, 144]]]);
        for (let i = 0; i < 16; i += 4) {
            c.line(i, 0, 15, 15 - i, [198, 152, 240]);
        }
        if (name === 'budding_amethyst') {
            c.line(2, 2, 13, 13, [238, 210, 254]);
            c.line(13, 2, 2, 13, [238, 210, 254]);
            c.boxOutline(0, 0, 16, 16, [98, 52, 148]);
        }
        return {png: c.toPNG(), recipe: `mineral-${name.replace(/_/g, '-')}`};
    }
    if (name === 'coal_block') {
        drawCobble(c, rng, [34, 34, 38], [20, 20, 24]);
        return {png: c.toPNG(), recipe: 'mineral-coal-chunks'};
    }
    if (name === 'diamond_block') {
        drawBeveledPlate(c, rng, [98, 242, 234], [186, 252, 248], [52, 178, 176], [74, 216, 210]);
        c.rect(5, 5, 6, 6, [132, 248, 242]);
        return {png: c.toPNG(), recipe: 'mineral-diamond-faceted'};
    }
    if (name === 'emerald_block') {
        drawBeveledPlate(c, rng, [44, 208, 96], [134, 246, 164], [26, 142, 62]);
        c.boxOutline(4, 4, 8, 8, [118, 244, 152]);
        c.rect(6, 6, 4, 4, [76, 228, 122]);
        return {png: c.toPNG(), recipe: 'mineral-emerald-faceted'};
    }
    if (name === 'gold_block' || name === 'light_weighted_pressure_plate') {
        drawBeveledPlate(c, rng, [246, 204, 56], [254, 236, 128], [196, 138, 24], [228, 182, 42]);
        return {png: c.toPNG(), recipe: 'mineral-gold-plate'};
    }
    if (name === 'iron_block' || name === 'heavy_weighted_pressure_plate') {
        drawBeveledPlate(c, rng, [218, 222, 228], [244, 246, 248], [164, 168, 176], [192, 196, 204]);
        return {png: c.toPNG(), recipe: 'mineral-iron-plate'};
    }
    if (name === 'lapis_block') {
        fillSpeckled(c, rng, [36, 74, 168], 16, [[0.18, [64, 118, 216]], [0.06, [214, 182, 68]]]);
        c.boxOutline(0, 0, 16, 16, [26, 54, 128]);
        return {png: c.toPNG(), recipe: 'mineral-lapis-flecked'};
    }
    if (name === 'netherite_block') {
        drawBeveledPlate(c, rng, [68, 60, 66], [96, 86, 92], [42, 36, 42], [54, 48, 54]);
        c.boxOutline(4, 4, 8, 8, [52, 46, 52]);
        return {png: c.toPNG(), recipe: 'mineral-netherite-armor'};
    }
    if (name === 'redstone_block') {
        drawBeveledPlate(c, rng, [176, 28, 22], [234, 72, 54], [116, 16, 14]);
        c.rect(4, 4, 8, 8, [206, 42, 32]);
        c.rect(6, 6, 4, 4, [244, 96, 74]);
        return {png: c.toPNG(), recipe: 'mineral-redstone-faceted'};
    }
    // Raw ore blocks (iron, copper, gold)
    const rawPal = name === 'raw_copper_block'
        ? {nugget: [214, 118, 72], hi: [242, 164, 112], mortar: [74, 134, 112]}
        : name === 'raw_gold_block'
            ? {nugget: [236, 184, 44], hi: [252, 224, 108], mortar: [148, 96, 22]}
            : {nugget: [198, 168, 142], hi: [228, 202, 178], mortar: [118, 92, 74]};
    c.fill(rawPal.mortar);
    for (const [nx, ny, nw, nh] of [[0, 0, 7, 5], [8, 1, 7, 5], [1, 6, 6, 5], [8, 7, 7, 4], [0, 11, 7, 5], [8, 11, 7, 5]]) {
        const tone = shadeRgb(rawPal.nugget, (rng() - 0.5) * 18);
        c.rect(nx, ny, nw, nh, tone);
        c.rect(nx + 1, ny + 1, Math.max(1, nw - 3), 1, rawPal.hi);
    }
    c.jitter(rng, 8);
    return {png: c.toPNG(), recipe: `mineral-${name.replace(/_/g, '-')}`};
}

// ---------- Canonical Base Material Dispatcher ----------

function canonicalBase(name) {
    let b = name.replace(/^infested_/, '');
    if (b === 'heavy_weighted_pressure_plate') return 'iron_block';
    if (b === 'light_weighted_pressure_plate') return 'gold_block';
    b = b.replace(/_(slab|stairs|wall|fence|button|pressure_plate)$/, '');
    if (b === 'brick') return 'bricks';
    if (b === 'stone_brick') return 'stone_bricks';
    if (b === 'mossy_stone_brick') return 'mossy_stone_bricks';
    if (b === 'deepslate_brick') return 'deepslate_bricks';
    if (b === 'deepslate_tile') return 'deepslate_tiles';
    if (b === 'mud_brick') return 'mud_bricks';
    if (b === 'nether_brick') return 'nether_bricks';
    if (b === 'red_nether_brick') return 'red_nether_bricks';
    if (b === 'end_stone_brick') return 'end_stone_bricks';
    if (b === 'prismarine_brick') return 'prismarine_bricks';
    if (b === 'polished_blackstone_brick') return 'polished_blackstone_bricks';
    if (b === 'tuff_brick') return 'tuff_bricks';
    if (b === 'quartz') return 'quartz_block';
    if (b === 'purpur') return 'purpur_block';
    return b;
}

function renderTexture(targetName) {
    const base = canonicalBase(targetName);
    const rng = makeRng(`assets/minecraft/textures/block/${base}.png`);

    if (base.includes('copper') && base !== 'copper_ore' && base !== 'deepslate_copper_ore' && base !== 'raw_copper_block') {
        return renderCopper(base, rng);
    }
    if (base.endsWith('_ore')) return renderOre(base, rng);
    if (['amethyst_block', 'budding_amethyst', 'coal_block', 'diamond_block', 'emerald_block', 'gold_block', 'iron_block', 'lapis_block', 'netherite_block', 'redstone_block', 'raw_copper_block', 'raw_gold_block', 'raw_iron_block'].includes(base)) {
        return renderMineralBlock(base, rng);
    }

    const c = makeCanvas(16, 16);

    // Bricks & Masonry
    if (base === 'bricks') {
        drawStaggeredBricks(c, rng, [156, 76, 60], [186, 180, 168], {rows: 4, cols: 2});
        return {png: c.toPNG(), recipe: 'masonry-clay-bricks'};
    }
    if (base === 'stone_bricks' || base === 'mossy_stone_bricks' || base === 'cracked_stone_bricks') {
        drawStaggeredBricks(c, rng, [124, 126, 128], [88, 90, 94], {
            rows: 4,
            cols: 2,
            mossy: base === 'mossy_stone_bricks',
            cracks: base === 'cracked_stone_bricks',
        });
        return {png: c.toPNG(), recipe: `masonry-${base.replace(/_/g, '-')}`};
    }
    if (base === 'chiseled_stone_bricks') {
        drawBeveledPlate(c, rng, [124, 126, 128], [148, 150, 152], [86, 88, 92]);
        c.boxOutline(2, 2, 12, 12, [82, 84, 88]);
        c.boxOutline(4, 4, 8, 8, [146, 148, 150]);
        c.boxOutline(6, 6, 4, 4, [82, 84, 88]);
        return {png: c.toPNG(), recipe: 'masonry-chiseled-stone-bricks'};
    }
    if (base === 'deepslate_bricks' || base === 'cracked_deepslate_bricks') {
        drawStaggeredBricks(c, rng, [72, 74, 82], [44, 46, 52], {rows: 4, cols: 2, cracks: base.startsWith('cracked_')});
        return {png: c.toPNG(), recipe: `masonry-${base.replace(/_/g, '-')}`};
    }
    if (base === 'deepslate_tiles' || base === 'cracked_deepslate_tiles') {
        drawStaggeredBricks(c, rng, [60, 62, 70], [38, 40, 46], {rows: 4, cols: 4, cracks: base.startsWith('cracked_')});
        return {png: c.toPNG(), recipe: `masonry-${base.replace(/_/g, '-')}`};
    }
    if (base === 'mud_bricks') {
        drawStaggeredBricks(c, rng, [142, 110, 82], [112, 84, 60], {rows: 4, cols: 2});
        return {png: c.toPNG(), recipe: 'masonry-mud-bricks'};
    }
    if (base === 'nether_bricks' || base === 'cracked_nether_bricks') {
        drawStaggeredBricks(c, rng, [52, 26, 30], [30, 14, 18], {rows: 4, cols: 2, cracks: base.startsWith('cracked_')});
        return {png: c.toPNG(), recipe: `masonry-${base.replace(/_/g, '-')}`};
    }
    if (base === 'red_nether_bricks') {
        drawStaggeredBricks(c, rng, [78, 22, 26], [42, 12, 16], {rows: 4, cols: 2});
        return {png: c.toPNG(), recipe: 'masonry-red-nether-bricks'};
    }
    if (base === 'chiseled_nether_bricks') {
        drawBeveledPlate(c, rng, [52, 26, 30], [72, 36, 40], [30, 14, 18]);
        c.boxOutline(3, 3, 10, 10, [30, 14, 18]);
        // Wither skull motif
        c.rect(5, 5, 6, 4, [78, 42, 46]);
        c.put(6, 6, [24, 12, 14]);
        c.put(9, 6, [24, 12, 14]);
        c.rect(6, 9, 4, 2, [78, 42, 46]);
        return {png: c.toPNG(), recipe: 'masonry-chiseled-nether-skull'};
    }
    if (base === 'end_stone_bricks') {
        drawStaggeredBricks(c, rng, [218, 224, 168], [176, 182, 126], {rows: 4, cols: 2});
        return {png: c.toPNG(), recipe: 'masonry-end-stone-bricks'};
    }
    if (base === 'quartz_bricks') {
        drawStaggeredBricks(c, rng, [234, 228, 218], [202, 194, 182], {rows: 4, cols: 2, hi: 10, lo: -12});
        return {png: c.toPNG(), recipe: 'masonry-quartz-bricks'};
    }
    if (base === 'prismarine_bricks') {
        drawStaggeredBricks(c, rng, [92, 166, 154], [62, 118, 108], {rows: 4, cols: 2});
        return {png: c.toPNG(), recipe: 'masonry-prismarine-bricks'};
    }
    if (base === 'polished_blackstone_bricks' || base === 'cracked_polished_blackstone_bricks') {
        drawStaggeredBricks(c, rng, [56, 52, 60], [34, 30, 38], {rows: 4, cols: 2, cracks: base.startsWith('cracked_')});
        return {png: c.toPNG(), recipe: `masonry-${base.replace(/_/g, '-')}`};
    }
    if (base === 'tuff_bricks') {
        drawStaggeredBricks(c, rng, [106, 110, 102], [74, 78, 72], {rows: 4, cols: 2});
        return {png: c.toPNG(), recipe: 'masonry-tuff-bricks'};
    }
    if (base === 'chiseled_tuff_bricks') {
        drawStaggeredBricks(c, rng, [106, 110, 102], [74, 78, 72], {rows: 2, cols: 2});
        c.boxOutline(4, 4, 8, 8, [68, 72, 66]);
        c.rect(6, 6, 4, 4, [128, 132, 122]);
        return {png: c.toPNG(), recipe: 'masonry-chiseled-tuff-bricks'};
    }

    // Quartz & Purpur
    if (base === 'quartz_block') {
        drawBeveledPlate(c, rng, [236, 230, 220], [248, 244, 236], [206, 198, 186]);
        return {png: c.toPNG(), recipe: 'quartz-block-beveled'};
    }
    if (base === 'smooth_quartz') {
        fillSpeckled(c, rng, [238, 232, 222], 5);
        return {png: c.toPNG(), recipe: 'quartz-smooth'};
    }
    if (base === 'chiseled_quartz_block') {
        drawBeveledPlate(c, rng, [236, 230, 220], [248, 244, 236], [198, 190, 178]);
        c.boxOutline(3, 3, 10, 10, [196, 188, 176]);
        c.boxOutline(5, 5, 6, 6, [212, 204, 192]);
        return {png: c.toPNG(), recipe: 'quartz-chiseled-relief'};
    }
    if (base === 'quartz_pillar') {
        c.fill([236, 230, 220]);
        for (let x = 0; x < 16; x++) {
            const col = x % 3 === 0 ? [208, 200, 188] : x % 3 === 1 ? [246, 242, 234] : [232, 226, 216];
            for (let y = 2; y < 14; y++) c.put(x, y, shadeRgb(col, (rng() - 0.5) * 6));
        }
        c.rect(0, 0, 16, 2, [218, 210, 198]);
        c.rect(0, 14, 16, 2, [218, 210, 198]);
        return {png: c.toPNG(), recipe: 'quartz-pillar-fluted'};
    }
    if (base === 'purpur_block') {
        for (const [tx, ty] of [[0, 0], [8, 0], [0, 8], [8, 8]]) {
            c.rect(tx, ty, 8, 8, shadeRgb([172, 126, 172], (rng() - 0.5) * 10));
            for (let i = 0; i < 8; i++) {
                c.put(tx + i, ty, [198, 154, 198]);
                c.put(tx, ty + i, [198, 154, 198]);
                c.put(tx + i, ty + 7, [122, 82, 124]);
                c.put(tx + 7, ty + i, [122, 82, 124]);
            }
        }
        c.jitter(rng, 6);
        return {png: c.toPNG(), recipe: 'purpur-tiled'};
    }
    if (base === 'purpur_pillar') {
        for (let x = 0; x < 16; x++) {
            const col = x % 4 === 0 ? [124, 84, 126] : x % 4 === 1 ? [196, 152, 196] : [168, 122, 168];
            for (let y = 2; y < 14; y++) c.put(x, y, shadeRgb(col, (rng() - 0.5) * 8));
        }
        c.rect(0, 0, 16, 2, [146, 102, 148]);
        c.rect(0, 14, 16, 2, [146, 102, 148]);
        return {png: c.toPNG(), recipe: 'purpur-pillar-fluted'};
    }

    // Stone & Geology
    if (base === 'stone') {
        renderHostStone(c, rng, 'stone');
        return {png: c.toPNG(), recipe: 'geology-stone-strata'};
    }
    if (base === 'smooth_stone') {
        drawBeveledPlate(c, rng, [162, 162, 164], [182, 182, 184], [134, 134, 138]);
        return {png: c.toPNG(), recipe: 'geology-smooth-stone'};
    }
    if (base === 'andesite') {
        fillSpeckled(c, rng, [130, 132, 130], 14, [[0.18, [106, 108, 108]], [0.16, [152, 154, 152]]]);
        return {png: c.toPNG(), recipe: 'geology-andesite'};
    }
    if (base === 'polished_andesite') {
        drawBeveledPlate(c, rng, [132, 134, 132], [156, 158, 156], [104, 106, 106]);
        return {png: c.toPNG(), recipe: 'geology-polished-andesite'};
    }
    if (base === 'diorite') {
        fillSpeckled(c, rng, [212, 212, 214], 12, [[0.22, [118, 118, 124]], [0.14, [168, 168, 172]]]);
        return {png: c.toPNG(), recipe: 'geology-diorite'};
    }
    if (base === 'polished_diorite') {
        drawBeveledPlate(c, rng, [214, 214, 216], [234, 234, 236], [176, 176, 182]);
        for (let i = 0; i < 14; i++) c.put(1 + Math.floor(rng() * 14), 1 + Math.floor(rng() * 14), [168, 168, 174]);
        return {png: c.toPNG(), recipe: 'geology-polished-diorite'};
    }
    if (base === 'granite') {
        fillSpeckled(c, rng, [152, 104, 86], 14, [[0.2, [178, 124, 104]], [0.14, [96, 66, 58]]]);
        return {png: c.toPNG(), recipe: 'geology-granite'};
    }
    if (base === 'polished_granite') {
        drawBeveledPlate(c, rng, [156, 108, 88], [182, 132, 110], [118, 76, 62]);
        return {png: c.toPNG(), recipe: 'geology-polished-granite'};
    }
    if (base === 'calcite') {
        fillSpeckled(c, rng, [224, 226, 220], 10, [[0.22, [196, 198, 192]], [0.15, [242, 244, 238]]]);
        c.line(2, 4, 13, 8, [192, 194, 188]);
        c.line(3, 12, 14, 10, [192, 194, 188]);
        return {png: c.toPNG(), recipe: 'geology-calcite'};
    }
    if (base === 'tuff') {
        fillSpeckled(c, rng, [108, 112, 104], 14, [[0.18, [84, 88, 80]], [0.16, [132, 136, 126]]]);
        return {png: c.toPNG(), recipe: 'geology-tuff'};
    }
    if (base === 'polished_tuff') {
        drawBeveledPlate(c, rng, [108, 112, 104], [132, 136, 126], [78, 82, 76]);
        return {png: c.toPNG(), recipe: 'geology-polished-tuff'};
    }
    if (base === 'chiseled_tuff') {
        drawBeveledPlate(c, rng, [108, 112, 104], [132, 136, 126], [78, 82, 76]);
        c.boxOutline(3, 3, 10, 10, [74, 78, 72]);
        c.boxOutline(6, 6, 4, 4, [132, 136, 126]);
        return {png: c.toPNG(), recipe: 'geology-chiseled-tuff'};
    }
    if (base === 'deepslate') {
        renderHostStone(c, rng, 'deepslate');
        return {png: c.toPNG(), recipe: 'geology-deepslate-strata'};
    }
    if (base === 'polished_deepslate') {
        drawBeveledPlate(c, rng, [74, 76, 84], [96, 98, 108], [48, 50, 58]);
        return {png: c.toPNG(), recipe: 'geology-polished-deepslate'};
    }
    if (base === 'chiseled_deepslate') {
        drawBeveledPlate(c, rng, [72, 74, 82], [94, 96, 106], [44, 46, 54]);
        c.boxOutline(3, 3, 10, 10, [42, 44, 52]);
        c.boxOutline(5, 5, 6, 6, [96, 98, 108]);
        return {png: c.toPNG(), recipe: 'geology-chiseled-deepslate'};
    }
    if (base === 'reinforced_deepslate') {
        drawBeveledPlate(c, rng, [52, 60, 62], [72, 82, 84], [32, 36, 40]);
        for (const [cx, cy] of [[0, 0], [13, 0], [0, 13], [13, 13]]) {
            c.rect(cx, cy, 3, 3, [166, 168, 148]);
        }
        c.boxOutline(4, 4, 8, 8, [142, 144, 126]);
        return {png: c.toPNG(), recipe: 'geology-reinforced-deepslate'};
    }
    if (base === 'cobbled_deepslate') {
        drawCobble(c, rng, [72, 74, 82], [42, 44, 50]);
        return {png: c.toPNG(), recipe: 'geology-cobbled-deepslate'};
    }
    if (base === 'cobblestone' || base === 'mossy_cobblestone') {
        drawCobble(c, rng, [124, 126, 128], [76, 78, 82], base === 'mossy_cobblestone');
        return {png: c.toPNG(), recipe: `geology-${base.replace(/_/g, '-')}`};
    }
    if (base === 'blackstone') {
        fillSpeckled(c, rng, [48, 44, 52], 14, [[0.18, [68, 62, 74]], [0.16, [30, 28, 34]]]);
        return {png: c.toPNG(), recipe: 'geology-blackstone'};
    }
    if (base === 'gilded_blackstone') {
        fillSpeckled(c, rng, [48, 44, 52], 14, [[0.16, [68, 62, 74]]]);
        for (const [gx, gy, gw, gh] of [[2, 2, 3, 2], [9, 3, 3, 2], [4, 8, 4, 2], [11, 10, 3, 3], [2, 13, 3, 2]]) {
            c.rect(gx, gy, gw, gh, [234, 186, 56]);
            c.put(gx, gy, [252, 226, 118]);
        }
        return {png: c.toPNG(), recipe: 'geology-gilded-blackstone'};
    }
    if (base === 'polished_blackstone') {
        drawBeveledPlate(c, rng, [54, 50, 58], [76, 70, 82], [32, 28, 36]);
        return {png: c.toPNG(), recipe: 'geology-polished-blackstone'};
    }
    if (base === 'chiseled_polished_blackstone') {
        drawBeveledPlate(c, rng, [54, 50, 58], [76, 70, 82], [32, 28, 36]);
        c.boxOutline(3, 3, 10, 10, [30, 26, 34]);
        c.rect(5, 6, 6, 4, [72, 66, 78]);
        c.put(6, 7, [30, 26, 34]);
        c.put(9, 7, [30, 26, 34]);
        return {png: c.toPNG(), recipe: 'geology-chiseled-blackstone'};
    }
    if (base === 'polished_basalt') {
        for (let x = 0; x < 16; x++) {
            const col = x % 4 === 0 ? [58, 58, 66] : x % 4 === 1 ? [102, 102, 112] : [82, 82, 90];
            for (let y = 0; y < 16; y++) c.put(x, y, shadeRgb(col, (rng() - 0.5) * 10));
        }
        return {png: c.toPNG(), recipe: 'geology-polished-basalt'};
    }
    if (base === 'smooth_basalt') {
        fillSpeckled(c, rng, [68, 68, 78], 10, [[0.18, [86, 86, 98]], [0.16, [52, 52, 60]]]);
        return {png: c.toPNG(), recipe: 'geology-smooth-basalt'};
    }
    if (base === 'sandstone' || base === 'red_sandstone') {
        const isRed = base.startsWith('red_');
        const body = isRed ? [184, 102, 46] : [218, 206, 160];
        const band = isRed ? [158, 82, 34] : [196, 182, 134];
        for (let y = 0; y < 16; y++) {
            const col = y < 3 ? shadeRgb(body, 12) : y % 4 === 0 ? band : body;
            for (let x = 0; x < 16; x++) c.put(x, y, shadeRgb(col, (rng() - 0.5) * 12));
        }
        return {png: c.toPNG(), recipe: `geology-${base.replace(/_/g, '-')}`};
    }
    if (base === 'cut_sandstone' || base === 'cut_red_sandstone') {
        const isRed = base.includes('red_');
        drawStaggeredBricks(c, rng, isRed ? [184, 102, 46] : [218, 206, 160], isRed ? [144, 72, 28] : [182, 168, 122], {rows: 2, cols: 2});
        return {png: c.toPNG(), recipe: `geology-${base.replace(/_/g, '-')}`};
    }
    if (base === 'smooth_sandstone' || base === 'smooth_red_sandstone') {
        const isRed = base.includes('red_');
        fillSpeckled(c, rng, isRed ? [190, 108, 50] : [224, 212, 168], 6);
        return {png: c.toPNG(), recipe: `geology-${base.replace(/_/g, '-')}`};
    }
    if (base === 'chiseled_sandstone' || base === 'chiseled_red_sandstone') {
        const isRed = base.includes('red_');
        const body = isRed ? [184, 102, 46] : [218, 206, 160];
        const carve = isRed ? [134, 66, 26] : [168, 154, 112];
        drawBeveledPlate(c, rng, body, shadeRgb(body, 16), carve);
        c.boxOutline(3, 3, 10, 10, carve);
        c.rect(5, 5, 2, 2, carve);
        c.rect(9, 5, 2, 2, carve);
        c.rect(6, 8, 4, 3, carve);
        return {png: c.toPNG(), recipe: `geology-${base.replace(/_/g, '-')}`};
    }
    if (base === 'prismarine') {
        drawCobble(c, rng, [96, 166, 154], [64, 118, 110]);
        return {png: c.toPNG(), recipe: 'geology-prismarine'};
    }
    if (base === 'dark_prismarine') {
        drawBeveledPlate(c, rng, [52, 92, 84], [74, 122, 112], [34, 64, 58]);
        for (let y = 2; y < 14; y += 3) {
            for (let x = 2; x < 14; x += 3) c.put(x, y, [78, 128, 118]);
        }
        return {png: c.toPNG(), recipe: 'geology-dark-prismarine'};
    }
    if (base === 'end_stone') {
        fillSpeckled(c, rng, [218, 224, 164], 12, [[0.18, [186, 192, 132]], [0.1, [236, 240, 186]]]);
        return {png: c.toPNG(), recipe: 'geology-end-stone'};
    }
    if (base === 'crying_obsidian') {
        fillSpeckled(c, rng, [24, 16, 36], 10, [[0.14, [44, 28, 66]]]);
        for (const [tx, ty, len] of [[3, 2, 5], [11, 4, 6], [6, 9, 5], [13, 1, 4]]) {
            for (let dy = 0; dy < len; dy++) {
                c.put(tx, (ty + dy) % 16, dy === 0 ? [222, 146, 254] : [156, 52, 232]);
            }
        }
        return {png: c.toPNG(), recipe: 'geology-crying-obsidian'};
    }
    if (base === 'dripstone_block') {
        fillSpeckled(c, rng, [132, 104, 88], 12, [[0.15, [104, 78, 64]]]);
        for (let x = 1; x < 16; x += 3) c.line(x, 0, x, 15, shadeRgb([112, 86, 72], (rng() - 0.5) * 14));
        return {png: c.toPNG(), recipe: 'geology-dripstone-block'};
    }
    if (base === 'pointed_dripstone') {
        // Tapered stalagmite/stalactite cutout with binary alpha
        for (let y = 0; y < 16; y++) {
            const halfW = Math.max(0.5, (y / 15) * 4.5);
            const cx = 7.5;
            for (let x = Math.floor(cx - halfW); x <= Math.ceil(cx + halfW); x++) {
                if (x < 0 || x >= 16) continue;
                const edge = x < cx ? 12 : -12;
                c.put(x, y, shadeRgb([134, 104, 88], edge + (rng() - 0.5) * 14));
            }
        }
        return {png: c.toPNG(), recipe: 'geology-pointed-dripstone-spike'};
    }
    if (base === 'magma_block') {
        fillSpeckled(c, rng, [58, 26, 24], 12, [[0.16, [82, 34, 28]]]);
        const fissures = [[1, 2, 7, 5], [7, 5, 13, 3], [3, 9, 9, 12], [9, 12, 14, 14], [5, 5, 4, 10]];
        for (const [x0, y0, x1, y1] of fissures) {
            c.line(x0, y0, x1, y1, [242, 124, 28]);
            c.put(Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2), [254, 214, 72]);
        }
        return {png: c.toPNG(), recipe: 'geology-magma-molten'};
    }
    if (base === 'lodestone') {
        drawBeveledPlate(c, rng, [118, 122, 128], [146, 150, 156], [84, 88, 94]);
        c.boxOutline(3, 3, 10, 10, [78, 82, 88]);
        c.rect(5, 5, 6, 6, [136, 140, 146]);
        c.rect(7, 7, 2, 2, [64, 68, 74]);
        return {png: c.toPNG(), recipe: 'geology-lodestone-compass'};
    }
    if (base === 'ancient_debris') {
        c.fill([78, 52, 44]);
        for (const [px, py, pw, ph] of [[1, 1, 14, 3], [0, 5, 16, 4], [1, 10, 14, 5]]) {
            c.rect(px, py, pw, ph, [112, 76, 62]);
            c.rect(px, py, pw, 1, [146, 104, 84]);
            c.rect(px, py + ph - 1, pw, 1, [54, 36, 32]);
        }
        c.jitter(rng, 8);
        return {png: c.toPNG(), recipe: 'geology-ancient-debris-plates'};
    }
    if (base === 'mud') {
        fillSpeckled(c, rng, [56, 54, 62], 10, [[0.2, [44, 42, 48]], [0.15, [72, 70, 78]]]);
        return {png: c.toPNG(), recipe: 'geology-wet-mud'};
    }
    if (base === 'packed_mud') {
        fillSpeckled(c, rng, [138, 114, 92], 12, [[0.14, [174, 148, 108]], [0.12, [108, 86, 68]]]);
        return {png: c.toPNG(), recipe: 'geology-packed-mud-straw'};
    }

    throw new Error(`No renderer mapped for target: ${targetName} (base: ${base})`);
}

export function buildCoreUpgradeMasonryCopper({outDir = loadConfig().outDir} = {}) {
    const raw = JSON.parse(readFileSync(SHARD_PATH, 'utf8'));
    const protectedSet = new Set(raw.protectedTargets || []);
    const entries = raw.entries || [];
    const lineage = {};
    let diffuseCount = 0;
    let pbrCount = 0;

    for (const item of entries) {
        const {target, width, height} = item;
        if (protectedSet.has(target)) {
            throw new Error(`Refusing to overwrite protected target: ${target}`);
        }
        if (width !== 16 || height !== 16) {
            throw new Error(`Unexpected dimensions ${width}x${height} for ${target}`);
        }
        const name = basename(target, '.png');
        const {png, recipe} = renderTexture(name);
        if (/generic_|placeholder/i.test(recipe)) {
            throw new Error(`Forbidden recipe name '${recipe}' for ${target}`);
        }

        const decoded = decodePNG(png);
        if (decoded.width !== width || decoded.height !== height) {
            throw new Error(`Dimension mismatch on ${target}: got ${decoded.width}x${decoded.height}, expected ${width}x${height}`);
        }

        const dest = containedPath(outDir, target);
        mkdirSync(dirname(dest), {recursive: true});
        writeFileSync(dest, png);
        lineage[target] = {producer: PRODUCER, recipe};
        diffuseCount++;

        const pbr = buildPbrCompanions(name, decoded);
        const nRel = `assets/minecraft/textures/block/${name}_n.png`;
        const sRel = `assets/minecraft/textures/block/${name}_s.png`;
        if (protectedSet.has(nRel) || protectedSet.has(sRel)) {
            throw new Error(`Protected PBR companion conflict for ${name}`);
        }
        writeFileSync(containedPath(outDir, nRel), pbr.normalBytes);
        writeFileSync(containedPath(outDir, sRel), pbr.specularBytes);
        lineage[nRel] = {producer: PRODUCER, recipe: `labpbr-normal-${pbr.material}`};
        lineage[sRel] = {producer: PRODUCER, recipe: `labpbr-specular-${pbr.material}`};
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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const res = buildCoreUpgradeMasonryCopper();
    console.log(JSON.stringify(res));
}
