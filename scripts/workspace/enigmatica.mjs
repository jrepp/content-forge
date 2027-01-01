// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync,openSync,readSync,closeSync,statSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join,basename} from 'node:path';
import {inflateRawSync} from 'node:zlib';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {discoverContentPacks} from '../content-packs.mjs';
import {uvCommand,uvPython} from '../python.mjs';

const execFileAsync=promisify(execFile);
const indexerScript=fileURLToPath(new URL('enigmatica-indexer.py',import.meta.url));
const check=(ok,msg)=>{if(!ok)throw new Error(msg);};

let cachedIndex=null,cachedStamp='';

export function enigmaticaIndexPath(config){
    return join(config.repoRoot,'.forge-workspace','enigmatica2-1.79-index.json');
}

export function enigmaticaWorkDir(config){
    return join(config.repoRoot,'work','enigmatica2-1.79');
}

const routesFile=fileURLToPath(new URL('./e2-routes.json',import.meta.url));
const upstreamsFile=fileURLToPath(new URL('./e2-upstreams.json',import.meta.url));

// The source that matches the JAR of the pack, which is the only one with a commit.
const pinnedSource=mod=>mod.upstream?.sources.find(s=>s.commit)??null;
const licenseOf=mod=>pinnedSource(mod)?.license??'none';

// A target is a work assignment. Neither the source inventory nor a staged
// model is evidence that the runtime implements the original behavior.
function portRecord(mod,available,report){
    const {status,packages,slot,surface}=mod.replacement;
    const evidence=report?.evidence?.[mod.sha256]??null;
    const assetPacks=(packages||[]).filter(id=>available.has(id));
    const reasons=[];
    const variants=(n,label)=>n+' '+label+' variant'+(n===1?'':'s')+' to review';
    if(!slot)reasons.push('No replacement route assigned');
    else if(status==='planned')reasons.push('Proposed destination only. Implementation has not been confirmed');
    else if(status==='in-progress')reasons.push('The port still needs a per-mod acceptance result');
    else if(status==='integrated')reasons.push('Stack integration recorded. Full source parity has not been assessed');
    else if(status==='cached-1.20.4')reasons.push('Cached artifact still needs a runtime check');
    const scope=mod.sourceScope;
    if(mod.id==='ctm'&&scope)reasons.push(`${scope.ctmTextures} CTM texture declarations in ${Object.keys(scope.bySource).length} source mods need renderer comparison`);
    if(mod.id==='crafttweaker'&&scope)reasons.push(`${scope.scripts} scripts with ${scope.directRecipeCalls} direct recipe calls including ${scope.directRemovals} removals need result comparison`);
    if(!evidence)reasons.push('No matching save audit for this JAR');
    if(evidence?.absent)reasons.push(evidence.absent+' missing inventory stacks');
    if(evidence?.panels)reasons.push(variants(evidence.panels,'panel'));
    if(evidence?.previews)reasons.push(variants(evidence.previews,'preview'));
    if(evidence?.questGaps)reasons.push(evidence.questGaps+' missing or unobtainable quest item'+(evidence.questGaps===1?'':'s'));
    const next=evidence?.check || (mod.requiredBy?.length
        ? 'Verify required APIs with dependent mods loaded.'
        : mod.objects?.blockCount ? 'Compare placed blocks, drops and saved state after restart.'
        : 'Exercise the source features on the target client and server.');
    const exercises=(mod.replacement.exercises||[]).map(({id,label})=>({
        label,ref:'corner:'+id,url:'/#area=stack&sub=corners&suite=asset-corners-functional&corner='+encodeURIComponent(id)
    }));
    return {target:surface||packages.join(', ')||slot,assetPacks,reasons,next,exercises,scope,
        audit:evidence?{...evidence,generatedAt:report.generatedAt}:null};
}

