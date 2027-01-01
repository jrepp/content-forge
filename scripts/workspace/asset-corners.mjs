// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {activeMaterials} from '../e2-materials.mjs';
import {placeVistaLandmark} from './vista-landmarks.mjs';
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {normalizeSelection, formatCliCommand} from '../domain.js';
import {profileRgbaTexels, evaluatePairHarmony} from '../color-theory.js';
import {splitStripFrames, inspectPaintProject} from '../paint-agent.js';
import {discoverContentPacks} from '../content-packs.mjs';
import {decodePNG, encodePNG} from '../../producers/raster/png.mjs';
import {resolveCohort, resourceTarget} from '../review/resolve.mjs';
import {renderScene, label as drawPixelLabel} from '../review/block-sheet.mjs';
import {renderBlissScene} from '../review/bliss-raster.mjs';
import {buildDynamicCohortSheet} from './cohort-reviews.mjs';
import {analyzeModpackWorldEcology} from './world-ecology.mjs';

const CORNER_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const CORNER_SIZE_PRESETS = Object.freeze({
    '1x': Object.freeze({id: '1x', scale: 1, span: 4, height: 3, tileSize: 360, label: '1x Alcove (4x3x4)', shortLabel: '1x (4x4)'}),
    '2x': Object.freeze({id: '2x', scale: 2, span: 8, height: 5, tileSize: 420, label: '2x Courtyard (8x5x8)', shortLabel: '2x (8x8)'}),
    '3x': Object.freeze({id: '3x', scale: 3, span: 12, height: 8, tileSize: 480, label: '3x Biome Landscape (12x8x12)', shortLabel: '3x (12x12)'}),
    '4x': Object.freeze({id: '4x', scale: 4, span: 16, height: 10, tileSize: 520, label: '4x Grand Biome Vista (16x10x16)', shortLabel: '4x (16x16)'})
});

export function normalizeCornerSize(raw, fallback = '1x') {
    const s = String(raw || '').trim().toLowerCase();
    if (!s || s === 'preset' || s === 'default' || s === 'auto') return fallback;
    if (s === '1' || s === '1x' || s === 'small') return '1x';
    if (s === '2' || s === '2x' || s === 'medium') return '2x';
    if (s === '3' || s === '3x' || s === 'large') return '3x';
    if (s === '4' || s === '4x' || s === 'vista' || s === 'xl') return '4x';
    return CORNER_SIZE_PRESETS[fallback] ? fallback : '1x';
}

export function inferCornerSizeFromPlacements(placements = []) {
    if (!Array.isArray(placements) || !placements.length) return {size: '1x', dimensions: [4, 3, 4]};
    const xs = placements.map(p => Math.round(p.pos?.[0] ?? 0));
    const ys = placements.map(p => Math.round(p.pos?.[1] ?? 0));
    const zs = placements.map(p => Math.round(p.pos?.[2] ?? 0));
    const dx = Math.max(1, Math.max(...xs) - Math.min(...xs) + 1);
    const dy = Math.max(1, Math.max(...ys) - Math.min(...ys) + 1);
    const dz = Math.max(1, Math.max(...zs) - Math.min(...zs) + 1);
    const span = Math.max(dx, dz);
    const size = span >= 14 ? '4x' : span >= 10 ? '3x' : span >= 6 ? '2x' : '1x';
    return {size, dimensions: [dx, dy, dz]};
}

export const CORNER_SUITES = Object.freeze([
    {
        id: 'asset-corners-001',
        shortLabel: '001 · Heavy Industry & Power',
        title: 'Asset Corners 001 · Heavy Industry, Smeltery & Power',
        description: 'Foundry, Tinkers casting, Mekanism ore processing, fission reactors, and ME storage vaults.'
    },
    {
        id: 'asset-corners-002',
        shortLabel: '002 · Cybernetics, Agrarian & Guild',
        title: 'Asset Corners 002 · Cybernetics, Agrarian, Guild & Draconic',
        description: 'Orbital launchpads, bee & farm pavilions, guild trophy halls, draconic vaults, and cross-mod conduit buses.'
    },
    {
        id: 'asset-corners-003',
        shortLabel: '003 · Core Biomes & Chambers',
        title: 'Asset Corners 003 · Core Biomes, Trial Chambers & Redstone',
        description: 'Crimson & Warped Nether, Trial copper chambers, Sculk depths, Redstone workshops, and Cherry/Bamboo courtyards.'
    },
    {
        id: 'asset-corners-004',
        shortLabel: '004 · Lore Mods & Worldgen',
        title: 'Asset Corners 004 · Seven Kettles, Lantern Road, Veilstone & Winter',
        description: 'Marsh witch decks, blood sanctums, watermill hearths, carved Veilstone ossuaries, and Ashen Winter frost arenas.'
    },
    {
        id: 'asset-corners-005',
        shortLabel: '005 · Grand Biome Vistas (3x–4x)',
        title: 'Asset Corners 005 · Grand Biome Vistas & Natural Landscapes (3x–4x)',
        description: '12x8x12 (3x) and 16x10x16 (4x) terraced biome vistas with full 3D tree canopies, meandering rivers & lava ravines, footbridges, flora, and nestled sanctuaries.'
    },
    {
        id: 'asset-corners-functional',
        shortLabel: 'Functional corners',
        title: 'Functional corners',
        description: 'Review the layouts used by server gameplay tests.'
    }
]);

function slugifyId(raw) {
    const clean = String(raw || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 72);
    return clean || `corner-${Date.now().toString(36)}`;
}

function readJsonSafe(filePath, fallback = null) {
    if (!existsSync(filePath)) return fallback;
    try {
        return JSON.parse(readFileSync(filePath, 'utf8'));
    } catch {
        return fallback;
    }
}

export function cornerPackRoots(repoRoot, outDir, materials = activeMaterials(repoRoot, outDir)) {
    const roots = [];
    if (outDir && existsSync(outDir)) roots.push(outDir);
    const packs = discoverContentPacks({repoRoot, outDir});
    for (const p of packs) {
        if (p.kind === 'mod' && p.resources && existsSync(p.resources) && !roots.includes(p.resources)) {
            roots.push(p.resources);
        }
    }
    if (materials) roots.push(materials);
    return roots;
}

function packMapByNamespace(repoRoot, outDir) {
    const map = new Map([['minecraft', {id: 'core', root: outDir}]]);
    for (const p of discoverContentPacks({repoRoot, outDir})) {
        if (p.kind !== 'mod') continue;
        for (const ns of p.namespaces || [p.id]) {
            map.set(ns, {id: p.id, root: p.resources});
        }
    }
    return map;
}

function blockExistsInRoots(blockId, roots) {
    try {
        const rel = resourceTarget(blockId, 'blockstates');
        return roots.some(r => existsSync(join(r, rel)));
    } catch {
        return false;
    }
}

function itemExistsInRoots(itemId, roots) {
    try {
        const [ns, slug] = itemId.includes(':') ? itemId.split(':') : ['minecraft', itemId];
        const rel = `assets/${ns}/models/item/${slug}.json`;
        return roots.some(r => existsSync(join(r, rel)));
    } catch {
        return false;
    }
}

function classifyBlockRole(blockId) {
    const slug = (blockId.split(':')[1] || blockId).toLowerCase();
    if (slug.endsWith('_stairs')) return 'stairs';
    if (slug.endsWith('_slab')) return 'slab';
    if (/(lantern|candle|torch|shroomlight|glowstone|lamp|beacon|fire|brazier|bulb|sconce|tallow)/.test(slug)) return 'light';
    if (/(stem|log|pillar|column|stilt|post|shaft)/.test(slug)) return 'pillar';
    if (/(fence|wall|bars|chain|vines|pane|glass|grate|trellis|lattice|window)/.test(slug)) return 'trim';
    if (/(furnace|smelter|crusher|press|controller|port|turbine|terminal|drive|cable|conduit|duct|pipe|tube|cell|tank|drain|faucet|basin|table|planter|harvester|fermenter|cauldron|still|kettle|altar|workbench|cutter|anvil|chest|crate|drawer|lectern|obelisk|plinth|pedestal|core|hive|bench|pot|vat|reprocessor|fabricator|computer|projector|turtle|compressor|pad|shelf|orrery|font|reliquary|settle|sacks|wheel|ossuary|coffer|watcher|spawner|crafter|catalyst|sensor|shrieker|piston|observer|dispenser|hopper|grindstone|egg|azalea)/.test(slug)) {
        return 'focal';
    }
    if (/(nylium|grass|turf|deck|floor|dirt|podzol|mud|moss|deepslate|cobble|stone|slate|peat|farmland|flagstone|mosaic|ice|snow)/.test(slug)) return 'floor';
    return 'wall';
}

// Build a 1x (4x3x4), 2x (8x5x8), 3x (12x8x12), or 4x (16x10x16) L-shaped architectural Asset Corner
// facing the camera (-x, -z) with back walls along z = span-1 and x = span-1.
export function assembleCornerPlacements(rawOpts = {}) {
    const {
        size = '1x',
        floor = 'minecraft:deepslate_bricks',
        floorAlt = null,
        wallA = 'minecraft:stone_bricks',
        wallB = null,
        pillar = null,
        stairs = null,
        slab = null,
        trim = null,
        focals = [],
        lights = [],
        items = []
    } = rawOpts;
    const tagRecipe = arr => {
        Object.defineProperty(arr, '_cornerRecipe', {value: rawOpts, enumerable: false});
        return arr;
    };
    const preset = CORNER_SIZE_PRESETS[normalizeCornerSize(size, '1x')] || CORNER_SIZE_PRESETS['1x'];
    const span = preset.span;
    const wallH = preset.scale === 1 ? 2 : preset.scale === 2 ? 3 : preset.scale === 3 ? 4 : 5;
    const placements = [];
    const occupied = new Set();
    const put = (pos, id, extra = {}) => {
        if (!id) return;
        const key = pos.join(',');
        if (occupied.has(key)) return;
        occupied.add(key);
        placements.push({pos, id, kind: extra.kind || 'block', ...extra});
    };

    const placeFocal = ({pos, facing}, id) => {
        const [x,y,z] = pos;
        if (id === 'minecraft:amethyst_cluster') facing = 'up';
        put(pos, id, {role: 'focal', properties: {facing}});
        if (id !== 'lantern_road:wheel_lower_rim') return;
        // Hang the sample from an axle backed by the bay wall or a timber post.
        put([x,y+1,z], 'lantern_road:wheel_hub', {role: 'focal', properties: {facing}});
        const backX = x + Number(facing === 'west'), backZ = z + Number(facing === 'north');
        for (let h = 1; h <= y+1; h++) put([backX,h,backZ], col, {role: 'pillar'});
    };
    const wB = wallB || wallA;
    const col = pillar || wallA;
    const fAlt = floorAlt || floor;
    const bIdx = span - 1;

    // 1. Ground Floor (y = 0) with scale-proportional courtyard inlay so tiling & border transitions read cleanly
    for (let x = 0; x < span; x++) {
        for (let z = 0; z < span; z++) {
            let useAlt = false;
            if (fAlt !== floor) {
                if (span === 4) {
                    useAlt = x <= 1 && z <= 1 && !(x === 1 && z === 1);
                } else {
                    const inCourt = x >= 1 && x <= span - 3 && z >= 1 && z <= span - 3;
                    const borderRing = inCourt && (x === 1 || z === 1 || x === span - 3 || z === span - 3);
                    const centerCross = inCourt && ((x + z) % 3 === 0);
                    useAlt = borderRing || centerCross;
                }
            }
            put([x, 0, z], useAlt ? fAlt : floor, {role: 'floor'});
        }
    }

    if (span === 4) {
        // Exact compact 1x (4x3x4) alcove layout
        put([3, 1, 3], col, {role: 'pillar'});
        put([3, 2, 3], col, {role: 'pillar'});
        for (let x = 0; x <= 2; x++) {
            put([x, 1, 3], wallA, {role: 'wall'});
            if (x >= 1) put([x, 2, 3], wallA, {role: 'wall', ...(x === 1 ? {cutawayHide: true} : {})});
        }
        for (let z = 0; z <= 2; z++) {
            put([3, 1, z], wB, {role: 'wall'});
            if (z >= 1) put([3, 2, z], wB, {role: 'wall', ...(z === 1 ? {cutawayHide: true} : {})});
        }
        if (stairs) {
            put([0, 2, 3], stairs, {role: 'stairs', properties: {facing: 'east', half: 'bottom', shape: 'straight'}, cutawayHide: true});
            put([3, 2, 0], stairs, {role: 'stairs', properties: {facing: 'south', half: 'bottom', shape: 'straight'}, cutawayHide: true});
            put([2, 1, 0], stairs, {role: 'stairs', properties: {facing: 'south', half: 'bottom', shape: 'straight'}});
        }
        if (slab) {
            put([0, 1, 2], slab, {role: 'slab', properties: {type: 'bottom'}});
            put([1, 1, 0], slab, {role: 'slab', properties: {type: 'bottom'}});
        }
        const focalSlots = [
            {pos: [2, 1, 2], facing: 'north'},
            {pos: [1, 1, 2], facing: 'north'},
            {pos: [2, 1, 1], facing: 'west'},
            {pos: [1, 1, 1], facing: 'north'}
        ];
        for (let i = 0; i < Math.min(focals.length, focalSlots.length); i++) {
            const slot = focalSlots[i];
            placeFocal(slot, focals[i]);
        }
        if (trim) put([0, 1, 0], trim, {role: 'trim'});
        if (lights[0]) {
            const supportAt010 = occupied.has('0,1,0');
            put(supportAt010 ? [0, 2, 0] : [0, 1, 0], lights[0], {role: 'light'});
        }
        const itemPedestals = [
            occupied.has('0,1,2') ? [0, 1.28, 2] : [0, 0.78, 1],
            occupied.has('1,1,0') ? [1, 1.28, 0] : [1, 0.78, 0]
        ];
        for (let i = 0; i < Math.min(items.length, itemPedestals.length); i++) {
            placements.push({
                pos: itemPedestals[i],
                id: items[i],
                kind: 'item',
                role: 'item-prop',
                y: i === 0 ? 35 : -25,
                scale: 0.56
            });
        }
        return tagRecipe(placements);
    }

    // Multi-bay 2x (8x5x8), 3x (12x8x12), and 4x (16x10x16) architectural courtyard / hall
    const pillarStep = 4;
    for (let y = 1; y <= wallH; y++) {
        put([bIdx, y, bIdx], col, {role: 'pillar'});
    }
    for (let t = 0; t < bIdx; t++) {
        const isBayPillar = t > 0 && (bIdx - t) % pillarStep === 0;
        const maxHHere = t === 0 ? Math.max(2, wallH - 1) : wallH;
        for (let y = 1; y <= maxHHere; y++) {
            const hideTop = y === wallH && t >= 1 && t <= bIdx - 2 && !isBayPillar;
            put([t, y, bIdx], isBayPillar ? col : wallA, {
                role: isBayPillar ? 'pillar' : 'wall',
                ...(hideTop ? {cutawayHide: true} : {})
            });
            put([bIdx, y, t], isBayPillar ? col : wB, {
                role: isBayPillar ? 'pillar' : 'wall',
                ...(hideTop ? {cutawayHide: true} : {})
            });
        }
    }

    // Raised back mezzanine terrace (y = 1) in [mezStart..bIdx-1, 1, mezStart..bIdx-1] with stair ramps down
    const mezStart = Math.max(3, Math.floor(span * 0.5));
    for (let x = mezStart; x < bIdx; x++) {
        for (let z = mezStart; z < bIdx; z++) {
            put([x, 1, z], (x + z) % 2 === 0 ? floor : fAlt, {role: 'floor'});
        }
    }
    if (stairs) {
        for (let x = mezStart; x < bIdx - 1; x++) {
            put([x, 1, mezStart - 1], stairs, {role: 'stairs', properties: {facing: 'south', half: 'bottom', shape: 'straight'}});
        }
        for (let z = mezStart; z < bIdx - 1; z++) {
            put([mezStart - 1, 1, z], stairs, {role: 'stairs', properties: {facing: 'east', half: 'bottom', shape: 'straight'}});
        }
        put([0, Math.max(2, wallH - 1) + 1, bIdx], stairs, {role: 'stairs', properties: {facing: 'east', half: 'bottom', shape: 'straight'}, cutawayHide: true});
        put([bIdx, Math.max(2, wallH - 1) + 1, 0], stairs, {role: 'stairs', properties: {facing: 'south', half: 'bottom', shape: 'straight'}, cutawayHide: true});
    }
    if (slab) {
        put([mezStart - 1, 1, mezStart - 1], slab, {role: 'slab', properties: {type: 'bottom'}});
        put([0, 1, Math.min(bIdx - 1, 3)], slab, {role: 'slab', properties: {type: 'bottom'}});
        put([Math.min(bIdx - 1, 3), 1, 0], slab, {role: 'slab', properties: {type: 'bottom'}});
    }

    // Upper mezzanine focal machines + lower courtyard workstation bays
    const focalSlots = [
        {pos: [bIdx - 1, 2, bIdx - 1], facing: 'north'},
        {pos: [mezStart + 1, 2, bIdx - 1], facing: 'north'},
        {pos: [bIdx - 1, 2, mezStart + 1], facing: 'west'},
        {pos: [2, 1, bIdx - 1], facing: 'north'},
        {pos: [bIdx - 1, 1, 2], facing: 'west'},
        {pos: [2, 1, 2], facing: 'north'},
        ...(span >= 12 ? [
            {pos: [4, 1, bIdx - 1], facing: 'north'},
            {pos: [bIdx - 1, 1, 4], facing: 'west'}
        ] : [])
    ];
    if (focals.length) {
        const count = Math.min(focalSlots.length, Math.max(focals.length, preset.scale * 2));
        for (let i = 0; i < count; i++) {
            const slot = focalSlots[i];
            placeFocal(slot, focals[i % focals.length]);
        }
    }

    // Front courtyard corner post + periodic trim bollards
    const trimPosts = [[0, 1, 0], ...(span >= 12 ? [[0, 1, Math.floor(span / 2)], [Math.floor(span / 2), 1, 0]] : [])];
    if (trim) {
        for (const tp of trimPosts) put(tp, trim, {role: 'trim'});
    }

    // Distributed warm/soul lighting across front corner, mezzanine balustrade, and side wings
    if (lights.length) {
        const lightSpots = [
            occupied.has('0,1,0') ? [0, 2, 0] : [0, 1, 0],
            [mezStart, 2, mezStart],
            [1, 1, bIdx - 2],
            [bIdx - 2, 1, 1]
        ];
        for (let i = 0; i < lightSpots.length; i++) {
            put(lightSpots[i], lights[i % lights.length], {role: 'light'});
        }
    }

    // Item props on front courtyard slabs
    const pA = [0, occupied.has(`0,1,${Math.min(bIdx - 1, 3)}`) ? 1.28 : 0.78, Math.min(bIdx - 1, 3)];
    const pB = [Math.min(bIdx - 1, 3), occupied.has(`${Math.min(bIdx - 1, 3)},1,0`) ? 1.28 : 0.78, 0];
    const itemPedestals = [pA, pB];
    for (let i = 0; i < Math.min(items.length, itemPedestals.length); i++) {
        placements.push({
            pos: itemPedestals[i],
            id: items[i],
            kind: 'item',
            role: 'item-prop',
            y: i === 0 ? 35 : -25,
            scale: 0.56
        });
    }

    return tagRecipe(placements);
}

