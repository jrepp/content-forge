// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Portable source-image and generated-model reviews for the retained artwork run.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {loadConfig} from './config.mjs';
import {buildSheet} from './review-sheet.mjs';
import {sha256,containedPath} from './asset-files.mjs';

const batch=resolve('work/artwork/20261209'),out=loadConfig().outDir;
const art=JSON.parse(readFileSync(join(batch,'import.json')));
if(art.counts.failed||art.counts.pending)throw Error('Finish artwork generation/import before final reviews');
const generated=JSON.parse(readFileSync('work/missing-models/artwork-20261209/generation.json'));
for(const e of art.entries){
    if(sha256(readFileSync(e.source))!==e.sourceSha256)throw Error('Source changed: '+e.source);
    for(const f of [{target:e.target,sha256:e.sha256},...e.companions])if(sha256(readFileSync(containedPath(out,f.target)))!==f.sha256)throw Error('Output changed: '+f.target);
}
const groups=[
    {name:'textures',entries:art.entries.map(e=>({id:e.target.replace(/^assets\/([^/]+)\/textures\//,'$1:').replace(/\.png$/,''),kind:'texture',focus:e.scope||'Inspect source artwork at native scale, enlarged and repeated. Generated candidate; consumer rendering and visual approval pending.'}))},
    {name:'models',entries:generated.entries.filter(e=>e.status==='generated').map(e=>({id:e.target.replace(/^assets\/([^/]+)\/models\/(?:item|block)\//,'$1:').replace(/\.json$/,''),kind:'item',model:e.target.replace(/^assets\/([^/]+)\/models\//,'$1:').replace(/\.json$/,''),focus:'Inspect silhouette, texture mapping and inventory/hand transforms; Minosoft evidence remains pending.'}))}
];
const sheets=[];mkdirSync(join(batch,'cohorts'),{recursive:true});
for(const group of groups)for(let i=0;i<group.entries.length;i+=6){
    const id=`artwork-${group.name}-${String(i/6+1).padStart(3,'0')}`,cohortPath=join(batch,'cohorts',id+'.json');
    writeFileSync(cohortPath,JSON.stringify({schema:1,id,title:`Generated artwork · ${group.name} · ${i/6+1}`,description:'Retained imagegen artwork and mechanically sampled 16px candidates. These studio sheets do not grant consumer fidelity or visual approval.',entries:group.entries.slice(i,i+6)},null,2)+'\n');
    sheets.push({...await buildSheet({cohortPath,roots:[out],output:resolve('work/reviews',id+'.html')}),group:group.name});
}
writeFileSync(join(batch,'reviews.json'),JSON.stringify({schema:1,scope:'Portable studio evidence only',sheets},null,2)+'\n');
console.log(JSON.stringify({sheets:sheets.length,entries:sheets.reduce((n,s)=>n+s.entries,0),issues:sheets.reduce((n,s)=>n+s.issues,0)},null,2));
if(sheets.some(s=>s.issues))process.exitCode=1;