// Only local run counts are shared with the workspace. Never publish commands,
// item IDs, player data, private paths or raw server responses.
export function publishP0(config,report,started){
    const idx=loadEnigmaticaIndex(config);
    const expected=idx.mods.filter(m=>m.port.audit?.priority==='P0');
    if(!started||!expected.length||expected.length!==report.rows.length||
        expected.some(m=>m.port.audit.generatedAt!==started||!report.rows.some(row=>row.id===m.id)))
        throw Error('P0 audit changed during the run. Refresh the plan.');
    const results={};
    for(const {id,placement,probes} of report.rows){
        const mod=expected.find(m=>m.id===id);
        results[mod.sha256]={placement,probes:probes.map(({probe,total,passed,failed})=>({probe,total,passed,failed}))};
    }
    const path=join(config.repoRoot,'.forge-workspace','e2-p0-results.json');
    const tmp=path+'.'+process.pid+'.tmp';
    writeFileSync(tmp,JSON.stringify({schema:1,audit:started,inventory:report.inventory,
        generatedAt:new Date().toISOString(),results}),{mode:0o600});
    renameSync(tmp,path);
    cachedStamp='';
}

export function loadEnigmaticaIndex(config){
    const file=enigmaticaIndexPath(config);
    if(!existsSync(file))return null;
    const summary=join(config.repoRoot,'.forge-workspace','e2-port-summary.json');
    const results=join(config.repoRoot,'.forge-workspace','e2-p0-results.json');
    const stamp=[file,summary,routesFile,upstreamsFile,results].map(path=>{
        const st=statSync(path,{throwIfNoEntry:false});
        return [path,st?.mtimeMs,st?.size].join(':');
    }).join('|');
    if(cachedIndex&&cachedStamp===stamp)return cachedIndex;
    const index=JSON.parse(readFileSync(file,'utf8'));
    const routes=JSON.parse(readFileSync(routesFile,'utf8'));
    const upstreams=JSON.parse(readFileSync(upstreamsFile,'utf8'));
    const report=existsSync(summary)?JSON.parse(readFileSync(summary,'utf8')):null;
    const lab=existsSync(results)?JSON.parse(readFileSync(results,'utf8')):null;
    const available=new Set(discoverContentPacks(config).map(p=>p.id));
    index.parityCounts={};
    for(const mod of index.mods){
        if(mod.id==='examplemod'&&['career-bees','grass-burner'].includes(mod.slug))mod.id=mod.slug.replace('-','');
        mod.replacement=Object.hasOwn(routes,mod.id)?routes[mod.id]:mod.replacement??{slot:null,packages:[],status:'unmapped'};
        mod.upstream=Object.hasOwn(upstreams,mod.id)?upstreams[mod.id]:null;
        const status=mod.replacement.status;
        index.parityCounts[status]=(index.parityCounts[status]||0)+1;
        mod.port=portRecord(mod,available,report?.schema===1?report:null);
        const run=lab?.schema===1&&lab.audit&&mod.port.audit?.generatedAt===lab.audit&&lab.results?.[mod.sha256];
        if(run)mod.port.lab={...run,inventory:lab.inventory,generatedAt:lab.generatedAt};
    }
    cachedIndex=index;
    cachedStamp=stamp;
    return cachedIndex;
}

export async function syncEnigmaticaIndex(config,{action='sync',source=null}={}){
    check(['sync','resolve','download','index'].includes(action),'Invalid Enigmatica sync action');
    const args=[...uvPython,indexerScript,action,'--work-dir',enigmaticaWorkDir(config),'--out',enigmaticaIndexPath(config)];
    if(source)args.push('--source',source);
    const {stdout}=await execFileAsync(uvCommand,args,{
        cwd:config.repoRoot,
        maxBuffer:64*1024*1024,
        timeout:600000
    });
    cachedStamp='';
    return JSON.parse(stdout.trim().split('\n').at(-1));
}

