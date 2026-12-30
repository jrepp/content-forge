// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadConfig} from '../scripts/config.mjs';
import {inspectAssetCornersSync, listCornerDefinitions} from '../scripts/workspace/asset-corners.mjs';

test('native corner previews are isolated, complete and have their own evidence', t => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'forge-preview-'));
    t.after(() => rmSync(repoRoot, {recursive: true, force: true}));
    const stage = 'vista-stage42';
    const suite = 'asset-corners-005';
    const dir = join(repoRoot, 'work', stage);
    const cfg = {repoRoot, outDir: loadConfig().outDir};
    const inspect = opts => inspectAssetCornersSync(cfg, {stage, ...opts});
    const save = (name, value) => writeFileSync(join(dir, name), JSON.stringify(value));
    const items = listCornerDefinitions(repoRoot).filter(d => d.suiteId === suite).map(d => ({
        id: d.id, dimensions: d.dimensions,
        placements: [{kind: 'block', id: 'minecraft:stone', pos: [0, 0, 0], role: 'floor'}]
    }));
    mkdirSync(join(dir, 'overlay'), {recursive: true});
    assert.throws(() => inspect({stage: '../bad'}), /Invalid corner preview/);
    assert.throws(() => inspect({renderPngs: true}), /read-only/);
    assert.throws(() => inspect({sizeOverride: '2x'}), /read-only/);
    save('preview.json', {suite, layers: ['../bad', stage]});
    assert.throws(() => inspect(), /Invalid corner preview layers/);
    save('preview.json', {suite, layers: [stage]});
    assert.throws(() => inspect({suiteFilter: 'asset-corners-001'}), /belongs to/);
    assert.throws(() => inspect(), /Missing overlay/);
    save('overlay/.producers.json', {});
    save('query.json', {items: items.slice(1)});
    assert.throws(() => inspect(), /Incomplete corner preview/);
    save('query.json', {items});
    const result = inspect();
    assert.equal(result.summary.stage, stage);
    assert.equal(result.corners.length, items.length);
    assert.deepEqual(result.corners[0].placements, items[0].placements);
    assert.equal(result.corners[0].proofs.stage, stage);
    assert.equal(result.summary.contactSheetPng, null);
    assert.equal(result.summary.webglReviewUrl, null);
    assert.equal(inspect({cornerIds: [items[1].id]}).corners.length, 1);
});
