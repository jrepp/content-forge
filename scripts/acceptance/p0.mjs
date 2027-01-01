// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {behaviorCases} from './behavior.mjs';

// The reference inventory includes client-only mods and services. A namespace
// without a placement fixture must remain in the report with unknown coverage.
export function p0Plan(mods,lab){
    const placements=new Map(lab.coverage.summary().mods.map(m=>[m.id,m]));
    const matched=mods.map(m=>m.id).filter(id=>lab.groups.has(id));
    const cases=['behavior','interact'].map(action=>({
        action,tests:behaviorCases(lab.groups,lab.registry,matched,{player:action==='interact',crops:lab.crops})
    })).filter(batch=>batch.tests.length);
    // Exercise one high-demand item per namespace and every registered light.
    // The existing place/light runners take exact source selectors.
    const place=[],light=[];
    for(const mod of matched){
        const entries=[...lab.groups.get(mod)].sort((a,b)=>b.count-a.count||a.source.localeCompare(b.source));
        const item=entries.find(e=>Object.hasOwn(lab.registry.items,e.id));
        if(item)place.push({mod,id:item.id,source:item.source,probe:'place-break'});
        for(const {id,source} of entries)if(lab.registry.blocks[id]?.luminance>0)
            light.push({mod,id,source,probe:'light'});
    }
    if(light.length)cases.unshift({action:'light',tests:light});
    if(place.length)cases.unshift({action:'place',tests:place});
    const rows=mods.map(mod=>{
        const {id,port}=mod;
        const counts=placements.get(id);
        const probes=cases.flatMap(({action,tests})=>{
            const local=tests.filter(t=>t.mod===id);
            return [...new Set(local.map(t=>t.probe))].map(probe=>({
                probe,total:local.filter(t=>t.probe===probe).length,passed:0,failed:0,
                command:'./forge lab '+action+' '+(['place','light'].includes(action)?local.map(t=>t.source).join(' '):id)
            }));
        });
        return {id,target:port.target,
            placement:counts?{total:counts.total,passed:counts.passed,failed:counts.failed,untested:counts.untested}:null,
            probes,review:port.reasons,next:port.next,exercises:port.exercises};
    });
    return {rows,cases};
}

// Credit only exact case identities and complete step counts. Workers can be
// interrupted after a partial batch or fail after the last successful click.
export async function runP0(plan,run){
    let complete=true;
    for(const {action,tests} of plan.cases){
        const exact=action==='place'||action==='light';
        const pending=new Map(tests.map(t=>[t.source,t]));
        if(pending.size!==tests.length)throw Error('Ambiguous P0 source selector');
        const selectors=exact?[...pending.keys()]:[...new Set(tests.map(t=>t.mod))];
        const result=await run(action,selectors,event=>{
            if(event.phase!==(exact?action:'behavior')+'-case')return;
            const t=pending.get(event.source);
            if(!t||event.id!==t.id||(!exact&&(event.mod!==t.mod||event.probe!==t.probe)))return;
            pending.delete(event.source);
            const probe=plan.rows.find(row=>row.id===t.mod).probes.find(p=>p.probe===t.probe);
            const passed=exact?event.state==='passed':!event.failedStep&&event.passedSteps===t.steps.length;
            if(passed)probe.passed++;
            else{
                probe.failed++;
                (probe.failures??=[]).push({source:t.source,step:event.failedStep||action});
            }
        });
        const totals=action==='place'?result?.placement:action==='light'?result?.light:result?.behavior;
        if(result?.phase==='stopped')return false;
        if(result?.phase!=='passed'||pending.size||totals?.passed!==tests.length)complete=false;
    }
    return complete&&plan.rows.every(row=>row.probes.every(p=>p.passed===p.total));
}

export function p0Report(rows,inventory,ran){
    const sum=(items,key)=>items.reduce((n,item)=>n+item[key],0);
    const fixtures=rows.map(row=>row.placement).filter(Boolean),probes=rows.flatMap(row=>row.probes);
    return {schema:1,inventory,phase:ran===null?'plan':ran?'probes-passed':'incomplete',
        sources:rows.length,withFixtures:fixtures.length,withProbes:rows.filter(row=>row.probes.length).length,
        placements:{total:sum(fixtures,'total'),passed:sum(fixtures,'passed'),failed:sum(fixtures,'failed'),untested:sum(fixtures,'untested')},
        probes:{total:sum(probes,'total'),passed:sum(probes,'passed'),failed:sum(probes,'failed')},
        rows};
}