function projectModRow(m){
    const obj=m.objects||{};
    const assets=m.assets||{};
    const integ=m.packIntegration||{};
    return {
        id:m.id,
        modIds:m.modIds||[m.id],
        name:m.name,
        slug:m.slug,
        version:m.version,
        authors:m.upstream?.authors.map(a=>a.name)??m.authors??[],
        license:licenseOf(m),
        source:pinnedSource(m),
        categories:m.categories||[],
        origin:m.origin,
        jarFile:m.jarFile,
        sizeBytes:m.sizeBytes,
        archRole:m.archRole,
        coremodPlugin:m.coremodPlugin||null,
        accessTransformer:m.accessTransformer||null,
        supportSystems:m.supportSystems||[],
        namespaces:m.namespaces||[],
        overridesMinecraft:Boolean(m.overridesMinecraft),
        dependencyCount:(m.dependencies||[]).length,
        requiredDepCount:(m.dependencies||[]).filter(d=>d.kind==='required').length,
        requiredByCount:(m.requiredBy||[]).length,
        optionalForCount:(m.optionalFor||[]).length,
        counts:{
            blocks:obj.blockCount||0,
            blockstates:obj.blockstateCount||0,
            forgeBlockstates:obj.forgeBlockstateCount||0,
            items:obj.itemCount||0,
            entities:obj.entityCount||0,
            fluids:obj.fluidCount||0,
            recipes:obj.recipeCount||0,
            textures:assets.textures||0,
            meshes:(assets.objMeshes||0)+(assets.b3dMeshes||0),
            shaders:assets.shaders||0,
            sounds:assets.soundEvents||0,
            quests:integ.questItemRefs||0,
            scripts:(integ.craftTweakerScripts||[]).length
        },
        sampleTexture:(m.sampleTextures||[])[0]||null,
        port:m.port,
        replacement:m.replacement||{slot:null,packages:[],status:'unmapped'}
    };
}