// Build an organic multi-tiered 2x (8x5x8), 3x (12x8x12), or 4x (16x10x16) Biome Beautiful Corner Vista
// with geological cutaway strata, meandering stream/lava/glacier basin + footbridge, rocky headwater waterfall,
// full 3D tree/fungus/conifer canopies, nestled sanctuary deck, lights, and ground flora.
export function assembleBiomeVistaPlacements(rawOpts = {}) {
    const {
        size = '3x',
        deepStrata = 'minecraft:deepslate',
        midStrata = 'minecraft:stone',
        topGround = 'minecraft:grass_block',
        topAlt = 'minecraft:moss_block',
        liquid = 'minecraft:water',
        shore = 'minecraft:mossy_cobblestone',
        cliffBlock = null,
        bridgeSlab = 'minecraft:oak_slab',
        trunk = 'minecraft:oak_log',
        trunkAlt = null,
        rootBlock = null,
        leaves = 'minecraft:oak_leaves',
        leavesAlt = null,
        canopyStyle = 'broad',
        treeAccent = null,
        wallA = 'minecraft:stone_bricks',
        wallB = null,
        pillar = null,
        stairs = null,
        trim = null,
        focals = [],
        flora = [],
        lights = ['minecraft:lantern'],
        items = []
    } = rawOpts;
    const tagVista = arr => {
        Object.defineProperty(arr, '_vistaRecipe', {value: rawOpts, enumerable: false});
        return arr;
    };
    const normSize = normalizeCornerSize(size, '3x');
    if (normSize === '1x') {
        return tagVista(assembleCornerPlacements({
            size: '1x',
            floor: topGround,
            floorAlt: topAlt || shore,
            wallA: wallA || cliffBlock || midStrata,
            wallB: leaves || wallB || wallA,
            pillar: trunk || pillar || wallA,
            stairs,
            slab: bridgeSlab,
            trim,
            focals: focals.length ? focals : flora.slice(0, 3),
            lights,
            items
        }));
    }

    const preset = CORNER_SIZE_PRESETS[normSize] || CORNER_SIZE_PRESETS['3x'];
    const span = preset.span; // 8, 12, or 16
    const bIdx = span - 1;
    const cliffMat = cliffBlock || midStrata;
    const leafB = leavesAlt || leaves;
    const trunkB = trunkAlt || trunk;
    const wB = wallB || wallA;
    const col = pillar || trunk;

    const placements = [];
    const occupied = new Map();
    const put = (pos, id, extra = {}) => {
        if (!id) return false;
        const [px, py, pz] = pos;
        if (px < 0 || pz < 0 || px >= span || pz >= span || py < 0) return false;
        const key = `${px},${py},${pz}`;
        if (occupied.has(key)) return false;
        const rec = {pos: [px, py, pz], id, kind: extra.kind || 'block', ...extra};
        occupied.set(key, rec);
        placements.push(rec);
        return true;
    };
    const replacePut = (pos, id, extra = {}) => {
        if (!id) return false;
        const [px, py, pz] = pos;
        if (px < 0 || pz < 0 || px >= span || pz >= span || py < 0) return false;
        const key = `${px},${py},${pz}`;
        if (occupied.has(key)) {
            const existing = occupied.get(key);
            existing.id = id;
            Object.assign(existing, extra);
            return true;
        }
        return put(pos, id, extra);
    };

    // Meandering diagonal river curve crossing the lower-middle basin from (0, riverEntryZ) -> (riverExitX, 0)
    const riverTargetSum = Math.max(4, Math.round(span * 0.62));
    const riverDist = (x, z) => {
        const meander = Math.sin((x - z) * 0.55) * (span >= 12 ? 1.15 : 0.7);
        return Math.abs((x + z) - (riverTargetSum + meander));
    };

    // Sanctuary plateau in the upper-middle clearing overlooking the river bridge
    const sancMin = Math.max(3, Math.floor(span * 0.48));
    const sancMax = Math.min(bIdx - 2, sancMin + (span >= 16 ? 4 : 3));
    const sancY = span >= 16 ? 3 : 2;

    // Elevation map rising organically from front river basin (y=1) to back ridge & cliff (y=3..5)
    const heightMap = Array.from({length: span}, () => new Int32Array(span));
    const cellKind = Array.from({length: span}, () => Array(span).fill('ground'));

    for (let x = 0; x < span; x++) {
        for (let z = 0; z < span; z++) {
            const rd = riverDist(x, z);
            const inCliffBack = (x >= bIdx - 1 && z >= Math.floor(span * 0.45)) || (z >= bIdx - 1 && x >= Math.floor(span * 0.45));
            const inHeadwater = (x >= bIdx - 2 && z >= bIdx - 2) && (x === bIdx - 1 || z === bIdx - 1) && !(x === bIdx && z === bIdx);
            const inSanctuary = x >= sancMin && x <= sancMax && z >= sancMin && z <= sancMax;

            if (rd <= (span >= 12 ? 1.15 : 0.9) && !inSanctuary && x < bIdx - 1 && z < bIdx - 1) {
                heightMap[x][z] = 1;
                cellKind[x][z] = 'river';
            } else if (rd <= (span >= 12 ? 2.15 : 1.75) && !inSanctuary && x < bIdx - 1 && z < bIdx - 1) {
                heightMap[x][z] = 1;
                cellKind[x][z] = 'shore';
            } else if (inHeadwater) {
                heightMap[x][z] = span >= 16 ? 4 : 3;
                cellKind[x][z] = 'waterfall';
            } else if (inCliffBack) {
                const peakBoost = ((x === bIdx && z >= bIdx - 3) || (z === bIdx && x >= bIdx - 3)) ? 1 : 0;
                heightMap[x][z] = (span >= 16 ? 4 : 3) + peakBoost;
                cellKind[x][z] = 'cliff';
            } else if (inSanctuary) {
                heightMap[x][z] = sancY;
                cellKind[x][z] = 'sanctuary';
            } else {
                const progress = (x + z) / (2 * bIdx);
                const wave = Math.sin(x * 0.7 + z * 0.4) * 0.35;
                let h = 1;
                if (progress + wave * 0.2 > 0.72) h = span >= 16 ? 3 : 2;
                else if (progress + wave * 0.2 > 0.44) h = 2;
                else h = 1;
                heightMap[x][z] = h;
                cellKind[x][z] = 'ground';
            }
        }
    }

    // Connect headwater cascade down into the upper river channel along z = Math.round(riverTargetSum / 2)
    if (liquid) {
        for (let step = 1; step <= 3; step++) {
            const cx = Math.max(2, bIdx - 1 - step);
            const cz = Math.max(2, bIdx - 2 - Math.floor(step / 2));
            if (cx > sancMax || cz > sancMax) {
                cellKind[cx][cz] = 'river';
                heightMap[cx][cz] = Math.max(1, (span >= 16 ? 4 : 3) - step);
            }
        }
    }

    // Connected patches follow the bank. Avoid periodic diagonal or checkerboard caps.
    const cover = (x, z) => Math.sin(x * .73 + z * .32) + Math.cos(z * .91 - x * .43);
    const accentGround = (x, z) => {
        if (canopyStyle === 'fungus') return x - z > 1.3 * Math.sin(z);
        if (canopyStyle === 'conifer') return x + z > riverTargetSum && cover(x, z) > 1.2;
        if (topAlt === 'minecraft:mud') return riverDist(x, z) < 3.1 || cover(x, z) < -.3;
        return cover(x, z) < -.86;
    };

    // 1. Place geological strata (y = 0 bedrock + exposed cutaway/cliff columns + surface cap)
    for (let x = 0; x < span; x++) {
        for (let z = 0; z < span; z++) {
            const h = heightMap[x][z];
            const kind = cellKind[x][z];
            const isOuterEdge = x === 0 || z === 0 || x === bIdx || z === bIdx;
            const minNeighborH = Math.min(
                x > 0 ? heightMap[x - 1][z] : 0,
                x < bIdx ? heightMap[x + 1][z] : 0,
                z > 0 ? heightMap[x][z - 1] : 0,
                z < bIdx ? heightMap[x][z + 1] : 0
            );

            // Always lay y=0 deepStrata foundation so cutaway & exploded views have a continuous geological floor
            put([x, 0, z], deepStrata, {role: 'floor'});

            // Fill exposed intermediate strata layers along outer cutaway walls & interior terrace cliffs
            for (let y = 1; y < h; y++) {
                if (isOuterEdge || y >= minNeighborH || kind === 'cliff' || kind === 'waterfall') {
                    const mat = kind === 'cliff' ? cliffMat : y === 1 ? midStrata : cliffMat;
                    put([x, y, z], mat, {role: 'wall'});
                }
            }

            // Place surface cap at y = h
            if (kind === 'river') {
                replacePut([x, h, z], liquid || shore || topGround, {role: 'floor'});
            } else if (kind === 'waterfall') {
                for (let wy = Math.max(1, sancY); wy <= h + 1; wy++) {
                    replacePut([x, wy, z], liquid || cliffMat, {role: 'focal'});
                }
            } else if (kind === 'shore') {
                const useGround = cover(x, z) < -.9 && canopyStyle !== 'conifer';
                replacePut([x, h, z], useGround ? (topAlt || topGround) : (shore || topGround), {role: 'floor'});
            } else if (kind === 'cliff') {
                const capTop = (x < bIdx && z < bIdx && cover(x, z) > .62) ? (topAlt || topGround) : cliffMat;
                replacePut([x, h, z], capTop, {role: 'wall', ...(h >= (span >= 16 ? 5 : 4) ? {cutawayHide: true} : {})});
            } else if (kind === 'sanctuary') {
                const onBorder = x === sancMin || z === sancMin || x === sancMax || z === sancMax;
                replacePut([x, h, z], onBorder ? (wallA || topGround) : (topAlt || topGround), {role: 'floor'});
            } else {
                const patch = accentGround(x, z);
                replacePut([x, h, z], (patch && topAlt) ? topAlt : topGround, {role: 'floor'});
            }
        }
    }

    // 2. Arched Footbridge spanning the diagonal stream near the center-front axis
    const bridgeCenter = Math.max(2, Math.round(riverTargetSum / 2));
    if (bridgeSlab) {
        // Run a level deck through the bend, with half-height landings at each end.
        const c = bridgeCenter;
        const near = Math.max(1, c - 3);
        const far = c + (span >= 16 ? 2 : 1);
        for (let z = near; z <= far; z++) {
            for (const x of [c - 1, c]) {
                if (heightMap[x][z] !== 1) continue;
                put([x, 2, z], bridgeSlab, {
                    role: 'slab', properties: {type: z === near || z === far ? 'bottom' : 'top'}
                });
            }
        }
        // Low staggered abutments carry lanterns. Leave the sightline to the hearth open.
        const lantern = lights.find(id => id.endsWith('lantern'));
        if (lantern && trim) {
            const post = trim.endsWith('chain') ? col : trim;
            for (const [x, z] of [[c - 2, near + 1], [c + 1, far - 1]]) {
                if (x < 1 || heightMap[x][z] !== 1) continue;
                if (put([x, 2, z], post, {role: 'trim'})) put([x, 3, z], lantern, {role: 'light'});
            }
        }
    }

    // Match the nine Croft wheel parts in croft_sites.py, rotated to face the inlet.
    const mill = span === 16 && focals.includes('lantern_road:wheel_hub');
    if (mill) {
        const rows = [
            ['lower_corner', 'lower_rim', 'lower_corner'],
            ['side_rim', 'hub', 'side_rim'],
            ['upper_corner', 'paddle', 'upper_corner']
        ];
        for (const [dy, row] of rows.entries()) {
            for (const [dx, part] of row.entries()) {
                replacePut([7 + dx, 2 + dy, 3], 'lantern_road:wheel_' + part, {
                    role: 'focal', properties: {facing: dx === 2 ? 'south' : 'north'}
                });
            }
        }
        for (const z of [4, 5]) {
            put([8, 3, z], 'lantern_road:wheel_hub', {role: 'focal', properties: {facing: 'north'}});
        }
        put([8, 2, 5], col, {role: 'pillar'});
    }

    // 3. Nestled Architectural Sanctuary / Ruin / Hearth Pavilion on the mid-upper terrace
    if (sancMax > sancMin) {
        const sy = sancY + 1;
        // Back corner columns & low L-ruin walls framing the sanctuary clearing
        put([sancMax, sy, sancMax], col, {role: 'pillar'});
        put([sancMax, sy + 1, sancMax], col, {role: 'pillar'});
        put([sancMin, sy, sancMax], col, {role: 'pillar'});
        put([sancMax, sy, sancMin], col, {role: 'pillar'});
        for (let x = sancMin + 1; x < sancMax; x++) {
            put([x, sy, sancMax], wallA, {role: 'wall'});
            if (x === sancMax - 1) put([x, sy + 1, sancMax], wB, {role: 'wall'});
        }
        for (let z = sancMin + 1; z < sancMax; z++) {
            put([sancMax, sy, z], wB, {role: 'wall'});
            if (z === sancMax - 1) put([sancMax, sy + 1, z], wallA, {role: 'wall'});
        }
        if (stairs) {
            put([sancMin + 1, sancY, sancMin - 1], stairs, {
                role: 'stairs',
                properties: {facing: 'south', half: 'bottom', shape: 'straight'}
            });
            put([sancMin - 1, sancY, sancMin + 1], stairs, {
                role: 'stairs',
                properties: {facing: 'east', half: 'bottom', shape: 'straight'}
            });
        }
        const sancFocalSlots = [
            {pos: [sancMax - 1, sy, sancMax - 1], facing: 'north'},
            {pos: [sancMin + 1, sy, sancMax - 1], facing: 'north'},
            {pos: [sancMax - 1, sy, sancMin + 1], facing: 'west'},
            {pos: [sancMin + 1, sy, sancMin + 1], facing: 'north'}
        ];
        for (let i = 0; i < Math.min(focals.length, sancFocalSlots.length); i++) {
            // Only directional vanilla focal blocks accept facing in Minosoft.
            const id = focals[i];
            if (mill && id === 'lantern_road:wheel_hub') continue;
            const directional = !id.startsWith('minecraft:') ||
                ['minecraft:amethyst_cluster', 'minecraft:decorated_pot', 'minecraft:campfire', 'minecraft:soul_campfire'].includes(id);
            put(sancFocalSlots[i].pos, id, {
                role: 'focal',
                ...(directional ? {properties: {facing: id === 'minecraft:amethyst_cluster' ? 'up' : sancFocalSlots[i].facing}} : {})
            });
        }
        // Frame the two larger timber clearings with open rafters, leaving the front clear.
        const arbor = span === 16 && ['minecraft:cherry_log', 'seven_kettles:lashed_stilt'].includes(col);
        if (arbor) {
            const beam = col === 'minecraft:cherry_log' ? 'minecraft:cherry_slab' : 'minecraft:spruce_slab';
            for (const [x, z] of [[sancMin, sancMax], [sancMax, sancMax], [sancMax, sancMin]]) {
                for (let y = sy + 1; y <= sy + 3; y++) put([x, y, z], col, {role: 'pillar'});
            }
            for (let i = sancMin - 1; i <= sancMax + 1; i++) {
                for (const [x,z] of [[i,sancMax],[sancMax,i]]) {
                    put([x, sy + 4, z], beam, {role: 'trim', properties: {type: 'bottom'}, cutawayHide: true});
                }
            }
            const lamp = lights.find(id => id.endsWith('lantern'));
            if (lamp) {
                for (const [x,z] of [[sancMin+1,sancMax],[sancMax,sancMin+1]]) {
                    put([x, sy + 3, z], lamp, {role: 'light', ...(lamp === 'minecraft:lantern' ? {properties: {hanging:'true'}} : {})});
                }
            }
        } else if (lights.length) {
            put([sancMin, sy + 1, sancMax], lights[0], {role: 'light'});
            put([sancMax, sy + 1, sancMin], lights[lights.length > 1 ? 1 : 0], {role: 'light'});
        }
    }

    // 4. Organic 3D Trees / Huge Fungi / Snow-Laden Conifers framing left & right wings
    const buildTree = (tx, tz, variantIdx = 0, tall = true) => {
        if (tx < 1 || tz < 1 || tx >= bIdx || tz >= bIdx) return;
        if (cellKind[tx][tz] === 'river' || cellKind[tx][tz] === 'sanctuary') return;
        const baseY = heightMap[tx][tz] + 1;
        const useAltTree = variantIdx % 2 === 1;
        const tLog = useAltTree ? trunkB : trunk;
        const tLeaf = useAltTree ? leafB : leaves;
        const tLeafMix = useAltTree ? leaves : leafB;

        if (rootBlock) {
            for (const [rx, rz] of [[tx - 1, tz], [tx + 1, tz], [tx, tz - 1], [tx, tz + 1]]) {
                if (rx >= 0 && rz >= 0 && rx < span && rz < span) {
                    const ry = heightMap[rx][rz] + 1;
                    if (ry <= baseY) put([rx, ry, rz], rootBlock, {role: 'pillar'});
                }
            }
        }

        if (canopyStyle === 'conifer') {
            const trunkH = tall ? (span >= 16 ? 6 : 5) : 4;
            for (let y = 0; y < trunkH; y++) {
                put([tx, baseY + y, tz], tLog, {role: 'pillar'});
            }
            // Tiered conifer skirts: radius 2 -> radius 1 -> cross -> tip
            const tiers = [
                {dy: trunkH - 3, r: 2, corners: false},
                {dy: trunkH - 2, r: 1, corners: true},
                {dy: trunkH - 1, r: 1, corners: false},
                {dy: trunkH, r: 0, corners: false}
            ];
            for (const tier of tiers) {
                const ly = baseY + tier.dy;
                for (let dx = -tier.r; dx <= tier.r; dx++) {
                    for (let dz = -tier.r; dz <= tier.r; dz++) {
                        if (!tier.corners && tier.r > 0 && Math.abs(dx) === tier.r && Math.abs(dz) === tier.r) continue;

                        put([tx + dx, ly, tz + dz], leaves, {
                            role: 'wall',
                            ...(tier.dy >= trunkH - 1 ? {cutawayHide: true} : {})
                        });
                    }
                }
            }
            if (leafB === 'minecraft:snow_block') {
                for (const tier of tiers) {
                    const y = baseY + tier.dy;
                    for (let x = tx - tier.r; x <= tx + tier.r; x++) {
                        for (let z = tz - tier.r; z <= tz + tier.r; z++) {
                            if (occupied.get([x, y, z].join(','))?.id !== leaves) continue;
                            const layers = tier.r === 0 ? 3 : 1 + ((x + z + variantIdx) & 1);
                            put([x, y + 1, z], 'minecraft:snow', {
                                role: 'trim', properties: {layers: String(layers)}, cutawayHide: true
                            });
                        }
                    }
                }
            }
            return;
        }

        if (canopyStyle === 'fungus') {
            const stemH = tall ? (span >= 16 ? 5 : 4) : 3;
            for (let y = 0; y < stemH; y++) {
                put([tx, baseY + y, tz], tLog, {role: 'pillar'});
            }
            const capY = baseY + stemH - 1;
            for (let dx = -2; dx <= 2; dx++) {
                for (let dz = -2; dz <= 2; dz++) {
                    if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
                    const isRim = Math.abs(dx) === 2 || Math.abs(dz) === 2;
                    if (isRim) {
                        put([tx + dx, capY, tz + dz], tLeaf, {role: 'wall'});
                    }
                }
            }
            for (let dx = -1; dx <= 1; dx++) {
                for (let dz = -1; dz <= 1; dz++) {
                    put([tx + dx, capY + 1, tz + dz], tLeaf, {role: 'wall', cutawayHide: true});
                }
            }
            if (treeAccent) {
                put([tx - 1, capY, tz], treeAccent, {role: 'light'});
                put([tx, capY, tz - 1], treeAccent, {role: 'light'});
            }
            return;
        }

        // Default 'broad' natural canopy (Cherry, Oak, Azalea, Mangrove, Birch)
        const trunkH = tall ? (span >= 16 ? 4 : 3) : 3;
        for (let y = 0; y < trunkH; y++) {
            put([tx, baseY + y, tz], tLog, {role: 'pillar'});
        }
        // Gnarled side bough on tall trees
        const boughDir = variantIdx % 2 === 0 ? [-1, 0] : [0, -1];
        if (tall) {
            put([tx + boughDir[0], baseY + trunkH - 1, tz + boughDir[1]], tLog, {role: 'pillar'});
        }
        const crownBase = baseY + trunkH - 1;
        const outerR = tall && span >= 12 ? 2 : 1;
        for (let dx = -outerR; dx <= outerR; dx++) {
            for (let dz = -outerR; dz <= outerR; dz++) {
                if (outerR === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
                if (outerR === 2 && Math.abs(dx) + Math.abs(dz) === 3 && cover(tx + dx, tz + dz) < -.55) continue;
                const mix = cover(tx + dx, tz + dz) > 1.22;
                put([tx + dx, crownBase, tz + dz], mix ? tLeafMix : tLeaf, {role: 'wall'});
            }
        }
        for (let dx = -1; dx <= 1; dx++) {
            for (let dz = -1; dz <= 1; dz++) {
                if (outerR === 1 && Math.abs(dx) === 1 && Math.abs(dz) === 1) continue;
                const mix = cover(tx + dx, tz + dz) > 1.44;
                put([tx + dx, crownBase + 1, tz + dz], mix ? tLeaf : tLeafMix, {role: 'wall', cutawayHide: true});
            }
        }
        if (tall) {
            put([tx, crownBase + 2, tz], tLeaf, {role: 'wall', cutawayHide: true});
            put([tx + boughDir[0], crownBase + 2, tz + boughDir[1]], tLeaf, {role: 'wall', cutawayHide: true});
        }
        if (treeAccent) {
            put([tx + boughDir[0], crownBase - 1, tz + boughDir[1]], treeAccent, {role: 'light'});
        }
    };

    const treeAnchors = span >= 16
        ? [
            {x: 2, z: 12, tall: true},
            {x: 12, z: 2, tall: true},
            {x: 5, z: 13, tall: false},
            {x: 13, z: 6, tall: false}
        ]
        : span >= 12
            ? [
                {x: 2, z: 9, tall: true},
                {x: 9, z: 2, tall: true},
                {x: 9, z: 5, tall: false}
            ]
            : [
                {x: 2, z: 5, tall: false},
                {x: 5, z: 2, tall: false}
            ];

    treeAnchors.forEach((anchor, idx) => buildTree(anchor.x, anchor.z, idx, anchor.tall));

    // 5. Riverbank lily pads, terrace flora, and lantern beacons
    if (flora.length) {
        const lilyPad = flora.find(f => f.includes('lily_pad'));
        const landFlora = flora.filter(f => !f.includes('lily_pad'));
        if (lilyPad) {
            let lilies = 0;
            for (let x = 1; x < span - 2 && lilies < preset.scale + 1; x += 3) {
                for (let z = 1; z < span - 2 && lilies < preset.scale + 1; z += 3) {
                    if (cellKind[x][z] === 'river' && liquid === 'minecraft:water') {
                        if (put([x, heightMap[x][z] + 1, z], lilyPad, {role: 'focal'})) lilies++;
                    }
                }
            }
        }
        if (landFlora.length) {
            let placedFlora = 0;
            const maxFlora = preset.scale * 4;
            for (let x = 1; x < span - 1 && placedFlora < maxFlora; x += 2) {
                for (let z = 1; z < span - 1 && placedFlora < maxFlora; z += 2) {
                    const ck = cellKind[x][z];
                    if (ck !== 'ground' && ck !== 'shore') continue;
                    if (cover(x, z) < .05 || occupied.has([x, heightMap[x][z] + 1, z].join(','))) continue;
                    const fy = heightMap[x][z] + 1;
                    const fId = landFlora[placedFlora % landFlora.length];
                    if (put([x, fy, z], fId, {role: 'focal'})) {
                        if ((fId === 'minecraft:bamboo' || fId === 'minecraft:sugar_cane') && placedFlora % 2 === 0) {
                            put([x, fy + 1, z], fId, {role: 'focal'});
                        }
                        placedFlora++;
                    }
                }
            }
        }
    }

    // Foreground item props on river shore / terrace
    if (items.length) {
        const spots = [[1, heightMap[1][2] + 0.78, 2], [2, heightMap[2][1] + 0.78, 1]];
        for (let i = 0; i < Math.min(items.length, spots.length); i++) {
            placements.push({
                pos: spots[i],
                id: items[i],
                kind: 'item',
                role: 'item-prop',
                y: i === 0 ? 35 : -25,
                scale: 0.56
            });
        }
    }

    if (rawOpts.landmark) placeVistaLandmark(rawOpts.landmark, span, placements);
    return tagVista(placements);
}

function makeArchCornerDef({id, suiteId, title, description, packs, size = '1x', biomeTint = null, recipe}) {
    const normSize = normalizeCornerSize(size, '1x');
    return {
        id,
        suiteId,
        kind: 'architectural',
        size: normSize,
        ...(biomeTint ? {biomeTint} : {}),
        title,
        description,
        packs,
        recipe,
        placements: assembleCornerPlacements({...recipe, size: normSize})
    };
}

function makeBiomeVistaDef({id, suiteId = 'asset-corners-005', title, description, packs, size = '3x', biomeTint = null, recipe}) {
    const normSize = normalizeCornerSize(size, '3x');
    return {
        id,
        suiteId,
        kind: 'biome-vista',
        size: normSize,
        ...(biomeTint ? {biomeTint} : {}),
        title,
        description,
        packs,
        recipe: {...recipe, landmark: id},
        placements: assembleBiomeVistaPlacements({...recipe, landmark: id, size: normSize})
    };
}

export function resizeCornerDefinition(def, sizeOverride = '') {
    if (!def) return def;
    const raw = String(sizeOverride || '').trim().toLowerCase();
    if (!raw || raw === 'preset' || raw === 'default' || raw === 'auto') return def;
    const targetSize = normalizeCornerSize(raw, def.size || '1x');
    if (targetSize === (def.size || '1x') && Array.isArray(def.placements) && def.placements.length) {
        return def;
    }
    if (def.recipe) {
        const placements = def.kind === 'biome-vista'
            ? assembleBiomeVistaPlacements({...def.recipe, size: targetSize})
            : assembleCornerPlacements({...def.recipe, size: targetSize});
        return {
            ...def,
            nativeSize: def.nativeSize || def.size || '1x',
            size: targetSize,
            placements
        };
    }
    return {...def, nativeSize: def.nativeSize || def.size || '1x', size: targetSize};
}

// Functional corners share the placement data consumed by the corresponding server GameTest.
export function builtInCornerDefinitions() {
    return [
        // ==================== SUITE 001: HEAVY INDUSTRY, SMELTERY & POWER ====================
        {
            id: 'corner-foundry-smeltery',
            suiteId: 'asset-corners-001',
            title: 'Foundry & Smeltery Corner',
            description: 'Alloy smelter, crusher, and smeltery controller framed by steel casing stairs and seared brick slabs.',
            packs: ['forge_machinery', 'forge_smeltery', 'core'],
            placements: assembleCornerPlacements({
                floor: 'minecraft:deepslate_bricks',
                floorAlt: 'forge_smeltery:seared_bricks',
                wallA: 'forge_machinery:steel_casing',
                wallB: 'forge_smeltery:seared_bricks',
                pillar: 'forge_machinery:steel_casing',
                stairs: 'forge_machinery:steel_casing_stairs',
                slab: 'forge_smeltery:seared_bricks_slab',
                trim: 'forge_machinery:copper_flux_cable',
                focals: ['forge_machinery:alloy_smelter', 'forge_machinery:crusher', 'forge_smeltery:smeltery_controller'],
                lights: ['minecraft:lantern'],
                items: ['forge_machinery:bronze_gear', 'forge_smeltery:seared_brick']
            })
        },
        {
            id: 'corner-tinkers-casting-bay',
            suiteId: 'asset-corners-001',
            title: 'Tinkers Casting & Tool Forge Bay',
            description: 'Seared fuel tank, seared drain, casting table, casting basin, and tool forge with gold cast and cleaver items.',
            packs: ['forge_smeltery', 'core'],
            placements: assembleCornerPlacements({
                floor: 'minecraft:polished_deepslate',
                floorAlt: 'forge_smeltery:seared_bricks',
                wallA: 'forge_smeltery:seared_bricks',
                wallB: 'forge_smeltery:seared_drain',
                pillar: 'forge_smeltery:seared_fuel_tank',
                stairs: 'forge_smeltery:seared_bricks_stairs',
                slab: 'forge_smeltery:seared_bricks_slab',
                trim: 'forge_smeltery:seared_faucet',
                focals: ['forge_smeltery:tool_forge', 'forge_smeltery:casting_table', 'forge_smeltery:casting_basin'],
                lights: ['minecraft:lantern'],
                items: ['forge_smeltery:gold_pickaxe_cast', 'forge_smeltery:manyullyn_cleaver']
            })
        },
        {
            id: 'corner-mekanism-ore-line',
            suiteId: 'asset-corners-001',
            title: 'Mekanism 3x Ore Processing Line',
            description: 'Enrichment chamber, electrolytic separator, metallurgic infuser, and flux cell wired with copper flux cables.',
            packs: ['forge_machinery', 'core'],
            placements: assembleCornerPlacements({
                floor: 'minecraft:deepslate_tiles',
                floorAlt: 'forge_machinery:steel_casing',
                wallA: 'forge_machinery:steel_casing',
                wallB: 'minecraft:polished_deepslate',
                pillar: 'forge_machinery:flux_cell',
                stairs: 'forge_machinery:steel_casing_stairs',
                slab: 'forge_machinery:steel_casing_slab',
                trim: 'forge_machinery:copper_flux_cable',
                focals: ['forge_machinery:metallurgic_infuser', 'forge_machinery:enrichment_chamber', 'forge_machinery:electrolytic_separator'],
                lights: ['minecraft:soul_lantern'],
                items: ['forge_machinery:osmium_ingot', 'forge_machinery:configurator_wrench']
            })
        },
        {
            id: 'corner-reactor-logistics',
            suiteId: 'asset-corners-001',
            title: 'Reactor & ME Control Bay',
            description: 'Reactor controller, ME controller, fluix glass cable, and reactor glass over deepslate masonry.',
            packs: ['forge_reactors', 'forge_logistics', 'forge_cybernetics', 'core'],
            placements: assembleCornerPlacements({
                floor: 'minecraft:deepslate_bricks',
                floorAlt: 'forge_reactors:reactor_casing',
                wallA: 'forge_reactors:reactor_casing',
                wallB: 'forge_cybernetics:pressure_chamber_wall',
                pillar: 'forge_reactors:reactor_casing',
                stairs: 'forge_reactors:reactor_casing_stairs',
                slab: 'forge_reactors:reactor_casing_slab',
                trim: 'forge_reactors:reactor_glass',
                focals: ['forge_reactors:reactor_controller', 'forge_logistics:me_controller', 'forge_logistics:fluix_glass_cable'],
                lights: ['minecraft:soul_lantern'],
                items: ['forge_reactors:yellorium_fuel_pellet', 'forge_logistics:logic_processor']
            })
        },
        {
            id: 'corner-fission-turbine-core',
            suiteId: 'asset-corners-001',
            title: 'Fission Fuel & Cryotheum Core',
            description: 'Fission fuel rod, graphite moderator, cryotheum cooler, RF power tap, and solar array panel inside reactor glass.',
            packs: ['forge_reactors', 'core'],
            placements: assembleCornerPlacements({
                floor: 'forge_reactors:reactor_casing',
                floorAlt: 'forge_reactors:graphite_moderator',
                wallA: 'forge_reactors:reactor_casing',
                wallB: 'forge_reactors:reactor_glass',
                pillar: 'forge_reactors:fission_fuel_rod',
                stairs: 'forge_reactors:reactor_casing_stairs',
                slab: 'forge_reactors:reactor_casing_slab',
                trim: 'forge_reactors:solar_array_panel',
                focals: ['forge_reactors:cryotheum_cooler', 'forge_reactors:rf_power_tap', 'forge_reactors:fission_fuel_rod'],
                lights: ['minecraft:soul_lantern'],
                items: ['forge_reactors:radiation_dosimeter', 'forge_reactors:reactor_calibrator']
            })
        },
        {
            id: 'corner-me-storage-vault',
            suiteId: 'asset-corners-001',
            title: 'Applied Logistics & Drawer Vault',
            description: 'ME drive, crafting terminal, compacting drawer, oak item drawer, and diamond crystal chest.',
            packs: ['forge_logistics', 'forge_utilities', 'core'],
            placements: assembleCornerPlacements({
                floor: 'minecraft:polished_blackstone_bricks',
                floorAlt: 'minecraft:quartz_bricks',
                wallA: 'forge_logistics:compacting_drawer',
                wallB: 'forge_logistics:item_drawer_oak',
                pillar: 'forge_logistics:me_controller',
                stairs: 'minecraft:polished_blackstone_brick_stairs',
                slab: 'minecraft:polished_blackstone_brick_slab',
                trim: 'forge_logistics:fluix_glass_cable',
                focals: ['forge_logistics:me_drive', 'forge_logistics:crafting_terminal', 'forge_utilities:diamond_crystal_chest'],
                lights: ['minecraft:soul_lantern'],
                items: ['forge_logistics:storage_cell_4k', 'forge_logistics:engineering_processor']
            })
        },

        // ==================== SUITE 002: CYBERNETICS, AGRARIAN, GUILD & DRACONIC ====================
        {
            id: 'corner-cybernetics-launchpad',
            suiteId: 'asset-corners-002',
            title: 'Cybernetics & Orbital Guidance Pad',
            description: 'Rocket launch pad, orbital guidance computer, hologram projector, Tier-3 computer case, mining turtle, and air compressor.',
            packs: ['forge_cybernetics', 'core'],
            placements: assembleCornerPlacements({
                floor: 'forge_cybernetics:rocket_launch_pad',
                floorAlt: 'minecraft:iron_block',
                wallA: 'forge_cybernetics:pressure_chamber_wall',
                wallB: 'minecraft:Smooth_quartz'.toLowerCase(),
                pillar: 'forge_cybernetics:computer_case_tier3',
                stairs: 'minecraft:deepslate_tile_stairs',
                slab: 'minecraft:deepslate_tile_slab',
                trim: 'forge_cybernetics:pneumatic_pressure_tube',
                focals: ['forge_cybernetics:orbital_guidance_computer', 'forge_cybernetics:hologram_projector', 'forge_cybernetics:mining_turtle_unit', 'forge_cybernetics:air_compressor'],
                lights: ['minecraft:soul_lantern'],
                items: ['forge_cybernetics:lua_floppy_disk', 'forge_cybernetics:microchip_tier3']
            })
        },
        {
            id: 'corner-agrarian-guild',
            suiteId: 'asset-corners-002',
            title: 'Agrarian Pavilion & Guild Courtyard',
            description: 'Carpenter bench, apiary hive, and unification pedestal framed by guild stone bricks and treated wood planks.',
            packs: ['forge_agrarian', 'forge_unification', 'core'],
            placements: assembleCornerPlacements({
                floor: 'forge_unification:guild_stone_bricks',
                floorAlt: 'forge_agrarian:treated_wood_planks',
                wallA: 'forge_unification:guild_stone_bricks',
                wallB: 'forge_agrarian:treated_wood_planks',
                pillar: 'minecraft:stripped_spruce_log',
                stairs: 'forge_unification:guild_stone_bricks_stairs',
                slab: 'forge_agrarian:treated_wood_slab',
                trim: 'minecraft:dark_oak_fence',
                focals: ['forge_agrarian:carpenter_bench', 'forge_agrarian:apiary_hive', 'forge_unification:unification_pedestal'],
                lights: ['minecraft:lantern'],
                items: ['forge_unification:universal_alloy_blend', 'forge_agrarian:propolis_drop']
            })
        },
        {
            id: 'corner-agrarian-kitchen-farm',
            suiteId: 'asset-corners-002',
            title: 'Mystical Essence Kitchen & Presser',
            description: 'Essence farmland, seed reprocessor, presser vat, cooking pot, and thermionic fabricator with stew and royal jelly.',
            packs: ['forge_agrarian', 'core'],
            placements: assembleCornerPlacements({
                floor: 'forge_agrarian:treated_wood_planks',
                floorAlt: 'forge_agrarian:essence_farmland',
                wallA: 'forge_agrarian:treated_wood_planks',
                wallB: 'minecraft:bricks',
                pillar: 'minecraft:spruce_log',
                stairs: 'forge_agrarian:treated_wood_stairs',
                slab: 'forge_agrarian:treated_wood_slab',
                trim: 'minecraft:spruce_fence',
                focals: ['forge_agrarian:cooking_pot', 'forge_agrarian:presser_vat', 'forge_agrarian:seed_reprocessor', 'forge_agrarian:thermionic_fabricator'],
                lights: ['minecraft:lantern'],
                items: ['forge_agrarian:harvest_feast_stew', 'forge_agrarian:royal_jelly']
            })
        },
        {
            id: 'corner-guild-trophy-hall',
            suiteId: 'asset-corners-002',
            title: 'Guild Quest & Trophy Sanctum',
            description: 'Wayfinder obelisk, quest lectern, gold & bronze trophy plinths, and rare loot crate in guild stone masonry.',
            packs: ['forge_unification', 'core'],
            placements: assembleCornerPlacements({
                floor: 'forge_unification:guild_stone_bricks',
                floorAlt: 'minecraft:chiseled_stone_bricks',
                wallA: 'forge_unification:guild_stone_bricks',
                wallB: 'minecraft:bookshelf',
                pillar: 'forge_unification:wayfinder_obelisk',
                stairs: 'forge_unification:guild_stone_bricks_stairs',
                slab: 'forge_unification:guild_stone_bricks_slab',
                trim: 'minecraft:chain',
                focals: ['forge_unification:quest_lectern', 'forge_unification:trophy_plinth_gold', 'forge_unification:loot_crate_rare', 'forge_unification:trophy_plinth_bronze'],
                lights: ['minecraft:lantern'],
                items: ['forge_unification:quest_tome', 'forge_unification:unification_tuning_fork']
            })
        },
        {
            id: 'corner-draconic-utility-vault',
            suiteId: 'asset-corners-002',
            title: 'Draconic Core & Blast Utility Vault',
            description: 'Draconic energy core, obsidian blast chest, iron storage chest, vector plate, XP drain grate, and trash void can.',
            packs: ['forge_utilities', 'core'],
            placements: assembleCornerPlacements({
                floor: 'minecraft:obsidian',
                floorAlt: 'forge_utilities:vector_plate',
                wallA: 'minecraft:crying_obsidian',
                wallB: 'minecraft:polished_blackstone_bricks',
                pillar: 'forge_utilities:angel_block',
                stairs: 'minecraft:polished_blackstone_brick_stairs',
                slab: 'minecraft:polished_blackstone_brick_slab',
                trim: 'forge_utilities:xp_drain_grate',
                focals: ['forge_utilities:draconic_energy_core', 'forge_utilities:obsidian_blast_chest', 'forge_utilities:trash_void_can', 'forge_utilities:iron_storage_chest'],
                lights: ['minecraft:soul_lantern'],
                items: ['forge_utilities:wyvern_flux_capacitor', 'forge_utilities:builders_wand']
            })
        },
        {
            id: 'corner-cross-mod-conduit-bus',
            suiteId: 'asset-corners-002',
            title: '5-Mod Conduit & Power Bus Intersection',
            description: 'Cross-mod bus stress-testing 5 tech packs side-by-side: flux cables, fluix cables, pneumatic tubes, RF tap, and vector plates.',
            packs: ['forge_machinery', 'forge_logistics', 'forge_cybernetics', 'forge_reactors', 'forge_utilities', 'core'],
            placements: assembleCornerPlacements({
                floor: 'minecraft:deepslate_tiles',
                floorAlt: 'forge_utilities:vector_plate',
                wallA: 'forge_machinery:steel_casing',
                wallB: 'forge_reactors:reactor_casing',
                pillar: 'forge_machinery:flux_cell',
                stairs: 'forge_machinery:steel_casing_stairs',
                slab: 'forge_reactors:reactor_casing_slab',
                trim: 'forge_cybernetics:pneumatic_pressure_tube',
                focals: ['forge_reactors:rf_power_tap', 'forge_logistics:fluix_glass_cable', 'forge_machinery:copper_flux_cable', 'forge_utilities:draconic_energy_core'],
                lights: ['minecraft:soul_lantern'],
                items: ['forge_cybernetics:printed_circuit_board', 'forge_utilities:awakened_draconium_ingot']
            })
        },

        // ==================== SUITE 003: CORE BIOMES, TRIAL CHAMBERS & REDSTONE ====================
        {
            id: 'corner-nether-crimson',
            suiteId: 'asset-corners-003',
            title: 'Core Nether Crimson & Stateful Props',
            description: 'Crimson nylium, stem, planks, stairs, slab, stonecutter, shroomlight, respawn anchor, crossed chain, and soul lantern.',
            packs: ['core'],
            placements: assembleCornerPlacements({
                floor: 'minecraft:crimson_nylium',
                floorAlt: 'minecraft:nether_bricks',
                wallA: 'minecraft:crimson_planks',
                wallB: 'minecraft:nether_bricks',
                pillar: 'minecraft:crimson_stem',
                stairs: 'minecraft:crimson_stairs',
                slab: 'minecraft:crimson_slab',
                trim: 'minecraft:chain',
                focals: ['minecraft:stonecutter', 'minecraft:shroomlight', 'minecraft:respawn_anchor'],
                lights: ['minecraft:soul_lantern'],
                items: ['minecraft:netherite_ingot', 'minecraft:blaze_rod']
            })
        },
        {
            id: 'corner-nether-warped-bastion',
            suiteId: 'asset-corners-003',
            title: 'Warped Forest & Gilded Bastion Ruin',
            description: 'Warped nylium, warped stem & planks, gilded blackstone, polished blackstone bricks, lodestone, and crying obsidian.',
            packs: ['core'],
            placements: assembleCornerPlacements({
                floor: 'minecraft:warped_nylium',
                floorAlt: 'minecraft:gilded_blackstone',
                wallA: 'minecraft:warped_planks',
                wallB: 'minecraft:polished_blackstone_bricks',
                pillar: 'minecraft:warped_stem',
                stairs: 'minecraft:warped_stairs',
                slab: 'minecraft:warped_slab',
                trim: 'minecraft:chain',
                focals: ['minecraft:lodestone', 'minecraft:crying_obsidian', 'minecraft:shroomlight'],
                lights: ['minecraft:soul_lantern'],
                items: ['minecraft:ender_pearl', 'minecraft:gold_ingot']
            })
        },
        {
            id: 'corner-trial-copper-chamber',
            suiteId: 'asset-corners-003',
            title: 'Trial Chamber Tuff & Cut Copper',
            description: 'Tuff bricks, chiseled tuff, cut copper stairs & slab, copper grate, copper bulb, crafter, and stateful trial spawner.',
            packs: ['core'],
            placements: assembleCornerPlacements({
                floor: 'minecraft:tuff_bricks',
                floorAlt: 'minecraft:cut_copper',
                wallA: 'minecraft:tuff_bricks',
                wallB: 'minecraft:cut_copper',
                pillar: 'minecraft:chiseled_tuff',
                stairs: 'minecraft:cut_copper_stairs',
                slab: 'minecraft:tuff_brick_slab',
                trim: 'minecraft:copper_grate',
                focals: ['minecraft:trial_spawner', 'minecraft:crafter', 'minecraft:copper_bulb'],
                lights: ['minecraft:oxidized_copper_bulb'],
                items: ['minecraft:trident', 'minecraft:copper_ingot']
            })
        },
        {
            id: 'corner-ancient-sculk-depths',
            suiteId: 'asset-corners-003',
            title: 'Ancient City Sculk & Amethyst Geode',
            description: 'Deepslate tiles, reinforced deepslate, sculk, sculk catalyst, sculk sensor, sculk shrieker, amethyst, and soul campfire.',
            packs: ['core'],
            placements: assembleCornerPlacements({
                floor: 'minecraft:sculk',
                floorAlt: 'minecraft:deepslate_tiles',
                wallA: 'minecraft:deepslate_tiles',
                wallB: 'minecraft:amethyst_block',
                pillar: 'minecraft:reinforced_deepslate',
                stairs: 'minecraft:deepslate_tile_stairs',
                slab: 'minecraft:deepslate_tile_slab',
                trim: 'minecraft:chain',
                focals: ['minecraft:sculk_shrieker', 'minecraft:sculk_sensor', 'minecraft:sculk_catalyst', 'minecraft:soul_campfire'],
                lights: ['minecraft:soul_lantern'],
                items: ['minecraft:echo_shard', 'minecraft:amethyst_shard']
            })
        },
        {
            id: 'corner-redstone-workshop',
            suiteId: 'asset-corners-003',
            title: 'Redstone Engineer & Smithing Study',
            description: 'Smooth stone, oak framing, piston, observer, dispenser, redstone lamp, hopper, anvil, grindstone, and lectern.',
            packs: ['core'],
            placements: assembleCornerPlacements({
                floor: 'minecraft:smooth_stone',
                floorAlt: 'minecraft:oak_planks',
                wallA: 'minecraft:bookshelf',
                wallB: 'minecraft:bricks',
                pillar: 'minecraft:oak_log',
                stairs: 'minecraft:oak_stairs',
                slab: 'minecraft:smooth_stone_slab',
                trim: 'minecraft:hopper',
                focals: ['minecraft:lectern', 'minecraft:anvil', 'minecraft:observer', 'minecraft:piston'],
                lights: ['minecraft:redstone_torch'],
                items: ['minecraft:compass', 'minecraft:clock']
            })
        },
        {
            id: 'corner-cherry-bamboo-courtyard',
            suiteId: 'asset-corners-003',
            title: 'Cherry Grove & Bamboo Mosaic Tea Garden',
            description: 'Cherry log & planks, bamboo mosaic, chiseled bookshelf, decorated pot, sniffer egg, and flowering azalea.',
            packs: ['core'],
            placements: assembleCornerPlacements({
                floor: 'minecraft:bamboo_mosaic',
                floorAlt: 'minecraft:cherry_planks',
                wallA: 'minecraft:cherry_planks',
                wallB: 'minecraft:chiseled_bookshelf',
                pillar: 'minecraft:cherry_log',
                stairs: 'minecraft:cherry_stairs',
                slab: 'minecraft:bamboo_mosaic_slab',
                trim: 'minecraft:bamboo_block',
                focals: ['minecraft:decorated_pot', 'minecraft:sniffer_egg', 'minecraft:flowering_azalea'],
                lights: ['minecraft:lantern'],
                items: ['minecraft:brush', 'minecraft:honeycomb']
            })
        },

        // ==================== SUITE 004: CUSTOM LORE MODS (SEVEN KETTLES, LANTERN ROAD, VEILSTONE, ASHEN WINTER) ====================
        {
            id: 'corner-seven-kettles-marsh',
            suiteId: 'asset-corners-004',
            title: 'Seven Kettles Herbalist Marsh Deck',
            description: 'Marsh deck, reed plaster, lashed stilt, bog cauldron, herbalists table, apothecary shelf, rib fence, and spirit lantern.',
            packs: ['seven_kettles', 'core'],
            placements: assembleCornerPlacements({
                floor: 'seven_kettles:marsh_deck',
                floorAlt: 'seven_kettles:woven_rush',
                wallA: 'seven_kettles:reed_plaster',
                wallB: 'seven_kettles:apothecary_shelf',
                pillar: 'seven_kettles:lashed_stilt',
                stairs: 'minecraft:spruce_stairs',
                slab: 'minecraft:spruce_slab',
                trim: 'seven_kettles:rib_fence',
                focals: ['seven_kettles:bog_cauldron', 'seven_kettles:herbalists_table', 'seven_kettles:reed_still', 'minecraft:campfire'],
                lights: ['seven_kettles:spirit_lantern']
            })
        },
        {
            id: 'corner-seven-kettles-blood-sanctum',
            suiteId: 'asset-corners-004',
            title: 'Seven Kettles Blood Ashlar & Orrery Sanctum',
            description: 'Blood flagstone, blood ashlar, blood column, skull altar, blood font, blood reliquary, midnight orrery, and tallow cluster.',
            packs: ['seven_kettles', 'core'],
            placements: assembleCornerPlacements({
                floor: 'seven_kettles:blood_flagstone',
                floorAlt: 'seven_kettles:court_inlay',
                wallA: 'seven_kettles:blood_ashlar',
                wallB: 'seven_kettles:blood_oculus',
                pillar: 'seven_kettles:blood_column',
                stairs: 'minecraft:polished_blackstone_brick_stairs',
                slab: 'minecraft:polished_blackstone_brick_slab',
                trim: 'seven_kettles:amber_lattice',
                focals: ['seven_kettles:skull_altar', 'seven_kettles:midnight_orrery', 'seven_kettles:blood_font', 'seven_kettles:blood_reliquary'],
                lights: ['seven_kettles:tallow_cluster']
            })
        },
        {
            id: 'corner-lantern-road-hearth',
            suiteId: 'asset-corners-004',
            title: 'Lantern Road Croft Hearth & Larder',
            description: 'Sawn floor, fieldstone, lime plaster, hearthstone, oak post, trestle table, settle, larder shelf, flour sacks, and brass lantern.',
            packs: ['lantern_road', 'core'],
            placements: assembleCornerPlacements({
                floor: 'lantern_road:sawn_floor',
                floorAlt: 'lantern_road:hearthstone',
                wallA: 'lantern_road:lime_plaster',
                wallB: 'lantern_road:larder_shelf',
                pillar: 'lantern_road:oak_post',
                stairs: 'minecraft:oak_stairs',
                slab: 'minecraft:oak_slab',
                trim: 'lantern_road:round_window',
                focals: ['lantern_road:trestle_table', 'lantern_road:settle', 'lantern_road:flour_sacks'],
                lights: ['lantern_road:brass_lantern']
            })
        },
        {
            id: 'corner-lantern-road-millwheel',
            suiteId: 'asset-corners-004',
            title: 'Lantern Road Sluice & Waterwheel Eave',
            description: 'Fieldstone, turf cap, clay eave, ridge tile, wheel hub, wheel paddle, wheel lower rim, and brass lantern.',
            packs: ['lantern_road', 'core'],
            placements: assembleCornerPlacements({
                floor: 'lantern_road:fieldstone',
                floorAlt: 'lantern_road:turf_cap',
                wallA: 'lantern_road:fieldstone',
                wallB: 'lantern_road:clay_eave',
                pillar: 'lantern_road:oak_post',
                stairs: 'minecraft:cobblestone_stairs',
                slab: 'minecraft:cobblestone_slab',
                trim: 'lantern_road:ridge_tile',
                focals: ['lantern_road:wheel_hub', 'lantern_road:wheel_paddle', 'lantern_road:wheel_lower_rim'],
                lights: ['lantern_road:brass_lantern']
            })
        },
        {
            id: 'corner-veilstone-ossuary',
            suiteId: 'asset-corners-004',
            title: 'Veilstone Carved Ossuary & Watcher Vault',
            description: 'Cyclopean & herringbone masonry, reed shaft, horn capital, lotus base, ossuary, sunken coffer, watcher relief, and Veilstone beacon.',
            packs: ['veilstone', 'core'],
            placements: assembleCornerPlacements({
                floor: 'veilstone:herringbone',
                floorAlt: 'veilstone:lotus_base',
                wallA: 'veilstone:ashlar',
                wallB: 'veilstone:cyclopean',
                pillar: 'veilstone:reed_shaft',
                stairs: 'minecraft:stone_brick_stairs',
                slab: 'minecraft:stone_brick_slab',
                trim: 'veilstone:chain',
                focals: ['veilstone:ossuary', 'veilstone:sunken_coffer', 'veilstone:watcher', 'veilstone:horn_capital'],
                lights: ['veilstone:beacon']
            })
        },
        {
            id: 'corner-ashen-winter-arena',
            suiteId: 'asset-corners-004',
            title: 'Ashen Winter Frost Arena & Bone Threshold',
            description: 'Ashen Winter arena strata combining deepslate tiles, polished blackstone, blue & packed ice, bone pillars, snow, and soul fire.',
            packs: ['ashen_winter', 'core'],
            placements: assembleCornerPlacements({
                floor: 'minecraft:deepslate_tiles',
                floorAlt: 'minecraft:snow_block',
                wallA: 'minecraft:polished_blackstone_bricks',
                wallB: 'minecraft:blue_ice',
                pillar: 'minecraft:bone_block',
                stairs: 'minecraft:polished_blackstone_brick_stairs',
                slab: 'minecraft:deepslate_tile_slab',
                trim: 'minecraft:chain',
                focals: ['minecraft:packed_ice', 'minecraft:calcite', 'minecraft:soul_campfire'],
                lights: ['minecraft:soul_lantern'],
                items: ['ashen_winter:ash_regent_spawn_egg']
            })
        },

        // ==================== SUITE 005: GRAND BIOME VISTAS (3x–4x NATURAL LANDSCAPES) ====================
        makeBiomeVistaDef({
            id: 'corner-vista-cherry-bamboo-valley',
            suiteId: 'asset-corners-005',
            size: '4x',
            biomeTint: [148, 206, 98],
            title: 'Cherry Blossom Valley & Bamboo Tea Stream (4x)',
            description: '16x10x16 terraced hillside with multi-canopy cherry blossom trees, bamboo stalks, meandering stream & mosaic footbridge, pink petals, bee nest, and tea pavilion.',
            packs: ['core'],
            recipe: {
                deepStrata: 'minecraft:tuff',
                midStrata: 'minecraft:stone',
                topGround: 'minecraft:grass_block',
                topAlt: 'minecraft:moss_block',
                liquid: 'minecraft:water',
                shore: 'minecraft:mossy_cobblestone',
                cliffBlock: 'minecraft:andesite',
                bridgeSlab: 'minecraft:bamboo_mosaic_slab',
                trunk: 'minecraft:cherry_log',
                leaves: 'minecraft:cherry_leaves',
                leavesAlt: 'minecraft:cherry_leaves',
                canopyStyle: 'broad',
                treeAccent: 'minecraft:bee_nest',
                wallA: 'minecraft:cherry_planks',
                wallB: 'minecraft:chiseled_bookshelf',
                pillar: 'minecraft:cherry_log',
                stairs: 'minecraft:cherry_stairs',
                trim: 'minecraft:bamboo_block',
                focals: ['minecraft:decorated_pot', 'minecraft:sniffer_egg', 'minecraft:flowering_azalea'],
                flora: ['minecraft:pink_petals', 'minecraft:bamboo', 'minecraft:flowering_azalea', 'minecraft:lily_pad'],
                lights: ['minecraft:lantern', 'minecraft:pearlescent_froglight'],
                items: ['minecraft:honeycomb', 'minecraft:brush']
            }
        }),
        makeBiomeVistaDef({
            id: 'corner-vista-lush-azalea-karst',
            suiteId: 'asset-corners-005',
            size: '3x',
            biomeTint: [118, 198, 86],
            title: 'Lush Azalea Karst Spring & Amethyst Grotto (3x)',
            description: '12x8x12 terraced moss & clay karst spring with flowering azalea canopies, calcite & dripstone waterfall, amethyst geode shrine, and warm ochre froglights.',
            packs: ['core'],
            recipe: {
                deepStrata: 'minecraft:deepslate',
                midStrata: 'minecraft:dripstone_block',
                topGround: 'minecraft:moss_block',
                topAlt: 'minecraft:clay',
                liquid: 'minecraft:water',
                shore: 'minecraft:calcite',
                cliffBlock: 'minecraft:calcite',
                bridgeSlab: 'minecraft:mossy_stone_brick_slab',
                trunk: 'minecraft:oak_log',
                leaves: 'minecraft:azalea_leaves',
                leavesAlt: 'minecraft:flowering_azalea_leaves',
                canopyStyle: 'broad',
                wallA: 'minecraft:mossy_stone_bricks',
                wallB: 'minecraft:amethyst_block',
                pillar: 'minecraft:budding_amethyst',
                stairs: 'minecraft:mossy_stone_brick_stairs',
                trim: 'minecraft:mossy_cobblestone',
                focals: ['minecraft:flowering_azalea', 'minecraft:amethyst_cluster', 'minecraft:azalea'],
                flora: ['minecraft:flowering_azalea', 'minecraft:moss_carpet', 'minecraft:lily_pad', 'minecraft:fern'],
                lights: ['minecraft:ochre_froglight', 'minecraft:lantern'],
                items: ['minecraft:amethyst_shard']
            }
        }),
        makeBiomeVistaDef({
            id: 'corner-vista-seven-kettles-swamp',
            suiteId: 'asset-corners-005',
            size: '4x',
            biomeTint: [98, 134, 72],
            title: 'Seven Kettles Desecrated Mangrove Bayou & Stilts (4x)',
            description: '16x10x16 dark marshland with buttressed mangrove canopies, muddy root channels, stilt boardwalk, bog cauldron apothecary deck, lily pads, and spirit lanterns.',
            packs: ['seven_kettles', 'core'],
            recipe: {
                deepStrata: 'minecraft:mud',
                midStrata: 'minecraft:packed_mud',
                topGround: 'minecraft:grass_block',
                topAlt: 'minecraft:mud',
                liquid: 'minecraft:water',
                shore: 'minecraft:muddy_mangrove_roots',
                cliffBlock: 'minecraft:mossy_cobblestone',
                bridgeSlab: 'minecraft:spruce_slab',
                trunk: 'minecraft:mangrove_log',
                rootBlock: 'minecraft:muddy_mangrove_roots',
                leaves: 'minecraft:mangrove_leaves',
                leavesAlt: 'minecraft:mangrove_leaves',
                canopyStyle: 'broad',
                wallA: 'seven_kettles:marsh_deck',
                wallB: 'seven_kettles:apothecary_shelf',
                pillar: 'seven_kettles:lashed_stilt',
                stairs: 'minecraft:spruce_stairs',
                trim: 'seven_kettles:rib_fence',
                focals: ['seven_kettles:bog_cauldron', 'seven_kettles:herbalists_table', 'seven_kettles:reed_still', 'minecraft:campfire'],
                flora: ['minecraft:lily_pad', 'minecraft:fern', 'minecraft:sugar_cane'],
                lights: ['seven_kettles:spirit_lantern', 'minecraft:verdant_froglight']
            }
        }),
        makeBiomeVistaDef({
            id: 'corner-vista-lantern-road-millstream',
            suiteId: 'asset-corners-005',
            size: '4x',
            biomeTint: [124, 178, 86],
            title: 'Lantern Road Autumnal Millstream & Timber Croft (4x)',
            description: '16x10x16 pastoral valley with oak & birch woodland, headwater sluice cascade, millstream footbridge, waterwheel croft terrace, and warm brass lanterns.',
            packs: ['lantern_road', 'core'],
            recipe: {
                deepStrata: 'minecraft:stone',
                midStrata: 'minecraft:coarse_dirt',
                topGround: 'minecraft:grass_block',
                topAlt: 'lantern_road:turf_cap',
                liquid: 'minecraft:water',
                shore: 'lantern_road:fieldstone',
                cliffBlock: 'minecraft:cobblestone',
                bridgeSlab: 'minecraft:oak_slab',
                trunk: 'minecraft:oak_log',
                trunkAlt: 'minecraft:birch_log',
                leaves: 'minecraft:oak_leaves',
                leavesAlt: 'minecraft:birch_leaves',
                canopyStyle: 'broad',
                wallA: 'lantern_road:lime_plaster',
                wallB: 'lantern_road:clay_eave',
                pillar: 'lantern_road:oak_post',
                stairs: 'minecraft:oak_stairs',
                trim: 'lantern_road:ridge_tile',
                focals: ['lantern_road:wheel_hub', 'lantern_road:trestle_table', 'lantern_road:flour_sacks'],
                flora: ['minecraft:short_grass', 'minecraft:sweet_berry_bush', 'minecraft:fern', 'minecraft:lily_pad'],
                lights: ['lantern_road:brass_lantern', 'minecraft:lantern']
            }
        }),
        makeBiomeVistaDef({
            id: 'corner-vista-crimson-warped-clash',
            suiteId: 'asset-corners-005',
            size: '3x',
            biomeTint: [121, 192, 90],
            title: 'Nether Crimson & Warped Lava Ravine Vista (3x)',
            description: '12x8x12 Nether biome clash where Crimson and Warped huge shroomlight fungi overhang a glowing basalt lava fissure and gilded blackstone bridge.',
            packs: ['core'],
            recipe: {
                deepStrata: 'minecraft:blackstone',
                midStrata: 'minecraft:netherrack',
                topGround: 'minecraft:crimson_nylium',
                topAlt: 'minecraft:warped_nylium',
                liquid: 'minecraft:lava',
                shore: 'minecraft:magma_block',
                cliffBlock: 'minecraft:basalt',
                bridgeSlab: 'minecraft:polished_blackstone_brick_slab',
                trunk: 'minecraft:crimson_stem',
                trunkAlt: 'minecraft:warped_stem',
                leaves: 'minecraft:nether_wart_block',
                leavesAlt: 'minecraft:warped_wart_block',
                canopyStyle: 'fungus',
                treeAccent: 'minecraft:shroomlight',
                wallA: 'minecraft:polished_blackstone_bricks',
                wallB: 'minecraft:gilded_blackstone',
                pillar: 'minecraft:polished_basalt',
                stairs: 'minecraft:polished_blackstone_brick_stairs',
                trim: 'minecraft:chain',
                focals: ['minecraft:respawn_anchor', 'minecraft:lodestone', 'minecraft:crying_obsidian'],
                flora: ['minecraft:crimson_fungus', 'minecraft:warped_fungus', 'minecraft:crimson_roots', 'minecraft:warped_roots'],
                lights: ['minecraft:shroomlight', 'minecraft:soul_lantern'],
                items: ['minecraft:netherite_ingot', 'minecraft:blaze_rod']
            }
        }),
        makeBiomeVistaDef({
            id: 'corner-vista-ashen-winter-glacier',
            suiteId: 'asset-corners-005',
            size: '3x',
            biomeTint: [97, 153, 97],
            title: 'Ashen Winter Frozen Taiga Gorge & Soul Sanctum (3x)',
            description: '12x8x12 snowbound alpine gorge with snow-laden spruce conifers, frozen blue-ice river cascade, Veilstone & blackstone bone ruins, and cyan soul fire.',
            packs: ['ashen_winter', 'veilstone', 'core'],
            recipe: {
                deepStrata: 'minecraft:deepslate',
                midStrata: 'minecraft:packed_ice',
                topGround: 'minecraft:snow_block',
                topAlt: 'minecraft:podzol',
                liquid: 'minecraft:blue_ice',
                shore: 'minecraft:packed_ice',
                cliffBlock: 'minecraft:blue_ice',
                bridgeSlab: 'minecraft:deepslate_tile_slab',
                trunk: 'minecraft:spruce_log',
                leaves: 'minecraft:spruce_leaves',
                leavesAlt: 'minecraft:snow_block',
                canopyStyle: 'conifer',
                wallA: 'veilstone:cyclopean',
                wallB: 'minecraft:polished_blackstone_bricks',
                pillar: 'minecraft:bone_block',
                stairs: 'minecraft:polished_blackstone_brick_stairs',
                trim: 'veilstone:chain',
                focals: ['veilstone:watcher', 'minecraft:soul_campfire', 'veilstone:sunken_coffer'],
                flora: ['minecraft:fern', 'minecraft:sweet_berry_bush'],
                lights: ['minecraft:soul_lantern', 'veilstone:beacon'],
                items: ['ashen_winter:ash_regent_spawn_egg']
            }
        })
    ];
}

// Rotate a model-space [0..16] box by blockstate apply {x, y} around [8, 8, 8]
function transformModelBox(from, to, apply = {}, rotation = null) {
    const corners = [
        [from[0], from[1], from[2]],
        [to[0], from[1], from[2]],
        [from[0], to[1], from[2]],
        [to[0], to[1], from[2]],
        [from[0], from[1], to[2]],
        [to[0], from[1], to[2]],
        [from[0], to[1], to[2]],
        [to[0], to[1], to[2]]
    ].map(point => {
        // Apply the element transform before the blockstate rotation, as in the studio renderer.
        if (rotation?.angle) {
            const {axis, origin = [0, 0, 0], angle, rescale} = rotation;
            const i = ('xyz'.indexOf(axis) + 1) % 3, j = (i + 1) % 3;
            const c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180);
            const a = point[i] - origin[i], b = point[j] - origin[j];
            point[i] = origin[i] + (a*c - b*s) / (rescale ? c : 1);
            point[j] = origin[j] + (a*s + b*c) / (rescale ? c : 1);
        }
        const [px, py, pz] = point;
        let x = px - 8, y = py - 8, z = pz - 8;
        if (apply.x === 90) [y, z] = [z, -y];
        else if (apply.x === 180) [y, z] = [-y, -z];
        else if (apply.x === 270) [y, z] = [-z, y];
        if (apply.y === 90) [x, z] = [-z, x];
        else if (apply.y === 180) [x, z] = [-x, -z];
        else if (apply.y === 270) [x, z] = [z, -x];
        return [x + 8, y + 8, z + 8];
    });
    return {
        min: [0, 1, 2].map(i => Math.round(Math.min(...corners.map(c => c[i])) * 1000) / 1000),
        max: [0, 1, 2].map(i => Math.round(Math.max(...corners.map(c => c[i])) * 1000) / 1000)
    };
}

