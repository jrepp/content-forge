// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {repoRoot, loadConfig} from '../scripts/config.mjs';
import {
    hexToOklch,
    oklchToHex,
    evaluatePairHarmony,
    generateHarmonySwatches,
    organizeScenePalette,
    deriveShaderGradingProfile
} from '../scripts/color-theory.js';
import {createPaintProject, applyPaintOps, inspectPaintProject} from '../scripts/paint-agent.js';
import {parseForgeRef, applicableCommands} from '../scripts/domain.js';
import {analyzeModpackWorldEcology} from '../scripts/workspace/world-ecology.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {AssetCatalog} from '../scripts/workspace/asset-catalog.mjs';
import {catalogOptions} from '../scripts/content-packs.mjs';
import {inspectDomainEntity, queryDomainEntities} from '../scripts/workspace/domain-service.mjs';
import {needsPack} from './generated.mjs';
import {expectedE2Packs} from './e2-packs.mjs';

test('OKLCH color-theory engine round-trips sRGB, detects value collapse, generates harmonies, and synthesizes shader profiles', () => {
    const amber = hexToOklch('#e9bb79');
    assert.ok(amber.L > 0.7 && amber.C > 0.08);
    assert.ok(amber.temperature > 0.3, 'amber should register warm temperature');
    const roundTripped = hexToOklch(oklchToHex(amber.L, amber.C, amber.H));
    assert.ok(Math.abs(roundTripped.L - amber.L) < 0.015);

    // Distinct dark stones with nearly identical lightness trigger value-collapse
    const collapse = evaluatePairHarmony('#3a3f4b', '#3f4149', {sameMaterialFamily: false});
    assert.equal(collapse.relation, 'value-collapse');
    assert.equal(collapse.quality, 'defect');

    // Value-separated steel casing against deepslate bricks is harmonious
    const separated = evaluatePairHarmony('#656c76', '#3f4149', {sameMaterialFamily: false});
    assert.equal(separated.quality, 'harmonious');
    assert.ok(separated.score >= 85);

    for (const mode of ['analogous', 'complementary', 'split-complementary', 'triadic', 'value-ramp']) {
        const swatches = generateHarmonySwatches('#3b5949', mode);
        assert.equal(swatches.length, 5);
        assert.ok(swatches.every(s => /^#[0-9a-f]{6}$/.test(s.hex)));
    }

    const palette = organizeScenePalette([
        {id: 'minecraft:deepslate_bricks', pack: 'core', hex: '#3f4149', weight: 600},
        {id: 'forge_machinery:steel_casing', pack: 'forge_machinery', hex: '#656c76', weight: 300},
        {id: 'forge_machinery:flux_cell', pack: 'forge_machinery', hex: '#38d8c8', weight: 100, emissive: true}
    ]);
    assert.ok(palette.ratio60_30_10.dominant > 0.5);
    const shader = deriveShaderGradingProfile({
        palette,
        emissiveShare: 0.1,
        metallicShare: 0.3,
        pbrCoveredBlocks: 3,
        totalDistinctBlocks: 3
    });
    assert.equal(shader.pbrReadiness.status, 'complete');
    assert.ok(shader.effects.bloomIntensity > 0.3);
    assert.match(shader.colorGrading.splitToning.shadowTintHex, /^#[0-9a-f]{6}$/);

    // Paint-agent perceptual OKLCH grade op shifts lightness deterministically
    const proj = createPaintProject({width: 4, height: 4, frames: 1});
    const {project: graded} = applyPaintOps(proj, [
        {op: 'rect', x0: 0, y0: 0, x1: 3, y1: 3, color: '#3a3f4b', filled: true},
        {op: 'grade', deltaL: 0.16}
    ]);
    const snap = inspectPaintProject(graded);
    const topColor = hexToOklch(snap.paletteHistogram[0].hex);
    assert.ok(topColor.L > hexToOklch('#3a3f4b').L + 0.12);
});

test('world-ecology domain model connects 3D .nbt adjacencies, biomes, LabPBR shaders, transition blocks, and Fabric 1.20.4 mod sources', needsPack, async () => {
    const biomeRef = parseForgeRef('biome:seven_kettles:desecrated_swamp');
    assert.equal(biomeRef.kind, 'world-biome');
    assert.equal(biomeRef.uri, 'forge:world-biome/seven_kettles:desecrated_swamp');

    const sceneRef = parseForgeRef('world:enigmatica_2_179');
    assert.equal(sceneRef.kind, 'world-scene');
    assert.equal(sceneRef.uri, 'forge:world-scene/enigmatica_2_179/overview');
    const cmds = applicableCommands([sceneRef], {role: 'author'}).map(c => c.id);
    assert.ok(cmds.includes('world.analyze'));
    assert.ok(cmds.includes('world.sync-pbr'));
    assert.ok(cmds.includes('world.author-variants'));

    const config = loadConfig();
    const eco = analyzeModpackWorldEcology(config, {stack: 'enigmatica_2_179'});
    assert.equal(eco.summary.activePacks, expectedE2Packs(config).size);
    assert.ok(eco.summary.structureScenes >= 25);
    assert.ok(eco.summary.crossModAdjacencyPairs >= 100);

    // Top cross-mod casing contacts are value-separated and LabPBR-matched
    const steelContact = eco.crossModAdjacencies.find(a =>
        a.blockA === 'forge_machinery:steel_casing' && a.blockB === 'minecraft:deepslate_bricks'
    );
    assert.ok(steelContact);
    assert.equal(steelContact.harmony.quality, 'harmonious');
    assert.equal(steelContact.pbrContinuity, 'matched-pbr');

    // All 8 forge_* Enigmatica packs have 0 pbr-shader-discontinuity gaps, transition slabs/stairs, and Fabric 1.20.4 ModInitializers
    const forgePbrGaps = eco.gaps.filter(g => g.kind === 'pbr-shader-discontinuity' && g.pack.startsWith('forge_'));
    assert.deepEqual(forgePbrGaps, []);
    assert.ok(existsSync(join(repoRoot, 'packs/forge-machinery/src/main/resources/assets/forge_machinery/blockstates/steel_casing_slab.json')));
    assert.ok(existsSync(join(repoRoot, 'packs/forge-machinery/src/main/resources/assets/forge_machinery/blockstates/steel_casing_stairs.json')));
    assert.ok(existsSync(join(repoRoot, 'packs/forge-machinery/src/main/java/forge/machinery/ForgeMachineryMod.java')));
    assert.ok(existsSync(join(repoRoot, 'packs/forge-machinery/src/main/resources/forge_machinery-registry.json')));

    // Domain service inspection & queries work on world-biome, world-scenes, and world-gaps
    const store = new WorkspaceStore({repoRoot: config.repoRoot});
    const catalogs = new Map();
    const packConfig = {repoRoot: config.repoRoot, outDir: config.outDir};
    const scopedAssets = (id = 'core') => {
        if (!catalogs.has(id)) catalogs.set(id, new AssetCatalog(catalogOptions(packConfig, id)));
        return catalogs.get(id);
    };
    try {
        const ctx = {repoRoot: config.repoRoot, outDir: config.outDir, packConfig, runtimeConfig: config, store, scopedAssets};
        const inspected = await inspectDomainEntity('biome:seven_kettles:desecrated_swamp', ctx);
        assert.equal(inspected.ref.kind, 'world-biome');
        assert.ok(inspected.journey.stages.length === 4);

        const scenesQuery = queryDomainEntities('world-scenes', {pack: 'forge_machinery'}, ctx);
        assert.ok(scenesQuery.total >= 1);
    } finally {
        for (const c of catalogs.values()) c.close();
        store.close();
    }
});
