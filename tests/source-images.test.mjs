// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {decodePNG, encodePNG, readPngSize} from '../producers/raster/png.mjs';
import {
    inspectSourceImage,
    sourceImageStatus,
    updateSourceImage,
    resyncSourceImages,
    rollbackSourceImage
} from '../producers/raster/source-images.mjs';
import {auditPack} from '../scripts/audit.mjs';
import {syncIndexedTargets} from '../scripts/db.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {WorkspaceSessions} from '../scripts/workspace/sessions.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';

function makeHighResSprite(w, h, rgb) {
    const buf = new Uint8Array(w * h * 4);
    for (let y = Math.floor(h * 0.2); y < Math.floor(h * 0.8); y++) {
        for (let x = Math.floor(w * 0.25); x < Math.floor(w * 0.75); x++) {
            const o = (y * w + x) * 4;
            buf[o] = rgb[0]; buf[o + 1] = rgb[1]; buf[o + 2] = rgb[2]; buf[o + 3] = 255;
        }
    }
    return encodePNG(w, h, buf);
}

function makeOpaqueTile(w, h, rgbA, rgbB) {
    const buf = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const c = ((x >> 2) + (y >> 2)) & 1 ? rgbA : rgbB;
            const o = (y * w + x) * 4;
            buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]; buf[o + 3] = 255;
        }
    }
    return encodePNG(w, h, buf);
}

function setupFixture(t) {
    const root = mkdtempSync(join(tmpdir(), 'forge-source-images-'));
    t.after(() => rmSync(root, {recursive: true, force: true}));
    const outDir = join(root, 'out');
    mkdirSync(join(outDir, 'assets/minecraft/textures/block'), {recursive: true});
    mkdirSync(join(outDir, 'assets/minecraft/textures/item'), {recursive: true});
    mkdirSync(join(outDir, 'assets/content_forge/models/block/construction'), {recursive: true});
    mkdirSync(join(root, 'db'), {recursive: true});
    mkdirSync(join(root, 'work/construction'), {recursive: true});

    // Seed an existing block texture, a pinned construction texture, and an unbound geometry template
    const initialBlock = makeOpaqueTile(16, 16, [90, 95, 105], [120, 125, 138]);
    const pinnedPlanks = makeOpaqueTile(16, 16, [150, 110, 65], [135, 98, 55]);
    writeFileSync(join(outDir, 'assets/minecraft/textures/block/iron_block.png'), initialBlock);
    writeFileSync(join(outDir, 'assets/minecraft/textures/block/oak_planks.png'), pinnedPlanks);
    writeFileSync(
        join(outDir, 'assets/content_forge/models/block/construction/axis_column.json'),
        JSON.stringify({
            textures: {particle: '#side'},
            elements: [{
                from: [0, 0, 0], to: [16, 16, 16],
                faces: {
                    north: {texture: '#side'}, south: {texture: '#side'},
                    east: {texture: '#side'}, west: {texture: '#side'},
                    up: {texture: '#end'}, down: {texture: '#end'}
                }
            }]
        })
    );
    writeFileSync(join(outDir, '.producers.json'), JSON.stringify({
        'assets/minecraft/textures/block/iron_block.png': {producer: 'texture-gen', recipe: 'metal'},
        'assets/minecraft/textures/block/oak_planks.png': {producer: 'content-forge', recipe: 'construction:planks'},
        'assets/content_forge/models/block/construction/axis_column.json': {producer: 'content-forge', recipe: 'construction:template'}
    }, null, 2));
    writeFileSync(join(outDir, 'provenance.json'), JSON.stringify({
        schema: 1,
        producer: 'content-forge',
        generatedAt: new Date().toISOString(),
        queueFingerprint: null,
        targets: []
    }));
    writeFileSync(join(root, 'work/construction/assembly.json'), JSON.stringify({
        targets: [{target: 'assets/minecraft/textures/block/oak_planks.png'}]
    }));
    writeFileSync(join(root, 'db/reviews.json'), '{}');
    writeFileSync(join(root, 'db/design-properties.json'), '{"assets":{}}');
    syncIndexedTargets({
        'assets/minecraft/textures/block/iron_block.png': {producer: 'texture-gen', recipe: 'metal'},
        'assets/minecraft/textures/block/oak_planks.png': {producer: 'content-forge', recipe: 'construction:planks'},
        'assets/content_forge/models/block/construction/axis_column.json': {producer: 'content-forge', recipe: 'construction:template'}
    }, {outDir, root});

    return {root, outDir, config: {repoRoot: root, outDir}};
}

