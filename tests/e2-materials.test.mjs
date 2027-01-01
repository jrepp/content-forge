// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {activeMaterials, buildMaterials} from '../scripts/e2-materials.mjs';
import {packCornerGeometry, restoreCornerGeometry} from '../scripts/review/corner-geometry.mjs';
import {encodePNG, decodePNG} from '../producers/raster/png.mjs';

test('the E2 layer is opt-in, repeatable, and preserves alpha, animation and original art', t => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'e2-grade-'));
    t.after(() => rmSync(repoRoot, {recursive: true, force: true}));
    const outDir = join(repoRoot, 'out');
    const path = 'assets/minecraft/textures/block';
    const dir = join(outDir, path);
    mkdirSync(dir, {recursive: true});
    const grades = JSON.parse(readFileSync(new URL('../scripts/e2-materials.json', import.meta.url)));
    const image = encodePNG(1, 2, new Uint8Array([72, 110, 72, 128, 88, 94, 74, 255]));
    for (const name of Object.keys(grades)) writeFileSync(join(dir, name + '.png'), image);
    const meta = '{"animation":{"frametime":4}}';
    writeFileSync(join(dir, 'bricks.png.mcmeta'), meta);
    const cfg = {repoRoot, outDir};
    const built = buildMaterials(cfg);
    assert.equal(activeMaterials(repoRoot, outDir), null);
    assert.equal(buildMaterials(cfg, {enable: true}).id, built.id);
    assert.equal(activeMaterials(repoRoot, outDir), built.root);
    const dest = join(built.root, path, 'bricks.png');
    const result = decodePNG(readFileSync(dest)).data;
    assert.equal(result[3], 128);
    assert.equal(result[7], 255);
    assert.notEqual(result[0], 72);
    assert.notEqual(result[4], 88);
    assert.equal(readFileSync(dest + '.mcmeta', 'utf8'), meta);
    assert.deepEqual(readFileSync(join(dir, 'bricks.png')), Buffer.from(image));
    writeFileSync(dest, image);
    assert.throws(() => activeMaterials(repoRoot, outDir), /Rebuild/);
    buildMaterials(cfg);
    writeFileSync(join(dir, 'bricks.png.mcmeta'), '{}');
    assert.throws(() => activeMaterials(repoRoot, outDir), /Rebuild/);
});

test('portable corner sheets share matching geometry while retaining UV, transform and tint differences', () => {
    const models = [0, 1, 2].map(x => ({
        elements: [{faces: {up: {uv: [0, 0, 16, x === 2 ? 8 : 16]}}}],
        offset: [x, 0, 0], previewTint: [x, 51, 72]
    }));
    const cohort = {entries: [{kind: 'corner', views: [{models}]}, {kind: 'item', views: []}]};
    const packed = packCornerGeometry(cohort);
    assert.equal(packed.cornerGeometry.length, 2);
    assert.deepEqual(restoreCornerGeometry(JSON.parse(JSON.stringify(packed))), cohort);
    assert.equal(restoreCornerGeometry(cohort), cohort);
});
