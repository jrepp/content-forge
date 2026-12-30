// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync,lstatSync,readFileSync} from 'node:fs';
import {join} from 'node:path';

const check=(ok,message)=>{if(!ok)throw new Error(message);};
const idPattern=/^[a-z][a-z0-9_.-]{0,79}$/;
export const STACK_DOMAINS=['core','worldgen','magic','tech','storage','building','exploration','rendering','utility'];
export const STACK_STATUSES=['unmapped','planned','in-progress','integrated','verified'];
export const STACK_PRIORITIES=['high','normal','low'];

function readManifest(path){
    check(!lstatSync(path).isSymbolicLink(),'Stack target manifests cannot be symlinks');
    check(lstatSync(path).size<=1048576,'Stack target manifest exceeds 1 MiB');
    const doc=JSON.parse(readFileSync(path,'utf8'));
    check(doc&&typeof doc==='object'&&doc.schema===1&&Array.isArray(doc.stacks)&&doc.stacks.length<=64,'Invalid stack-targets manifest');
    return doc;
}

function validateEntry(entry,seen){
    check(entry&&typeof entry==='object'&&idPattern.test(entry.id),'Invalid stack target entry id');
    check(!seen.has(entry.id),'Duplicate stack target entry: '+entry.id);
    seen.add(entry.id);
    check(typeof entry.legacyMod==='string'&&entry.legacyMod.trim().length>=1&&entry.legacyMod.length<=160,'Invalid legacyMod label for '+entry.id);
    check(STACK_DOMAINS.includes(entry.domain),'Invalid stack domain for '+entry.id);
    check(STACK_STATUSES.includes(entry.status),'Invalid stack status for '+entry.id);
    const priority=entry.priority??'normal';
    check(STACK_PRIORITIES.includes(priority),'Invalid stack priority for '+entry.id);
    const packages=entry.packages??[];
    check(Array.isArray(packages)&&packages.length<=32&&packages.every(p=>idPattern.test(p))&&new Set(packages).size===packages.length,'Invalid packages for '+entry.id);
    const dependsOn=entry.dependsOn??[];
    check(Array.isArray(dependsOn)&&dependsOn.length<=32&&dependsOn.every(d=>idPattern.test(d)&&d!==entry.id)&&new Set(dependsOn).size===dependsOn.length,'Invalid dependsOn for '+entry.id);
    const notes=entry.notes??'';
    check(typeof notes==='string'&&notes.length<=2000,'Invalid notes for '+entry.id);
    return {id:entry.id,legacyMod:entry.legacyMod.trim(),domain:entry.domain,status:entry.status,priority,packages:[...packages],dependsOn:[...dependsOn],notes};
}

function validateStack(raw){
    check(raw&&typeof raw==='object'&&idPattern.test(raw.id),'Invalid target stack id');
    check(typeof raw.name==='string'&&raw.name.trim().length>=1&&raw.name.length<=120,'Invalid target stack name');
    check(typeof raw.baseline==='string'&&raw.baseline.length<=160,'Invalid target stack baseline');
    check(typeof raw.consumer==='string'&&raw.consumer.length<=120,'Invalid target stack consumer');
    check(!raw.bundle||idPattern.test(raw.bundle),'Invalid target stack bundle');
    check(Array.isArray(raw.entries)&&raw.entries.length<=1024,'Invalid target stack entries');
    const seen=new Set();
    const entries=raw.entries.map(e=>validateEntry(e,seen));
    const byId=new Map(entries.map(e=>[e.id,e]));
    for(const entry of entries){
        for(const dep of entry.dependsOn)check(byId.has(dep),`Unknown stack dependency ${dep} in ${entry.id}`);
    }
    const state=new Map();
    function visit(id,trail){
        const cur=state.get(id);
        if(cur===1)throw new Error('Circular stack target dependency: '+[...trail,id].join(' -> '));
        if(cur===2)return;
        state.set(id,1);
        for(const dep of byId.get(id).dependsOn)visit(dep,[...trail,id]);
        state.set(id,2);
    }
    for(const entry of entries)visit(entry.id,[]);
    const dependents=new Map(entries.map(e=>[e.id,[]]));
    for(const entry of entries)for(const dep of entry.dependsOn)dependents.get(dep).push(entry.id);
    const counts={total:entries.length,byStatus:Object.fromEntries(STACK_STATUSES.map(s=>[s,0])),byDomain:{}};
    for(const entry of entries){
        counts.byStatus[entry.status]+=1;
        counts.byDomain[entry.domain]=(counts.byDomain[entry.domain]??0)+1;
    }
    return {
        id:raw.id,name:raw.name.trim(),baseline:raw.baseline,consumer:raw.consumer,bundle:raw.bundle||null,counts,
        entries:entries.map(e=>({...e,dependents:dependents.get(e.id)}))
    };
}

export function loadStackTargets({repoRoot}){
    const baseFile=join(repoRoot,'stack-targets.json');
    const localFile=join(repoRoot,'.forge-workspace/stack-targets.local.json');
    const base=existsSync(baseFile)?readManifest(baseFile):{schema:1,stacks:[]};
    const merged=new Map();
    for(const stack of base.stacks){
        check(!merged.has(stack.id),'Duplicate target stack: '+stack.id);
        merged.set(stack.id,{...stack,entries:[...(stack.entries||[])]});
    }
    if(existsSync(localFile)){
        const local=readManifest(localFile);
        for(const stack of local.stacks){
            if(!merged.has(stack.id)){
                merged.set(stack.id,{...stack,entries:[...(stack.entries||[])]});
                continue;
            }
            const current=merged.get(stack.id);
            const entryMap=new Map(current.entries.map(e=>[e.id,e]));
            for(const entry of stack.entries||[])entryMap.set(entry.id,entry);
            merged.set(stack.id,{...current,...stack,entries:[...entryMap.values()]});
        }
    }
    return {schema:1,stacks:[...merged.values()].map(validateStack)};
}