export function queryEnigmaticaMods(config,filters={}){
    const idx=loadEnigmaticaIndex(config);
    if(!idx)return {available:false};

    const pack=String(filters.pack||'').trim();
    const slot=String(filters.slot||'').trim();
    const priority=String(filters.priority||'').trim();
    const q=String(filters.q||'').trim().toLowerCase();
    const system=String(filters.system||'').trim();
    const role=String(filters.role||'').trim();
    const status=String(filters.status||'').trim();
    const license=String(filters.license||'').trim();
    const sort=String(filters.sort||'dependents').trim();
    const limit=Math.min(300,Math.max(1,Number(filters.limit)||idx.mods.length));
    const offset=Math.max(0,Number(filters.offset)||0);

    let list=idx.mods.filter(m=>{
        if(pack&&!m.replacement.packages.includes(pack))return false;
        if(slot&&m.replacement.slot!==slot)return false;
        if(license&&licenseOf(m)!==license)return false;
        if(priority&&m.port.audit?.priority!==priority)return false;
        if(m.error)return !system&&!role&&!status&&(!q||m.jarFile.toLowerCase().includes(q));
        if(system&&!(m.supportSystems||[]).includes(system))return false;
        if(role&&m.archRole!==role)return false;
        if(status&&(m.replacement?.status||'unmapped')!==status)return false;
        if(q){
            const hay=[
                m.id,m.name,m.slug,m.jarFile,m.description||'',m.port.target,m.replacement.slot,...m.replacement.packages,
                ...(m.modIds||[]),...(m.namespaces||[]),...(m.categories||[]),
                ...(m.supportSystems||[]),
                ...((m.packIntegration?.questChapters)||[]),
                ...(m.upstream?[...m.upstream.authors.map(a=>a.name),...m.upstream.sources.map(s=>s.url)]:m.authors||[])
            ].join(' ').toLowerCase();
            if(!hay.includes(q))return false;
        }
        return true;
    });

    const sorters={
        priority:(a,b)=>(a.port.audit?.priority||'Z').localeCompare(b.port.audit?.priority||'Z')||
            (b.port.audit?.tiles||0)-(a.port.audit?.tiles||0)||a.id.localeCompare(b.id),
        dependents:(a,b)=>(b.requiredBy?.length||0)-(a.requiredBy?.length||0)||(b.objects?.blockCount||0)-(a.objects?.blockCount||0)||a.name.localeCompare(b.name),
        blocks:(a,b)=>(b.objects?.blockCount||0)-(a.objects?.blockCount||0)||(b.objects?.itemCount||0)-(a.objects?.itemCount||0)||a.name.localeCompare(b.name),
        items:(a,b)=>(b.objects?.itemCount||0)-(a.objects?.itemCount||0)||a.name.localeCompare(b.name),
        assets:(a,b)=>((b.assets?.textures||0)+(b.assets?.blockModelsJson||0))-((a.assets?.textures||0)+(a.assets?.blockModelsJson||0))||a.name.localeCompare(b.name),
        meshes:(a,b)=>((b.assets?.objMeshes||0)+(b.assets?.b3dMeshes||0)+(b.assets?.forgeBlockstates||0))-((a.assets?.objMeshes||0)+(a.assets?.b3dMeshes||0)+(a.assets?.forgeBlockstates||0))||a.name.localeCompare(b.name),
        quests:(a,b)=>(b.packIntegration?.questItemRefs||0)-(a.packIntegration?.questItemRefs||0)||a.name.localeCompare(b.name),
        size:(a,b)=>(b.sizeBytes||0)-(a.sizeBytes||0)||a.name.localeCompare(b.name),
        name:(a,b)=>(a.name||a.jarFile).localeCompare(b.name||b.jarFile)
    };
    list.sort(sorters[sort]||sorters.dependents);

    return {
        available:true,
        generatedAt:idx.generatedAt,
        pack:idx.pack,
        totals:idx.totals,
        parityCounts:idx.parityCounts,
        supportSystems:idx.supportSystems,
        foundationLibraries:idx.foundationLibraries,
        overrides:{
            configFileCount:idx.overrides.configFileCount,
            scriptCount:idx.overrides.scriptCount,
            oreDictTagCount:idx.overrides.oreDictTagCount,
            oreDictSample:idx.overrides.oreDictSample,
            fluidHookCount:idx.overrides.fluidHookCount,
            fluidHookSample:idx.overrides.fluidHookSample,
            modtweakerHandlers:idx.overrides.modtweakerHandlers,
            questChapters:idx.overrides.questChapters,
            scripts:idx.overrides.scripts,
            schematics:idx.overrides.schematics.slice(0,80),
            schematicCount:idx.overrides.schematics.length,
            cofhOres:idx.overrides.cofhOres,
            packResources:idx.overrides.packResources
        },
        licenses:[...new Set(idx.mods.map(licenseOf))].sort(),
        targets:[...new Set(idx.mods.flatMap(m=>m.replacement.packages))].sort(),
        coverage:{indexed:idx.mods.length,mapped:idx.mods.filter(m=>m.replacement.slot).length,
            audited:idx.mods.filter(m=>m.port.audit).length,sourced:idx.mods.filter(pinnedSource).length,matched:list.length,
            byStatus:Object.fromEntries([...new Set(list.map(m=>m.replacement.status))].map(key=>
                [key,list.filter(m=>m.replacement.status===key).length]))},
        query:{q,pack,slot,license,priority,system,role,status,sort,limit,offset,total:list.length},
        mods:list.slice(offset,offset+limit).map(projectModRow)
    };
}

export function getEnigmaticaModDetail(config,id){
    const idx=loadEnigmaticaIndex(config);
    check(idx,'Enigmatica 2 1.79 index is not built yet');
    const needle=String(id||'').trim().toLowerCase();
    check(needle,'Missing mod id');
    check(needle!=='examplemod','Ambiguous examplemod. Use careerbees or grassburner');
    const mod=idx.mods.find(m=>m.id===needle)||idx.mods.find(m=>
        m.jarFile?.toLowerCase()===needle||
        (m.modIds||[]).includes(needle)||
        m.slug===needle
    );
    check(mod,`Unknown Enigmatica 2 1.79 mod: ${id}`);
    const sysLabels=new Map((idx.supportSystems||[]).map(s=>[s.id,{id:s.id,label:s.label,group:s.group,modCount:s.modCount}]));
    return {
        ...mod,
        supportSystemDetails:(mod.supportSystems||[]).map(s=>sysLabels.get(s)||{id:s,label:s,group:'other',modCount:1})
    };
}

