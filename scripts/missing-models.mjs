// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Bounded generation from a retained missing-status snapshot. Never replaces assets.
import {readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync} from 'node:fs';
import {join, dirname, resolve} from 'node:path';
import {loadConfig} from './config.mjs';
import {resolveCohort} from './review/resolve.mjs';
import {sha256, containedPath} from './asset-files.mjs';
import {cube, cross} from '../producers/model/survival.mjs';
import {loadTextureCore, seedFromPath} from '../producers/lib/texture-core.mjs';
import {encodePNG, decodePNG} from '../producers/raster/png.mjs';

const args=process.argv.slice(2), input=resolve(args.find(a=>!a.startsWith('--')) || 'work/missing-models/20261209/input.json');
const queuePath=resolve(args.find(a=>a.startsWith('--queue='))?.slice(8) || 'work/queue.json');
const build=args.includes('--build'), batch=dirname(input), stage=join(batch,'pack'), out=loadConfig().outDir;
const snapshot=JSON.parse(readFileSync(input));
const queue=JSON.parse(readFileSync(queuePath));
if(snapshot.queueFingerprint!==queue.fingerprint) throw new Error('Queue changed; retain a new input snapshot');
const current=new Set(queue.entries.map(e=>e.target));
const generatedDisplay=JSON.parse(readFileSync('producers/blockbench/items/ingots/family.json')).display;
const directions=['down','up','north','south','west','east'];
const box=(textures)=>({from:[0,0,0],to:[16,16,16],faces:Object.fromEntries(directions.map(d=>[d,{texture:'#'+textures[d],cullface:d}]))});
const blockDisplay={gui:{rotation:[30,225,0],translation:[0,0,0],scale:[0.625,0.625,0.625]},ground:{translation:[0,3,0],scale:[0.25,0.25,0.25]},fixed:{scale:[0.5,0.5,0.5]},thirdperson_righthand:{rotation:[75,45,0],translation:[0,2.5,0],scale:[0.375,0.375,0.375]},firstperson_righthand:{rotation:[0,45,0],scale:[0.4,0.4,0.4]}};
function blockModel(name) {
    if(name==='block') return {display:blockDisplay};
    if(name==='cube') return {parent:'minecraft:block/block',textures:{particle:'#down'},elements:[box(Object.fromEntries(directions.map(d=>[d,d])))]};
    if(name==='cube_all') return {parent:'minecraft:block/cube',textures:Object.fromEntries([...directions,'particle'].map(d=>[d,'#all']))};
    if(name==='cube_column') return {parent:'minecraft:block/cube',textures:{down:'#end',up:'#end',north:'#side',south:'#side',east:'#side',west:'#side',particle:'#side'}};
    if(name==='orientable') return {parent:'minecraft:block/cube',textures:{bottom:'#top',down:'#bottom',up:'#top',north:'#front',south:'#side',east:'#side',west:'#side',particle:'#side'}};
    if(name==='cross') {const m=cross('unused');m.textures={particle:'#cross'};for(const e of m.elements)for(const f of Object.values(e.faces))f.texture='#cross';return m;}
    if(['bedrock','netherrack'].includes(name)) return {...cube(name),display:blockDisplay};
    if(['crimson_nylium','warped_nylium'].includes(name)) return {...cube(name+'_side',name,'netherrack'),display:blockDisplay};
    if(name==='lily_pad') return {ambientocclusion:false,textures:{pad:'minecraft:block/lily_pad',particle:'#pad'},elements:[{from:[0,0.25,0],to:[16,0.25,16],shade:false,faces:{up:{texture:'#pad',uv:[0,0,16,16],tintindex:0},down:{texture:'#pad',uv:[0,0,16,16],tintindex:0}}}]};
    return null;
}
const templates=new Set(['block','cube','cube_all','cube_column','orientable','cross']);
const special=/^(?:bow|crossbow|fishing_rod|shield|trident|clock|compass|recovery_compass|spyglass|bundle|filled_map|map|potion|splash_potion|lingering_potion|tipped_arrow|firework_star|leather_(?:helmet|chestplate|leggings|boots|horse_armor))$/;
const exists=t=>existsSync(containedPath(stage,t))||existsSync(containedPath(out,t));
const rows=[];
const raster=new Map();
const {core}=await loadTextureCore();
const rasterFamilies=new Set(['tool','ingot','nugget','gem','mineral','dust','seeds','rod']);
function makeItemTexture(target) {
    if(existsSync(containedPath(out,target)))return;
    const family=core.classify(target);
    if(!rasterFamilies.has(family))return;
    const image=core.generateTexture({family,target,seed:seedFromPath(target),size:16});
    const bytes=encodePNG(image.width,image.height,image.data);
    const decoded=decodePNG(bytes);
    if(decoded.width!==16||decoded.height!==16)throw new Error('Invalid raster dimensions');
    const path=containedPath(stage,target);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,bytes);
    raster.set(target,{target,producer:'texture-gen',recipe:family,sha256:sha256(bytes)});
}
mkdirSync(stage,{recursive:true});
for(const asset of snapshot.assets) {
    const {target}=asset, name=target.split('/').at(-1).replace(/\.json$/,'');
    const row={target,inCurrentQueue:current.has(target),status:'blocked',recipe:null};
    rows.push(row);
    if(existsSync(containedPath(out,target))) {row.status='existing';row.reason='Preserved existing output';continue;}
    let model;
    if(asset.category==='block') {
        model=blockModel(name); row.recipe='explicit-block:'+name;
        if(!model){row.reason='Needs a dedicated parameterized model authoring method';continue;}
    } else if(asset.category==='item') {
        if(name==='air') {model={};row.recipe='empty-air';}
        else if(special.test(name)) {row.reason='Requires predicate, tint/layer, or special renderer support';continue;}
        else {
            // Prefer inventory geometry for fences/walls/buttons rather than a placed post.
            const inventory=`assets/minecraft/models/block/${name}_inventory.json`;
            const block=`assets/minecraft/models/block/${name}.json`;
            const sprite=`assets/minecraft/textures/item/${name}.png`;
            makeItemTexture(sprite);
            if(exists(inventory)) {model={parent:`minecraft:block/${name}_inventory`};row.recipe='derived-inventory';}
            else if(exists(block)&&!/(?:_door|_sign|_hanging_sign|_bed|_shulker_box)$/.test(name)&&name!=='shulker_box') {
                model={parent:`minecraft:block/${name}`};row.recipe='derived-block';
            } else if(exists(sprite)) {model={parent:'minecraft:builtin/generated',textures:{layer0:`minecraft:item/${name}`},display:generatedDisplay};row.recipe='existing-item-sprite';}
            else {row.reason='Missing retained item artwork or a usable block/inventory model';continue;}
        }
    } else {row.reason='Unsupported asset kind';continue;}
    const dest=containedPath(stage,target);mkdirSync(dirname(dest),{recursive:true});
    writeFileSync(dest,JSON.stringify(model,null,2)+'\n');
    if(!templates.has(name)||asset.category!=='block') {
        const entry={id:`minecraft:${name}`,kind:'item',model:`minecraft:${asset.category}/${name}`};
        const resolved=resolveCohort({schema:1,id:'missing-model-check',entries:[entry]},[out,stage]).entries[0];
        if(resolved.issues.length) {unlinkSync(dest);row.reason=resolved.issues.join('; ');continue;}
        if(name!=='air'&&!resolved.views.some(v=>v.models.some(m=>m.elements?.length||m.layers?.length))) {unlinkSync(dest);row.reason='Resolved model has no renderable geometry';continue;}
        row.dependencies=resolved.dependencies;row.warnings=resolved.warnings;
    }
    row.status='staged';row.sha256=sha256(readFileSync(dest));
}
// Validate shared templates with actual slot bindings, including the parent chain.
for(const name of templates) {
    const target=`assets/minecraft/models/block/${name}.json`;
    const row=rows.find(r=>r.target===target&&r.status==='staged');if(!row)continue;
    const slots=Object.fromEntries([...directions,'all','side','end','top','bottom','front','cross'].map(k=>[k,'minecraft:block/oak_planks']));
    const probe='assets/minecraft/models/item/forge_template_probe.json';
    writeFileSync(containedPath(stage,probe),JSON.stringify({parent:`minecraft:block/${name}`,textures:slots}));
    const result=resolveCohort({schema:1,id:'template-probe',entries:[{id:'minecraft:forge_template_probe',kind:'item'}]},[out,stage]).entries[0];
    unlinkSync(containedPath(stage,probe));
    if(result.issues.length)throw new Error(`${name}: ${result.issues.join('; ')}`);
    row.validation='Parameterized template with bound slots; block is a display-only root';
}
if(build) {
    const p=join(out,'.producers.json'), producers=JSON.parse(readFileSync(p));
    const used=new Set(rows.filter(r=>r.status==='staged').flatMap(r=>(r.dependencies||[]).map(d=>d.target)));
    const textures=[...raster.values()].filter(r=>used.has(r.target));
    // Preflight the entire promotion before writing any asset.
    for(const r of [...textures,...rows.filter(r=>r.status==='staged')])if(existsSync(containedPath(out,r.target)))throw new Error('Concurrent output: '+r.target);
    for(const r of [...textures,...rows.filter(r=>r.status==='staged')]) {
        const dest=containedPath(out,r.target);mkdirSync(dirname(dest),{recursive:true});
        writeFileSync(dest,readFileSync(containedPath(stage,r.target)),{flag:'wx'});
        producers[r.target]={producer:r.producer || 'missing-models',recipe:r.recipe};r.status='generated';
    }
    writeFileSync(p,JSON.stringify(producers)+'\n');
}
const counts=rows.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{});
const report={schema:1,input,inputSha256:sha256(readFileSync(input)),generatedAt:new Date().toISOString(),scope:'Model generation and local dependency checks; no consumer or visual approval',stage,out,counts,raster:[...raster.values()],entries:rows};
writeFileSync(join(batch,build?'generation.json':'plan.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({counts,report:join(batch,build?'generation.json':'plan.json')},null,2));