function rotateFaceDir(dir, apply = {}) {
    const around = ['north', 'east', 'south', 'west'];
    const vertical = ['north', 'down', 'south', 'up'];
    let out = dir;
    if (apply.x && vertical.includes(out)) out = vertical[(vertical.indexOf(out) + (apply.x / 90)) % 4];
    if (apply.y && around.includes(out)) out = around[(around.indexOf(out) + (apply.y / 90)) % 4];
    return out;
}

const OPPOSITE_DIR = {up: 'down', down: 'up', north: 'south', south: 'north', east: 'west', west: 'east'};

function extractWorldFaceRect(worldBox, worldDir) {
    const {min, max} = worldBox;
    if (worldDir === 'up') return {axis: 'y', plane: max[1], u0: min[0], u1: max[0], v0: min[2], v1: max[2]};
    if (worldDir === 'down') return {axis: 'y', plane: min[1], u0: min[0], u1: max[0], v0: min[2], v1: max[2]};
    if (worldDir === 'south') return {axis: 'z', plane: max[2], u0: min[0], u1: max[0], v0: min[1], v1: max[1]};
    if (worldDir === 'north') return {axis: 'z', plane: min[2], u0: min[0], u1: max[0], v0: min[1], v1: max[1]};
    if (worldDir === 'east') return {axis: 'x', plane: max[0], u0: min[2], u1: max[2], v0: min[1], v1: max[1]};
    return {axis: 'x', plane: min[0], u0: min[2], u1: max[2], v0: min[1], v1: max[1]};
}

