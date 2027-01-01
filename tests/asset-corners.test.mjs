// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadConfig} from '../scripts/config.mjs';
import {catalogOptions} from '../scripts/content-packs.mjs';
import {parseForgeRef} from '../scripts/domain.js';
import {resolveCohort} from '../scripts/review/resolve.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {AssetCatalog} from '../scripts/workspace/asset-catalog.mjs';
import {
    CORNER_SIZE_PRESETS,
    wheelSupported,
    assembleCornerPlacements,
    assembleBiomeVistaPlacements,
    cornerPackRoots,
    evaluateCornerDiagnostics,
    synthesizeCornerFromSelection
} from '../scripts/workspace/asset-corners.mjs';
import {
    inspectDomainEntity,
    queryDomainEntities,
    executeDomainCommand
} from '../scripts/workspace/domain-service.mjs';
import {needsPack} from './generated.mjs';

test('parseForgeRef recognizes corner shorthands', () => {
    const r1 = parseForgeRef('corner:corner-foundry-smeltery');
    const r2 = parseForgeRef('corner-nether-crimson');
    assert.equal(r1.kind, 'corner');
    assert.equal(r1.uri, 'forge:corner/corner-foundry-smeltery');
    assert.equal(r2.kind, 'corner');
    assert.equal(r2.cornerId, 'corner-nether-crimson');
});

test('resolveCohort resolves multi-block corner views', needsPack, () => {
    const cfg = loadConfig();
    const roots = cornerPackRoots(cfg.repoRoot, cfg.outDir);
    const resolved = resolveCohort({
        schema: 1,
        id: 'test-corner-unit',
        entries: [{
            id: 'mini-corner',
            kind: 'corner',
            placements: [
                {pos: [0, 0, 0], id: 'minecraft:deepslate_bricks'},
                {pos: [1, 0, 0], id: 'forge_machinery:steel_casing'},
                {pos: [1, 1, 0], id: 'forge_machinery:steel_casing_stairs', properties: {facing: 'south', half: 'bottom', shape: 'straight'}},
                {pos: [0, 1.28, 0], id: 'forge_machinery:bronze_gear', kind: 'item'}
            ]
        }]
    }, roots);

    assert.equal(resolved.entries.length, 1);
    const entry = resolved.entries[0];
    assert.deepEqual(entry.issues, []);
    assert.ok(entry.views.length >= 2);
    assert.equal(entry.views[0].label, 'Assembled corner');
    assert.equal(entry.views.at(-1).label, 'Exploded seams');

    // Verify repaired manifold steel_casing_stairs has 0 internal-buried-face and 0 bug findings
    const diag = evaluateCornerDiagnostics({
        id: 'mini-corner',
        placements: [
            {pos: [0, 0, 0], id: 'minecraft:deepslate_bricks'},
            {pos: [1, 0, 0], id: 'forge_machinery:steel_casing'},
            {pos: [1, 1, 0], id: 'forge_machinery:steel_casing_stairs', properties: {facing: 'south', half: 'bottom', shape: 'straight'}},
            {pos: [0, 1.28, 0], id: 'forge_machinery:bronze_gear', kind: 'item'}
        ]
    }, entry, {repoRoot: cfg.repoRoot, outDir: cfg.outDir});

    assert.equal(diag.counts.bug, 0);
    assert.ok(!diag.findings.some(f => f.code === 'internal-buried-face'));
    assert.ok(!diag.findings.some(f => f.code === 'cutout-sprite-on-full-cube'));
});

