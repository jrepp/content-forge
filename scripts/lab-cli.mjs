// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {queryEnigmaticaMods,publishP0} from './workspace/enigmatica.mjs';
import {p0Plan,p0Report,runP0} from './acceptance/p0.mjs';
import {fork} from 'node:child_process';
import {parseArgs} from 'node:util';
import {loadConfig} from './config.mjs';
import {labRoot,loadLab,previewPlan} from './workspace/mod-lab.mjs';
import {textureAudit} from './acceptance/swatch.mjs';
import {agentBrief} from './acceptance/brief.mjs';

const help=`./forge lab <action> [mod ...] [options]
  p0 [mods] [--run]             Audit P0 placements and optionally run supported player and redstone probes
  p0 --run --publish            Save complete P0 batch counts for the local E2 explorer
  next [mods] [--shard 1/3]     Highest-priority task and runnable commands
  brief [mods] [--shard 1/3]    Full assignment, station and provenance details
  textures [mods] [--limit 12]  Rank generated and unresolved preview faces
  list | coverage [mods]        Namespace sizes or placement results
  preview <mods> [--page 0]     Inspect a fixture without starting Fabric
  test | launch <mods>          Test or open a fixture in Minosoft (--page 0)
  light <source@meta>...        Verify emitted light, falloff and removal
  place <source@meta>...        Place and break exact block identities as a player
  behavior | interact [mods]    Redstone or player-use checks
  sweep | full | resume         First pages, every page or remaining placements

Separate namespaces with spaces or commas. Pages start at 0 and shards at 1.
Set E2_PRIVATE to an owner-only staging directory outside the checkout.
Runs return one JSON result. Use --events for progress as JSON lines.
Launch streams events until stopped with Ctrl-C.`;

const paged=['test','preview','launch'];
const assigned=['brief','next'];
const runs=['light','place','test','launch','behavior','interact','sweep','full','resume'];
export function labArgs(args){
    const {values,positionals}=parseArgs({args,allowPositionals:true,options:{
        publish:{type:'boolean'},run:{type:'boolean'},events:{type:'boolean'},limit:{type:'string'},page:{type:'string'},shard:{type:'string'}
    }});
    const [action='next',...names]=positionals;
    if(![...runs,...assigned,'p0','list','preview','coverage','textures'].includes(action))throw Error('Unknown lab action. Run ./forge lab --help.');
    if(values.run&&action!=='p0')throw Error('--run is only supported for p0.');
    const mods=[...new Set(names.flatMap(s=>s.split(',')).map(s=>s.trim()))];
    if(values.publish&&(!values.run||mods.length))throw Error('--publish requires p0 --run without a subset.');
    if(action==='place'||action==='light'){
        if(!mods.length||mods.some(m=>!/^[a-z0-9_-]+:[a-z0-9_./-]+(?:@[0-9]+)?$/.test(m)||m.includes('..')))
            throw Error('Choose exact source IDs from the Mod Lab inventory, including saved metadata.');
    }else if(mods.some(m=>!/^[a-z0-9_-]+$/.test(m)))throw Error('Supply valid namespace IDs.');
    if(['sweep','full','resume'].includes(action)&&mods.length)throw Error('Inventory sweeps cover every namespace. Use test for one fixture.');
    if(paged.includes(action)&&(!mods.length||mods.length>6))throw Error('Choose one to six mods from ./forge lab list.');
    if(values.events&&!runs.includes(action))throw Error('--events requires a test or launch action.');
    const limit=values.limit??'12';
    if((action!=='textures'&&values.limit!==undefined)||!/^\d+$/.test(limit)||!Number.isSafeInteger(+limit))throw Error('Use --limit with textures and a nonnegative number.');
    const page=values.page??'0';
    if((values.page!==undefined&&!paged.includes(action))||!/^\d+$/.test(page)||!Number.isSafeInteger(+page))throw Error('Use --page with a zero-based fixture page for preview, test or launch.');
    const shard=values.shard??'1/1';
    if((values.shard!==undefined&&!assigned.includes(action))||!/^\d+\/\d+$/.test(shard))throw Error('Use --shard 1/3 with brief or next.');
    const [part,parts]=shard.split('/').map(Number);
    if(part<1||part>parts||parts>128)throw Error('Choose a shard from 1 through the total (maximum 128).');
    return {action,mods,...(values.run?{run:true}:{}),...(values.publish?{publish:true}:{}),limit:+limit,page:+page,part,parts,events:values.events||action==='launch'};
}

