// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {AssetCatalog} from '../scripts/workspace/asset-catalog.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';
import {encodePNG} from '../producers/raster/png.mjs';

const texture = 'assets/minecraft/textures/block/oak_planks.png';
const model = 'assets/minecraft/models/block/oak_planks.json';
function fixture(t) {
    const root = mkdtempSync(join(tmpdir(), 'forge-catalog-'));
    mkdirSync(join(root, 'db')); mkdirSync(join(root, 'out/assets/minecraft/textures/block'), {recursive:true});
    mkdirSync(join(root, 'out/assets/minecraft/models/block'), {recursive:true});
    const db = new DatabaseSync(join(root,'db/asset-index.db'));
    db.exec('CREATE TABLE assets (target TEXT PRIMARY KEY, kind TEXT, status TEXT, category TEXT, name TEXT, family TEXT, producer TEXT, recipe TEXT)');
    const insert = db.prepare('INSERT INTO assets VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    insert.run(texture, 'textures', 'published', 'block', 'block/oak_planks', 'wood', 'raster', 'planks');
    insert.run(model, 'models', 'published', 'block', 'block/oak_planks', 'wood', 'model', 'cube');
    db.close();
    writeFileSync(join(root,'out',texture), encodePNG(2, 2, new Uint8Array(16).fill(255)));
    writeFileSync(join(root,'out',model), JSON.stringify({textures:{all:'minecraft:block/oak_planks'}}));
    writeFileSync(join(root,'db/design-properties.json'), JSON.stringify({schema:1,assets:{'block:minecraft:oak_planks':{properties:{material:'Oak wood',palette:'warm'}}}}));
    let catalog = new AssetCatalog({repoRoot:root});
    t.after(() => { catalog.close(); rmSync(root,{recursive:true, force:true}); });
    return {root, get catalog() {return catalog;}, reopen() {catalog.close(); catalog = new AssetCatalog({repoRoot:root});}, output: name => join(root,name)};
}
function grades(manifest) {return {schema:1,batch:manifest.id,by:'Batch reviewer',entries:manifest.entries.map(e => ({target:e.target,grade:'pass',classification:'wood',tags:['warm','building'],note:'Fixture grade only'}))};}

test('shared catalog filters compose, paginate, expose facets and reject malformed input', t => {
    const f = fixture(t);
    assert.equal(f.catalog.query().total,2);
    assert.equal(f.catalog.query({tag:['wood','published'], property:['material=oak','palette=warm']}).total,2);
    assert.equal(f.catalog.query({q:'oak warm',kind:'textures',family:'wood',status:'published'}).total,1);
    assert.equal(f.catalog.query({q:"' OR 1=1 --"}).total,0);
    assert.equal(f.catalog.query({tag:['wood','absent']}).total,0);
    const page = f.catalog.query({limit:1,offset:1});
    assert.equal(page.total,2); assert.equal(page.assets[0].target,texture);
    assert.ok(page.facets.tag.some(t => t.value === 'wood' && t.count === 2));
    assert.deepEqual(page.facets.property.map(p=>p.value),['material','palette']);
    for (const input of [{limit:'NaN'},{limit:1001},{offset:-1},{property:'broken'},{oops:'x'}]) assert.throws(()=>f.catalog.query(input));
});

test('batch captures exact images and model dependencies; grades survive reopen and classify the live catalog', t => {
    const f = fixture(t), output = f.output('batch');
    const manifest = f.catalog.exportBatch({},output), result = grades(manifest);
    const entry = manifest.entries.find(e=>e.target===model);
    assert.equal(entry.dependencies.length,2);
    assert.equal(entry.metadata.recipe,'cube');
    assert.equal(entry.images[0].kind,'texture-source');
    assert.deepEqual(readFileSync(join(output,entry.images[0].path)),readFileSync(join(f.root,'out',texture)));
    assert.match(readFileSync(join(output,'sheet.html'),'utf8'),/not consumer captures/);
    assert.equal(f.catalog.importGrades(result,{dryRun:true}).validated,2);
    assert.equal(f.catalog.query({grade:'ungraded'}).total,2);
    assert.equal(f.catalog.importGrades(result).imported,2);
    f.reopen();
    assert.equal(f.catalog.query({tag:['building'],grade:'pass'}).total,2);
    assert.equal(f.catalog.query({grade:'ungraded'}).total,0);
    assert.equal(f.catalog.query({classification:'wood',q:'building'}).total,2);
    assert.equal(f.catalog.query().assets[0].grading.classification,'wood');
    assert.equal(f.catalog.importGrades(result).repeated,true);
    assert.throws(()=>f.catalog.importGrades({...result,by:'Someone else'}),/different grades/);
    assert.equal(f.catalog.db.prepare('SELECT count(*) n FROM catalog_grade_history').get().n,2);
    writeFileSync(join(f.root,'out',texture), encodePNG(3, 3, new Uint8Array(36).fill(255)));
    assert.equal(f.catalog.query().assets[0].grading.stale,true);
    assert.throws(()=>f.catalog.exportBatch({},output),/already exists/);
});

test('invalid later rows roll back earlier writes; stale bytes, properties, and competing grades are rejected', t => {
    const f = fixture(t), manifest = f.catalog.exportBatch({},f.output('batch')), result = grades(manifest);
    result.entries[1].grade='approved';
    assert.throws(()=>f.catalog.importGrades(result),/Grade must/);
    assert.equal(f.catalog.query({grade:'ungraded'}).total,2);
    result.entries[1].grade='pass';
    const original = readFileSync(join(f.root,'out',texture));
    writeFileSync(join(f.root,'out',texture),Buffer.concat([original,Buffer.from('changed')]));
    assert.throws(()=>f.catalog.importGrades(result),/Stale batch/);
    writeFileSync(join(f.root,'out',texture),original);
    const path = join(f.root,'db/design-properties.json'), design=readFileSync(path);
    writeFileSync(path,JSON.stringify({assets:{'block:minecraft:oak_planks':{properties:{material:'Birch'}}}}));
    assert.throws(()=>f.catalog.importGrades(result),/Stale batch/);
    writeFileSync(path,design);
    const competing=f.catalog.exportBatch({},f.output('competing'));
    f.catalog.importGrades(grades(competing));
    assert.throws(()=>f.catalog.importGrades(result),/Grade changed/);
});

test('missing dependencies and symlinks outside the output root are explicit incomplete evidence', t => {
    const f = fixture(t);
    rmSync(join(f.root,'out',texture));
    symlinkSync(join(f.root,'db/design-properties.json'),join(f.root,'out',texture));
    assert.throws(()=>f.catalog.bytes(texture),/escapes/);
    assert.throws(()=>f.catalog.bytes('../db/design-properties.json'),/Invalid relative/);
    const manifest=f.catalog.exportBatch({kind:'models'},f.output('batch'));
    assert.ok(manifest.entries[0].issues.length);
    assert.throws(()=>f.catalog.importGrades(grades(manifest)),/incomplete evidence/);
});

test('HTTP asset queries and source thumbnails use the workspace origin and auth boundary', async t => {
    const f = fixture(t), store = new WorkspaceStore({repoRoot:f.root});
    // Server accepts explicit output configuration for isolated service fixtures.
    const server = createWorkspaceServer(store,{assetOutDir:join(f.root,'out')});
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(async()=>{await new Promise(resolve=>server.close(resolve));store.close();});
    const base=`http://127.0.0.1:${server.address().port}`;
    const result=await fetch(base+'/api/assets?kind=models&tag=wood&property=material%3Doak').then(r=>r.json());
    assert.equal(result.total,1);
    const response=await fetch(base+'/api/asset-thumbnail?target='+encodeURIComponent(model));
    assert.equal(response.status,200); assert.match(response.headers.get('content-type'),/image\/png/);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),readFileSync(join(f.root,'out',texture)));
    assert.equal((await fetch(base+'/api/assets?limit=1001')).status,400);
    const authenticated=createWorkspaceServer(store,{authenticated:true});
    await new Promise(resolve=>authenticated.listen(0,'127.0.0.1',resolve));
    t.after(()=>new Promise(resolve=>authenticated.close(resolve)));
    assert.equal((await fetch(`http://127.0.0.1:${authenticated.address().port}/api/assets`)).status,401);
});
