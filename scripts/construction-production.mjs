// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Production receipts prove current-input artifacts, not artistic acceptance.
import {readFileSync,writeFileSync,existsSync,readdirSync,renameSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {sha256} from './asset-files.mjs';
import {auditPack} from './audit.mjs';
import {constructionIdentity,inspectConstruction} from '../producers/model/construction-plan.mjs';
const json=value=>JSON.stringify(value,null,2)+'\n';
export function candidateFingerprint(root) {
    const files=[];
    const walk=(dir,prefix='')=>{for(const entry of readdirSync(dir,{withFileTypes:true})){
        if(entry.isSymbolicLink())throw new Error('Candidate contains a symlink');
        const path=prefix+entry.name;if(entry.isDirectory())walk(join(dir,entry.name),path+'/');else if(entry.isFile())files.push([path,sha256(readFileSync(join(dir,entry.name)))]);else throw new Error('Candidate contains a non-regular file');
        if(files.length>10000)throw new Error('Candidate inventory exceeds 10000 files');
    }};walk(root);return sha256(json(files.sort(([a],[b])=>a.localeCompare(b))));
}
export function recordConstructionCandidate(outputRoot,candidate) {
    const bytes=readFileSync(join(candidate.output,'provenance.json'));
    if(candidateFingerprint(candidate.output)!==candidate.fingerprint||auditPack(candidate.output).issues.length)throw new Error('Cannot record an invalid candidate');
    const path=join(outputRoot,'production.json'),ledger=existsSync(path)?JSON.parse(readFileSync(path)):{schema:1,candidates:[]};
    if(ledger.schema!==1||!Array.isArray(ledger.candidates)||ledger.candidates.length>=128)throw new Error('Invalid or full production ledger');
    const entry={...candidate,provenanceHash:sha256(bytes)};
    const old=ledger.candidates.find(c=>c.fingerprint===entry.fingerprint);
    if(old&&old.provenanceHash!==entry.provenanceHash)throw new Error('Recorded candidate provenance changed');
    if(!old)ledger.candidates.push(entry);
    mkdirSync(outputRoot,{recursive:true});const temporary=path+`.pending-${process.pid}`;writeFileSync(temporary,json(ledger));renameSync(temporary,path);return entry;
}
export function constructionProductionStatus(plan,catalog,ledger) {
    if(ledger.schema!==1||!Array.isArray(ledger.candidates)||ledger.candidates.length>128)throw new Error('Invalid production ledger');
    const planHash=sha256(json(plan)),byAsset=new Map(),retained=[],invalid=[];
    for(const receipt of ledger.candidates){
        try {
            const bytes=readFileSync(join(receipt.output,'provenance.json'));if(sha256(bytes)!==receipt.provenanceHash)throw new Error('Recorded provenance changed');
            const p=JSON.parse(bytes);
            if(p.planHash!==planHash||p.catalogHash!==plan.catalogHash||p.queueFingerprint!==plan.queueFingerprint){retained.push({fingerprint:receipt.fingerprint,reason:'Different pinned inputs; retained snapshot only'});continue;}
            if(candidateFingerprint(receipt.output)!==receipt.fingerprint||auditPack(receipt.output).issues.length)throw new Error('Candidate inventory, bytes or references changed');
            const qualified=[];
            for(const id of p.members){
                const identity=constructionIdentity(`assets/minecraft/blockstates/${id.split(':')[1]}.json`,catalog);
                if(!identity)throw new Error('Unknown produced member');
                const inspection=inspectConstruction(receipt.output,identity,catalog.families[identity.family]);
                if(inspection.status!=='structural-candidate')throw new Error(`Produced member fails current properties: ${id}`);
                qualified.push([id,{fingerprint:receipt.fingerprint,output:receipt.output,statesChecked:inspection.statesChecked}]);
            }
            for(const [id,evidence] of qualified)byAsset.set(id,evidence);
        }catch(error){invalid.push({fingerprint:receipt.fingerprint,error:error.message});}
    }
    const jobs=plan.jobs.map(j=>byAsset.has(j.id)&&j.status!=='blocked'?{...j,status:'staged-awaiting-review',candidate:byAsset.get(j.id)}:j);
    return {...plan,qualification:'Validated production receipts; candidates remain unapproved and require consumer acceptance',jobs,
        production:{produced:jobs.filter(j=>j.candidate).length,tracked:jobs.length,retained,invalid},
        counts:{...plan.counts,ready:jobs.filter(j=>j.status==='ready').length,awaitingReview:jobs.filter(j=>j.status==='awaiting-review').length,stagedAwaitingReview:jobs.filter(j=>j.status==='staged-awaiting-review').length}};
}