export function labSummary(action){
    const result={schema:1,action,phase:'starting'};
    return message=>{
        const {phase}=message;
        result.phase=phase;
        if(phase==='checked'){
            const {checked,total,placed,failedCount}=message;
            result.placement={checked,total,placed,failedCount};
        }
        if(message.stations)result.stations=message.stations;
        if(phase==='behavior-plan'){
            result.covered=message.covered;
            result.unsupported=message.unsupported;
        }
        if(phase==='light-result')result.light=message;
        if(phase==='light-case'&&message.state==='failed')(result.failures??=[]).push(message);
        if(phase==='place-result')result.placement=message;
        if(phase==='place-case'&&message.state==='failed')(result.failures??=[]).push(message);
        if(phase==='behavior-result')result.behavior=message;
        if(phase==='behavior-case'&&message.failedStep)(result.failures??=[]).push(message);
        if(phase==='complete')Object.assign(result,message);
        if(phase==='failed')Object.assign(result,message);
        return result;
    };
}

async function runWorker({action,mods,page,events},observe,quiet=false){
    const args=[action];
    if(mods.length)args.push(mods.join(','));
    if(paged.includes(action))args.push(String(page));
    const child=fork(new URL('./mod-lab.mjs',import.meta.url),args,{stdio:['ignore','ignore','inherit','ipc']});
    const stop=()=>child.kill('SIGTERM');
    const record=labSummary(action);
    let result;
    process.on('SIGINT',stop);
    process.on('SIGTERM',stop);
    try{
        child.on('message',message=>{
            if(events)console.log(JSON.stringify(message));
            observe?.(message);
            result=record(message);
        });
        const code=await new Promise((resolve,reject)=>{
            child.once('error',reject);
            child.once('close',resolve);
        });
        if(!result)throw Error('Lab worker exited without a result.');
        if(!events&&!observe&&!quiet)console.log(JSON.stringify(result));
        if(code!==0||result.phase==='failed')process.exitCode=code||1;
        else if(result.phase==='stopped'&&action!=='launch')process.exitCode=130;
        return result;
    }finally{
        process.off('SIGINT',stop);
        process.off('SIGTERM',stop);
    }
}

export async function runLabCli(args,{quiet=false}={}){
    if(args.includes('--help')||args[0]==='help')return console.log(help);
    const options=labArgs(args);
    const {action,mods,page,part,parts}=options;
    const root=labRoot(loadConfig());
    if(runs.includes(action))return runWorker(options,undefined,quiet);
    const lab=loadLab(root);
    if(action==='p0'){
        const source=queryEnigmaticaMods(loadConfig(),{priority:'P0',sort:'priority'});
        if(!source.available||!source.coverage.audited||source.coverage.audited!==source.coverage.indexed)
            throw Error('Refresh the full E2 index and publish the port audit summary first.');
        const selected=source.mods.filter(m=>!mods.length||mods.includes(m.id));
        if(mods.length&&selected.length!==mods.length)throw Error('Unknown P0 source. List sources with ./forge query references --priority P0');
        const plan=p0Plan(selected,lab);
        if(options.run&&!plan.cases.length)throw Error('No supported interaction probes for these P0 sources.');
        const ran=options.run?await runP0(plan,(action,mods,observe)=>runWorker({action,mods},observe)):null;
        const report=p0Report(plan.rows,lab.coverage.digest,ran);
        if(options.publish){
            if(loadLab(root).coverage.digest!==report.inventory)throw Error('Lab inventory changed during the run.');
            publishP0(loadConfig(),report,selected[0]?.port.audit.generatedAt);
        }
        if(!quiet)console.log(JSON.stringify(report));
        if(ran===false||report.placements.failed)process.exitCode=1;
        return report;
    }
    for(const mod of mods)if(!lab.groups.has(mod)){
        const matches=[...lab.groups.keys()].filter(id=>id.includes(mod)||mod.includes(id)).slice(0,5);
        throw Error('Unknown namespace '+mod+'. '+(matches.length?'Try '+matches.join(', '):'Run ./forge lab list'));
    }
    const print=value=>console.log(JSON.stringify(value));
    if(action==='textures')return print(textureAudit(root,lab.groups,mods,options.limit));
    if(action==='preview')return print(previewPlan(root,lab,mods,page));
    if(action==='coverage'||action==='list'){
        const rows=lab.coverage.summary().mods.filter(m=>!mods.length||mods.includes(m.id));
        if(action==='list')return print(Object.fromEntries(rows.map(m=>[m.id,m.total])));
        const totals=Object.fromEntries(['total','passed','failed','untested'].map(k=>[k,rows.reduce((n,m)=>n+m[k],0)]));
        return print({...totals,mods:rows});
    }
    const brief=agentBrief(lab,{mods,part,parts});
    if(action==='brief')return print(brief);
    const task=brief.commands[0];
    const fixture=task.mod+' --page '+task.nextPage;
    task.next='./forge lab '+(task.failed||task.untested?'test ':'preview ')+fixture;
    task.launch='./forge lab launch '+fixture;
    if(task.probes){
        if(task.probes.power)task.probes.power='./forge lab behavior '+task.mod;
        task.probes.player='./forge lab interact '+task.mod;
    }
    print({schema:1,inventory:brief.inventory,part,parts,assigned:brief.shard.counts,
        reason:task.failed?'failed placement':task.untested?'untested placement':task.review?'review provenance':'visual review',...task});
}
