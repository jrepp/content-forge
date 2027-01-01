// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Modpack World-Data Ecology, 3D Block Adjacency, OKLCH Palette Harmony,
// Shader Color-Grading & Content Gap/Opportunity Service.
import {existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {
    hexToOklch,
    profileRgbaTexels,
    evaluatePairHarmony,
    organizeScenePalette,
    deriveShaderGradingProfile
} from '../color-theory.js';
import {decodeStructure, isAir, resource} from '../worldgen.mjs';
import {discoverContentPacks, selectContentPack} from '../content-packs.mjs';
import {loadStackTargets} from '../stack-targets.mjs';
import {registryPlan} from '../registry-plan.mjs';
import {decodePNG} from '../../producers/raster/png.mjs';
import {buildModBlockPbr} from '../../producers/raster/mod-block-pbr.mjs';
import {loadEnigmaticaIndex} from './enigmatica.mjs';

const intToHex = n => Number.isInteger(n) ? '#' + (n & 0xffffff).toString(16).padStart(6, '0') : null;

// Canonical vanilla 1.20.4 biome baselines (atmosphere + natural surface/subsurface/canopy blocks)
const VANILLA_BIOME_BASELINES = Object.freeze({
    'minecraft:plains': {
        label: 'Plains',
        temperature: 0.8,
        downfall: 0.4,
        effects: {skyColor: '#78a7ff', fogColor: '#c0d8ff', waterColor: '#3f76e4', grassColor: '#91bd59', foliageColor: '#77ab2f'},
        strata: ['minecraft:grass_block', 'minecraft:dirt', 'minecraft:stone', 'minecraft:deepslate', 'minecraft:oak_log', 'minecraft:oak_leaves', 'minecraft:dandelion']
    },
    'minecraft:forest': {
        label: 'Forest',
        temperature: 0.7,
        downfall: 0.8,
        effects: {skyColor: '#79a6ff', fogColor: '#c0d8ff', waterColor: '#3f76e4', grassColor: '#79c05a', foliageColor: '#59ae30'},
        strata: ['minecraft:grass_block', 'minecraft:dirt', 'minecraft:stone', 'minecraft:oak_log', 'minecraft:oak_leaves', 'minecraft:birch_log', 'minecraft:birch_leaves']
    },
    'minecraft:taiga': {
        label: 'Taiga',
        temperature: 0.25,
        downfall: 0.8,
        effects: {skyColor: '#7da3ff', fogColor: '#c0d8ff', waterColor: '#3f76e4', grassColor: '#86b783', foliageColor: '#68a464'},
        strata: ['minecraft:podzol', 'minecraft:coarse_dirt', 'minecraft:cobblestone', 'minecraft:spruce_log', 'minecraft:spruce_leaves', 'minecraft:fern', 'minecraft:sweet_berry_bush']
    },
    'minecraft:snowy_taiga': {
        label: 'Snowy Taiga',
        temperature: -0.5,
        downfall: 0.4,
        effects: {skyColor: '#839eff', fogColor: '#c0d8ff', waterColor: '#3d57d6', grassColor: '#80b497', foliageColor: '#60a17b'},
        strata: ['minecraft:snow_block', 'minecraft:snow', 'minecraft:podzol', 'minecraft:spruce_log', 'minecraft:spruce_leaves', 'minecraft:ice', 'minecraft:stone']
    },
    'minecraft:snowy_plains': {
        label: 'Snowy Plains',
        temperature: 0.0,
        downfall: 0.5,
        effects: {skyColor: '#849eff', fogColor: '#c0d8ff', waterColor: '#3d57d6', grassColor: '#80b497', foliageColor: '#60a17b'},
        strata: ['minecraft:snow_block', 'minecraft:snow', 'minecraft:dirt', 'minecraft:packed_ice', 'minecraft:spruce_log', 'minecraft:stone']
    },
    'minecraft:swamp': {
        label: 'Swamp',
        temperature: 0.8,
        downfall: 0.9,
        effects: {skyColor: '#78a7ff', fogColor: '#c0d8ff', waterColor: '#617b64', grassColor: '#6a7039', foliageColor: '#6a7039'},
        strata: ['minecraft:grass_block', 'minecraft:mud', 'minecraft:clay', 'minecraft:oak_log', 'minecraft:oak_leaves', 'minecraft:vine', 'minecraft:lily_pad', 'minecraft:water']
    },
    'minecraft:mangrove_swamp': {
        label: 'Mangrove Swamp',
        temperature: 0.8,
        downfall: 0.9,
        effects: {skyColor: '#78a7ff', fogColor: '#c0d8ff', waterColor: '#3a7a6a', grassColor: '#6a7039', foliageColor: '#8db127'},
        strata: ['minecraft:mud', 'minecraft:muddy_mangrove_roots', 'minecraft:mangrove_roots', 'minecraft:mangrove_log', 'minecraft:mangrove_leaves', 'minecraft:moss_carpet', 'minecraft:water']
    },
    'minecraft:dark_forest': {
        label: 'Dark Forest',
        temperature: 0.7,
        downfall: 0.8,
        effects: {skyColor: '#79a6ff', fogColor: '#c0d8ff', waterColor: '#3f76e4', grassColor: '#507a32', foliageColor: '#59ae30'},
        strata: ['minecraft:grass_block', 'minecraft:dark_oak_log', 'minecraft:dark_oak_leaves', 'minecraft:red_mushroom_block', 'minecraft:brown_mushroom_block', 'minecraft:cobblestone']
    },
    'minecraft:meadow': {
        label: 'Meadow',
        temperature: 0.5,
        downfall: 0.8,
        effects: {skyColor: '#7ba4ff', fogColor: '#c0d8ff', waterColor: '#0e4ecf', grassColor: '#83bb6d', foliageColor: '#63a948'},
        strata: ['minecraft:grass_block', 'minecraft:stone', 'minecraft:calcite', 'minecraft:cornflower', 'minecraft:allium', 'minecraft:oak_log']
    },
    'minecraft:savanna': {
        label: 'Savanna',
        temperature: 2.0,
        downfall: 0.0,
        effects: {skyColor: '#6eb1ff', fogColor: '#c0d8ff', waterColor: '#3f76e4', grassColor: '#bfb755', foliageColor: '#aea42a'},
        strata: ['minecraft:grass_block', 'minecraft:coarse_dirt', 'minecraft:acacia_log', 'minecraft:acacia_leaves', 'minecraft:terracotta', 'minecraft:stone']
    },
    'minecraft:desert': {
        label: 'Desert',
        temperature: 2.0,
        downfall: 0.0,
        effects: {skyColor: '#6eb1ff', fogColor: '#c0d8ff', waterColor: '#32a598', grassColor: '#bfb755', foliageColor: '#aea42a'},
        strata: ['minecraft:sand', 'minecraft:sandstone', 'minecraft:cut_sandstone', 'minecraft:dead_bush', 'minecraft:cactus', 'minecraft:terracotta']
    },
    'minecraft:badlands': {
        label: 'Badlands',
        temperature: 2.0,
        downfall: 0.0,
        effects: {skyColor: '#6eb1ff', fogColor: '#c0d8ff', waterColor: '#3f76e4', grassColor: '#90814d', foliageColor: '#9e814d'},
        strata: ['minecraft:red_sand', 'minecraft:terracotta', 'minecraft:orange_terracotta', 'minecraft:red_terracotta', 'minecraft:yellow_terracotta']
    },
    'minecraft:deep_dark': {
        label: 'Deep Dark',
        temperature: 0.8,
        downfall: 0.4,
        effects: {skyColor: '#0b1017', fogColor: '#070b10', waterColor: '#1e2f3d', grassColor: '#507a32', foliageColor: '#59ae30'},
        strata: ['minecraft:deepslate', 'minecraft:deepslate_bricks', 'minecraft:deepslate_tiles', 'minecraft:sculk', 'minecraft:sculk_vein', 'minecraft:sculk_catalyst', 'minecraft:sculk_sensor']
    },
    'minecraft:dripstone_caves': {
        label: 'Dripstone Caves',
        temperature: 0.8,
        downfall: 0.4,
        effects: {skyColor: '#78a7ff', fogColor: '#332d27', waterColor: '#3f76e4', grassColor: '#91bd59', foliageColor: '#77ab2f'},
        strata: ['minecraft:dripstone_block', 'minecraft:pointed_dripstone', 'minecraft:stone', 'minecraft:deepslate', 'minecraft:copper_ore', 'minecraft:water']
    },
    'minecraft:lush_caves': {
        label: 'Lush Caves',
        temperature: 0.5,
        downfall: 0.5,
        effects: {skyColor: '#7ba4ff', fogColor: '#253829', waterColor: '#3f76e4', grassColor: '#8eb971', foliageColor: '#71a74d'},
        strata: ['minecraft:moss_block', 'minecraft:clay', 'minecraft:azalea', 'minecraft:flowering_azalea', 'minecraft:cave_vines', 'minecraft:spore_blossom', 'minecraft:big_dripleaf']
    },
    'minecraft:crimson_forest': {
        label: 'Crimson Forest',
        temperature: 2.0,
        downfall: 0.0,
        effects: {skyColor: '#330303', fogColor: '#330303', waterColor: '#3f76e4', grassColor: '#90814d', foliageColor: '#9e814d'},
        strata: ['minecraft:crimson_nylium', 'minecraft:netherrack', 'minecraft:crimson_stem', 'minecraft:nether_wart_block', 'minecraft:shroomlight', 'minecraft:lava']
    },
    'minecraft:warped_forest': {
        label: 'Warped Forest',
        temperature: 2.0,
        downfall: 0.0,
        effects: {skyColor: '#1a0526', fogColor: '#1a051a', waterColor: '#3f76e4', grassColor: '#90814d', foliageColor: '#9e814d'},
        strata: ['minecraft:warped_nylium', 'minecraft:netherrack', 'minecraft:warped_stem', 'minecraft:warped_wart_block', 'minecraft:shroomlight', 'minecraft: twisting_vines'.trim()]
    }
});

const BIOME_TAG_EXPANSIONS = Object.freeze({
    '#minecraft:is_overworld': ['minecraft:plains', 'minecraft:forest', 'minecraft:taiga', 'minecraft:meadow', 'minecraft:savanna'],
    '#minecraft:is_forest': ['minecraft:forest', 'minecraft:dark_forest'],
    '#minecraft:is_taiga': ['minecraft:taiga', 'minecraft:snowy_taiga'],
    '#minecraft:is_mountain': ['minecraft:meadow', 'minecraft:snowy_plains'],
    '#minecraft:is_savanna': ['minecraft:savanna'],
    '#minecraft:is_badlands': ['minecraft:badlands'],
    '#minecraft:has_structure/village_plains': ['minecraft:plains', 'minecraft:meadow'],
    '#minecraft:has_structure/mineshaft': ['minecraft:deep_dark', 'minecraft:dripstone_caves', 'minecraft:plains']
});

const blockTexCache = new Map();

function readJsonSafe(file, fallback = null) {
    try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}

function walkFiles(dir, out = []) {
    if (!existsSync(dir)) return out;
    for (const entry of readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walkFiles(full, out);
        else if (entry.isFile()) out.push(full);
    }
    return out;
}

function classifyMaterialFamily(blockId) {
    const slug = blockId.split(':')[1] || blockId;
    if (/(smelter|infuser|flux|reactor|core_cell|controller|terminal|fluix|hologram|computer|obelisk|beacon|lantern|lamp|shroomlight|glowstone|sea_lantern|fire|lava|magma|bulb|catalyst|portal|crystal_chest|energy_core)/.test(slug)) {
        return {family: 'emissive-tech-magic', emissive: true, metallic: /(smelter|infuser|flux|reactor|controller|terminal|computer|core)/.test(slug), foliage: false};
    }
    if (/(steel|iron|gold|copper|bronze|osmium|cobalt|uranium|metal|anvil|chain|cauldron|hopper|cable|tube|turbine|casing|compressor|turtle|launchpad|launch_pad)/.test(slug)) {
        return {family: 'metal-machinery', emissive: false, metallic: true, foliage: false};
    }
    if (/(leaves|grass_block|fern|vine|moss|azalea|lily_pad|dripleaf|crop|farmland|berry|flower|dandelion|cornflower|allium|sapling|roots|kelp|cactus)/.test(slug)) {
        return {family: 'foliage-organic', emissive: false, metallic: false, foliage: true};
    }
    if (/(planks|log|wood|stem|hyphae|drawer|carpenter|barrel|bookshelf|lectern|bench|chest|crate|door|trapdoor|fence|sign)/.test(slug)) {
        return {family: 'wood-timber', emissive: false, metallic: false, foliage: false};
    }
    if (/(glass|ice|amethyst|crystal|quartz|diamond|emerald|water)/.test(slug)) {
        return {family: 'glass-crystal-fluid', emissive: false, metallic: false, foliage: false};
    }
    if (/(dirt|podzol|mud|clay|sand|gravel|snow|nylium|mycelium)/.test(slug)) {
        return {family: 'soil-terrain', emissive: false, metallic: false, foliage: false};
    }
    return {family: 'stone-masonry', emissive: false, metallic: false, foliage: false};
}

function isTintedBiomeBlock(blockId) {
    const slug = blockId.split(':')[1] || '';
    if (/^(birch|spruce|azalea|flowering_azalea|cherry)_leaves$/.test(slug)) return null;
    if (slug === 'grass_block' || slug === 'short_grass' || slug === 'fern') return 'grass';
    if (slug.endsWith('_leaves') || slug === 'vine' || slug === 'lily_pad') return 'foliage';
    if (slug === 'water') return 'water';
    return null;
}

function resolveBlockPrimaryTexture(blockId, packByNs, coreOutDir) {
    const [ns, name] = blockId.includes(':') ? blockId.split(':') : ['minecraft', blockId];
    const owner = ns === 'minecraft' ? {id: 'core', resources: coreOutDir} : packByNs.get(ns);
    if (!owner) return null;

    const rootFor = rNs => rNs === 'minecraft' ? coreOutDir : (packByNs.get(rNs)?.resources || coreOutDir);

    // 1. Direct matching block texture fast path
    const directTex = join(owner.resources, `assets/${ns}/textures/block/${name}.png`);
    if (existsSync(directTex)) {
        return {pack: owner.id, ns, texPath: directTex, texRel: `assets/${ns}/textures/block/${name}.png`};
    }

    // 2. Follow blockstate -> model -> parent -> textures
    const bsFile = join(owner.resources, `assets/${ns}/blockstates/${name}.json`);
    let modelRef = `${ns}:block/${name}`;
    if (existsSync(bsFile)) {
        const bs = readJsonSafe(bsFile, {});
        const firstApply = bs.variants
            ? Object.values(bs.variants)[0]
            : bs.multipart?.[0]?.apply;
        const app = Array.isArray(firstApply) ? firstApply[0] : firstApply;
        if (app?.model) modelRef = app.model;
    }

    const texMap = {};
    let uvRects = null;
    let curRef = modelRef;
    for (let depth = 0; depth < 6 && curRef; depth++) {
        const [mNs, mPath] = curRef.includes(':') ? curRef.split(':') : ['minecraft', curRef];
        if (mPath.startsWith('builtin/')) break;
        const mFile = join(rootFor(mNs), `assets/${mNs}/models/${mPath}.json`);
        if (!existsSync(mFile)) break;
        const doc = readJsonSafe(mFile, {});
        for (const [k, v] of Object.entries(doc.textures || {})) {
            if (!(k in texMap)) texMap[k] = v;
        }
        if (depth === 0 && Array.isArray(doc.elements) && doc.elements.length) {
            const rects = [];
            for (const element of doc.elements) {
                for (const face of Object.values(element.faces || {})) {
                    if (face.texture === null || face.texture === undefined) continue;
                    const uv = face.uv;
                    if (Array.isArray(uv) && uv.length === 4 && uv.every(v => typeof v === 'number')) rects.push(uv);
                }
            }
            if (rects.length) uvRects = rects;
        }
        curRef = doc.parent || null;
    }

    const preferredKeys = ['front', 'side', 'all', 'top', 'wall', 'texture', '0', 'shell', 'wool', 'board', 'still', 'particle'];
    let chosen = null;
    for (const k of preferredKeys) {
        if (texMap[k]) { chosen = texMap[k]; break; }
    }
    if (!chosen) chosen = Object.values(texMap)[0] || null;
    let guard = 0;
    while (typeof chosen === 'string' && chosen.startsWith('#') && guard++ < 6) {
        chosen = texMap[chosen.slice(1)];
    }
    if (typeof chosen !== 'string') return null;

    const [tNs, tPath] = chosen.includes(':') ? chosen.split(':') : ['minecraft', chosen];
    const tRoot = rootFor(tNs);
    const fullTex = join(tRoot, `assets/${tNs}/textures/${tPath}.png`);
    if (!existsSync(fullTex)) return null;
    return {
        pack: tNs === 'minecraft' ? 'core' : (packByNs.get(tNs)?.id || owner.id),
        ns: tNs,
        texPath: fullTex,
        texRel: `assets/${tNs}/textures/${tPath}.png`,
        uvRects
    };
}

function profileBlock(blockId, packByNs, coreOutDir, tintHex = null) {
    const resolved = resolveBlockPrimaryTexture(blockId, packByNs, coreOutDir);
    const mat = classifyMaterialFamily(blockId);
    const [ns] = blockId.includes(':') ? blockId.split(':') : ['minecraft', blockId];
    const ownerPack = ns === 'minecraft' ? 'core' : (packByNs.get(ns)?.id || ns);

    if (!resolved) {
        const fallback = hexToOklch('#7d7d7d');
        return {
            id: blockId,
            pack: ownerPack,
            texture: null,
            hasNormalMap: false,
            hasSpecularMap: false,
            hasFullPbr: false,
            ...mat,
            color: fallback,
            internalContrast: 0,
            translucentRatio: 0,
            swatches: []
        };
    }

    const st = statSync(resolved.texPath);
    // Atlas-based blocks UV-map only some tiles of their texture. Profile the
    // referenced tiles instead of the whole file, or every block sharing the
    // atlas reads an identical average and every pair looks like a collapse.
    // Detect the finest square grid where every UV rect sits inside one tile
    // (the same convention apply_swatches uses for material reassignment).
    let maskedTiles = null;
    if (resolved.uvRects?.length) {
        for (const cols of [8, 6, 4, 3, 2]) {
            const units = 16 / cols;
            const inside = resolved.uvRects.every(([u1, v1, u2, v2]) => {
                const eps = 1e-6;
                return Math.floor(u1 / units + eps) === Math.floor(u2 / units - eps)
                    && Math.floor(v1 / units + eps) === Math.floor(v2 / units - eps);
            });
            if (inside) {
                maskedTiles = {cols, units};
                break;
            }
        }
    }
    const cacheKey = `${resolved.texPath}:${st.mtimeMs}:${st.size}:${tintHex || ''}:${maskedTiles ? resolved.uvRects.map(r => r.join(',')).sort().join('|') : 'whole'}`;
    let texProfile = blockTexCache.get(cacheKey);
    if (!texProfile) {
        const dec = decodePNG(readFileSync(resolved.texPath));
        let data = dec.data;
        if (maskedTiles) {
            const {cols, units} = maskedTiles;
            const tileW = dec.width / cols, tileH = dec.height / cols;
            const tiles = new Set();
            for (const [u1, v1, u2, v2] of resolved.uvRects) {
                const mx = (u1 + u2) / 2, my = (v1 + v2) / 2;
                const cx = Math.min(cols - 1, Math.max(0, Math.floor(mx / units)));
                const cy = Math.min(cols - 1, Math.max(0, Math.floor(my / units)));
                tiles.add(cy * cols + cx);
            }
            if (tiles.size >= 2 && tiles.size < cols * cols) {
                data = Buffer.from(dec.data);
                for (let ty = 0; ty < cols; ty++) for (let tx = 0; tx < cols; tx++) {
                    if (tiles.has(ty * cols + tx)) continue;
                    for (let py = Math.floor(ty * tileH); py < Math.floor((ty + 1) * tileH); py++)
                        for (let px = Math.floor(tx * tileW); px < Math.floor((tx + 1) * tileW); px++) {
                            const o = (py * dec.width + px) * 4;
                            data[o + 3] = 0;
                        }
                }
            }
        }
        texProfile = profileRgbaTexels(data, dec.width, dec.height, {tintHex});
        blockTexCache.set(cacheKey, texProfile);
    }

    const nPath = resolved.texPath.replace(/\.png$/, '_n.png');
    const sPath = resolved.texPath.replace(/\.png$/, '_s.png');
    const hasNormalMap = existsSync(nPath);
    const hasSpecularMap = existsSync(sPath);

    return {
        id: blockId,
        pack: ownerPack,
        texturePack: resolved.pack,
        texture: resolved.texRel,
        hasNormalMap,
        hasSpecularMap,
        hasFullPbr: hasNormalMap && hasSpecularMap,
        ...mat,
        color: hexToOklch(texProfile.meanHex),
        dominantHex: texProfile.dominantHex,
        internalContrast: texProfile.internalContrast,
        translucentRatio: texProfile.translucentRatio,
        swatches: texProfile.swatches
    };
}

function resolveActiveModpackPacks(config, {stack = 'enigmatica_2_179', packFilter = null} = {}) {
    const discovered = discoverContentPacks(config);
    const byId = new Map(discovered.map(p => [p.id, selectContentPack(config, p.id)]));

    if (packFilter && byId.has(packFilter)) {
        const target = byId.get(packFilter);
        const list = target.kind === 'core' ? [target] : [byId.get('core'), target].filter(Boolean);
        return {stackId: packFilter, stackName: target.name, packs: list};
    }

    try {
        const stackDoc = loadStackTargets(config);
        const foundStack = stackDoc.stacks.find(s => s.id === stack);
        if (foundStack) {
            const seen = new Set();
            const list = [];
            for (const entry of foundStack.entries) {
                for (const pkgId of entry.packages || []) {
                    if (!seen.has(pkgId) && byId.has(pkgId)) {
                        seen.add(pkgId);
                        list.push(byId.get(pkgId));
                    }
                }
            }
            if (!seen.has('core') && byId.has('core')) list.unshift(byId.get('core'));
            return {stackId: foundStack.id, stackName: foundStack.name, packs: list};
        }
    } catch {}

    try {
        const reg = registryPlan(config);
        const bundle = reg.packs.find(b => b.id === stack);
        if (bundle) {
            const list = [byId.get('core'), ...bundle.sources.map(s => byId.get(s.id))].filter(Boolean);
            const dedup = [...new Map(list.map(p => [p.id, p])).values()];
            return {stackId: bundle.id, stackName: `Bundle · ${bundle.id}`, packs: dedup};
        }
    } catch {}

    return {stackId: 'all', stackName: 'All Workspace Packs', packs: [...byId.values()]};
}

// Compute 3D 6-neighbor voxel face contacts & block counts inside a binary .nbt structure.
export function analyzeStructureVoxels(nbtBytes) {
    const decoded = decodeStructure(nbtBytes);
    const [W, H, D] = decoded.metrics.size;
    const paletteNames = decoded.palette.map(p => p?.Name || 'minecraft:air');
    const grid = new Int32Array(W * H * D).fill(-1);
    const indexOf = (x, y, z) => (y * D + z) * W + x;

    const paletteIdToIdx = new Map();
    const uniqueNames = [];
    for (let s = 0; s < paletteNames.length; s++) {
        const name = paletteNames[s];
        if (isAir(name)) continue;
        if (!paletteIdToIdx.has(name)) {
            paletteIdToIdx.set(name, uniqueNames.length);
            uniqueNames.push(name);
        }
    }

    for (const {pos: [x, y, z], state} of decoded.blocks) {
        const name = paletteNames[state];
        if (!name || isAir(name)) continue;
        grid[indexOf(x, y, z)] = paletteIdToIdx.get(name);
    }

    const pairCounts = new Map();
    let totalSharedFaces = 0;
    const recordFace = (aIdx, bIdx) => {
        if (aIdx < 0 || bIdx < 0 || aIdx === bIdx) return;
        const lo = Math.min(aIdx, bIdx);
        const hi = Math.max(aIdx, bIdx);
        const key = `${lo}:${hi}`;
        pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
        totalSharedFaces++;
    };

    for (let y = 0; y < H; y++) {
        for (let z = 0; z < D; z++) {
            for (let x = 0; x < W; x++) {
                const cur = grid[indexOf(x, y, z)];
                if (cur < 0) continue;
                if (x + 1 < W) recordFace(cur, grid[indexOf(x + 1, y, z)]);
                if (y + 1 < H) recordFace(cur, grid[indexOf(x, y + 1, z)]);
                if (z + 1 < D) recordFace(cur, grid[indexOf(x, y, z + 1)]);
            }
        }
    }

    const adjacencies = [...pairCounts.entries()]
        .map(([key, faces]) => {
            const [iA, iB] = key.split(':').map(Number);
            const [blockA, blockB] = [uniqueNames[iA], uniqueNames[iB]].sort();
            return {blockA, blockB, contactFaces: faces};
        })
        .sort((a, b) => b.contactFaces - a.contactFaces || a.blockA.localeCompare(b.blockA));

    return {
        size: decoded.metrics.size,
        totalBlocks: decoded.metrics.blocks,
        entityCount: decoded.metrics.entities,
        blockCounts: decoded.metrics.palette,
        totalDistinctNeighborFaces: totalSharedFaces,
        adjacencies
    };
}

export function analyzeModpackWorldEcology(config, {stack = 'enigmatica_2_179', packFilter = null} = {}) {
    const coreOutDir = config.outDir;
    const {stackId, stackName, packs} = resolveActiveModpackPacks(config, {stack, packFilter});
    const modPacks = packs.filter(p => p.kind === 'mod');
    const packByNs = new Map();
    for (const p of modPacks) {
        for (const ns of p.namespaces || []) packByNs.set(ns, p);
    }

    // 1. Discover custom biomes + template->biome mappings across active mod packs
    const customBiomes = new Map();
    const templateBiomes = new Map();
    const structureRules = [];

    for (const pack of modPacks) {
        const dataDir = join(pack.resources, 'data');
        if (!existsSync(dataDir)) continue;

        for (const ns of pack.namespaces || []) {
            const biomeDir = join(dataDir, ns, 'worldgen/biome');
            if (existsSync(biomeDir)) {
                for (const file of walkFiles(biomeDir).filter(f => f.endsWith('.json'))) {
                    const slug = file.slice(biomeDir.length + 1).replace(/\.json$/, '').replace(/\\/g, '/');
                    const biomeId = `${ns}:${slug}`;
                    const doc = readJsonSafe(file, {});
                    const fx = doc.effects || {};
                    const features = (doc.features || []).flat().filter(x => typeof x === 'string');
                    customBiomes.set(biomeId, {
                        id: biomeId,
                        pack: pack.id,
                        origin: 'custom-mod-biome',
                        temperature: doc.temperature ?? 0.7,
                        downfall: doc.downfall ?? 0.8,
                        effects: {
                            skyColor: intToHex(fx.sky_color) || '#6da2b8',
                            fogColor: intToHex(fx.fog_color) || '#717483',
                            waterColor: intToHex(fx.water_color) || '#453d59',
                            waterFogColor: intToHex(fx.water_fog_color) || '#252035',
                            grassColor: intToHex(fx.grass_color) || '#524d52',
                            foliageColor: intToHex(fx.foliage_color) || '#4d4953'
                        },
                        features,
                        strata: [
                            'minecraft:grass_block',
                            ...(biomeId.includes('swamp') ? ['minecraft:mud', 'minecraft:oak_log', 'minecraft:oak_leaves', 'minecraft:water']
                                : biomeId.includes('mountain') ? ['minecraft:stone', 'minecraft:snow_block', 'minecraft:spruce_log', 'minecraft:deepslate']
                                : ['minecraft:dirt', 'minecraft:oak_log', 'minecraft:cobblestone', 'minecraft:stone'])
                        ]
                    });
                }
            }

            const setDir = join(dataDir, ns, 'worldgen/structure_set');
            if (existsSync(setDir)) {
                for (const file of walkFiles(setDir).filter(f => f.endsWith('.json'))) {
                    const setDoc = readJsonSafe(file, {});
                    const structId = setDoc.structures?.[0]?.structure;
                    if (!structId) continue;
                    const sFile = join(pack.resources, resource(structId, 'worldgen/structure'));
                    const sDoc = existsSync(sFile) ? readJsonSafe(sFile, {}) : {};
                    const rawBiomes = [sDoc.biomes].flat().filter(Boolean);
                    const expandedBiomes = [...new Set(rawBiomes.flatMap(b => BIOME_TAG_EXPANSIONS[b] || [b]))];
                    const poolId = sDoc.start_pool;
                    const pFile = poolId ? join(pack.resources, resource(poolId, 'worldgen/template_pool')) : null;
                    const pDoc = pFile && existsSync(pFile) ? readJsonSafe(pFile, {}) : {};
                    const templates = (pDoc.elements || []).map(e => e.element?.location).filter(Boolean);
                    for (const tplId of templates) {
                        const prev = templateBiomes.get(tplId) || new Set();
                        for (const b of expandedBiomes) prev.add(b);
                        templateBiomes.set(tplId, prev);
                    }
                    structureRules.push({
                        pack: pack.id,
                        structureSet: `${ns}:${file.slice(setDir.length + 1).replace(/\.json$/, '')}`,
                        structure: structId,
                        biomes: expandedBiomes,
                        rawBiomes,
                        spacing: setDoc.placement?.spacing ?? null,
                        separation: setDoc.placement?.separation ?? null,
                        salt: setDoc.placement?.salt ?? null,
                        templates
                    });
                }
            }
        }
    }

    // 2. Analyze every .nbt structure across active mod packs -> World Scenes & Global Adjacency Matrix
    const blockProfileMemo = new Map();
    const getBlockProfile = blockId => {
        if (!blockProfileMemo.has(blockId)) {
            blockProfileMemo.set(blockId, profileBlock(blockId, packByNs, coreOutDir));
        }
        return blockProfileMemo.get(blockId);
    };

    const scenes = [];
    const globalPairMap = new Map();
    const globalBlockUsage = new Map();

    for (const pack of modPacks) {
        for (const ns of pack.namespaces || []) {
            const structRoot = join(pack.resources, 'data', ns, 'structures');
            if (!existsSync(structRoot)) continue;
            for (const file of walkFiles(structRoot).filter(f => f.endsWith('.nbt'))) {
                const relSlug = file.slice(structRoot.length + 1).replace(/\.nbt$/, '').replace(/\\/g, '/');
                const siteId = `${ns}:${relSlug}`;
                const targetPath = `data/${ns}/structures/${relSlug}.nbt`;
                const vox = analyzeStructureVoxels(readFileSync(file));
                let biomes = [...(templateBiomes.get(siteId) || [])];
                if (!biomes.length && pack.id === 'ashen_winter') {
                    biomes = ['minecraft:snowy_plains', 'minecraft:snowy_taiga'];
                }

                const blockIds = Object.keys(vox.blockCounts).sort((a, b) => vox.blockCounts[b] - vox.blockCounts[a]);
                const involvedPacks = new Set([pack.id]);
                let emissiveBlocks = 0, metallicBlocks = 0, foliageBlocks = 0, translucentBlocks = 0, pbrCovered = 0;

                const paletteEntries = blockIds.map(id => {
                    const count = vox.blockCounts[id];
                    const prof = getBlockProfile(id);
                    involvedPacks.add(prof.pack);
                    if (prof.emissive) emissiveBlocks += count;
                    if (prof.metallic) metallicBlocks += count;
                    if (prof.foliage) foliageBlocks += count;
                    if (prof.translucentRatio > 0.1) translucentBlocks += count;
                    if (prof.hasFullPbr) pbrCovered++;

                    const usage = globalBlockUsage.get(id) || {id, pack: prof.pack, totalVoxels: 0, sceneCount: 0, scenes: []};
                    usage.totalVoxels += count;
                    usage.sceneCount++;
                    usage.scenes.push(siteId);
                    globalBlockUsage.set(id, usage);

                    return {
                        id,
                        pack: prof.pack,
                        weight: count,
                        color: prof.color,
                        emissive: prof.emissive,
                        hasFullPbr: prof.hasFullPbr,
                        family: prof.family
                    };
                });

                const enrichedAdjacencies = vox.adjacencies.map(adj => {
                    const pA = getBlockProfile(adj.blockA);
                    const pB = getBlockProfile(adj.blockB);
                    const sameFam = pA.family === pB.family && (adj.blockA.split(':')[1]?.split('_')[0] === adj.blockB.split(':')[1]?.split('_')[0]);
                    const harmony = evaluatePairHarmony(pA.color, pB.color, {sameMaterialFamily: sameFam});
                    const crossMod = pA.pack !== pB.pack;
                    const pbrContinuity = (pA.hasFullPbr && pB.hasFullPbr) ? 'matched-pbr'
                        : (!pA.hasFullPbr && !pB.hasFullPbr) ? 'both-diffuse-only'
                        : 'discontinuous';

                    const pairKey = `${adj.blockA}|${adj.blockB}`;
                    const g = globalPairMap.get(pairKey) || {
                        blockA: adj.blockA,
                        blockB: adj.blockB,
                        packA: pA.pack,
                        packB: pB.pack,
                        hexA: pA.color.hex,
                        hexB: pB.color.hex,
                        crossMod,
                        contactFaces: 0,
                        scenes: [],
                        harmony,
                        pbrContinuity
                    };
                    g.contactFaces += adj.contactFaces;
                    if (!g.scenes.includes(siteId)) g.scenes.push(siteId);
                    globalPairMap.set(pairKey, g);

                    return {
                        ...adj,
                        packA: pA.pack,
                        packB: pB.pack,
                        hexA: pA.color.hex,
                        hexB: pB.color.hex,
                        crossMod,
                        harmony,
                        pbrContinuity
                    };
                });

                const scenePalette = organizeScenePalette(paletteEntries);
                const primaryBiomeFx = biomes[0]
                    ? (customBiomes.get(biomes[0])?.effects || VANILLA_BIOME_BASELINES[biomes[0]]?.effects || null)
                    : null;
                const totalVox = Math.max(1, vox.totalBlocks);
                const shaderProfile = deriveShaderGradingProfile({
                    palette: scenePalette,
                    biomeEffects: primaryBiomeFx,
                    emissiveShare: emissiveBlocks / totalVox,
                    metallicShare: metallicBlocks / totalVox,
                    foliageShare: foliageBlocks / totalVox,
                    translucentShare: translucentBlocks / totalVox,
                    pbrCoveredBlocks: pbrCovered,
                    totalDistinctBlocks: blockIds.length
                });

                scenes.push({
                    id: siteId,
                    uri: `forge:world-scene/${stackId}/${siteId}`,
                    pack: pack.id,
                    target: targetPath,
                    size: vox.size,
                    totalBlocks: vox.totalBlocks,
                    distinctBlocks: blockIds.length,
                    connectedPacks: [...involvedPacks].sort(),
                    biomes,
                    actors: pack.reviewActors?.[siteId] || [],
                    palette: scenePalette,
                    shaderProfile,
                    topBlocks: paletteEntries.slice(0, 10).map(b => ({
                        id: b.id,
                        pack: b.pack,
                        count: b.weight,
                        hex: b.color.hex,
                        L: b.color.L,
                        C: b.color.C,
                        H: b.color.H,
                        hasFullPbr: b.hasFullPbr,
                        emissive: b.emissive
                    })),
                    topAdjacencies: enrichedAdjacencies.slice(0, 12)
                });
            }
        }
    }

    // 3. Build Biome Ecology Nodes (combining natural biome strata + all co-spawning mod structures + E2 ore strata)
    const e2Idx = loadEnigmaticaIndex(config);
    const cofhOres = e2Idx?.overrides?.cofhOres || [];

    const allBiomeIds = new Set([
        ...customBiomes.keys(),
        ...Object.keys(VANILLA_BIOME_BASELINES),
        ...scenes.flatMap(s => s.biomes)
    ]);

    const biomes = [];
    for (const biomeId of [...allBiomeIds].sort()) {
        const custom = customBiomes.get(biomeId);
        const vanilla = VANILLA_BIOME_BASELINES[biomeId];
        const coScenes = scenes.filter(s => s.biomes.includes(biomeId));
        const coPacks = [...new Set(['core', ...(custom ? [custom.pack] : []), ...coScenes.flatMap(s => s.connectedPacks)])];
        const effects = custom?.effects || vanilla?.effects || {
            skyColor: '#78a7ff', fogColor: '#c0d8ff', waterColor: '#3f76e4', grassColor: '#79c05a', foliageColor: '#59ae30'
        };
        const strataIds = custom?.strata || vanilla?.strata || ['minecraft:grass_block', 'minecraft:dirt', 'minecraft:stone', 'minecraft:deepslate'];

        const weightedMap = new Map();
        for (const sBlock of strataIds) {
            const tintChannel = isTintedBiomeBlock(sBlock);
            const tintHex = tintChannel === 'grass' ? effects.grassColor
                : tintChannel === 'foliage' ? effects.foliageColor
                : tintChannel === 'water' ? effects.waterColor : null;
            const prof = profileBlock(sBlock, packByNs, coreOutDir, tintHex);
            weightedMap.set(sBlock, {
                id: sBlock,
                pack: prof.pack,
                weight: 180,
                color: prof.color,
                emissive: prof.emissive,
                metallic: prof.metallic,
                foliage: prof.foliage,
                translucent: prof.translucentRatio > 0.1,
                hasFullPbr: prof.hasFullPbr
            });
        }
        for (const sc of coScenes) {
            for (const b of sc.topBlocks) {
                const prof = getBlockProfile(b.id);
                const cur = weightedMap.get(b.id) || {
                    id: b.id,
                    pack: prof.pack,
                    weight: 0,
                    color: prof.color,
                    emissive: prof.emissive,
                    metallic: prof.metallic,
                    foliage: prof.foliage,
                    translucent: prof.translucentRatio > 0.1,
                    hasFullPbr: prof.hasFullPbr
                };
                cur.weight += b.count;
                weightedMap.set(b.id, cur);
            }
        }

        const biomeEntries = [...weightedMap.values()];
        const totalW = Math.max(1, biomeEntries.reduce((s, e) => s + e.weight, 0));
        const biomePalette = organizeScenePalette(biomeEntries);
        const biomeShader = deriveShaderGradingProfile({
            palette: biomePalette,
            biomeEffects: effects,
            emissiveShare: biomeEntries.filter(e => e.emissive).reduce((s, e) => s + e.weight, 0) / totalW,
            metallicShare: biomeEntries.filter(e => e.metallic).reduce((s, e) => s + e.weight, 0) / totalW,
            foliageShare: biomeEntries.filter(e => e.foliage).reduce((s, e) => s + e.weight, 0) / totalW,
            translucentShare: biomeEntries.filter(e => e.translucent).reduce((s, e) => s + e.weight, 0) / totalW,
            pbrCoveredBlocks: biomeEntries.filter(e => e.hasFullPbr).length,
            totalDistinctBlocks: biomeEntries.length
        });

        biomes.push({
            id: biomeId,
            uri: `forge:world-biome/${biomeId}`,
            label: custom ? `${biomeId.split(':')[1].replaceAll('_', ' ')} (${custom.pack})` : (vanilla?.label || biomeId),
            origin: custom ? 'mod-authored' : 'vanilla-host',
            ownerPack: custom?.pack || 'core',
            temperature: custom?.temperature ?? vanilla?.temperature ?? 0.7,
            downfall: custom?.downfall ?? vanilla?.downfall ?? 0.5,
            effects,
            connectedPacks: coPacks,
            structureCount: coScenes.length,
            structures: coScenes.map(s => ({id: s.id, pack: s.pack, totalBlocks: s.totalBlocks})),
            actors: [...new Set(coScenes.flatMap(s => s.actors))],
            naturalStrata: strataIds,
            palette: biomePalette,
            shaderProfile: biomeShader
        });
    }

    // 4. Discover Cross-Mod Content Gaps & Rich Authoring Opportunities
    const gaps = [];
    const allAdjacencies = [...globalPairMap.values()].sort((a, b) => b.contactFaces - a.contactFaces);

    // Gap Class A: Missing structural transition variants (_slab / _stairs) on heavily placed mod casing/masonry/plank blocks
    for (const pack of modPacks) {
        for (const ns of pack.namespaces || []) {
            const bsDir = join(pack.resources, 'assets', ns, 'blockstates');
            if (!existsSync(bsDir)) continue;
            const existingBlocks = new Set(readdirSync(bsDir).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)));
            for (const blockName of existingBlocks) {
                if (/_(slab|stairs|wall|fence|door|trapdoor|cable|tube|plate|controller|smelter|crusher|chamber|separator|infuser|terminal|drive|computer|projector|turtle|compressor|hive|bench|fabricator|reprocessor|pot|vat|lectern|pedestal|plinth|obelisk|crate|chest|grate|can|core|drain|faucet|table|basin|port|tap|moderator|panel)$/.test(blockName)) {
                    continue;
                }
                if (!/(bricks|planks|casing|wall|stone|tiles)/.test(blockName)) continue;
                const fullId = `${ns}:${blockName}`;
                const baseStem = blockName.replace(/_planks$/, '');
                const hasSlab = existingBlocks.has(`${blockName}_slab`) || existingBlocks.has(`${baseStem}_slab`);
                const hasStairs = existingBlocks.has(`${blockName}_stairs`) || existingBlocks.has(`${baseStem}_stairs`);
                if (hasSlab && hasStairs) continue;
                const usage = globalBlockUsage.get(fullId);
                const missingShapes = [!hasSlab ? 'slab' : null, !hasStairs ? 'stairs' : null].filter(Boolean);
                const hasArtifactJar = existsSync(join(pack.root, 'content-pack.json')) && Boolean(readJsonSafe(join(pack.root, 'content-pack.json'), {})?.artifact);
                gaps.push({
                    id: `gap-variants-${ns}-${blockName}`,
                    kind: 'missing-transition-variant',
                    priority: (usage?.totalVoxels || 0) >= 40 ? 'high' : 'normal',
                    pack: pack.id,
                    target: fullId,
                    refUri: `forge:asset/${pack.id}/assets/${ns}/blockstates/${blockName}.json`,
                    voxelsInWorld: usage?.totalVoxels || 0,
                    scenes: usage?.scenes || [],
                    missingShapes,
                    canAutoAuthor: !hasArtifactJar,
                    title: `Add ${missingShapes.join(' & ')} transitions for ${fullId}`,
                    recommendation: `${fullId} forms structural mass (${usage?.totalVoxels || 0} voxels across ${(usage?.scenes || []).length} structures) without matching ${missingShapes.join('/')} transitions.`,
                    suggestedCommand: !hasArtifactJar
                        ? `node scripts/forge.mjs act world.author-variants --ref forge:pack/${pack.id} --param baseBlock=${fullId}`
                        : `node scripts/forge.mjs act directive.queue --ref forge:pack/${pack.id} --param agentRole=generation --param finding=missing-replacement`
                });
            }
        }
    }

    // Gap Class B: LabPBR Shader Discontinuities across active modpack block textures
    for (const pack of modPacks) {
        const hasArtifactJar = Boolean(readJsonSafe(join(pack.root, 'content-pack.json'), {})?.artifact);
        const missingPbrBlocks = [];
        for (const ns of pack.namespaces || []) {
            const texDir = join(pack.resources, 'assets', ns, 'textures/block');
            if (!existsSync(texDir)) continue;
            const pngs = readdirSync(texDir).filter(f => f.endsWith('.png') && !f.endsWith('_n.png') && !f.endsWith('_s.png'));
            for (const f of pngs) {
                const stem = f.slice(0, -4);
                if (!existsSync(join(texDir, `${stem}_n.png`)) || !existsSync(join(texDir, `${stem}_s.png`))) {
                    missingPbrBlocks.push(`${ns}:${stem}`);
                }
            }
        }
        if (missingPbrBlocks.length > 0) {
            gaps.push({
                id: `gap-pbr-${pack.id}`,
                kind: 'pbr-shader-discontinuity',
                priority: pack.id.startsWith('forge_') ? 'high' : 'normal',
                pack: pack.id,
                target: `pack:${pack.id}`,
                refUri: `forge:pack/${pack.id}`,
                missingCount: missingPbrBlocks.length,
                sampleBlocks: missingPbrBlocks.slice(0, 6),
                canAutoSync: !hasArtifactJar,
                title: `Generate ${missingPbrBlocks.length} LabPBR _n/_s shader companions for ${pack.id}`,
                recommendation: `${pack.id} places modded blocks directly adjacent to LabPBR core masonry without _n.png/_s.png normal, metallic F0, or emissive alpha maps.`,
                suggestedCommand: !hasArtifactJar
                    ? `node scripts/forge.mjs act world.sync-pbr --ref forge:pack/${pack.id}`
                    : `node scripts/forge.mjs act directive.queue --ref forge:pack/${pack.id} --param agentRole=generation --param finding=visual-defect`
            });
        }
    }

    // Gap Class C: Adjacent Perceptual Color-Theory Value Collapse or Chroma Clash
    for (const pair of allAdjacencies) {
        if (pair.contactFaces < 4) continue;
        if (pair.harmony.quality === 'defect' || pair.harmony.quality === 'warning') {
            const primaryPack = pair.packA !== 'core' ? pair.packA : pair.packB;
            gaps.push({
                id: `gap-harmony-${pair.blockA.replace(':', '_')}-${pair.blockB.replace(':', '_')}`,
                kind: pair.harmony.relation === 'value-collapse' ? 'palette-value-collapse' : 'palette-chroma-clash',
                priority: pair.harmony.quality === 'defect' && pair.contactFaces >= 12 ? 'high' : 'normal',
                pack: primaryPack,
                target: `${pair.blockA} ↔ ${pair.blockB}`,
                refUri: `forge:pack/${primaryPack}`,
                contactFaces: pair.contactFaces,
                scenes: pair.scenes,
                hexA: pair.hexA,
                hexB: pair.hexB,
                harmony: pair.harmony,
                title: `${pair.harmony.relation === 'value-collapse' ? 'Separate dark/midtone value' : 'Calm competing chroma'} on ${pair.blockA} ↔ ${pair.blockB}`,
                recommendation: `${pair.harmony.note} (${pair.contactFaces} shared voxel faces in ${pair.scenes.join(', ')}).`,
                suggestedCommand: `node scripts/forge.mjs act directive.queue --ref forge:pack/${primaryPack} --param agentRole=generation --param finding=style-guidance`
            });
        }
    }

    // Gap Class D: Unpopulated Biomes & Underground/Dimensional Ecology Niches
    const emptyBiomes = biomes.filter(b => b.structureCount === 0);
    if (emptyBiomes.length > 0) {
        const underground = emptyBiomes.filter(b => /(caves|deep_dark|forest)/.test(b.id));
        gaps.push({
            id: `gap-biome-niches-${stackId}`,
            kind: 'biome-ecology-opportunity',
            priority: 'normal',
            pack: 'forge_unification',
            target: emptyBiomes.slice(0, 5).map(b => b.id).join(', '),
            refUri: `forge:world-biome/${(underground[0] || emptyBiomes[0]).id}`,
            emptyBiomeCount: emptyBiomes.length,
            cofhOreVeinCount: cofhOres.length,
            sampleBiomes: emptyBiomes.slice(0, 8).map(b => b.id),
            title: `Populate ${emptyBiomes.length} untouched cave, Nether, and dryland biomes with structures & ore outcrops`,
            recommendation: `Current structures cluster in plains/meadow/forest/swamp/taiga, leaving ${emptyBiomes.slice(0, 5).map(b => b.id).join(', ')} (plus ${cofhOres.length} indexed Enigmatica 2 CoFH ore-vein definitions) open for underground shrines, Embers/Natura flora, and ore surface indicators.`,
            suggestedCommand: `node scripts/forge.mjs act directive.queue --ref forge:world-biome/${(underground[0] || emptyBiomes[0]).id} --param agentRole=worldgen --param finding=worldgen-balance`
        });
    }

    const crossModAdjacencies = allAdjacencies.filter(a => a.crossMod);
    const avgHarmonyScore = allAdjacencies.length
        ? Math.round(allAdjacencies.reduce((s, a) => s + a.harmony.score * a.contactFaces, 0) / Math.max(1, allAdjacencies.reduce((s, a) => s + a.contactFaces, 0)))
        : 100;

    return {
        schema: 1,
        stack: stackId,
        name: stackName,
        uri: `forge:world-scene/${stackId}/overview`,
        summary: {
            activePacks: packs.length,
            modPacks: modPacks.length,
            structureScenes: scenes.length,
            biomesTracked: biomes.length,
            populatedBiomes: biomes.length - emptyBiomes.length,
            distinctBlocksPlaced: globalBlockUsage.size,
            distinctAdjacencyPairs: allAdjacencies.length,
            crossModAdjacencyPairs: crossModAdjacencies.length,
            weightedHarmonyScore: avgHarmonyScore,
            gapCount: gaps.length,
            gapsByKind: gaps.reduce((m, g) => ((m[g.kind] = (m[g.kind] || 0) + 1), m), {})
        },
        biomes,
        scenes,
        topAdjacencies: allAdjacencies.slice(0, 40),
        crossModAdjacencies: crossModAdjacencies.slice(0, 25),
        gaps
    };
}

