// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {loadConfig} from './config.mjs';
import {
    loadEnigmaticaIndex,
    queryEnigmaticaMods,
    getEnigmaticaModDetail,
    syncEnigmaticaIndex
} from './workspace/enigmatica.mjs';

const args=process.argv.slice(2);
const cmd=args[0]&&!args[0].startsWith('--')?args.shift():'summary';

function parseFlags(tokens){
    const out={_:[]};
    for(let i=0;i<tokens.length;i++){
        const t=tokens[i];
        if(t.startsWith('--')){
            const k=t.slice(2);
            const next=tokens[i+1];
            if(next!==undefined&&!next.startsWith('--')){out[k]=next;i++;}
            else out[k]=true;
        }else out._.push(t);
    }
    return out;
}

const flags=parseFlags(args);
const config=loadConfig();

if(cmd==='sync'||cmd==='resolve'||cmd==='download'||cmd==='index'){
    const res=await syncEnigmaticaIndex(config,{action:cmd,source:flags.source||null});
    console.log(JSON.stringify(res,null,2));
    process.exit(0);
}

const idx=loadEnigmaticaIndex(config);
if(!idx){
    console.error('Enigmatica 2 1.79 index not found. Run: npm run enigmatica -- sync');
    process.exit(1);
}

if(cmd==='summary'){
    if(flags.json){
        console.log(JSON.stringify(queryEnigmaticaMods(config,{limit:25}),null,2));
        process.exit(0);
    }
    const {pack,totals,parityCounts,supportSystems,foundationLibraries,overrides}=idx;
    console.log(`${pack.name} ${pack.version} (${pack.minecraft} · ${pack.loader})`);
    console.log(`Mods indexed: ${totals.modsIndexed} (${(totals.totalJarBytes/1024/1024).toFixed(1)} MiB across JARs · ${totals.classes.toLocaleString()} Java classes · ${totals.namespaces} asset namespaces)`);
    console.log(`Objects: ${totals.blocks.toLocaleString()} blocks (${totals.blockstates.toLocaleString()} blockstates, ${totals.forgeBlockstates.toLocaleString()} forge_marker v1) · ${totals.items.toLocaleString()} items · ${totals.entities.toLocaleString()} entities · ${totals.fluids.toLocaleString()} fluids/gases · ${totals.recipes.toLocaleString()} JSON recipes`);
    console.log(`Assets:  ${totals.textures.toLocaleString()} PNG textures · ${totals.blockModelsJson.toLocaleString()} block models · ${totals.itemModelsJson.toLocaleString()} item models · ${totals.objMeshes} OBJ + ${totals.b3dMeshes} B3D 3D meshes · ${totals.shaders} shaders · ${totals.soundEvents.toLocaleString()} sound events`);
    console.log(`Overrides: ${overrides.questChapters.length} quest chapters · ${overrides.scriptCount} CraftTweaker .zs scripts (${overrides.oreDictTagCount} OreDict tags, ${overrides.fluidHookCount} fluids) · ${overrides.schematics.length} schematics · ${overrides.cofhOres.length} CoFH ore veins · ${overrides.configFileCount} config files`);
    console.log(`Parity:  ${Object.entries(parityCounts).map(([k,v])=>`${k}=${v}`).join(' · ')}`);
    console.log('\nTop Underlying Mod Support Systems:');
    for(const s of supportSystems.slice(0,18)){
        console.log(`  ${s.id.padEnd(26)} ${String(s.modCount).padStart(3)} mods  [${s.group}] ${s.label}`);
    }
    console.log('\nTop Shared Foundation Libraries (by downstream required dependents):');
    for(const lib of foundationLibraries.slice(0,15)){
        console.log(`  ${lib.id.padEnd(22)} req=${String(lib.requiredByCount).padStart(2)} opt=${String(lib.optionalForCount).padStart(2)}  ${lib.name} (${lib.version})`);
    }
    process.exit(0);
}

if(cmd==='systems'){
    if(flags.json){console.log(JSON.stringify(idx.supportSystems,null,2));process.exit(0);}
    for(const s of idx.supportSystems){
        console.log(`${s.id.padEnd(26)} (${String(s.modCount).padStart(3)} mods) · ${s.label}\n  ${s.mods.join(', ')}`);
    }
    process.exit(0);
}

