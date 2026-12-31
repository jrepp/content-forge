// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {
    createPaintProject,
    applyPaintOps,
    inspectPaintProject,
    splitStripFrames,
    joinStripFrames,
    encodePaintProjectJson,
    decodePaintProjectJson
} from '../scripts/paint-agent.js';
import {parseForgeRef, applicableCommands} from '../scripts/domain.js';
import {encodePNG, readPngSize} from '../producers/raster/png.mjs';
import {repoRoot} from '../scripts/config.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {WorkspaceSessions} from '../scripts/workspace/sessions.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';
import {needsMotion} from './generated.mjs';

test('isomorphic paint-agent executes deterministic drawing, outline, wrap-shift, and multi-frame tween ops with ASCII telemetry', () => {
    const base = createPaintProject({width: 16, height: 16, frames: 1, fps: 8});
    const {project, receipts} = applyPaintOps(base, [
        {op: 'rect', x0: 4, y0: 4, x1: 11, y1: 11, color: '#91d6ba', filled: true},
        {op: 'pencil', points: [[6, 6], [9, 6]], color: '#141727'},
        {op: 'pencil', points: [[6, 5], [9, 5]], color: '#ffffff'},
        {op: 'outline', color: '#243831'},
        {op: 'replace', from: '#91d6ba', to: '#55e6bb'},
        {op: 'tweenShift', frames: 3, dxPerFrame: 1, dyPerFrame: 0, wrap: true}
    ]);
    assert.equal(receipts.length, 6);
    assert.equal(project.frames.length, 3);
    assert.equal(project.fps, 8);

    const telemetry = inspectPaintProject(project, {pack: 'seven_kettles', includeAscii: true});
    assert.equal(telemetry.width, 16);
    assert.equal(telemetry.height, 16);
    assert.equal(telemetry.frameCount, 3);
    assert.equal(telemetry.alphaClass, 'binary-cutout');
    assert.deepEqual(telemetry.bounds, {x: 3, y: 3, w: 10, h: 10});
    assert.equal(telemetry.marginClearance, 3);
    assert.equal(telemetry.eyeRow, 5);
    assert.equal(telemetry.frameMotion.length, 2);
    assert.ok(telemetry.frameMotion.every(m => m.changedPixels > 0));
    assert.equal(telemetry.asciiMap.rows.length, 16);

    // Round-trip forge-paint/1 JSON and vertical flipbook strip decomposition
    const encoded = encodePaintProjectJson(project);
    const decoded = decodePaintProjectJson(encoded);
    assert.equal(decoded.frames.length, 3);
    const strip = joinStripFrames(decoded, {horizontal: false});
    assert.equal(strip.width, 16);
    assert.equal(strip.height, 48);
    const resplit = splitStripFrames(strip, 16);
    assert.equal(resplit.frames.length, 3);
});

