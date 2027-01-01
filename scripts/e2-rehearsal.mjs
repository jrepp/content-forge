// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {constants,mkdirSync,writeFileSync,readFileSync,cpSync,existsSync,lstatSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

// The next port is reserved for loopback RCON. Keep the public lab profiles fixed.
export function rehearsalPort(value = '25685'){
    if(!/^[1-9][0-9]{3,4}$/.test(value)||Number(value)<1024||Number(value)>65534)
        throw Error('E2_REHEARSAL_PORT must be an integer from 1024 through 65534');
    return Number(value);
}

// Only the loopback recovery server uses this path. A killed process can leave
// an orphan directory, but no later launch can select it as a starting point.
export function withDisposableServer(server,run){
    const world=join(server,'e2-lab');
    if(existsSync(join(world,'session.lock'))||existsSync(join(world,'level.dat_old')))
        throw Error('Previously played world. Convert a fresh baseline from the private snapshot.');
    const scratch=mkdtempSync(join(server,'..','session-'));
    try{
        for(const name of ['server.properties','eula.txt','fabric-server.jar','libraries','versions',
            '.fabric/server','mods','e2-lab']){
            cpSync(join(server,name),join(scratch,name),{
                recursive:true,mode:constants.COPYFILE_FICLONE,
                filter(path){
                    const entry=lstatSync(path);
                    if(!entry.isFile()&&!entry.isDirectory())throw Error('Expected ordinary rehearsal files');
                    return true;
                },
            });
        }
        // Synchronous child execution keeps the scratch directory alive through shutdown.
        run(scratch);
    }finally{
        rmSync(scratch,{recursive:true,force:true});
    }
}

const read=file=>JSON.parse(readFileSync(file,"utf8"));