export function syncModpackPbrShaders(config, {packs = null, overwrite = false, dryRun = false, includeJarPacks = false} = {}) {
    const discovered = discoverContentPacks(config).filter(p => p.kind === 'mod');
    const targetFilter = Array.isArray(packs) && packs.length ? new Set(packs) : null;
    const generated = [];
    const skippedPacks = [];

    for (const info of discovered) {
        if (targetFilter && !targetFilter.has(info.id)) continue;
        const pack = selectContentPack(config, info.id);
        const manifest = readJsonSafe(join(pack.root, 'content-pack.json'), {});
        if (manifest.artifact && !includeJarPacks) {
            skippedPacks.push({pack: pack.id, reason: 'jar-artifact-pinned'});
            continue;
        }
        for (const ns of pack.namespaces || []) {
            const texDir = join(pack.resources, 'assets', ns, 'textures/block');
            if (!existsSync(texDir)) continue;
            const pngs = readdirSync(texDir)
                .filter(f => f.endsWith('.png') && !f.endsWith('_n.png') && !f.endsWith('_s.png'))
                .sort();
            for (const f of pngs) {
                const stem = f.slice(0, -4);
                const nFile = join(texDir, `${stem}_n.png`);
                const sFile = join(texDir, `${stem}_s.png`);
                const needN = overwrite || !existsSync(nFile);
                const needS = overwrite || !existsSync(sFile);
                if (!needN && !needS) continue;

                const decoded = decodePNG(readFileSync(join(texDir, f)));
                const pbr = buildModBlockPbr(ns, stem, decoded);

                if (needN) {
                    if (!dryRun) writeFileSync(nFile, pbr.normalBytes);
                    generated.push({pack: pack.id, target: `assets/${ns}/textures/block/${stem}_n.png`, material: pbr.material});
                }
                if (needS) {
                    if (!dryRun) writeFileSync(sFile, pbr.specularBytes);
                    generated.push({pack: pack.id, target: `assets/${ns}/textures/block/${stem}_s.png`, material: pbr.material});
                }
            }
        }
    }

    return {
        schema: 1,
        dryRun,
        generatedCount: generated.length,
        skippedPacks,
        generated
    };
}