function rectOverlapArea(a, b) {
    const du = Math.min(a.u1, b.u1) - Math.max(a.u0, b.u0);
    const dv = Math.min(a.v1, b.v1) - Math.max(a.v0, b.v0);
    return du > 0.05 && dv > 0.05 ? du * dv : 0;
}

// A lower wheel segment must have an unbroken mechanical connection to an
// axle. Check transformed faces so a reversed corner or a missing spoke fails.
export function wheelSupported(start, faces) {
    const wheel = new Map();
    for (const f of faces) {
        if (!f.id.startsWith('lantern_road:wheel_')) continue;
        if (!wheel.has(f.posKey)) wheel.set(f.posKey, []);
        wheel.get(f.posKey).push(f);
    }
    if (!wheel.has(start)) return false;
    const seen = new Set([start]);
    for (const key of seen) {
        const here = wheel.get(key);
        if (here[0].id === 'lantern_road:wheel_hub') return true;
        for (const [neighbor, other] of wheel) {
            if (seen.has(neighbor)) continue;
            if (here.some(a => other.some(b => OPPOSITE_DIR[a.dir] === b.dir &&
                a.rect.plane === b.rect.plane && rectOverlapArea(a.rect, b.rect) > 0))) seen.add(neighbor);
        }
    }
    return false;
}

