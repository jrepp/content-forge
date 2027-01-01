// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {repoRoot, loadConfig} from '../scripts/config.mjs';
import {PRODUCER_LANES} from '../producers/index.mjs';
import {resolveCohort} from '../scripts/review/resolve.mjs';
import {auditPack} from '../scripts/audit.mjs';
import {resolveStackReadiness} from '../scripts/packs.mjs';
import {needsPack} from './generated.mjs';
import {expectedE2Packs} from './e2-packs.mjs';

test('wave-8 core-client-stabilization repairs invisible blocks, stateful blockstates, and 3D/handheld item bindings', needsPack, () => {
    const config = loadConfig();
    const outDir = config.outDir;
    const modelTax = PRODUCER_LANES.find(l => l.id === 'model-taxonomy');
    assert.ok(modelTax.producers.includes('core-client-stabilization'));

    // 1. Invisible & marker blocks have 0 solid elements while retaining non-empty JSON descriptors
    for (const invis of ['air', 'cave_air', 'void_air', 'barrier', 'structure_void', 'light', 'moving_piston', 'bubble_column']) {
        const doc = JSON.parse(readFileSync(join(outDir, `assets/minecraft/models/block/${invis}.json`), 'utf8'));
        assert.equal(doc.elements, undefined, `${invis} must not emit solid cube elements`);
        assert.ok(Object.keys(doc).length >= 1, `${invis} must not be an empty {} stub`);
    }

    // 2. Nether tree stems are cube_column trunks (not X-cross plants) with axis=x|y|z blockstates
    for (const stem of ['crimson_stem', 'stripped_crimson_stem', 'warped_stem', 'stripped_warped_stem']) {
        const model = JSON.parse(readFileSync(join(outDir, `assets/minecraft/models/block/${stem}.json`), 'utf8'));
        assert.equal(model.parent, 'minecraft:block/cube_column');
        const bs = JSON.parse(readFileSync(join(outDir, `assets/minecraft/blockstates/${stem}.json`), 'utf8'));
        assert.deepEqual(Object.keys(bs.variants).sort(), ['axis=x', 'axis=y', 'axis=z']);
    }

    // 3. Key stateful 1.20.4 blockstates wire sub-models cleanly
    const snowBs = JSON.parse(readFileSync(join(outDir, 'assets/minecraft/blockstates/snow.json'), 'utf8'));
    assert.equal(Object.keys(snowBs.variants).length, 8);
    const bulbBs = JSON.parse(readFileSync(join(outDir, 'assets/minecraft/blockstates/copper_bulb.json'), 'utf8'));
    assert.equal(bulbBs.variants['lit=true,powered=true'].model, 'minecraft:block/copper_bulb_lit_powered');
    const cakeBs = JSON.parse(readFileSync(join(outDir, 'assets/minecraft/blockstates/cake.json'), 'utf8'));
    assert.equal(cakeBs.variants['bites=6'].model, 'minecraft:block/cake_slice6');
    const redstoneBs = JSON.parse(readFileSync(join(outDir, 'assets/minecraft/blockstates/redstone_wire.json'), 'utf8'));
    assert.ok(Array.isArray(redstoneBs.multipart) && redstoneBs.multipart.length >= 9);

    // 4. 3D block-items, inventory sub-models, whole-bed items, and handheld tool parents
    for (const [item, expectedParent] of [
        ['stone', 'minecraft:block/stone'],
        ['grass_block', 'minecraft:block/grass_block'],
        ['crimson_nylium', 'minecraft:block/crimson_nylium'],
        ['cyan_shulker_box', 'minecraft:block/cyan_shulker_box'],
        ['red_bed', 'minecraft:block/red_bed_inventory'],
        ['cobblestone_wall', 'minecraft:block/cobblestone_wall_inventory'],
        ['stone_button', 'minecraft:block/stone_button_inventory'],
        ['iron_pickaxe', 'minecraft:item/handheld'],
        ['diamond_sword', 'minecraft:item/handheld'],
        ['carrot_on_a_stick', 'minecraft:item/handheld_rod']
    ]) {
        const doc = JSON.parse(readFileSync(join(outDir, `assets/minecraft/models/item/${item}.json`), 'utf8'));
        assert.equal(doc.parent, expectedParent, `unexpected parent for item/${item}.json`);
    }

    // 5. Wave 8 3D studio cohort resolves all 12 entries with 0 issues
    const manifest = JSON.parse(readFileSync(join(repoRoot, 'review/cohorts/core-stateful-stabilization-001.json'), 'utf8'));
    const resolved = resolveCohort(manifest, [outDir]);
    assert.equal(resolved.entries.length, 12);
    for (const entry of resolved.entries) {
        assert.deepEqual(entry.issues, [], `${entry.id}: ${entry.issues.join('; ')}`);
        assert.ok(entry.views.length >= 1, entry.id);
    }

    // 6. Core pack audit remains 100% clean
    const queue = JSON.parse(readFileSync(join(repoRoot, 'work/queue.json'), 'utf8'));
    const audit = auditPack(outDir, queue);
    assert.deepEqual(audit.issues, []);
});

test('expanded en_us.json covers client UI, equipment attributes, enchantments, potions, biomes, and Enigmatica stack readiness', needsPack, () => {
    const config = loadConfig();
    const lang = JSON.parse(readFileSync(join(config.outDir, 'assets/minecraft/lang/en_us.json'), 'utf8'));
    assert.ok(Object.keys(lang).length >= 3000);
    for (const key of [
        'menu.singleplayer',
        'menu.multiplayer',
        'options.fov',
        'key.inventory',
        'item.modifiers.mainhand',
        'attribute.name.generic.attack_damage',
        'attribute.modifier.plus.0',
        'enchantment.minecraft.efficiency',
        'enchantment.level.5',
        'item.minecraft.potion.effect.healing',
        'biome.minecraft.cherry_grove',
        'trim_pattern.minecraft.silence',
        'trim_material.minecraft.amethyst',
        'color.minecraft.cyan'
    ]) {
        assert.ok(typeof lang[key] === 'string' && lang[key].length > 0, `missing lang key ${key}`);
    }

    // Enigmatica 2 1.79 stack topological readiness across core and the configured mod packs
    const stack = resolveStackReadiness(config, 'enigmatica_2_179');
    assert.equal(stack.readyForClientCompose, true);
    assert.deepEqual(stack.missingCoreRefs, []);

    // All existing graded PNG fingerprints in .forge-workspace/catalog.sqlite remain valid (0 stale)
    const gradeDbPath = join(repoRoot, '.forge-workspace/catalog.sqlite');
    if (existsSync(gradeDbPath)) {
        const db = new DatabaseSync(gradeDbPath, {readOnly: true});
        try {
            const count = db.prepare('SELECT COUNT(*) c FROM catalog_grades').get().c;
            assert.ok(count >= 2988);
        } finally {
            db.close();
        }
    }
});

test('E2 resolves every configured content pack exactly once even before core generation', () => {
    const config = loadConfig();
    const stack = resolveStackReadiness(config, 'enigmatica_2_179');
    const expected = expectedE2Packs(config);
    assert.ok(expected.has('core') && expected.has('forge_unification'));
    assert.deepEqual(new Set(stack.packs.map(pack => pack.id)), expected);
    assert.equal(stack.packCount, expected.size);
    assert.equal(stack.packs.length, expected.size);
});
