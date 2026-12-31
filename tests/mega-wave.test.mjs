// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {repoRoot, loadConfig} from '../scripts/config.mjs';
import {PRODUCER_LANES, routeTargetToLane} from '../producers/index.mjs';
import {decodePNG, readPngSize} from '../producers/raster/png.mjs';
import {discoverContentPacks, catalogOptions} from '../scripts/content-packs.mjs';
import {AssetCatalog} from '../scripts/workspace/asset-catalog.mjs';
import {resolveCohort} from '../scripts/review/resolve.mjs';
import {cohortGroup} from '../scripts/workspace/cohort-reviews.mjs';
import {needsPack} from './generated.mjs';

test('mega-wave producers are registered in PRODUCER_LANES and route E2 mod packs', () => {
    const modelTaxonomy = PRODUCER_LANES.find(l => l.id === 'model-taxonomy');
    const rasterProc = PRODUCER_LANES.find(l => l.id === 'raster-procedural');
    assert.ok(modelTaxonomy.producers.includes('core-workstations'));
    for (const p of [
        'core-entities-a',
        'core-entities-b',
        'core-gui-a',
        'core-gui-b-fonts',
        'core-pbr-and-lang',
        'core-upgrade-masonry-copper',
        'core-upgrade-wood-dyed',
        'core-upgrade-flora-machines',
        'core-upgrade-items',
        'core-upgrade-particles-env'
    ]) {
        assert.ok(rasterProc.producers.includes(p), `missing producer ${p}`);
    }
    for (const [packId, sample] of [
        ['forge_machinery', 'assets/forge_machinery/models/block/crusher.json'],
        ['forge_logistics', 'assets/forge_logistics/models/block/me_controller.json'],
        ['forge_unification', 'assets/forge_unification/models/block/quest_lectern.json'],
        ['forge_smeltery', 'assets/forge_smeltery/models/block/casting_table.json'],
        ['forge_reactors', 'assets/forge_reactors/models/block/fission_fuel_rod.json'],
        ['forge_agrarian', 'assets/forge_agrarian/models/block/apiary_hive.json'],
        ['forge_utilities', 'assets/forge_utilities/models/block/draconic_energy_core.json'],
        ['forge_cybernetics', 'assets/forge_cybernetics/models/block/computer_case_tier3.json']
    ]) {
        const routed = routeTargetToLane(sample);
        assert.equal(routed.pack, packId);
        assert.equal(routed.lane, 'mod-pack-worldgen');
    }
    assert.equal(cohortGroup('e2-forge-machinery-001'), 'enigmatica2-packs');
});

test('core-workstations closes all 55 sub-models and resolves workstation cohort with 0 issues', needsPack, () => {
    const shard = JSON.parse(readFileSync(join(repoRoot, 'work/mega-wave-20261226/shard-1-workstations.json'), 'utf8'));
    for (const rel of shard.missingSubModels) {
        assert.ok(existsSync(join(repoRoot, 'out', rel)), `missing sub-model ${rel}`);
    }
    const manifest = JSON.parse(readFileSync(join(repoRoot, 'review/cohorts/core-workstations-001.json'), 'utf8'));
    const resolved = resolveCohort(manifest, [join(repoRoot, 'out')]);
    assert.equal(resolved.entries.length, 12);
    for (const entry of resolved.entries) {
        assert.deepEqual(entry.issues, [], `unexpected issues for ${entry.id}: ${entry.issues.join('; ')}`);
    }
});

