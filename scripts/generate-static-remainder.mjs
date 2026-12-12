// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {loadConfig} from './config.mjs';
import {sha256,containedPath} from './asset-files.mjs';
import {resolveCohort} from './review/resolve.mjs';
import {staticRemainderRecipe} from '../producers/model/static-remainder.mjs';
import {buildSheet} from './review-sheet.mjs';

const batch=resolve(process.argv.find(a=>a.startsWith('--batch='))?.slice(8)||'work/missing-models/static-20261209');
const build=process.argv.includes('--build'),out=loadConfig().outDir,stage=join(batch,'pack');
const inputPath=join(batch,'input.json'),input=JSON.parse(readFileSync(inputPath));
const queue=JSON.parse(readFileSync('work/queue.json'));
if(input.queueFingerprint!==queue.fingerprint)throw Error('Queue changed; retain a new snapshot');
const sourceRoot='producers/blockbench/torch-templates-v2';
const provenance=JSON.parse(readFileSync(join(sourceRoot,'source-provenance.json')));
for(const f of [{path:provenance.source,sha256:provenance.sourceSha256},...provenance.exports])
    if(sha256(readFileSync(f.path))!==f.sha256)throw Error('Authored torch input changed: '+f.path);
const torchModels=Object.fromEntries(provenance.exports.map(e=>[e.path.split('/').at(-1).replace(/\.json$/,''),JSON.parse(readFileSync(e.path))]));
const display=JSON.parse(readFileSync('producers/blockbench/items/ingots/family.json')).display;
const probeTexture='minecraft:block/forge_torch_v1';
const rows=[],reviews=[];
mkdirSync(stage,{recursive:true});
for(const asset of input.assets){
    const row={target:asset.target,inCurrentQueue:asset.inCurrentQueue,status:'blocked',reason:asset.reason};rows.push(row);
    const dest=containedPath(out,asset.target);
    if(existsSync(dest)){row.status='existing';row.sha256=sha256(readFileSync(dest));delete row.reason;continue;}
    const recipe=staticRemainderRecipe(asset,{torchModels,display});if(!recipe)continue;
    const path=containedPath(stage,asset.target);mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,JSON.stringify(recipe.model,null,2)+'\n');
    const name=asset.target.split('/').at(-1).replace(/\.json$/,'');
    let model=asset.target.replace(/^assets\/([^/]+)\/models\//,'$1:').replace(/\.json$/,'');
    if(recipe.parameterized){
        model='minecraft:item/forge_'+name+'_review';
        const proxy=`assets/minecraft/models/item/forge_${name}_review.json`;
        const proxyPath=containedPath(stage,proxy);mkdirSync(dirname(proxyPath),{recursive:true});
        writeFileSync(proxyPath,JSON.stringify({parent:`minecraft:block/${name}`,textures:{torch:probeTexture},display}));
        row.probe={target:proxy,model,texture:probeTexture};
    }
    const entry={id:'minecraft:'+name,kind:'item',model,focus:recipe.parameterized?'Inspect original shaft, cutout flame, mounting and UVs; template slot is bound only in this review proxy.':'Inventory sprite only; placed block, held-item and consumer shader behavior require separate checks.'};
    const checked=resolveCohort({schema:1,id:'static-remainder-check',entries:[entry]},[out,stage]).entries[0];
    if(checked.issues.length)throw Error(`${asset.target}: ${checked.issues.join('; ')}`);
    if(!checked.views.some(v=>v.models.some(m=>m.elements?.length||m.layers?.length)))throw Error('Empty model: '+asset.target);
    Object.assign(row,{status:'staged',recipe:recipe.recipe,sha256:sha256(readFileSync(path)),dependencies:checked.dependencies,warnings:checked.warnings});delete row.reason;
    reviews.push(entry);
}
// Check every collision before promotion; existing assets are always preserved.
if(build){
    for(const row of rows.filter(r=>r.status==='staged'))if(existsSync(containedPath(out,row.target)))throw Error('Concurrent output: '+row.target);
    const lineagePath=join(out,'.producers.json'),lineage=JSON.parse(readFileSync(lineagePath));
    for(const row of rows.filter(r=>r.status==='staged')){
        const dest=containedPath(out,row.target);mkdirSync(dirname(dest),{recursive:true});
        writeFileSync(dest,readFileSync(containedPath(stage,row.target)),{flag:'wx'});
        lineage[row.target]={producer:'static-remainder',recipe:row.recipe,...(row.probe?{source:provenance.source,source_sha256:provenance.sourceSha256}:{})};row.status='generated';
    }
    writeFileSync(lineagePath,JSON.stringify(lineage)+'\n');
}
const sheets=[];
for(let i=0;i<reviews.length;i+=6){
    const id='static-remainder-'+String(i/6+1).padStart(2,'0'),cohortPath=join(batch,id+'.json');
    writeFileSync(cohortPath,JSON.stringify({schema:1,id,title:'Original static model candidates',description:'Forge-authored content. Templates are bound with review-only proxies; in-game behavior and visual approval remain pending.',entries:reviews.slice(i,i+6)},null,2)+'\n');
    sheets.push(await buildSheet({cohortPath,roots:[out,stage],output:resolve('work/reviews',id+'.html')}));
}
if(sheets.some(s=>s.issues))throw Error('Review issues');
const counts=rows.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{});
writeFileSync(join(batch,build?'generation.json':'plan.json'),JSON.stringify({schema:1,input:inputPath,inputSha256:sha256(readFileSync(inputPath)),queueFingerprint:queue.fingerprint,generatedAt:new Date().toISOString(),scope:'Original static model candidates; no consumer evidence or human approval',counts,entries:rows,sheets},null,2)+'\n');
writeFileSync(join(batch,'remaining.json'),JSON.stringify({schema:1,total:rows.filter(r=>r.status==='blocked').length,entries:rows.filter(r=>r.status==='blocked')},null,2)+'\n');
console.log(JSON.stringify({batch,counts,sheets:sheets.length}));
