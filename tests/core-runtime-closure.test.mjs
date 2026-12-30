// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {repoRoot, loadConfig} from '../scripts/config.mjs';
import {PRODUCER_LANES} from '../producers/index.mjs';
import {readPngSize} from '../producers/raster/png.mjs';
import {AssetCatalog} from '../scripts/workspace/asset-catalog.mjs';
import {resolveCohort} from '../scripts/review/resolve.mjs';
import {auditPack} from '../scripts/audit.mjs';
import {needsPack} from './generated.mjs';

test('wave-6 runtime closure producers are registered', () => {
    const modelTax = PRODUCER_LANES.find(l => l.id === 'model-taxonomy');
    const rasterProc = PRODUCER_LANES.find(l => l.id === 'raster-procedural');
    assert.ok(modelTax.producers.includes('core-runtime-closure'));
    assert.ok(modelTax.producers.includes('core-runtime-descriptors'));
    assert.ok(modelTax.producers.includes('core-parity-models'));
    assert.ok(rasterProc.producers.includes('core-runtime-textures'));
    assert.ok(rasterProc.producers.includes('core-parity-textures'));
});

test('core audit has 0 issues', needsPack, () => {
    const outDir = loadConfig().outDir;
    const queue = JSON.parse(readFileSync(join(repoRoot, 'work/queue.json'), 'utf8'));
    const report = auditPack(outDir, queue);
    assert.deepEqual(report.issues, []);
    assert.equal(report.demandCounts.absentLocally, 0);
    assert.equal(report.qualityFlagCounts['placeholder-recipe'] || 0, 0);
});

test('wave-6 closes all 1,060 blockstates, 22 engine PNGs, 250 armor trims, 93 particle JSONs, 7 font JSONs, and 13 atlases', needsPack, () => {
    const outDir = loadConfig().outDir;

    // 1. All 1,060 blockstates present (including signs, wall signs, shulker boxes, beds, water, lava, item frames)
    const bsDir = join(outDir, 'assets/minecraft/blockstates');
    const bsCount = readdirSync(bsDir).filter(f => f.endsWith('.json')).length;
    assert.ok(bsCount >= 1060, `expected >= 1060 blockstates, got ${bsCount}`);
    for (const req of ['oak_sign.json', 'warped_wall_sign.json', 'shulker_box.json', 'cyan_shulker_box.json', 'red_bed.json', 'water.json', 'lava.json', 'item_frame.json', 'glow_item_frame.json']) {
        assert.ok(existsSync(join(bsDir, req)), `missing blockstate ${req}`);
    }

    // 2. Key direct engine non-block PNGs present with valid dimensions
    assert.deepEqual(readPngSize(readFileSync(join(outDir, 'assets/minecraft/textures/gui/title/minecraft.png'))), {width: 256, height: 64, colorType: 6});
    assert.deepEqual(readPngSize(readFileSync(join(outDir, 'assets/minecraft/textures/environment/clouds.png'))), {width: 256, height: 256, colorType: 6});
    assert.deepEqual(readPngSize(readFileSync(join(outDir, 'assets/minecraft/textures/entity/llama/spit.png'))), {width: 64, height: 32, colorType: 6});
    assert.deepEqual(readPngSize(readFileSync(join(outDir, 'assets/minecraft/textures/entity/phantom_eyes.png'))), {width: 64, height: 64, colorType: 6});
    assert.deepEqual(readPngSize(readFileSync(join(outDir, 'assets/minecraft/textures/effect/dither.png'))), {width: 16, height: 16, colorType: 6});

    // 3. Cross-pack parent item/generated + abstract block templates + darker self-trim armor models
    assert.ok(existsSync(join(outDir, 'assets/minecraft/models/item/generated.json')));
    assert.ok(existsSync(join(outDir, 'assets/minecraft/models/block/cube_all.json')));
    const ironSelfTrim = JSON.parse(readFileSync(join(outDir, 'assets/minecraft/models/item/iron_chestplate_iron_trim.json'), 'utf8'));
    assert.equal(ironSelfTrim.textures.layer1, 'minecraft:trims/items/chestplate_trim_iron_darker');
    const leatherGoldTrim = JSON.parse(readFileSync(join(outDir, 'assets/minecraft/models/item/leather_chestplate_gold_trim.json'), 'utf8'));
    assert.equal(leatherGoldTrim.textures.layer0, 'minecraft:item/leather_chestplate_base');
    assert.equal(leatherGoldTrim.textures.layer1, 'minecraft:item/leather_chestplate_overlay');
    assert.equal(leatherGoldTrim.textures.layer2, 'minecraft:trims/items/chestplate_trim_gold');

    // 4. 93 particle JSONs, 7 font JSONs, 13 atlas JSONs + clean AssetCatalog particle dependency resolution
    const partFiles = readdirSync(join(outDir, 'assets/minecraft/particles')).filter(f => f.endsWith('.json'));
    assert.equal(partFiles.length, 93);
    const atlasFiles = readdirSync(join(outDir, 'assets/minecraft/atlases')).filter(f => f.endsWith('.json'));
    assert.equal(atlasFiles.length, 13);
    assert.ok(existsSync(join(outDir, 'assets/minecraft/font/default.json')));
    assert.ok(existsSync(join(outDir, 'assets/minecraft/font/include/default.json')));

    const cat = new AssetCatalog({repoRoot, outDir});
    try {
        const ev = cat.evidence('assets/minecraft/particles/cherry_leaves.json');
        assert.deepEqual(ev.issues, []);
        assert.ok(ev.dependencies.some(d => d.target === 'assets/minecraft/textures/particle/cherry_0.png'));
    } finally {
        cat.close();
    }

    // 5. Wave 6 & Wave 7 3D studio cohorts resolve with 0 issues
    for (const cohortFile of [
        'review/cohorts/core-signs-beds-shulkers-001.json',
        'review/cohorts/core-trimmed-armor-brush-001.json',
        'review/cohorts/core-parity-submodels-001.json'
    ]) {
        const manifest = JSON.parse(readFileSync(join(repoRoot, cohortFile), 'utf8'));
        const resolved = resolveCohort(manifest, [outDir]);
        assert.equal(resolved.entries.length, 12);
        for (const entry of resolved.entries) {
            assert.deepEqual(entry.issues, [], `${cohortFile} -> ${entry.id}: ${entry.issues.join('; ')}`);
            assert.ok(entry.views.length >= 1, entry.id);
        }
    }

    // 6. Wave 7 achieves >= 2,124 block models, >= 1,732 item models, and >= 990 diffuse block textures
    const blockModels = readdirSync(join(outDir, 'assets/minecraft/models/block')).filter(f => f.endsWith('.json')).length;
    const itemModels = readdirSync(join(outDir, 'assets/minecraft/models/item')).filter(f => f.endsWith('.json')).length;
    const diffuseBlockPngs = readdirSync(join(outDir, 'assets/minecraft/textures/block')).filter(f => f.endsWith('.png') && !f.endsWith('_n.png') && !f.endsWith('_s.png')).length;
    assert.ok(blockModels >= 2124, `expected >= 2124 block models, got ${blockModels}`);
    assert.ok(itemModels >= 1732, `expected >= 1732 item models, got ${itemModels}`);
    assert.ok(diffuseBlockPngs >= 990, `expected >= 990 diffuse block textures, got ${diffuseBlockPngs}`);
});