test('core entity UVs, GUI containers, HUD hotbar, and bitmap font atlases honor native layout contracts', needsPack, () => {
    const producers = JSON.parse(readFileSync(join(repoRoot, 'out/.producers.json'), 'utf8'));
    const entityTargets = Object.keys(producers).filter(k => k.startsWith('assets/minecraft/textures/entity/'));
    const guiTargets = Object.keys(producers).filter(k => k.startsWith('assets/minecraft/textures/gui/'));
    const fontTargets = Object.keys(producers).filter(k => k.startsWith('assets/minecraft/textures/font/'));
    assert.ok(entityTargets.length >= 474, `expected >= 474 entity textures, got ${entityTargets.length}`);
    assert.ok(guiTargets.length >= 463, `expected >= 463 gui textures, got ${guiTargets.length}`);
    assert.equal(fontTargets.length, 5);

    assert.deepEqual(
        readPngSize(readFileSync(join(repoRoot, 'out/assets/minecraft/textures/entity/chest/christmas.png'))),
        {width: 64, height: 64, colorType: 6}
    );
    assert.deepEqual(
        readPngSize(readFileSync(join(repoRoot, 'out/assets/minecraft/textures/entity/experience_orb.png'))),
        {width: 64, height: 64, colorType: 6}
    );
    assert.deepEqual(
        readPngSize(readFileSync(join(repoRoot, 'out/assets/minecraft/textures/gui/container/villager.png'))),
        {width: 512, height: 256, colorType: 6}
    );
    assert.deepEqual(
        readPngSize(readFileSync(join(repoRoot, 'out/assets/minecraft/textures/gui/sprites/hud/hotbar.png'))),
        {width: 182, height: 22, colorType: 6}
    );

    // Banner & shield masks must keep outer corner (0,0) transparent
    const bannerMask = decodePNG(readFileSync(join(repoRoot, 'out/assets/minecraft/textures/entity/banner/cross.png')));
    assert.equal(bannerMask.data[3], 0);
    const shieldMask = decodePNG(readFileSync(join(repoRoot, 'out/assets/minecraft/textures/entity/shield/cross.png')));
    assert.equal(shieldMask.data[3], 0);

    // Bitmap font ascii.png must keep cell (0,0) and space (0x20 -> row 2, col 0) 100% transparent, while 'A' (0x41 -> row 4, col 1) has white pixels
    const ascii = decodePNG(readFileSync(join(repoRoot, 'out/assets/minecraft/textures/font/ascii.png')));
    assert.equal(ascii.width, 128);
    assert.equal(ascii.height, 128);
    let spaceAlpha = 0, aOpaque = 0;
    for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
            spaceAlpha += ascii.data[((16 + y) * 128 + x) * 4 + 3];
            if (ascii.data[((32 + y) * 128 + (8 + x)) * 4 + 3] > 0) aOpaque++;
        }
    }
    assert.equal(spaceAlpha, 0, '0x20 space cell in ascii.png must be completely transparent');
    assert.ok(aOpaque >= 10, `'A' cell in ascii.png must contain visible glyph pixels (got ${aOpaque})`);
});

test('forge_machinery, forge_logistics, forge_unification, forge_smeltery, forge_reactors, and forge_agrarian close all E2 stack slots', () => {
    const cfg = loadConfig();
    const packs = discoverContentPacks(cfg);
    const ids = new Set(packs.map(p => p.id));
    const e2Packs = [
        ['forge_machinery', 'review/cohorts/e2-forge-machinery-001.json'],
        ['forge_logistics', 'review/cohorts/e2-forge-logistics-001.json'],
        ['forge_unification', 'review/cohorts/e2-forge-unification-001.json'],
        ['forge_smeltery', 'review/cohorts/e2-forge-smeltery-001.json'],
        ['forge_reactors', 'review/cohorts/e2-forge-reactors-001.json'],
        ['forge_agrarian', 'review/cohorts/e2-forge-agrarian-001.json'],
        ['forge_utilities', 'review/cohorts/e2-forge-utilities-001.json'],
        ['forge_cybernetics', 'review/cohorts/e2-forge-cybernetics-001.json']
    ];
    for (const [packId] of e2Packs) assert.ok(ids.has(packId), `missing pack ${packId}`);

    const stack = JSON.parse(readFileSync(join(repoRoot, 'stack-targets.json'), 'utf8'));
    const entries = stack.stacks[0].entries;
    assert.equal(entries.length, 15, 'expected 15 stack-targets slots');
    assert.equal(entries.filter(e => e.status === 'unmapped').length, 0, 'all stack-targets slots must be mapped');
    for (const [slotId, packId] of [
        ['tech_processing_tiers', 'forge_machinery'],
        ['logistics_storage_networks', 'forge_logistics'],
        ['questing_recipe_unification', 'forge_unification'],
        ['modular_smeltery_foundry', 'forge_smeltery'],
        ['power_generation_dimensions', 'forge_reactors'],
        ['agrarian_forestry_cuisine', 'forge_agrarian'],
        ['utility_chests_draconic', 'forge_utilities'],
        ['computers_pneumatics_orbital', 'forge_cybernetics']
    ]) {
        const slot = entries.find(t => t.id === slotId);
        assert.ok(slot, `missing slot ${slotId}`);
        assert.equal(slot.status, 'in-progress');
        assert.ok(slot.packages.includes(packId));
    }

    for (const [packId, cohortFile] of e2Packs) {
        const cat = new AssetCatalog(catalogOptions(cfg, packId));
        try {
            const listed = cat.query({limit: '200'});
            assert.ok(listed.total >= 60, `expected >= 60 indexed assets in ${packId}, got ${listed.total}`);
            const withIssues = listed.assets.filter(i => i.issues && i.issues.length > 0);
            assert.deepEqual(withIssues, [], `unexpected catalog issues in ${packId}`);
        } finally {
            cat.close();
        }
        const packMeta = packs.find(p => p.id === packId);
        const manifest = JSON.parse(readFileSync(join(repoRoot, cohortFile), 'utf8'));
        const resolved = resolveCohort(manifest, [packMeta.resources, join(repoRoot, 'out')]);
        assert.equal(resolved.entries.length, 12);
        for (const entry of resolved.entries) {
            assert.deepEqual(entry.issues, [], `unexpected cohort issues for ${entry.id}`);
        }
    }
});

