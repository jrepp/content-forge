// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync,readFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';

const valid=name=>typeof name==='string'&&/^[a-z0-9_-]+:[a-z0-9_./-]+$/.test(name)&&!name.includes('..');
function asset(root,kind,name){
    if(typeof name!=='string')return;
    const id=name.includes(':')?name:'minecraft:'+name;
    if(!valid(id))return;
    const [ns,path]=id.split(':');
    const file=join(root,'merged/assets',ns,kind,path+(kind==='textures'?'.png':'.json'));
    if(existsSync(file)&&realpathSync(file)===file)return file;
}
function json(root,kind,id){
    const file=asset(root,kind,id);
    if(file)return JSON.parse(readFileSync(file,'utf8'));
}
const preferred=['front','all','top','side','texture','end','bottom','particle'];

// A preview represents one face. Resolve actual model bindings before considering
// the similarly named PNG the converter also emits for its procedural contact sheet.
export function swatch(root,id){
    if(!valid(id))throw Error('Invalid block');
    const [ns,key]=id.split(':');
    const state=json(root,'blockstates',id);
    const first=apply=>(Array.isArray(apply)?apply[0]:apply)?.model;
    const variant=first(Object.values(state?.variants??{})[0]);
    const models=variant?[variant]:state?.multipart?.map(row=>first(row.apply)).filter(Boolean)??[];
    if(!models.length)models.push(ns+':block/'+key);
    const candidates=[];
    for(let model of models.slice(0,32)){
        const seen=new Set(),refs=Object.create(null);
        let elements;
        while(model&&!seen.has(model)&&seen.size<20){
            seen.add(model);
            const body=json(root,'models',model);
            if(!body)break;
            for(const [k,v] of Object.entries(body.textures??{}))refs[k]??=v;
            elements??=body.elements;
            model=body.parent;
        }
        const faces=(elements??[]).flatMap(el=>Object.values(el.faces??{}).map(f=>f.texture));
        const bindings=faces.length?faces:Object.keys(refs).map(k=>'#'+k);
        for(let ref of new Set(bindings)){
            if(typeof ref!=='string')continue;
            const rank=preferred.indexOf(ref.slice(1));
            for(let i=0;i<20&&typeof ref==='string'&&ref.startsWith('#');i++)ref=refs[ref.slice(1)];
            if(typeof ref!=='string'||ref.startsWith('#'))continue;
            const file=asset(root,'textures',ref);
            if(!file)continue;
            const generated=/^forge_unification:block\/(?:recovered_|detail_|glow_face_)/.test(ref);
            const vanilla=!ref.includes(':')||ref.startsWith('minecraft:');
            const kind=generated?'generated':vanilla?'vanilla':'mod';
            const score=(generated?40:vanilla?20:0)+(rank<0?6:rank);
            candidates.push({kind,file,ref,score});
        }
    }
    if(candidates.length)return candidates.sort((a,b)=>a.score-b.score)[0];
    return {kind:'unresolved'};
}

export function textureAudit(root,groups,mods,limit=12){
    const counts={mod:0,vanilla:0,generated:0,unresolved:0};
    const samples=[],byMod=[],cache=new Map();
    for(const mod of mods.length?mods:[...groups.keys()].sort()){
        const rows=groups.get(mod);
        const totals={mod,entries:rows.length,generated:0,unresolved:0};
        for(const [index,row] of rows.entries()){
            if(!cache.has(row.id))cache.set(row.id,swatch(root,row.id));
            const {kind,ref}=cache.get(row.id);
            counts[kind]++;
            if(kind==='generated'||kind==='unresolved'){
                totals[kind]++;
                const page=Math.floor(index/12);
                samples.push({mod,source:row.source,kind,texture:ref,page,placements:row.count,
                    preview:`./forge lab preview ${mod} --page ${page}`});
            }
        }
        if(totals.generated||totals.unresolved)byMod.push(totals);
    }
    samples.sort((a,b)=>b.placements-a.placements||a.source.localeCompare(b.source));
    byMod.sort((a,b)=>(b.generated+b.unresolved)-(a.generated+a.unresolved));
    return {schema:1,counts,byMod,total:samples.length,samples:samples.slice(0,limit),
        scope:'One representative face per source entry. Shared or vanilla textures can be intentional. Mod textures still need visual review.'};
}
