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
