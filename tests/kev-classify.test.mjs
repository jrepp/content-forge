// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildState, routeAnswer, fillGradesTemplate, metadataFingerprint, computeDelta, TAXONOMY, PROMPT_VERSION} from '../scripts/kev-classify.mjs';

const asset = {
    target: 'assets/minecraft/textures/block/acacia_planks.png',
    name: 'block/acacia_planks',
    kind: 'textures',
    category: 'block',
    family: 'authored',
    status: 'published',
    producer: 'texture-gen',
    tags: ['textures', 'block', 'texture-gen', 'planks', 'published'],
    properties: {material: 'Explicit planks role for the acacia species set.', silhouette: 'Flat plank rows with bounded grain variation.'},
};

test('buildState carries identity, tags, and truncated properties', () => {
    const state = buildState(asset);
    assert.equal(state.target, asset.target);
    assert.equal(state.name, 'block/acacia_planks');
    assert.equal(state.producer, 'texture-gen');
    assert.deepEqual(state.tags, asset.tags);
    assert.equal(state.material_property, asset.properties.material);
    assert.equal(state.silhouette_property, asset.properties.silhouette);
});

test('buildState truncates long design properties and omits empty ones', () => {
    const long = {target: 'x', properties: {material: 'm'.repeat(400), silhouette: '  ', behavior: 'b'.repeat(300)}};
    const state = buildState(long, {maxPropertyChars: 100});
    assert.equal(state.material_property.length, 101); // 100 chars + ellipsis
    assert.ok(state.material_property.endsWith('…'));
    assert.equal(state.silhouette_property, undefined);
    assert.equal(state.behavior, undefined);
});

test('buildState tolerates missing metadata', () => {
    const state = buildState({target: 'assets/minecraft/models/block/foo.json'});
    assert.equal(state.name, null);
    assert.equal(state.category, null);
    assert.deepEqual(state.tags, []);
    assert.equal(state.material_property, undefined);
});

const answers = (choice, confidence, noul) => ({
    classification: {type: 'choice', choice, confidence, probabilities: {}},
    metadata_sufficient: {type: 'noul', noul},
});

test('routeAnswer accepts confident, sufficient, identified classes', () => {
    assert.equal(routeAnswer(answers('wood', 0.9, 0.8)), 'auto');
    assert.equal(routeAnswer(answers('wood', 0.75, 0.5)), 'auto'); // boundary inclusive
});

test('routeAnswer sends low confidence, unclear, or insufficient metadata to review', () => {
    assert.equal(routeAnswer(answers('wood', 0.74, 0.9)), 'review');
    assert.equal(routeAnswer(answers('unclear', 0.99, 0.99)), 'review');
    assert.equal(routeAnswer(answers('wood', 0.99, 0.49)), 'review');
    assert.equal(routeAnswer(answers('wood', 0.9, 0.8), {minConfidence: 0.95}), 'review');
    assert.equal(routeAnswer(answers('wood', 0.9, 0.8), {minSufficient: 0.9}), 'review');
});

test('taxonomy options are distinct, non-empty, and include unclear', () => {
    const keys = Object.keys(TAXONOMY);
    assert.ok(keys.includes('unclear'));
    assert.equal(new Set(keys).size, keys.length);
    for (const [key, description] of Object.entries(TAXONOMY)) {
        assert.ok(key.length > 0 && key.length <= 80, `option key ${key}`);
        assert.ok(description.length > 20, `option description ${key}`);
    }
    assert.ok(PROMPT_VERSION.startsWith('cf-classify-'));
});

test('fillGradesTemplate fills accepted empty classifications into a draft file only', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kev-classify-'));
    const template = {schema: 1, batch: 'B', by: '', entries: [
        {target: 'a.png', grade: null, classification: '', tags: [], note: ''},
        {target: 'b.png', grade: null, classification: '', tags: [], note: ''},
        {target: 'c.png', grade: null, classification: 'kept', tags: [], note: ''},
        {target: 'd.png', grade: null, classification: '', tags: [], note: ''},
    ]};
    const gradesPath = join(dir, 'grades.json');
    writeFileSync(gradesPath, JSON.stringify(template, null, 2) + '\n');
    const records = [
        {target: 'a.png', class: 'wood', route: 'auto'},
        {target: 'b.png', class: 'stone', route: 'review'},
        {target: 'c.png', class: 'metal', route: 'auto'},
        {target: 'e.png', class: 'plant', route: 'auto'}, // not in the batch
    ];
    const result = fillGradesTemplate(gradesPath, records);
    assert.equal(result.filled, 1); // only a.png: auto, empty
    assert.equal(result.notAccepted, 1); // b.png review-routed
    assert.equal(result.existing, 1); // c.png already had a classification
    assert.equal(result.missing, 1); // d.png absent from records
    const draft = JSON.parse(readFileSync(join(dir, 'grades.kev-draft.json'), 'utf8'));
    assert.equal(draft.entries[0].classification, 'wood');
    assert.equal(draft.entries[1].classification, ''); // review-routed untouched by default
    assert.equal(draft.entries[2].classification, 'kept');
    assert.deepEqual(draft.entries.map(e => e.grade), [null, null, null, null]); // grades stay for humans
    assert.equal(readFileSync(gradesPath, 'utf8').includes('"wood"'), false); // template untouched
    assert.ok(existsSync(join(dir, 'grades.kev-draft.json')));
});