// Run 6-vector automated bug, visual-bug, and polish evaluation on a resolved Asset Corner
export function evaluateCornerDiagnostics(cornerDef, resolvedEntry, {repoRoot, outDir, roots = cornerPackRoots(repoRoot, outDir)}) {
    const findings = [];
    const nsPacks = packMapByNamespace(repoRoot, outDir);
    const pushFinding = f => {
        if (findings.some(x => x.code === f.code && x.target === f.target)) return;
        findings.push(f);
    };

    for (const issue of resolvedEntry.issues || []) {
        pushFinding({
            severity: 'bug',
            code: 'missing-or-invalid-asset',
            target: cornerDef.id,
            title: `Unresolved asset in corner: ${issue}`,
            detail: issue,
            suggestedCommand: null
        });
    }

    const texProfiles = new Map();
    for (const tex of resolvedEntry.textures || []) {
        try {
            const pngBytes = Buffer.from(tex.data.split(',')[1], 'base64');
            const decoded = decodePNG(pngBytes);
            const oklch = profileRgbaTexels(decoded.data, decoded.width, decoded.height);
            const paintProj = splitStripFrames(decoded, decoded.width === decoded.height ? null : decoded.width);
            const paintInfo = inspectPaintProject(paintProj, {includeAscii: false});
            const baseNoExt = tex.target.replace(/\.png$/i, '');
            const hasNormal = roots.some(r => existsSync(join(r, `${baseNoExt}_n.png`)));
            const hasSpecular = roots.some(r => existsSync(join(r, `${baseNoExt}_s.png`)));
            const ns = tex.target.split('/')[1] || 'minecraft';
            const ownerPack = nsPacks.get(ns)?.id || 'core';
            // UVs address one frame, never the full vertical animation strip.
            const animated = decoded.height > decoded.width && decoded.height % decoded.width === 0
                && roots.some(root => existsSync(join(root, tex.target + '.mcmeta')));
            texProfiles.set(tex.target, {
                target: tex.target,
                pack: ownerPack,
                width: decoded.width,
                height: animated ? decoded.width : decoded.height,
                decoded,
                oklch,
                fillRatio: paintInfo.fillRatio,
                alphaClass: paintInfo.alphaClass,
                uniqueColors: paintInfo.uniqueColors,
                tileSeams: paintInfo.frames?.[0]?.tileSeams || null,
                hasFullPbr: hasNormal && hasSpecular
            });

            if (paintInfo.uniqueColors <= 2 && !tex.target.includes('/glass') && !tex.target.includes('/water')) {
                pushFinding({
                    severity: 'visual-bug',
                    code: 'placeholder-flat-texture',
                    pack: ownerPack,
                    target: tex.target,
                    title: `Flat ${paintInfo.uniqueColors}-color placeholder texture on ${tex.target.split('/').pop()}`,
                    detail: `Texture has only ${paintInfo.uniqueColors} unique opaque color(s) (internalContrast=${oklch.internalContrast}); reads as unshaded placeholder geometry next to shaded neighbors.`,
                    suggestedCommand: formatCliCommand('paint.inspect', [`forge:asset/${ownerPack}/${tex.target}`])
                });
            }
        } catch {}
    }

    const assembledView = resolvedEntry.views?.[0] || {models: []};
    const placements = cornerDef.placements || [];
    const blockAtPos = new Map();
    const repeatCounts = new Map();

    const modelsByPosKey = new Map();
    for (const m of assembledView.models || []) {
        const key = (m.offset || [0, 0, 0]).join(',');
        if (!modelsByPosKey.has(key)) modelsByPosKey.set(key, []);
        modelsByPosKey.get(key).push(m);
    }

    const profileModelsFaceUv = pModels => {
        let baseTex = null;
        let singleUntintedTile = true;
        const sampledRgba = [];
        let uvTexelRatioSum = 0;
        let uvFaceCount = 0;

        for (const m of pModels) {
            for (const el of m.elements || []) {
                const sx = Math.abs(el.to[0] - el.from[0]);
                const sy = Math.abs(el.to[1] - el.from[1]);
                const sz = Math.abs(el.to[2] - el.from[2]);
                for (const [dir, face] of Object.entries(el.faces || {})) {
                    const tp = texProfiles.get(face.texture);
                    if (!tp?.decoded || face.tintindex !== undefined || (baseTex && baseTex !== tp))
                        singleUntintedTile = false;
                    if (!tp?.decoded) continue;
                    if (!baseTex) baseTex = tp;
                    const defUv = dir === 'up' || dir === 'down'
                        ? [el.from[0], el.from[2], el.to[0], el.to[2]]
                        : dir === 'north' || dir === 'south'
                            ? [el.from[0], 16 - el.to[1], el.to[0], 16 - el.from[1]]
                            : [el.from[2], 16 - el.to[1], el.to[2], 16 - el.from[1]];
                    const [u0, v0, u1, v1] = Array.isArray(face.uv) ? face.uv : defUv;
                    const geomU = (dir === 'east' || dir === 'west') ? sz : sx;
                    const geomV = (dir === 'up' || dir === 'down') ? sz : sy;
                    const pxU = (Math.abs(u1 - u0) / 16) * tp.width;
                    const pxV = (Math.abs(v1 - v0) / 16) * tp.height;
                    if (geomU >= 2 && pxU >= 1) {
                        uvTexelRatioSum += (pxU / geomU) * 16;
                        uvFaceCount++;
                    } else if (geomV >= 2 && pxV >= 1) {
                        uvTexelRatioSum += (pxV / geomV) * 16;
                        uvFaceCount++;
                    }
                    const xLo = Math.max(0, Math.min(tp.width - 1, Math.floor((Math.min(u0, u1) / 16) * tp.width)));
                    const xHi = Math.max(xLo + 1, Math.min(tp.width, Math.ceil((Math.max(u0, u1) / 16) * tp.width)));
                    const yLo = Math.max(0, Math.min(tp.height - 1, Math.floor((Math.min(v0, v1) / 16) * tp.height)));
                    const yHi = Math.max(yLo + 1, Math.min(tp.height, Math.ceil((Math.max(v0, v1) / 16) * tp.height)));
                    for (let py = yLo; py < yHi; py++) {
                        for (let px = xLo; px < xHi; px++) {
                            const off = (py * tp.width + px) * 4;
                            if (face.tintindex !== undefined && Array.isArray(m.previewTint)) {
                                sampledRgba.push(
                                    Math.round((tp.decoded.data[off] * m.previewTint[0]) / 255),
                                    Math.round((tp.decoded.data[off + 1] * m.previewTint[1]) / 255),
                                    Math.round((tp.decoded.data[off + 2] * m.previewTint[2]) / 255),
                                    tp.decoded.data[off + 3]
                                );
                            } else {
                                sampledRgba.push(tp.decoded.data[off], tp.decoded.data[off + 1], tp.decoded.data[off + 2], tp.decoded.data[off + 3]);
                            }
                        }
                    }
                }
            }
            if (!baseTex && m.layers?.[0] && texProfiles.has(m.layers[0])) {
                baseTex = texProfiles.get(m.layers[0]);
            }
        }
        if (!baseTex) return null;
        if (!sampledRgba.length) {
            return {...baseTex, effectiveTexelsPerBlock: baseTex.width};
        }
        const uvOklch = profileRgbaTexels(new Uint8Array(sampledRgba), sampledRgba.length / 4, 1);
        const effDensity = uvFaceCount ? Math.round(uvTexelRatioSum / uvFaceCount) : baseTex.width;
        return {
            ...baseTex,
            singleUntintedTile: singleUntintedTile && pModels.length === 1 && !pModels[0].layers?.length,
            oklch: uvOklch,
            effectiveTexelsPerBlock: effDensity
        };
    };

    // Resolved placements share prototype elements. Offsets and world rotations
    // do not affect local UV samples, but preview tints and multipart layers do.
    const profiles = new WeakMap(), inspected = new WeakMap();
    function placementProfile(models) {
        if (models.length !== 1 || !models[0].elements?.length || models[0].layers?.length)
            return profileModelsFaceUv(models);
        const {elements, previewTint} = models[0];
        if (!profiles.has(elements)) profiles.set(elements, new Map());
        const colors = profiles.get(elements);
        const tint = Array.isArray(previewTint) ? previewTint.join(',') : '';
        if (!colors.has(tint)) colors.set(tint, profileModelsFaceUv(models));
        return colors.get(tint);
    }

    for (const p of placements) {
        repeatCounts.set(p.id, (repeatCounts.get(p.id) || 0) + 1);
        const key = (p.pos || [0, 0, 0]).join(',');
        const pModels = modelsByPosKey.get(key) || [];
        const primaryTex = placementProfile(pModels);
        const [ns] = String(p.id).includes(':') ? String(p.id).split(':') : ['minecraft', p.id];
        const ownerPack = nsPacks.get(ns)?.id || 'core';

        if ((p.kind || 'block') === 'block' && p.pos.every(Number.isInteger)) {
            blockAtPos.set(key, {placement: p, pack: ownerPack, models: pModels, tex: primaryTex});
        }

        if (pModels.length > 0 && pModels.every(m => !(m.elements?.length) && !(m.layers?.length))) {
            pushFinding({
                severity: 'bug',
                code: 'empty-geometry',
                pack: ownerPack,
                target: p.id,
                pos: p.pos,
                title: `${p.id} resolves to 0 cuboid elements and 0 sprite layers at [${p.pos.join(', ')}]`,
                detail: 'Invisible geometry in assembled corner.',
                suggestedCommand: formatCliCommand('directive.queue', [`forge:pack/${ownerPack}`], {agentRole: 'generation', finding: 'visual-defect'})
            });
        }

        for (const m of pModels) {
            if (
                (m.elements?.length || 0) === 1 &&
                m.elements[0].from?.join(',') === '0,0,0' &&
                m.elements[0].to?.join(',') === '16,16,16' &&
                Object.keys(m.elements[0].faces || {}).length === 6 &&
                primaryTex &&
                typeof primaryTex.fillRatio === 'number' &&
                primaryTex.fillRatio < 0.45 &&
                !/(glass|leaves|ice|spawner|grate|bars|roots|cage|lattice|window|oculus)/.test(p.id)
            ) {
                pushFinding({
                    severity: 'visual-bug',
                    code: 'cutout-sprite-on-full-cube',
                    pack: ownerPack,
                    target: p.id,
                    pos: p.pos,
                    title: `Cutout sprite (${Math.round(primaryTex.fillRatio * 100)}% opaque) wrapped onto a 16×16×16 full cube on ${p.id}`,
                    detail: 'Narrow cutout sprite renders 4 separated outer walls instead of a centered cross or decal geometry.',
                    suggestedCommand: formatCliCommand('directive.queue', [`forge:pack/${ownerPack}`], {agentRole: 'generation', finding: 'visual-defect'})
                });
            }

            const isRotated = Boolean((m.x && m.x % 360 !== 0) || (m.y && m.y % 360 !== 0));
            if (isRotated && /(_stairs|_slab|_wall)$/.test(p.id) && !m.uvlock) {
                pushFinding({
                    severity: 'visual-bug',
                    code: 'uv-lock-missing',
                    pack: ownerPack,
                    target: p.id,
                    pos: p.pos,
                    title: `Rotated trim ${p.id} (x=${m.x || 0}, y=${m.y || 0}) lacks uvlock=true`,
                    detail: 'Brick courses and plank grain rotate 90° out of alignment with adjacent walls at corner turns.',
                    suggestedCommand: formatCliCommand('directive.queue', [`forge:pack/${ownerPack}`], {agentRole: 'generation', finding: 'visual-defect'})
                });
            }

            if (!m.rotation && (m.elements?.length || 0) > 1 && !inspected.get(m.elements)?.has(p.id)) {
                // Local face findings are deduplicated per block ID. Keep the first position.
                if (!inspected.has(m.elements)) inspected.set(m.elements, new Set());
                inspected.get(m.elements).add(p.id);
                const localFaces = [];
                m.elements.forEach((el, elIdx) => {
                    if (el.rotation?.angle) return;
                    const box = {min: el.from, max: el.to};
                    for (const dir of Object.keys(el.faces || {})) {
                        localFaces.push({elIdx, dir, rect: extractWorldFaceRect(box, dir)});
                    }
                });
                for (let i = 0; i < localFaces.length; i++) {
                    for (let j = i + 1; j < localFaces.length; j++) {
                        const fA = localFaces[i], fB = localFaces[j];
                        if (fA.elIdx === fB.elIdx || fA.rect.axis !== fB.rect.axis) continue;
                        if (Math.abs(fA.rect.plane - fB.rect.plane) > 0.01) continue;
                        if (fA.rect.plane <= 0.01 || fA.rect.plane >= 15.99) continue;
                        const area = rectOverlapArea(fA.rect, fB.rect);
                        if (area <= 1) continue;
                        if (OPPOSITE_DIR[fA.dir] === fB.dir) {
                            pushFinding({
                                severity: 'polish',
                                code: 'internal-buried-face',
                                pack: ownerPack,
                                target: p.id,
                                pos: p.pos,
                                title: `Internal buried faces inside multi-element model ${p.id} (${Math.round(area)} px² at ${fA.rect.axis}=${fA.rect.plane})`,
                                detail: `Elements #${fA.elIdx} (${fA.dir}) and #${fB.elIdx} (${fB.dir}) share an interior plane inside solid geometry, causing unnecessary overdraw and AO shadow bleed.`,
                                suggestedCommand: formatCliCommand('directive.queue', [`forge:pack/${ownerPack}`], {agentRole: 'generation', finding: 'visual-defect'})
                            });
                        } else if (fA.dir === fB.dir) {
                            pushFinding({
                                severity: 'visual-bug',
                                code: 'coplanar-z-fighting',
                                pack: ownerPack,
                                target: p.id,
                                pos: p.pos,
                                title: `Coplanar Z-fighting inside ${p.id} (${Math.round(area)} px² on ${fA.dir} face)`,
                                detail: `Elements #${fA.elIdx} and #${fB.elIdx} render overlapping ${fA.dir} faces on ${fA.rect.axis}=${fA.rect.plane}.`,
                                suggestedCommand: formatCliCommand('directive.queue', [`forge:pack/${ownerPack}`], {agentRole: 'generation', finding: 'visual-defect'})
                            });
                        }
                    }
                }
            }

            if (p.kind === 'item' && (!m.display?.gui || !m.display?.thirdperson_righthand) && (m.elements?.length || 0) > 0) {
                pushFinding({
                    severity: 'polish',
                    code: 'missing-item-display-transform',
                    pack: ownerPack,
                    target: p.id,
                    pos: p.pos,
                    title: `3D item model ${p.id} is missing gui / thirdperson_righthand display transforms`,
                    detail: 'Custom 3D element item will render oversized in hotbar and player hand.',
                    suggestedCommand: formatCliCommand('directive.queue', [`forge:pack/${ownerPack}`], {agentRole: 'generation', finding: 'visual-defect'})
                });
            }
        }
    }

    const worldSameDirFaces = [];
    const gaps = [];
    for (const [posKey, node] of blockAtPos.entries()) {
        const [bx, by, bz] = node.placement.pos;
        let minLocalY = Infinity;
        for (const m of node.models) {
            const apply = {x: m.x || 0, y: m.y || 0};
            for (const el of m.elements || []) {
                if (el.rotation?.angle) {
                    minLocalY = Math.min(minLocalY, transformModelBox(el.from, el.to, apply, el.rotation).min[1]);
                    continue;
                }
                const tb = transformModelBox(el.from, el.to, apply);
                minLocalY = Math.min(minLocalY, tb.min[1]);
                const wb = {
                    min: [tb.min[0] + bx * 16, tb.min[1] + by * 16, tb.min[2] + bz * 16],
                    max: [tb.max[0] + bx * 16, tb.max[1] + by * 16, tb.max[2] + bz * 16]
                };
                for (const rawDir of Object.keys(el.faces || {})) {
                    const wDir = rotateFaceDir(rawDir, apply);
                    worldSameDirFaces.push({posKey, id: node.placement.id, pack: node.pack, dir: wDir, rect: extractWorldFaceRect(wb, wDir)});
                }
            }
        }
        if (by >= 1 && Number.isFinite(minLocalY) && minLocalY > 1 && node.placement.role === 'focal' && !/(cable|conduit|duct|pipe|tube|orrery|sconce|hanging|chimes|herbs|vials|mirror|head)/.test(node.placement.id)) {
            const below = blockAtPos.get(`${bx},${by - 1},${bz}`);
            if (below) {
                gaps.push({
                    severity: 'polish',
                    code: 'floating-prop-gap',
                    pack: node.pack,
                    target: node.placement.id,
                    pos: node.placement.pos,
                    title: `Focal block ${node.placement.id} floats ${minLocalY}px above [${bx}, ${by - 1}, ${bz}]`,
                    detail: `Lowest cuboid element starts at y=${minLocalY} instead of resting at y=0.`,
                    suggestedCommand: null
                });
            }
        }
    }

    for (const gap of gaps) {
        if (!wheelSupported(gap.pos.join(','), worldSameDirFaces)) pushFinding(gap);
    }

    // Compare coplanar faces only in overlapping 16-pixel cells. Preserve input order.
    const facesByPlaneBucket = new Map();
    for (const wf of worldSameDirFaces) {
        const bKey = `${wf.dir}|${wf.rect.axis}|${Math.round(wf.rect.plane * 20)}`;
        if (!facesByPlaneBucket.has(bKey)) facesByPlaneBucket.set(bKey, []);
        facesByPlaneBucket.get(bKey).push(wf);
    }
    for (const bucket of facesByPlaneBucket.values()) {
        if (bucket.length < 2) continue;
        const cells = new Map(), groups = [];
        const indexed = bucket.length > 32 && bucket.every(({rect:r}) =>
            r.u1-r.u0 <= 256 && r.v1-r.v0 <= 256 && [r.u0,r.u1,r.v0,r.v1].every(x => Math.abs(x) < 1e7));
        if (indexed) bucket.forEach(({rect:r}, i) => {
            const covered = [];
            for (let u = Math.floor(r.u0/16); u < Math.ceil(r.u1/16); u++) {
                for (let v = Math.floor(r.v0/16); v < Math.ceil(r.v1/16); v++) {
                    const key = u + ',' + v;
                    if (!cells.has(key)) cells.set(key, []);
                    const indices = cells.get(key);
                    indices.push(i);
                    covered.push(indices);
                }
            }
            groups.push(covered);
        });
        const all = indexed ? null : [...bucket.keys()];
        for (let i = 0; i < bucket.length; i++) {
            const candidates = all || (groups[i].length === 1 ? groups[i][0] : [...new Set(groups[i].flat())].sort((a,b) => a-b));
            for (const j of candidates) {
                if (j <= i) continue;
                const a = bucket[i], b = bucket[j];
                if (a.posKey === b.posKey) continue;
                if (Math.abs(a.rect.plane - b.rect.plane) > 0.01) continue;
                const area = rectOverlapArea(a.rect, b.rect);
                if (area > 1) {
                    pushFinding({
                        severity: 'visual-bug',
                        code: 'cross-block-z-fighting',
                        pack: a.pack,
                        target: `${a.id} ↔ ${b.id}`,
                        title: `Cross-block coplanar Z-fighting between ${a.id} and ${b.id} (${Math.round(area)} px²)`,
                        detail: `Overlapping ${a.dir} faces on world plane ${a.rect.axis}=${a.rect.plane}.`,
                        suggestedCommand: null
                    });
                }
            }
        }
    }

    // A brick block and its matching stair share a continuous surface. Keep
    // the full material name so plural bricks and singular brick_stairs match.
    const shapeBase = id => id.replace(/_(stairs|slab|wall)$/, '').replace(/_(brick|tile)s$/, '_$1');
    const sameSurface = (a, b) => {
        if (!a.tex.singleUntintedTile || !b.tex.singleUntintedTile
            || shapeBase(a.placement.id) !== shapeBase(b.placement.id)) return false;
        if (a.tex.target === b.tex.target) return true;
        // Core shape exports may duplicate a static tile under a shape-specific
        // filename. Compare every RGBA pixel, never just the mean colour.
        const left = a.tex.decoded, right = b.tex.decoded;
        return left.width === right.width && left.height === right.height
            && a.tex.height === left.height && b.tex.height === right.height
            && left.data.every((value, index) => value === right.data[index]);
    };
    const seenPairs = new Set();
    const dirs6 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (const [, nodeA] of blockAtPos.entries()) {
        const [x, y, z] = nodeA.placement.pos;
        for (const [dx, dy, dz] of dirs6) {
            const nodeB = blockAtPos.get(`${x + dx},${y + dy},${z + dz}`);
            if (!nodeB || nodeA.placement.id === nodeB.placement.id) continue;
            const normStem = id => String(id).replace(/^stripped_/, '').replace(/:stripped_/, ':').replace(/_(planks|bricks|brick|stairs|slab|fence|fence_gate|wall|door|trapdoor|log|stem|wood|hyphae|tiles|tile)$/, '');
            if (normStem(nodeA.placement.id) === normStem(nodeB.placement.id)) continue;

            const pairId = [nodeA.placement.id, nodeB.placement.id].sort().join(' ↔ ');
            if (seenPairs.has(pairId)) continue;
            seenPairs.add(pairId);

            if (nodeA.tex && nodeB.tex) {
                const hexA = nodeA.tex.oklch.meanHex || nodeA.tex.oklch.dominantHex;
                const hexB = nodeB.tex.oklch.meanHex || nodeB.tex.oklch.dominantHex;
                const harmony = evaluatePairHarmony(hexA, hexB);
                // Contiguous pieces of one material should match in value across a bend.
                const continuous = sameSurface(nodeA, nodeB) || (nodeA.placement.materialFamily
                    && nodeA.placement.materialFamily === nodeB.placement.materialFamily);
                if (!continuous && harmony.relation === 'value-collapse') {
                    const targetPack = nodeA.pack !== 'core' ? nodeA.pack : nodeB.pack;
                    const targetTex = nodeA.pack !== 'core' ? nodeA.tex.target : nodeB.tex.target;
                    pushFinding({
                        severity: 'visual-bug',
                        code: 'corner-value-collapse',
                        pack: targetPack,
                        target: pairId,
                        pos: [x, y, z],
                        title: `Value collapse at [${x},${y},${z}]: ${pairId} (${hexA} vs ${hexB})`,
                        detail: `${harmony.note} Silhouette edge between touching materials disappears under ambient lighting.`,
                        suggestedCommand: formatCliCommand('world.grade-harmony', [`forge:asset/${targetPack}/${targetTex}`], {dryRun: 'true'})
                    });
                } else if (harmony.relation === 'chroma-clash') {
                    pushFinding({
                        severity: 'polish',
                        code: 'corner-chroma-clash',
                        pack: nodeA.pack !== 'core' ? nodeA.pack : nodeB.pack,
                        target: pairId,
                        pos: [x, y, z],
                        title: `High-chroma tension at [${x},${y},${z}]: ${pairId}`,
                        detail: harmony.note,
                        suggestedCommand: null
                    });
                }

                const effA = nodeA.tex.effectiveTexelsPerBlock || nodeA.tex.width;
                const effB = nodeB.tex.effectiveTexelsPerBlock || nodeB.tex.width;
                if (Math.max(effA, effB) / Math.max(1, Math.min(effA, effB)) >= 1.75) {
                    pushFinding({
                        severity: 'visual-bug',
                        code: 'texel-density-mismatch',
                        pack: nodeA.pack !== 'core' ? nodeA.pack : nodeB.pack,
                        target: pairId,
                        title: `Texel density mismatch: ${nodeA.placement.id} (~${effA}px/block) touches ${nodeB.placement.id} (~${effB}px/block)`,
                        detail: 'Mixed pixel resolutions on adjacent blocks break visual scale consistency.',
                        suggestedCommand: null
                    });
                }

                if (nodeA.tex.hasFullPbr !== nodeB.tex.hasFullPbr) {
                    const missingNode = nodeA.tex.hasFullPbr ? nodeB : nodeA;
                    if (missingNode.pack !== 'core') {
                        pushFinding({
                            severity: 'visual-bug',
                            code: 'pbr-shader-seam',
                            pack: missingNode.pack,
                            target: missingNode.placement.id,
                            title: `LabPBR shader discontinuity on ${missingNode.placement.id} next to PBR-enabled ${nodeA.tex.hasFullPbr ? nodeA.placement.id : nodeB.placement.id}`,
                            detail: `${missingNode.tex.target.split('/').pop()} lacks _n.png / _s.png maps; under shaders it renders matte flat next to normal-mapped neighbors.`,
                            suggestedCommand: formatCliCommand('world.sync-pbr', [`forge:pack/${missingNode.pack}`])
                        });
                    }
                }
            }
        }
    }

    for (const [blockId, count] of repeatCounts.entries()) {
        if (count < 4) continue;
        const sampleNode = [...blockAtPos.values()].find(n => n.placement.id === blockId);
        const seams = sampleNode?.tex?.tileSeams;
        if (seams && (seams.horizontalSeamRatio > 1.75 || seams.verticalSeamRatio > 1.75)) {
            const maxRatio = Math.max(seams.horizontalSeamRatio, seams.verticalSeamRatio);
            pushFinding({
                severity: 'polish',
                code: 'tile-seam-harshness',
                pack: sampleNode.pack,
                target: sampleNode.tex.target,
                title: `Visible grid-plaid tiling seam on ${blockId} (${count}× repeat, seamRatio=${maxRatio})`,
                detail: `Wrap-around border jump exceeds interior pixel contrast by ${maxRatio}× across the 4×4 corner surface.`,
                suggestedCommand: formatCliCommand('paint.inspect', [`forge:asset/${sampleNode.pack}/${sampleNode.tex.target}`])
            });
        }
    }

    const counts = {
        bug: findings.filter(f => f.severity === 'bug').length,
        'visual-bug': findings.filter(f => f.severity === 'visual-bug').length,
        polish: findings.filter(f => f.severity === 'polish').length
    };

    return {
        totalFindings: findings.length,
        clean: findings.length === 0,
        counts,
        status: counts.bug > 0 ? 'bug-found' : counts['visual-bug'] > 0 ? 'visual-bug' : counts.polish > 0 ? 'polish-needed' : 'clean',
        findings
    };
}

