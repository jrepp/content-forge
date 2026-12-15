// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {decodePNG, encodePNG} from '../producers/raster/png.mjs';
import {composeNative} from '../scripts/review/minosoft-sheets.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function fixture(t, yaws = 4, samples = 4) {
    const root = mkdtempSync(join(tmpdir(), 'minosoft-sheets-'));
    t.after(() => rmSync(root, {recursive: true, force: true}));
    const candidate = join(root, 'candidate'), native = join(root, 'native'), output = join(root, 'sheets');
    mkdirSync(join(candidate, 'textures'), {recursive: true});
    mkdirSync(native);

    const name = 'animation.wizard.idle';
    const texture = 'textures/texture-01.png';
    const source = {
        'source.bbmodel': Buffer.from('{}'),
        'fixture.geo.json': Buffer.from('{}'),
        'fixture.animation.json': Buffer.from(JSON.stringify({animations: {[name]: {animation_length: 2}}})),
        [texture]: encodePNG(1, 1, [255, 255, 255, 255]),
    };
    const files = {};
    for (const [file, bytes] of Object.entries(source)) {
        writeFileSync(join(candidate, file), bytes);
        files[file] = hash(bytes);
    }
    const candidateManifest = JSON.stringify({schema: 1, textures: [{path: texture}], files});
    writeFileSync(join(candidate, 'manifest.json'), candidateManifest);

    const views = [];
    const images = {};
    const addFrame = (image, value, data) => {
        const frame = encodePNG(1, 1, [value, 0, 0, 255]);
        writeFileSync(join(native, image), frame);
        views.push({image, ...data});
        images[image] = hash(frame);
    };
    for (let index = yaws - 1; index >= 0; index--) {
        addFrame(`yaw-${index}.png`, 100 + index, {yawDegrees: index * 360 / yaws});
    }
    for (let index = samples - 1; index >= 0; index--) {
        addFrame(`clip-${index}.png`, 200 + index, {clip: name, yawDegrees: 180, seconds: index * 2 / samples});
    }
    const capture = {schema: 1, candidateManifestSha256: hash(candidateManifest), inputs: files,
        renderer: 'test GPU', images, views};
    writeFileSync(join(native, 'manifest.json'), JSON.stringify(capture));
    return {args: {pack: 'lantern_road', id: 'wizard', candidate, native, output}, files, name, capture};
}

function pixel(png, x, y) {
    const offset = 4 * (y * png.width + x);
    return [...png.data.subarray(offset, offset + 4)];
}

test('composes verified Minosoft pictures in yaw and timestamp order', t => {
    const {args, files, name} = fixture(t, 8, 4);
    const result = composeNative(args);
    assert.equal(result.backend, 'minosoft');
    assert.equal(result.pack, 'lantern_road');
    assert.equal(result.id, 'wizard');
    assert.equal(result.sourceSha256, files['source.bbmodel']);
    assert.equal(result.renderer, 'test GPU');
    assert.equal(result.clips[0].name, name);
    assert.equal(result.clips[0].length, 2);
    assert.deepEqual(result.turnaround.yaws, [180, 225, 270, 315, 0, 45, 90, 135]);
    assert.deepEqual(result.clips[0].samples, [0, 0.5, 1, 1.5].map(seconds => ({seconds, yawDegrees: 180})));
    assert.deepEqual(result, JSON.parse(readFileSync(join(args.output, 'manifest.json'))));
    const verifySheet = ({sheet, sha256}) => {
        const bytes = readFileSync(join(args.output, sheet));
        assert.equal(hash(bytes), sha256);
        return decodePNG(bytes);
    };
    const turn = verifySheet(result.turnaround);
    assert.deepEqual(pixel(turn, 59, 40), [104, 0, 0, 255]);
    assert.deepEqual(pixel(turn, 59, 81), [100, 0, 0, 255]);
    const clip = verifySheet(result.clips[0]);
    assert.deepEqual(pixel(clip, 59, 40), [200, 0, 0, 255]);
    assert.deepEqual(pixel(clip, 167, 40), [201, 0, 0, 255]);
    assert.throws(() => composeNative(args), {code: 'EEXIST'});
});

test('supports four yaw views with eight poses and rejects incomplete clip samples', t => {
    const valid = fixture(t, 4, 8).args;
    assert.equal(composeNative(valid).clips.length, 1);
    const invalid = fixture(t, 4, 7).args;
    assert.throws(() => composeNative(invalid), /four or eight distinct Minosoft samples/);
    assert.equal(existsSync(invalid.output), false);
});

test('rejects changed candidate inputs and native frame bytes before creating output', t => {
    const changedInput = fixture(t).args;
    writeFileSync(join(changedInput.candidate, 'source.bbmodel'), '{"tampered":true}');
    assert.throws(() => composeNative(changedInput), /Hash mismatch for source\.bbmodel/);
    assert.equal(existsSync(changedInput.output), false);

    const changedFrame = fixture(t).args;
    writeFileSync(join(changedFrame.native, 'yaw-0.png'), encodePNG(1, 1, [0, 0, 0, 255]));
    assert.throws(() => composeNative(changedFrame), /Hash mismatch for yaw-0\.png/);
    assert.equal(existsSync(changedFrame.output), false);
});

test('authored sheets require complete source times including the endpoint', t=>{
    const {args,capture,name}=fixture(t,8,8);
    const source=JSON.stringify({animations:[{name,length:2,animators:{hand:{keyframes:[{time:.375}]}}}]});
    const manifest=JSON.parse(readFileSync(join(args.candidate,'manifest.json')));
    manifest.files['source.bbmodel']=capture.inputs['source.bbmodel']=hash(source);
    writeFileSync(join(args.candidate,'source.bbmodel'),source);
    writeFileSync(join(args.candidate,'manifest.json'),JSON.stringify(manifest));
    capture.candidateManifestSha256=hash(JSON.stringify(manifest));
    for(const seconds of [2,0,.375]){
        const image='key-'+Math.round(seconds*1000)+'.png';
        const png=encodePNG(1,1,[50,10,0,255]);
        writeFileSync(join(args.native,image),png);
        capture.views.push({image,seconds,authoredKey:true,clip:name,yawDegrees:180});
        capture.images[image]=hash(png);
    }
    const save=()=>writeFileSync(join(args.native,'manifest.json'),JSON.stringify(capture));
    capture.views.at(-1).seconds=.4;save();
    assert.throws(()=>composeNative(args),/mismatched Minosoft key poses/);
    capture.views.at(-1).seconds=.375;save();
    const result=composeNative(args);
    assert.equal(result.clips[0].samples.length,8);
    assert.deepEqual(result.clips[0].keys.times,[0,.375,2]);
    assert.equal(hash(readFileSync(join(args.output,'keys-1.png'))),result.clips[0].keys.sha256);
});