test('corner domain queries, inspection, custom selection synthesis, and campfire/chain bug fixes hold', needsPack, async () => {
    const config = loadConfig();
    const tempDir = mkdtempSync(join(tmpdir(), 'forge-corners-test-'));
    const store = new WorkspaceStore({repoRoot: config.repoRoot, path: join(tempDir, 'workspace.sqlite')});
    const catalogs = new Map();
    const packConfig = {repoRoot: config.repoRoot, outDir: config.outDir};
    const scopedAssets = (id = 'core') => {
        if (catalogs.has(id)) return catalogs.get(id);
        const cat = new AssetCatalog(catalogOptions(packConfig, id));
        catalogs.set(id, cat);
        return cat;
    };
    const ctx = {
        repoRoot: config.repoRoot,
        outDir: config.outDir,
        packConfig,
        runtimeConfig: config,
        store,
        scopedAssets,
        actor: {name: 'Corner Tester', role: 'author'}
    };

    try {
        const list = queryDomainEntities('corners', {}, ctx);
        assert.ok(list.total >= 30, `Expected at least 30 corners across 5 suites, got ${list.total}`);

        const conveyor = list.items.find(c => c.id === 'corner-cyclic-conveyor');
        assert.equal(conveyor.suiteId, 'asset-corners-functional');
        assert.equal(conveyor.size, '2x');
        assert.deepEqual(conveyor.diagnostics.findings, []);

        // Verify 1x, 2x, 3x, 4x size presets & multi-size placement generators
        assert.deepEqual(Object.keys(CORNER_SIZE_PRESETS), ['1x', '2x', '3x', '4x']);
        const p1 = assembleCornerPlacements({size: '1x'});
        const p2 = assembleCornerPlacements({size: '2x'});
        const p3 = assembleBiomeVistaPlacements({size: '3x'});
        const p4 = assembleBiomeVistaPlacements({size: '4x'});
        assert.ok(p2.length > p1.length * 2, `Expected 2x corner (${p2.length}) > 2 * 1x corner (${p1.length})`);
        assert.ok(p3.length >= 300, `Expected 3x biome vista >= 300 placements, got ${p3.length}`);
        assert.ok(p4.length >= 600 && p4.length <= 1536, `Expected 4x biome vista in [600..1536] placements, got ${p4.length}`);

        // Verify Suite 005 3x-4x Grand Biome Vistas exist and core vistas have 0 geometry bugs
        const vistaSuite = queryDomainEntities('corners', {suite: 'asset-corners-005'}, ctx);
        assert.equal(vistaSuite.total, 6);
        const cherryVista = vistaSuite.items.find(c => c.id === 'corner-vista-cherry-bamboo-valley');
        assert.ok(cherryVista);
        assert.equal(cherryVista.size, '4x');
        assert.equal(cherryVista.dimensions[0], 16);
        assert.equal(cherryVista.dimensions[2], 16);
        assert.equal(cherryVista.diagnostics.counts.bug, 0);

        const lushVista = vistaSuite.items.find(c => c.id === 'corner-vista-lush-azalea-karst');
        assert.ok(lushVista);
        for (const vista of vistaSuite.items) {
            for (const block of vista.placements.filter(p => p.role === 'focal' && p.id.startsWith('minecraft:'))) {
                const directional = ['minecraft:amethyst_cluster', 'minecraft:campfire', 'minecraft:soul_campfire', 'minecraft:decorated_pot'].includes(block.id);
                assert.equal(Boolean(block.properties?.facing), directional, block.id);
            }
        }
        const glacier = vistaSuite.items.find(c => c.id === 'corner-vista-ashen-winter-glacier');
        const snow = glacier.placements.filter(p => p.id === 'minecraft:snow');
        assert.ok(snow.length > 10);
        for (const {pos:[x,y,z],properties} of snow) {
            assert.ok(['1','2','3'].includes(properties.layers));
            assert.ok(glacier.placements.some(p => ['minecraft:spruce_leaves','minecraft:packed_ice'].includes(p.id) && p.pos.join() === [x,y-1,z].join()));
        }
        assert.ok(snow.some(p => p.pos[1] >= 10), 'snow-capped glacier pinnacle');
        assert.ok(cherryVista.placements.some(p => p.id === 'minecraft:dark_prismarine_slab'));
        assert.ok(lushVista.placements.filter(p => p.id === 'minecraft:amethyst_cluster').length >= 8);
        const millstream = vistaSuite.items.find(c => c.id === 'corner-vista-lantern-road-millstream');
        assert.ok(millstream.placements.some(p => p.id === 'lantern_road:round_window'));
        for (const {placements,dimensions} of vistaSuite.items) {
            const blocks = placements.filter(p => p.kind === 'block');
            assert.equal(blocks.length, new Set(blocks.map(p => p.pos.join())).size);
            assert.ok(blocks.every(p => p.pos.every((n,axis) => Number.isInteger(n) && n >= 0 && n < dimensions[axis])));
        }
        const wheel = millstream.placements.filter(p => p.id.startsWith('lantern_road:wheel_') && p.pos[2] === 3);
        assert.equal(wheel.length, 9);
        assert.equal(new Set(wheel.map(p => p.pos.join())).size, 9);
        assert.equal(wheel.filter(p => p.id.endsWith('_hub')).length, 1);
        for (const {placements} of vistaSuite.items) {
            const deck = placements.filter(p => p.role === 'slab');
            assert.equal(new Set(deck.map(p => p.pos[0])).size, 2);
            assert.ok(deck.length >= 10);
            assert.ok(!placements.some(p => p.role === 'light' && p.pos[0] === 1 && p.pos[2] === 1));
        }
        assert.equal(lushVista.size, '3x');
        assert.equal(lushVista.dimensions[0], 12);
        assert.equal(lushVista.diagnostics.counts.bug, 0);

        // Verify dynamic size override scales a 1x corner up to 2x on demand
        const resizedAudit = await executeDomainCommand({
            command: 'corner.audit',
            selection: ['corner:corner-foundry-smeltery'],
            params: {size: '2x'}
        }, ctx);
        assert.equal(resizedAudit.result.corners[0].size, '2x');
        assert.equal(resizedAudit.result.corners[0].dimensions[0], 8);
        assert.equal(resizedAudit.result.corners[0].diagnostics.counts.bug, 0);

        const foundry = list.items.find(c => c.id === 'corner-foundry-smeltery');
        assert.ok(foundry);
        assert.equal(foundry.diagnostics.counts.bug, 0);
        assert.ok(foundry.proofs.assembledPng, 'Expected Default assembled.png proof');
        assert.ok(foundry.proofs.assembledBlissPng, 'Expected Bliss assembled-bliss.png proof');
        assert.ok(foundry.proofs.cutawayPng, 'Expected Default cutaway.png proof');
        assert.ok(foundry.proofs.cutawayBlissPng, 'Expected Bliss cutaway-bliss.png proof');
        assert.ok(foundry.proofs.webglReviewUrl, 'Expected Default Three.js WebGL review URL');
        assert.ok(foundry.proofs.webglBlissReviewUrl?.includes('renderer=bliss'), 'Expected Bliss Three.js WebGL review URL');
        assert.notDeepEqual(
            existsSync(join(config.repoRoot, foundry.proofs.assembledPng)),
            false
        );

        const nether = list.items.find(c => c.id === 'corner-nether-crimson');
        assert.ok(nether);
        assert.equal(nether.diagnostics.counts.bug, 0);
        assert.ok(!nether.diagnostics.findings.some(f => f.code === 'cutout-sprite-on-full-cube'), 'minecraft:chain should use crossed geometry, not full cube');

        const marsh = list.items.find(c => c.id === 'corner-seven-kettles-marsh');
        assert.ok(marsh);
        assert.ok(!marsh.diagnostics.findings.some(f => f.target === 'minecraft:campfire' && f.code === 'coplanar-z-fighting'), 'minecraft:campfire coplanar Z-fighting should be resolved');

        for (const c of list.items.filter(x => x.suiteId === 'asset-corners-001' || x.suiteId === 'asset-corners-002')) {
            assert.equal(c.diagnostics.counts.bug, 0, `Expected 0 geometry bugs on ${c.id}`);
        }

        const inspected = await inspectDomainEntity('corner:corner-foundry-smeltery', ctx);
        assert.equal(inspected.ref.kind, 'corner');
        assert.ok(inspected.journey);

        // Synthesize an ad-hoc 3x biome vista corner from a world-biome selection
        const biomeSynth = synthesizeCornerFromSelection(ctx, {
            selection: ['biome:seven_kettles:desecrated_swamp'],
            id: 'corner-test-biome-vista'
        });
        assert.equal(biomeSynth.size, '3x');
        assert.equal(biomeSynth.kind, 'biome-vista');
        assert.ok(biomeSynth.placements.length >= 300);

        // Synthesize an ad-hoc 2x architectural corner from a world-scene selection
        const synth = synthesizeCornerFromSelection(ctx, {
            selection: ['scene:forge_machinery:foundry_outpost'],
            id: 'corner-test-synth',
            size: '2x'
        });
        assert.equal(synth.id, 'corner-test-synth');
        assert.equal(synth.size, '2x');
        assert.ok(synth.placements.length >= 60);

        const composed = await executeDomainCommand({
            command: 'corner.compose',
            selection: ['corner:corner-foundry-smeltery'],
            params: {webgl: 'false', save: 'false'}
        }, ctx);
        assert.equal(composed.result.corners.length, 1);
        assert.ok(existsSync(join(config.repoRoot, 'work/corners/corner-foundry-smeltery/assembled.png')));
    } finally {
        for (const cat of catalogs.values()) cat.close();
        store.close();
        rmSync(tempDir, {recursive: true, force: true});
    }
});