// Validate the same blockstate combinations exported by the live server.
// Family-level archive evidence does not imply an exact texture match.
export function checkMaterialPack(home,registry){
    const manifest=join(home,'server/e2-lab/recovered-materials.json');
    const actual=Object.keys(registry.blocks).filter(id=>id.startsWith('forge_unification:recovered_')).sort();
    if(!existsSync(manifest)&&!actual.length)return 0;
    const ids=read(manifest);
    if(!ids.length||JSON.stringify(ids)!==JSON.stringify(actual))throw Error('Recovered registry differs from the preview');
    const pack=join(home,'material-pack'),assets=join(pack,'assets/forge_unification');
    const audit=read(join(pack,'materials.json'));
    const adapters=read(new URL('./e2-adapters.json',import.meta.url));
    const goods=join(home,'server/e2-lab/recovered-items.json');
    for(const name of existsSync(goods)?Object.keys(read(goods)):[]){
        if(!/^(produce|stored)_[a-z0-9_]+$/.test(name)||!Object.hasOwn(registry.items,'forge_unification:'+name)||
            !existsSync(join(assets,'models/item',name+'.json')))throw Error('Missing stored item '+name);
    }
    for(const id of ids){
        if(!/^forge_unification:recovered_[a-z0-9_]+$/.test(id)||!audit.blocks[id]||!Object.hasOwn(registry.items,id))
            throw Error('Missing recovered material '+id);
        const name=id.split(':')[1],model='forge_unification:block/'+name;
        const entry=audit.blocks[id];
        if(entry.port?.kind==='saved_base'){
            if(entry.port.schema!==1||entry.port.source!==entry.legacy||!entry.legacy?.startsWith('architecturecraft:shape_')||
                entry.evidence!=='saved-shape'||!Array.isArray(entry.shapeBases)||entry.shapeBases.length<1||entry.shapeBases.length>4||
                new Set(entry.shapeBases).size!==entry.shapeBases.length||entry.shapeBases.some(s=>!/^\w+:[a-z0-9_.]+@\d+$/.test(s)))
                throw Error('Invalid saved shape materials for '+id);
        }else if(entry.port){
            const source=entry.legacy??Object.keys(entry.placements)[0].split('@')[0];
            const spec=adapters.adapters.find(a=>a.namespace===source.split(':')[0]);
            const marker={tile_mesh:'tile_mesh',machine_art:'machine_art',furniture_art:'furniture_art',powered_art:'powered_art',indexed:'chisel',door:'door',cable:'ae2',ae2_surface:'ae2_surface',bibliocraft:'bibliocraft',openblocks:'openblocks',surface:'surfacePort',tinker:'tinker',kitchen:'kitchen',bop:'bop',forest_leaves:'forest_leaves',wild:'wild',utility:'utility',workshop:'workshop',ducts:'ducts',settlement:'settlement',construction:'construction',chisel_extras:'chisel_extras',hives:'hives',botania:'botania',natura:'natura',wizardry:'wizardry',thermal:'thermal',quark:'quark',twilight:'twilight',mekanism:'mekanism'}[entry.port.kind];
            if(!spec||entry.port.schema!==adapters.schema||entry.port.source!==source||
                ![spec.kind,...(spec.additional||[])].includes(entry.port.kind)||entry.original?.archiveSha256!==spec.sha256||
                !marker||!entry[marker])
                throw Error('Invalid source adapter for '+id);
        }
        if(entry.door==='alias'){
            const target=audit.blocks[entry.port?.canonical];
            if(!target||!['door','sliding','hatch'].includes(target.door)||target.legacy!==entry.legacy||
                target.original?.texture!==entry.original?.texture||target.original?.archiveSha256!==entry.original?.archiveSha256)
                throw Error('Invalid door alias for '+id);
        }
        if(id.startsWith('forge_unification:recovered_legacy_')){
            const marker=entry.door==='upper_marker'||entry.door==='alias';
            const block=registry.blocks[id];
            const geometry=entry.door?(marker?'generic':entry.door):entry.fixture==='cable'?'passable':entry.fixture==='glow_panel'?'glow_panel':
                entry.family==='carpet'?'carpet':entry.screen?'screen':entry.shape==='cube'
                ?(['water','liquid','plant','crystal','fixture_light'].includes(entry.family)?'passable':'generic'):entry.shape;
            if(block.geometry!==geometry||block.luminance!==entry.light||block.states.length!==(entry.partStates||entry.mekanismStates||entry.ductStates||entry.kitchenStates||(entry.shapeBases?.length>1?4:entry.botaniaFlower?3:entry.dyed?16:entry.openblocks==='tank'?17:entry.door?(marker?1:64):entry.fixture?(entry.fixture==="cable"?(entry.ae2?448:64):96):entry.crop?8:entry.screen?16:entry.bookcase?8:entry.rotates?4:1)))
                throw Error('Recovered surface mismatch for '+id);
        }
        const states=read(join(assets,'blockstates',name+'.json')).variants;
        const item=read(join(assets,'models/item',name+'.json'));
        if(entry.crop){
            const icon=item.textures?.layer0;
            if(item.parent!=='minecraft:item/generated'||!/^forge_unification:block\/source_[a-f0-9]{64}$/.test(icon)||
                !existsSync(join(assets,'textures',icon.split(':')[1]+'.png'))||!Object.hasOwn(registry.items,'forge_unification:'+entry.crop))
                throw Error('Invalid harvest item for '+id);
        }else if(item.parent!==model||!existsSync(join(assets,'textures/block',name+'.png')))
            throw Error('Missing item or texture for '+id);
        const variants=Object.entries(states).map(([selector,result])=>{
            const parts=selector?selector.split(',').map(part=>part.split('=')):[];
            if(entry.port?.kind==='saved_base'){
                const base=entry.shapeBases.length>1?Number(parts[0]?.[1]):0;
                if(!Number.isInteger(base)||base<0||base>3||selector!==(entry.shapeBases.length>1?'base='+base:'')||
                    result.model!==(base?model+'_base_'+base:model))throw Error('Invalid shape variant for '+id);
            }else if(entry.dyed){
                const dye=Number(parts[0]?.[1]);
                if(!entry.kitchen||parts.length!==1||selector!=='dye='+dye||!Number.isInteger(dye)||dye<0||dye>15||
                    result.model!==(dye?model+'_dye_'+dye:model))throw Error('Invalid kitchen dye state for '+id);
            }else if(entry.openblocks==='tank'){
                const level=Number(parts[0]?.[1]);
                if(parts.length!==1||selector!=='level='+level||!Number.isInteger(level)||level<0||level>16||
                    result.model!==(level===0?model:model+'_xp_'+level))throw Error('Invalid OpenBlocks XP model for '+id);
            }else if(entry.door){
                const suffixes=entry.door==='sliding'?['','_upper','_left','_right','_upper_left','_upper_right']:
                    entry.door==='hatch'?['','_top','_vertical']:['','_upper'];
                if(!suffixes.some(suffix=>result.model===model+suffix)||![0,90,180,270].includes(result.y??0))
                    throw Error('Invalid door model for '+id);
            }else if(entry.ae2){
                const wire=parts[0]?.[1],mask=Number(parts[1]?.[1]);
                const suffix=wire==='glass'&&mask===0?'':'_'+wire+'_'+mask;
                if(!['glass','covered','smart','dense_smart','dense_covered','blue_glass','blue_covered'].includes(wire)||
                    selector!=='wire='+wire+',links='+mask||!Number.isInteger(mask)||mask<0||mask>63||
                    result.model!==model+suffix)throw Error('Invalid AE2 cable state for '+id);
            }else if(entry.partStates||entry.mekanismStates||entry.ductStates||entry.kitchenStates){
                const count=entry.partStates||entry.mekanismStates||entry.ductStates||entry.kitchenStates;
                const valid=entry.partStates?(entry.quark&&count===15||entry.bibliocraft&&entry.furnitureMesh&&[12,17,24].includes(count)||entry.surfacePort&&entry.legacy==='embers:item_pipe'&&count===64||entry.construction&&[8,12,21,64].includes(count)):entry.ductStates?entry.ducts&&count===64:
                    entry.kitchenStates?entry.kitchen&&count===({'cookingforblockheads:fridge':3,'cookingforblockheads:oven':4,
                        'cookingforblockheads:milk_jar':9,'cookingforblockheads:cow_jar':9})[entry.legacy]:
                    entry.mekanism&&[64,256].includes(count);
                const part=Number(parts[0]?.[1]);
                if(!valid||selector!=='part='+part||
                    !Number.isInteger(part)||part<0||part>=count||![0,90,180,270].includes(result.y??0)||
                    result.model!==(part?model+'_part_'+part:model))throw Error('Invalid machine or duct state for '+id);
            }else if(entry.fixture||entry.crop||entry.botaniaFlower){
                const index=Number(parts[0]?.[1]),key=entry.botaniaFlower?'flower':entry.crop?'age':entry.fixture==='cable'?'links':'panel';
                const suffix=entry.botaniaFlower?'_flower_':entry.crop?'_age_':'_part_';
                if(selector!==key+'='+index||!Number.isInteger(index)||index<0||index>=registry.blocks[id].states.length||
                    result.model!==(index?model+suffix+index:model))throw Error('Invalid state model for '+id);
            }else if(entry.screen){
                const mask=Number(parts[0]?.[1]);
                if(parts.length!==1||selector!=='links='+mask||!Number.isInteger(mask)||mask<0||mask>15||
                    result.model!==(mask?model+'_links_'+mask:model))throw Error('Invalid screen connection for '+id);
            }else if(![model,model+'_inner',model+'_outer',model+'_empty'].includes(result.model))
                throw Error('Unexpected model for '+id);
            return {parts,model:result.model};
        });
        for(const state of registry.blocks[id].states){
            if(variants.filter(v=>v.parts.every(([key,value])=>state[key]===value)).length!==1)
                throw Error('Missing or ambiguous state for '+id);
        }
        for(const ref of new Set(variants.map(v=>v.model))){
            const body=read(join(assets,'models',ref.split(':')[1]+'.json'));
            if(entry.original||entry.port?.kind==='saved_base'){
                const legacySource=entry.legacy??Object.keys(entry.placements)[0];
                const direct=/^(rustic|forestry|malisisdoors|animania|harvestcraft|cyclicmagic|actuallyadditions|chisel|biomesoplenty):/.test(legacySource);
                const quads=body['minosoft:quads'];
                const sourceMesh=(entry.port?.kind==='tile_mesh'&&entry.tile_mesh&&
                    /^(architecturecraft:sawbench|forestry:(bee_chest|tree_chest|escritoire|centrifuge|squeezer|fermenter))$/.test(legacySource))||
                    (entry.furniture_art&&entry.bibliocraft_source_mesh&&legacySource.startsWith('bibliocraft:'))||
                    (entry.powered_art&&legacySource==='mekanism:glowpanel'&&entry.powered_art_states===96)||
                    (entry.machine_art&&legacySource==='extrautils2:drum'&&[2,3].includes(entry.variant));
                if(sourceMesh||(entry.bibliocraft&&entry.furnitureMesh)||(entry.partStates&&entry.construction)||(entry.settlement&&entry.legacy==='mekanismgenerators:generator'&&[0,1,3,4,5,6].includes(entry.variant))){
                    if(!Array.isArray(quads)||!quads.length||quads.length>4096||quads.some(q=>
                        !q.texture?.startsWith('#')||!Object.hasOwn(body.textures,q.texture.slice(1))||
                        !['up','down','north','south','east','west'].includes(q.direction)||
                        !Array.isArray(q.vertices)||q.vertices.length!==4||q.vertices.some(v=>
                            !Array.isArray(v)||v.length!==8||v.some((x,i)=>!Number.isFinite(x)||Math.abs(x)>(i<5?16:1.0001))||
                            Math.abs(Math.hypot(...v.slice(5))-1)>0.001)))
                        throw Error('Invalid device geometry for '+id);
                }else if(quads)throw Error('Unexpected device geometry for '+id);
                if((!entry.port&&!direct)||(!body.elements?.length&&!body.parent&&!quads))
                    throw Error('Invalid original model for '+id);
                for(const texture of Object.values(body.textures)){
                    if(/^minecraft:block\/[a-z0-9_]+$/.test(texture))continue;
                    const digest=/^forge_unification:block\/source_([0-9a-f]{64})$/.exec(texture)?.[1];
                    if(!digest||createHash('sha256').update(readFileSync(join(assets,'textures/block','source_'+digest+'.png'))).digest('hex')!==digest)
                        throw Error('Original texture mismatch for '+id);
                }
                for(const element of body.elements||[])for(const face of Object.values(element.faces)){
                    if(!face.texture.startsWith('#')||!Object.hasOwn(body.textures,face.texture.slice(1)))
                        throw Error('Unresolved original face for '+id);
                }
                continue;
            }
            if(entry.family==='joinery'){
                if(!body.elements?.length)throw Error('Missing furnishing geometry for '+id);
                for(const element of body.elements)for(const face of Object.values(element.faces)){
                    const texture=body.textures[face.texture.slice(1)];
                    if(!/^forge_unification:block\/[a-z0-9_]+$/.test(texture)||
                        !existsSync(join(assets,'textures',texture.split(':')[1]+'.png')))
                        throw Error('Missing furnishing texture for '+id);
                }
            }
            if(body.textures?.all!==model)throw Error('Unresolved material texture for '+id);
        }
    }
    return ids.length;
}

