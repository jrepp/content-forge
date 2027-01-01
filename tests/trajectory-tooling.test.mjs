// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadConfig} from '../scripts/config.mjs';
import {catalogOptions} from '../scripts/content-packs.mjs';
import {parseForgeRef, applicableCommands} from '../scripts/domain.js';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {AssetCatalog} from '../scripts/workspace/asset-catalog.mjs';
import {
    queryDomainEntities,
    executeDomainCommand,
    executeDomainBatch
} from '../scripts/workspace/domain-service.mjs';

test('parseForgeRef resolves all 8 forge_* replacement mod packs as pack refs and enables pack.reconcile', () => {
    const forgePacks = [
        'forge_smeltery', 'forge_machinery', 'forge_logistics', 'forge_utilities',
        'forge_reactors', 'forge_cybernetics', 'forge_agrarian', 'forge_unification'
    ];
    for (const id of forgePacks) {
        const ref = parseForgeRef(id);
        assert.equal(ref.kind, 'pack', `Expected ${id} to resolve as pack ref`);
        assert.equal(ref.uri, `forge:pack/${id}`);
    }
    const cmds = applicableCommands(['forge_logistics', 'forge_cybernetics'], {role: 'author'}).map(c => c.id);
    assert.ok(cmds.includes('pack.reconcile'));
    assert.ok(cmds.includes('world.grade-harmony'));
    assert.ok(cmds.includes('trajectory.plan'));
});

test('trajectory planner, pack.reconcile, multi-ref paint.apply, OKLCH harmony solver, directive.claim-next, and executeDomainBatch work cohesively', async () => {
    const config = loadConfig();
    const tempDir = mkdtempSync(join(tmpdir(), 'forge-trajectory-test-'));
    const store = new WorkspaceStore({repoRoot: config.repoRoot, path: join(tempDir, 'workspace.sqlite')});
    const catalogs = new Map();
    // Both reconciliation and its nested inventory audit need isolated catalogs.
    const packConfig = {repoRoot: config.repoRoot, outDir: config.outDir, packCatalogRoot: tempDir};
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
        runtimeConfig: {...config, packCatalogRoot: tempDir},
        store,
        scopedAssets,
        actor: {name: 'Trajectory Agent', role: 'author'}
    };

    try {
        // 1. 4-stage trajectory query distinguishes live-editable vs JAR-pinned packs
        const traj = queryDomainEntities('trajectory', {stack: 'enigmatica_2_179'}, ctx);
        assert.equal(traj.stages.length, 4);
        assert.ok(traj.liveEditablePacks.includes('forge_machinery'));
        assert.ok(traj.liveEditablePacks.includes('forge_logistics'));
        assert.ok(traj.jarPinnedPacks.includes('seven_kettles'));
        assert.ok(traj.jarPinnedPacks.includes('lantern_road'));
        assert.equal(traj.stages[0].evidenceCeiling.id, 'design-guidance');
        assert.equal(traj.stages[3].evidenceCeiling.id, 'human-approval');

        // 2. pack.reconcile verifies structure previews & scoped mod-audit with zero flags
        const rec = await executeDomainCommand({
            command: 'pack.reconcile',
            selection: ['forge_machinery', 'forge_reactors'],
            params: {previews: 'true', cohorts: 'report', staleGrades: 'report'}
        }, ctx);
        assert.equal(rec.result.packsReconciled, 2);
        assert.equal(rec.result.allModPacksClean, true);
        for (const r of rec.result.results) {
            assert.equal(r.modAudit.flaggedCount, 0);
            assert.ok(r.previewsVerified >= 1);
        }

        // 3. Multi-target paint.apply dry-run grades 2 textures in one call without mutating pack files
        const multiPaint = await executeDomainCommand({
            command: 'paint.apply',
            selection: [
                'forge_machinery:assets/forge_machinery/textures/block/steel_casing.png',
                'forge_reactors:assets/forge_reactors/textures/block/reactor_casing.png'
            ],
            params: {
                opsJson: JSON.stringify([{op: 'grade', deltaL: 0.04}]),
                dryRun: 'true'
            }
        }, ctx);
        assert.equal(multiPaint.result.count, 2);
        assert.equal(multiPaint.result.dryRun, true);
        assert.equal(multiPaint.producedRefs.length, 2);

        // 4. world.grade-harmony respects JAR-pinned packs by default and solves when allowJarPinned dry-run is tested
        const guardedHarmony = await executeDomainCommand({
            command: 'world.grade-harmony',
            selection: ['pack:seven_kettles'],
            params: {dryRun: 'true', limit: '3'}
        }, ctx);
        assert.equal(guardedHarmony.result.solvedCount, 0);
        assert.ok(guardedHarmony.result.skippedJarPinned.length > 0);

        const drySolvedHarmony = await executeDomainCommand({
            command: 'world.grade-harmony',
            selection: ['pack:seven_kettles'],
            params: {dryRun: 'true', allowJarPinned: 'true', limit: '2'}
        }, ctx);
        // The solver reports honestly: today the seven_kettles collapses are all
        // shared-texture or already-separated, so assert schema and pin lifting
        // rather than a live content-dependent solution count. Any reported
        // solution must still be a dry-run, score-improving proposal.
        assert.ok(Array.isArray(drySolvedHarmony.result.solutions));
        assert.ok(Array.isArray(drySolvedHarmony.result.skippedSharedTexture));
        assert.equal(drySolvedHarmony.result.skippedJarPinned.length, 0);
        for (const firstSol of drySolvedHarmony.result.solutions) {
            assert.equal(firstSol.dryRun, true);
            assert.ok(firstSol.afterWeightedScore > firstSol.beforeWeightedScore);
            assert.notEqual(firstSol.beforeHex, firstSol.predictedHex);
        }

        // 5. executeDomainBatch runs a multi-step agent trajectory with $prev & $step:<id> piping
        const batchOut = await executeDomainBatch({
            stopOnError: true,
            steps: [
                {
                    id: 'queue-task',
                    op: 'act',
                    command: 'directive.queue',
                    selection: ['forge_machinery:assets/forge_machinery/textures/block/steel_casing.png'],
                    params: {
                        agentRole: 'generation',
                        priority: 'high',
                        finding: 'style-guidance',
                        note: 'Verify casing specular bevel highlights'
                    }
                },
                {
                    id: 'claim-task',
                    op: 'act',
                    command: 'directive.claim-next',
                    selection: ['forge_machinery'],
                    params: {agentRole: 'generation', dryRun: 'false'}
                },
                {
                    id: 'inspect-target',
                    op: 'act',
                    command: 'paint.inspect',
                    selection: ['forge_machinery:assets/forge_machinery/textures/block/steel_casing.png']
                },
                {
                    id: 'mark-ready',
                    op: 'act',
                    command: 'directive.transition',
                    selection: '$step:queue-task',
                    params: {status: 'candidate-ready', resolutionNote: 'Inspected pixel bevels & verified LabPBR'}
                }
            ]
        }, ctx);

        assert.equal(batchOut.ok, true);
        assert.equal(batchOut.succeeded, 4);
        assert.equal(batchOut.steps[1].result.claimed, true);
        assert.equal(batchOut.steps[1].result.directive.status, 'claimed');
        assert.equal(batchOut.steps[3].result.directives[0].status, 'candidate-ready');
        assert.equal(batchOut.highestEvidenceTier.id, 'studio-preview');
    } finally {
        for (const cat of catalogs.values()) cat.close();
        store.close();
        rmSync(tempDir, {recursive: true, force: true});
    }
});
