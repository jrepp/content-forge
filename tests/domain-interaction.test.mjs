// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {DatabaseSync} from 'node:sqlite';

const runCli = promisify(execFile);
import {
    parseForgeRef,
    projectAssetTarget,
    applicableCommands,
    formatCliCommand,
    EVIDENCE_TIERS
} from '../scripts/domain.js';
import {sha256} from '../scripts/asset-files.mjs';
import {encodePNG} from '../producers/raster/png.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {WorkspaceSessions} from '../scripts/workspace/sessions.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';

test('isomorphic domain kernel normalizes ForgeRef URIs/shorthands, projects asset identities, and derives role-scoped commands', () => {
    const assetRef = parseForgeRef('assets/minecraft/textures/block/crimson_nylium.png');
    assert.equal(assetRef.kind, 'asset');
    assert.equal(assetRef.uri, 'forge:asset/core/assets/minecraft/textures/block/crimson_nylium.png');
    assert.equal(assetRef.logicalId, 'minecraft:crimson_nylium');
    assert.equal(assetRef.designKey, 'block:minecraft:crimson_nylium');

    const proj = projectAssetTarget('assets/minecraft/models/block/bedrock.json', 'core');
    assert.equal(proj.designKey, 'block:minecraft:bedrock');
    assert.deepEqual(proj.cohortSpec, {id: 'minecraft:bedrock', kind: 'item', model: 'minecraft:block/bedrock'});

    const entryRef = parseForgeRef('artwork-models-001#minecraft:crimson_nylium');
    assert.equal(entryRef.kind, 'cohort-entry');
    assert.equal(entryRef.cohortId, 'artwork-models-001');
    assert.equal(entryRef.entryId, 'minecraft:crimson_nylium');

    const authorCmds = applicableCommands([entryRef], {role: 'author'}).map(c => c.id);
    assert.ok(authorCmds.includes('cohort.decide'));
    assert.ok(authorCmds.includes('cohort.build'));
    assert.ok(authorCmds.includes('design.update'));
    assert.ok(authorCmds.includes('directive.queue'));

    // Reviewer can decide, sync grades, and queue directives, but cannot rebuild cohorts or edit design briefs
    const reviewerCmds = applicableCommands([entryRef], {role: 'reviewer'}).map(c => c.id);
    assert.ok(reviewerCmds.includes('cohort.decide'));
    assert.ok(reviewerCmds.includes('directive.queue'));
    assert.ok(!reviewerCmds.includes('cohort.build'));
    assert.ok(!reviewerCmds.includes('design.update'));

    // Only Tier 7 grants release approval
    const releaseTiers = EVIDENCE_TIERS.filter(t => t.grantsReleaseApproval);
    assert.equal(releaseTiers.length, 1);
    assert.equal(releaseTiers[0].id, 'human-approval');

    const slotRef = parseForgeRef('slot:core_vanilla_replacement');
    assert.equal(slotRef.kind, 'stack-slot');
    assert.equal(slotRef.uri, 'forge:stack-slot/enigmatica2-minosoft/core_vanilla_replacement');
    assert.ok(applicableCommands([slotRef], {role: 'author'}).some(c => c.id === 'directive.queue'));

    const runtimeRef = parseForgeRef('runtime:minosoft');
    assert.equal(runtimeRef.kind, 'runtime');
    assert.ok(applicableCommands([runtimeRef], {role: 'author'}).some(c => c.id === 'runtime.control'));

    const cli = formatCliCommand('directive.queue', [entryRef], {agentRole: 'generation', priority: 'high'});
    assert.match(cli, /npm run forge -- act directive\.queue --ref forge:cohort\/artwork-models-001#minecraft:crimson_nylium/);
});

test('HTTP /api/domain* and unified forge CLI compose queries, 7-tier inspections, and batch commands end-to-end', async t => {
    const root = mkdtempSync(join(tmpdir(), 'forge-domain-e2e-'));
    t.after(() => rmSync(root, {recursive: true, force: true}));

    mkdirSync(join(root, 'db'), {recursive: true});
    mkdirSync(join(root, 'work/reviews'), {recursive: true});
    mkdirSync(join(root, 'out/assets/minecraft/textures/block'), {recursive: true});

    const tex = 'assets/minecraft/textures/block/crimson_nylium.png';
    const pngBytes = encodePNG(2, 2, new Uint8Array(16).fill(180));
    writeFileSync(join(root, 'out', tex), pngBytes);
    writeFileSync(join(root, 'db/design-properties.json'), JSON.stringify({schema: 1, assets: {}}));

    const indexDb = new DatabaseSync(join(root, 'db/asset-index.db'));
    indexDb.exec('CREATE TABLE assets (target TEXT PRIMARY KEY, kind TEXT, status TEXT, category TEXT, name TEXT, family TEXT, producer TEXT, recipe TEXT)');
    indexDb.prepare('INSERT INTO assets VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(tex, 'textures', 'published', 'block', 'block/crimson_nylium', 'nether', 'raster', 'nylium');
    indexDb.close();

    const htmlBytes = Buffer.from('<!doctype html><html><head></head><body><script id="cohort-data" type="application/json">{"id":"artwork-models-001","entries":[]}</script></body></html>', 'utf8');
    const snapshot = 'c'.repeat(64);
    writeFileSync(join(root, 'work/reviews/artwork-models-001.html'), htmlBytes);
    writeFileSync(join(root, 'work/reviews/artwork-models-001.json'), JSON.stringify({
        schema: 1,
        id: 'artwork-models-001',
        title: 'Generated artwork · models · 1',
        snapshot,
        sheetSha256: sha256(htmlBytes),
        entries: [
            {
                id: 'minecraft:crimson_nylium',
                name: 'crimson nylium',
                kind: 'block',
                issues: [],
                dependencies: [{target: tex, sha256: sha256(pngBytes)}]
            }
        ]
    }));

    const store = new WorkspaceStore({repoRoot: root});
    const sessions = new WorkspaceSessions(store, null);
    const agent = sessions.mintAgentToken({name: 'Domain CLI Agent', role: 'author', expiresInHours: 24});

    const server = createWorkspaceServer(store, {
        authenticated: true,
        assetOutDir: join(root, 'out')
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await server.shutdown();
        store.close();
    });
    const base = `http://127.0.0.1:${server.address().port}`;

    // 1. Execute composable commands via POST /api/domain/act using Bearer token
    const decideRes = await fetch(`${base}/api/domain/act`, {
        method: 'POST',
        headers: {Authorization: `Bearer ${agent.token}`, 'Content-Type': 'application/json'},
        body: JSON.stringify({
            command: 'cohort.decide',
            selection: ['artwork-models-001#minecraft:crimson_nylium'],
            params: {status: 'needs-work', rating: 3, note: 'Improve mycelia transition contrast'}
        })
    });
    assert.equal(decideRes.status, 200);

    const syncRes = await fetch(`${base}/api/domain/act`, {
        method: 'POST',
        headers: {Authorization: `Bearer ${agent.token}`, 'Content-Type': 'application/json'},
        body: JSON.stringify({
            command: 'cohort.sync-grades',
            selection: ['forge:cohort/artwork-models-001#minecraft:crimson_nylium'],
            params: {}
        })
    });
    assert.equal(syncRes.status, 200);
    const syncPayload = await syncRes.json();
    assert.equal(syncPayload.result.synced[0].graded.length, 1);

    // 2. Verify Unified CLI (scripts/forge.mjs) query -> pipe --stdin -> act directive.queue over --remote
    const forgeCli = join(process.cwd(), 'scripts/forge.mjs');
    const {stdout: queryStdout} = await runCli(process.execPath, [
        forgeCli, 'query', 'cohort-entries',
        '--cohort', 'artwork-models-001',
        '--decision', 'needs-work',
        '--remote', base,
        '--token', agent.token
    ], {encoding: 'utf8'});
    const queryJson = JSON.parse(queryStdout);
    assert.deepEqual(queryJson.selection, ['forge:cohort/artwork-models-001#minecraft:crimson_nylium']);

    const actStdout = await new Promise((resolve, reject) => {
        const child = execFile(process.execPath, [
            forgeCli, 'act', 'directive.queue',
            '--stdin',
            '--param', 'agentRole=generation',
            '--param', 'priority=high',
            '--param', 'note=Piped from cohort query',
            '--remote', base,
            '--token', agent.token
        ], {encoding: 'utf8'}, (err, stdout, stderr) => {
            if (err) reject(new Error(stderr || err.message));
            else resolve(stdout);
        });
        child.stdin.end(queryStdout);
    });
    const actJson = JSON.parse(actStdout);
    assert.equal(actJson.command, 'directive.queue');
    assert.equal(actJson.producedRefs.length, 1);
    assert.equal(actJson.evidenceTier.authority, 'task-orchestration-only');

    // 3. Inspect entity graph via CLI and confirm all tiers & graph edges reflect our composed workflow
    const {stdout: inspectStdout} = await runCli(process.execPath, [
        forgeCli, 'inspect', 'artwork-models-001#minecraft:crimson_nylium',
        '--remote', base,
        '--token', agent.token
    ], {encoding: 'utf8'});
    const graph = JSON.parse(inspectStdout);
    assert.equal(graph.ref.uri, 'forge:cohort/artwork-models-001#minecraft:crimson_nylium');
    assert.equal(graph.summary.catalogGrade, 'needs-work');
    const tierById = Object.fromEntries(graph.evidenceLadder.map(t => [t.id, t]));
    assert.equal(tierById['studio-preview'].status, 'needs-work');
    assert.equal(tierById['catalog-grade'].status, 'needs-work');
    assert.equal(tierById['directive-task'].status, 'active');
    assert.ok(graph.relatedRefs.some(r => r.relation === 'directive'));
    assert.ok(graph.relatedRefs.some(r => r.relation === 'asset'));

    // 4. Verify simplified 4-stage User Journey projection
    assert.equal(graph.journey.stages.length, 4);
    assert.equal(graph.journey.stagePill.label, 'Needs rework');
    assert.equal(graph.journey.stages[2].state, 'attention');
});
