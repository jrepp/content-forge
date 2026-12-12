// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {constructionProductionStatus} from './construction-production.mjs';
import {sha256} from './asset-files.mjs';
export function constructionCoverage(plan,catalog) {
    if(plan.catalogHash!==sha256(JSON.stringify(catalog)))throw new Error('Coverage inputs differ; re-plan');
    const families=Object.entries(catalog.families).map(([name,f])=>{
        const jobs=plan.jobs.filter(j=>j.family===name),counts={};
        for(const j of jobs)counts[j.status]=(counts[j.status]||0)+1;
        return {name,methodImplemented:f.implemented,tracked:jobs.length,routable:jobs.filter(j=>['ready','awaiting-review','staged-awaiting-review'].includes(j.status)).length,blocked:jobs.filter(j=>j.status==='blocked').length,statuses:counts};
    });
    return {schema:1,scope:'Construction subset of imported truncated consumer demand; production routes are not created or accepted content',queueFingerprint:plan.queueFingerprint,catalogHash:plan.catalogHash,
        methods:{implemented:families.filter(f=>f.methodImplemented).length,total:families.length},
        assets:{tracked:plan.jobs.length,routable:families.reduce((n,f)=>n+f.routable,0),blocked:families.reduce((n,f)=>n+f.blocked,0)},
        missingMaterialRoles:plan.counts.materialProfilesNeeded,unclassifiedTargets:plan.counts.unclassified,
        produced:plan.production?{validated:plan.production.produced,tracked:plan.production.tracked,invalidCandidates:plan.production.invalid.length}:null,
        acceptedCoverage:null,acceptedCoverageQualification:'No overall acceptance percentage is established by this routing report',families};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
    const plan=JSON.parse(readFileSync('work/construction/queue.json')),catalog=JSON.parse(readFileSync('recipes/construction.json'));
    const view=existsSync('work/construction/production.json')?constructionProductionStatus(plan,catalog,JSON.parse(readFileSync('work/construction/production.json'))):plan;
    const report=constructionCoverage(view,catalog);
    const output=resolve('work/construction/coverage.json');mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}
