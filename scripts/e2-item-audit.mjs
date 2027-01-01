// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {loadConfig} from './config.mjs';
import {resolveStackReadiness} from './packs.mjs';
import {selectContentPack} from './content-packs.mjs';

const read=file=>JSON.parse(readFileSync(file,'utf8'));
function ref(value,ns='minecraft'){
    const id=value.includes(':')?value:ns+':'+value;
    if(!/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(id)||id.split(/[:/]/).some(s=>!s||s==='.'||s==='..'))
        throw Error('Invalid resource identifier '+id);
    return id;
}

function inspectModel(mods,id){
    const gaps=[],textures={},seen=new Set(),external=new Set();
    function asset(name,dir,ext){
        const [ns,path]=name.split(':');
        return mods.map(m=>join(m.resources,'assets',ns,dir,path+ext)).find(existsSync);
    }
    function inherit(name){
        if(seen.has(name)){gaps.push('Cyclic model parent '+name);return;}
        seen.add(name);
        const file=asset(name,'models','.json');
        if(!file){gaps.push('Missing model '+name);return;}
        const model=read(file);
        if(model.parent){
            const parent=ref(model.parent);
            if(!parent.startsWith('minecraft:'))inherit(parent);
        }
        Object.assign(textures,model.textures);
    }
    inherit(id.replace(':',':item/'));
    for(const slot of Object.keys(textures)){
        let value=textures[slot];
        const aliases=new Set();
        while(value?.startsWith('#')&&!aliases.has(value)){
            aliases.add(value);
            value=textures[value.slice(1)];
        }
        if(!value||value.startsWith('#')){gaps.push('Unresolved texture #'+slot);continue;}
        const name=ref(value);
        if(name.startsWith('minecraft:'))external.add(name);
        else if(!asset(name,'textures','.png'))gaps.push('Missing texture '+name);
    }
    if(!Object.keys(textures).length)gaps.push('No declared textures');
    return {gaps:[...new Set(gaps)],vanillaTextures:[...external].sort()};
}

/** What can be crafted from vanilla items. grow(ids) adds items that come from elsewhere. */
export function recipeGraph(mods){
    const recipes=[],available=new Set(),tags=new Map();
    for(const {resources,id} of mods){
        const dir=join(resources,'data',id,'recipes');
        for(const file of (existsSync(dir)?readdirSync(dir,{recursive:true}):[]).filter(f=>f.endsWith('.json')).sort()){
            const r=read(join(dir,file));
            const result=typeof r.result==='string'?r.result:r.result?.item;
            if(!result)continue;
            const needs=r.ingredients??(r.key?Object.values(r.key):[r.ingredient]);
            recipes.push({needs,result:ref(result)});
        }
        // What machines make. The machine itself has to be obtainable too.
        const machines=join(resources,id+'-machines.json');
        if(existsSync(machines))for(const r of read(machines).recipes){
            const needs=[id+':'+r.machine,r.input,...(r.infusion?[r.infusion]:[])].map(item=>({item}));
            recipes.push({needs,result:ref(r.result)});
        }
    }
    function tagValues(id){
        if(!tags.has(id)){
            const [ns,path]=id.split(':');
            const entries=[];
            for(const {resources} of mods){
                const file=join(resources,'data',ns,'tags/items',path+'.json');
                if(!existsSync(file))continue;
                const tag=read(file);
                if(tag.replace)entries.length=0;
                for(const entry of tag.values)entries.push(entry.id??entry);
            }
            tags.set(id,entries);
        }
        return tags.get(id);
    }
    function satisfied(input,seen=new Set()){
        if(Array.isArray(input))return input.some(v=>satisfied(v,seen));
        if(input?.item){
            const name=ref(input.item);
            return name.startsWith('minecraft:')||available.has(name);
        }
        if(!input?.tag)return false;
        const tag=ref(input.tag);
        if(seen.has(tag))return false;
        const next=new Set(seen).add(tag);
        return tagValues(tag).some(v=>satisfied(v.startsWith('#')?{tag:v.slice(1)}:{item:v},next));
    }
    function grow(ids=[]){
        for(const id of ids)available.add(id);
        let before;
        do{
            before=available.size;
            for(const {needs,result} of recipes){
                if(needs.length&&needs.every(v=>satisfied(v)))available.add(result);
            }
        }while(before!==available.size);
    }
    grow();
    return {available,recipes,grow};
}