// Keep network and palette keys stable. These labels are client presentation only.
const shapeNames={
    0:'Roof Tile',1:'Outer Roof Corner',2:'Inner Roof Corner',3:'Roof Ridge',4:'Smart Roof Ridge',
    7:'Roof Overhang',8:'Outer Overhang',9:'Inner Overhang',10:'Cylinder',11:'Half Cylinder',
    12:'Quarter Cylinder',13:'Large Quarter Cylinder',15:'Pillar',16:'Post',19:'Bevelled Inner Corner',
    20:'Pillar Base',22:'Ionic Capital',24:'Doric Triglyph',26:'Doric Metope',30:'Window Frame',
    38:'Reversed Sphere Section',56:'Cornice',61:'Arch D1',62:'Arch D2',66:'Arch D4 A',67:'Arch D4 B',
    68:'Arch D4 C',70:'Lower Banister',71:'Banister',72:'Upper Banister',73:'Fancy Balustrade',
    77:'Balustrade',78:'Outer Balustrade Corner',79:'Balustrade with Newel',80:'Banister End',
    81:'Tall Newel',82:'Inner Balustrade Corner',83:'Balustrade End',85:'Fancy Banister',
    86:'Upper Fancy Banister',87:'Fancy Banister End',88:'Inner Banister Corner',
    90:'Slab',91:'Stairs',92:'Outer Stairs',93:'Inner Stairs',
};

