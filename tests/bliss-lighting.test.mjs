// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildBlissFaces, renderBlissScene} from '../scripts/review/bliss-raster.mjs';

const normals = {
    north: [0,0,-1], south: [0,0,1], east: [1,0,0],
    west: [-1,0,0], up: [0,1,0], down: [0,-1,0]
};
function cube(faces, apply = {}) {
    return [{pos: [0,0,0], elements: [{from: [0,0,0], to: [16,16,16], faces, apply}]}];
}
const vector = v => v.map(n => Math.round(n * 1e6) / 1e6 || 0);

test('Bliss normals point outwards on all sides, independent of texture winding', () => {
    const faces = Object.fromEntries(Object.keys(normals).map(texture => [texture, {texture, uv: [16,0,0,16]}]));
    const built = buildBlissFaces(cube(faces), 0.48);
    assert.equal(built.length, 6);
    for (const f of built) assert.deepEqual(vector(f.N), normals[f.texture]);
});

test('normal-map axes follow mirrored and locked UVs through block and face rotations', () => {
    const top = (opts, apply) => buildBlissFaces(cube({up: {texture: 'tile', ...opts}}, apply), 0.48)[0];
    const basis = f => [f.T, f.B].map(vector);
    assert.deepEqual(basis(top({})), [[1,0,0],[0,0,1]]);
    assert.deepEqual(basis(top({uv:[16,0,0,16]})), [[-1,0,0],[0,0,1]]);
    assert.deepEqual(basis(top({rotation:90})), [[0,0,1],[-1,0,0]]);
    assert.deepEqual(basis(top({}, {y:90})), [[0,0,1],[-1,0,0]]);
    assert.deepEqual(basis(top({}, {y:90, uvlock:true})), [[1,0,0],[0,0,1]]);
    const [side] = buildBlissFaces(cube({north:{texture:'tile'}}, {y:90}), 0.48);
    assert.deepEqual(vector(side.N), [1,0,0]);
    assert.deepEqual(basis(side), [[0,0,-1],[0,-1,0]]);
});

test('an unobstructed matte floor receives direct sunlight with default exposure', () => {
    const pixels = new Uint8Array(16 * 16 * 4).fill(125);
    for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
    const tex = new Map([['tile', {width:16, height:16, data:pixels}]]);
    const {data} = renderBlissScene(cube({up:{texture:'tile'}}), tex, 0.48, 64);
    const middle = (32 * 64 + 32) * 4;
    const [r,g,b] = data.slice(middle, middle + 3);
    assert.ok(r > 100 && g > 100 && b > 100, 'dark floor ' + [r,g,b]);
});