test('automated pixel-painting agent journey works over HTTP /api/paint/* and /api/domain/act with LabPBR sync', async t => {
    const root = mkdtempSync(join(tmpdir(), 'forge-paint-agent-'));
    t.after(() => rmSync(root, {recursive: true, force: true}));

    const tex = 'assets/minecraft/textures/block/amethyst_block.png';
    mkdirSync(join(root, 'db'), {recursive: true});
    mkdirSync(join(root, 'out/assets/minecraft/textures/block'), {recursive: true});
    const seedPixels = new Uint8Array(16 * 16 * 4);
    for (let i = 0; i < 256; i++) seedPixels.set([136, 92, 186, 255], i * 4);
    writeFileSync(join(root, 'out', tex), encodePNG(16, 16, seedPixels));
    writeFileSync(join(root, 'out/.producers.json'), JSON.stringify({[tex]: {producer: 'raster', recipe: 'amethyst'}}) + '\n');
    writeFileSync(join(root, 'db/design-properties.json'), JSON.stringify({schema: 1, assets: {}}));

    const indexDb = new DatabaseSync(join(root, 'db/asset-index.db'));
    indexDb.exec('CREATE TABLE assets (target TEXT PRIMARY KEY, namespace TEXT, kind TEXT, category TEXT, name TEXT, family TEXT, strategy TEXT, disposition TEXT, status TEXT, producer TEXT, recipe TEXT, format TEXT, source TEXT, source_sha256 TEXT, target_sha256 TEXT, reviewer TEXT, reviewed_at TEXT, note TEXT, queue_fingerprint TEXT, updated_at TEXT)');
    indexDb.prepare('INSERT INTO assets (target, namespace, kind, category, name, status, producer, recipe) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(tex, 'minecraft', 'textures', 'block', 'block/amethyst_block', 'published', 'raster', 'amethyst');
    indexDb.close();

    const store = new WorkspaceStore({repoRoot: root});
    const sessions = new WorkspaceSessions(store, null);
    const agent = sessions.mintAgentToken({name: 'Pixel Painter Agent', role: 'author', expiresInHours: 24});
    const server = createWorkspaceServer(store, {authenticated: true, assetOutDir: join(root, 'out')});
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await server.shutdown();
        store.close();
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const headers = {Authorization: `Bearer ${agent.token}`, 'Content-Type': 'application/json'};

    // 1. Inspect pixel grid & tile seam telemetry
    const inspectRes = await fetch(`${base}/api/paint/inspect?pack=core&target=${encodeURIComponent(tex)}`, {headers});
    assert.equal(inspectRes.status, 200);
    const inspected = await inspectRes.json();
    assert.equal(inspected.telemetry.alphaClass, 'opaque-tile');
    assert.equal(inspected.telemetry.tileSeamScore.mean, 0);
    assert.equal(inspected.telemetry.asciiMap.rows.length, 16);

    // 2. Dry-run paint.apply via /api/domain/act without mutating disk
    const ops = [
        {op: 'rect', x0: 2, y0: 2, x1: 13, y1: 13, color: '#c464ba', filled: false},
        {op: 'line', x0: 3, y0: 3, x1: 12, y1: 12, color: '#f9d1ed'}
    ];
    const dryRes = await fetch(`${base}/api/domain/act`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
            command: 'paint.apply',
            selection: [tex],
            params: {ops, dryRun: true}
        })
    });
    assert.equal(dryRes.status, 200);
    const dryBody = await dryRes.json();
    assert.equal(dryBody.result.dryRun, true);
    assert.equal(dryBody.result.telemetry.uniqueColors, 3);
    assert.equal(existsSync(join(root, 'out/assets/minecraft/textures/block/amethyst_block_n.png')), false);

    // 3. Commit via POST /api/paint/apply and verify retained revision + synced LabPBR _n/_s companions
    const commitRes = await fetch(`${base}/api/paint/apply`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
            pack: 'core',
            target: tex,
            ops,
            dryRun: false,
            commit: true,
            pbr: 'labpbr',
            note: 'Facet bevel highlight pass'
        })
    });
    assert.equal(commitRes.status, 200);
    const committed = await commitRes.json();
    assert.equal(committed.dryRun, false);
    assert.equal(committed.committed.revision, 1);
    assert.ok(existsSync(join(root, 'out/assets/minecraft/textures/block/amethyst_block_n.png')));
    assert.ok(existsSync(join(root, 'out/assets/minecraft/textures/block/amethyst_block_s.png')));
});

