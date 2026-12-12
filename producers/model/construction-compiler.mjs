// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Geometry is emitted once; material bindings and block items are cheap children.
import {doorPanelForm} from './panel-layouts.mjs';
import {readFileSync} from 'node:fs';
import {sha256} from '../../scripts/asset-files.mjs';
import {repoRoot} from '../../scripts/config.mjs';
import {join} from 'node:path';
import {constructionBox,stairElements,mirrorHeight,constructionDisplay} from './wood-structure.mjs';
import {prepareModel} from './semantics.mjs';
import {enumerateStates,selectedModels,validateConstructionCatalog,constructionMaterial} from './construction-plan.mjs';
const canonical=name=>`content_forge:block/construction/${name}`;
const target=id=>{const [ns,path]=id.split(':');return `assets/${ns}/models/${path}.json`;};

export function compileConstruction(jobs,catalog) {
    validateConstructionCatalog(catalog);
    if(!Array.isArray(jobs)||jobs.length<1||jobs.length>6||new Set(jobs.map(j=>j.id)).size!==jobs.length)throw new Error('Select 1–6 distinct construction jobs');
    const files=new Map(),geometry=new Set(),materials=new Set(),materialRequests=new Map(),sourceInputs=new Map();
    const emitGeometry=(name,elements)=>{
        if(geometry.has(name))return;geometry.add(name);
        files.set(target(canonical(name)),prepareModel({credit:'content-forge: shared construction geometry v1',display:constructionDisplay,elements}));
    };

    const authored=(family,design)=>{
        const base=`producers/blockbench/construction/${family}/`,p=JSON.parse(readFileSync(join(repoRoot,base+'source-provenance.json'))),entry=p.exports.find(e=>e.group===design),exportPath=base+design+'.json';
        if(!entry||sha256(readFileSync(join(repoRoot,exportPath)))!==entry.sha256||sha256(readFileSync(join(repoRoot,p.source)))!==p.sourceSha256||p.recipe&&sha256(readFileSync(join(repoRoot,p.recipe)))!==p.recipeSha256)throw new Error('Authored source, recipe or export changed');
        const model=JSON.parse(readFileSync(join(repoRoot,exportPath))),recipe=p.recipe?JSON.parse(readFileSync(join(repoRoot,p.recipe)))[design]:null;
        for(const e of model.elements){
            const box=recipe?.find(b=>JSON.stringify([b.from,b.to])===JSON.stringify([e.from,e.to]));
            if(recipe&&!box)throw new Error('Export geometry disagrees with its design');
            const slot=box?.slot||(design==='spruce_panel'&&e.from[0]===2&&e.from[2]===2&&e.to[1]===2?'panel':'frame');
            for(const f of Object.values(e.faces))f.texture='#'+slot;
        }
        const driver=base+'author-driver.mjs';
        if(p.recipe&&sha256(readFileSync(join(repoRoot,driver)))!==p.authorScriptSha256)throw new Error('Original author driver changed');
        for(const path of [base+'source-provenance.json',exportPath,p.source,...(p.recipe?[p.recipe,driver]:['producers/blockbench/construction-panels.mjs'])])sourceInputs.set(path,sha256(readFileSync(join(repoRoot,path))));
        return model.elements;
    };
    const bind=(name,parent,material)=>{
        files.set(`assets/minecraft/models/block/${name}.json`,{parent,textures:{all:`minecraft:block/${material}`,particle:'#all'}});
        return `minecraft:block/${name}`;
    };
    for(const job of jobs) {
        if(job.status!=='ready'||job.action!=='instantiate-family'||!['planks','stairs','slab','fence','log','trapdoor','fence_gate','door','leaves'].includes(job.family)||!catalog.materials[job.wood])throw new Error(`Unsupported or unready construction job: ${job.id}`);
        const expected=`${job.wood}_${job.family}`;if(job.id!==`minecraft:${expected}`||job.name!==expected)throw new Error('Construction identity disagrees with properties');
        const role=catalog.families[job.family].materialRole,profile=constructionMaterial(catalog,job.wood,role);
        if(!profile?.compatibleFamilies?.includes(job.family))throw new Error('Missing compatible material role');
        const material=catalog.materials[job.wood].texture;materials.add(job.wood);
        for(const [slot,value] of Object.entries(profile.slots||{all:profile})) {
            const key=role==='planks'?job.wood:`${job.wood}:${role}:${slot}`;
            const shared=[...materialRequests.values()].find(r=>r.wood===job.wood&&r.profile.texture===value.texture);
            if(shared){if(JSON.stringify(shared.profile)!==JSON.stringify(value))throw new Error('Shared texture has conflicting slot profiles');shared.slots.push(slot);}
            else materialRequests.set(key,{key,wood:job.wood,role,slot,slots:[slot],profile:value});
        }
        let cube,state,itemParent=`minecraft:block/${job.name}`;
        if(['planks','slab'].includes(job.family)){emitGeometry('cube',[constructionBox([0,0,0],[16,16,16])]);cube=bind(material,canonical('cube'),material);}
        if(job.family==='planks')state={multipart:[{apply:{model:cube}}]};
        if(job.family==='slab') {
            emitGeometry('slab_bottom',[constructionBox([0,0,0],[16,8,16])]);
            emitGeometry('slab_top',[constructionBox([0,8,0],[16,16,16])]);
            const lower=bind(job.name,canonical('slab_bottom'),material),upper=bind(job.name+'_top',canonical('slab_top'),material);
            state={multipart:[{when:{type:'bottom'},apply:{model:lower}},{when:{type:'top'},apply:{model:upper}},{when:{type:'double'},apply:{model:cube}}]};
        }
        if(job.family==='stairs') {
            for(const shape of ['straight','inner','outer'])for(const half of ['bottom','top']) {
                const key=`stairs_${shape}_${half}`;emitGeometry(key,half==='top'?mirrorHeight(stairElements(shape)):stairElements(shape));
                bind(job.name+(shape==='straight'?'':`_${shape}`)+(half==='top'?'_top':''),canonical(key),material);
            }
            const parts=[];
            for(const [facing,rotation] of [['north',0],['east',90],['south',180],['west',270]])for(const half of ['bottom','top'])for(const shape of ['straight','inner_left','inner_right','outer_left','outer_right']) {
                const y=(rotation+(shape.endsWith('_left')?270:0))%360;
                parts.push({when:{facing,half,shape},apply:{model:`minecraft:block/${job.name}${shape==='straight'?'':'_'+shape.split('_')[0]}${half==='top'?'_top':''}`,...(y?{y}:{}),uvlock:true}});
            }
            state={multipart:parts};
        }
        if(job.family==='trapdoor') {
            const key='trapdoor_'+profile.geometryDesign,model={elements:authored(profile.sourceFamily,profile.sourceExport)};
            emitGeometry(key,model.elements);
            files.set(`assets/minecraft/models/block/${job.name}.json`,{parent:canonical(key),textures:{frame:`minecraft:block/${profile.slots.frame.texture}`,panel:`minecraft:block/${profile.slots.panel.texture}`,particle:'#frame'}});
            const parts=[];
            for(const [facing,y] of [['north',0],['east',90],['south',180],['west',270]])for(const half of ['bottom','top'])for(const open of ['false','true']) {
                const x=open==='true'?90:half==='top'?180:0;
                parts.push({when:{facing,half,open},apply:{model:itemParent,...(x?{x}:{}),...(y?{y}:{})}});
            }
            state={multipart:parts};
        }
        if(job.family==='door') {
            const bindings={},halves={};
            const textures={frame:`minecraft:block/${profile.slots.frame.texture}`,panel:`minecraft:block/${profile.slots.panel.texture}`,particle:'#frame'};
            for(const half of ['lower','upper']){
                const form=doorPanelForm(profile.geometryDesign,half),elements=authored('doors',form+'_'+half);halves[half]=elements;
                for(const hinge of ['left','right']){
                    const key=`door_${form}_${half}_${hinge}`;
                    const geometry=hinge==='left'?elements:elements.map(e=>({...e,from:[e.from[0],e.from[1],16-e.to[2]],to:[e.to[0],e.to[1],16-e.from[2]],faces:Object.fromEntries(Object.entries(e.faces).map(([d,f])=>[d==='north'?'south':d==='south'?'north':d,{...f}]))}));
                    emitGeometry(key,geometry);const name=`${job.name}_${half}_${hinge}`;
                    files.set(`assets/minecraft/models/block/${name}.json`,{parent:canonical(key),textures});bindings[half+'_'+hinge]=`minecraft:block/${name}`;
                }
            }
            const inventory='door_'+profile.geometryDesign+'_inventory';
            if(!geometry.has(inventory)){
                geometry.add(inventory);const display=structuredClone(constructionDisplay);for(const v of Object.values(display))v.scale=v.scale.map(n=>n*0.5);
                files.set(target(canonical(inventory)),{credit:'content-forge: paired door item geometry',display,elements:['lower','upper'].flatMap((h,i)=>halves[h].map(e=>({...e,from:e.from.map((v,a)=>a===1?v+i*16:v),to:e.to.map((v,a)=>a===1?v+i*16:v)})))});
            }
            files.set(`assets/minecraft/models/block/${job.name}_inventory.json`,{parent:canonical(inventory),textures});itemParent=`minecraft:block/${job.name}_inventory`;
            // A conventional root keeps derivation and repair boundaries explicit.
            files.set(`assets/minecraft/models/block/${job.name}.json`,{parent:bindings.lower_left});
            state={multipart:[]};
            for(const [facing,rotation] of [['east',0],['south',90],['west',180],['north',270]])for(const half of ['lower','upper'])for(const hinge of ['left','right'])for(const open of ['false','true']){
                const y=(rotation+(open==='true'?(hinge==='left'?90:270):0))%360;
                state.multipart.push({when:{facing,half,hinge,open},apply:{model:bindings[half+'_'+hinge],...(y?{y}:{})}});
            }
        }
        if(job.family==='log') {
            const column=constructionBox([0,0,0],[16,16,16]);
            for(const [direction,face] of Object.entries(column.faces))face.texture=['up','down'].includes(direction)?'#end_grain':'#bark';
            emitGeometry('axis_column', [column]);
            files.set(`assets/minecraft/models/block/${job.name}.json`,{parent:canonical('axis_column'),textures:{bark:`minecraft:block/${profile.slots.bark.texture}`,end_grain:`minecraft:block/${profile.slots.end_grain.texture}`,particle:'#bark'}});
            state={variants:{'axis=y':{model:itemParent},'axis=x':{model:itemParent,x:90,y:90},'axis=z':{model:itemParent,x:90}}};
        }
        if(job.family==='leaves') {
            const m=profile.slots.foliage,tinted=m.tint==='consumer-foliage',key='foliage_volume_'+(tinted?'tinted':'authored'),element=constructionBox([0,0,0],[16,16,16]);
            for(const f of Object.values(element.faces)){f.texture='#foliage';if(tinted)f.tintindex=0;}
            emitGeometry(key,[element]);
            files.set(`assets/minecraft/models/block/${job.name}.json`,{parent:canonical(key),textures:{foliage:`minecraft:block/${m.texture}`,particle:'#foliage'}});
            state={multipart:[{apply:{model:itemParent}}]};
        }
        if(job.family==='fence_gate') {
            const models={};
            for(const design of ['closed','open','wall_closed','wall_open']){const key='gate_'+design;emitGeometry(key,authored('gates',design));models[design]=bind(job.name+(design==='closed'?'':'_'+design),canonical(key),material);}
            state={multipart:[]};
            for(const [facing,y] of [['south',0],['west',90],['north',180],['east',270]])for(const open of ['false','true'])for(const in_wall of ['false','true']){
                const design=(in_wall==='true'?'wall_':'')+(open==='true'?'open':'closed');
                state.multipart.push({when:{facing,open,in_wall},apply:{model:models[design],...(y?{y}:{})}});
            }
        }
        if(job.family==='fence') {
            emitGeometry('fence_post',[constructionBox([6,0,6],[10,16,10])]);
            emitGeometry('fence_north_rails',[constructionBox([7,6,0],[9,9,6],['south']),constructionBox([7,12,0],[9,15,6],['south'])]);
            emitGeometry('fence_inventory',[constructionBox([2,0,6],[6,16,10]),constructionBox([10,0,6],[14,16,10]),constructionBox([6,6,7],[10,9,9],['west','east']),constructionBox([6,12,7],[10,15,9],['west','east'])]);
            const post=bind(job.name,canonical('fence_post'),material),rail=bind(job.name+'_rails',canonical('fence_north_rails'),material);
            itemParent=bind(job.name+'_inventory',canonical('fence_inventory'),material);
            state={multipart:[{apply:{model:post}},...['north','east','south','west'].map((direction,i)=>({when:{[direction]:'true'},apply:{model:rail,...(i?{y:i*90}:{})}}))]};
        }
        for(const props of enumerateStates(catalog.families[job.family]))if(selectedModels(state,props).length!==(job.family==='fence'?1+['north','east','south','west'].filter(d=>props[d]==='true').length:1))throw new Error(`Ambiguous state contract: ${job.id}`);
        files.set(`assets/minecraft/blockstates/${job.name}.json`,state);
        files.set(`assets/minecraft/models/item/${job.name}.json`,{parent:itemParent});
    }
    return {files,sourceInputs:[...sourceInputs].map(([path,sha256])=>({path,sha256})),materialRequests:[...materialRequests.values()],materials:[...materials].sort(),uniqueGeometry:[...geometry].sort(),assets:jobs.map(j=>j.id)};
}
