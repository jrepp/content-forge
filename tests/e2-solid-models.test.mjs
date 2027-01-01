// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pruneInterior, trimContacts} from '../scripts/e2-solid-models.mjs';

function box(from, to, texture = 'stone') {
    const faces = Object.fromEntries(['west','east','up','down','north','south']
        .map(dir => [dir, {texture, uv: [1,2,3,4]}]));
    return {from, to, faces};
}
const prune = (...elements) => pruneInterior({elements}, name => name === 'stone');

test('two adjacent supports cover the full base and preserve all exterior UVs', () => {
    const a = box([0,0,0], [5,4,16]);
    const b = box([5,0,0], [16,4,16]);
    const top = box([0,4,0], [16,16,16]);
    const expected = structuredClone([a,b,top]);
    delete expected[0].faces.up;
    delete expected[0].faces.east;
    delete expected[1].faces.up;
    delete expected[1].faces.west;
    delete expected[2].faces.down;
    assert.equal(prune(a,b,top), 5);
    assert.deepEqual([a,b,top], expected);
});

test('partial coverage, overlap counted twice and subpixel gaps keep the larger face', () => {
    for (const end of [[8,4,16], [9,4,8], [9,4,15.999]]) {
        const top = box([0,4,0], [16,16,16]);
        prune(top, box([0,0,0], end), box([8.001,0,0], [16,4,16]));
        assert.ok(top.faces.down);
    }
});

test('cutouts cannot hide their backing and rotated or open volumes cannot occlude', () => {
    const a = box([0,0,0], [16,4,16]);
    const b = box([0,4,0], [16,16,16], 'chain');
    assert.equal(prune(a,b), 1);
    assert.ok(a.faces.up);
    assert.ok(!b.faces.down);
    const c = box([0,4,0], [16,16,16]);
    c.rotation = {angle: 22.5};
    assert.equal(prune(a,c), 0);
    delete c.rotation;
    delete c.faces.north;
    prune(a,c);
    assert.ok(a.faces.up);
});

test('partial joints retain exposed strips and crop west UVs without stretching', () => {
    const a = box([0,0,0], [4,8,8]);
    const b = box([4,0,4], [8,8,12]);
    b.faces.west.uv = [2,4,14,16];
    const model = {elements: [a,b]};
    assert.equal(trimContacts(model, () => true), 1);
    const strip = model.elements[2];
    assert.deepEqual(strip.from, [4,0,8]);
    assert.deepEqual(strip.to, [8,8,12]);
    assert.deepEqual(strip.faces.west.uv, [8,4,14,16]);
    assert.equal(b.faces.west, undefined);
    assert.ok(a.faces.east);
    assert.equal(trimContacts(model, () => true), 0);
});

test('east fragments preserve reversed U and implicit V when clipped by an inset support', () => {
    const a = box([0,0,0], [4,8,8]);
    const b = box([4,0,4], [8,10,12]);
    delete a.faces.east.uv;
    const model = {elements: [a,b]};
    assert.equal(trimContacts(model, () => true), 1);
    assert.deepEqual(model.elements[2].faces.east.uv, [12,8,16,16]);
});

test('contact trimming preserves cutouts, face rotation and rotated boxes', () => {
    const a = box([0,0,0], [4,8,8]);
    const b = box([4,0,4], [8,8,12]);
    const model = {elements: [a,b]};
    assert.equal(trimContacts(model, () => false), 0);
    b.faces.west.rotation = 90;
    assert.equal(trimContacts(model, () => true), 0);
    delete b.faces.west.rotation;
    b.rotation = {angle: 22.5};
    assert.equal(trimContacts(model, () => true), 0);
});
