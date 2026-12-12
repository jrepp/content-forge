// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Bounded, property-driven cohorts. Receipts accumulate; approval is never implied.
import {readFileSync,writeFileSync,mkdirSync,existsSync,renameSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildConstructionCandidate,buildRetainedConstructionCandidate,writeConstructionPlan} from './construction.mjs';
import {recordConstructionCandidate,constructionProductionStatus} from './construction-production.mjs';
import {constructionCoverage} from './construction-coverage.mjs';
import {buildSheet} from './review-sheet.mjs';
import {enumerateStates,constructionMaterial} from '../producers/model/construction-plan.mjs';
import {loadConfig} from './config.mjs';
import {sha256} from './asset-files.mjs';
const read=p=>JSON.parse(readFileSync(p)),json=v=>JSON.stringify(v,null,2)+'\n';
export async function buildConstructionBatches({families,limit=4,root=resolve('work/construction')}) {
    if(!Number.isInteger(limit)||limit<1||limit>6||!Array.isArray(families)||!families.length||new Set(families).size!==families.length)throw new Error('Select distinct families and 1–6 members per cohort');
    const plan=read(join(root,'queue.json')),catalog=read('recipes/construction.json'),config=loadConfig(),runs=[];
    const galleryPath=join(root,'gallery.json'),gallery=existsSync(galleryPath)?read(galleryPath):{schema:1,reports:[]};
    for(const family of families){
        if(!catalog.families[family]?.implemented)throw new Error('Unimplemented batch family');
        const groups=[{retained:false,jobs:plan.jobs.filter(j=>j.family===family&&j.status==='ready'&&j.action==='instantiate-family')},{retained:true,jobs:plan.jobs.filter(j=>j.family===family&&['reuse-consumer-block-model','consumer-review'].includes(j.action))}];
        for(const group of groups)for(let i=0;i<group.jobs.length;i+=limit){
            const members=group.jobs.slice(i,i+limit),candidate=group.retained?await buildRetainedConstructionCandidate({plan,catalog,members:members.map(j=>j.id),outputRoot:join(root,'candidates')}):await buildConstructionCandidate({plan,catalog,family,limit,members:members.map(j=>j.id),outputRoot:join(root,'candidates'),cacheRoot:join(root,'materials')});
            recordConstructionCandidate(root,candidate);writeFileSync(join(root,'latest.json'),json(candidate));
            const states=enumerateStates({...catalog.families[family],nonVisualProperties:{}});
            const slices=Array.from({length:Math.ceil(states.length/32)},(_,i)=>({kind:'states',states:states.slice(i*32,(i+1)*32),suffix:states.length>32?'-'+(i+1):''}));
            for(const review of [...slices,{kind:'items',suffix:''},{kind:'materials',suffix:''}]){
                const kind=review.kind;
                const id=`construction-${family.replaceAll('_','-')}-${candidate.fingerprint.slice(0,10)}-${kind}${review.suffix}`;
                const entries=kind==='materials'?[...new Map(members.flatMap(j=>{
                    const m=constructionMaterial(catalog,j.wood,catalog.families[family].materialRole);return Object.values(m.slots||{all:m}).map(p=>[`minecraft:block/${p.texture}`,{id:`minecraft:block/${p.texture}`,kind:'texture',focus:p.silhouette}]);
                })).values()]:members.map(j=>({id:j.id,kind:kind==='items'?'item':'block',focus:j.properties.silhouette,...(family==='leaves'&&constructionMaterial(catalog,j.wood,'foliage').slots.foliage.tint==='consumer-foliage'?{previewTint:constructionMaterial(catalog,j.wood,'foliage').slots.foliage.paletteRgb}:{}),...(kind==='states'?{states:review.states.map(properties=>({label:Object.entries(properties).map(([k,v])=>k+'='+v).join(' · ')||'Default',properties:{...Object.fromEntries(Object.entries(catalog.families[family].nonVisualProperties).map(([k,v])=>[k,v[0]])),...properties}}))}:{})}));
                const manifest={schema:1,id,title:`${family.replaceAll('_',' ')} · ${members.map(j=>j.wood).join(', ')} · ${kind}`,description:'Unapproved property-driven production cohort. Non-visual flag combinations are checked independently; this studio sheet is not native/Bliss acceptance or human approval.',entries};
                const cohortPath=join(root,id+'.json');writeFileSync(cohortPath,json(manifest));
                const temporary=join('work/reviews',`.production-${process.pid}-${kind}.html`);
                const result=await buildSheet({cohortPath,roots:[candidate.output],output:temporary,config});
                if(result.issues)throw new Error('Studio references failed for '+id);
                const bytes=readFileSync(temporary),digest=sha256(bytes),reportId=id+'-'+digest.slice(0,8),output=join('work/reviews',reportId+'.html');
                if(existsSync(output)&&sha256(readFileSync(output))!==digest)throw new Error('Immutable studio report changed');
                renameSync(temporary,output);renameSync(temporary.replace('.html','.json'),output.replace('.html','.json'));
                if(!gallery.reports.some(r=>r.id===reportId))gallery.reports.push({id:reportId,sha256:digest,candidate:candidate.fingerprint,kind,family,members:candidate.members});
                writeFileSync(galleryPath,json(gallery));
            }
            runs.push(candidate);console.log(JSON.stringify({family,members:candidate.members,fingerprint:candidate.fingerprint,generated:candidate.generatedMaterials,reused:candidate.reusedMaterials}));
        }
    }
    const progress=constructionProductionStatus(plan,catalog,read(join(root,'production.json')));writeConstructionPlan(progress,join(root,'progress'));
    const coverage=constructionCoverage(progress,catalog);writeFileSync(join(root,'coverage.json'),json(coverage));
    const report={schema:1,qualification:'Produced candidates and studio evidence; no consumer or human approval inferred',runs,coverage,production:progress.production};writeFileSync(join(root,'batch-production.json'),json(report));return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const families=process.argv[2]==='all'?Object.keys(read('recipes/construction.json').families):(process.argv[2]||'').split(',');await buildConstructionBatches({families});}
