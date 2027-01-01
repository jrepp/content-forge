import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {decodePNG,encodePNG} from '../producers/raster/png.mjs';

const chunk=(type,data)=>{
    const head=Buffer.alloc(8);
    head.writeUInt32BE(data.length,0);
    head.write(type,4,'latin1');
    // The decoder does not check the trailing checksum.
    return Buffer.concat([head,data,Buffer.alloc(4)]);
};
function palettePng(indices,chunks){
    const header=Buffer.alloc(13);
    header.writeUInt32BE(indices.length,0);
    header.writeUInt32BE(1,4);
    header[8]=8;
    header[9]=3;
    return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),...chunks,
        chunk('IDAT',deflateSync(Buffer.from([0,...indices]))),chunk('IEND',Buffer.alloc(0))]);
}
const colors=chunk('PLTE',Buffer.from([255,0,0, 0,128,255]));

test('palette PNGs decode to their colors and transparency',()=>{
    const image=decodePNG(palettePng([1,0,1],[colors,chunk('tRNS',Buffer.from([40]))]));
    assert.deepEqual([...image.data],[0,128,255,255, 255,0,0,40, 0,128,255,255]);
    assert.deepEqual([...decodePNG(encodePNG(3,1,image.data)).data],[...image.data]);
});

test('palette PNGs with a missing palette or index are refused',()=>{
    assert.throws(()=>decodePNG(palettePng([0],[])),/without a palette/);
    assert.throws(()=>decodePNG(palettePng([2],[colors])),/out of range/);
});
