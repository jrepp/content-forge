// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {discoverContentPacks,selectContentPack,catalogOptions,scanModAssets,contentRequests} from '../scripts/content-packs.mjs';
import {AssetCatalog} from '../scripts/workspace/asset-catalog.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';
import {encodePNG} from '../producers/raster/png.mjs';
const target='assets/minecraft/textures/block/shared.png';
function fixture(t) {
 const root=mkdtempSync(join(tmpdir(),'forge-packs-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const mod=join(root,'packs/grove');for(const p of ['db','out/assets/minecraft/textures/block','packs/grove/res/assets/minecraft/textures/block','packs/grove/source','packs/grove/requests'])mkdirSync(join(root,p),{recursive:true});
 const manifest={schema:1,id:'grove',kind:'mod',name:'Grove',namespaces:['grove'],resources:'res',sources:'source',requests:'requests',overrides:[target]};
 const save=()=>writeFileSync(join(mod,'content-pack.json'),JSON.stringify(manifest));save();
 const coreBytes=encodePNG(2,2,new Uint8Array(16).fill(255)),modBytes=encodePNG(2,2,new Uint8Array(16).fill(127));writeFileSync(join(root,'out',target),coreBytes);writeFileSync(join(mod,'res',target),modBytes);
 const db=new DatabaseSync(join(root,'db/asset-index.db'));db.exec('CREATE TABLE assets (target TEXT PRIMARY KEY,kind TEXT,status TEXT,category TEXT,name TEXT,family TEXT,producer TEXT,recipe TEXT)');db.prepare('INSERT INTO assets VALUES (?,?,?,?,?,?,?,?)').run(target,'textures','published','block','shared','wood','raster','planks');db.close();
 writeFileSync(join(mod,'requests/audio.json'),JSON.stringify({schema:1,pack:'grove',requests:[{id:'grove:warning',kind:'sound',status:'requested',fallback:'minecraft:block.bell.use'}]}));
 return {root,mod,manifest,save,config:{repoRoot:root},coreBytes,modBytes};
}
test('core and mod assets with identical targets keep separate grades batches and fingerprints',t=>{
 const f=fixture(t),core=new AssetCatalog(catalogOptions(f.config)),mod=new AssetCatalog(catalogOptions(f.config,'grove'));t.after(()=>{core.close();mod.close();});
 assert.deepEqual(discoverContentPacks(f.config).map(p=>p.id),['core','grove']);assert.equal(core.query().total,1);assert.equal(mod.query().total,1);assert.equal(mod.query().pack,'grove');
 assert.notEqual(core.evidence(target).fingerprint,mod.evidence(target).fingerprint);assert.deepEqual(mod.bytes(target),f.modBytes);
 const batch=core.exportBatch({},join(f.root,'core-batch'));const result={schema:1,batch:batch.id,by:'fixture',entries:[{target,grade:'pass',classification:'fixture',tags:[],note:'Fixture only'}]};core.importGrades(result);
 assert.equal(core.query().assets[0].grading.grade,'pass');assert.equal(mod.query().assets[0].grading,null);assert.throws(()=>mod.importGrades(result),/Unknown grading batch/);
 const modBatch=mod.exportBatch({},join(f.root,'mod-batch'));assert.equal(modBatch.pack,'grove');assert.equal(modBatch.entries[0].metadata.status,'development');
 assert.equal(contentRequests(selectContentPack(f.config,'grove')).length,1);assert.deepEqual(contentRequests(selectContentPack(f.config,'core')),[]);
});
test('ownership traversal unknown packs and symlinked roots reject before catalog use',t=>{
 const f=fixture(t);assert.throws(()=>selectContentPack(f.config,'missing'),/Unknown/);
 f.manifest.overrides=[];f.save();assert.throws(()=>scanModAssets(selectContentPack(f.config,'grove')),/Unowned namespace/);
 f.manifest.resources='../out';f.save();assert.throws(()=>discoverContentPacks(f.config),/Invalid relative target/);
 symlinkSync(join(f.root,'out'),join(f.mod,'escape'),'dir');f.manifest.resources='escape/not-yet-created';f.save();assert.throws(()=>discoverContentPacks(f.config),/escapes/);
});
test('workspace pack discovery images requests and grades use the selected owner',async t=>{
 const f=fixture(t),store=new WorkspaceStore({repoRoot:f.root}),server=createWorkspaceServer(store,{assetOutDir:join(f.root,'out')});t.after(()=>{server.close();store.close();});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 const packs=await fetch(base+'/api/content-packs').then(r=>r.json());assert.equal(packs.packs.length,2);
 const assets=await fetch(base+'/api/assets?pack=grove').then(r=>r.json());assert.equal(assets.pack,'grove');assert.equal(assets.assets[0].pack,'grove');
 const image=await fetch(base+'/api/asset-images?pack=grove&target='+encodeURIComponent(target));assert.deepEqual(Buffer.from(await image.arrayBuffer()),f.modBytes);
 assert.equal((await fetch(base+'/api/content-requests?pack=grove').then(r=>r.json())).requests[0].status,'requested');
 assert.equal((await fetch(base+'/api/assets?pack=missing')).status,400);
});

test('catalog automatically remeasures changed geometry and re-evaluates edited model limits',t=>{
 const f=fixture(t);f.manifest.namespaces=['minecraft'];f.manifest.modelBudget={model:{max_triangles:12}};f.save();
 const path=join(f.mod,'res/assets/minecraft/models');mkdirSync(path,{recursive:true});const file=join(path,'dense.json');const cube={from:[0,0,0],to:[1,1,1],faces:Object.fromEntries(['east','west','north','south','up','down'].map(f=>[f,{texture:'#all'}]))};writeFileSync(file,JSON.stringify({elements:[cube]}));
 const catalog=new AssetCatalog(catalogOptions(f.config,'grove'));t.after(()=>catalog.close());let row=catalog.query({kind:'models'}).assets[0];assert.equal(row.metrics.triangles,12);assert.equal(row.budget.status,'within');
 writeFileSync(file,JSON.stringify({elements:[cube,cube]}));row=catalog.query({kind:'models'}).assets[0];assert.equal(row.metrics.triangles,24);assert.equal(row.budget.status,'over-budget');
 f.manifest.modelBudget.model.max_triangles=36;f.save();row=catalog.query({kind:'models'}).assets[0];assert.equal(row.budget.status,'within');assert.equal(row.budget.checks[0].remaining,12);
});

test('thumbnail reads inherited core models and textures without changing catalog evidence',t=>{
 const f=fixture(t),base='assets/minecraft/models/block',block='assets/grove/models/block',child=block+'/crate.json';
 mkdirSync(join(f.root,'out',base),{recursive:true});
 mkdirSync(join(f.mod,'res',block),{recursive:true});
 const coreTexture='assets/minecraft/textures/block/back.png';
 writeFileSync(join(f.root,'out',coreTexture),f.coreBytes);
 writeFileSync(join(f.root,'out',base,'shell.json'),JSON.stringify({textures:{back:'minecraft:block/back'}}));
 writeFileSync(join(f.mod,'res',child),JSON.stringify({parent:'minecraft:block/shell',textures:{front:'minecraft:block/shared'}}));
 const core=new AssetCatalog(catalogOptions(f.config)),mod=new AssetCatalog(catalogOptions(f.config,'grove'));
 t.after(()=>{core.close();mod.close();});
 const owner=ns=>ns==='minecraft'?core:null;
 const local=mod.evidence(child),preview=mod.thumbnail(child,owner);
 assert.ok(!local.files.has(coreTexture)); // pack-local evidence never inherits runtime-host assets
 assert.equal(preview.issues.length,0);
 assert.deepEqual(preview.files.get(coreTexture),f.coreBytes);
 assert.deepEqual(preview.files.get(target),f.modBytes);
 writeFileSync(join(f.root,'out',coreTexture),f.modBytes);
 assert.notEqual(mod.thumbnail(child,owner).fingerprint,preview.fingerprint);
 assert.equal(mod.evidence(child).fingerprint,local.fingerprint);
 assert.throws(()=>mod.thumbnail(coreTexture,owner));
});