function decodeSquareFrame(dataUrl) {
    if (!dataUrl) return null;
    const pngBytes = Buffer.from(dataUrl.split(',')[1], 'base64');
    let decoded = decodePNG(pngBytes);
    if (decoded.height > decoded.width && decoded.height % decoded.width === 0) {
        decoded = {
            width: decoded.width,
            height: decoded.width,
            data: decoded.data.subarray(0, decoded.width * decoded.width * 4)
        };
    }
    return decoded;
}

function cornerViewToRenderScene(resolvedEntry, viewIndex = 0) {
    const view = resolvedEntry.views?.[viewIndex] || resolvedEntry.views?.[0];
    if (!view || !view.models?.length) throw new Error(`Corner ${resolvedEntry.id} has no renderable models`);
    const textures = new Map();
    const pbrMaps = new Map();
    for (const tex of resolvedEntry.textures || []) {
        textures.set(tex.target, decodeSquareFrame(tex.data));
        if (tex.normalData || tex.specularData) {
            pbrMaps.set(tex.target, {
                normal: decodeSquareFrame(tex.normalData),
                specular: decodeSquareFrame(tex.specularData)
            });
        }
    }

    const ensureTintedTexture = (baseTarget, tint) => {
        if (!Array.isArray(tint) || !baseTarget) return baseTarget;
        const [tr, tg, tb] = tint;
        const key = `${baseTarget}@tint:${tr},${tg},${tb}`;
        if (textures.has(key)) return key;
        const baseImg = textures.get(baseTarget);
        if (!baseImg) return baseTarget;
        const tinted = new Uint8Array(baseImg.data.length);
        for (let p = 0; p < baseImg.data.length; p += 4) {
            tinted[p] = Math.round((baseImg.data[p] * tr) / 255);
            tinted[p + 1] = Math.round((baseImg.data[p + 1] * tg) / 255);
            tinted[p + 2] = Math.round((baseImg.data[p + 2] * tb) / 255);
            tinted[p + 3] = baseImg.data[p + 3];
        }
        textures.set(key, {width: baseImg.width, height: baseImg.height, data: tinted});
        if (pbrMaps.has(baseTarget)) pbrMaps.set(key, pbrMaps.get(baseTarget));
        return key;
    };

    const instances = [];
    for (const m of view.models) {
        const pos = m.offset || [0, 0, 0];
        const apply = {x: m.x || 0, y: m.y || 0, uvlock: Boolean(m.uvlock)};
        const tint = Array.isArray(m.previewTint) ? m.previewTint : null;
        if (m.elements?.length) {
            const scale = m.cornerScale && m.cornerScale !== 1 ? m.cornerScale : 1;
            const els = m.elements.map(el => {
                let faces = el.faces;
                if (tint && faces) {
                    let changed = false;
                    const remapped = {};
                    for (const [dir, face] of Object.entries(faces)) {
                        if (face.tintindex !== undefined && face.texture) {
                            remapped[dir] = {...face, texture: ensureTintedTexture(face.texture, tint)};
                            changed = true;
                        } else {
                            remapped[dir] = face;
                        }
                    }
                    if (changed) faces = remapped;
                }
                if (scale === 1) return {...el, faces, apply};
                return {
                    ...el,
                    faces,
                    from: el.from.map(v => 8 + (v - 8) * scale),
                    to: el.to.map(v => 8 + (v - 8) * scale),
                    apply
                };
            });
            instances.push({pos, elements: els});
        } else if (m.layers?.length) {
            const layerTex = m.layers[0];
            const sc = m.cornerScale && m.cornerScale !== 1 ? m.cornerScale : 0.56;
            const lo = 8 - 8 * sc;
            const hi = 8 + 8 * sc;
            instances.push({
                pos,
                elements: [{
                    from: [lo, lo, 7.6],
                    to: [hi, hi, 8.4],
                    shade: false,
                    apply: {y: m.y || 0},
                    faces: {
                        north: {uv: [0, 0, 16, 16], texture: layerTex},
                        south: {uv: [0, 0, 16, 16], texture: layerTex}
                    }
                }]
            });
        }
    }
    return {instances, textures, pbrMaps};
}

