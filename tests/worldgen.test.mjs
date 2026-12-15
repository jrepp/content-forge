// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {uvCommand,uvPython} from '../scripts/python.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,cpSync,readFileSync,writeFileSync,mkdirSync,appendFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {AssetCatalog} from '../scripts/workspace/asset-catalog.mjs';
import {catalogOptions} from '../scripts/content-packs.mjs';
import {decodeStructure} from '../scripts/worldgen.mjs';
import {worldgenPanel,saveWorldgen,exportWorldgen} from '../scripts/workspace/worldgen.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {WorkspaceSessions} from '../scripts/workspace/sessions.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';
const person={name:'Fixture reviewer',role:'author'};
function fixture(t) {
    const root=mkdtempSync(join(tmpdir(),'forge-hut-'));
    const dir=join(root,'packs/seven-kettles');
    mkdirSync(dir,{recursive:true});
    for(const path of ['content-pack.json','src/main/resources','source','tools/huts.py','tools/stage-cabin.py','tools/blood_sites.py','tools/witch_habitats.py','tools/witch_biomes.py'])
        cpSync('packs/seven-kettles/'+path,join(dir,path),{recursive:true});
    const catalog=new AssetCatalog(catalogOptions({repoRoot:root},'seven_kettles'));
    t.after(()=>{catalog.close();rmSync(root,{recursive:true,force:true});});
    return {catalog,root,dir};
}
test('generated structures retain NBT measures, studio evidence, dependency grades and invalidation',t=>{
    const {catalog:c,root,dir}=fixture(t);
    assert.throws(()=>decodeStructure(Buffer.from([10,0,0,10])),/Truncated/);
    const list=c.query({kind:'structures',producer:'generated'});
    assert.equal(list.total,12);
    const hall=list.assets.find(r=>r.family==='witch_hall');
    assert.equal(hall.metrics.entities,28);
    assert.ok(c.query({kind:'structures',property:'width=23'}).assets.some(a=>a.family==='witch_hall'));
    const review=c.review(hall.target);
    assert.deepEqual(review.issues,[]);
    assert.equal(review.previews.filter(p=>p.sha256).length,2);
    const batch=c.exportBatch({kind:'structures',family:'witch_hall'},join(root,'out'));
    for(const preview of batch.entries[0].previews)
        assert.equal(readFileSync(join(root,'out',preview.path)).readUInt32BE(),0x89504e47);
    const input={target:hall.target,fingerprint:review.fingerprint,version:0,grade:'needs-work',note:'fixture'};
    assert.equal(c.grade(input,person).grading.version,1);
    assert.throws(()=>c.grade(input,person),/Grade changed/);
    appendFileSync(join(dir,'src/main/resources/assets/seven_kettles/models/block/marsh_deck.json'),' ');
    assert.equal(c.query({kind:'structures',family:'witch_hall'}).assets[0].grading.stale,true);
    assert.ok(c.review(hall.target).previous.some(p=>p.fingerprint===review.fingerprint));
    assert.ok(c.previous(hall.target,review.fingerprint,"exterior").length>0);
    assert.throws(()=>c.grade({...input,version:1},person),/Stale/);
});
test('pack settings persist with optimistic revisions, grade gating and deterministic datapack output',t=>{
    const {catalog:c,dir}=fixture(t);
    const base=worldgenPanel(c,'data/seven_kettles/worldgen/structure_set/witch_hut.json');
    assert.equal(base.templates.length,1);
    const v={...base.defaults,spacing:32,separation:12,passedOnly:true};
    assert.throws(()=>saveWorldgen(c,{...base,values:v},{role:'reviewer'}),/Author/);
    assert.throws(()=>saveWorldgen(c,{...base,values:{...v,separation:32}},person),/Separation/);
    const saved=saveWorldgen(c,{...base,values:v},person);
    assert.equal(saved.revision,1);
    assert.throws(()=>saveWorldgen(c,base,person),/Stale/);
    const build=()=>exportWorldgen(c,saved.target,1,saved.fingerprint);
    assert.throws(build,/eligible/);
    const t0=base.templates[0];
    c.grade({target:t0.path,fingerprint:t0.fingerprint,grade:'pass',version:0},person);
    const bytes=build();
    assert.deepEqual(bytes,build());
    const files=JSON.parse(execFileSync(uvCommand,[...uvPython,'-c','import sys,io,zipfile,json; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); print(json.dumps({p:json.loads(z.read(p)) if p.endswith(".json") else None for p in z.namelist()}))'],{input:bytes}));
    assert.equal(files[base.target].placement.spacing,32);
    assert.deepEqual(files[base.target].placement.exclusion_zone.other_set,'minecraft:swamp_huts');
    assert.deepEqual(files[base.poolPath].elements.map(r=>r.element.location),[t0.id]);
    assert.deepEqual(Object.keys(files).filter(p=>p.endsWith('.nbt')),[t0.path]);
    assert.equal(JSON.parse(readFileSync(join(dir,'src/main/resources',base.target))).placement.spacing,16);
    appendFileSync(join(dir,'tools/huts.py'),'\n');
    assert.equal(worldgenPanel(c,base.target).stale,true);
    assert.throws(build,/Stale/);
});
test('only signed-in local workspace users may grade, with author-only placement writes',async t=>{
    const {root}=fixture(t),store=new WorkspaceStore({repoRoot:root});
    const server=createWorkspaceServer(store,{authenticated:true});
    t.after(()=>{server.close();store.close();});
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    const pack='seven_kettles',url=origin+'/api/worldgen?pack='+pack;
    assert.equal((await fetch(url)).status,401);
    const sessions=new WorkspaceSessions(store);
    const {secret}=sessions.login(sessions.invite({role:'reviewer',name:'Fixture'}).token);
    const headers={origin,cookie:'forge_login='+secret,'content-type':'application/json'};
    const s=await fetch(url,{headers}).then(r=>r.json());
    const post=(route,body)=>fetch(origin+'/api/'+route,{headers,method:'POST',body:JSON.stringify({pack,...body})});
    assert.equal((await post('worldgen',s)).status,400);
    const row=s.templates[0];
    const res=await post('asset-grade',{target:row.path,fingerprint:row.fingerprint,version:0,grade:'reject',by:'forged'});
    assert.equal((await res.json()).grading.by,'Fixture');
    const preview=await fetch(origin+'/api/studio?'+new URLSearchParams({pack,target:row.path,view:'exterior',fingerprint:'stale'}),{headers});
    assert.equal(preview.status,400);
});
test('seven separate witch plans, their biome dependencies and weighted blood sites',t=>{
    const {catalog:c}=fixture(t);
    const root='data/seven_kettles/worldgen/';
    const inspect=name=>worldgenPanel(c,root+'structure_set/'+name+'.json');
    const court=inspect('blood_court');
    assert.equal(court.sets.length,8);
    assert.deepEqual(court.defaults.weights,[4,2,1]);
    assert.ok(exportWorldgen(c,court.target,0,court.fingerprint).length>1000);
    const homes=new Set();
    for(const target of court.sets.filter(x=>x!==court.target)){
        const s=worldgenPanel(c,target);
        assert.equal(s.templates.length,1);
        assert.deepEqual(s.templates[0].reviewActors,[s.templates[0].id.split('/').at(-1)]);
        homes.add(s.templates[0].id);
        const review=c.review(s.templates[0].path);
        assert.deepEqual(review.issues,[]);
        for(const p of review.previews)assert.ok(p.sha256,p.error);
    }
    assert.equal(homes.size,7);
    for(const [name,biome] of Object.entries({mother_midnight:'desecrated_swamp',housewalker:'lonely_mountain',bellweather:'goat_farm'})){
        const s=inspect(name+'_hut');
        assert.deepEqual(s.defaults.biomes,['seven_kettles:'+biome]);
        assert.ok(c.evidence(s.target).files.has(root+'biome/'+biome+'.json'));
    }
});

