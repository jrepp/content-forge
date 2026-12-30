// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// generate: route consumer queue demand across Content Forge's wired producer lanes
// and optionally execute deterministic in-repo lanes + provenance seal.
//
//   node scripts/generate.mjs [--plan] [--json] [--only <family-or-lane>] [--limit N] [--lane <id>] [--seal]
import {readFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {loadConfig,repoRoot} from './config.mjs';
import {containedPath} from './asset-files.mjs';
import {discoverLaneContext,routeTargetToLane} from '../producers/index.mjs';
import {runPipelineLane,sealPipelineOutput} from './pipeline.mjs';

function loadQueueEntries(root){
    const jsonPath=join(root,'work/queue.json');
    if(existsSync(jsonPath)){
        const q=JSON.parse(readFileSync(jsonPath,'utf8'));
        return q.entries||[];
    }
    const csvPath=join(root,'work/queue.csv');
    if(!existsSync(csvPath))throw new Error('work/queue.json and work/queue.csv missing — run: npm run pull-queue');
    const [header,...rows]=readFileSync(csvPath,'utf8').trim().split('\n');
    const cols=header.split(',');
    const iDisp=cols.indexOf('disposition'),iDetail=cols.indexOf('detail'),iTarget=cols.indexOf('target'),iKind=cols.indexOf('kind');
    return rows.map(line=>{
        const f=line.split(',');
        return {disposition:f[iDisp],detail:f[iDetail],target:f[iTarget],kind:iKind>=0?f[iKind]:null};
    });
}

export function buildGenerateRouting({root=repoRoot,only=null,limit=Infinity,includeSelect=false,config=null}={}){
    const cfg=config||loadConfig();
    const outDir=cfg.outDir||join(root,'out');
    const ctx=discoverLaneContext(root,cfg);
    const entries=loadQueueEntries(root);

    const groups=new Map();
    let considered=0,absentCount=0;
    for(const e of entries){
        if(e.disposition!=='generate'&&!(includeSelect&&e.disposition==='select'))continue;
        const route=routeTargetToLane(e.target,{detail:e.detail,context:ctx,root});
        const family=e.detail||'unclassified';
        if(only&&family!==only&&route.lane!==only)continue;
        if(considered>=limit)break;
        considered++;
        const present=existsSync(containedPath(outDir,e.target));
        if(!present)absentCount++;
        const key=`${route.lane}::${family}`;
        if(!groups.has(key)){
            groups.set(key,{
                lane:route.lane,
                skill:route.skill,
                automationMode:route.automationMode,
                family,
                count:0,
                present:0,
                absent:0,
                sampleTargets:[]
            });
        }
        const g=groups.get(key);
        g.count++;
        if(present)g.present++;else g.absent++;
        if(g.sampleTargets.length<5)g.sampleTargets.push(e.target);
    }

    const plans=[...groups.values()].sort((a,b)=>b.absent-a.absent||b.count-a.count||a.family.localeCompare(b.family));
    return {
        schema:1,
        outDir,
        considered,
        absentCount,
        allPresentLocally:absentCount===0,
        plans
    };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
    const args=process.argv.slice(2);
    const opt=(n,d)=>{const i=args.indexOf(n);return i>=0?args[i+1]:d;};
    const planOnly=args.includes('--plan');
    const asJson=args.includes('--json');
    const includeSelect=args.includes('--include-select');
    const seal=args.includes('--seal');
    const only=opt('--only',null);
    const laneArg=opt('--lane',null);
    const limit=Number(opt('--limit','0'))||Infinity;

    try{
        if(laneArg&&!planOnly){
            const result=runPipelineLane({laneId:laneArg,seal});
            console.log(JSON.stringify(result,null,2));
            process.exit(0);
        }

        const report=buildGenerateRouting({only,limit,includeSelect});
        if(asJson){
            console.log(JSON.stringify(report,null,2));
        }else{
            console.log(`generate routing (${includeSelect?'generate+select':'disposition=generate'}): ${report.considered} queued, ${report.absentCount} absent in out/`);
            for(const p of report.plans){
                console.log(`  ${p.lane.padEnd(24)} ${p.family.padEnd(18)} total=${String(p.count).padEnd(5)} absent=${p.absent}`);
            }
        }

        if(planOnly)process.exit(0);

        if(report.absentCount===0){
            if(seal){
                const sealed=sealPipelineOutput();
                if(!asJson)console.log(`all routed targets present locally; sealed ${sealed.files} target(s).`);
            }else if(!asJson){
                console.log('all routed queue targets are already present in out/. Pass --lane <id> to run a specific producer or use `npm run pipeline -- plan --include-placeholders` for quality upgrades.');
            }
            process.exit(0);
        }

        // Execute deterministic in-repo lanes that own absent targets
        const neededLanes=[...new Set(report.plans.filter(p=>p.absent>0).map(p=>p.lane))];
        const results=[];
        for(const laneId of neededLanes){
            results.push(runPipelineLane({laneId,seal:false}));
        }
        const sealed=seal?sealPipelineOutput():null;
        console.log(JSON.stringify({schema:1,executedLanes:results,seal:sealed},null,2));
    }catch(err){
        console.error(err.message);
        process.exit(1);
    }
}
