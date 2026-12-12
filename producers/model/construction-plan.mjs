// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Demand and semantic planning only; a route never implies visual approval.
import {isConstructionRaster,validateConstructionRaster} from '../raster/construction-materials.mjs';
import {PANEL_FORMS,panelDepth,doorPanelForm} from './panel-layouts.mjs';
import {decodePNG} from '../raster/png.mjs';
import {readFileSync,existsSync} from 'node:fs';
import {sha256,containedPath} from '../../scripts/asset-files.mjs';
import {matchesState,resourceTarget} from '../../scripts/review/resolve.mjs';

export const constructionMaterial=(catalog,wood,role='planks')=>role==='planks'?(catalog.materials[wood]?{...catalog.materialDefaults,...catalog.materials[wood]}:null):(catalog.materialRoles?.[role]?.[wood]||null);

export function validateConstructionCatalog(catalog) {
    if(catalog.schema!==1 || !catalog.id || !Array.isArray(catalog.woods) || !catalog.families || !catalog.materials)throw new Error('Invalid construction catalog');
    if(catalog.woods.length>64||new Set(catalog.woods).size!==catalog.woods.length||catalog.woods.some(w=>typeof w!=='string'||!/^[a-z0-9_]+$/.test(w)))throw new Error('Invalid material/wood identities');
    for(const [name,f] of Object.entries(catalog.families)) {
        if(!/^[a-z_]+$/.test(name) || typeof f.implemented!=='boolean' || !f.geometry || !f.tool || !f.silhouette || !f.item || !Array.isArray(f.review) || !f.review.length)throw new Error(`Incomplete family properties: ${name}`);
        if(!Number.isFinite(f.priority)||f.priority<0||f.priority>100||!Array.isArray(f.materialSlots)||!f.materialSlots.length||!f.materialRole)throw new Error(`Invalid family routing: ${name}`);
        if(!f.visualProperties || !f.nonVisualProperties || !Array.isArray(f.invalidWhen))throw new Error(`Missing state contract: ${name}`);
        for(const [key,values] of Object.entries({...f.visualProperties,...f.nonVisualProperties})) {
            if(!/^[a-z_]+$/.test(key) || !Array.isArray(values) || !values.length || values.some(v=>typeof v!=='string') || new Set(values).size!==values.length)throw new Error(`Invalid property domain: ${name}.${key}`);
        }
        if(Object.keys(f.visualProperties).some(k=>k in f.nonVisualProperties))throw new Error(`Property has two owners: ${name}`);
        enumerateStates(f);
    }
    for(const wood of Object.keys(catalog.materials)) {
        const m=constructionMaterial(catalog,wood);
        if(!catalog.woods.includes(wood) || m.texture!==`${wood}_planks` || m.recipe!=='planks' || !m.silhouette || !m.palette || !m.references?.length || !m.review)throw new Error(`Incomplete material profile: ${wood}`);
        if(!Array.isArray(m.paletteRgb)||m.paletteRgb.length!==3||m.paletteRgb.some(v=>!Number.isInteger(v)||v<0||v>255))throw new Error(`Invalid declared palette: ${wood}`);
    }
    for(const [role,profiles] of Object.entries(catalog.materialRoles||{}))for(const [wood,m] of Object.entries(profiles)) {
        const families=Object.entries(catalog.families).filter(([name,f])=>f.materialRole===role&&m.compatibleFamilies?.includes(name));
        if(!catalog.woods.includes(wood)||!families.length||!m.silhouette||!m.review)throw new Error(`Invalid role profile: ${wood}:${role}`);
        if(role==='trapdoor-panels'&&(!PANEL_FORMS.includes(m.morphology)||catalog.families.trapdoor.designsByWood?.[wood]!==m.geometryDesign||catalog.families.trapdoor.designContracts?.[m.geometryDesign]!==m.morphology))throw new Error('Unsupported panel design');
        if(role==='door-panels'&&(!PANEL_FORMS.includes(m.geometryDesign)||catalog.families.door.designsByWood?.[wood]!==m.geometryDesign))throw new Error('Unsupported door joinery');
        for(const slot of new Set(families.flatMap(([,f])=>f.materialSlots))) {
            const t=m.slots?.[slot],suffix=role==='foliage'&&slot==='foliage'?'leaves':['trapdoor-panels','door-panels'].includes(role)&&['frame','panel'].includes(slot)?'planks':slot==='bark'?'log':slot==='end_grain'?'log_top':null;
            if(!suffix||(!isConstructionRaster(t)&&t?.texture!==`${wood}_${suffix}`)||(!isConstructionRaster(t)&&t.recipe!==(role==='foliage'?'leaves':['trapdoor-panels','door-panels'].includes(role)?'planks':slot==='bark'?'wood':'log_top'))||!t.references?.length||!t.review||!t.silhouette||!Array.isArray(t.paletteRgb)||t.paletteRgb.length!==3||t.paletteRgb.some(v=>!Number.isInteger(v)||v<0||v>255))throw new Error(`Incomplete role slot: ${wood}:${role}:${slot}`);
            if(role==='foliage'&&(t.opacity!=='cutout'||t.neutralBase!==180||t.tint!==catalog.families.leaves.tintByWood?.[wood]))throw new Error('Incomplete foliage alpha/tint contract');
            if(isConstructionRaster(t)){if(t.recipe==='construction-bark-v1'&&slot!=='bark'||t.recipe==='construction-paper-v1'&&(slot!=='panel'||wood!=='cherry'||t.texture!=='cherry_paper_panel'))throw new Error('Custom material uses the wrong role slot');validateConstructionRaster(t);}
        }
    }
    const p=catalog.materialPolicy;
    if(p?.size!==16 || p.opacity!=='opaque' || p.emission!=='none' || JSON.stringify(p.normal)!=='[128,128,255,255]' || JSON.stringify(p.specular)!=='[0,0,0,255]')throw new Error('Unsupported material/channel policy');
    return catalog;
}
export function enumerateStates(family) {
    let states=[{}];
    for(const [key,values] of Object.entries({...family.visualProperties,...family.nonVisualProperties})) {
        if(!Array.isArray(values) || states.length*values.length>2048)throw new Error('State matrix exceeds 2048 combinations');
        states=states.flatMap(s=>values.map(v=>({...s,[key]:v})));
    }
    return states.filter(s=>!(family.invalidWhen||[]).some(c=>matchesState(c,s)));
}
export function constructionIdentity(target,catalog) {
    const match=/^assets\/minecraft\/(?:blockstates|models\/(?:block|item))\/([a-z0-9_]+)\.json$/.exec(target);
    if(!match)return null;
    for(const wood of [...catalog.woods].sort((a,b)=>b.length-a.length)) {
        const suffix=match[1].startsWith(wood+'_')?match[1].slice(wood.length+1):null;
        if(suffix && catalog.families[suffix])return {id:`minecraft:${match[1]}`,name:match[1],wood,family:suffix};
    }
    return null;
}
export function selectedModels(state,properties) {
    if(state.multipart)return state.multipart.filter(p=>matchesState(p.when,properties)).flatMap(p=>p.apply);
    return Object.entries(state.variants||{}).filter(([key])=>matchesState(Object.fromEntries(key?key.split(',').map(p=>p.split('=')):[]),properties)).flatMap(([,v])=>v);
}
function inside(elements,p) {return elements.some(e=>e.from?.every((v,i)=>p[i]>v&&p[i]<e.to[i]));}
function inverseRotate(p,apply) {
    let [x,y,z]=p.map(v=>v-8);
    for(let i=0;i<((360-(apply.y||0))%360)/90;i++)[x,z]=[-z,x];
    for(let i=0;i<((360-(apply.x||0))%360)/90;i++)[y,z]=[z,-y];
    return [x+8,y+8,z+8];
}
export function inspectConstruction(pack,identity,family) {
    const inputs={},issues=[],jsonCache=new Map(),inheritCache=new Map(),pngCache=new Map(),checkedSolids=new Set();
    const read=target=>{
        if(jsonCache.has(target))return jsonCache.get(target);
        const p=containedPath(pack,target);if(!existsSync(p))return null;
        const bytes=readFileSync(p);if(bytes.length>8*1024*1024)throw new Error('Construction input exceeds 8 MiB');
        inputs[target]=sha256(bytes);const value=JSON.parse(bytes);jsonCache.set(target,value);return value;
    };
    const inherit=(id,seen=[])=>{
        if(inheritCache.has(id))return inheritCache.get(id);
        if(seen.includes(id)||seen.length>=32)throw new Error('Model parent cycle/depth');
        const m=read(resourceTarget(id,'models'));if(!m)throw new Error(`Missing model ${id}`);
        const base=m.parent?inherit(m.parent,[...seen,id]):{};
        const value={...base,...m,textures:{...base.textures,...m.textures}};inheritCache.set(id,value);return value;
    };
    const stateTarget=`assets/minecraft/blockstates/${identity.name}.json`,state=read(stateTarget);
    if(!state)return {status:'absent',issues:[{code:'missing-blockstate',target:stateTarget}],inputs,statesChecked:0};
    if(!family.implemented)return {status:'unqualified',issues:[{code:'producer-contract-pending',target:stateTarget}],inputs,statesChecked:0};
    if(identity.family==='trapdoor'&&!family.designsByWood?.[identity.wood])return {status:'unqualified',issues:[{code:'panel-design-unqualified'}],inputs,statesChecked:0};
    let checked=0;
    try {
        for(const props of enumerateStates(family)) {
            const applies=selectedModels(state,props);
            if(applies.length!==(identity.family==='fence'?1+['north','east','south','west'].filter(d=>props[d]==='true').length:1)){issues.push({code:state.variants&&Object.values(state.variants).some(Array.isArray)?'random-alternatives-unqualified':'state-selection',properties:props,selected:applies.length});break;}
            if(applies.some(a=>![0,90,180,270].includes(a.x||0)||![0,90,180,270].includes(a.y||0))){issues.push({code:'block-rotation-unqualified',properties:props});break;}
            const models=applies.map(a=>({apply:a,...inherit(a.model)})),m={elements:models.flatMap(m=>m.elements||[])};checked++;
            if(!m.elements?.length){issues.push({code:'empty-geometry',properties:props});break;}
            if(m.elements.some(e=>!Array.isArray(e.from)||!Array.isArray(e.to)||e.from.length!==3||e.to.length!==3||e.from.some((v,i)=>!Number.isFinite(v)||!Number.isFinite(e.to[i])||v<0||e.to[i]>16||v>e.to[i]))){issues.push({code:'invalid-box-geometry',properties:props});break;}
            if(!m.elements.some(e=>Object.keys(e.faces||{}).length)){issues.push({code:'no-drawable-faces',properties:props});break;}
            if(m.elements.some(e=>e.rotation?.angle)){issues.push({code:'element-rotation-unqualified',properties:props});break;}
            if(identity.family==='leaves') {
                const model=models[0],tinted=family.tintByWood[identity.wood]==='consumer-foliage',texture=model.textures?.foliage||model.textures?.all;
                if(texture!==`minecraft:block/${identity.wood}_leaves`||model.elements.length!==1||Object.values(model.elements[0].faces||{}).length!==6||Object.values(model.elements[0].faces||{}).some(f=>(f.tintindex===0)!==tinted)){issues.push({code:'wrong-foliage-face-contract',properties:props});break;}
                const target=resourceTarget(texture,'textures');let image=pngCache.get(target);if(!image){const bytes=readFileSync(containedPath(pack,target));inputs[target]=sha256(bytes);image=decodePNG(bytes);pngCache.set(target,image);}
                let gaps=0,solid=0,invalid=false;for(let i=0;i<image.data.length;i+=4){const a=image.data[i+3];if(a===0)gaps++;else if(a===255){solid++;if(tinted&&(image.data[i]!==image.data[i+1]||image.data[i]!==image.data[i+2]))invalid=true;}else invalid=true;}
                if(!gaps||solid<image.width*image.height/5||invalid){issues.push({code:'wrong-foliage-alpha-or-tint',properties:props});break;}
            }
            if(identity.family==='log') {
                const model=models[0],a=model.apply;
                if(![0,90,180,270].includes(a.x||0)||![0,90,180,270].includes(a.y||0))throw new Error('Unsupported column rotation');
                const directions={up:[8,16,8],down:[8,0,8],east:[16,8,8],west:[0,8,8],north:[8,8,0],south:[8,8,16]};
                const texture=ref=>{const seen=new Set();while(ref?.startsWith('#')){if(seen.has(ref))throw new Error('Texture cycle');seen.add(ref);ref=model.textures?.[ref.slice(1)];}return ref;};
                let wrong=model.elements.length!==1;
                for(const point of Object.values(directions)) {
                    const local=inverseRotate(point,a),face=Object.entries(directions).find(([,p])=>p.every((v,i)=>v===local[i]))?.[0];
                    const end=point['xyz'.indexOf(props.axis)]!==8;
                    const expected=`minecraft:block/${identity.wood}_log${end?'_top':''}`;
                    if(!face||texture(model.elements[0].faces?.[face]?.texture)!==expected)wrong=true;
                }
                if(wrong){issues.push({code:'wrong-column-face-material',properties:props});break;}
            }
            if(['slab','planks','stairs','fence','log','trapdoor','fence_gate','door','leaves'].includes(identity.family)) {
                const solidKey=JSON.stringify({visual:Object.fromEntries(Object.keys(family.visualProperties).map(k=>[k,props[k]])),applies});if(checkedSolids.has(solidKey))continue;
                let incorrect=false;
                for(let y=0.5;y<16;y++)for(let x=0.5;x<16;x++)for(let z=0.5;z<16;z++) {
                    let expected=identity.family==='leaves'||identity.family==='log'||identity.family==='planks'||props.type==='double'||(props.type==='bottom'?y<8:y>8);
                    if(identity.family==='stairs') {
                        const facing=['north','east','south','west'].indexOf(props.facing);
                        const [a,h,b]=inverseRotate([x,y,z],{y:facing*90});
                        const height=props.half==='top'?16-h:h,front=b<8,side=props.shape.endsWith('_left')?a<8:a>8;
                        expected=height<8||(props.shape==='straight'?front:props.shape.startsWith('inner')?(front||side):(front&&side));
                    }
                    if(identity.family==='fence') {
                        const post=x>6&&x<10&&z>6&&z<10,railHeight=(y>6&&y<9)||(y>12&&y<15);
                        expected=post||railHeight&&((x>7&&x<9&&((props.north==='true'&&z<6)||(props.south==='true'&&z>10)))||(z>7&&z<9&&((props.west==='true'&&x<6)||(props.east==='true'&&x>10))));
                    }
                    if(identity.family==='trapdoor') {
                        // Independent face-wall contract: north-facing open panel occupies the south wall.
                        const facing=['north','east','south','west'].indexOf(props.facing);
                        const [u,h,v]=inverseRotate([x,y,z],{y:facing*90});
                        let a=u,b=v,depth=props.half==='top'?16-h:h;
                        if(props.open==='true'){a=u;b=h;depth=16-v;}
                        const border=a<2||a>14||b<2||b>14;
                        expected=depth<panelDepth(family.designContracts[family.designsByWood[identity.wood]],a,b);
                    }
                    if(identity.family==='door') {
                        const rotation=({east:0,north:270,south:90,west:180}[props.facing]+(props.open==='true'?(props.hinge==='left'?90:270):0))%360;
                        const [depth,h,across]=inverseRotate([x,y,z],{y:rotation});
                        expected=depth<panelDepth(doorPanelForm(family.designsByWood[identity.wood],props.half),props.hinge==='right'?16-across:across,h);
                    }
                    if(identity.family==='fence_gate') {
                        const rotation={south:0,west:90,north:180,east:270}[props.facing];
                        const [a,b,c]=inverseRotate([x,y,z],{y:rotation}),h=b+(props.in_wall==='true'?3:0);
                        const side=a<2||a>14,rails=(h>6&&h<9)||(h>12&&h<15),depth=c>7&&c<9;
                        const posts=side&&depth&&h>5&&h<16;
                        expected=posts||(props.open==='false'?depth&&((a>6&&a<10&&h>6&&h<15)||(a>2&&a<14&&rails)):side&&((c>13&&c<15&&h>6&&h<15)||(c>9&&c<13&&rails)));
                    }
                    if(models.some(m=>inside(m.elements,inverseRotate([x,y,z],m.apply)))!==expected)incorrect=true;
                }
                if(incorrect){issues.push({code:'wrong-solid-occupancy',properties:props});break;}checkedSolids.add(solidKey);
            }
        }
    } catch(error){issues.push({code:'unresolved-or-unsupported-model',detail:error.message});}
    return {status:issues.some(i=>i.code.endsWith('unqualified'))?'unqualified':issues.length?'property-defect':'structural-candidate',issues,inputs,statesChecked:checked};
}

