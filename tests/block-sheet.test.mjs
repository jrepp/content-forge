// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {blockSheet, renderTile} from '../scripts/review/block-sheet.mjs';
import {decodePNG, encodePNG} from '../producers/raster/png.mjs';

const colors = [[255,0,0,255],[0,255,0,255],[0,0,255,255],[255,255,0,255]];
const texture = {width:2,height:2,data:Uint8Array.from(colors.flat())};
const textures = new Map([['atlas',texture]]);
function panel(rotation=0,z=0,uv) {
    return {from:[0,0,z],to:[16,16,z+1],faces:{north:{texture:'atlas',rotation,uv}}};
}
function at(tile,x,y) {
    const offset = (tile.width*y+x)*4;
    return Array.from(tile.data.slice(offset,offset+4));
}

test('north face uses the complete implicit UV rectangle with clockwise rotation and reversed UVs',()=>{
    const sample = el => {
        const tile = renderTile([el],textures);
        return [[50,50],[140,50],[50,140],[140,140]].map(([x,y])=>at(tile,x,y));
    };
    assert.deepEqual(sample(panel()),colors);
    assert.deepEqual(sample(panel(90)),[colors[2],colors[0],colors[3],colors[1]]);
    assert.deepEqual(sample(panel(0,0,[16,0,0,16])),[colors[1],colors[0],colors[3],colors[2]]);
});

test('front relief occludes back independently of element order and honors cutouts',()=>{
    const front = panel(0,0,[0,0,8,8]), back = panel(0,2,[8,8,16,16]);
    for (const pair of [[front,back],[back,front]]) assert.deepEqual(at(renderTile(pair,textures),96,96),colors[0]);
    const cutout = new Map([['atlas',{...texture,data:Uint8Array.from(texture.data)}]]);
    cutout.get('atlas').data[3] = 0;
    assert.deepEqual(at(renderTile([front,back],cutout),96,96),colors[3]);
});

test('pack renderer resolves aliases, hashes dependencies and rejects missing textures',t=>{
    const resources = mkdtempSync(join(tmpdir(),'block-sheet-'));
    t.after(()=>rmSync(resources,{recursive:true,force:true}));
    const pack = {kind:'mod',name:'Demo',namespaces:['demo'],resources};
    const save = (name,bytes) => {
        const root = join(resources,'assets/demo');
        mkdirSync(join(root,name,'..'),{recursive:true});
        writeFileSync(join(root,name),bytes);
    };
    const element = panel();
    element.faces.north.texture = '#front';
    save('models/block/relief.json',JSON.stringify({textures:{front:'#base',base:'demo:block/atlas'},elements:[element]}));
    assert.throws(()=>blockSheet(pack),/Missing assets\/demo\/textures/);
    save('textures/block/atlas.png',encodePNG(2,2,texture.data));
    save('models/item/ampoule.json',JSON.stringify({textures:{front:'demo:block/atlas'},elements:[element]}));
    save('models/item/relief.json',JSON.stringify({parent:'demo:block/relief'}));
    assert.deepEqual(blockSheet(pack,{includeItems:true}).manifest.map(m=>m.model),['demo:block/relief','demo:item/ampoule']);
    const {png,manifest} = blockSheet(pack);
    assert.equal(manifest[0].model,'demo:block/relief');
    assert.equal(decodePNG(png).width,232);
    assert.deepEqual(blockSheet(pack).png,png);
    save('textures/block/atlas.png',encodePNG(1,1,colors[3]));
    assert.notEqual(blockSheet(pack).manifest[0].snapshot,manifest[0].snapshot);
    assert.throws(()=>blockSheet(pack,{filter:'absent'}),/Select 1/);
});
