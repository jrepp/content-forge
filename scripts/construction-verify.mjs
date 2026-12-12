// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Completion audit for the original tracked construction production objective.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {constructionProductionStatus,candidateFingerprint} from './construction-production.mjs';
import {constructionCoverage} from './construction-coverage.mjs';
import {validateConstructionCatalog,inspectConstruction,enumerateStates,constructionMaterial} from '../producers/model/construction-plan.mjs';
import {auditPack} from './audit.mjs';
import {evaluateQuality} from './quality-gate.mjs';
import {sha256} from './asset-files.mjs';
const root='work/construction',read=p=>JSON.parse(readFileSync(p)),evidence=path=>({path,sha256:sha256(readFileSync(path))});
const plan=read(join(root,'queue.json')),catalog=validateConstructionCatalog(read('recipes/construction.json')),ledger=read(join(root,'production.json'));
const expected={planks:11,stairs:11,slab:11,trapdoor:11,fence:11,fence_gate:11,log:8,leaves:8,door:11};
assert.equal(plan.jobs.length,93,'Original tracked scope changed');assert.equal(Object.keys(catalog.families).length,9);
for(const [family,count] of Object.entries(expected)){assert.equal(catalog.families[family].implemented,true,family);assert.equal(plan.jobs.filter(j=>j.family===family).length,count,family+' tracked scope');}
for(const input of Object.values(plan.inputs))assert.equal(sha256(readFileSync(input.path)),input.sha256,'Pinned plan input changed');
const progress=constructionProductionStatus(plan,catalog,ledger),coverage=constructionCoverage(progress,catalog);assert.equal(progress.production.produced,93);assert.deepEqual(progress.production.invalid,[]);assert.equal(coverage.assets.blocked,0);assert.equal(coverage.missingMaterialRoles,0);
const assembly=read(join(root,'assembly.json')),provenance=read(join(assembly.output,'provenance.json'));
assert.equal(provenance.catalogHash,plan.catalogHash);assert.equal(provenance.queueFingerprint,plan.queueFingerprint);assert.equal(provenance.planHash,sha256(JSON.stringify(plan,null,2)+'\n'));assert.equal(candidateFingerprint(assembly.output),assembly.fingerprint,'Assembled package changed');assert.deepEqual(new Set(provenance.members),new Set(plan.jobs.map(j=>j.id)));assert.deepEqual(auditPack(assembly.output).issues,[]);
const canonicalGeometry=provenance.targets.filter(t=>t.target.startsWith('assets/content_forge/models/block/construction/')).length;assert.equal(canonicalGeometry,Object.values(catalog.families).reduce((n,f)=>n+f.geometryUnits,0),'Geometry estimates do not match concrete templates');
const required=[...new Set(plan.jobs.flatMap(j=>j.targets))];assert.equal(required.length,167,'Original demand-target scope changed');for(const path of required)assert.ok(existsSync(join(assembly.output,path)),'Missing target '+path);
const inspections=plan.jobs.map(j=>({id:j.id,...inspectConstruction(assembly.output,j,catalog.families[j.family])}));assert.ok(inspections.every(i=>i.status==='structural-candidate'),'Current assembled properties fail');
const states=inspections.reduce((n,i)=>n+i.statesChecked,0);assert.equal(states,plan.jobs.reduce((n,j)=>n+enumerateStates(catalog.families[j.family]).length,0));assert.equal(states,3317);
const composition=read(join(root,'full-stack-validation/composition.json'));assert.equal(composition.candidate,assembly.output);assert.equal(composition.candidateProvenanceHash,sha256(readFileSync(join(assembly.output,'provenance.json'))));assert.equal(composition.comparison.unrelatedChanges,0);assert.ok(composition.comparison.targets.every(t=>t.candidateWins));
const composedChecks=plan.jobs.map(j=>inspectConstruction(composition.composed.path,j,catalog.families[j.family]));assert.ok(composedChecks.every(i=>i.status==='structural-candidate'));assert.equal(composedChecks.reduce((n,i)=>n+i.statesChecked,0),states);
const designs=read('db/design-properties.json'),fields=['silhouette','material','palette','behavior','references','guidance'],materials=new Set();
for(const j of plan.jobs){assert.ok(fields.every(k=>designs.assets['block:'+j.id]?.properties[k]?.trim()),'Incomplete block brief '+j.id);const material=constructionMaterial(catalog,j.wood,catalog.families[j.family].materialRole);assert.ok(material);for(const m of Object.values(material.slots||{all:material}))materials.add(m.texture);}
for(const texture of materials)assert.ok(fields.every(k=>designs.assets['texture:minecraft:block/'+texture]?.properties[k]?.trim()),'Incomplete material brief '+texture);
const gallery=read(join(root,'gallery.json')),current=new Set(progress.jobs.map(j=>j.candidate.fingerprint)),reports=gallery.reports.filter(r=>current.has(r.candidate)),browser=read(join(root,'browser-verification.json'));
assert.equal(browser.checkerSha256,sha256(readFileSync('scripts/construction-browser-check.mjs')));assert.equal(browser.galleryHash,sha256(readFileSync(join(root,'gallery.json'))));assert.equal(browser.assets,93);assert.deepEqual(browser.errors,[]);assert.equal(browser.checks.length,reports.length);
const byMember=new Map();
for(const report of reports){
 const path='work/reviews/'+report.id,record=read(path+'.json');assert.equal(sha256(readFileSync(path+'.html')),report.sha256);assert.equal(record.sheetSha256,report.sha256);assert.ok(record.entries.every(e=>!e.issues.length),'Review references fail');
 const check=browser.checks.find(c=>c.id===report.id);assert.ok(check);assert.deepEqual(check.errors,[]);assert.deepEqual(check.glErrors,[]);assert.equal(check.cards,record.entries.length);assert.deepEqual(new Set(check.ids),new Set(record.entries.map(e=>e.id)));assert.equal(check.stateButtons,record.entries.reduce((n,e)=>n+(e.views.length>1?e.views.length:0),0));
 if(report.kind!=='materials'){assert.equal(check.cards,report.members.length);assert.equal(check.rendered,check.cards);assert.deepEqual(new Set(record.entries.map(e=>e.id)),new Set(report.members));}
 for(const id of report.members){if(!byMember.has(id))byMember.set(id,new Set());byMember.get(id).add(report.kind);}
}
for(const j of plan.jobs)assert.deepEqual(byMember.get(j.id),new Set(['states','items','materials']),'Incomplete review coverage '+j.id);
const tests=readFileSync(join(root,'full-tests.log'),'utf8');assert.match(tests,/ℹ fail 0/);const passed=Number(tests.match(/ℹ pass (\d+)/)?.[1]);assert.ok(passed>=90,'Required checks missing');
const gate=evaluateQuality({outDir:assembly.output,repoRoot:process.cwd()});writeFileSync(join(root,'full-release-gate.json'),JSON.stringify(gate,null,2)+'\n');
const audit={schema:1,objective:'complete all family methods, tracked assets, unblock all assets and fill all missing material-role profiles',result:'production-complete',qualification:'Tracked construction production is complete; live native/Bliss and human art acceptance remain separate, ungranted gates',requirements:{familyMethods:{required:9,verified:9},trackedAssets:{required:93,verified:93},requestedTargets:{required:167,verified:required.length},blockedAssets:0,missingMaterialRoleProfiles:0,materialRoleProfiles:Object.keys(catalog.materials).length+Object.values(catalog.materialRoles).reduce((n,m)=>n+Object.keys(m).length,0),canonicalGeometryTemplates:canonicalGeometry,uniqueMaterialBriefs:materials.size,blockBriefs:93,statesChecked:states,composedStatesChecked:states,unrelatedCompositionChanges:0,studioReports:reports.length,studioAssets:browser.assets,testsPassed:passed},package:{output:assembly.output,fingerprint:assembly.fingerprint},evidence:['recipes/construction.json','db/design-properties.json',join(root,'queue.json'),join(root,'production.json'),join(root,'coverage.json'),join(root,'assembly.json'),join(root,'full-stack-validation/composition.json'),join(root,'browser-verification.json'),join(root,'full-tests.log'),join(root,'full-release-gate.json')].map(evidence),releaseOpen:gate.open,untouched:'No live game profile, camera, shader or mounted-pack mutation; no commit, external publication or approval action'};
writeFileSync(join(root,'completion-audit.json'),JSON.stringify(audit,null,2)+'\n');console.log(JSON.stringify(audit.requirements,null,2));
