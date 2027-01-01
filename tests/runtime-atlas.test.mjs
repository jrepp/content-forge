// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {repoRoot} from '../scripts/config.mjs';
import {sampleMaterialAtlas} from '../producers/raster/publish-atlas.mjs';
import {decodePNG} from '../producers/raster/png.mjs';

const json = path => JSON.parse(readFileSync(path, 'utf8'));
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');

for (const [ns, name, project] of [
    ['seven_kettles', 'hearth', 'cabin/marsh_deck'],
    ['seven_kettles', 'garnet', 'cabin/blood_font'],
    ['veilstone', 'strata', 'ashlar']
]) {
    test(name + ' preserves editor detail and reproduces the 16px runtime swatches', () => {
        const pack = join(repoRoot, 'packs', ns.replaceAll('_', '-'));
        const tex = json(join(pack, 'source', project + '.bbmodel')).textures[0];
        assert.equal(tex.name, name + '.png');
        const master = decodePNG(Buffer.from(tex.source.split(',')[1], 'base64'));
        assert.deepEqual([master.width, master.height], [128, 128]);
        const sampled = sampleMaterialAtlas(master, ns + ':' + name);
        const root = join(pack, 'src/main/resources');
        const target = 'assets/' + ns + '/textures/block/' + name;
        const runtime = decodePNG(readFileSync(join(root, target + '.png')));
        assert.deepEqual([runtime.width, runtime.height], [64, 64]);
        assert.deepEqual([...runtime.data], [...sampled.data]);
        if (ns === 'veilstone') {
            assert.equal(json(join(pack, 'source/inventory.json')).atlas, digest(join(root, target + '.png')));
        } else {
            for (const manifest of ['seven-kettles-cabin.json', 'seven-kettles-provenance.json']) {
                const {files} = json(join(root, manifest));
                for (const suffix of ['.png', '_n.png', '_s.png']) {
                    assert.equal(files[target + suffix], digest(join(root, target + suffix)));
                }
            }
        }
    });
}

test('runtime averaging never blends adjacent swatches or silently flattens alpha', () => {
    const data = new Uint8Array(128 * 128 * 4).fill(255);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        data[(y * 128 + x) * 4] = 10 * (x % 2) + 20 * (y % 2);
    }
    const input = {width: 128, height: 128, data};
    const result = sampleMaterialAtlas(input, 'veilstone:strata');
    const red = (x, y) => result.data[(y * 64 + x) * 4];
    assert.deepEqual([red(15,15), red(16,15), red(15,16)], [15,255,255]);
    assert.throws(() => sampleMaterialAtlas(result), /32px/);
    data[3] = 0;
    assert.throws(() => sampleMaterialAtlas(input), /opaque/);
});
