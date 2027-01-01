// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {encodePNG} from '../producers/raster/png.mjs';
import {buildSpecialItems} from '../producers/model/special-items.mjs';
import {resolveCohort} from '../scripts/review/resolve.mjs';
import {auditPack} from '../scripts/audit.mjs';
import {sha256} from '../scripts/asset-files.mjs';

const SPECIAL_21=[
    'bow','bundle','clock','compass','crossbow','filled_map','firework_star','fishing_rod',
    'leather_boots','leather_chestplate','leather_helmet','leather_horse_armor','leather_leggings',
    'lingering_potion','potion','recovery_compass','shield','splash_potion','spyglass','tipped_arrow','trident'
];

test('special-items producer authors stateful overrides, tint layers, and 3D equipment models with clean audit & 3D resolution',t=>{
    const root=mkdtempSync(join(tmpdir(),'forge-special-items-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    const outDir=join(root,'out');
    mkdirSync(join(outDir,'assets/minecraft/textures/item'),{recursive:true});
    const basePng=encodePNG(16,16,new Uint8Array(16*16*4).fill(180));
    const producers={};
    for(const baseTex of [
        'bow','bundle','clock','compass','crossbow','filled_map','firework_star','fishing_rod',
        'leather_boots','leather_chestplate','leather_helmet','leather_leggings',
        'lingering_potion','potion','recovery_compass','shield','splash_potion','spyglass','trident'
    ]){
        const target=`assets/minecraft/textures/item/${baseTex}.png`;
        writeFileSync(join(outDir,target),basePng);
        producers[target]={producer:'raster',recipe:'seed'};
    }
    writeFileSync(join(outDir,'.producers.json'),JSON.stringify(producers)+'\n');

    const report=buildSpecialItems({outDir});
    assert.ok(report.created>=90);

    const trident=JSON.parse(readFileSync(join(outDir,'assets/minecraft/models/item/trident.json'),'utf8'));
    const [shaft,leftGuard,rightGuard,head]=trident.elements;
    assert.deepEqual(shaft.from,[7.25,1,7.25]);
    assert.deepEqual(shaft.to,[8.75,12,8.75]);
    assert.deepEqual([leftGuard.from,leftGuard.to],[[5,11,7.25],[7.25,12.5,8.75]]);
    assert.deepEqual([rightGuard.from,rightGuard.to],[[8.75,11,7.25],[11,12.5,8.75]]);
    assert.deepEqual(head.from,[7.25,12.5,7.25]);
    assert.equal(leftGuard.faces.east,undefined);
    assert.equal(rightGuard.faces.west,undefined);
    assert.deepEqual(leftGuard.faces.north.uv,[8.75,3,11,5]);
    assert.deepEqual(rightGuard.faces.north.uv,[5,3,7.25,5]);

    // Seal minimal provenance so auditPack checks every target + lineage
    const finalProducers=JSON.parse(readFileSync(join(outDir,'.producers.json'),'utf8'));
    const targets=Object.entries(finalProducers).sort((a,b)=>a[0].localeCompare(b[0])).map(([target,meta])=>({
        target,
        producer:meta.producer,
        recipe:meta.recipe,
        sha256:sha256(readFileSync(join(outDir,target)))
    }));
    writeFileSync(join(outDir,'provenance.json'),JSON.stringify({schema:1,producer:'content-forge',targets},null,2)+'\n');

    const audit=auditPack(outDir);
    assert.deepEqual(audit.issues,[]);

    // Resolve all 21 special items in 3D cohort engine (two batches of <=12)
    for(const slice of [SPECIAL_21.slice(0,12),SPECIAL_21.slice(12)]){
        const resolved=resolveCohort({
            schema:1,
            id:'special-items-check',
            entries:slice.map(name=>({id:`minecraft:${name}`,kind:'item'}))
        },[outDir]);
        for(const entry of resolved.entries){
            assert.deepEqual(entry.issues,[],entry.id);
            assert.ok(entry.views.length>=1,entry.id);
        }
    }
});