function writeContactSheetPng(renderedTiles, {outRoot, fileName, bannerText, tileSize, pickImg, bgRgb = [16, 19, 26]}) {
    if (!renderedTiles.length) return null;
    const cols = Math.min(3, renderedTiles.length);
    const rows = Math.ceil(renderedTiles.length / cols);
    const pad = 20;
    const headerH = 58;
    const captionH = 54;
    const cellW = tileSize + pad;
    const cellH = tileSize + captionH;
    const width = cols * cellW + pad;
    const height = headerH + rows * cellH + pad;
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < rgba.length; i += 4) rgba.set([bgRgb[0], bgRgb[1], bgRgb[2], 255], i);

    const banner = bannerText
        .replaceAll('·', '/')
        .replaceAll('&', 'AND')
        .replace(/[–—]/g, '-')
        .replace(/[()[\]]/g, '')
        .replace(/[^a-zA-Z0-9 -_./:]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase()
        .slice(0, 56);
    drawPixelLabel(rgba, width, Math.floor(width / 2), 18, banner, 2, [157, 230, 198, 255]);

    renderedTiles.forEach((t, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const ox = pad + col * cellW;
        const oy = headerH + row * cellH;
        const img = pickImg(t);
        for (let y = 0; y < tileSize; y++) {
            const srcStart = y * tileSize * 4;
            const dstStart = ((oy + y) * width + ox) * 4;
            rgba.set(img.data.subarray(srcStart, srcStart + tileSize * 4), dstStart);
        }
        const cleanTitle = `${t.size && t.size !== '1x' ? `${t.size.toUpperCase()} / ` : ''}${t.id.replace(/^corner-(?:vista-)?/, '').replaceAll('-', ' ')}`.slice(0, 26);
        drawPixelLabel(rgba, width, ox + Math.floor(tileSize / 2), oy + tileSize + 8, cleanTitle, 2, [230, 234, 241, 255]);
        const d = t.diagnostics.counts;
        const badgeText = t.diagnostics.clean
            ? 'CLEAN 0 ISSUES'
            : `BUG ${d.bug}  VIS ${d['visual-bug']}  POL ${d.polish}`;
        const badgeColor = d.bug > 0 ? [255, 145, 145, 255] : d['visual-bug'] > 0 ? [241, 196, 134, 255] : d.polish > 0 ? [185, 212, 253, 255] : [157, 230, 198, 255];
        drawPixelLabel(rgba, width, ox + Math.floor(tileSize / 2), oy + tileSize + 30, badgeText, 1, badgeColor);
    });

    const absContact = join(outRoot, fileName);
    writeFileSync(absContact, encodePNG(width, height, rgba));
    return `work/corners/${fileName}`;
}

// Render offline deterministic PNG proofs in BOTH Default (Vanilla) and Bliss (LabPBR + Shadows + Bloom) modes
export function renderCornerPngs(resolvedEntries, {repoRoot, suiteId = 'asset-corners-001', suiteTitle = '', tileSize = 0, sizeOverride = ''} = {}) {
    const outRoot = join(repoRoot, 'work/corners');
    mkdirSync(outRoot, {recursive: true});
    const normOverride = sizeOverride && sizeOverride !== 'preset' ? normalizeCornerSize(sizeOverride, '') : '';
    const autoTileSize = tileSize > 0
        ? tileSize
        : Math.max(360, ...resolvedEntries.map(e => CORNER_SIZE_PRESETS[e.cornerDef.size || '1x']?.tileSize || 360));
    const sizeFileTag = normOverride ? `-${normOverride}` : '';

    const renderedTiles = [];
    for (const item of resolvedEntries) {
        const {cornerDef, resolved, diagnostics} = item;
        const dir = join(outRoot, cornerDef.id);
        mkdirSync(dir, {recursive: true});
        const isOverridden = Boolean(normOverride && normOverride !== (cornerDef.nativeSize || cornerDef.size || '1x'));
        const fTag = isOverridden ? `-${normOverride}` : '';

        const assembledScene = cornerViewToRenderScene(resolved, 0);
        const assembledImg = renderScene(assembledScene.instances, assembledScene.textures, 0.48, autoTileSize);
        const assembledBlissImg = renderBlissScene(assembledScene.instances, assembledScene.textures, 0.48, autoTileSize, {pbrMaps: assembledScene.pbrMaps});
        writeFileSync(join(dir, `assembled${fTag}.png`), encodePNG(assembledImg.width, assembledImg.height, assembledImg.data));
        writeFileSync(join(dir, `assembled${fTag}-bliss.png`), encodePNG(assembledBlissImg.width, assembledBlissImg.height, assembledBlissImg.data));

        const cutawayIdx = resolved.views.findIndex(v => v.label.toLowerCase().includes('cutaway'));
        const cutawayScene = cornerViewToRenderScene(resolved, cutawayIdx >= 0 ? cutawayIdx : 0);
        const cutawayImg = renderScene(cutawayScene.instances, cutawayScene.textures, 0.58, autoTileSize);
        const cutawayBlissImg = renderBlissScene(cutawayScene.instances, cutawayScene.textures, 0.58, autoTileSize, {pbrMaps: cutawayScene.pbrMaps});
        writeFileSync(join(dir, `cutaway${fTag}.png`), encodePNG(cutawayImg.width, cutawayImg.height, cutawayImg.data));
        writeFileSync(join(dir, `cutaway${fTag}-bliss.png`), encodePNG(cutawayBlissImg.width, cutawayBlissImg.height, cutawayBlissImg.data));

        const explodedIdx = Math.max(0, (resolved.views?.length || 1) - 1);
        const explodedScene = cornerViewToRenderScene(resolved, explodedIdx);
        const explodedImg = renderScene(explodedScene.instances, explodedScene.textures, 0.48, autoTileSize);
        const explodedBlissImg = renderBlissScene(explodedScene.instances, explodedScene.textures, 0.48, autoTileSize, {pbrMaps: explodedScene.pbrMaps});
        writeFileSync(join(dir, `exploded${fTag}.png`), encodePNG(explodedImg.width, explodedImg.height, explodedImg.data));
        writeFileSync(join(dir, `exploded${fTag}-bliss.png`), encodePNG(explodedBlissImg.width, explodedBlissImg.height, explodedBlissImg.data));

        renderedTiles.push({
            id: cornerDef.id,
            size: cornerDef.size || '1x',
            title: cornerDef.title || cornerDef.id,
            packs: cornerDef.packs || [],
            diagnostics,
            assembledImg,
            assembledBlissImg,
            assembledPath: `work/corners/${cornerDef.id}/assembled${fTag}.png`,
            assembledBlissPath: `work/corners/${cornerDef.id}/assembled${fTag}-bliss.png`,
            cutawayPath: `work/corners/${cornerDef.id}/cutaway${fTag}.png`,
            cutawayBlissPath: `work/corners/${cornerDef.id}/cutaway${fTag}-bliss.png`,
            explodedPath: `work/corners/${cornerDef.id}/exploded${fTag}.png`,
            explodedBlissPath: `work/corners/${cornerDef.id}/exploded${fTag}-bliss.png`
        });
    }

    const baseBanner = `${suiteTitle || `ASSET CORNERS / ${suiteId}`}${normOverride ? ` / ${normOverride.toUpperCase()}` : ''}`;
    const contactPath = writeContactSheetPng(renderedTiles, {
        outRoot,
        fileName: `${suiteId}${sizeFileTag}-contact.png`,
        bannerText: `${baseBanner} / DEFAULT`,
        tileSize: autoTileSize,
        pickImg: t => t.assembledImg,
        bgRgb: [16, 19, 26]
    });
    const contactBlissPath = writeContactSheetPng(renderedTiles, {
        outRoot,
        fileName: `${suiteId}${sizeFileTag}-bliss-contact.png`,
        bannerText: `${baseBanner} / BLISS LABPBR`,
        tileSize: autoTileSize,
        pickImg: t => t.assembledBlissImg,
        bgRgb: [12, 17, 29]
    });

    return {renderedTiles, contactPath, contactBlissPath};
}

export function listCornerDefinitions(repoRoot) {
    const hydrateDef = (def, origin, extra = {}) => {
        const recipe = def.recipe || def.placements?._vistaRecipe || def.placements?._cornerRecipe || null;
        const kind = def.kind || (def.placements?._vistaRecipe ? 'biome-vista' : 'architectural');
        const inferred = inferCornerSizeFromPlacements(def.placements);
        const size = def.size || inferred.size;
        return {
            ...def,
            kind,
            size,
            nativeSize: size,
            dimensions: inferred.dimensions,
            ...(recipe ? {recipe} : {}),
            suiteId: def.suiteId || 'asset-corners-001',
            origin,
            ...extra
        };
    };
    const map = new Map();
    for (const def of builtInCornerDefinitions()) {
        map.set(def.id, hydrateDef(def, 'built-in'));
    }
    for (const pack of discoverContentPacks({repoRoot}).filter(p=>p.kind==='mod')) {
        const folder = join(pack.root, 'src/gametest/resources/corners');
        if (!existsSync(folder)) continue;
        for (const file of readdirSync(folder).filter(name=>name.endsWith('.json')).sort()) {
            const def = JSON.parse(readFileSync(join(folder, file), 'utf8'));
            if (!CORNER_ID_PATTERN.test(def.id || '') || map.has(def.id) || !def.placements?.length)
                throw Error('Invalid or duplicate GameTest corner in '+pack.id+'/'+file);
            map.set(def.id, hydrateDef(def, 'gametest'));
        }
    }
    const dir = join(repoRoot, 'review/corners');
    if (existsSync(dir)) {
        for (const f of readdirSync(dir).filter(n => n.endsWith('.json')).sort()) {
            const doc = readJsonSafe(join(dir, f));
            if (doc?.id && Array.isArray(doc.placements)) {
                map.set(doc.id, hydrateDef(doc, 'saved', {
                    suiteId: doc.suiteId || 'asset-corners-custom',
                    file: `review/corners/${f}`
                }));
            }
        }
    }
    return [...map.values()];
}

export function synthesizeCornerFromSelection(ctx, {
    selection = [],
    id = '',
    title = '',
    suiteId = 'asset-corners-custom',
    size = '',
    stack = 'enigmatica_2_179'
} = {}) {
    const {repoRoot, outDir, packConfig} = ctx;
    const refs = normalizeSelection(selection);
    const roots = cornerPackRoots(repoRoot, outDir);
    const eco = analyzeModpackWorldEcology(packConfig, {stack});

    const blocks = [];
    const items = [];
    const involvedPacks = new Set();
    let baseSlug = id || '';
    let autoTitle = title || '';

    const addBlock = blk => {
        if (blk && !blocks.includes(blk) && blockExistsInRoots(blk, roots)) blocks.push(blk);
    };
    const addItem = itm => {
        if (itm && !items.includes(itm) && itemExistsInRoots(itm, roots)) items.push(itm);
    };

    for (const ref of refs) {
        if (ref.kind === 'world-scene') {
            const sc = eco.scenes.find(s => s.id === ref.sceneId) || eco.scenes[0];
            if (sc) {
                if (!baseSlug) baseSlug = `corner-${sc.id.replace(':', '-')}`;
                if (!autoTitle) autoTitle = `Asset Corner · ${sc.id}`;
                involvedPacks.add(sc.pack);
                for (const p of sc.connectedPacks || []) involvedPacks.add(p);
                for (const b of sc.topBlocks || []) addBlock(b.id);
            }
        } else if (ref.kind === 'world-biome') {
            const bm = eco.biomes.find(b => b.id === ref.biomeId);
            if (bm) {
                if (!baseSlug) baseSlug = `corner-biome-${bm.id.replace(':', '-')}`;
                if (!autoTitle) autoTitle = `Biome Corner · ${bm.label}`;
                for (const p of bm.connectedPacks || []) involvedPacks.add(p);
                for (const st of bm.naturalStrata || []) addBlock(st);
                for (const scRef of bm.structures || []) {
                    const sc = eco.scenes.find(s => s.id === scRef.id);
                    for (const b of (sc?.topBlocks || []).slice(0, 5)) addBlock(b.id);
                }
            }
        } else if (ref.kind === 'pack') {
            involvedPacks.add(ref.pack);
            if (!baseSlug) baseSlug = `corner-pack-${ref.pack.replaceAll('_', '-')}`;
            if (!autoTitle) autoTitle = `Pack Corner · ${ref.pack}`;
            const packScenes = eco.scenes.filter(s => s.pack === ref.pack);
            for (const sc of packScenes.slice(0, 2)) {
                for (const b of sc.topBlocks || []) addBlock(b.id);
            }
            const packObj = discoverContentPacks(packConfig).find(p => p.id === ref.pack);
            if (packObj?.resources && existsSync(packObj.resources)) {
                for (const ns of packObj.namespaces || [ref.pack]) {
                    const bsDir = join(packObj.resources, `assets/${ns}/blockstates`);
                    if (existsSync(bsDir)) {
                        for (const f of readdirSync(bsDir).filter(n => n.endsWith('.json')).sort().slice(0, 12)) {
                            addBlock(`${ns}:${f.slice(0, -5)}`);
                        }
                    }
                    const itemDir = join(packObj.resources, `assets/${ns}/models/item`);
                    if (existsSync(itemDir)) {
                        for (const f of readdirSync(itemDir).filter(n => n.endsWith('.json')).sort()) {
                            const cand = `${ns}:${f.slice(0, -5)}`;
                            if (!blockExistsInRoots(cand, roots)) addItem(cand);
                            if (items.length >= 2) break;
                        }
                    }
                }
            }
        } else if (ref.kind === 'asset') {
            involvedPacks.add(ref.pack);
            if (ref.logicalId) {
                if (ref.category === 'item' && !blockExistsInRoots(ref.logicalId, roots)) addItem(ref.logicalId);
                else addBlock(ref.logicalId);
            }
        }
    }

    const byRole = {floor: [], wall: [], pillar: [], stairs: [], slab: [], trim: [], focal: [], light: []};
    for (const blk of blocks) {
        const r = classifyBlockRole(blk);
        byRole[r].push(blk);
    }

    for (const base of [...byRole.wall, ...byRole.floor]) {
        if (!byRole.stairs.length && blockExistsInRoots(`${base}_stairs`, roots)) byRole.stairs.push(`${base}_stairs`);
        if (!byRole.slab.length && blockExistsInRoots(`${base}_slab`, roots)) byRole.slab.push(`${base}_slab`);
    }

    const floor = byRole.floor[0] || byRole.wall[1] || 'minecraft:deepslate_bricks';
    const floorAlt = byRole.floor[1] || null;
    const wallA = byRole.wall[0] || byRole.floor[0] || 'minecraft:stone_bricks';
    const wallB = byRole.wall[1] || byRole.wall[0] || floor;
    const pillar = byRole.pillar[0] || wallA;
    const stairs = byRole.stairs[0] || (blockExistsInRoots('minecraft:stone_brick_stairs', roots) ? 'minecraft:stone_brick_stairs' : null);
    const slab = byRole.slab[0] || (blockExistsInRoots('minecraft:stone_brick_slab', roots) ? 'minecraft:stone_brick_slab' : null);
    const trim = byRole.trim[0] || null;
    const focals = byRole.focal.slice(0, 4);
    const lights = byRole.light.length ? byRole.light : (blockExistsInRoots('minecraft:lantern', roots) ? ['minecraft:lantern'] : []);
    if (floor.startsWith('minecraft:') || lights.some(l => l.startsWith('minecraft:'))) involvedPacks.add('core');

    const cornerId = slugifyId(baseSlug || `corner-${(wallA.split(':')[1] || 'custom').replaceAll('_', '-')}`);
    if (!CORNER_ID_PATTERN.test(cornerId)) throw new Error(`Invalid corner ID: ${cornerId}`);
    const hasBiomeRef = refs.some(r => r.kind === 'world-biome');
    const chosenSize = normalizeCornerSize(size, hasBiomeRef ? '3x' : '1x');
    const isBiomeVista = hasBiomeRef && chosenSize !== '1x';
    const recipe = isBiomeVista
        ? {
            deepStrata: byRole.floor[2] || 'minecraft:deepslate',
            midStrata: byRole.floor[1] || 'minecraft:stone',
            topGround: floor,
            topAlt: floorAlt || floor,
            liquid: 'minecraft:water',
            shore: floorAlt || 'minecraft:mossy_cobblestone',
            bridgeSlab: slab,
            trunk: byRole.pillar[0] || 'minecraft:oak_log',
            leaves: blockExistsInRoots('minecraft:oak_leaves', roots) ? 'minecraft:oak_leaves' : wallA,
            wallA,
            wallB,
            pillar,
            stairs,
            trim,
            focals,
            lights,
            items
        }
        : {floor, floorAlt, wallA, wallB, pillar, stairs, slab, trim, focals, lights, items};
    const placements = isBiomeVista
        ? assembleBiomeVistaPlacements({...recipe, size: chosenSize})
        : assembleCornerPlacements({...recipe, size: chosenSize});

    return {
        schema: 1,
        id: cornerId,
        kind: isBiomeVista ? 'biome-vista' : 'architectural',
        size: chosenSize,
        suiteId: slugifyId(suiteId),
        title: autoTitle || `Asset Corner · ${cornerId}`,
        description: `Co-located ${chosenSize} asset corner combining ${[...involvedPacks].join(', ')} blocks, transitions, and props for seam, UV, harmony, and polish evaluation.`,
        packs: [...involvedPacks],
        recipe,
        placements
    };
}