test('core-pbr-and-lang provides 2500+ en_us.json localization keys and LabPBR 1.3 normal/specular companions', needsPack, () => {
    const lang = JSON.parse(readFileSync(join(repoRoot, 'out/assets/minecraft/lang/en_us.json'), 'utf8'));
    assert.ok(Object.keys(lang).length >= 2500);
    assert.equal(lang['block.minecraft.tnt'], 'TNT');
    assert.equal(lang['block.minecraft.jack_o_lantern'], "Jack o'Lantern");

    const producers = JSON.parse(readFileSync(join(repoRoot, 'out/.producers.json'), 'utf8'));
    const normals = Object.keys(producers).filter(k => k.startsWith('assets/minecraft/textures/block/') && k.endsWith('_n.png'));
    const specs = Object.keys(producers).filter(k => k.startsWith('assets/minecraft/textures/block/') && k.endsWith('_s.png'));
    assert.ok(normals.length >= 1120, `expected >= 1120 block _n.png maps, got ${normals.length}`);
    assert.ok(specs.length >= 1120, `expected >= 1120 block _s.png maps, got ${specs.length}`);

    // Verify LabPBR 1.3 composite specular classification on activator_rail_on_s.png
    const railSpec = decodePNG(readFileSync(join(repoRoot, 'out/assets/minecraft/textures/block/activator_rail_on_s.png')));
    let ironNonEmissive = 0, redstoneEmissive = 0;
    for (let i = 0; i < 256; i++) {
        const g = railSpec.data[i * 4 + 1], a = railSpec.data[i * 4 + 3];
        if (g === 230 && a === 255) ironNonEmissive++;
        if (a > 0 && a < 255) {
            assert.notEqual(g, 230, 'iron rail pixels must not emit light');
            redstoneEmissive++;
        }
    }
    assert.ok(ironNonEmissive >= 50);
    assert.ok(redstoneEmissive >= 40);
});

test('wave-5 eliminates unpinned texture-gen fills and resolves upgraded core cohorts with 0 issues', needsPack, () => {
    const producers = JSON.parse(readFileSync(join(repoRoot, 'out/.producers.json'), 'utf8'));
    const remainingTextureGen = Object.entries(producers)
        .filter(([k, v]) => existsSync(join(repoRoot, 'out', k)) && v?.producer === 'texture-gen')
        .map(([k]) => k);
    assert.equal(remainingTextureGen.length, 11, `expected only 11 protected/shadow texture-gen files, got ${remainingTextureGen.length}`);

    for (const cohortPath of [
        'review/cohorts/core-copper-masonry-001.json',
        'review/cohorts/core-flora-machines-001.json'
    ]) {
        const manifest = JSON.parse(readFileSync(join(repoRoot, cohortPath), 'utf8'));
        const resolved = resolveCohort(manifest, [join(repoRoot, 'out')]);
        assert.equal(resolved.entries.length, 12);
        for (const entry of resolved.entries) {
            assert.deepEqual(entry.issues, [], `unexpected cohort issues for ${entry.id}: ${entry.issues.join('; ')}`);
        }
    }
});
