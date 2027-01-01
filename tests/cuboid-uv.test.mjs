// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fitCuboidUV} from '../producers/model/cuboid-uv.mjs';

test('material crops respect face orientation, mirrored UVs, rotation and authored illustrations', () => {
    const face = {texture: '#stone', uv: [0, 0, 16, 16]};
    const element = {
        from: [1, 0, 2], to: [15, 4, 10],
        faces: {
            up: face, west: {...face, rotation: 90}, east: {...face, uv: [16, 16, 0, 0]},
            down: {...face, texture: '#pages'}, north: {...face, cullface: 'north'}
        }
    };
    const {faces} = fitCuboidUV(element, ['#pages']);
    assert.deepEqual(faces.up.uv, [1, 4, 15, 12]);
    assert.deepEqual(faces.west.uv, [6, 4, 10, 12]);
    assert.deepEqual(faces.east.uv, [12, 10, 4, 6]);
    assert.deepEqual(faces.down, element.faces.down);
    assert.deepEqual(faces.north, {texture: '#stone', uv: [1, 6, 15, 10], cullface: 'north'});
    assert.equal(faces.south, undefined);
    assert.deepEqual(face.uv, [0, 0, 16, 16]);
});

function model(pack, name) {
    return JSON.parse(readFileSync(new URL(
        '../packs/forge-' + pack + '/src/main/resources/assets/forge_' + pack + '/models/block/' + name + '.json',
        import.meta.url), 'utf8'));
}

test('thin utility bands and grates keep both their material scale and face clearances', () => {
    for (const [name, start] of [['draconic_energy_core', 7], ['xp_drain_grate', 7]]) {
        const {elements} = model('utilities', name);
        for (const [i, element] of elements.entries()) {
            if (i >= start) assert.ok(element.from.some(v => !Number.isInteger(v)));
            for (const [dir, {uv}] of Object.entries(element.faces)) {
                const [x, y, z] = element.to.map((v, axis) => v - element.from[axis]);
                const width = ['west', 'east'].includes(dir) ? z : x;
                const height = ['up', 'down'].includes(dir) ? z : y;
                assert.ok(Math.abs(uv[2] - uv[0] - width) < 1e-6);
                assert.ok(Math.abs(uv[3] - uv[1] - height) < 1e-6);
            }
        }
    }
});

test('the lectern book and central compass keep their complete illustrations', () => {
    const book = model('unification', 'quest_lectern').elements.at(-1);
    const compass = model('unification', 'wayfinder_obelisk').elements[2];
    assert.deepEqual(book.faces.up.uv, [0, 0, 16, 16]);
    assert.deepEqual(compass.faces.north.uv, [0, 0, 16, 16]);
});