function exportedIds(registry){
    if(registry===undefined)return null;
    const items=Array.isArray(registry)?registry:registry?.items??registry?.itemIds;
    if(!items||typeof items!=='object')throw Error('Expected runtime item registry');
    const ids=Array.isArray(items)?items.map(v=>typeof v==='string'?v:v.id):Object.keys(items);
    return new Set(ids.map(id=>ref(id)));
}

/** Compute dependencies across the whole stack before narrowing the report. */
export function auditItems(mods,{runtimeRegistry,pack}={}){
    const runtimeIds=exportedIds(runtimeRegistry);
    const {available,recipes}=recipeGraph(mods);
    const details=new Map();
    if(pack&&!mods.some(m=>m.id===pack))throw Error('Unknown tech pack '+pack);
    for(const mod of mods){
        if(pack&&mod.id!==pack)continue;
        const spec=read(join(mod.resources,mod.id+'-registry.json'));
        const langFile=join(mod.resources,'assets',mod.id,'lang/en_us.json');
        const lang=existsSync(langFile)?read(langFile):{};
        for(const kind of ['item','block'])for(const entry of spec[kind+'s']??[]){
            const id=ref(entry.id??entry,mod.id);
            if(details.has(id))throw Error('Duplicate registered output '+id);
            const {gaps,vanillaTextures}=inspectModel(mods,id);
            const translation=kind+'.'+id.replace(':','.');
            const recipe=available.has(id);
            const runtime=!runtimeIds?'unverified':runtimeIds.has(id)?'present':'absent';
            // World effects and planted crops are never themselves crafting ingredients.
            const createdBy=kind==='block'&&entry.createdBy?ref(entry.createdBy,mod.id):null;
            const reachable=recipe||Boolean(createdBy&&available.has(createdBy)&&(!runtimeIds||runtimeIds.has(createdBy)));
            if(!reachable)gaps.push(createdBy?'Missing reachable producer '+createdBy:'Recipe unreachable from vanilla ingredients');
            if(!lang[translation]?.trim())gaps.push('Missing translation '+translation);
            if(runtime==='absent')gaps.push('Missing from supplied runtime export');
            details.set(id,{id,pack:mod.id,kind,recipe,createdBy,reachable,runtime,vanillaTextures,gaps});
        }
    }
    const required=[...details.keys()].sort();
    const items=required.map(id=>details.get(id));
    const unreachable=required.filter(id=>!details.get(id).reachable);
    return {schema:1,required,unreachable,items,summary:{
        required:required.length,reachable:required.length-unreachable.length,unreachable:unreachable.length,
        recipeCount:recipes.filter(r=>details.has(r.result)).length,withGaps:items.filter(row=>row.gaps.length).length,
        runtimeRegistry:runtimeIds?'supplied':'not supplied'
    }};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const {values}=parseArgs({options:{pack:{type:'string'},json:{type:'boolean'},'runtime-registry':{type:'string'}}});
    const config=loadConfig(),stack=resolveStackReadiness(config,'enigmatica_2_179');
    const mods=stack.packs.filter(p=>p.id.startsWith('forge_')).map(p=>selectContentPack(config,p.id)).filter(p=>p.registers);
    const runtimeRegistry=values['runtime-registry']?read(values['runtime-registry']):undefined;
    const report=auditItems(mods,{runtimeRegistry,pack:values.pack});
    if(values.json)console.log(JSON.stringify(report,null,2));
    else{
        const s=report.summary;
        console.log(s.reachable+'/'+s.required+' reachable · '+s.withGaps+' with gaps · runtime registry '+s.runtimeRegistry);
        for(const row of report.items)if(row.gaps.length)console.log(row.id+'  '+row.gaps.join(' · '));
    }
    if(report.summary.withGaps)process.exitCode=1;
}
