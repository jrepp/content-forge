// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
/** Checks a Better Questing book against what a server has and what its players can get. */
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {loadConfig} from './config.mjs';
import {selectContentPack} from './content-packs.mjs';
import {recipeGraph} from './e2-item-audit.mjs';
import {resolveStackReadiness} from './packs.mjs';

const ANY=32767;
const ITEM_TASKS={'bq_standard:retrieval':'requiredItems','bq_standard:optional_retrieval':'requiredItems','bq_standard:crafting':'requiredItems'};
const ITEM_REWARDS={'bq_standard:item':'rewards','bq_standard:choice':'choices'};
const LOGIC={
    AND:(n,all)=>n>=all,OR:n=>n>0,NAND:(n,all)=>n<all,NOR:n=>n===0,XOR:n=>n===1,XNOR:(n,all)=>n===all-1,
};

/** Saved files carry the NBT type behind each key and keep lists as numbered objects. */
export function plain(value,type){
    if(Array.isArray(value))return value.map(v=>plain(v));
    if(!value||typeof value!=='object')return value;
    const entries=Object.entries(value).map(([key,child])=>{
        const [,name,kind]=/^(.*?)(?::(\d+))?$/s.exec(key);
        return [name,plain(child,kind)];
    });
    return type==='9'?entries.sort((a,b)=>a[0]-b[0]).map(e=>e[1]):Object.fromEntries(entries);
}

const list=value=>Array.isArray(value)?value:Object.values(value??{});

/** Old item to the one the server has: {kind:'vanilla'|'quest'|'item'|'missing', id, source}. */
export function itemResolver(mappings,registry){
    const entries=mappings?.items??[],names=new Map();
    for(const {from,damage,to} of entries){
        names.set(from.toLowerCase()+(damage===undefined?'':'@'+damage),to);
    }
    const ids=new Set(Array.isArray(registry)?registry:Object.keys(registry.items));
    return stack=>{
        let id=stack.id.toLowerCase(),damage=Number(stack.Damage??0);
        // A placeholder stands for an item that was missing when the book was saved.
        if(id==='betterquesting:placeholder'&&stack.tag?.orig_id){
            id=stack.tag.orig_id.toLowerCase();
            damage=damage>0?damage:Number(stack.tag.orig_meta??0);
        }
        if(!id.includes(':'))id='minecraft:'+id;
        const source=id+(damage===ANY?'':'@'+damage);
        if(id==='bq_standard:loot_chest'||id==='betterquesting:extra_life')return {kind:'quest',id,source};
        let to=names.get(id+'@'+damage)??names.get(id);
        if(!to&&damage===ANY)to=entries.find(e=>e.from.toLowerCase()===id)?.to;
        // The server converts vanilla items itself, so their new names are not checked here.
        if(!to&&id.startsWith('minecraft:'))return {kind:'vanilla',id,source};
        to??=id;
        return to.startsWith('minecraft:')||ids.has(to)?{kind:'item',id:to,source}:{kind:'missing',source};
    };
}

