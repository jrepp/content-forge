// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {recordConstructionCandidate,constructionProductionStatus} from './construction-production.mjs';
import {readFileSync,writeFileSync,mkdirSync,existsSync,renameSync,rmSync,readdirSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {repoRoot} from './config.mjs';
import {sha256,containedPath} from './asset-files.mjs';
import {planConstruction,validateConstructionCatalog,constructionMaterial,selectedModels} from '../producers/model/construction-plan.mjs';
import {compileConstruction} from '../producers/model/construction-compiler.mjs';
import {loadTextureCore,seedFromPath} from '../producers/lib/texture-core.mjs';
import {isConstructionRaster,generateConstructionRaster} from '../producers/raster/construction-materials.mjs';
import {encodePNG} from '../producers/raster/png.mjs';
import {resourceTarget} from './review/resolve.mjs';
import {auditPack} from './audit.mjs';
const json=v=>JSON.stringify(v,null,2)+'\n';
const read=p=>JSON.parse(readFileSync(p));
const jsonBytes=v=>Buffer.from(json(v));
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function publishFiles(output,files,validate=null) {
    if(existsSync(output)) {
        const found=[];const walk=(dir,prefix='')=>{for(const f of readdirSync(dir,{withFileTypes:true})){const rel=prefix+f.name;if(f.isSymbolicLink())throw new Error('Candidate contains a symbolic link');if(f.isDirectory())walk(join(dir,f.name),rel+'/');else found.push(rel);}};walk(output);
        if(found.length!==files.size)throw new Error('Immutable candidate file inventory changed');
        for(const [name,bytes] of files)if(sha256(readFileSync(containedPath(output,name)))!==sha256(bytes))throw new Error(`Immutable candidate changed: ${name}`);
        validate?.(output);
        return;
    }
    const pending=output+`.candidate-${process.pid}`;if(existsSync(pending))throw new Error('A candidate staging directory already exists');
    mkdirSync(pending,{recursive:true});
    try {for(const [name,bytes] of files){const p=containedPath(pending,name);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,bytes);}validate?.(pending);renameSync(pending,output);}
    finally {if(existsSync(pending))rmSync(pending,{recursive:true,force:true});}
}
export function createConstructionPlan({queuePath,catalogPath,pack=null,feedbackPath=null,designPath=null}) {
    const queue=read(queuePath),catalog=read(catalogPath),feedback=feedbackPath?read(feedbackPath):{entries:[]},design=designPath?read(designPath):{assets:{}};
    const plan=planConstruction({queue,catalog,pack,feedback,design});
    return {...plan,inputs:{queue:{path:resolve(queuePath),sha256:sha256(readFileSync(queuePath))},catalog:{path:resolve(catalogPath),sha256:sha256(readFileSync(catalogPath))},
        ...(feedbackPath?{feedback:{path:resolve(feedbackPath),sha256:sha256(readFileSync(feedbackPath))}}:{}),
        ...(designPath?{design:{path:resolve(designPath),sha256:sha256(readFileSync(designPath))}}:{})}};
}
export function writeConstructionPlan(plan,outputRoot) {
    mkdirSync(outputRoot,{recursive:true});writeFileSync(join(outputRoot,'queue.json'),json(plan));
    const columns=['id','family','wood','action','status','priority','stateCombinations','blocked'];
    const csv=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
    writeFileSync(join(outputRoot,'queue.csv'),[columns.join(','),...plan.jobs.map(j=>columns.map(k=>csv(Array.isArray(j[k])?j[k].join('; '):j[k])).join(','))].join('\n')+'\n');
    const rows=plan.jobs.map(j=>`<tr><td>${escape(j.id)}</td><td>${escape(j.family)}</td><td>${escape(j.action)}</td><td>${escape(j.status)}</td><td>${j.priority}</td><td>${j.stateCombinations}</td><td>${escape(j.dependsOn.join(', '))}</td><td>${escape(j.blocked.join('; '))}</td></tr>`).join('\n');
    writeFileSync(join(outputRoot,'index.html'),`<!doctype html><meta charset="utf-8"><title>Construction work queue</title><style>body{font:15px system-ui;margin:28px;background:#171c23;color:#eee}table{border-collapse:collapse;width:100%}td,th{padding:9px;border-bottom:1px solid #46505c;text-align:left}input{padding:10px;width:420px}a{color:#9ed4ff}</style><h1>Construction work queue</h1><p>${escape(plan.qualification)}</p><p>${escape(json(plan.counts))}</p><p><a href="queue.json">Properties and dependency graph</a> · <a href="queue.csv">Construction CSV</a></p><input id="filter" placeholder="Filter family, status or asset"><table><thead><tr>${['Asset','Family','Action','Status','Priority','States','Shared dependencies','Blocked by'].map(x=>'<th>'+x+'</th>').join('')}</tr></thead><tbody>${rows}</tbody></table><script>document.getElementById('filter').addEventListener('input',e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('tbody tr').forEach(r=>r.hidden=!r.textContent.toLowerCase().includes(q))})</script>\n`);
}
export function constructionStatus(plan,latest) {
    const p=read(join(latest.output,'provenance.json'));
    if(p.planHash!==sha256(json(plan))||p.queueFingerprint!==plan.queueFingerprint||p.catalogHash!==plan.catalogHash)throw new Error('Staged candidate belongs to different construction inputs');
    const audit=auditPack(latest.output);if(audit.issues.length)throw new Error('Staged candidate bytes/references changed');
    const staged=new Set(p.members),jobs=plan.jobs.map(j=>staged.has(j.id)&&j.status==='ready'?{...j,status:'staged-awaiting-review',candidate:{output:latest.output,fingerprint:latest.fingerprint}}:j);
    return {...plan,qualification:'Execution view; staged assets require consumer validation and explicit visual approval',jobs,
        counts:{...plan.counts,ready:jobs.filter(j=>j.status==='ready').length,stagedAwaitingReview:jobs.filter(j=>j.status==='staged-awaiting-review').length}};
}
async function materialSet(wood,catalog,cacheRoot,profile=constructionMaterial(catalog,wood)) {
    const policy=catalog.materialPolicy;
    if(!profile)throw new Error(`No material profile: ${wood}`);
    const corePath=process.env.FORGE_TEXTURE_CORE?resolve(process.env.FORGE_TEXTURE_CORE):fileURLToPath(new URL('../producers/vendor/blockbench/texture_gen.js',import.meta.url));
    const referenceHashes=Object.fromEntries(profile.references.map(p=>[p,sha256(readFileSync(containedPath(repoRoot,p)))]));
    const generation={recipe:profile.recipe,texture:profile.texture,paletteRgb:profile.paletteRgb,size:policy.size,normal:policy.normal,specular:policy.specular,
        ...(profile.recipe==='leaves'?{foliagePolicy:{opacity:profile.opacity,tint:profile.tint,neutralBase:profile.neutralBase}}:{}),...(isConstructionRaster(profile)?{surface:profile.surface,constructionRecipe:sha256(readFileSync(join(repoRoot,'producers/raster/construction-materials.mjs')))}:{}),seed:seedFromPath(profile.texture),core:sha256(readFileSync(corePath)),encoder:sha256(readFileSync(join(repoRoot,'producers/raster/png.mjs'))),node:process.version,zlib:process.versions.zlib};
    const identity={generation,profile,references:referenceHashes};
    const key=sha256(json(generation)),output=join(cacheRoot,key),files=new Map();
    if(existsSync(output)) {
        const manifest=read(join(output,'material.json'));
        if(manifest.key!==key||sha256(json(manifest.identity?.generation))!==sha256(json(generation)))throw new Error('Material cache identity mismatch');
        if(!Array.isArray(manifest.targets)||manifest.targets.length!==3)throw new Error('Incomplete material cache');
        for(const t of manifest.targets){const bytes=readFileSync(containedPath(output,t.target));if(sha256(bytes)!==t.sha256)throw new Error('Material cache bytes changed');files.set(t.target,bytes);}
        return {key,files,identity,reused:true};
    }
    const {core}=await loadTextureCore();
    if(!isConstructionRaster(profile)&&JSON.stringify((profile.recipe==='leaves'?core.LEAVES:core.WOODS)?.[wood])!==JSON.stringify(profile.paletteRgb))throw new Error('Declared palette does not match the retained recipe; update the recipe instead of silently ignoring properties');
    const base=`assets/minecraft/textures/block/${profile.texture}`;
    if(!isConstructionRaster(profile)&&core.classify(base+'.png')!==profile.recipe)throw new Error('Material recipe/classification mismatch');
    const image=isConstructionRaster(profile)?generateConstructionRaster(profile,{seed:seedFromPath(profile.texture),size:policy.size}):core.generateTexture({family:profile.recipe,target:base+'.png',seed:seedFromPath(profile.texture),size:policy.size});
    if(profile.recipe==='leaves'&&profile.tint==='consumer-foliage'){
        const luma=c=>c[0]*0.2126+c[1]*0.7152+c[2]*0.0722,reference=luma(profile.paletteRgb);
        for(let i=0;i<image.data.length;i+=4)if(image.data[i+3]){const value=Math.max(0,Math.min(255,Math.round(luma(image.data.subarray(i,i+3))/reference*profile.neutralBase)));image.data[i]=image.data[i+1]=image.data[i+2]=value;}
    }
    files.set(base+'.png',encodePNG(image.width,image.height,image.data));
    for(const [suffix,rgba] of [['_n',policy.normal],['_s',policy.specular]]) {
        const data=new Uint8Array(policy.size*policy.size*4);for(let i=0;i<data.length;i+=4){data.set(rgba,i);if(profile.opacity==='cutout')data[i+3]=image.data[i+3];}
        files.set(base+suffix+'.png',encodePNG(policy.size,policy.size,data));
    }
    const targets=[...files].map(([target,b])=>({target,sha256:sha256(b)}));
    publishFiles(output,new Map([...files,['material.json',jsonBytes({schema:1,key,identity,targets})]]));
    return {key,files,identity,reused:false};
}
export async function buildConstructionCandidate({plan,catalog,family,limit=2,outputRoot,cacheRoot,includeRelatedItems=false,members=null}) {
    validateConstructionCatalog(catalog);
    if(plan.catalogHash!==sha256(JSON.stringify(catalog)))throw new Error('Construction catalog changed since planning');
    if(!Number.isInteger(limit)||limit<1||limit>6)throw new Error('Review batches must contain 1–6 assets');
    for(const input of Object.values(plan.inputs||{}))if(sha256(readFileSync(input.path))!==input.sha256)throw new Error('Construction demand/input changed; re-plan');
    if(members&&(!Array.isArray(members)||members.length>limit||new Set(members).size!==members.length))throw new Error('Explicit cohort members exceed the review limit or repeat');
    const wanted=members?.map(m=>m.includes(':')?m:`minecraft:${m}`);
    const selected=plan.jobs.filter(j=>j.status==='ready'&&j.action==='instantiate-family'&&j.family===family&&(!wanted||wanted.includes(j.id))).slice(0,limit);
    if(wanted&&selected.length!==wanted.length)throw new Error('Explicit member is not a ready demanded asset of this family');
    if(!selected.length)throw new Error('No ready jobs for this construction family');
    const compiled=compileConstruction(selected,catalog),files=new Map([...compiled.files].map(([target,obj])=>[target,jsonBytes(obj)]));
    const derived=includeRelatedItems?plan.jobs.filter(j=>j.status==='ready'&&j.action==='reuse-consumer-block-model'&&compiled.files.has(`assets/minecraft/models/block/${j.name}.json`)).slice(0,6-selected.length):[];
    for(const job of [...selected,...derived])for(const [target,h] of Object.entries(job.inspection?.inputs||{}))if(sha256(readFileSync(containedPath(plan.pack,target)))!==h)throw new Error('Consumer model changed; re-plan');
    for(const job of derived)files.set(`assets/minecraft/models/item/${job.name}.json`,jsonBytes({parent:`minecraft:block/${job.name}`}));
    let generatedMaterials=0,reusedMaterials=0;const materialInputs={};
    for(const request of compiled.materialRequests) {
        const {wood,key,profile}=request;
        const material=await materialSet(wood,catalog,cacheRoot,profile);material.reused?reusedMaterials++:generatedMaterials++;
        materialInputs[key]={key:material.key,identity:material.identity};for(const [target,bytes] of material.files)files.set(target,bytes);
    }
    files.set('pack.mcmeta',jsonBytes({pack:{pack_format:22,description:`Content-forge ${family} structural candidate; unapproved`}}));
    const sourceNames=['scripts/construction-production.mjs','scripts/construction.mjs','scripts/asset-files.mjs','scripts/audit.mjs','scripts/review/resolve.mjs','scripts/review/uv-lock.mjs','producers/model/construction-plan.mjs','producers/model/construction-compiler.mjs','producers/model/wood-structure.mjs','producers/model/semantics.mjs','producers/model/panel-layouts.mjs','producers/lib/texture-core.mjs','producers/raster/png.mjs','producers/raster/construction-materials.mjs'];
    const sources={};for(const name of sourceNames){const bytes=readFileSync(join(repoRoot,name));sources[name]=sha256(bytes);files.set('source-inputs/'+name,bytes);}
    for(const input of compiled.sourceInputs){const bytes=readFileSync(containedPath(repoRoot,input.path));if(sha256(bytes)!==input.sha256)throw new Error('Authored geometry changed during build');sources[input.path]=input.sha256;files.set('source-inputs/'+input.path,bytes);}
    for(const material of Object.values(materialInputs))for(const [name,h] of Object.entries(material.identity.references)) {
        const bytes=readFileSync(containedPath(repoRoot,name));if(sha256(bytes)!==h)throw new Error('Material reference changed during build');
        files.set('source-inputs/'+name,bytes);
    }
    const textureCorePath=process.env.FORGE_TEXTURE_CORE?resolve(process.env.FORGE_TEXTURE_CORE):fileURLToPath(new URL('../producers/vendor/blockbench/texture_gen.js',import.meta.url));
    files.set('source-inputs/texture-core.js',readFileSync(textureCorePath));
    files.set('source-inputs/construction.json',jsonBytes(catalog));files.set('source-inputs/plan.json',jsonBytes(plan));
    for(const [name,input] of Object.entries(plan.inputs||{}))files.set(`source-inputs/${name}-snapshot.json`,readFileSync(input.path));
    const targets=[...files].filter(([t])=>t.startsWith('assets/')||t==='pack.mcmeta').map(([target,bytes])=>({target,sha256:sha256(bytes),producer:'content-forge',recipe:target.endsWith('.png')?'construction:shared-material-v1':'construction:property-template-v1'})).sort((a,b)=>a.target.localeCompare(b.target));
    const provenance={schema:1,producer:'content-forge',status:'candidate',queueFingerprint:plan.queueFingerprint,catalogHash:plan.catalogHash,
        planHash:sha256(json(plan)),members:[...compiled.assets,...derived.map(j=>j.id)],derivedItems:derived.map(j=>({id:j.id,parent:`minecraft:block/${j.name}`,method:'Inherit the material cube already required by this cohort; no additional geometry or texture generation'})),uniqueGeometry:compiled.uniqueGeometry,materialInputs,sources,
        consumedProperties:['geometry family','material bindings/channel policy','visual state dimensions','non-visual state dimensions','item inheritance'],
        designGuidanceScope:'Retained design text is review guidance; only structured catalog fields and named recipes are interpreted by the compiler.',
        qualification:'Property/structural candidate; not visual approval. Interpret remaining design/review guidance through consumer captures.',targets};
    files.set('provenance.json',jsonBytes(provenance));
    const fingerprint=sha256(json([...files].sort(([a],[b])=>a.localeCompare(b)).map(([t,b])=>[t,sha256(b)])));
    const output=join(outputRoot,fingerprint);publishFiles(output,files,path=>{const audit=auditPack(path);if(audit.issues.length)throw new Error(json(audit.issues));});
    return {schema:1,output,fingerprint,members:provenance.members,derivedItems:derived.length,assetFiles:targets.filter(t=>t.target.startsWith('assets/')).length,
        uniqueGeometry:compiled.uniqueGeometry.length,materialProfiles:compiled.materialRequests.length,generatedMaterials,reusedMaterials,
        qualification:'Candidate; requires consumer and explicit visual review'};
}