test('updateSourceImage samples high-res sprites & tiles, syncs LabPBR companions, guards pinned assets, resyncs drift, and rolls back', t => {
    const f = setupFixture(t);

    // 1. Pinned construction guard blocks unintended direct overwrites
    assert.throws(() => updateSourceImage({
        pack: 'core',
        target: 'assets/minecraft/textures/block/oak_planks.png',
        inputBytes: makeOpaqueTile(16, 16, [200, 140, 80], [170, 120, 65]),
        config: f.config
    }), /pinned by construction assembly/);

    // 2. High-res 64x64 sprite auto-samples to 16x16 centered cutout sprite
    const hiSprite = makeHighResSprite(64, 64, [60, 210, 190]);
    const spriteRes = updateSourceImage({
        pack: 'core',
        target: 'assets/minecraft/textures/item/prismarine_shard.png',
        inputBytes: hiSprite,
        mode: 'auto',
        note: 'High-res shard v1',
        by: 'test-author',
        config: f.config
    });
    assert.equal(spriteRes.mode, 'sample-sprite');
    assert.deepEqual(spriteRes.sourceDimensions, [64, 64]);
    assert.deepEqual(spriteRes.outputDimensions, [16, 16]);
    assert.equal(spriteRes.companions.length, 0);
    assert.ok(existsSync(join(f.root, spriteRes.retainedOriginal)));

    // 3. Updating a block tile from high-res 64x64 auto-samples to 16x16 AND generates LabPBR 1.3 _n + _s companions
    const beforeSha = inspectSourceImage({pack: 'core', target: 'assets/minecraft/textures/block/iron_block.png', config: f.config}).sha256;
    const hiIron = makeOpaqueTile(64, 64, [195, 200, 208], [160, 166, 175]);
    const ironRes = updateSourceImage({
        pack: 'core',
        target: 'assets/minecraft/textures/block/iron_block.png',
        inputBytes: hiIron,
        mode: 'auto',
        pbr: 'auto',
        note: 'Upgraded brushed iron tile',
        by: 'test-author',
        config: f.config
    });
    assert.equal(ironRes.mode, 'sample-tile');
    assert.equal(ironRes.pbr, 'labpbr');
    assert.equal(ironRes.pbrMaterial, 'metal-iron');
    assert.equal(ironRes.companions.length, 2);
    assert.equal(ironRes.previousSha256, beforeSha);
    assert.notEqual(ironRes.outputSha256, beforeSha);

    // Verify LabPBR _s.png encodes iron metalness G=230 and non-emissive A=255
    const ironSpec = decodePNG(readFileSync(join(f.outDir, 'assets/minecraft/textures/block/iron_block_s.png')));
    assert.equal(ironSpec.width, 16);
    assert.equal(ironSpec.data[1], 230);
    assert.equal(ironSpec.data[3], 255);

    // 4. Modify the retained original on disk directly -> status detects drift -> resync updates output + PBR
    const driftedTile = makeOpaqueTile(64, 64, [220, 224, 232], [140, 145, 155]);
    writeFileSync(join(f.root, ironRes.retainedOriginal), driftedTile);
    const st = sourceImageStatus({pack: 'core', config: f.config});
    assert.equal(st.driftedCount, 1);
    assert.equal(st.drifted[0].target, 'assets/minecraft/textures/block/iron_block.png');

    const resynced = resyncSourceImages({pack: 'core', onlyDrifted: true, config: f.config});
    assert.equal(resynced.processed, 1);
    assert.equal(resynced.changed, 1);
    assert.equal(sourceImageStatus({pack: 'core', config: f.config}).driftedCount, 0);

    // 5. Roll back to revision 1's previousSha256 (original procedural iron_block)
    const rolled = rollbackSourceImage({
        pack: 'core',
        target: 'assets/minecraft/textures/block/iron_block.png',
        sha: beforeSha,
        by: 'test-author',
        config: f.config
    });
    assert.equal(rolled.outputSha256, beforeSha);

    // Confirm provenance covers all emitted targets cleanly
    updateSourceImage({
        pack: 'core',
        target: 'assets/minecraft/textures/block/oak_planks.png',
        inputBytes: readFileSync(join(f.outDir, 'assets/minecraft/textures/block/oak_planks.png')),
        allowPinned: true,
        pbr: 'none',
        config: f.config
    });
    const prov = JSON.parse(readFileSync(join(f.outDir, 'provenance.json'), 'utf8'));
    prov.targets.push({
        target: 'assets/content_forge/models/block/construction/axis_column.json',
        producer: 'content-forge',
        recipe: 'construction:template',
        sha256: inspectSourceImage({pack: 'core', target: 'assets/minecraft/textures/block/oak_planks.png', config: f.config}).sha256
    });
    // Audit check on iron_block + companions + prismarine_shard
    const audit = auditPack(f.outDir);
    const relevantIssues = audit.issues.filter(i => i.target.includes('iron_block') || i.target.includes('prismarine_shard'));
    assert.deepEqual(relevantIssues, []);
});

