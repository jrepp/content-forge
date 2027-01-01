// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {repoRoot} from '../scripts/config.mjs';

test('staging moves reversed and fractional UVs without scaling, cascading or crossing tiles', () => {
    execFileSync('python3', ['-B', '-c', `
from producers.raster.material_swatches import apply_swatches

def move(uv, columns, palette):
    face = {'texture': '#0', 'uv': uv, 'rotation': 90}
    model = {'textures': {'0': 'atlas'}, 'elements': [{'faces': {'up': face}}]}
    apply_swatches(model, 'atlas', columns, palette)
    assert face['rotation'] == 90
    return face['uv']

assert move([4, 3.875, 0, 0], 4, {0: 5, 5: 8}) == [8, 7.875, 4, 4]
assert move([12.8, 6.4, 9.625, 3.2], 5, {8: 1}) == [6.4, 3.2, 3.225, 0]
for uv, palette in [([3, 0, 5, 2], {1: 0}), ([0, 0, 4, 4], {0: 16})]:
    try:
        move(uv, 4, palette)
    except ValueError:
        continue
    raise AssertionError('Invalid atlas bounds accepted')
`], {cwd: repoRoot});
});

for (const pack of ['lantern-road', 'seven-kettles', 'veilstone']) {
    test(pack + ' staged block models match their runtime receipts', () => {
        const root = join(repoRoot, 'packs', pack);
        const dir = join(root, 'src/main/resources');
        const prefix = 'assets/' + pack.replaceAll('-', '_') + '/models/block/';
        const receipts = pack === 'veilstone'
            ? [JSON.parse(readFileSync(join(root, 'source/inventory.json')))]
            : (pack === 'seven-kettles' ? ['cabin', 'provenance'] : ['provenance'])
                .map(kind => JSON.parse(readFileSync(join(dir, pack + '-' + kind + '.json'))));
        for (const doc of receipts) {
            const files = doc.files || Object.fromEntries(Object.entries(doc.models)
                .map(([name, entry]) => [prefix + name + '.json', entry.runtime]));
            const models = Object.entries(files).filter(([path]) => path.startsWith(prefix));
            assert.ok(models.length > 0);
            for (const [path, hash] of models) {
                assert.equal(createHash('sha256').update(readFileSync(join(dir, path))).digest('hex'), hash, path);
            }
        }
    });
}