export async function buildRetainedConstructionCandidate({plan,catalog,members,outputRoot}) {
    validateConstructionCatalog(catalog);
    if(plan.catalogHash!==sha256(JSON.stringify(catalog))||!plan.pack||!Array.isArray(members)||!members.length||members.length>6||new Set(members).size!==members.length)throw new Error('Invalid retained cohort or stale catalog');
    for(const input of Object.values(plan.inputs||{}))if(sha256(readFileSync(input.path))!==input.sha256)throw new Error('Retained input changed; re-plan');
    const selected=members.map(id=>plan.jobs.find(j=>j.id===id));
    if(selected.some(j=>!j||!['reuse-consumer-block-model','consumer-review'].includes(j.action)||j.inspection?.status!=='structural-candidate'))throw new Error('Retain only qualified demanded consumer models');
    const files=new Map(),consumerInputs={},pending=selected.flatMap(j=>Object.keys(j.inspection.inputs));
    const reference=(id,kind)=>{if(!id||id.startsWith('#')||id.startsWith('minecraft:builtin/'))return;pending.push(resourceTarget(id,kind));};
    while(pending.length){
        const target=pending.pop();if(files.has(target))continue;if(files.size>=2048)throw new Error('Retained closure exceeds 2048 assets');
        const bytes=readFileSync(containedPath(plan.pack,target));consumerInputs[target]=sha256(bytes);files.set(target,bytes);
        if(target.endsWith('.json')){
            const value=JSON.parse(bytes);
            if(target.includes('/models/')){
                reference(value.parent,'models');for(const t of Object.values(value.textures||{}))reference(t,'textures');
                for(const e of value.elements||[])for(const face of Object.values(e.faces||{}))reference(face.texture,'textures');
                for(const o of value.overrides||[])reference(o.model,'models');
            }else if(target.includes('/blockstates/'))for(const apply of [...Object.values(value.variants||{}),...(value.multipart||[]).map(p=>p.apply)].flat())reference(apply.model,'models');
        }else if(target.endsWith('.png')&&!/_[ns]\.png$/.test(target))for(const suffix of ['_n','_s']){const side=target.replace(/\.png$/,suffix+'.png');if(existsSync(containedPath(plan.pack,side)))pending.push(side);}
    }
    for(const j of selected){
        for(const [t,h] of Object.entries(j.inspection.inputs))if(consumerInputs[t]!==h)throw new Error('Qualified consumer model changed');
        const rootModel=`assets/minecraft/models/block/${j.name}.json`;
        if(!files.has(rootModel)){
            if(j.family!=='planks')throw new Error('Retained item requires a qualified root model');
            const state=JSON.parse(files.get(`assets/minecraft/blockstates/${j.name}.json`)),models=selectedModels(state,{});
            if(models.length!==1)throw new Error('Cannot alias an ambiguous retained cube');files.set(rootModel,jsonBytes({parent:models[0].model}));
        }
        files.set(`assets/minecraft/models/item/${j.name}.json`,jsonBytes({parent:`minecraft:block/${j.name}`}));
    }
    for(const [t,h] of Object.entries(consumerInputs))if(sha256(readFileSync(containedPath(plan.pack,t)))!==h)throw new Error('Consumer closure changed during retention');
    files.set('pack.mcmeta',jsonBytes({pack:{pack_format:22,description:'Retained qualified construction models and derived block items; unapproved'}}));
    files.set('source-inputs/consumer-provenance.json',readFileSync(join(plan.pack,'provenance.json')));
    files.set('source-inputs/plan.json',jsonBytes(plan));files.set('source-inputs/construction.json',jsonBytes(catalog));
    files.set('source-inputs/scripts/construction.mjs',readFileSync(new URL(import.meta.url)));
    const targets=[...files].filter(([t])=>t.startsWith('assets/')||t==='pack.mcmeta').map(([target,bytes])=>({target,sha256:sha256(bytes),producer:target.includes('/models/item/')?'content-forge':'retained-consumer',recipe:target.includes('/models/item/')?'construction:derive-qualified-block-item':'construction:retain-qualified-dependency'})).sort((a,b)=>a.target.localeCompare(b.target));
    const p={schema:1,producer:'content-forge',status:'candidate',method:'retain-qualified-consumer-model',queueFingerprint:plan.queueFingerprint,catalogHash:plan.catalogHash,planHash:sha256(json(plan)),members,consumerInputs,consumer:plan.pack,qualification:'Retained local consumer dependencies; derived items need current-byte review. Original source stack attribution is archived; not a redistribution approval.',targets};
    files.set('provenance.json',jsonBytes(p));const fingerprint=sha256(json([...files].sort(([a],[b])=>a.localeCompare(b)).map(([t,b])=>[t,sha256(b)]))),output=join(outputRoot,fingerprint);
    publishFiles(output,files,path=>{if(auditPack(path).issues.length)throw new Error('Retained dependency closure is incomplete');});
    return {schema:1,output,fingerprint,members,method:p.method,derivedItems:members.length,assetFiles:targets.filter(t=>t.target.startsWith('assets/')).length,generatedMaterials:0,reusedMaterials:0,qualification:p.qualification};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
    const [command,...args]=process.argv.slice(2),opt=(key,fallback)=>{const i=args.indexOf(key);return i<0?fallback:args[i+1];};
    const output=resolve(opt('--output','work/construction'));
    if(command==='plan') {
        const plan=createConstructionPlan({queuePath:resolve(opt('--queue','work/queue.json')),catalogPath:resolve(opt('--catalog','recipes/construction.json')),pack:opt('--pack',null),feedbackPath:resolve(opt('--feedback','db/visual-feedback.json')),designPath:resolve(opt('--design','db/design-properties.json'))});
        writeConstructionPlan(plan,output);console.log(json({output,...plan.counts}));
    } else if(command==='build') {
        const plan=read(resolve(opt('--plan','work/construction/queue.json'))),catalog=read(resolve(opt('--catalog','recipes/construction.json')));
        const result=await buildConstructionCandidate({plan,catalog,family:opt('--family','slab'),limit:Number(opt('--limit','2')),outputRoot:join(output,'candidates'),cacheRoot:join(output,'materials'),includeRelatedItems:args.includes('--with-related-items'),members:opt('--members',null)?.split(',')});
        mkdirSync(output,{recursive:true});recordConstructionCandidate(output,result);writeFileSync(join(output,'latest.json'),json(result));console.log(json(result));
    } else if(command==='status') {
        const plan=read(resolve(opt('--plan',join(output,'queue.json')))),latest=read(join(output,'latest.json'));
        const view=existsSync(join(output,'production.json'))?constructionProductionStatus(plan,read(resolve(opt('--catalog','recipes/construction.json'))),read(join(output,'production.json'))):constructionStatus(plan,latest);writeConstructionPlan(view,join(output,'progress'));console.log(json(view.counts));
    } else throw new Error('Usage: construction.mjs plan|build|status [--queue FILE] [--pack CONSUMER_PACK] [--family NAME] [--limit 1..6]');
}