const deviceNames={
    'embers:item_pipe@0':'Item Pipe',
    'immersiveengineering:wooden_device1@0':'Water Wheel',
    'immersiveengineering:wooden_device1@3':'Wooden Post',
    'immersiveengineering:metal_device1@6':'Fluid Pipe',
    'immersiveengineering:metal_device1@13':'Garden Cloche',
    'mekanismgenerators:generator@0':'Heat Generator',
    'mekanismgenerators:generator@1':'Solar Generator',
    'mekanismgenerators:generator@3':'Gas-Burning Generator',
    'mekanismgenerators:generator@4':'Bio-Generator',
    'mekanismgenerators:generator@5':'Advanced Solar Generator',
    'mekanismgenerators:generator@6':'Wind Generator',
};

export function displayIdentity(entry){
    const keys=Object.keys(entry.placements);
    const ids=new Set(keys.map(k=>k.split('@')[0]));
    if(ids.size!==1)throw Error('Ambiguous source identity');
    const [id]=ids;
    if(!/^[a-z0-9_-]{1,64}:[a-z0-9_.\/-]{1,128}$/.test(id))throw Error('Invalid source block identifier');
    if(id==='actuallyadditions:block_rice')return {id,name:'Rice'};
    const title=text=>text.replace(/[_.\/-]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase()).trim();
    if(entry.detail!==undefined){
        const shape=shapeNames[entry.detail];
        if(!shape||!['wood','glass','marble','stone','brick'].includes(entry.family))throw Error('Unknown architectural detail');
        return {id:'architecturecraft:shape',name:title(entry.family)+' '+shape};
    }
    const path=id.split(':')[1];
    if(entry.openblocks)return {id,name:entry.openblocks==='xp_shower'?'XP Shower':title(entry.openblocks)};
    if(entry.chisel)return {id,name:title(path.replace(/[12]$/,''))+' · '+title(entry.chisel.replaceAll('-',' '))};
    const label=path.replace(/^blockshingleslab$/,'shingle_slab').replace(/^blockshingle_(.*)$/,'$1_shingle')
        .replace(/^blocktimberframe_/,'timber_frame_').replace(/^block_/,'');
    const meta=keys.length===1?keys[0].split('@')[1]:undefined;
    if(meta!==undefined&&!/^(?:[0-9]|1[0-5])$/.test(meta))throw Error('Invalid metadata');
    if(keys.length===1&&deviceNames[keys[0]])return {id,name:deviceNames[keys[0]]};
    if(entry.bibliocraft&&entry.furnitureMesh){
        const object={lanterniron:'Iron Lantern',lampiron:'Iron Lamp',lampgold:'Gold Lamp',toolrack:'Tool Rack',discrack:'Disc Rack',
            case:'Display Case',dinnerplate:'Dinner Plate'}[path]??title(path);
        const wood=['seat','table','case','toolrack','label'].includes(path)?['Oak','Spruce','Birch','Jungle','Acacia','Dark Oak'][meta]:null;
        return {id,name:wood?wood+' '+object:object};
    }
    if(id==='quark:custom_chest')return {id,name:'Wooden Chest'};
    return {id,name:title(label)+(meta!==undefined&&!entry.door?' #'+meta:'')};
}

