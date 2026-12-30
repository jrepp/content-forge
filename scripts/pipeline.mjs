// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Unified Content Forge generation pipeline CLI & service:
//   node scripts/pipeline.mjs status [--pack ID]
//   node scripts/pipeline.mjs lanes
//   node scripts/pipeline.mjs stages
//   node scripts/pipeline.mjs route <target...>
//   node scripts/pipeline.mjs plan [--pack ID] [--lane ID] [--include-placeholders] [--limit N]
//   node scripts/pipeline.mjs run --lane <lane> [--seal] [--dry-run]
//   node scripts/pipeline.mjs seal
import {readFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {loadConfig,repoRoot} from './config.mjs';
import {discoverContentPacks,selectContentPack,contentRequests,scanModAssets} from './content-packs.mjs';
import {auditPack} from './audit.mjs';
import {
    PRODUCER_LANES,
    PIPELINE_STAGES,
    getProducerLane,
    discoverLaneContext,
    routeTargetToLane
} from '../producers/index.mjs';
import {promoteConstructionAssembly} from './construction-promote.mjs';
import {buildSpecialItems} from '../producers/model/special-items.mjs';
import {WorkspaceStore} from './workspace/store.mjs';

function readJsonSafe(path,fallback=null){
    if(!existsSync(path))return fallback;
    try{return JSON.parse(readFileSync(path,'utf8'));}catch{return fallback;}
}

function loadGenerationDirectives(root,packFilter=null,providedStore=null){
    if(providedStore){
        try{
            const all=providedStore.queryDirectives({status:'open'},true).directives;
            return all.filter(d=>!packFilter||d.pack===packFilter);
        }catch{return [];}
    }
    const dbPath=join(root,'.forge-workspace/workspace.sqlite');
    if(!existsSync(dbPath))return [];
    let store=null;
    try{
        store=new WorkspaceStore({repoRoot:root,path:dbPath});
        const all=store.queryDirectives({status:'open'},true).directives;
        return all.filter(d=>!packFilter||d.pack===packFilter);
    }catch{
        return [];
    }finally{
        try{store?.close();}catch{}
    }
}

export function getPipelineStatus({root=repoRoot,packId='core',config=null,store=null}={}){
    const cfg=config||loadConfig();
    const outDir=cfg.outDir||join(root,'out');
    const ctx=discoverLaneContext(root,cfg);
    const directives=loadGenerationDirectives(root,packId==='all'?null:packId,store);

    if(packId&&packId!=='core'&&packId!=='all'){
        const pack=selectContentPack({...cfg,repoRoot:root},packId);
        const requests=contentRequests(pack);
        const scanned=pack.kind==='mod'?scanModAssets(pack):{rows:[]};
        return {
            schema:1,
            pack:pack.id,
            kind:pack.kind,
            name:pack.name,
            lane:'mod-pack-worldgen',
            skill:'modpack-and-worldgen-authoring',
            assets:scanned.rows.length,
            requestsCount:requests.length,
            requests:requests.slice(0,25),
            generators:pack.raw?.generators||{},
            authoringTools:pack.raw?.authoringTools||[],
            modelBudget:pack.raw?.modelBudget||null,
            openDirectives:{
                total:directives.length,
                byRole:directives.reduce((a,d)=>(a[d.agentRole]=(a[d.agentRole]||0)+1,a),{})
            },
            stages:PIPELINE_STAGES
        };
    }

    const provenance=readJsonSafe(join(outDir,'provenance.json'),{targets:[]});
    const queue=readJsonSafe(join(root,'work/queue.json'),{entries:[]});
    const cachedAudit=readJsonSafe(join(root,'work/quality-audit.json'),null);
    const audit=cachedAudit&&cachedAudit.files===provenance.targets.length
        ?cachedAudit
        :(existsSync(join(outDir,'assets'))?auditPack(outDir,queue):{files:0,issueCounts:{},qualityFlagCounts:{},demandCounts:{actionable:0,absentLocally:0},qualityFlags:[],demand:[]});
    const feedback=readJsonSafe(join(root,'db/visual-feedback.json'),{entries:[]});
    const activeFeedback=(feedback.entries||[]).filter(e=>e.state==='open'||e.state==='candidate');

    const byProducer={};
    for(const t of provenance.targets||[]){
        const p=t.producer||'unknown';
        byProducer[p]=(byProducer[p]||0)+1;
    }

    const lanes=PRODUCER_LANES.map(lane=>({
        ...lane,
        producedCount:lane.producers.reduce((sum,p)=>sum+(byProducer[p]||0),0)
    }));

    const packs=discoverContentPacks({...cfg,repoRoot:root}).map(p=>({
        id:p.id,
        kind:p.kind,
        name:p.name,
        requests:p.kind==='mod'?contentRequests(p).length:0
    }));

    return {
        schema:1,
        pack:'core',
        outDir,
        queueFingerprint:provenance.queueFingerprint||queue.fingerprint||null,
        totals:{
            publishedTargets:provenance.targets?.length||0,
            auditIssues:Object.values(audit.issueCounts||{}).reduce((a,b)=>a+b,0),
            absentDemand:audit.demandCounts?.absentLocally??0,
            actionableDemand:audit.demandCounts?.actionable??0,
            placeholderBacklog:audit.qualityFlagCounts?.['placeholder-recipe']??0,
            gateStateIncomplete:audit.qualityFlagCounts?.['gate-state-incomplete']??0,
            activeVisualFeedback:activeFeedback.length,
            openDirectives:directives.length
        },
        byProducer,
        openDirectives:{
            total:directives.length,
            byRole:directives.reduce((a,d)=>(a[d.agentRole]=(a[d.agentRole]||0)+1,a),{})
        },
        packs,
        lanes,
        stages:PIPELINE_STAGES
    };
}

export function planPipelineWork({
    root=repoRoot,
    packId='core',
    laneFilter=null,
    includePlaceholders=false,
    includeDirectives=true,
    limit=120,
    config=null,
    store=null
}={}){
    const cfg=config||loadConfig();
    const outDir=cfg.outDir||join(root,'out');
    const ctx=discoverLaneContext(root,cfg);
    const items=[];
    const seen=new Set();
    const pushItem=(target,source,detail=null,priority='normal',note='')=>{
        if(!target||seen.has(`${source}:${target}`))return;
        const route=routeTargetToLane(target,{detail,context:ctx,root});
        if(laneFilter&&route.lane!==laneFilter)return;
        seen.add(`${source}:${target}`);
        items.push({
            target:route.target,
            pack:route.pack,
            source,
            priority,
            lane:route.lane,
            skill:route.skill,
            automationMode:route.automationMode,
            generator:route.generator,
            upgradeLane:route.upgradeLane||null,
            designKey:route.designKey||null,
            reason:note||route.reason
        });
    };

    if(packId&&packId!=='core'){
        const pack=selectContentPack({...cfg,repoRoot:root},packId);
        for(const req of contentRequests(pack)){
            pushItem(req.target||`${pack.id}:${req.id||'request'}`,'mod-pack-request',req.kind,'high',req.note||req.title||'Pending mod pack request');
        }
    }else{
        const queue=readJsonSafe(join(root,'work/queue.json'),{entries:[]});
        const audit=existsSync(join(outDir,'assets'))?auditPack(outDir,queue):{demand:[],qualityFlags:[]};
        for(const d of audit.demand||[]){
            if(!d.localFile){
                pushItem(d.target,'missing-demand',d.detail,'high',`Absent locally in out/ (disposition=${d.disposition})`);
            }
        }
        if(includePlaceholders){
            for(const flag of audit.qualityFlags||[]){
                if(flag.code==='placeholder-recipe'){
                    pushItem(flag.target,'placeholder-upgrade',flag.detail,'normal',`Placeholder recipe '${flag.detail}' eligible for bespoke artwork/material replacement`);
                }
            }
        }
    }

    if(includeDirectives){
        for(const dir of loadGenerationDirectives(root,packId==='all'?null:packId,store)){
            if(['generation','worldgen','integration'].includes(dir.agentRole)){
                pushItem(dir.target,'agent-directive',dir.finding,dir.priority,dir.note);
            }
        }
    }

    const byLane={};
    for(const item of items){
        if(!byLane[item.lane]){
            const meta=getProducerLane(item.lane);
            byLane[item.lane]={
                lane:item.lane,
                title:meta?.title||item.lane,
                skill:meta?.skill||item.skill,
                automationMode:meta?.automationMode||item.automationMode,
                entrypoint:meta?.entrypoint||item.generator,
                count:0,
                targets:[]
            };
        }
        byLane[item.lane].count++;
        if(byLane[item.lane].targets.length<25)byLane[item.lane].targets.push(item.target);
    }

    const maxItems=Math.max(1,Math.min(1000,Number(limit)||120));
    return {
        schema:1,
        pack:packId,
        totalWorkItems:items.length,
        includePlaceholders,
        includeDirectives,
        lanes:Object.values(byLane).sort((a,b)=>b.count-a.count),
        items:items.slice(0,maxItems)
    };
}

export function sealPipelineOutput({root=repoRoot,config=null}={}){
    const cfg=config||loadConfig();
    const nodeBin=process.execPath;
    const steps=[];
    for(const [label,scriptArgs] of [
        ['publish',[join(root,'scripts/publish.mjs')]],
        ['audit',[join(root,'scripts/audit.mjs')]],
        ['db-index',[join(root,'scripts/db.mjs'),'index']]
    ]){
        const run=spawnSync(nodeBin,scriptArgs,{cwd:root,env:process.env,encoding:'utf8'});
        steps.push({step:label,status:run.status===0?'ok':'failed',exitCode:run.status});
        if(run.status!==0){
            throw new Error(`Pipeline seal failed at ${label}: ${(run.stderr||run.stdout||'').trim()}`);
        }
    }
    const audit=readJsonSafe(join(root,'work/quality-audit.json'),{});
    return {
        schema:1,
        sealed:true,
        files:audit.files||0,
        issueCounts:audit.issueCounts||{},
        qualityFlagCounts:audit.qualityFlagCounts||{},
        demandCounts:audit.demandCounts||{},
        steps
    };
}

export function runPipelineLane({laneId,seal=false,dryRun=false,overwrite=false,root=repoRoot,config=null}={}){
    const lane=getProducerLane(laneId);
    if(!lane)throw new Error(`Unknown producer lane '${laneId}'. Run 'npm run pipeline -- lanes' to list valid lanes.`);
    const cfg=config||loadConfig();
    const outDir=cfg.outDir||join(root,'out');

    if(dryRun){
        return {
            schema:1,
            dryRun:true,
            lane:lane.id,
            automationMode:lane.automationMode,
            skill:lane.skill,
            entrypoint:lane.entrypoint,
            verification:lane.verification,
            willSeal:seal
        };
    }

    let execution=null;
    if(lane.id==='construction-compiler'){
        execution=promoteConstructionAssembly({
            assemblyPointer:join(root,'work/construction/assembly.json'),
            outDir
        });
    }else if(lane.id==='model-special-items'){
        execution=buildSpecialItems({outDir,overwrite});
    }else if(lane.id==='raster-procedural'){
        const run=spawnSync(process.execPath,[join(root,'producers/raster/reference-closure.mjs')],{cwd:root,env:process.env,encoding:'utf8'});
        if(run.status!==0)throw new Error(run.stderr||run.stdout||'reference-closure failed');
        execution={output:(run.stdout||'').trim()};
    }else if(lane.id==='model-static-remainder'){
        const run=spawnSync(process.execPath,[join(root,'scripts/generate-static-remainder.mjs')],{cwd:root,env:process.env,encoding:'utf8'});
        if(run.status!==0)throw new Error(run.stderr||run.stdout||'generate-static-remainder failed');
        execution={output:(run.stdout||'').trim()};
    }else{
        return {
            schema:1,
            executed:false,
            requiresInteractiveOrStagedRunbook:true,
            lane:lane.id,
            automationMode:lane.automationMode,
            skill:`.agents/skills/${lane.skill}/SKILL.md`,
            entrypoint:lane.entrypoint,
            npmScripts:lane.npmScripts,
            guidance:`Lane '${lane.id}' requires ${lane.automationMode}. Follow .agents/skills/${lane.skill}/SKILL.md and run ${lane.entrypoint}.`
        };
    }

    const sealResult=seal?sealPipelineOutput({root,config:cfg}):null;
    return {
        schema:1,
        executed:true,
        lane:lane.id,
        skill:lane.skill,
        execution,
        seal:sealResult
    };
}

function parseCli(argv){
    const positional=[],opts={};
    for(let i=0;i<argv.length;i++){
        const a=argv[i];
        if(!a.startsWith('--')){positional.push(a);continue;}
        const eq=a.indexOf('=');
        const k=eq>=0?a.slice(2,eq):a.slice(2);
        if(['include-placeholders','no-directives','seal','dry-run','overwrite','help'].includes(k)){
            opts[k]=true;
            continue;
        }
        opts[k]=eq>=0?a.slice(eq+1):argv[++i];
    }
    return {cmd:positional[0]||'status',rest:positional.slice(1),opts};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
    const {cmd,rest,opts}=parseCli(process.argv.slice(2));
    try{
        if(opts.help||cmd==='help'){
            console.log(JSON.stringify({
                usage:'node scripts/pipeline.mjs <status|lanes|stages|route|plan|run|seal> [options]',
                commands:{
                    status:'Live generation readiness, producer counts, demand closure, placeholder backlog, & directives (--pack core|ID)',
                    lanes:'List all 10 canonical producer lanes, skills, inputs, outputs, and verification gates',
                    stages:'List the 7-stage generation & evidence pipeline',
                    route:'Deterministically route one or more asset targets or ForgeRefs to their producer lane & skill',
                    plan:'Build an actionable lane-grouped work plan (--pack ID --lane ID --include-placeholders --limit N)',
                    run:'Execute an in-repo deterministic producer lane (--lane ID [--seal] [--dry-run] [--overwrite])',
                    seal:'Seal out/provenance.json, run local reference/provenance audit, and reindex db/asset-index.db'
                }
            },null,2));
            process.exit(0);
        }
        if(cmd==='lanes'){
            console.log(JSON.stringify({schema:1,lanes:PRODUCER_LANES},null,2));
        }else if(cmd==='stages'){
            console.log(JSON.stringify({schema:1,stages:PIPELINE_STAGES},null,2));
        }else if(cmd==='status'){
            console.log(JSON.stringify(getPipelineStatus({packId:opts.pack||'core'}),null,2));
        }else if(cmd==='route'){
            if(!rest.length)throw new Error('Usage: npm run pipeline -- route <target...>');
            const ctx=discoverLaneContext(repoRoot);
            console.log(JSON.stringify({
                schema:1,
                routes:rest.map(t=>routeTargetToLane(t,{context:ctx}))
            },null,2));
        }else if(cmd==='plan'){
            console.log(JSON.stringify(planPipelineWork({
                packId:opts.pack||'core',
                laneFilter:opts.lane||null,
                includePlaceholders:Boolean(opts['include-placeholders']),
                includeDirectives:!opts['no-directives'],
                limit:opts.limit?Number(opts.limit):120
            }),null,2));
        }else if(cmd==='run'){
            if(!opts.lane)throw new Error('Usage: npm run pipeline -- run --lane <lane-id> [--seal] [--dry-run]');
            const out=runPipelineLane({
                laneId:opts.lane,
                seal:Boolean(opts.seal),
                dryRun:Boolean(opts['dry-run']),
                overwrite:Boolean(opts.overwrite)
            });
            console.log(JSON.stringify(out,null,2));
        }else if(cmd==='seal'){
            console.log(JSON.stringify(sealPipelineOutput(),null,2));
        }else{
            throw new Error(`Unknown pipeline command '${cmd}'. Use status | lanes | stages | route | plan | run | seal.`);
        }
    }catch(err){
        console.error(err.message);
        process.exit(1);
    }
}