// Compare parsed NBT without retaining its values in the public report.
function tagKey(tag){
    return JSON.stringify(tag??{},(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
        ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
}

function readBook(saved,resolve){
    const book=plain(saved);
    const chapters=list(book.questLines).sort((a,b)=>(a.order??0)-(b.order??0)).map(line=>({
        name:line.properties?.betterquesting?.name??'',
        quests:list(line.quests).map(q=>Number(q.id)),
    }));
    const quests=list(book.questDatabase).map(quest=>{
        const props=Object.fromEntries(Object.entries(quest.properties?.betterquesting??{}).map(([k,v])=>[k.toLowerCase(),v]));
        const stacks=(parts,key,kinds)=>list(parts).map(part=>({
            type:part[key],items:kinds[part[key]]?list(part[kinds[part[key]]]).map(resolve):[],
        }));
        return {
            id:Number(quest.questID),name:props.name??'',
            icon:typeof props.icon?.id==='string'&&props.icon.id?resolve(props.icon):null,
            iconTag:tagKey(props.icon?.tag),
            needs:list(quest.preRequisites).map(Number),
            questLogic:LOGIC[props.questlogic]??LOGIC.AND,taskLogic:LOGIC[props.tasklogic]??LOGIC.AND,
            tasks:stacks(quest.tasks,'taskID',ITEM_TASKS),rewards:stacks(quest.rewards,'rewardID',ITEM_REWARDS),
        };
    });
    return {chapters,quests};
}

/** Quests that require themselves, as one list of IDs for each group. */
function circles(quests){
    const byId=new Map(quests.map(q=>[q.id,q])),order=new Map(),low=new Map(),open=[],found=[];
    for(const start of quests){
        if(order.has(start.id))continue;
        const work=[[start,0]];
        while(work.length){
            const frame=work.at(-1),[quest]=frame;
            if(!frame[1]&&!order.has(quest.id)){
                order.set(quest.id,order.size);
                low.set(quest.id,order.get(quest.id));
                open.push(quest.id);
            }
            const next=quest.needs[frame[1]++];
            if(next!==undefined){
                if(!byId.has(next))continue;
                if(!order.has(next))work.push([byId.get(next),0]);
                else if(open.includes(next))low.set(quest.id,Math.min(low.get(quest.id),order.get(next)));
                continue;
            }
            work.pop();
            const parent=work.at(-1)?.[0];
            if(parent)low.set(parent.id,Math.min(low.get(parent.id),low.get(quest.id)));
            if(low.get(quest.id)!==order.get(quest.id))continue;
            const group=open.splice(open.indexOf(quest.id));
            if(group.length>1||quest.needs.includes(quest.id))found.push(group.sort((a,b)=>a-b));
        }
    }
    return found;
}

/**
 * Plays the book: whatever can be crafted, or comes from a quest that can be finished, can be handed in.
 * Returns the IDs of the quests that can be finished.
 */
function play(quests,lootItems,mods,given=()=>false){
    const graph=recipeGraph(mods),done=new Set();
    const obtainable=item=>item.kind==='vanilla'||item.kind==='quest'||given(item)
        ||item.kind==='item'&&(item.id.startsWith('minecraft:')||graph.available.has(item.id));
    let before;
    do{
        before=done.size;
        const gained=[];
        for(const quest of quests){
            if(done.has(quest.id)||!quest.questLogic(quest.needs.filter(id=>done.has(id)).length,quest.needs.length)&&quest.needs.length)continue;
            const ready=quest.tasks.filter(t=>t.type==='bq_standard:optional_retrieval'||t.items.every(obtainable)).length;
            if(quest.tasks.length&&!quest.taskLogic(ready,quest.tasks.length))continue;
            done.add(quest.id);
            for(const item of quest.rewards.flatMap(r=>r.items)){
                if(item.kind==='item')gained.push(item.id);
                if(item.id==='bq_standard:loot_chest')gained.push(...lootItems);
            }
        }
        graph.grow(gained);
    }while(before!==done.size);
    return {done,obtainable};
}

export function checkBook(saved,{registry,mappings,mods=[],loot}={}){
    const resolve=itemResolver(mappings,registry);
    const {chapters,quests}=readBook(saved,resolve);
    const groups=list(plain(loot??{}).groups).map(group=>({
        name:group.name,items:list(group.rewards).flatMap(entry=>list(entry.items)).map(resolve),
    }));
    const lootItems=groups.flatMap(g=>g.items).filter(i=>i.kind==='item').map(i=>i.id);
    const {done,obtainable}=play(quests,lootItems,mods);
    const ids=new Set(quests.map(q=>q.id)),placed=new Map();
    for(const chapter of chapters)for(const id of chapter.quests)placed.set(id,chapter.name);
    const looped=circles(quests),inCircle=new Set(looped.flat());

    const errors=[];
    if(ids.size!==quests.length)errors.push('Several quests have the same ID');
    for(const group of looped)errors.push('Quests require each other: '+group.join(', '));
    for(const chapter of chapters)for(const id of chapter.quests)if(!ids.has(id))errors.push('Chapter shows quest '+id+', which does not exist');

    const rows=quests.map(quest=>{
        const problems=[];
        for(const id of quest.needs)if(!ids.has(id)){
            problems.push('Requires quest '+id+', which does not exist');
            errors.push('Quest '+quest.id+' requires quest '+id+', which does not exist');
        }
        const unique=parts=>[...new Map(parts.flatMap(p=>p.items).map(i=>[i.source,i])).values()];
        for(const item of unique(quest.tasks)){
            if(item.kind==='missing')problems.push('Asks for '+item.source+', which the server does not have');
            else if(!obtainable(item))problems.push('Asks for '+item.source+', which has no known recipe or reward');
        }
        const unclaimable=unique(quest.rewards).filter(i=>i.kind==='missing');
        for(const item of unclaimable)problems.push('Gives '+item.source+', which the server does not have');
        if(!placed.has(quest.id))problems.push('Is in no chapter');
        const finished=done.has(quest.id);
        return {id:quest.id,name:quest.name,icon:quest.icon,chapter:placed.get(quest.id)??null,canFinish:finished,canClaim:!unclaimable.length,
            waitsFor:finished?[]:quest.needs.filter(id=>!done.has(id)),inCircle:inCircle.has(quest.id),problems};
    });

    // What adding all items of one mod would change, everything else left as it is.
    const wanted=new Map();
    for(const quest of quests)for(const part of [...quest.tasks,...quest.rewards])for(const item of part.items){
        if(item.kind==='vanilla'||item.kind==='quest'||item.kind==='item'&&obtainable(item))continue;
        const mod=item.source.split(':')[0];
        if(!wanted.has(mod))wanted.set(mod,{missing:new Set(),unobtainable:new Set()});
        wanted.get(mod)[item.kind==='missing'?'missing':'unobtainable'].add(item.source);
    }
    const mods_=[...wanted].map(([mod,w])=>({
        mod,missing:w.missing.size,unobtainable:w.unobtainable.size,
        unlocks:play(quests,lootItems,mods,i=>i.source.startsWith(mod+':')).done.size-done.size,
    })).sort((a,b)=>b.unlocks-a.unlocks||b.missing-a.missing||a.mod.localeCompare(b.mod));

    // A missing display item can affect many nodes without blocking any task.
    const icons=quests.map(q=>q.icon).filter(Boolean);
    const missing=new Map();
    for(const {icon,iconTag} of quests)if(icon?.kind==='missing'){
        const mod=icon.source.split(':')[0];
        if(!missing.has(mod))missing.set(mod,new Map());
        const sources=missing.get(mod);
        if(!sources.has(icon.source))sources.set(icon.source,{count:0,tags:new Set()});
        const entry=sources.get(icon.source);
        entry.count++;
        entry.tags.add(iconTag);
    }
    const iconGaps=Array.from(missing,([mod,sources])=>({
        mod,references:[...sources.values()].reduce((a,b)=>a+b.count,0),
        items:Array.from(sources,([source,{count,tags}])=>({source,count,tagVariants:tags.size})).sort((a,b)=>b.count-a.count||a.source.localeCompare(b.source)),
    })).sort((a,b)=>b.references-a.references||a.mod.localeCompare(b.mod));
    return {schema:1,errors,iconGaps,summary:{
        iconReferences:icons.length,iconMissing:iconGaps.reduce((n,g)=>n+g.references,0),
        quests:quests.length,chapters:chapters.length,
        canFinish:done.size,canClaim:rows.filter(r=>r.canClaim).length,both:rows.filter(r=>r.canFinish&&r.canClaim).length,
        lootItems:groups.reduce((n,g)=>n+g.items.length,0),lootMissing:groups.reduce((n,g)=>n+g.items.filter(i=>i.kind==='missing').length,0),
    },mods:mods_,quests:rows};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const {values,positionals}=parseArgs({allowPositionals:true,options:{
        registry:{type:'string'},mappings:{type:'string'},loot:{type:'string'},chapter:{type:'string'},json:{type:'boolean'},
    }});
    if(positionals.length!==1||!values.registry){
        console.error('Usage: quest-check.mjs BOOK --registry FILE [--mappings FILE] [--loot FILE] [--chapter NAME] [--json]');
        process.exit(2);
    }
    const read=file=>file&&JSON.parse(readFileSync(file,'utf8'));
    const config=loadConfig();
    const mods=resolveStackReadiness(config,'enigmatica_2_179').packs.map(p=>selectContentPack(config,p.id)).filter(p=>p?.registers);
    const report=checkBook(read(positionals[0]),{registry:read(values.registry),mappings:read(values.mappings),loot:read(values.loot),mods});
    if(values.json)console.log(JSON.stringify(report,null,2));
    else{
        const s=report.summary;
        console.log(s.quests+' quests in '+s.chapters+' chapters · '+s.canFinish+' can be finished · '+s.canClaim+' have rewards that exist · '+s.both+' both');
        console.log(s.iconMissing+' of '+s.iconReferences+' quest icon references unresolved in the registry audit');
        if(s.lootItems)console.log('Loot: '+(s.lootItems-s.lootMissing)+' of '+s.lootItems+' items exist');
        for(const error of report.errors)console.log('ERROR '+error);
        if(values.chapter){
            for(const row of report.quests)if(row.chapter===values.chapter&&(row.problems.length||!row.canFinish||row.icon?.kind==='missing')){
                console.log('#'+row.id+' '+row.name+(row.waitsFor.length?'  (waits for '+row.waitsFor.join(', ')+')':''));
                if(row.icon?.kind==='missing')console.log('    Unresolved icon '+row.icon.source);
                for(const problem of row.problems)console.log('    '+problem);
            }
        }else{
            console.log('\nMod                        Missing  No way to get  Quests it would open');
            for(const m of report.mods)console.log(m.mod.padEnd(26)+String(m.missing).padStart(8)+String(m.unobtainable).padStart(15)+String(m.unlocks).padStart(22));
        }
    }
    if(report.errors.length)process.exitCode=1;
}
