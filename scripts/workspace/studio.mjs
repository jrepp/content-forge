// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {coreKindCounts} from './asset-catalog.mjs';
import {discoverContentPacks,scanModAssets} from '../content-packs.mjs';
import {registryPlan} from '../registry-plan.mjs';

// Use the source indexes directly. Opening the workspace must not rebuild
// every grading catalog or run a registry scan.
function inventory(config,pack,examples,textures){
    const kinds={};
    if(pack.kind==='core')return coreKindCounts(config,textures);
    for(const {kind,target,family} of scanModAssets(pack,{measure:false}).rows){
        kinds[kind]=(kinds[kind]??0)+1;
        if(kind==='textures')textures?.push({target,family});
        if(['textures','structures'].includes(kind)&&kinds[kind]<=4)examples.push({kind,target,family});
    }
    return kinds;
}
export function studio(config,area){
    const issues=[];
    const packs=discoverContentPacks(config,(name,e)=>issues.push(name+' · '+e.message)).map(pack=>{
        const {id,name,kind,namespaces,reviewActors={}}=pack;
        const examples=[],textures=area==='art'?[]:undefined;
        let kinds={};
        try{kinds=inventory(config,pack,examples,textures);}catch(e){issues.push(name+' · '+e.message);}
        return {id,name,kind,namespaces,kinds,examples,reviewActors,textures};
    });
    let bundles=[];
    try{
        bundles=registryPlan(config).packs.map(({id,minecraft,sources})=>({
            id,minecraft,members:sources.map(s=>s.id)
        }));
    }catch{issues.push('Modpack configuration unavailable. Check the mod registry.');}
    return {schema:1,packs,bundles,issues};
}
