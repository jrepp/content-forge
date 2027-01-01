// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {repoRoot} from '../scripts/config.mjs';
import {atlasCompanions} from '../scripts/workspace/atlas-pbr.mjs';
import {decodePNG} from '../producers/raster/png.mjs';

test('mixed-material corner atlases reproduce the shipped LabPBR pixels',()=>{
    for (const id of ['lantern_road:croft','seven_kettles:garnet','seven_kettles:hearth','veilstone:strata']) {
        const [ns,key]=id.split(':');
        const dir=join(repoRoot,'packs',ns.replaceAll('_','-'),'src/main/resources/assets',ns,'textures/block');
        const image=suffix=>decodePNG(readFileSync(join(dir,key+suffix+'.png')));
        const base=image(''),maps=atlasCompanions(id,base);
        assert.deepEqual(decodePNG(maps.normalBytes),image('_n'));
        assert.deepEqual(decodePNG(maps.specularBytes),image('_s'));
        const channels=image('_s').data;
        assert.ok(channels.some((value,i)=>i%4===1&&value>=230));
        assert.ok(channels.some((value,i)=>i%4===1&&value<230));
    }
});

test('normal gradients do not cross material boundaries',()=>{
    const base={width:80,height:80,data:new Uint8Array(80*80*4).fill(255)};
    const normals=()=>decodePNG(atlasCompanions('lantern_road:croft',base).normalBytes).data;
    const before=normals();
    for(let y=0;y<16;y++)base.data.fill(0,(80*y+16)*4,(80*y+32)*4);
    const after=normals();
    for(let y=0;y<16;y++)assert.deepEqual(after.slice(y*320,y*320+64),before.slice(y*320,y*320+64));
    assert.equal(atlasCompanions('other:croft',base),null);
    assert.throws(()=>atlasCompanions('veilstone:strata',base),/dimensions/);
});

test('a controller repaint retains every molten pixel and leaves masonry dark', async () => {
    const {updateSourceImage} = await import('../producers/raster/source-images.mjs');
    const {createHash} = await import('node:crypto');
    const {buildModBlockPbr} = await import('../producers/raster/mod-block-pbr.mjs');
    const {loadConfig} = await import('../scripts/config.mjs');
    const root = join(repoRoot, 'packs/forge-smeltery/src/main/resources');
    const target = 'assets/forge_smeltery/textures/block/smeltery_controller_front.png';
    const original = readFileSync(join(root, target));
    const expected = readFileSync(join(root, target.replace('.png', '_s.png')));
    const {data} = decodePNG(expected);
    assert.equal(data.filter((v, i) => i % 4 === 3 && v !== 255).length, 24);
    const result = updateSourceImage({
        pack: 'forge_smeltery', target, inputBytes: original,
        config: loadConfig(), dryRun: true, mode: 'exact', pbr: 'labpbr'
    });
    const specular = result.companions.find(c => c.channel === 'specular');
    // PNG compression can differ between runtimes. Compare the shipped pixels,
    // then verify the painter used the same locally encoded map as shader sync.
    const {specularBytes} = buildModBlockPbr('forge_smeltery', 'smeltery_controller_front', decodePNG(original));
    assert.deepEqual(decodePNG(specularBytes).data, data);
    assert.equal(specular.sha256, createHash('sha256').update(specularBytes).digest('hex'));
});

test('grading reactor glass preserves the opacity of every pixel', async () => {
    const {splitStripFrames, joinStripFrames, applyPaintOps} = await import('../scripts/paint-agent.js');
    const glass = decodePNG(readFileSync(join(repoRoot,
        'packs/forge-reactors/src/main/resources/assets/forge_reactors/textures/block/reactor_glass.png')));
    const {project} = applyPaintOps(splitStripFrames(glass), [{op: 'grade', deltaL: 0.1}]);
    const graded = joinStripFrames(project);
    const opacity = data => Array.from(data).filter((_, i) => i % 4 === 3);
    assert.ok(opacity(glass.data).some(a => a > 0 && a < 255));
    assert.deepEqual(opacity(graded.data), opacity(glass.data));
    assert.ok(graded.data.some((value, index) => value !== glass.data[index]));
});

test('colour-only grades retain the indicator mask even below the emission threshold', async () => {
    const {createHash} = await import('node:crypto');
    const {updateSourceImage} = await import('../producers/raster/source-images.mjs');
    const {buildModBlockPbr} = await import('../producers/raster/mod-block-pbr.mjs');
    const {encodePNG} = await import('../producers/raster/png.mjs');
    const {loadConfig} = await import('../scripts/config.mjs');
    const pack = 'forge_machinery', stem = 'alloy_smelter_front';
    const target = 'assets/' + pack + '/textures/block/' + stem + '.png';
    const path = join(repoRoot, 'packs/forge-machinery/src/main/resources', target);
    const old = decodePNG(readFileSync(path.replace('.png', '_s.png')));
    const tile = decodePNG(readFileSync(path));
    for (let i = 0; i < tile.data.length; i += 4) tile.data.fill(18, i, i + 3);
    const inputBytes = encodePNG(tile.width, tile.height, tile.data);
    const expected = decodePNG(buildModBlockPbr(pack, stem, tile).specularBytes);
    const specularHash = preserveEmission => updateSourceImage({
        pack, target, inputBytes, preserveEmission, config: loadConfig(),
        mode: 'exact', pbr: 'labpbr', dryRun: true
    }).companions.find(c => c.channel === 'specular').sha256;
    for (let i = 3; i < expected.data.length; i += 4) expected.data[i] = old.data[i];
    const hash = createHash('sha256').update(encodePNG(tile.width, tile.height, expected.data)).digest('hex');
    assert.equal(specularHash(true), hash);
    assert.notEqual(specularHash(false), hash);
});
