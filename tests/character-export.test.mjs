// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {exportCharacter} from '../producers/blockbench/character-export.mjs';
import {expression, rotation, multiply, translation} from '../producers/blockbench/character-expression.mjs';
import {decodePNG} from '../producers/raster/png.mjs';
const source = readFileSync(new URL('../producers/blockbench/entities/wizard/source.bbmodel', import.meta.url));
const mutate = fn => { const value = JSON.parse(source); fn(value); return Buffer.from(JSON.stringify(value)); };

test('retained wizard exports deterministically without rewriting source', () => {
    const files = exportCharacter(source), again = exportCharacter(source);
    assert.deepEqual(files, again);
    assert.deepEqual(files.get('source.bbmodel'), source);
    const character = JSON.parse(files.get('server/wizard.json'));
    assert.equal(character.parts.length, 40);
    assert.deepEqual(Object.keys(character.clips), ['idle','walk','look_at','fidget','work_table']);
    assert.deepEqual(Object.values(character.clips).map(c => c.frames.length), [60,20,80,40,20]);
    assert.notDeepEqual(character.clips.walk.frames[0], character.clips.walk.frames[5]);
    const torso = character.clips.idle.frames[0][0];
    assert.equal(torso[0], 12.6/16); // 11-pixel torso plus authored 0.8 inflation on each side
    assert.equal(torso[7], 11.5/16);
    for (const clip of Object.values(character.clips)) for (const frame of clip.frames) for (const matrix of frame) {
        assert.equal(matrix.length,16); assert.ok(matrix.every(Number.isFinite));
        assert.deepEqual(matrix.slice(12),[0,0,0,1]);
    }
});

test('emissive/additive materials and exact smoke loop survive export', () => {
    const files = exportCharacter(source), character = JSON.parse(files.get('server/wizard.json'));
    assert.ok(character.parts.some(p => p.material === 'additive'));
    assert.ok(character.parts.some(p => p.material === 'emissive'));
    const smokePath = 'resources/assets/forge_characters/textures/character/wizard/5.png';
    const smoke = decodePNG(files.get(smokePath));
    assert.equal(smoke.height,40*16);
    assert.equal(JSON.parse(files.get(smokePath+'.mcmeta')).animation.interpolate,true);
    const original = decodePNG(Buffer.from(JSON.parse(source).textures[5].source.split(',')[1],'base64'));
    assert.deepEqual(smoke.data.slice(0,1024),original.data.slice(0,1024));
    // Tick 1 is 0.4 source frames at 8 fps; tick 5 is exactly frame 2.
    for (let i=0;i<1024;i++) assert.equal(smoke.data[1024+i],Math.round(original.data[i]*0.6+original.data[1024+i]*0.4));
    assert.deepEqual(smoke.data.slice(5*1024,6*1024),original.data.slice(2*1024,3*1024));
});

test('Molang subset uses degrees and never executes arbitrary expressions', () => {
    assert.equal(expression('Math.sin(query.anim_time*90)*3')(1),3);
    assert.equal(expression('2*(3+4)-1/2')(0),13.5);
    for (const invalid of ['process.exit()', 'Math.random()', 'query.foo', '1;2', '1 +', '('.repeat(30)+'1'+')'.repeat(30)]) assert.throws(() => expression(invalid));
    assert.throws(() => expression('1/0')(0));
});

test('ZYX noncommuting rotation and nested translation match geometric expectations', () => {
    const m = multiply(translation([2,3,4]),rotation([90,0,90]));
    // X rotation sends +Y to +Z, then Z rotation leaves +Z alone.
    assert.ok(Math.abs(m[1])<1e-12); assert.ok(Math.abs(m[5])<1e-12); assert.equal(m[9],1);
    assert.deepEqual([m[3],m[7],m[11]],[2,3,4]);
});

test('unsupported input fails instead of silently dropping source features', () => {
    for (const change of [
        p => p.elements[0].type='mesh',
        p => p.elements[0].faces.north.texture=99,
        p => p.animations[0].length=999,
        p => p.animations[0].animators[p.groups[1].uuid].keyframes[0].interpolation='bezier',
        p => p.animations[0].animators[p.groups[1].uuid].keyframes[0].data_points[0].z='Math.random()',
        p => p.outliner.push(p.outliner[0]),
    ]) assert.throws(() => exportCharacter(mutate(change)));
});