if(cmd==='mods'){
    const res=queryEnigmaticaMods(config,{
        q:flags.q||'',pack:flags.pack,slot:flags.slot,priority:flags.priority,
        system:flags.system||'',
        role:flags.role||'',
        status:flags.status||'',
        license:flags.license||'',
        sort:flags.sort||'dependents',
        limit:Number(flags.limit)||idx.mods.length,
        offset:Number(flags.offset)||0
    });
    if(flags.json){console.log(JSON.stringify(res,null,2));process.exit(0);}
    if(flags.csv){
        const quote=value=>{
            const text=String(value??'');
            return '"'+(/^[=+@\-\t\r]/.test(text)?"'":"")+text.replaceAll('"','""')+'"';
        };
        console.log('id,name,version,role,slot,target,status,priority,blocks,block_entities,player_stacks,panel_variants,preview_variants,quest_item_gaps,reason,next_check,audited_at,authors,license,source,source_commit');
        for(const m of res.mods){
            const a=m.port.audit;
            console.log([m.id,m.name,m.version,m.archRole,m.replacement.slot,m.port.target,m.replacement.status,
                a?.priority,a?.cells,a?.tiles,a?.stacks,a?.panels,a?.previews,a?.questGaps,
                m.port.reasons.join(' · '),m.port.next,a?.generatedAt,
                m.authors.join(' · '),m.license,m.source?.url,m.source?.commit].map(quote).join(','));
        }
        process.exit(0);
    }
    console.log(`Showing ${res.mods.length} of ${res.query.total} Enigmatica 2 1.79 mods (sort=${res.query.sort}):`);
    for(const m of res.mods){
        const c=m.counts;
        console.log(`  ${m.id.padEnd(24)} ${m.name.slice(0,28).padEnd(29)} reqBy=${String(m.requiredByCount).padStart(2)} deps=${String(m.dependencyCount).padStart(2)} blk=${String(c.blocks).padStart(4)} itm=${String(c.items).padStart(4)} tex=${String(c.textures).padStart(4)} [${m.replacement.status}] → ${m.port.target}`);
    }
    process.exit(0);
}

if(cmd==='inspect'){
    const target=flags._[0]||flags.id;
    const detail=getEnigmaticaModDetail(config,target);
    if(flags.json){console.log(JSON.stringify(detail,null,2));process.exit(0);}
    console.log(`${detail.name} (${detail.id}) · v${detail.version}`);
    console.log(`JAR: ${detail.jarFile} (${(detail.sizeBytes/1024).toFixed(1)} KiB · ${detail.classCount} classes) · Role: ${detail.archRole}`);
    console.log(`Target · ${detail.port.target} · ${detail.replacement.status}`);
    for(const reason of detail.port.reasons)console.log('  - '+reason);
    console.log('Next check · '+detail.port.next);
    console.log(`Namespaces: ${detail.namespaces.join(', ')||'(none)'}${detail.overridesMinecraft?' [OVERRIDES MINECRAFT]':''}`);
    if(detail.coremodPlugin)console.log(`FMLCorePlugin: ${detail.coremodPlugin}`);
    if(detail.accessTransformer)console.log(`AccessTransformer: ${detail.accessTransformer}`);
    console.log(`Support systems (${detail.supportSystemDetails.length}): ${detail.supportSystemDetails.map(s=>s.label).join(' · ')||'Standard FML @Mod'}`);
    console.log(`Dependencies (${detail.dependencies.length}): ${detail.dependencies.map(d=>`${d.id} (${d.kind}${d.range!=='*'?' '+d.range:''})`).join(', ')||'none'}`);
    console.log(`Required by (${detail.requiredBy.length}): ${detail.requiredBy.join(', ')||'none'}`);
    const o=detail.objects,a=detail.assets;
    console.log(`Objects: blocks=${o.blockCount} (blockstates=${o.blockstateCount}, forge_marker=${o.forgeBlockstateCount}), items=${o.itemCount}, entities=${o.entityCount}, fluids=${o.fluidCount}, recipes=${o.recipeCount}, sounds=${o.soundEventCount}`);
    console.log(`Assets:  textures=${a.textures} (blocks=${detail.textureCategories.blocks}, items=${detail.textureCategories.items}, entity=${detail.textureCategories.entity}, gui=${detail.textureCategories.gui}, models=${detail.textureCategories.models}), obj=${a.objMeshes}, b3d=${a.b3dMeshes}, shaders=${a.shaders}`);
    console.log(`Pack overrides: quests=${detail.packIntegration.questItemRefs} refs in [${detail.packIntegration.questChapters.join(', ')}] · scripts=[${detail.packIntegration.craftTweakerScripts.join(', ')}]`);
    process.exit(0);
}

console.error(`Unknown subcommand: ${cmd}. Use summary, systems, mods, inspect <mod>, or sync.`);
process.exit(1);