test('automated animation agent journey inspects keyframes, extracts paired pose PNGs, records clip decisions, and edits @draft keyframes', needsMotion, async t => {
    // Parse actor & clip ForgeRefs + /journey URL shorthands
    const clipRef = parseForgeRef('/journey#pack=seven_kettles&id=glass_widow&clip=animation.glass_widow.walk');
    assert.equal(clipRef.kind, 'clip');
    assert.equal(clipRef.uri, 'forge:clip/seven_kettles/glass_widow#animation.glass_widow.walk');
    const actorCmds = applicableCommands([clipRef], {role: 'author'}).map(c => c.id);
    assert.ok(actorCmds.includes('clip.decide'));
    assert.ok(actorCmds.includes('clip.assign'));
    assert.ok(actorCmds.includes('actor.edit-animation'));
    assert.ok(actorCmds.includes('directive.queue'));

    // Spin up workspace server against repoRoot with an isolated in-memory SQLite store so repo state stays untouched
    const store = new WorkspaceStore({repoRoot, path: ':memory:'});
    const sessions = new WorkspaceSessions(store, null);
    const authorAgent = sessions.mintAgentToken({name: 'Animation Author Agent', role: 'author', expiresInHours: 24});
    const reviewerAgent = sessions.mintAgentToken({name: 'Motion QA Agent', role: 'reviewer', expiresInHours: 24});
    const server = createWorkspaceServer(store, {authenticated: true});
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await server.shutdown();
        store.close();
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const authorHeaders = {Authorization: `Bearer ${authorAgent.token}`, 'Content-Type': 'application/json'};
    const reviewerHeaders = {Authorization: `Bearer ${reviewerAgent.token}`, 'Content-Type': 'application/json'};

    // 1. Query paired clips across seven_kettles via /api/domain/query
    const queryRes = await fetch(`${base}/api/domain/query?domain=clips&pack=seven_kettles&paired=true`, {headers: authorHeaders});
    assert.equal(queryRes.status, 200);
    const queried = await queryRes.json();
    assert.ok(queried.total >= 5);
    assert.ok(queried.selection.includes(clipRef.uri));

    // 2. Inspect clip on 7-tier evidence ladder & 4-stage journey + /api/animation/inspect diagnostics
    const domInspect = await (await fetch(`${base}/api/domain/inspect?ref=${encodeURIComponent(clipRef.uri)}`, {headers: authorHeaders})).json();
    assert.equal(domInspect.ref.uri, clipRef.uri);
    assert.equal(domInspect.summary.paired, true);
    assert.equal(domInspect.journey.stages.length, 4);

    const animInspect = await (await fetch(`${base}/api/animation/inspect?pack=seven_kettles&id=glass_widow&clip=animation.glass_widow.walk`, {headers: authorHeaders})).json();
    assert.ok(animInspect.boneCount > 0);
    assert.equal(animInspect.clips.length, 1);
    assert.ok(animInspect.clips[0].authored.totalKeyframes > 0);

    // 3. Extract 512x256 paired Blockbench+Minosoft pose PNG and 256x256 single-renderer pose PNG
    const pairPngRes = await fetch(`${base}/api/clip-pose.png?pack=seven_kettles&id=glass_widow&clip=animation.glass_widow.walk&backend=pair&track=samples&pose=2`, {headers: reviewerHeaders});
    assert.equal(pairPngRes.status, 200);
    const pairBytes = Buffer.from(await pairPngRes.arrayBuffer());
    assert.deepEqual(readPngSize(pairBytes), {width: 512, height: 256, colorType: 6});

    const singlePngRes = await fetch(`${base}/api/clip-pose.png?pack=seven_kettles&id=glass_widow&clip=animation.glass_widow.walk&backend=blockbench&track=samples&pose=2`, {headers: reviewerHeaders});
    assert.equal(singlePngRes.status, 200);
    assert.deepEqual(readPngSize(Buffer.from(await singlePngRes.arrayBuffer())), {width: 256, height: 256, colorType: 6});

    // 4. Assign pose question -> Reviewer records Needs work -> Queue directive -> Edit keyframes into @draft
    const assignRes = await fetch(`${base}/api/domain/act`, {
        method: 'POST',
        headers: authorHeaders,
        body: JSON.stringify({
            command: 'clip.assign',
            selection: [clipRef.uri],
            params: {assignee: reviewerAgent.id, pose: 2, track: 'samples', question: 'Verify veil hem drag at mid-stride'}
        })
    });
    assert.equal(assignRes.status, 200);

    const decideRes = await fetch(`${base}/api/domain/act`, {
        method: 'POST',
        headers: reviewerHeaders,
        body: JSON.stringify({
            command: 'clip.decide',
            selection: [clipRef.uri],
            params: {decision: 'Needs work', pose: 2, track: 'samples', note: 'Lift veil trailing hem by 4 deg at 0.5s'}
        })
    });
    assert.equal(decideRes.status, 200);

    const dirRes = await fetch(`${base}/api/domain/act`, {
        method: 'POST',
        headers: reviewerHeaders,
        body: JSON.stringify({
            command: 'directive.queue',
            selection: [clipRef.uri],
            params: {agentRole: 'generation', priority: 'high', finding: 'visual-defect', pose: 2, track: 'samples', note: 'Adjust walk veil hem keyframe'}
        })
    });
    assert.equal(dirRes.status, 200);
    const dirPayload = await dirRes.json();
    assert.match(dirPayload.result.directives[0].returnUrl, /journey#pack=seven_kettles&id=glass_widow&clip=animation\.glass_widow\.walk&pose=2/);

    // Author agent edits keyframes non-destructively into an immutable @draft revision
    const firstBone = animInspect.bones[0];
    const editRes = await fetch(`${base}/api/domain/act`, {
        method: 'POST',
        headers: authorHeaders,
        body: JSON.stringify({
            command: 'actor.edit-animation',
            selection: [clipRef.uri],
            params: {
                draftId: 'glass_widow_agent',
                commit: true,
                ops: [
                    {op: 'setKeyframe', clip: 'animation.glass_widow.walk', bone: firstBone, channel: 'rotation', time: 0.5, x: 4, y: 0, z: 0},
                    {op: 'closeLoopSeam', clip: 'animation.glass_widow.walk'}
                ]
            }
        })
    });
    assert.equal(editRes.status, 200);
    const edited = await editRes.json();
    assert.equal(edited.result.committed, true);
    assert.equal(edited.result.draftId, 'glass_widow_agent');
    assert.equal(edited.result.revision, 1);
    assert.equal(edited.producedRefs[0].uri, 'forge:actor/@draft/glass_widow_agent');
});