test('fillGradesTemplate --all-routes also fills review-routed records', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kev-classify-'));
    const gradesPath = join(dir, 'grades.json');
    writeFileSync(gradesPath, JSON.stringify({schema: 1, batch: 'B', by: '', entries: [
        {target: 'a.png', grade: null, classification: '', tags: [], note: ''},
    ]}));
    const result = fillGradesTemplate(gradesPath, [{target: 'a.png', class: 'plant', route: 'review'}], {allRoutes: true});
    assert.equal(result.filled, 1);
    assert.equal(JSON.parse(readFileSync(join(dir, 'grades.kev-draft.json'), 'utf8')).entries[0].classification, 'plant');
});
test('metadataFingerprint is order-insensitive over tags and property keys', () => {
    const a = {name: 'n', kind: 'textures', category: 'block', family: null, status: 'published', producer: 'p',
        tags: ['b', 'a', 'c'], properties: {material: 'm1', silhouette: 's1'}};
    const b = {name: 'n', kind: 'textures', category: 'block', family: null, status: 'published', producer: 'p',
        tags: ['c', 'b', 'a'], properties: {silhouette: 's1', material: 'm1'}};
    assert.equal(metadataFingerprint(a), metadataFingerprint(b));
});

test('metadataFingerprint changes with any classification-relevant value', () => {
    const base = {name: 'n', kind: 'textures', category: 'block', family: null, status: 'published', producer: 'p',
        tags: ['a'], properties: {material: 'm1'}};
    for (const mutated of [
        {...base, tags: ['a', 'b']},
        {...base, properties: {material: 'm2'}},
        {...base, status: 'missing'},
        {...base, producer: 'blockbench'},
        {...base, name: 'other'},
    ]) {
        assert.notEqual(metadataFingerprint(base), metadataFingerprint(mutated));
    }
});

const cur = (target, extra = {}) => ({target, target_sha256: 'sha-' + target, updated_at: '2026-12-10T00:00:00Z', ...extra});
// A run record mirrors its asset: real content sha and real metadata fingerprint.
const rec = (asset, extra = {}) => ({target: asset.target, target_sha256: asset.target_sha256,
    metadata_fingerprint: metadataFingerprint(asset), class: 'wood', route: 'auto', ...extra});

test('computeDelta flags new targets and keeps identical ones', () => {
    const delta = computeDelta([rec(cur('a.png'))], [cur('a.png'), cur('b.png')]);
    assert.deepEqual(delta.fresh.map(a => a.target), ['b.png']);
    assert.deepEqual(delta.changed, []);
    assert.deepEqual(delta.unchanged.map(u => u.record.target), ['a.png']);
    assert.deepEqual(delta.removed, []);
});

test('computeDelta treats content-sha change (including null to known) as changed', () => {
    const delta = computeDelta([rec(cur('a.png'), {target_sha256: null})], [cur('a.png', {target_sha256: 'hash1'})]);
    assert.equal(delta.changed.length, 1);
    assert.deepEqual(delta.changed[0].reasons, ['sha']);
    const delta2 = computeDelta([rec(cur('a.png'))], [cur('a.png', {target_sha256: 'different'})]);
    assert.deepEqual(delta2.changed[0].reasons, ['sha']);
});

test('computeDelta flags metadata-fingerprint drift', () => {
    const delta = computeDelta([rec(cur('a.png'))], [cur('a.png', {tags: ['changed'], properties: {material: 'new'}})]);
    assert.equal(delta.changed.length, 1);
    assert.deepEqual(delta.changed[0].reasons, ['metadata']);
});

test('computeDelta ignores queue_fingerprint noise and legacy records without fingerprints', () => {
    // queue fingerprint differs across a re-pull: not a classification signal
    const delta = computeDelta([rec(cur('a.png'), {queue_fingerprint: 'old-queue'})], [cur('a.png', {queue_fingerprint: 'new-queue'})]);
    assert.equal(delta.changed.length, 0);
    assert.equal(delta.unchanged.length, 1);
    // legacy record without metadata_fingerprint cannot be compared on metadata; sha match keeps it
    const legacy = {target: 'a.png', target_sha256: 'sha-a.png', class: 'wood'};
    const delta2 = computeDelta([legacy], [cur('a.png', {tags: ['whatever']})]);
    assert.equal(delta2.changed.length, 0);
    assert.equal(delta2.unchanged.length, 1);
});

test('computeDelta reports removed targets', () => {
    const delta = computeDelta([rec(cur('a.png')), rec(cur('gone.png'))], [cur('a.png')]);
    assert.deepEqual(delta.removed, ['gone.png']);
});
