// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Assemble all current receipts; reject conflicting owners and prove the merged result.
import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {constructionProductionStatus} from './construction-production.mjs';
import {publishFiles} from './construction.mjs';
import {inspectConstruction} from '../producers/model/construction-plan.mjs';
import {auditPack} from './audit.mjs';
import {sha256,containedPath} from './asset-files.mjs';
const json=v=>JSON.stringify(v,null,2)+'\n',read=p=>JSON.parse(readFileSync(p));
export function assembleConstruction({plan,catalog,ledger,outputRoot}) {
    const view=constructionProductionStatus(plan,catalog,ledger);
    if(view.production.invalid.length||view.production.produced!==plan.jobs.length||plan.counts.blocked)throw new Error('Assembly requires valid receipts for every tracked asset');
    const selected=new Set(view.jobs.map(j=>j.candidate.fingerprint)),cohorts=ledger.candidates.filter(c=>selected.has(c.fingerprint)),files=new Map(),assets=new Map(),resolutions=[];
    for(const receipt of cohorts){
        const p=read(join(receipt.output,'provenance.json')),retained=p.method==='retain-qualified-consumer-model';
        for(const target of p.targets.filter(t=>t.target.startsWith('assets/'))){
            const bytes=readFileSync(containedPath(receipt.output,target.target));
            const owned=p.members.some(id=>{const name=id.split(':')[1];return target.target===`assets/minecraft/blockstates/${name}.json`||target.target===`assets/minecraft/models/item/${name}.json`||target.target===`assets/minecraft/models/block/${name}.json`||target.target.startsWith(`assets/minecraft/models/block/${name}_`);});
            const priority=owned?20:retained?5:15,old=assets.get(target.target),entry={bytes,sha256:sha256(bytes),priority,cohort:receipt.fingerprint,producer:target.producer,recipe:target.recipe};
            if(old&&old.sha256!==entry.sha256){
                if(old.priority===priority)throw new Error(`Conflicting same-priority construction owners: ${target.target}`);
                const winner=old.priority>priority?old:entry,loser=winner===old?entry:old;
                resolutions.push({target:target.target,winner:winner.cohort,loser:loser.cohort,reason:'Explicit member ownership, then produced shared materials, then retained dependencies'});
            }
            if(!old||priority>old.priority)assets.set(target.target,entry);
        }
        const archive=(dir,prefix='')=>{for(const e of readdirSync(dir,{withFileTypes:true})){
            if(e.isSymbolicLink())throw new Error('Cohort contains a symlink');const name=prefix+e.name;
            if(e.isDirectory())archive(join(dir,e.name),name+'/');else if(e.isFile())files.set(`source-inputs/cohorts/${receipt.fingerprint}/${name}`,readFileSync(join(dir,e.name)));else throw new Error('Non-regular cohort input');
        }};archive(receipt.output);
    }
    for(const [path,entry] of assets)files.set(path,entry.bytes);
    const requested=[...new Set(plan.jobs.flatMap(j=>j.targets))],missing=requested.filter(t=>!files.has(t));if(missing.length)throw new Error('Missing tracked demand targets: '+missing.join(', '));
    files.set('pack.mcmeta',Buffer.from(json({pack:{pack_format:22,description:'Content Forge complete tracked construction candidate; 93 assets; unapproved'}})));
    const targets=[...assets].sort(([a],[b])=>a.localeCompare(b)).map(([target,e])=>({target,sha256:e.sha256,producer:e.producer,recipe:e.recipe,source:`source-inputs/cohorts/${e.cohort}/${target}`}));
    targets.push({target:'pack.mcmeta',sha256:sha256(files.get('pack.mcmeta')),producer:'content-forge',recipe:'construction:assembled-candidate'});
    const provenance={schema:1,producer:'content-forge',status:'candidate',method:'assembled-current-production',queueFingerprint:plan.queueFingerprint,catalogHash:plan.catalogHash,planHash:sha256(json(plan)),members:plan.jobs.map(j=>j.id),cohorts:cohorts.map(c=>({fingerprint:c.fingerprint,provenanceHash:c.provenanceHash})),resolutions,qualification:'Complete tracked production candidate; neither live rendering acceptance nor human art approval',targets};
    files.set('provenance.json',Buffer.from(json(provenance)));files.set('source-inputs/plan.json',Buffer.from(json(plan)));files.set('source-inputs/construction.json',Buffer.from(json(catalog)));files.set('source-inputs/production.json',Buffer.from(json(ledger)));files.set('source-inputs/construction-assemble.mjs',readFileSync(new URL(import.meta.url)));
    const fingerprint=sha256(json([...files].sort(([a],[b])=>a.localeCompare(b)).map(([p,b])=>[p,sha256(b)]))),output=join(outputRoot,'assembled',fingerprint);
    let inspections=[];
    publishFiles(output,files,path=>{
        const audit=auditPack(path);if(audit.issues.length)throw new Error('Assembled references/provenance failed: '+JSON.stringify(audit.issues));
        inspections=plan.jobs.map(j=>({id:j.id,...inspectConstruction(path,j,catalog.families[j.family])}));
        if(inspections.some(i=>i.status!=='structural-candidate'))throw new Error('Assembled property checks failed: '+JSON.stringify(inspections.filter(i=>i.status!=='structural-candidate')));
    });
    const report={schema:1,qualification:provenance.qualification,output,fingerprint,trackedAssets:plan.jobs.length,requestedTargets:requested.length,missingTargets:missing,assetFiles:assets.size,statesChecked:inspections.reduce((n,i)=>n+i.statesChecked,0),cohorts:cohorts.length,resolutions,inspections};
    writeFileSync(join(outputRoot,'assembly.json'),json(report));writeFileSync(join(outputRoot,'assembled-latest.json'),json({output,fingerprint,members:provenance.members}));return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const root=resolve('work/construction');const report=assembleConstruction({plan:read(join(root,'queue.json')),catalog:read('recipes/construction.json'),ledger:read(join(root,'production.json')),outputRoot:root});console.log(json({output:report.output,fingerprint:report.fingerprint,tracked:report.trackedAssets,requestedTargets:report.requestedTargets,missing:report.missingTargets.length,files:report.assetFiles,states:report.statesChecked}));}