// Fast zero-subprocess read-only ZIP member extractor (stored + deflate) for JAR assets.
export function extractZipEntry(zipPath,entryName,{maxBytes=16*1024*1024}={}){
    const st=statSync(zipPath);
    check(st.isFile()&&st.size>=22,'Invalid JAR archive');
    const fd=openSync(zipPath,'r');
    try{
        const tailLen=Math.min(st.size,65557);
        const tail=Buffer.alloc(tailLen);
        readSync(fd,tail,0,tailLen,st.size-tailLen);
        let eocd=-1;
        for(let i=tailLen-22;i>=0;i--){
            if(tail.readUInt32LE(i)===0x06054b50){eocd=i;break;}
        }
        check(eocd>=0,'Missing ZIP central directory');
        const cdSize=tail.readUInt32LE(eocd+12);
        const cdOffset=tail.readUInt32LE(eocd+16);
        check(cdSize<=64*1024*1024&&cdOffset+cdSize<=st.size,'Invalid ZIP central directory bounds');
        const cd=Buffer.alloc(cdSize);
        readSync(fd,cd,0,cdSize,cdOffset);
        let pos=0;
        while(pos+46<=cdSize){
            if(cd.readUInt32LE(pos)!==0x02014b50)break;
            const method=cd.readUInt16LE(pos+10);
            const compSize=cd.readUInt32LE(pos+20);
            const uncompSize=cd.readUInt32LE(pos+24);
            const nameLen=cd.readUInt16LE(pos+28);
            const extraLen=cd.readUInt16LE(pos+30);
            const commentLen=cd.readUInt16LE(pos+32);
            const localOffset=cd.readUInt32LE(pos+42);
            const name=cd.subarray(pos+46,pos+46+nameLen).toString('utf8');
            if(name===entryName){
                check(uncompSize<=maxBytes&&compSize<=maxBytes,'JAR asset exceeds size limit');
                const lfh=Buffer.alloc(30);
                readSync(fd,lfh,0,30,localOffset);
                check(lfh.readUInt32LE(0)===0x04034b50,'Corrupt ZIP local header');
                const lNameLen=lfh.readUInt16LE(26);
                const lExtraLen=lfh.readUInt16LE(28);
                const dataStart=localOffset+30+lNameLen+lExtraLen;
                const raw=Buffer.alloc(compSize);
                readSync(fd,raw,0,compSize,dataStart);
                if(method===0)return raw;
                if(method===8)return inflateRawSync(raw,{maxOutputLength:maxBytes});
                throw new Error(`Unsupported ZIP compression method ${method}`);
            }
            pos+=46+nameLen+extraLen+commentLen;
        }
        throw new Error(`Asset entry not found in JAR: ${entryName}`);
    }finally{
        closeSync(fd);
    }
}

export function readEnigmaticaJarAsset(config,{jar,entry}){
    const idx=loadEnigmaticaIndex(config);
    check(idx,'Enigmatica 2 1.79 index is not built yet');
    const cleanJar=basename(String(jar||''));
    check(cleanJar&&idx.mods.some(m=>m.jarFile===cleanJar),'Unknown Enigmatica 2 JAR');
    const cleanEntry=String(entry||'').replace(/^\/+/,'');
    check(
        cleanEntry&&
        !cleanEntry.split('/').includes('..')&&
        (cleanEntry.startsWith('assets/')||cleanEntry.startsWith('data/')||cleanEntry==='mcmod.info'),
        'Invalid JAR asset entry path'
    );
    const jarPath=join(enigmaticaWorkDir(config),'mods',cleanJar);
    const bytes=extractZipEntry(jarPath,cleanEntry);
    const ext=cleanEntry.split('.').at(-1).toLowerCase();
    const contentType={
        png:'image/png',
        json:'application/json',
        mcmeta:'application/json',
        info:'application/json',
        lang:'text/plain; charset=utf-8',
        obj:'text/plain; charset=utf-8',
        mtl:'text/plain; charset=utf-8',
        vsh:'text/plain; charset=utf-8',
        fsh:'text/plain; charset=utf-8',
        glsl:'text/plain; charset=utf-8',
        ogg:'audio/ogg'
    }[ext]||'application/octet-stream';
    return {bytes,contentType};
}