test('dense corner audits keep overlapping faces across cell boundaries and ignore touching edges', () => {
    const cfg = loadConfig();
    const placements = Array.from({length: 40}, (_, i) => ({id: 'test:b' + i, pos: [i - 20, 0, 0]}));
    const cube = [{from: [0,0,0], to: [16,16,16], faces: {up: {}}}];
    const models = placements.map(({pos}, i) => ({
        offset: pos, elements: i === 19 ? [{...cube[0], to: [19,16,16]}] : cube
    }));
    const diag = evaluateCornerDiagnostics({id: 'dense-plane', placements}, {views: [{models}]}, cfg);
    assert.deepEqual(diag.findings.filter(x => x.code === 'cross-block-z-fighting').map(x => x.target),
        ['test:b19 ↔ test:b20']);
    assert.equal(diag.status,'visual-bug');
    assert.equal(diag.counts.bug,0);
    assert.equal(diag.counts['visual-bug'],1);
});

test('model Z-fighting counts as visual, while unresolved assets remain bugs', () => {
    const cfg = loadConfig();
    const corner = {id:'overlap',placements:[{id:'test:overlap',pos:[0,0,0]}]};
    const elements = [0,2].map(x=>({from:[x,0,0],to:[8,8,8],faces:{up:{}}}));
    const views = [{models:[{elements}]}];
    const diag = evaluateCornerDiagnostics(corner,{views},cfg);
    assert.equal(diag.findings.find(f=>f.code==='coplanar-z-fighting').severity,'visual-bug');
    assert.deepEqual(diag.counts,{bug:0,'visual-bug':1,polish:0});
    assert.equal(diag.status,'visual-bug');
    const broken = evaluateCornerDiagnostics(corner,{views,issues:['Missing model']},cfg);
    assert.deepEqual(broken.counts,{bug:1,'visual-bug':1,polish:0});
    assert.equal(broken.status,'bug-found');
});