function groupDefsIntoSuites(defs, explicitSuiteId = null) {
    const suiteMetaById = new Map(CORNER_SUITES.map(s => [s.id, s]));
    const buckets = new Map();
    for (const def of defs) {
        const sid = explicitSuiteId || def.suiteId || 'asset-corners-001';
        if (!buckets.has(sid)) buckets.set(sid, []);
        buckets.get(sid).push(def);
    }

    const suites = [];
    for (const [sid, list] of buckets.entries()) {
        const meta = suiteMetaById.get(sid);
        for (let chunkIdx = 0; chunkIdx < list.length; chunkIdx += 12) {
            const slice = list.slice(chunkIdx, chunkIdx + 12);
            const actualId = chunkIdx === 0 ? sid : `${sid}-${Math.floor(chunkIdx / 12) + 1}`;
            suites.push({
                id: slugifyId(actualId),
                shortLabel: meta?.shortLabel || actualId,
                title: meta?.title || `Asset Corners · ${actualId}`,
                description: meta?.description || 'L-shaped architectural corners and multi-chunk biome vistas combining blocks, transitions, machines, lighting, and props.',
                defs: slice,
                manifest: {
                    schema: 1,
                    id: slugifyId(actualId),
                    title: meta?.title || `Asset Corners · ${actualId}`,
                    description: meta?.description || 'L-shaped architectural corners and multi-chunk biome vistas combining blocks, transitions, machines, lighting, and props.',
                    entries: slice.map(d => ({
                        id: d.id,
                        name: d.title || d.id,
                        kind: 'corner',
                        focus: d.description || '',
                        ...(d.biomeTint ? {biomeTint: d.biomeTint} : {}),
                        placements: d.placements
                    }))
                }
            });
        }
    }
    return suites;
}

// Synchronous multi-suite Asset Corner analysis & optional PNG proof rendering
export function inspectAssetCornersSync(ctx, {
    stage = '',
    cornerIds = null,
    suiteFilter = null,
    packFilter = null,
    sizeOverride = '',
    sizeFilter = '',
    onlyWithIssues = false,
    renderPngs = false,
    suiteId = null,
    webglUrlsBySuite = null
} = {}) {
    const {repoRoot, outDir} = ctx;
    const materials = stage ? null : activeMaterials(repoRoot, outDir);
    const roots = cornerPackRoots(repoRoot, outDir, materials);
    let defs = listCornerDefinitions(repoRoot);
    // A staged review must resolve both geometry and diagnostics against the same
    // ordered overlays. It has separate capture proofs and no resized layouts.
    if (stage) {
        const valid = name => typeof name === 'string' && /^vista-stage[1-9][0-9]*$/.test(name);
        if (!valid(stage)) throw new Error('Invalid corner preview stage');
        if (renderPngs || (sizeOverride && sizeOverride !== 'preset')) {
            throw new Error('Corner previews support read-only native layouts');
        }
        const load = file => JSON.parse(readFileSync(join(repoRoot, 'work', stage, file), 'utf8'));
        const {suite, layers} = load('preview.json');
        if (!Array.isArray(layers) || !layers.every(valid) || layers.at(-1) !== stage) {
            throw new Error('Invalid corner preview layers');
        }
        if (suiteFilter && suiteFilter !== suite) throw new Error('Preview belongs to ' + suite);
        for (const layer of layers) {
            const overlay = join(repoRoot, 'work', layer, 'overlay');
            if (!existsSync(join(overlay, '.producers.json'))) throw new Error('Missing overlay ' + layer);
            roots.push(overlay);
        }
        const {items} = load('query.json');
        const staged = new Map(items.map(item => [item.id, item]));
        defs = defs.filter(d => d.suiteId === suite);
        if (!defs.length || defs.length !== staged.size || items.length !== staged.size) {
            throw new Error('Incomplete corner preview');
        }
        defs = defs.map(def => {
            const item = staged.get(def.id);
            if (!Array.isArray(item?.placements) || !item.placements.length) {
                throw new Error('Missing preview placements for ' + def.id);
            }
            return {...def, placements: item.placements, dimensions: item.dimensions};
        });
    }

    if (Array.isArray(cornerIds) && cornerIds.length) {
        const allow = new Set(cornerIds);
        defs = defs.filter(d => allow.has(d.id));
    }
    if (suiteFilter) {
        defs = defs.filter(d => (d.suiteId || 'asset-corners-001') === suiteFilter);
    }
    if (packFilter) {
        defs = defs.filter(d => (d.packs || []).includes(packFilter));
    }
    if (sizeFilter && sizeFilter !== 'preset') {
        const want = normalizeCornerSize(sizeFilter, '');
        if (want) defs = defs.filter(d => (d.size || '1x') === want);
    }
    const normOverride = sizeOverride && sizeOverride !== 'preset' ? normalizeCornerSize(sizeOverride, '') : '';
    if (normOverride) {
        defs = defs.map(d => resizeCornerDefinition(d, normOverride));
    }
    if (!defs.length) {
        return {
            schema: 1,
            suiteId: suiteId || suiteFilter || 'asset-corners-001',
            sizePresets: Object.values(CORNER_SIZE_PRESETS),
            activeSizeOverride: normOverride || 'preset',
            suites: [],
            suiteManifests: [],
            total: 0,
            corners: [],
            summary: {totalCorners: 0, totalSuites: 0, cleanCorners: 0, totalBugs: 0, totalVisualBugs: 0, totalPolishIssues: 0}
        };
    }

    const groupedSuites = groupDefsIntoSuites(defs, (Array.isArray(cornerIds) && cornerIds.length === 1 && suiteId) ? suiteId : null);
    const allCorners = [];
    const suitesOut = [];
    const suiteManifests = [];
    const previewFile = name => {
        const file = join('work', stage, name);
        return existsSync(join(repoRoot, file)) ? file : null;
    };
    const suiteFileTag = normOverride ? `-${normOverride}` : '';

    for (const suite of groupedSuites) {
        const resolvedCohort = resolveCohort(suite.manifest, roots);
        const evaluated = [];
        for (const def of suite.defs) {
            const resEntry = resolvedCohort.entries.find(e => e.id === def.id);
            if (!resEntry) continue;
            const diagnostics = evaluateCornerDiagnostics(def, resEntry, {repoRoot, outDir, roots});
            evaluated.push({cornerDef: def, resolved: resEntry, diagnostics});
        }

        let pngOutputs = null;
        if (renderPngs && evaluated.length) {
            pngOutputs = renderCornerPngs(evaluated, {
                repoRoot,
                suiteId: suite.id,
                suiteTitle: suite.shortLabel || suite.title,
                sizeOverride: normOverride
            });
        }

        const baseWebglUrl = webglUrlsBySuite?.get(suite.id)
            || (existsSync(join(repoRoot, 'work/reviews', `${suite.id}.html`)) ? `/reviews/${suite.id}.html` : null);
        const contactRel = pngOutputs?.contactPath
            || (existsSync(join(repoRoot, `work/corners/${suite.id}${suiteFileTag}-contact.png`))
                ? `work/corners/${suite.id}${suiteFileTag}-contact.png`
                : existsSync(join(repoRoot, `work/corners/${suite.id}-contact.png`))
                    ? `work/corners/${suite.id}-contact.png`
                    : null);
        const contactBlissRel = pngOutputs?.contactBlissPath
            || (existsSync(join(repoRoot, `work/corners/${suite.id}${suiteFileTag}-bliss-contact.png`))
                ? `work/corners/${suite.id}${suiteFileTag}-bliss-contact.png`
                : existsSync(join(repoRoot, `work/corners/${suite.id}-bliss-contact.png`))
                    ? `work/corners/${suite.id}-bliss-contact.png`
                    : null);

        const suiteCorners = evaluated.map(({cornerDef, resolved, diagnostics}) => {
            const distinctAssets = [...new Set(cornerDef.placements.map(p => p.id))];
            const inferred = inferCornerSizeFromPlacements(cornerDef.placements);
            const activeSize = cornerDef.size || inferred.size;
            const nativeSize = cornerDef.nativeSize || activeSize;
            const fTag = (normOverride && normOverride !== nativeSize) ? `-${normOverride}` : '';
            const singleSheetExists = existsSync(join(repoRoot, 'work/reviews', `${cornerDef.id}.html`));
            const assembledPngRel = `work/corners/${cornerDef.id}/assembled${fTag}.png`;
            const assembledBlissPngRel = `work/corners/${cornerDef.id}/assembled${fTag}-bliss.png`;
            const cutawayPngRel = `work/corners/${cornerDef.id}/cutaway${fTag}.png`;
            const cutawayBlissPngRel = `work/corners/${cornerDef.id}/cutaway${fTag}-bliss.png`;
            const explodedPngRel = `work/corners/${cornerDef.id}/exploded${fTag}.png`;
            const explodedBlissPngRel = `work/corners/${cornerDef.id}/exploded${fTag}-bliss.png`;
            const sheetBase = singleSheetExists ? `/reviews/${cornerDef.id}.html` : baseWebglUrl;
            const anchor = singleSheetExists ? '' : `#${cornerDef.id}`;
            return {
                id: cornerDef.id,
                kind: cornerDef.kind || 'architectural',
                size: activeSize,
                nativeSize,
                dimensions: inferred.dimensions,
                canResize: Boolean(cornerDef.recipe),
                suiteId: suite.id,
                suiteTitle: suite.shortLabel || suite.title,
                uri: `forge:corner/${cornerDef.id}`,
                title: cornerDef.title || cornerDef.id,
                description: cornerDef.description || '',
                origin: cornerDef.origin || 'built-in',
                packs: cornerDef.packs || [],
                placementCount: cornerDef.placements.length,
                distinctAssetCount: distinctAssets.length,
                distinctAssets,
                placements: cornerDef.placements,
                snapshot: resolved.snapshot,
                views: resolved.views.map(v => v.label),
                textureCount: resolved.textures.length,
                pbrTextureCount: resolved.textures.filter(t => t.hasPbr).length,
                diagnostics,
                proofs: stage ? {
                    stage,
                    contactSheetPng: previewFile('Bliss-vistas.png'),
                    detailsPng: previewFile('Bliss-details.png'),
                    comparison: previewFile('index.html')
                } : {
                    assembledPng: existsSync(join(repoRoot, assembledPngRel)) ? assembledPngRel : null,
                    assembledBlissPng: existsSync(join(repoRoot, assembledBlissPngRel)) ? assembledBlissPngRel : null,
                    cutawayPng: existsSync(join(repoRoot, cutawayPngRel)) ? cutawayPngRel : null,
                    cutawayBlissPng: existsSync(join(repoRoot, cutawayBlissPngRel)) ? cutawayBlissPngRel : null,
                    explodedPng: existsSync(join(repoRoot, explodedPngRel)) ? explodedPngRel : null,
                    explodedBlissPng: existsSync(join(repoRoot, explodedBlissPngRel)) ? explodedBlissPngRel : null,
                    contactSheetPng: contactRel,
                    contactSheetBlissPng: contactBlissRel,
                    webglReviewUrl: sheetBase ? `${sheetBase}${anchor}` : null,
                    webglBlissReviewUrl: sheetBase ? `${sheetBase}?renderer=bliss${anchor}` : null
                }
            };
        });

        suiteManifests.push(suite.manifest);
        const sizeParam = normOverride ? `&size=${encodeURIComponent(normOverride)}` : '';
        suitesOut.push({
            id: suite.id,
            shortLabel: suite.shortLabel,
            title: suite.title,
            description: suite.description,
            cornerCount: suiteCorners.length,
            cleanCount: suiteCorners.filter(c => c.diagnostics.clean).length,
            bugCount: suiteCorners.reduce((n, c) => n + c.diagnostics.counts.bug, 0),
            visualBugCount: suiteCorners.reduce((n, c) => n + c.diagnostics.counts['visual-bug'], 0),
            polishCount: suiteCorners.reduce((n, c) => n + c.diagnostics.counts.polish, 0),
            sizes: [...new Set(suiteCorners.map(c => c.size))],
            contactSheetPng: contactRel,
            contactSheetBlissPng: contactBlissRel,
            contactImageUrl: `/api/corner-image.png?id=${encodeURIComponent(suite.id)}&view=contact&renderer=default${sizeParam}`,
            contactBlissImageUrl: `/api/corner-image.png?id=${encodeURIComponent(suite.id)}&view=contact&renderer=bliss${sizeParam}`,
            webglReviewUrl: baseWebglUrl,
            webglBlissReviewUrl: baseWebglUrl ? `${baseWebglUrl}?renderer=bliss` : null
        });
        if (stage) {
            Object.assign(suitesOut.at(-1), {
                stage, contactSheetPng: previewFile('Bliss-vistas.png'),
                contactSheetBlissPng: previewFile('Bliss-vistas.png'),
                contactImageUrl: null, contactBlissImageUrl: null,
                webglReviewUrl: null, webglBlissReviewUrl: null
            });
        }
        allCorners.push(...suiteCorners);
    }

    const filteredCorners = onlyWithIssues ? allCorners.filter(c => !c.diagnostics.clean) : allCorners;
    const summary = {
        totalSuites: suitesOut.length,
        ...(materials ? {materialPack: 'E2 materials'} : {}),
        ...(stage ? {stage} : {}),
        totalCorners: filteredCorners.length,
        cleanCorners: filteredCorners.filter(c => c.diagnostics.clean).length,
        totalBugs: filteredCorners.reduce((n, c) => n + c.diagnostics.counts.bug, 0),
        totalVisualBugs: filteredCorners.reduce((n, c) => n + c.diagnostics.counts['visual-bug'], 0),
        totalPolishIssues: filteredCorners.reduce((n, c) => n + c.diagnostics.counts.polish, 0),
        activeSizeOverride: normOverride || 'preset',
        contactSheetPng: suitesOut[0]?.contactSheetPng || null,
        webglReviewUrl: suitesOut[0]?.webglReviewUrl || null
    };

    return {
        schema: 1,
        suiteId: suitesOut[0]?.id || 'asset-corners-001',
        sizePresets: Object.values(CORNER_SIZE_PRESETS),
        activeSizeOverride: normOverride || 'preset',
        suites: suitesOut,
        suiteManifests,
        summary,
        corners: filteredCorners
    };
}

export async function analyzeAssetCorners(ctx, {
    cornerIds = null,
    suiteFilter = null,
    packFilter = null,
    sizeOverride = '',
    sizeFilter = '',
    onlyWithIssues = false,
    renderPngs = false,
    buildWebglSheet = false,
    suiteId = null
} = {}) {
    const {repoRoot, outDir, runtimeConfig} = ctx;
    const syncRes = inspectAssetCornersSync(ctx, {
        cornerIds,
        suiteFilter,
        packFilter,
        sizeOverride,
        sizeFilter,
        onlyWithIssues,
        renderPngs,
        suiteId
    });
    if (!buildWebglSheet || !syncRes.suiteManifests?.length) {
        const {suiteManifests: _omit, ...clean} = syncRes;
        return clean;
    }
    const webglUrlsBySuite = new Map();
    const materialRoot = activeMaterials(repoRoot, outDir);
    let webglWarning = null;
    for (const manifest of syncRes.suiteManifests) {
        try {
            const built = await buildDynamicCohortSheet(repoRoot, {
                id: manifest.id,
                title: manifest.title,
                description: manifest.description,
                entries: manifest.entries
            }, {outDir, config: runtimeConfig, materialRoot});
            webglUrlsBySuite.set(manifest.id, built.url);
        } catch (err) {
            webglWarning = err.message;
        }
    }
    const refreshed = inspectAssetCornersSync(ctx, {
        cornerIds,
        suiteFilter,
        packFilter,
        sizeOverride,
        sizeFilter,
        onlyWithIssues,
        renderPngs: false,
        suiteId,
        webglUrlsBySuite
    });
    const {suiteManifests: _omit, ...clean} = refreshed;
    if (webglWarning) clean.webglWarning = webglWarning;
    return clean;
}

export async function composeAndBuildAssetCorner(ctx, {
    selection = [],
    id = '',
    title = '',
    suite = '',
    size = '',
    stack = 'enigmatica_2_179',
    saveDefinition = true,
    renderPngs = true,
    buildWebglSheet = true
} = {}) {
    const {repoRoot} = ctx;
    const refs = normalizeSelection(selection);

    let targetCornerIds = null;
    let singleSuiteId = null;
    let sizeOverride = size || '';
    if (refs.length && refs.every(r => r.kind === 'corner')) {
        targetCornerIds = refs.map(r => r.cornerId);
        if (targetCornerIds.length === 1) singleSuiteId = targetCornerIds[0];
    } else if (!refs.length && !id) {
        return analyzeAssetCorners(ctx, {
            suiteFilter: suite || null,
            sizeOverride,
            renderPngs,
            buildWebglSheet
        });
    } else {
        const spec = synthesizeCornerFromSelection(ctx, {
            selection: refs,
            id,
            title,
            suiteId: suite || 'asset-corners-custom',
            size,
            stack
        });
        if (saveDefinition) {
            const outPath = join(repoRoot, 'review/corners', `${spec.id}.json`);
            mkdirSync(dirname(outPath), {recursive: true});
            writeFileSync(outPath, JSON.stringify(spec, null, 2) + '\n');
        }
        targetCornerIds = [spec.id];
        singleSuiteId = spec.id;
        sizeOverride = '';
    }

    return analyzeAssetCorners(ctx, {
        cornerIds: targetCornerIds,
        sizeOverride,
        renderPngs,
        buildWebglSheet,
        suiteId: singleSuiteId
    });
}