// Deterministically author missing _slab and _stairs transition block families
// (blockstates, 3D block/item models, crafting + stonecutting recipes, loot tables, and en_us.json)
// for structural modpack blocks identified by the World Ecology Gap Engine.
export function authorModpackTransitionVariants(config, {baseBlocks = [], dryRun = false} = {}) {
    const discovered = new Map(discoverContentPacks(config).filter(p => p.kind === 'mod').map(p => [p.id, selectContentPack(config, p.id)]));
    const byNs = new Map();
    for (const p of discovered.values()) {
        for (const ns of p.namespaces || []) byNs.set(ns, p);
    }

    const created = [];
    const writeJson = (file, obj) => {
        if (!dryRun) {
            mkdirSync(dirname(file), {recursive: true});
            writeFileSync(file, JSON.stringify(obj, null, 2) + '\n');
        }
    };

    for (const rawId of baseBlocks) {
        const [ns, blockName] = String(rawId).split(':');
        const pack = byNs.get(ns);
        if (!pack || !blockName) continue;
        const manifest = readJsonSafe(join(pack.root, 'content-pack.json'), {});
        if (manifest.artifact) throw new Error(`Pack ${pack.id} pins a compiled JAR artifact; rebuild via its pack build tool`);

        const resolved = resolveBlockPrimaryTexture(rawId, byNs, config.outDir);
        const texId = resolved
            ? `${ns}:block/${resolved.texRel.split('/').pop().replace(/\.png$/, '')}`
            : `${ns}:block/${blockName}`;

        const stem = blockName.replace(/_planks$/, '');
        const slabId = `${stem}_slab`;
        const stairsId = `${stem}_stairs`;
        const resRoot = pack.resources;
        const blockDisplay = {
            gui: {rotation: [30, 225, 0], translation: [0, 0, 0], scale: [0.625, 0.625, 0.625]},
            ground: {rotation: [0, 0, 0], translation: [0, 3, 0], scale: [0.25, 0.25, 0.25]},
            fixed: {rotation: [0, 0, 0], translation: [0, 0, 0], scale: [0.5, 0.5, 0.5]},
            thirdperson_righthand: {rotation: [75, 45, 0], translation: [0, 2.5, 0], scale: [0.375, 0.375, 0.375]},
            firstperson_righthand: {rotation: [0, 45, 0], translation: [0, 0, 0], scale: [0.4, 0.4, 0.4]}
        };
        const boxElem = (from, to, omit = []) => {
            const allFaces = {
                down: {uv: [from[0], 16 - to[2], to[0], 16 - from[2]], texture: '#all'},
                up: {uv: [from[0], from[2], to[0], to[2]], texture: '#all'},
                north: {uv: [16 - to[0], 16 - to[1], 16 - from[0], 16 - from[1]], texture: '#all'},
                south: {uv: [from[0], 16 - to[1], to[0], 16 - from[1]], texture: '#all'},
                west: {uv: [from[2], 16 - to[1], to[2], 16 - from[1]], texture: '#all'},
                east: {uv: [16 - to[2], 16 - to[1], 16 - from[2], 16 - from[1]], texture: '#all'}
            };
            for (const dir of omit) delete allFaces[dir];
            return {from, to, faces: allFaces};
        };
        const selfModel = elements => ({
            display: blockDisplay,
            textures: {all: texId, particle: texId},
            elements
        });

        // 1. Slab blockstate + self-contained 3D models + item model + loot table + recipes
        const slabBsPath = join(resRoot, `assets/${ns}/blockstates/${slabId}.json`);
        if (!existsSync(slabBsPath)) {
            writeJson(slabBsPath, {
                variants: {
                    'type=bottom': {model: `${ns}:block/${slabId}`},
                    'type=top': {model: `${ns}:block/${slabId}_top`},
                    'type=double': {model: `${ns}:block/${blockName}`}
                }
            });
            writeJson(join(resRoot, `assets/${ns}/models/block/${slabId}.json`), selfModel([boxElem([0, 0, 0], [16, 8, 16])]));
            writeJson(join(resRoot, `assets/${ns}/models/block/${slabId}_top.json`), selfModel([boxElem([0, 8, 0], [16, 16, 16])]));
            writeJson(join(resRoot, `assets/${ns}/models/item/${slabId}.json`), {
                parent: `${ns}:block/${slabId}`
            });
            writeJson(join(resRoot, `data/${ns}/loot_tables/blocks/${slabId}.json`), {
                type: 'minecraft:block',
                pools: [{
                    rolls: 1,
                    entries: [{
                        type: 'minecraft:item',
                        name: `${ns}:${slabId}`,
                        functions: [
                            {
                                function: 'minecraft:set_count',
                                conditions: [{condition: 'minecraft:block_state_property', block: `${ns}:${slabId}`, properties: {type: 'double'}}],
                                count: 2.0
                            },
                            {function: 'minecraft:explosion_decay'}
                        ]
                    }]
                }]
            });
            writeJson(join(resRoot, `data/${ns}/recipes/${slabId}.json`), {
                type: 'minecraft:crafting_shaped',
                category: 'building',
                pattern: ['###'],
                key: {'#': {item: `${ns}:${blockName}`}},
                result: {item: `${ns}:${slabId}`, count: 6}
            });
            created.push({pack: pack.id, block: `${ns}:${slabId}`, kind: 'slab'});
        }

        // 2. Stairs blockstate + self-contained 3D models + item model + loot table + recipes
        const stairsBsPath = join(resRoot, `assets/${ns}/blockstates/${stairsId}.json`);
        if (!existsSync(stairsBsPath)) {
            const variants = {};
            const yFor = {east: 0, south: 90, west: 180, north: 270};
            for (const half of ['bottom', 'top']) {
                const x = half === 'top' ? 180 : 0;
                for (const facing of ['east', 'west', 'south', 'north']) {
                    for (const shape of ['straight', 'outer_right', 'outer_left', 'inner_right', 'inner_left']) {
                        const modelSuffix = shape === 'straight' ? '' : shape.startsWith('outer') ? '_outer' : '_inner';
                        let y = yFor[facing];
                        if (half === 'bottom' && (shape === 'outer_left' || shape === 'inner_left')) y = (y + 270) % 360;
                        if (half === 'top' && (shape === 'outer_right' || shape === 'inner_right')) y = (y + 90) % 360;
                        const apply = {model: `${ns}:block/${stairsId}${modelSuffix}`, uvlock: true};
                        if (x) apply.x = x;
                        if (y) apply.y = y;
                        variants[`facing=${facing},half=${half},shape=${shape}`] = apply;
                    }
                }
            }
            writeJson(stairsBsPath, {variants});
            writeJson(join(resRoot, `assets/${ns}/models/block/${stairsId}.json`), selfModel([
                boxElem([0, 0, 0], [8, 8, 16], ['east']),
                boxElem([8, 0, 0], [16, 8, 16], ['west', 'up']),
                boxElem([8, 8, 0], [16, 16, 16], ['down'])
            ]));
            writeJson(join(resRoot, `assets/${ns}/models/block/${stairsId}_inner.json`), selfModel([
                boxElem([0, 0, 0], [8, 8, 8], ['east', 'south']),
                boxElem([8, 0, 0], [16, 8, 8], ['west', 'south', 'up']),
                boxElem([0, 0, 8], [8, 8, 16], ['north', 'east', 'up']),
                boxElem([8, 0, 8], [16, 8, 16], ['north', 'west', 'up']),
                boxElem([8, 8, 0], [16, 16, 8], ['down', 'south']),
                boxElem([0, 8, 8], [8, 16, 16], ['down', 'east']),
                boxElem([8, 8, 8], [16, 16, 16], ['down', 'north', 'west'])
            ]));
            writeJson(join(resRoot, `assets/${ns}/models/block/${stairsId}_outer.json`), selfModel([
                boxElem([0, 0, 0], [16, 8, 8], ['south']),
                boxElem([0, 0, 8], [8, 8, 16], ['north', 'east']),
                boxElem([8, 0, 8], [16, 8, 16], ['north', 'west', 'up']),
                boxElem([8, 8, 8], [16, 16, 16], ['down'])
            ]));
            writeJson(join(resRoot, `assets/${ns}/models/item/${stairsId}.json`), {
                parent: `${ns}:block/${stairsId}`
            });
            writeJson(join(resRoot, `data/${ns}/loot_tables/blocks/${stairsId}.json`), {
                type: 'minecraft:block',
                pools: [{
                    rolls: 1,
                    conditions: [{condition: 'minecraft:survives_explosion'}],
                    entries: [{type: 'minecraft:item', name: `${ns}:${stairsId}`}]
                }]
            });
            writeJson(join(resRoot, `data/${ns}/recipes/${stairsId}.json`), {
                type: 'minecraft:crafting_shaped',
                category: 'building',
                pattern: ['#  ', '## ', '###'],
                key: {'#': {item: `${ns}:${blockName}`}},
                result: {item: `${ns}:${stairsId}`, count: 4}
            });
            created.push({pack: pack.id, block: `${ns}:${stairsId}`, kind: 'stairs'});
        }

        // 3. Update pack en_us.json localization
        const langPath = join(resRoot, `assets/${ns}/lang/en_us.json`);
        const lang = readJsonSafe(langPath, {});
        const baseLabel = lang[`block.${ns}.${blockName}`]
            || blockName.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
        const cleanStemLabel = baseLabel.replace(/\s+Planks$/i, '').replace(/\s+Bricks$/i, ' Brick');
        lang[`block.${ns}.${slabId}`] = `${cleanStemLabel} Slab`;
        lang[`block.${ns}.${stairsId}`] = `${cleanStemLabel} Stairs`;
        writeJson(langPath, lang);
    }

    return {schema: 1, dryRun, createdCount: created.length, created};
}
