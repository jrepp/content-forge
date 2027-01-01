// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {createHash} from 'node:crypto';
import {texHangingRoots, texNetherSproutOrRoot} from '../producers/raster/core-upgrade-flora-machines.mjs';
import {texPinkPetalsStem} from '../producers/model/core-workstations.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {decodePNG} from '../producers/raster/png.mjs';
import {makeRng} from '../producers/raster/pixel-canvas.mjs';
import {paintBlockTexture} from '../producers/raster/core-parity-textures.mjs';

test('sniffer egg moss cap keeps opaque coverage with deterministic organic color variation',()=>{
    const a=paintBlockTexture('sniffer_egg_not_cracked_top',makeRng('block/sniffer_egg_not_cracked_top')).png;
    const b=paintBlockTexture('sniffer_egg_not_cracked_top',makeRng('block/sniffer_egg_not_cracked_top')).png;
    assert.deepEqual(a,b);
    const {width,height,data}=decodePNG(a);
    assert.deepEqual([width,height],[16,16]);
    const colors=new Set();
    for(let i=0;i<data.length;i+=4){
        assert.equal(data[i+3],255,'moss cap keeps the original full coverage mask');
        assert.ok(data[i]>=60&&data[i]<=125,'moss stays in the green palette');
        assert.ok(data[i+1]>=105&&data[i+1]<=180,'moss stays in the green palette');
        assert.ok(data[i+2]>=40&&data[i+2]<=100,'moss stays in the green palette');
        colors.add(`${data[i]},${data[i+1]},${data[i+2]}`);
    }
    assert.ok(colors.size>10,`expected clustered moss variation, got ${colors.size} color`);
});

for (const [name, paint, mask] of [
    ['hanging_roots', texHangingRoots, '2922793034897de9d9ef1781df8521911e088970d5f78309fe2f34e982445f86'],
    ['crimson_roots', rng => texNetherSproutOrRoot(rng, true), 'd1fa1b71113aaccea9ad2be4e964bae3bc841bf0063942092422726a9fd0fc83'],
    ['pink_petals_stem', texPinkPetalsStem, '369c6c5fa4e2b3483ee7e6e3fd411721249b20c8474a56f3a2a39ebc826e5920']
]) {
    test(name + ' uses a shaded palette within the original cutout', () => {
        const render = () => paint(makeRng('assets/minecraft/textures/block/' + name + '.png'));
        const png = render();
        assert.deepEqual(render(), png);
        const {width, height, data} = decodePNG(png);
        assert.deepEqual([width, height], [16, 16]);
        const alpha = data.filter((_, i) => i % 4 === 3);
        assert.equal(createHash('sha256').update(alpha).digest('hex'), mask);
        const shades = new Set();
        for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3]) shades.add(data.slice(i, i + 3).join(','));
        }
        assert.ok(shades.size >= 4);
    });
}