export function storedItemSources(home){
    const goods=join(home,'server/e2-lab/recovered-items.json');
    if(!existsSync(goods))return {};
    const labels=read(join(home,'material-pack/assets/forge_unification/lang/en_us.json'));
    return Object.fromEntries(Object.entries(read(goods)).map(([key,item])=>[
        'forge_unification:'+key,{source:{id:item.source.split('@')[0],name:labels['item.forge_unification.'+key]}}
    ]));
}

export function clientRegistry(registry,materials,modules=[],itemSources={}){
    const blocks={...registry.blocks};
    for(const [id,entry] of Object.entries(materials.blocks)){
        if(!id.startsWith('forge_unification:recovered_')||!Object.hasOwn(blocks,id))throw Error('Invalid display alias');
        blocks[id]={...blocks[id],source:displayIdentity(entry)};
    }
    const result={...registry,blocks};
    if(Object.keys(itemSources).length){
        for(const [key,{source}] of Object.entries(itemSources)){
            if(!/^forge_unification:(produce|stored)_[a-z0-9_]+$/.test(key)||!Object.hasOwn(registry.items,key)||
                Object.hasOwn(blocks,key)||!source||!source.name?.trim()||source.name.length>160||
                /[§\x00-\x1f\x7f-\x9f]/.test(source.name)||!/^[a-z0-9_-]{1,64}:[a-z0-9_./-]{1,128}$/.test(source.id))
                throw Error('Invalid stored item identity '+key);
        }
        result.itemSources=itemSources;
    }
    if(modules.length){
        const pairs=Object.create(null);
        for(const {id,version,hash} of modules){
            if(!/^[a-z][a-z0-9_]{1,63}$/.test(id)||pairs[id]||!version||!/^[a-f0-9]{64}$/.test(hash)
                ||!Object.keys(registry.items).some(key=>key.startsWith(id+':')))
                throw Error('Invalid paired client module '+id);
            pairs[id]={version,sha256:hash};
        }
        result.pairedModules=pairs;
    }
    // Match the bounded loopback import in Minosoft FabricLabRegistry before launch.
    for(const kind of ['blocks','items','entities']){
        if(Object.keys(result[kind]||{}).length>8192)throw Error('Lab registry exceeds 8192 '+kind);
    }
    if(Object.values(blocks).reduce((n,block)=>n+(block.states?.length||0),0)>16384)
        throw Error('Lab registry exceeds 16384 block states');
    if(Buffer.byteLength(JSON.stringify(result))>4*1024*1024)throw Error('Lab registry exceeds 4 MiB');
    return result;
}