test('kit overlays pin grade revisions, preserve defaults and reject cyclic or ambiguous rules',async t=>{
    const {catalog,root}=fixture(t);
    const {placements,exportPlacements}=await import('../scripts/workspace/worldgen.mjs');
    const dir=join(root,'packs/lantern-road');
    for(const path of ['content-pack.json','src/main/resources','source','tools'])
        cpSync('packs/lantern-road/'+path,join(dir,path),{recursive:true});
    const road=new AssetCatalog(catalogOptions({repoRoot:root},'lantern_road'));
    t.after(()=>road.close());
    const scoped=id=>id==='lantern_road'?road:catalog;
    const {rows,errors}=placements([catalog,road]);
    assert.deepEqual(errors,[]);
    assert.equal(rows.length,11);
    const home=rows.find(x=>x.id==='lantern_road:brackenbank_home');
    assert.deepEqual(worldgenPanel(road,home.target).templates[0].reviewActors,
        ['wizard','pip','clover','bramble','fen','rue','moss','lark']);
    const hut=rows.find(x=>x.id==='seven_kettles:witch_hut');
    const selected={...home,avoid:hut.id,radius:5};
    const build=(...selection)=>exportPlacements(scoped,selection);
    assert.deepEqual(build(selected,hut),build(selected,hut));
    assert.throws(()=>build(selected),/Select the excluded/);
    assert.throws(()=>build(selected,{...hut,avoid:home.id,radius:3}),/Circular/);
    assert.throws(()=>build({...selected,radius:17},hut),/radius/);
    assert.throws(()=>build({...selected,grades:''},hut),/Grades changed/);
    assert.throws(()=>build({...selected,revision:1},hut),/Stale/);
    const next=saveWorldgen(road,{...home,values:{...home.values,salt:hut.values.salt}},person);
    assert.throws(()=>build({...selected,revision:next.revision},hut),/Repeated placement salt/);
    const model='assets/lantern_road/geo/wizard.geo.json';
    const view=road.review(model);
    assert.ok(view.previews[0].sha256);
    appendFileSync(join(dir,'source/entities/wizard/studio.png'),' ');
    assert.match(road.review(model).issues.join(),/hash mismatch/);
});

test('seed 771 linear spread contains all four Minecraft server locate results',async()=>{
    const {sample}=await import('../scripts/placement.mjs');
    for(const [x,z,spacing,separation,salt] of [[-37,-35,24,9,652411],[5,15,34,13,652413],[11,6,32,12,652412],[-123,117,16,8,712034]]){
        const {points}=sample([{id:'test',linear:true,values:{spacing,separation,salt}}],{seed:'771',x,z});
        assert.ok(points.some(p=>p.cx===x&&p.cz===z));
    }
    assert.throws(()=>sample([],{seed:'9223372036854775808',x:0,z:0}),/64-bit/);
});