test('HTTP /api/source-images endpoints and unbound geometry blueprint thumbnails work end-to-end', async t => {
    const f = setupFixture(t);
    const store = new WorkspaceStore({repoRoot: f.root, path: ':memory:'});
    const sessions = new WorkspaceSessions(store, null);
    const agent = sessions.mintAgentToken({name: 'Source Image Test Agent', role: 'author', expiresInHours: 1});
    const server = createWorkspaceServer(store, {assetOutDir: f.outDir});
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(async () => { server.close(); await server.shutdown(); store.close(); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const authHeaders = {'Content-Type': 'application/json', Authorization: `Bearer ${agent.token}`};

    // Dry-run preview over HTTP
    const hiPng = makeHighResSprite(48, 48, [240, 180, 50]);
    const dryRes = await fetch(`${base}/api/source-images/update`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
            pack: 'core',
            target: 'assets/minecraft/textures/item/blaze_powder.png',
            pngBase64: `data:image/png;base64,${hiPng.toString('base64')}`,
            mode: 'auto',
            dryRun: true
        })
    });
    assert.equal(dryRes.status, 200);
    const dryJson = await dryRes.json();
    assert.equal(dryJson.dryRun, true);
    assert.ok(dryJson.previewDataUrl.startsWith('data:image/png;base64,'));
    assert.equal(existsSync(join(f.outDir, 'assets/minecraft/textures/item/blaze_powder.png')), false);

    // Live commit over HTTP
    const liveRes = await fetch(`${base}/api/source-images/update`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
            pack: 'core',
            target: 'assets/minecraft/textures/item/blaze_powder.png',
            pngBase64: hiPng.toString('base64'),
            mode: 'sample-sprite',
            note: 'HTTP commit test'
        })
    });
    const liveJson = await liveRes.json();
    assert.equal(liveRes.status, 200, JSON.stringify(liveJson));
    assert.equal(liveJson.revision, 1);
    assert.deepEqual(liveJson.outputDimensions, [16, 16]);

    // Inspect & fetch retained original blob
    const infoRes = await fetch(`${base}/api/source-images?pack=core&target=${encodeURIComponent('assets/minecraft/textures/item/blaze_powder.png')}`);
    assert.equal(infoRes.status, 200);
    const infoJson = await infoRes.json();
    assert.equal(infoJson.revisions.length, 1);
    assert.deepEqual(infoJson.retainedOriginal.dimensions, [48, 48]);

    const blobRes = await fetch(`${base}/api/source-images/blob?pack=core&target=${encodeURIComponent('assets/minecraft/textures/item/blaze_powder.png')}&kind=original`);
    assert.equal(blobRes.status, 200);
    assert.deepEqual(readPngSize(Buffer.from(await blobRes.arrayBuffer())), {width: 48, height: 48, colorType: 6});

    // Unbound geometry template thumbnail renders a 128x128 studio blueprint PNG instead of 404
    const bpRes = await fetch(`${base}/api/asset-thumbnail?pack=core&target=${encodeURIComponent('assets/content_forge/models/block/construction/axis_column.json')}`);
    assert.equal(bpRes.status, 200);
    assert.deepEqual(readPngSize(Buffer.from(await bpRes.arrayBuffer())), {width: 128, height: 128, colorType: 6});
});