export function topologicalConstructionOrder(nodes) {
    const byId=new Map(nodes.map(n=>[n.id,n]));if(byId.size!==nodes.length)throw new Error('Duplicate construction node');
    for(const n of nodes)for(const d of n.dependsOn)if(!byId.has(d))throw new Error(`Unknown dependency ${d}`);
    const result=[],done=new Set();
    while(result.length<nodes.length) {
        const next=nodes.filter(n=>!done.has(n.id)&&n.dependsOn.every(d=>done.has(d))).sort((a,b)=>(b.priority||0)-(a.priority||0)||a.id.localeCompare(b.id))[0];
        if(!next)throw new Error('Construction dependency cycle');
        done.add(next.id);result.push(next.id);
    }
    return result;
}
export function planConstruction({queue,catalog,pack=null,feedback={entries:[]},design={assets:{}}}) {
    validateConstructionCatalog(catalog);
    if(!queue.fingerprint||!Array.isArray(queue.entries)||queue.entries.length>50000)throw new Error('A bounded fingerprinted consumer queue is required');
    const assets=new Map(),unclassified=[];
    for(const [rank,e] of queue.entries.entries()) {
        if(e.disposition==='resolved')continue;
        const identity=constructionIdentity(e.target,catalog);
        if(!identity){unclassified.push(e.target);continue;}
        if(!assets.has(identity.id))assets.set(identity.id,{...identity,rank,targets:[],feedbackIds:[],feedbackStates:[]});
        assets.get(identity.id).targets.push(e.target);
    }
    for(const f of feedback.entries||[])if(['open','candidate'].includes(f.state))for(const t of f.targets||[]) {
        const identity=constructionIdentity(t.target,catalog);if(!identity)continue;
        if(!assets.has(identity.id))assets.set(identity.id,{...identity,rank:queue.entries.length,targets:[],feedbackIds:[],feedbackStates:[]});
        const a=assets.get(identity.id);a.feedbackIds=[...new Set([...a.feedbackIds,f.id])];a.feedbackStates=[...new Set([...a.feedbackStates,f.state])];
    }
    const jobs=[],nodes=new Map();
    const add=n=>{if(!nodes.has(n.id))nodes.set(n.id,n);else nodes.get(n.id).priority=Math.max(nodes.get(n.id).priority,n.priority);return n.id;};
    for(const a of assets.values()) {
        const f=catalog.families[a.family],profile=constructionMaterial(catalog,a.wood,f.materialRole),m=profile?.compatibleFamilies?.includes(a.family)?profile:null;
        const inspection=pack?inspectConstruction(pack,a,f):null;
        const itemOnly=['inherit-block','inherit-closed-gate'].includes(f.item)&&(a.family==='planks'||pack&&existsSync(containedPath(pack,`assets/minecraft/models/block/${a.name}.json`)))&&a.targets.length>0&&a.targets.every(t=>t.includes('/models/item/'))&&!a.feedbackIds.length&&inspection?.status==='structural-candidate';
        const reviewOnly=!a.targets.length&&a.feedbackStates.length===1&&a.feedbackStates[0]==='candidate'&&inspection?.status==='structural-candidate';
        const action=reviewOnly?'consumer-review':itemOnly?'reuse-consumer-block-model':'instantiate-family';
        const blocked=itemOnly||reviewOnly?[]:[...(!f.implemented?['geometry/property producer not implemented']:[]),...(!m?[`material profile missing for ${f.materialRole}`]:[])];
        const priority=f.priority+(inspection?.status==='property-defect'?100:0)+(a.feedbackIds.length?50:0);
        const dependencies=[];
        if(itemOnly||reviewOnly)dependencies.push(add({id:`consumer-model:${a.id}`,kind:'consumer-model',dependsOn:[],priority,inputs:inspection.inputs}));
        else {
            const geometryDependencies=f.implemented&&a.family==='slab'?[add({id:'geometry:cube',kind:'geometry',dependsOn:[],priority,units:1,tool:'standard-template',ready:true})]:[];
            dependencies.push(add({id:`geometry:${f.geometry}`,kind:'geometry',dependsOn:geometryDependencies,priority,units:f.geometryUnits,tool:f.tool,ready:f.implemented}));
            dependencies.push(add({id:`material:${a.wood}${f.materialRole==='planks'?'':':'+f.materialRole}`,kind:'material',dependsOn:[],priority,ready:!!m,profile:m||null,role:f.materialRole,relatedSpecies:a.wood}));
            dependencies.push(add({id:`states:${a.family}`,kind:'state-contract',dependsOn:[],priority,visual:f.visualProperties,nonVisual:f.nonVisualProperties}));
        }
        const job={...a,action,priority,status:reviewOnly?'awaiting-review':blocked.length?'blocked':'ready',blocked,dependsOn:dependencies,
            properties:{silhouette:f.silhouette,visual:f.visualProperties,nonVisual:f.nonVisualProperties,materialSlots:f.materialSlots,materialRole:f.materialRole,item:f.item,review:f.review},
            designGuidance:design.assets?.[`block:${a.id}`]||null,
            materialGuidance:f.materialRole==='planks'?(design.assets?.[`texture:minecraft:block/${a.wood}_planks`]||null):Object.fromEntries(Object.entries(m?.slots||{}).map(([slot,p])=>[slot,design.assets?.[`texture:minecraft:block/${p.texture}`]||null])),
            stateCombinations:enumerateStates(f).length,inspection};
        jobs.push(job);add({id:`asset:${a.id}`,kind:'asset',dependsOn:dependencies,priority,ready:!blocked.length});
    }
    jobs.sort((a,b)=>b.priority-a.priority||a.rank-b.rank||a.id.localeCompare(b.id));
    const list=[...nodes.values()].sort((a,b)=>a.id.localeCompare(b.id));
    return {schema:1,catalog:catalog.id,queueFingerprint:queue.fingerprint,catalogHash:sha256(JSON.stringify(catalog)),pack,
        qualification:'Construction subset of recorded demand; structural routing is not visual approval or complete registry coverage',
        counts:{assets:jobs.length,ready:jobs.filter(j=>j.status==='ready').length,blocked:jobs.filter(j=>j.status==='blocked').length,
            awaitingReview:jobs.filter(j=>j.status==='awaiting-review').length,
            reuseConsumerModels:jobs.filter(j=>j.action==='reuse-consumer-block-model').length,sharedGeometryFamilies:list.filter(n=>n.kind==='geometry').length,
            materialProfilesNeeded:list.filter(n=>n.kind==='material'&&!n.ready).length,unclassified:unclassified.length},
        nodes:list,order:topologicalConstructionOrder(list),jobs,unclassified};
}