test('brick stair continuity requires matching untinted material and preserves scale checks', async () => {
    const {encodePNG} = await import('../producers/raster/png.mjs');
    const cfg = loadConfig();
    const data = 'data:image/png;base64,' + encodePNG(16, 16, new Uint8Array(16 * 16 * 4).fill(255)).toString('base64');
    const textures = ['bricks', 'stone', 'brick_stairs'].map(key => ({target: 'assets/test/textures/block/' + key + '.png', data}));
    const different = new Uint8Array(16 * 16 * 4).fill(255);
    different[0] = 220;
    textures[1].data = 'data:image/png;base64,' + encodePNG(16, 16, different).toString('base64');
    const placements = [{pos: [0,0,0], id: 'test:dark_bricks'}, {pos: [1,0,0], id: 'test:dark_brick_stairs'}];
    function inspect(override) {
        const models = placements.map(({pos}, i) => ({
            offset: pos, elements: [{from: [0,0,0], to: [16,16,16], faces: {
                up: {texture: textures[0].target, ...(i ? override : {})}
            }}]
        }));
        return evaluateCornerDiagnostics({id: 'brick-stairs', placements}, {textures, views: [{models}]}, cfg)
            .findings.map(f => f.code);
    }
    assert.ok(!inspect({}).includes('corner-value-collapse'));
    assert.ok(inspect({texture: textures[1].target}).includes('corner-value-collapse'));
    assert.ok(!inspect({texture: textures[2].target}).includes('corner-value-collapse'));
    placements[1].id = 'test:ceramic_stairs';
    assert.ok(inspect({texture: textures[2].target}).includes('corner-value-collapse'));
    placements[1].id = 'test:dark_brick_stairs';
    assert.ok(inspect({tintindex: 0}).includes('corner-value-collapse'));
    assert.ok(inspect({uv: [0,0,8,8]}).includes('texel-density-mismatch'));
});

test('wheel clearance needs a continuous path of opposing faces to an axle', () => {
    const joint = (posKey, part, dir, plane) => ({
        posKey, id: 'lantern_road:wheel_' + part, dir, rect: {plane, u0: 5, u1: 10, v0: 5, v1: 10}
    });
    const corner = joint('0,1,0','lower_corner','up',32);
    const spoke = [joint('0,2,0','side_rim','down',32), joint('0,2,0','side_rim','east',16)];
    const axle = joint('1,2,0','hub','west',16);
    const check = faces => wheelSupported(corner.posKey, [corner,...faces]);
    assert.equal(check([axle]), false);
    assert.equal(check(spoke), false);
    assert.equal(check([...spoke, axle]), true);
    assert.equal(check([...spoke, {...axle, dir: 'east'}]), false);
    assert.equal(check([...spoke, {...axle, rect: {...axle.rect, plane: 16.1}}]), false);
    assert.equal(check([...spoke, {...axle, rect: {...axle.rect, u0: 10, u1: 14}}]), false);
});
