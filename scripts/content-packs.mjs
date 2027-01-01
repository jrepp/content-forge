// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync, readFileSync, readdirSync, lstatSync, realpathSync} from 'node:fs';
import {join, dirname, relative, isAbsolute} from 'node:path';
import {decodeStructure} from './worldgen.mjs';
import {measureAsset,assessModelBudget,DEFAULT_MODEL_BUDGET} from './asset-metrics.mjs';
import {containedPath,sha256} from './asset-files.mjs';

const check=(ok,message)=>{if(!ok)throw new Error(message);};
const idPattern=/^[a-z][a-z0-9_]{0,63}$/;
function readJSON(path) {check(lstatSync(path).size<=262144,'Content-pack document exceeds 256 KiB');return JSON.parse(readFileSync(path,'utf8'));}
function rootPath(root,value) {
    const path=containedPath(root,value);let ancestor=path;while(!existsSync(ancestor))ancestor=dirname(ancestor);
    const rel=relative(realpathSync(root),realpathSync(ancestor));check(!rel.startsWith('..') && !isAbsolute(rel),'Content-pack root escapes its owner');return path;
}
export function discoverContentPacks({repoRoot,outDir=join(repoRoot,'out')},onInvalid) {
    const result=[{id:'core',kind:'core',name:'Core content',root:repoRoot,resources:outDir,sources:join(repoRoot,'producers'),requests:null,namespaces:['minecraft'],modelBudget:DEFAULT_MODEL_BUDGET}];
    const packs=join(repoRoot,'packs');if(!existsSync(packs))return result;
    const entries=readdirSync(packs,{withFileTypes:true});check(entries.length<=256,'Too many content-pack directories');
    for(const entry of entries.sort((a,b)=>a.name.localeCompare(b.name))) {
        if(!entry.isDirectory())continue;
        const root=join(packs,entry.name),file=join(root,'content-pack.json');if(!existsSync(file))continue;
        try {
            check(!lstatSync(file).isSymbolicLink(),'Content-pack manifests cannot be symlinks');const m=readJSON(file);
            check(m.schema===1 && m.kind==='mod' && idPattern.test(m.id) && m.id!=='core','Invalid mod content-pack identity');
            check(typeof m.name==='string' && m.name.length>=1 && m.name.length<=120,'Invalid content-pack name');
            check(Array.isArray(m.namespaces) && m.namespaces.length>=1 && m.namespaces.length<=16 && m.namespaces.every(n=>idPattern.test(n)) && new Set(m.namespaces).size===m.namespaces.length,'Invalid mod namespaces');
            check(!result.some(p=>p.id===m.id),'Duplicate content-pack identity');
            check(!m.overrides || Array.isArray(m.overrides) && m.overrides.length<=512 && m.overrides.every(t=>typeof t==='string' && /^(assets|data)\//.test(t) && containedPath(root,t)),'Invalid explicit overrides');
            check(m.registers===undefined || typeof m.registers==='boolean','Invalid registration flag');
            const dependencies=m.assetDependencies || {};check(Object.keys(dependencies).length<=4096,'Too many pack dependency declarations');
            for(const [target,refs] of Object.entries(dependencies)) {containedPath(root,target);check(Array.isArray(refs)&&refs.length<=32,'Invalid asset dependencies');for(const ref of refs)containedPath(root,ref);}
            const reviewActors=m.reviewActors??{};
            for(const [site,actors] of Object.entries(reviewActors)){
                check(site.startsWith(m.id+':')&&Array.isArray(actors)&&actors.length<=64&&
                    actors.every(id=>typeof id==='string'&&idPattern.test(id)),'Invalid site review actors');
            }
            const generators=Object.entries(m.generators||{}).map(([prefix,file])=>{
                check(/^[a-z_]+\/[a-z0-9_.\/-]*$/.test(prefix),'Invalid generation prefix');
                return {prefix,file,path:rootPath(root,file)};
            }).sort((a,b)=>b.prefix.length-a.prefix.length);
            const javaSourceIndex=m.javaSourceIndex?rootPath(rootPath(root,m.sources),m.javaSourceIndex):null;
            result.push({registers:m.registers!==false,reviewActors,generators,javaSourceIndex,id:m.id,kind:m.kind,name:m.name,root,resources:rootPath(root,m.resources),sources:rootPath(root,m.sources),requests:rootPath(root,m.requests),namespaces:m.namespaces,overrides:m.overrides || [],dependencies,modelBudget:m.modelBudget || DEFAULT_MODEL_BUDGET,provenance:m.provenance?rootPath(rootPath(root,m.resources),m.provenance):null,sourceIndex:m.sourceIndex?rootPath(rootPath(root,m.sources),m.sourceIndex):null});
        } catch(error) {
            if(!onInvalid)throw error;
            onInvalid(entry.name,error);
        }
    }
    return result;
}
export function selectContentPack(config,id='core') {
    const pack=discoverContentPacks(config).find(p=>p.id===id);check(pack,`Unknown content pack: ${id}`);return pack;
}
export function catalogOptions(config,id='core') {
    return packCatalogOptions(config,selectContentPack(config,id));
}
/** Reference loader for mod packs. References into namespaces the pack does not own are
 *  resolved by the runtime host (vanilla assets or sibling packs in the composed stack),
 *  so they fail locally with a distinct marker instead of a misleading ENOENT. */
export function modLocalLoader(pack) {
    return ref=>{
        const ns=/^assets\/([^/]+)\//.exec(ref)?.[1];
        if(ns && !pack.namespaces.includes(ns))throw Object.assign(new Error('runtime-host namespace '+ns),{hostNamespace:ns});
        return readFileSync(containedPath(pack.resources,ref));
    };
}
export function packCatalogOptions(config,contentPack) {
    if(contentPack.kind==='core')return {...config,contentPack};
    const dir=join(config.packCatalogRoot??join(config.repoRoot,'.forge-workspace/packs'),contentPack.id);
    return {repoRoot:config.repoRoot,outDir:contentPack.resources,contentPack,
        path:join(dir,'catalog.sqlite'),indexPath:join(dir,'asset-index.db')};
}
export function scanModAssets(pack,{measure=true}={}) {
    check(pack.kind==='mod','Expected a mod content pack');const rows=[],stamps=[],sourceModels={};let visited=0;
    let published={};if(pack.provenance && existsSync(pack.provenance)){published=readJSON(pack.provenance).rigs || {};const p=lstatSync(pack.provenance);stamps.push(['provenance',p.size,p.mtimeMs]);}
    if(pack.sourceIndex && existsSync(pack.sourceIndex)) {
        const sourceIndex=readJSON(pack.sourceIndex);check(sourceIndex.schema===1 && sourceIndex.pack===pack.id,'Source inventory owner differs');
        for(const [id,row] of Object.entries({...sourceIndex.entities,...sourceIndex.gear})) {
            check(idPattern.test(id),'Invalid source family id');const path=rootPath(pack.sources,row.blockbench);check(existsSync(path),'Missing retained Blockbench source');
            const stat=lstatSync(path);stamps.push(['source:'+row.blockbench,stat.size,stat.mtimeMs]);const receipt=published[id];
            const studio=row.studio && receipt?.studioSha256 ? {path:row.studio,sha256:receipt.studioSha256,exports:receipt.exports}:null;
            sourceModels[id]={character:Object.hasOwn(sourceIndex.entities||{},id),path,studio,relative:row.blockbench,publishedSha256:published[id]?.sourceSha256};
        }
    }
    const java=new Map();
    if(pack.javaSourceIndex && existsSync(pack.javaSourceIndex)) {
        check(lstatSync(pack.javaSourceIndex).size<=8388608,'Source inventory exceeds 8 MiB');
        const doc=JSON.parse(readFileSync(pack.javaSourceIndex,'utf8'));
        stamps.push(['java-inventory',sha256(readFileSync(pack.javaSourceIndex))]);
        const projects=doc.projects || Object.entries(doc.models||{}).map(([name,p])=>({name,projectSha256:p.project}));
        for(const project of projects) {
            check(idPattern.test(project.name),'Invalid Java source name');
            const path=relative(pack.sources,join(dirname(pack.javaSourceIndex),project.name+'.bbmodel'));
            const source=rootPath(pack.sources,path);
            if(!existsSync(source))continue;
            const stat=lstatSync(source);
            check(stat.size<=8388608,'Java source exceeds 8 MiB');
            stamps.push([path,stat.size,stat.mtimeMs]);
            java.set(project.name,{path,publishedSha256:project.projectSha256});
        }
    }
    const generators=(pack.generators||[]).map(({prefix,file,path})=>{
        if(existsSync(path))check(lstatSync(path).isFile() && lstatSync(path).size<=8388608,'Invalid generator source');
        const digest=existsSync(path)?sha256(readFileSync(path)):null;
        stamps.push([file,digest]);return {prefix,file,sha256:digest};
    });
    const walk=(directory)=>{
        if(!existsSync(directory))return;
        check(!lstatSync(directory).isSymbolicLink(),'Mod resource symlinks are unsupported');
        for(const entry of readdirSync(directory,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
            check(++visited<=65536,'Mod resource tree exceeds 65,536 entries');const path=join(directory,entry.name);check(!entry.isSymbolicLink(),'Mod resource symlinks are unsupported');
            if(entry.isDirectory()){walk(path);continue;}if(!entry.isFile())continue;
            const target=relative(pack.resources,path).split('\\').join('/'),parts=target.split('/'),stat=lstatSync(path);
            check(pack.namespaces.includes(parts[1]) || pack.overrides.includes(target),`Unowned namespace in mod pack: ${target}`);
            check(stat.size<=8388608,'Mod resource exceeds 8 MiB');stamps.push([target,stat.size,stat.mtimeMs]);
            if(parts[0]==='data') {
                const template=parts[2]==='structures' && target.endsWith('.nbt');
                const mcfunc=parts[2]==='functions' && target.endsWith('.mcfunction');
                if(!template && !mcfunc && !target.endsWith('.json'))continue;
                const name=parts.slice(3).join('/'),family=name.split('/').at(-1).replace(/\.(json|nbt|mcfunction)$/,'');
                const generator=generators.find(g=>parts.slice(2).join('/').startsWith(g.prefix));
                const row={target,kind:parts[2],status:'development',category:parts.length>4?parts[3]:parts[2],
                    name,family,producer:generator?'generated':'mod-data',pack:pack.id,generator};
                if(template && measure) {
                    try {row.metrics=decodeStructure(readFileSync(path)).metrics;}
                    catch(error) {row.metrics={kind:'structure',issue:error.message};}
                }
                rows.push(row);continue;
            }
            const isMeta=target.endsWith('.png.mcmeta');
            const kind=parts[2]==='textures' && (target.endsWith('.png')||isMeta)?isMeta?'texture-metadata':'textures':({models:'models',blockstates:'blockstates',geo:'geometries',animations:'animations',sounds:'sounds',lang:'localization'})[parts[2]];
            if(!kind || !/\.(png|png\.mcmeta|json|ogg)$/.test(target))continue;
            const metrics=measure?measureAsset(target,readFileSync(path),{load:modLocalLoader(pack)}):null;
            const id=parts.at(-1).replace(/\.geo\.json$/,''),source=kind==='geometries'?sourceModels[id]:null;
            const character=['geometries','animations'].includes(kind)&&sourceModels[parts.at(-1).replace(/\.(?:geo|animation)\.json$/,'')]?.character;
            const authoring=source?{studio:source.studio,path:source.relative,publishedSha256:source.publishedSha256,...measure?measureAuthoringSource(pack,{path:source.relative,publishedSha256:source.publishedSha256}):{}}:null;
            const project=kind==='models' && java.get(id.replace(/\.json$/,''));
            const linked=project && (parts[3]==='block'||!existsSync(join(pack.resources,'assets',parts[1],'models/block',parts.at(-1))));
            rows.push({...character?{character:true}:{},...linked?{authoring:{...project,...measure?measureAuthoringSource(pack,project):{}}}:{},...metrics?{metrics,budget:assessModelBudget(metrics,pack.modelBudget)}:{},...authoring?{authoring}:{},target,kind,status:'development',category:parts[3] || parts[2],name:parts.slice(3).join('/'),family:parts.at(-1).replace(/\.(geo|animation)?\.?json$|\.png(\.mcmeta)?$|\.ogg$/,''),producer:'mod-pack',pack:pack.id});
        }
    };walk(join(pack.resources,'assets'));walk(join(pack.resources,'data'));return {rows,signature:JSON.stringify(stamps)};
}
export function contentRequests(pack) {
    if(!pack.requests || !existsSync(pack.requests))return [];
    const files=readdirSync(pack.requests).filter(n=>n.endsWith('.json'));check(files.length<=256,'Too many content-request files');const requests=[];
    for(const name of files) {
        const path=containedPath(pack.requests,name);check(!lstatSync(path).isSymbolicLink(),'Request documents cannot be symlinks');const value=readJSON(path);
        check(value.schema===1 && value.pack===pack.id && Array.isArray(value.requests) && value.requests.length<=4096,'Invalid pack-owned content requests');
        for(const row of value.requests) {check(typeof row.id==='string' && row.id.startsWith(pack.id+':') && ['requested','candidate','verified'].includes(row.status),'Invalid content request identity/status');requests.push({...row,pack:pack.id});}
    }
    check(new Set(requests.map(r=>r.id)).size===requests.length,'Duplicate content request identity');return requests;
}

export function measureAuthoringSource(pack,source) {
 const bytes=readFileSync(rootPath(pack.sources,source.path)),metrics=measureAsset(source.path,bytes),sourceSha256=sha256(bytes);
 return {metrics,sourceSha256,publishedSha256:source.publishedSha256,status:!source.publishedSha256?'unbound':source.publishedSha256===sourceSha256?'matches-export':'changed-since-export',budget:assessModelBudget(metrics,pack.modelBudget)};
}