// Called only on the private, disposable world. Preserve the archived files and
// refuse to combine two independently populated identities.
export function stageQuestHistory(world, link) {
    const archive=join(world,'recovery/betterquesting');
    const target=join(world,'betterquesting');
    const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
    if(link){
        for(const key of ['original','offline']){
            const id=link[key];
            if(typeof id!=='string'||!uuid.test(id)||!existsSync(join(world,'playerdata',id+'.dat')))
                throw Error('Expected two staged player profiles for quest recovery');
        }
    }
    const files=new Map();
    for(const name of ['QuestDatabase','QuestProgress','QuestingParties','LifeDatabase','NameCache']){
        const file=join(archive,name+'.json');
        if(!existsSync(file)&&!['QuestDatabase','QuestProgress'].includes(name))continue;
        const source=readFileSync(file,'utf8');
        JSON.parse(source);
        let staged=source;
        if(link&&name!=='QuestDatabase'){
            if(source.includes(link.offline))throw Error('Offline identity already has quest history');
            staged=source.replaceAll('"'+link.original+'"','"'+link.offline+'"');
        }
        files.set(name,staged);
    }
    mkdirSync(target);
    for(const [name,body] of files)writeFileSync(join(target,name+'.json'),body,{flag:'wx',mode:0o600});
}
