// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {validateConstructionCatalog,enumerateStates,planConstruction,inspectConstruction,topologicalConstructionOrder,selectedModels} from '../producers/model/construction-plan.mjs';
import {compileConstruction} from '../producers/model/construction-compiler.mjs';
import {createConstructionPlan,buildConstructionCandidate} from '../scripts/construction.mjs';
import {auditPack} from '../scripts/audit.mjs';

const catalog=JSON.parse(readFileSync('recipes/construction.json'));
const target=(name,kind='blockstates')=>`assets/minecraft/${kind}/${name}.json`;
function fixture(t) {
    const root=mkdtempSync(join(tmpdir(),'forge-construction-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
    const write=(name,value)=>{const p=join(root,name);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,typeof value==='string'?value:JSON.stringify(value));return p;};
    const cube={textures:{all:'minecraft:block/oak_planks'},elements:[{from:[0,0,0],to:[16,16,16],faces:Object.fromEntries(['up','down','north','south','east','west'].map(d=>[d,{texture:'#all'}]))}]};
    write('consumer/'+target('oak_slab'),{variants:{'':{model:'minecraft:block/oak_slab'}}});write('consumer/'+target('oak_slab','models/block'),cube);
    const queuePath=write('queue.json',{fingerprint:'fixture-demand',entries:[
        {target:target('oak_slab','models/item'),disposition:'generate'},
        {target:target('spruce_slab'),disposition:'generate'},
        {target:target('spruce_slab','models/item'),disposition:'generate'},
    ]});
    return {root,write,queuePath,pack:join(root,'consumer')};
}

test('properties separate geometry, material, fluid ownership and unknown producers',()=>{
    validateConstructionCatalog(catalog);
    assert.equal(enumerateStates(catalog.families.stairs).length,80);
    assert.equal(enumerateStates(catalog.families.slab).length,6);
    const bad=structuredClone(catalog);bad.families.slab.visualProperties.waterlogged=['false'];
    assert.throws(()=>validateConstructionCatalog(bad),/two owners/);
    const q={fingerprint:'demand',entries:['oak_stairs','spruce_stairs','oak_trapdoor','oak_door','birch_stairs','oak_log'].map(n=>({target:target(n),disposition:'generate'})).concat([{target:target('modded_curve'),disposition:'generate'}])};
    const partial=structuredClone(catalog);delete partial.materials.birch;partial.families.door.implemented=false;
    const p=planConstruction({queue:q,catalog:partial});
    assert.equal(p.jobs.find(j=>j.name==='oak_trapdoor').status,'ready');
    assert.equal(p.jobs.find(j=>j.name==='oak_door').status,'blocked');
    assert.match(p.jobs.find(j=>j.name==='birch_stairs').blocked.join(' '),/material profile/);
    assert.equal(p.nodes.filter(n=>n.id==='geometry:stairs').length,1);
    assert.equal(p.nodes.filter(n=>n.id==='states:stairs').length,1);
    assert.equal(p.nodes.find(n=>n.id==='material:oak').ready,true);
    assert.equal(p.nodes.find(n=>n.id==='material:oak:bark-endgrain').ready,true);
    assert.deepEqual(p.unclassified,[target('modded_curve')]);
    const index=new Map(p.order.map((id,i)=>[id,i]));
    for(const n of p.nodes)for(const d of n.dependsOn)assert.ok(index.get(d)<index.get(n.id));
    assert.throws(()=>topologicalConstructionOrder([{id:'a',dependsOn:['b']},{id:'b',dependsOn:['a']}]),/cycle/);
    assert.throws(()=>topologicalConstructionOrder([{id:'a',dependsOn:['missing']}]),/Unknown dependency/);
});

test('file coverage does not hide a full-cube slab property defect',t=>{
    const f=fixture(t),p=createConstructionPlan({queuePath:f.queuePath,catalogPath:resolve('recipes/construction.json'),pack:f.pack});
    const oak=p.jobs.find(j=>j.name==='oak_slab'),spruce=p.jobs.find(j=>j.name==='spruce_slab');
    assert.equal(oak.inspection.status,'property-defect');assert.equal(oak.inspection.issues[0].code,'wrong-solid-occupancy');
    assert.equal(oak.action,'instantiate-family');assert.equal(spruce.inspection.status,'absent');
    assert.ok(oak.priority>spruce.priority);
});

test('a verified consumer block model is reused for an item instead of regenerating it',t=>{
    const f=fixture(t);f.write('consumer/'+target('oak_planks'),{variants:{'':{model:'minecraft:block/oak_slab'}}});
    const queue={fingerprint:'demand',entries:[{target:target('oak_planks','models/item'),disposition:'generate'}]};
    const p=planConstruction({queue,catalog,pack:f.pack});assert.equal(p.jobs[0].action,'reuse-consumer-block-model');
    assert.equal(p.nodes.filter(n=>n.kind==='material').length,0);assert.equal(p.nodes.filter(n=>n.kind==='geometry').length,0);
    const feedback={entries:[{id:'pending-review',state:'candidate',targets:[{target:target('oak_planks')}]}]};
    const r=planConstruction({queue:{fingerprint:'demand',entries:[]},catalog,pack:f.pack,feedback});
    assert.equal(r.jobs[0].status,'awaiting-review');assert.equal(r.jobs[0].action,'consumer-review');
});

test('two wood slabs share three canonical solids and cover all six property states',t=>{
    const f=fixture(t),p=createConstructionPlan({queuePath:f.queuePath,catalogPath:resolve('recipes/construction.json'),pack:f.pack});
    const result=compileConstruction(p.jobs,catalog);assert.deepEqual(result.uniqueGeometry,['cube','slab_bottom','slab_top']);
    assert.deepEqual(result.materials,['oak','spruce']);
    for(const [path,value] of result.files)f.write('compiled/'+path,value);
    for(const job of p.jobs) {
        const inspection=inspectConstruction(join(f.root,'compiled'),job,catalog.families.slab);
        assert.equal(inspection.status,'structural-candidate');assert.equal(inspection.statesChecked,6);
        const state=result.files.get(target(job.name));
        for(const props of enumerateStates(catalog.families.slab))assert.equal(selectedModels(state,props).length,1);
        const lower=result.files.get(target(job.name,'models/block'));
        assert.equal(lower.parent,'content_forge:block/construction/slab_bottom');
        assert.equal(lower.textures.all,`minecraft:block/${job.wood}_planks`);
    }
    assert.throws(()=>compileConstruction([{...p.jobs[0],status:'blocked'}],catalog),/unready/);
});

test('construction cache reuses material work, pins source inputs and rejects stale or changed artifacts',async t=>{
    const f=fixture(t),plan=createConstructionPlan({queuePath:f.queuePath,catalogPath:resolve('recipes/construction.json'),pack:f.pack});
    const request={plan,catalog,family:'slab',limit:2,outputRoot:join(f.root,'candidates'),cacheRoot:join(f.root,'materials')};
    const a=await buildConstructionCandidate(request),b=await buildConstructionCandidate(request);
    assert.equal(a.generatedMaterials,2);assert.equal(a.reusedMaterials,0);
    assert.equal(b.generatedMaterials,0);assert.equal(b.reusedMaterials,2);
    assert.equal(a.fingerprint,b.fingerprint);assert.equal(a.output,b.output);
    const guidance=structuredClone(catalog);guidance.materials.oak.palette+=' Review darker shade separately.';
    const guidancePath=f.write('guidance-catalog.json',guidance),guidancePlan=createConstructionPlan({queuePath:f.queuePath,catalogPath:guidancePath,pack:f.pack});
    const guided=await buildConstructionCandidate({...request,plan:guidancePlan,catalog:guidance});
    assert.equal(guided.generatedMaterials,0);assert.equal(guided.reusedMaterials,2);
    const invalidPalette=structuredClone(catalog);invalidPalette.materials.oak.paletteRgb[0]++;
    const palettePath=f.write('palette-catalog.json',invalidPalette),palettePlan=createConstructionPlan({queuePath:f.queuePath,catalogPath:palettePath,pack:f.pack});
    await assert.rejects(buildConstructionCandidate({...request,plan:palettePlan,catalog:invalidPalette}),/Declared palette does not match/);
    assert.deepEqual(auditPack(a.output).issues,[]);
    const provenance=JSON.parse(readFileSync(join(a.output,'provenance.json')));
    assert.equal(provenance.status,'candidate');assert.equal(provenance.uniqueGeometry.length,3);
    assert.ok(readFileSync(join(a.output,'source-inputs/producers/model/construction-compiler.mjs')).length>100);
    const extra=join(a.output,'assets/minecraft/models/block/unexpected.json');writeFileSync(extra,'{}');
    await assert.rejects(buildConstructionCandidate(request),/inventory changed/);rmSync(extra);
    const material=Object.values(provenance.materialInputs)[0],cached=join(request.cacheRoot,material.key,'assets/minecraft/textures/block/'+material.identity.profile.texture+'.png');
    const original=readFileSync(cached);writeFileSync(cached,'changed');await assert.rejects(buildConstructionCandidate(request),/cache bytes changed/);writeFileSync(cached,original);
    f.write('queue.json',{fingerprint:'new-demand',entries:[]});await assert.rejects(buildConstructionCandidate(request),/changed; re-plan/);
});

test('handoff composition preserves priority, inserts once, and rejects unrelated asset changes',async t=>{
    const {constructionSources,compareConstructionComposition}=await import('../scripts/construction-compose.mjs');
    const f=fixture(t),sources=constructionSources({sources:[
        {type:'directory',label:'base',path:'/base'},
        {type:'directory',label:'loose-content',path:'/one'},
        {type:'directory',label:'loose-content',path:'/two'},
        {type:'archive',label:'authored',path:'/authored.zip'},
    ]},'/candidate');
    assert.deepEqual(sources.map(s=>s.path),['/base','/one','/two','/candidate','/authored.zip']);
    assert.throws(()=>constructionSources({sources:[{type:'directory',label:'base',path:'/base'}]},'/candidate'),/no loose-content/);
    assert.throws(()=>constructionSources({sources:[{type:'executable',label:'loose-content',path:'/base'}]},'/candidate'),/Unsupported/);
    const {createHash}=await import('node:crypto'),hash=x=>createHash('sha256').update(x).digest('hex');
    f.write('before/assets/minecraft/a.json','old');f.write('after/assets/minecraft/a.json','new');
    const comparison=compareConstructionComposition(join(f.root,'before'),join(f.root,'after'),[{target:'assets/minecraft/a.json',sha256:hash('new')}]);
    assert.equal(comparison.unrelatedChanges,0);assert.equal(comparison.targets[0].candidateWins,true);
    f.write('after/assets/minecraft/other.json','unexpected');
    assert.throws(()=>compareConstructionComposition(join(f.root,'before'),join(f.root,'after'),[{target:'assets/minecraft/a.json',sha256:hash('new')}]),/outside the candidate/);
});

test('construction planning retains design revisions without inventing their interpretation',()=>{
    const record={version:3,properties:{guidance:'Review the wet edge'}};
    const p=planConstruction({catalog,queue:{fingerprint:'demand',entries:[{target:target('oak_slab'),disposition:'generate'}]},design:{assets:{'block:minecraft:oak_slab':record}}});
    assert.deepEqual(p.jobs[0].designGuidance,record);
    assert.deepEqual(p.jobs[0].properties.nonVisual,{waterlogged:['false','true']});
});

test('related block items reuse the material dependency without additional geometry or raster work',async t=>{
    const f=fixture(t);f.write('consumer/'+target('oak_planks'),{variants:{'':{model:'minecraft:block/oak_slab'}}});
    const q=JSON.parse(readFileSync(f.queuePath));q.entries.push({target:target('oak_planks','models/item'),disposition:'generate'});f.write('queue.json',q);
    const plan=createConstructionPlan({queuePath:f.queuePath,catalogPath:resolve('recipes/construction.json'),pack:f.pack});
    const request={plan,catalog,family:'slab',outputRoot:join(f.root,'candidates'),cacheRoot:join(f.root,'materials')};
    const base=await buildConstructionCandidate(request),derived=await buildConstructionCandidate({...request,includeRelatedItems:true});
    assert.equal(derived.derivedItems,1);assert.equal(derived.generatedMaterials,0);assert.equal(derived.reusedMaterials,2);
    assert.equal(derived.uniqueGeometry,base.uniqueGeometry);assert.equal(derived.materialProfiles,base.materialProfiles);
    assert.deepEqual(JSON.parse(readFileSync(join(derived.output,target('oak_planks','models/item')))),{parent:'minecraft:block/oak_planks'});
    assert.deepEqual(auditPack(derived.output).issues,[]);
    await assert.rejects(buildConstructionCandidate({...request,members:['oak_trapdoor']}),/not a ready demanded asset/);
});

test('execution status validates the staged candidate and does not regenerate or approve it',async t=>{
    const {constructionStatus}=await import('../scripts/construction.mjs');
    const f=fixture(t),plan=createConstructionPlan({queuePath:f.queuePath,catalogPath:resolve('recipes/construction.json'),pack:f.pack});
    const built=await buildConstructionCandidate({plan,catalog,family:'slab',outputRoot:join(f.root,'candidates'),cacheRoot:join(f.root,'materials')});
    const view=constructionStatus(plan,built);assert.equal(view.counts.stagedAwaitingReview,2);assert.equal(view.counts.ready,0);
    assert.ok(view.jobs.every(j=>j.status==='staged-awaiting-review'));assert.ok(plan.jobs.every(j=>j.status==='ready'));
    assert.throws(()=>constructionStatus({...plan,queueFingerprint:'new'},built),/different construction inputs/);
    const asset=JSON.parse(readFileSync(join(built.output,'provenance.json'))).targets[0].target;
    writeFileSync(join(built.output,asset),'changed');assert.throws(()=>constructionStatus(plan,built),/bytes\/references changed/);
});

test('fences compose all connections, ignore waterlogging and use a dedicated H-shaped item',t=>{
    const f=fixture(t),jobs=['oak','spruce'].map(wood=>({id:`minecraft:${wood}_fence`,name:`${wood}_fence`,wood,family:'fence',status:'ready',action:'instantiate-family'}));
    const result=compileConstruction(jobs,catalog);
    assert.deepEqual(result.uniqueGeometry,['fence_inventory','fence_north_rails','fence_post']);
    for(const [path,data] of result.files)f.write('fence/'+path,data);
    for(const job of jobs){
        const inspection=inspectConstruction(join(f.root,'fence'),job,catalog.families.fence);
        assert.equal(inspection.status,'structural-candidate',JSON.stringify(inspection.issues));assert.equal(inspection.statesChecked,32);
        assert.equal(result.files.get(target(job.name,'models/item')).parent,`minecraft:block/${job.name}_inventory`);
    }
    const inventory=result.files.get('assets/content_forge/models/block/construction/fence_inventory.json');
    const solid=(x,y,z)=>inventory.elements.some(e=>e.from.every((v,i)=>[x,y,z][i]>v&&[x,y,z][i]<e.to[i]));
    assert.equal(solid(4,2,8),true);assert.equal(solid(12,14,8),true);
    assert.equal(solid(8,7,8),true);assert.equal(solid(8,13,8),true);
    assert.equal(solid(8,2,8),false);assert.equal(solid(8,10,8),false);assert.equal(solid(8,7,4),false);
    // A missing connection and wrong rail height must fail the independent volume contract.
    const state=result.files.get(target('oak_fence'));state.multipart.pop();f.write('fence/'+target('oak_fence'),state);
    assert.equal(inspectConstruction(join(f.root,'fence'),jobs[0],catalog.families.fence).status,'property-defect');
    f.write('fence/'+target('oak_fence'),compileConstruction(jobs,catalog).files.get(target('oak_fence')));
    const rails=result.files.get('assets/content_forge/models/block/construction/fence_north_rails.json');rails.elements[0].to[1]=10;
    f.write('fence/assets/content_forge/models/block/construction/fence_north_rails.json',rails);
    assert.ok(inspectConstruction(join(f.root,'fence'),jobs[0],catalog.families.fence).issues.some(i=>i.code==='wrong-solid-occupancy'));
});

test('columns share one model and orient cut faces across all axes; broken bindings fail',t=>{
    const f=fixture(t),jobs=['oak','acacia'].map(wood=>({id:`minecraft:${wood}_log`,name:`${wood}_log`,wood,family:'log',status:'ready',action:'instantiate-family'}));
    const result=compileConstruction(jobs,catalog);
    assert.deepEqual(result.uniqueGeometry,['axis_column']);assert.equal(result.materialRequests.length,4);
    for(const [path,value] of result.files)f.write('logs/'+path,value);
    for(const job of jobs){const i=inspectConstruction(join(f.root,'logs'),job,catalog.families.log);assert.equal(i.status,'structural-candidate',JSON.stringify(i.issues));assert.equal(i.statesChecked,3);}
    const block=result.files.get(target('oak_log','models/block'));block.textures.end_grain='minecraft:block/oak_planks';f.write('logs/'+target('oak_log','models/block'),block);
    assert.equal(inspectConstruction(join(f.root,'logs'),jobs[0],catalog.families.log).issues[0].code,'wrong-column-face-material');
    block.textures.end_grain='minecraft:block/oak_log_top';f.write('logs/'+target('oak_log','models/block'),block);
    const state=result.files.get(target('oak_log'));state.variants['axis=x']={model:'minecraft:block/oak_log'};f.write('logs/'+target('oak_log'),state);
    assert.equal(inspectConstruction(join(f.root,'logs'),jobs[0],catalog.families.log).issues[0].code,'wrong-column-face-material');
    const missing=structuredClone(catalog);delete missing.materialRoles['bark-endgrain'].oak.slots.end_grain;
    assert.throws(()=>validateConstructionCatalog(missing),/Incomplete role slot/);
    const unavailable=structuredClone(catalog);delete unavailable.materialRoles['bark-endgrain'].acacia;
    assert.throws(()=>compileConstruction(jobs,unavailable),/Missing compatible material role/);
});

test('multi-slot log material caches retain distinct bark/end grain and reproduce byte-identically',async t=>{
    const f=fixture(t);f.write('queue.json',{fingerprint:'log-demand',entries:['oak_log','acacia_log'].map(name=>({target:target(name),disposition:'generate'}))});
    const plan=createConstructionPlan({queuePath:f.queuePath,catalogPath:resolve('recipes/construction.json'),pack:f.pack});
    const args={plan,catalog,family:'log',outputRoot:join(f.root,'candidates'),cacheRoot:join(f.root,'materials')};
    const first=await buildConstructionCandidate(args),second=await buildConstructionCandidate(args);
    assert.equal(first.generatedMaterials,4);assert.equal(second.reusedMaterials,4);assert.equal(second.generatedMaterials,0);assert.equal(first.fingerprint,second.fingerprint);
    assert.equal(first.uniqueGeometry,1);assert.equal(first.materialProfiles,4);assert.deepEqual(auditPack(first.output).issues,[]);
    const p=JSON.parse(readFileSync(join(first.output,'provenance.json')));
    const materials=Object.values(p.materialInputs);assert.deepEqual(new Set(materials.map(m=>m.identity.profile.recipe)),new Set(['wood','log_top']));
    for(const wood of ['oak','acacia'])assert.notEqual(materials.find(m=>m.identity.profile.texture===wood+'_log').key,materials.find(m=>m.identity.profile.texture===wood+'_log_top').key);
});

test('geometry repair is explicit, bounded to member state/model pairs and preserves all textures',async t=>{
    const {constructionGeometryRepair}=await import('../scripts/construction-compose.mjs');
    const {sha256}=await import('../scripts/asset-files.mjs');
    const f=fixture(t),targets=[];
    for(const [path,value] of [[target('oak_log'),{}],[target('oak_log','models/block'),{}],['assets/minecraft/textures/block/oak_log.png','texture']]){
        const file=f.write('candidate/'+path,value);targets.push({target:path,sha256:sha256(readFileSync(file))});
    }
    f.write('candidate/provenance.json',{members:['minecraft:oak_log'],targets});
    const sources=[{label:'construction-candidate',type:'directory',path:join(f.root,'candidate')},{label:'survival-authored',type:'directory',path:'/authored'},{label:'fixture',type:'directory',path:'/fixture'}];
    const args={candidate:join(f.root,'candidate'),members:['minecraft:oak_log'],after:'survival-authored',sources,outputRoot:f.root};
    const repair=constructionGeometryRepair(args);assert.equal(repair.record.targets.length,2);assert.equal(repair.sources[2].label,'construction-geometry-repair');
    assert.ok(repair.record.targets.every(t=>t.target.endsWith('.json')));assert.deepEqual(repair.sources[3],sources[2]);
    assert.equal(constructionGeometryRepair(args).record.fingerprint,repair.record.fingerprint);
    assert.throws(()=>constructionGeometryRepair({...args,members:['minecraft:spruce_log']}),/candidate members/);
    assert.throws(()=>constructionGeometryRepair({...args,after:'unknown'}),/uniquely follow/);
    writeFileSync(join(repair.record.path,target('oak_log')),'tampered');assert.throws(()=>constructionGeometryRepair(args),/bytes changed/);
});

test('authored trapdoors retain holes, inset thickness and all open/half/facing states',t=>{
    const f=fixture(t),jobs=['oak','spruce'].map(wood=>({id:`minecraft:${wood}_trapdoor`,name:`${wood}_trapdoor`,wood,family:'trapdoor',status:'ready',action:'instantiate-family'}));
    const c=compileConstruction(jobs,catalog);assert.equal(c.uniqueGeometry.length,2);assert.equal(c.materialRequests.length,2);
    assert.ok(c.sourceInputs.some(i=>i.path.endsWith('source.bbmodel')));
    assert.ok(c.materialRequests.every(r=>r.slots.includes('frame')&&r.slots.includes('panel')));
    for(const [p,v] of c.files)f.write('trapdoors/'+p,v);
    for(const job of jobs){const i=inspectConstruction(join(f.root,'trapdoors'),job,catalog.families.trapdoor);assert.equal(i.status,'structural-candidate',JSON.stringify(i.issues));assert.equal(i.statesChecked,64);}
    const path=target('oak_trapdoor'),state=c.files.get(path);
    state.multipart.find(p=>p.when.open==='true'&&p.when.facing==='east').apply.y=0;
    f.write('trapdoors/'+path,state);assert.ok(inspectConstruction(join(f.root,'trapdoors'),jobs[0],catalog.families.trapdoor).issues.some(i=>i.code==='wrong-solid-occupancy'));
    f.write('trapdoors/'+path,compileConstruction(jobs,catalog).files.get(path));
    const geom='assets/content_forge/models/block/construction/trapdoor_oak_lattice.json',model=c.files.get(geom);
    model.elements.push({from:[0,0,0],to:[16,3,16],faces:{up:{texture:'#frame'}}});f.write('trapdoors/'+geom,model);
    assert.ok(inspectConstruction(join(f.root,'trapdoors'),jobs[0],catalog.families.trapdoor).issues.some(i=>i.code==='wrong-solid-occupancy'));
});

test('authored panel builds archive the editable source and reuse board materials without slot duplication',async t=>{
    const f=fixture(t);f.write('queue.json',{fingerprint:'panel-demand',entries:['oak_trapdoor','spruce_trapdoor'].map(n=>({target:target(n),disposition:'generate'}))});
    const plan=createConstructionPlan({queuePath:f.queuePath,catalogPath:resolve('recipes/construction.json'),pack:f.pack});
    const args={plan,catalog,family:'trapdoor',outputRoot:join(f.root,'candidates'),cacheRoot:join(f.root,'materials')};
    const a=await buildConstructionCandidate(args),b=await buildConstructionCandidate(args);
    assert.equal(a.generatedMaterials,2);assert.equal(a.materialProfiles,2);assert.equal(b.generatedMaterials,0);assert.equal(b.reusedMaterials,2);assert.equal(a.fingerprint,b.fingerprint);
    const p=JSON.parse(readFileSync(join(a.output,'provenance.json'))),source='producers/blockbench/construction/trapdoors/source.bbmodel';
    assert.ok(p.sources[source]);assert.ok(readFileSync(join(a.output,'source-inputs',source)).equals(readFileSync(source)));
    assert.deepEqual(auditPack(a.output).issues,[]);
});

test('coverage counts production routes without inventing creation or acceptance coverage',async()=>{
    const {constructionCoverage}=await import('../scripts/construction-coverage.mjs');
    const partial=structuredClone(catalog);for(const f of ['fence_gate','door','leaves'])partial.families[f].implemented=false;delete partial.materialRoles['trapdoor-panels'].acacia;
    const plan=planConstruction({catalog:partial,queue:{fingerprint:'coverage',entries:['oak_trapdoor','acacia_trapdoor','oak_door'].map(n=>({target:target(n),disposition:'generate'}))}});
    const c=constructionCoverage(plan,partial);assert.equal(c.methods.implemented,6);assert.equal(c.methods.total,9);assert.deepEqual(c.assets,{tracked:3,routable:1,blocked:2});assert.equal(c.acceptedCoverage,null);
    assert.throws(()=>constructionCoverage({...plan,catalogHash:'stale'},partial),/inputs differ/);
});

test('authored gates cover facing, opening, wall height and powered parity across every wood',t=>{
    const f=fixture(t);
    for(const wood of catalog.woods){
        const job={id:`minecraft:${wood}_fence_gate`,name:`${wood}_fence_gate`,wood,family:'fence_gate',status:'ready',action:'instantiate-family'};
        const c=compileConstruction([job],catalog);assert.equal(c.uniqueGeometry.length,4);
        for(const [p,v] of c.files)f.write('gates/'+p,v);
        const checked=inspectConstruction(join(f.root,'gates'),job,catalog.families.fence_gate);assert.equal(checked.status,'structural-candidate',JSON.stringify(checked.issues));assert.equal(checked.statesChecked,32);
        if(wood==='oak'){
            const state=c.files.get(target(job.name));state.multipart.find(p=>p.when.open==='true'&&p.when.in_wall==='false').apply.model='minecraft:block/oak_fence_gate';f.write('gates/'+target(job.name),state);
            assert.ok(inspectConstruction(join(f.root,'gates'),job,catalog.families.fence_gate).issues.some(i=>i.code==='wrong-solid-occupancy'));
        }
    }
});

test('production ledger accumulates cohorts, rejects tampering and distinguishes stale inputs',async t=>{
    const {recordConstructionCandidate,constructionProductionStatus}=await import('../scripts/construction-production.mjs');
    const f=fixture(t),plan=createConstructionPlan({queuePath:f.queuePath,catalogPath:resolve('recipes/construction.json'),pack:f.pack});
    const args={plan,catalog,family:'slab',limit:1,outputRoot:join(f.root,'candidates'),cacheRoot:join(f.root,'materials')};
    const a=await buildConstructionCandidate({...args,members:['oak_slab']}),b=await buildConstructionCandidate({...args,members:['spruce_slab']});
    recordConstructionCandidate(f.root,a);recordConstructionCandidate(f.root,b);recordConstructionCandidate(f.root,a);
    const ledger=JSON.parse(readFileSync(join(f.root,'production.json')));assert.equal(ledger.candidates.length,2);
    const view=constructionProductionStatus(plan,catalog,ledger);assert.equal(view.production.produced,2);assert.equal(view.production.invalid.length,0);
    assert.equal(constructionProductionStatus({...plan,queueFingerprint:'changed'},catalog,ledger).production.retained.length,2);
    const p=JSON.parse(readFileSync(join(a.output,'provenance.json')));writeFileSync(join(a.output,p.targets[0].target),'tampered');
    const broken=constructionProductionStatus(plan,catalog,ledger);assert.equal(broken.production.produced,1);assert.equal(broken.production.invalid.length,1);
});

test('declared bark morphology controls pixels and cache identity independently of end grain',async t=>{
    const {generateConstructionRaster}=await import('../producers/raster/construction-materials.mjs');
    const birch=catalog.materialRoles['bark-endgrain'].birch.slots.bark;
    const image=generateConstructionRaster(birch);assert.equal(image.data.length,1024);
    let pale=0,dark=0;for(let i=0;i<image.data.length;i+=4){assert.equal(image.data[i+3],255);if(image.data[i]>180)pale++;if(image.data[i]<90)dark++;}assert.ok(pale>120&&dark>10,'birch retains pale bark and dark lenticel clusters');
    const cherry=generateConstructionRaster(catalog.materialRoles['bark-endgrain'].cherry.slots.bark);assert.notDeepEqual(image.data,cherry.data);
    const f=fixture(t);f.write('queue.json',{fingerprint:'bark-demand',entries:[{target:target('birch_log'),disposition:'generate'}]});
    const plan=createConstructionPlan({queuePath:f.queuePath,catalogPath:resolve('recipes/construction.json'),pack:f.pack});
    const args={plan,catalog,family:'log',outputRoot:join(f.root,'candidates'),cacheRoot:join(f.root,'materials')};
    const a=await buildConstructionCandidate(args),warm=await buildConstructionCandidate(args);assert.equal(a.generatedMaterials,2);assert.equal(warm.generatedMaterials,0);assert.equal(a.fingerprint,warm.fingerprint);
    const alternate=structuredClone(catalog);alternate.materialRoles['bark-endgrain'].birch.slots.bark.surface.pattern='cherry_bands';const cpath=f.write('alternate.json',alternate);
    const changed=await buildConstructionCandidate({...args,catalog:alternate,plan:createConstructionPlan({queuePath:f.queuePath,catalogPath:cpath,pack:f.pack})});assert.equal(changed.generatedMaterials,1);assert.equal(changed.reusedMaterials,1);
});

test('door and gate rotations agree with pinned 1.20.4 reference state data',()=>{
    const reference=JSON.parse(readFileSync('tests/fixtures/construction/state-rotations-1.20.4.json'));
    for(const family of ['door','fence_gate']){
        const job={id:`minecraft:oak_${family}`,name:`oak_${family}`,wood:'oak',family,status:'ready',action:'instantiate-family'},c=compileConstruction([job],catalog),state=c.files.get(target(job.name));
        for(const [key,y] of Object.entries(reference[family==='door'?'door':'gate'])){
            const properties=Object.fromEntries(key.split(',').map(s=>s.split('=')));if(family==='door')properties.half='lower';
            assert.equal(selectedModels(state,properties)[0].y||0,y,key);
        }
    }
});

test('paired door halves, hinges and complete item silhouette qualify for every species',t=>{
    const f=fixture(t);
    for(const wood of catalog.woods){
        const job={id:`minecraft:${wood}_door`,name:`${wood}_door`,wood,family:'door',status:'ready',action:'instantiate-family'},c=compileConstruction([job],catalog);
        for(const [p,v] of c.files)f.write('doors/'+p,v);
        const inspection=inspectConstruction(join(f.root,'doors'),job,catalog.families.door);assert.equal(inspection.status,'structural-candidate',JSON.stringify(inspection.issues));assert.equal(inspection.statesChecked,64);
        const item=c.files.get(target(job.name,'models/item')),bound=c.files.get('assets/minecraft/models/'+item.parent.replace('minecraft:','')+'.json'),model=c.files.get('assets/content_forge/models/'+bound.parent.replace('content_forge:','')+'.json');
        assert.equal(Math.max(...model.elements.map(e=>e.to[1])),32);assert.equal(Math.min(...model.elements.map(e=>e.from[1])),0);assert.ok(model.display.gui.scale[0]<0.35);
        if(wood==='oak'){
            const state=c.files.get(target(job.name));state.multipart.find(p=>p.when.half==='upper'&&p.when.hinge==='left'&&p.when.open==='false').apply.model='minecraft:block/oak_door_lower_left';f.write('doors/'+target(job.name),state);
            assert.ok(inspectConstruction(join(f.root,'doors'),job,catalog.families.door).issues.some(i=>i.code==='wrong-solid-occupancy'));
        }
    }
});

test('all leaf species retain cutouts, neutral biome carriers or authored cherry color, and non-emissive maps',async t=>{
    const {decodePNG}=await import('../producers/raster/png.mjs');
    const f=fixture(t),woods=Object.keys(catalog.materialRoles.foliage);f.write('queue.json',{fingerprint:'foliage-demand',entries:woods.map(w=>({target:target(w+'_leaves'),disposition:'generate'}))});
    const plan=createConstructionPlan({queuePath:f.queuePath,catalogPath:resolve('recipes/construction.json'),pack:f.pack});
    for(let i=0;i<woods.length;i+=4){
        const built=await buildConstructionCandidate({plan,catalog,family:'leaves',limit:4,members:woods.slice(i,i+4).map(w=>w+'_leaves'),outputRoot:join(f.root,'candidates'),cacheRoot:join(f.root,'materials')});
        for(const wood of woods.slice(i,i+4)){
            const identity={id:`minecraft:${wood}_leaves`,name:wood+'_leaves',wood,family:'leaves'},checked=inspectConstruction(built.output,identity,catalog.families.leaves);
            assert.equal(checked.status,'structural-candidate',JSON.stringify(checked.issues));assert.equal(checked.statesChecked,28);
            const base=join(built.output,'assets/minecraft/textures/block',wood+'_leaves'),diffuse=decodePNG(readFileSync(base+'.png')),spec=decodePNG(readFileSync(base+'_s.png'));
            let gaps=0;for(let p=0;p<diffuse.data.length;p+=4){if(diffuse.data[p+3]===0)gaps++;assert.deepEqual([...spec.data.slice(p,p+3)],[0,0,0]);assert.equal(spec.data[p+3],diffuse.data[p+3]);if(wood!=='cherry'&&diffuse.data[p+3])assert.equal(diffuse.data[p],diffuse.data[p+1]);}assert.ok(gaps>0);
        }
    }
});

test('shape-check caching still rejects geometry changes selected only by a non-visual flag',t=>{
 const f=fixture(t),job={id:'minecraft:oak_slab',name:'oak_slab',wood:'oak',family:'slab',status:'ready',action:'instantiate-family'},c=compileConstruction([job],catalog);
 for(const [p,v] of c.files)f.write('flag/'+p,v);
 const state={variants:{'type=bottom,waterlogged=false':{model:'minecraft:block/oak_slab'},'type=bottom,waterlogged=true':{model:'minecraft:block/oak_planks'}}};f.write('flag/'+target('oak_slab'),state);
 const i=inspectConstruction(join(f.root,'flag'),job,catalog.families.slab);assert.equal(i.statesChecked,2);assert.equal(i.issues[0].code,'wrong-solid-occupancy');
});

test('retained block items close dependencies and derive a cube alias without regenerating art',async t=>{
 const {buildRetainedConstructionCandidate}=await import('../scripts/construction.mjs'),{constructionProductionStatus,recordConstructionCandidate}=await import('../scripts/construction-production.mjs');
 const f=fixture(t);f.write('consumer/'+target('oak_planks'),{variants:{'':{model:'minecraft:block/oak_slab'}}});
 const {encodePNG}=await import('../producers/raster/png.mjs');const texture=join(f.root,'consumer/assets/minecraft/textures/block/oak_planks.png');mkdirSync(dirname(texture),{recursive:true});writeFileSync(texture,encodePNG(16,16,new Uint8Array(1024).fill(255)));
 f.write('consumer/provenance.json',{sources:[]});f.write('queue.json',{fingerprint:'retained',entries:[{target:target('oak_planks','models/item'),disposition:'generate'}]});
 const plan=createConstructionPlan({queuePath:f.queuePath,catalogPath:resolve('recipes/construction.json'),pack:f.pack}),a=await buildRetainedConstructionCandidate({plan,catalog,members:['minecraft:oak_planks'],outputRoot:join(f.root,'candidates')});
 assert.equal(a.generatedMaterials,0);assert.deepEqual(auditPack(a.output).issues,[]);recordConstructionCandidate(f.root,a);
 const status=constructionProductionStatus(plan,catalog,JSON.parse(readFileSync(join(f.root,'production.json'))));assert.equal(status.production.produced,1);
});

test('dedicated fence and door item contracts are not reduced to a placed post or half',t=>{
 const f=fixture(t);
 for(const family of ['fence','door']){
  const job={id:`minecraft:oak_${family}`,name:`oak_${family}`,wood:'oak',family,status:'ready',action:'instantiate-family'},c=compileConstruction([job],catalog);
  for(const [p,v] of c.files)f.write('placed/'+p,v);
  const plan=planConstruction({catalog,pack:join(f.root,'placed'),queue:{fingerprint:family,entries:[{target:target(job.name,'models/item'),disposition:'generate'}]}});
  assert.equal(plan.jobs[0].action,'instantiate-family');
 }
});

test('assembled candidate submission honors an explicit boundary without changing the default order',async()=>{
 const {constructionSources}=await import('../scripts/construction-compose.mjs');
 const p={sources:[{type:'directory',label:'loose-content',path:'/base'},{type:'directory',label:'fixture',path:'/fixture'}]};
 assert.deepEqual(constructionSources(p,'/candidate').map(s=>s.path),['/base','/candidate','/fixture']);
 assert.deepEqual(constructionSources(p,'/candidate',{after:'fixture'}).map(s=>s.path),['/base','/fixture','/candidate']);
 assert.throws(()=>constructionSources(p,'/candidate',{after:'unknown'}),/unique/);
});

test('assembly proves all demanded targets and states and rejects changed receipts',async t=>{
 const {assembleConstruction}=await import('../scripts/construction-assemble.mjs'),{recordConstructionCandidate}=await import('../scripts/construction-production.mjs');
 const f=fixture(t),plan=createConstructionPlan({queuePath:f.queuePath,catalogPath:resolve('recipes/construction.json'),pack:f.pack});
 const a=await buildConstructionCandidate({plan,catalog,family:'slab',outputRoot:join(f.root,'candidates'),cacheRoot:join(f.root,'materials')});recordConstructionCandidate(f.root,a);
 const ledger=JSON.parse(readFileSync(join(f.root,'production.json'))),r=assembleConstruction({plan,catalog,ledger,outputRoot:f.root});
 assert.equal(r.trackedAssets,2);assert.equal(r.statesChecked,12);assert.deepEqual(r.missingTargets,[]);assert.deepEqual(auditPack(r.output).issues,[]);
 const p=JSON.parse(readFileSync(join(a.output,'provenance.json')));writeFileSync(join(a.output,p.targets[0].target),'changed');assert.throws(()=>assembleConstruction({plan,catalog,ledger,outputRoot:f.root}),/valid receipts/);
});
