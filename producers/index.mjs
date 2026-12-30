// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Canonical registry of Content Forge generation lanes, 7-stage pipeline contracts,
// and deterministic target-to-producer routing. Independent of workspace services.
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {repoRoot,loadConfig} from '../scripts/config.mjs';
import {discoverContentPacks} from '../scripts/content-packs.mjs';
import {constructionIdentity,validateConstructionCatalog} from './model/construction-plan.mjs';

export const SPECIAL_ITEM_ROOTS=new Set([
    'bow','bundle','clock','compass','crossbow','filled_map','firework_star','fishing_rod',
    'leather_boots','leather_chestplate','leather_helmet','leather_horse_armor','leather_leggings',
    'lingering_potion','potion','recovery_compass','shield','splash_potion','spyglass','tipped_arrow','trident'
]);

const SPECIAL_DERIVED_PATTERN=/^(?:bow_pulling_[0-2]|crossbow_(?:standby|pulling_[0-2]|arrow|firework)|fishing_rod_cast|bundle_(?:empty|filled)|clock_[0-1][0-9]|(?:recovery_)?compass_[0-1][0-9]|potion_overlay|tipped_arrow_(?:head|base)|firework_star_(?:core|overlay)|filled_map_markings|leather_(?:helmet|chestplate|leggings|boots)_(?:base|overlay)|leather_horse_armor(?:_overlay)?|shield_(?:plate|blocking)|trident_(?:prismarine|throwing))$/;

export const PRODUCER_LANES=Object.freeze([
    {
        id:'construction-compiler',
        title:'Property-driven construction compiler',
        category:'blockstates+models+materials',
        automationMode:'deterministic-in-repo',
        skill:'content-generation-pipeline',
        producers:['content-forge'],
        entrypoint:'scripts/construction.mjs',
        promoteScript:'scripts/construction-promote.mjs',
        npmScripts:['construction:plan','construction:build','construction:assemble','construction:promote','construction:compose','construction:verify'],
        retainedSources:['recipes/construction.json','db/design-properties.json','producers/blockbench/construction/**'],
        outputs:['work/construction/assembled/<fingerprint>/','out/assets/content_forge/models/block/construction/**','out/assets/minecraft/{blockstates,models,textures}/**'],
        verification:['npm run construction:verify','npm run audit'],
        evidenceCeiling:'studio',
        summary:'Compiles 9 structural block families (planks, stairs, slab, trapdoor, fence, fence_gate, log, leaves, door) across 93 blocks and 3,317 verified blockstates.'
    },
    {
        id:'model-special-items',
        title:'Stateful predicate, multi-layer tint, and 3D equipment items',
        category:'models+textures',
        automationMode:'deterministic-in-repo',
        skill:'content-generation-pipeline',
        producers:['special-items'],
        entrypoint:'producers/model/special-items.mjs',
        npmScripts:['special-items'],
        retainedSources:['producers/model/special-items.mjs','producers/blockbench/items/ingots/family.json'],
        outputs:['out/assets/minecraft/models/item/**','out/assets/minecraft/textures/item/**'],
        verification:['node --test tests/special-items.test.mjs','npm run review:cohort -- --cohort review/cohorts/items-special-stateful.json'],
        evidenceCeiling:'studio',
        summary:'Authors the 21 predicate weapons/dials, layer0+layer1 tintable potions/leather/arrows/maps, and 3D voxel shield/trident/spyglass excluded from generic sprite fallbacks.'
    },
    {
        id:'model-static-remainder',
        title:'Explicit cutout inventory & host torch template recipes',
        category:'models',
        automationMode:'deterministic-in-repo',
        skill:'content-generation-pipeline',
        producers:['static-remainder'],
        entrypoint:'scripts/generate-static-remainder.mjs',
        npmScripts:[],
        retainedSources:['producers/model/static-remainder.mjs','producers/blockbench/torch-templates-v1/**'],
        outputs:['out/assets/minecraft/models/{block,item}/**'],
        verification:['node --test tests/static-remainder.test.mjs','npm run audit'],
        evidenceCeiling:'candidate',
        summary:'Compiles cutout coral-fan inventory models, empty map sprites, and rotated host torch templates without flattening.'
    },
    {
        id:'model-taxonomy',
        title:'Self-contained taxonomy models, candidate borrows, & missing-model snapshots',
        category:'models+blockstates',
        automationMode:'deterministic-in-repo',
        skill:'content-generation-pipeline',
        producers:['missing-models','borrow-resolver','blockstates','core-blocks-expansion','core-workstations','core-runtime-closure','core-runtime-descriptors','core-parity-models','core-client-stabilization'],
        entrypoint:'scripts/missing-models.mjs',
        npmScripts:['taxonomy','synth-models','resolve-candidates'],
        retainedSources:['work/queue.json','work/custom-models.csv','producers/model/{synth,survival,blockstates}.mjs'],
        outputs:['out/assets/minecraft/{blockstates,models}/**'],
        verification:['node --test tests/missing-models.test.mjs','npm run audit'],
        evidenceCeiling:'candidate',
        summary:'Synthesizes flattened self-contained block/item JSON models, block-inheriting item models, and bounded missing-status snapshots while preserving existing files.'
    },
    {
        id:'blockbench-families',
        title:'Retained Blockbench .bbmodel static families & batch Java exports',
        category:'models+textures',
        automationMode:'isolated-blockbench-cdp',
        skill:'blockbench-automation',
        producers:['blockbench'],
        entrypoint:'producers/blockbench/item-family.mjs',
        npmScripts:['items:plan','items:author','items:export','workspace'],
        retainedSources:['producers/blockbench/sources/*.bbmodel','producers/blockbench/items/*/family.json','.forge-workspace/workspace.sqlite'],
        outputs:['work/staged-*/','out/assets/minecraft/models/**'],
        verification:['node --test tests/export-projects.test.mjs','npm run workspace:editor-check'],
        evidenceCeiling:'studio',
        summary:'Exports retained static java_block .bbmodel sources and workspace family drafts through an isolated Blockbench automation profile with editor.json receipts.'
    },
    {
        id:'blockbench-characters',
        title:'Animated characters, APNG motion clips, & GeckoLib acceptance',
        category:'entities+animations',
        automationMode:'isolated-blockbench-cdp',
        skill:'blockbench-automation',
        producers:['character-export'],
        entrypoint:'producers/blockbench/character-export.mjs',
        npmScripts:['workspace:animation-review','acceptance:gecko','acceptance:gecko:verify'],
        retainedSources:['producers/blockbench/entities/**','packs/*/source/**'],
        outputs:['.forge-workspace/animation-reviews/**','packs/*/src/main/resources/assets/*/{geo,animations,textures}/**'],
        verification:['node --test tests/character-export.test.mjs tests/animation-keys.test.mjs','npm run acceptance:gecko:verify'],
        evidenceCeiling:'consumer',
        summary:'Authors and validates free/GeckoLib rigged characters, APNG motion studies, and cross-consumer Minosoft/Java reference parity.'
    },
    {
        id:'raster-artwork',
        title:'Retained imagegen originals & mechanical 16×16 sprite/tile sampler',
        category:'textures',
        automationMode:'staged-artwork-import',
        skill:'texture-and-material-authoring',
        producers:['imagegen-artwork','retained-source'],
        entrypoint:'scripts/source-images.mjs',
        npmScripts:['source-images'],
        retainedSources:['producers/raster/artwork/**/originals/*.png','work/artwork/*/prompts.json'],
        outputs:['producers/raster/artwork/**/manifest.json','out/assets/minecraft/textures/**'],
        verification:['node --test tests/import-artwork.test.mjs','npm run audit'],
        evidenceCeiling:'candidate',
        summary:'Retains high-resolution artwork originals and deterministically crops/samples 16×16 diffuse + neutral _n/_s companion PNGs and 6×5 contact sheets.'
    },
    {
        id:'raster-procedural',
        title:'Deterministic 16×16 raster families, shadow decal, & reference closure',
        category:'textures',
        automationMode:'deterministic-in-repo',
        skill:'texture-and-material-authoring',
        producers:[
            'texture-gen','bespoke-raster','core-items-expansion','core-effects-paintings','core-colormaps-trims-fx',
            'core-entities-a','core-entities-b','core-gui-a','core-gui-b-fonts','core-pbr-and-lang',
            'core-upgrade-masonry-copper','core-upgrade-wood-dyed','core-upgrade-flora-machines','core-upgrade-items','core-upgrade-particles-env',
            'core-runtime-textures','core-parity-textures'
        ],
        entrypoint:'producers/raster/synth-textures.mjs',
        npmScripts:['synth-textures','synth-textures-all','reference-closure'],
        retainedSources:['producers/lib/texture-core.mjs','producers/raster/{shadow-mask,exemplar,construction-materials}.mjs'],
        outputs:['out/assets/minecraft/textures/**'],
        verification:['node --test tests/shadow-mask.test.mjs tests/review.test.mjs','npm run audit'],
        evidenceCeiling:'candidate',
        summary:'Synthesizes FNV-1a seeded 16×16 family textures via Blockbench texture_gen core, 64×64 misc/shadow.png alpha decal, and missing model-texture reference closure.'
    },
    {
        id:'raster-ml-pilot',
        title:'Local ML candidate generation & canary-gated VLM critic pilot',
        category:'textures-experimental',
        automationMode:'isolated-ml-workers',
        skill:'texture-and-material-authoring',
        producers:[],
        entrypoint:'scripts/texture-validation.mjs',
        npmScripts:['texture:validate'],
        retainedSources:['review/texture-validation/*.json','scripts/texture-validation/{qwen_worker,rdflow_worker,setup}.py'],
        outputs:['work/texture-validation/<run>/review.html'],
        verification:['node --test tests/texture-validation.test.mjs'],
        evidenceCeiling:'fixture',
        summary:'Runs RD Flow 64 generation and canary-checked Qwen3-VL-8B A/B advisory critiques in isolated work/texture-validation runs without auto-promoting to out/.'
    },
    {
        id:'mod-pack-worldgen',
        title:'Multi-mod content packs, NBT structures, worldgen, & behavior probes',
        category:'modpack+worldgen',
        automationMode:'pack-scoped-python-gradle',
        skill:'modpack-and-worldgen-authoring',
        producers:['mod-pack'],
        entrypoint:'scripts/packs.mjs',
        npmScripts:['packs','mod-audit','witches:trace','witches:test','enigmatica'],
        retainedSources:['packs/*/content-pack.json','packs/*/source/**','packs/*/tools/**','stack-targets.json'],
        outputs:['packs/*/src/main/resources/{assets,data}/**','packs/*/build/libs/*.jar'],
        verification:['npm run mod-audit','npm run witches:test','node --test tests/worldgen.test.mjs tests/content-packs.test.mjs'],
        evidenceCeiling:'consumer',
        summary:'Generates and audits Fabric modpack assets, NBT structures, datapack biomes/template pools, model budgets, and RCON/Minosoft runtime behavior across packs/*.'
    }
]);

export const PIPELINE_STAGES=Object.freeze([
    {
        stage:1,
        id:'demand',
        title:'Pull & classify demand',
        commands:['npm run pull-queue','npm run triage','npm run pipeline -- status','npm run packs -- requests --pack <id>','npm run directives -- list --status open'],
        evidenceTier:'none',
        summary:'Collect consumer demand (work/queue.json), mod-pack requests, visual-feedback defects, placeholder upgrade targets, and open agent directives.'
    },
    {
        stage:2,
        id:'brief',
        title:'Resolve design brief & references',
        commands:['npm run design:brief -- <kind> <id>','npm run enigmatica -- search --q <term>','npm run pipeline -- route <target>'],
        evidenceTier:'none',
        summary:'Inspect db/design-properties.json (silhouette, material, palette, behavior, references, guidance), style standards, and Enigmatica 2 reference objects.'
    },
    {
        stage:3,
        id:'produce',
        title:'Execute routed producer lane',
        commands:['npm run pipeline -- run --lane <lane>','npm run generate -- --plan'],
        evidenceTier:'candidate',
        summary:'Run the owning producer lane non-destructively, retain editable sources (.bbmodel, originals, recipes), and stamp out/.producers.json lineage.'
    },
    {
        stage:4,
        id:'seal',
        title:'Seal provenance, local audit, & derived index',
        commands:['npm run pipeline -- seal','npm run publish && npm run audit && npm run db -- index'],
        evidenceTier:'candidate',
        summary:'Write SHA-256 out/provenance.json, verify zero broken local references or missing lineage, and refresh db/asset-index.db.'
    },
    {
        stage:5,
        id:'studio-verify',
        title:'Build & inspect 3D studio / budget evidence',
        commands:['npm run review:cohort -- --cohort review/cohorts/<id>.json','npm run construction:verify','npm run mod-audit'],
        evidenceTier:'studio',
        summary:'Render hash-verified 3D Three.js cohort sheets (/reviews/<id>.html), check state matrices & UV locks, and verify mod polygon/texture budgets.'
    },
    {
        stage:6,
        id:'consumer-verify',
        title:'Compose & validate in Minosoft / Fabric runtime',
        commands:['npm run construction:compose -- --consumer <path> --baseline <pack>','npm run runtimes -- status','npm run feedback -- verify <id> <capture>'],
        evidenceTier:'consumer',
        summary:'Verify mounted pack precedence, shader/lighting behavior, entity animations, and RCON behavior probes inside Minosoft or local Fabric servers.'
    },
    {
        stage:7,
        id:'govern',
        title:'Grade, approve, & evaluate release gate',
        commands:['npm run catalog -- import --input <grades.json>','npm run db -- approve <target> --by <human> --evidence <path> --note <text>','npm run gate'],
        evidenceTier:'release',
        summary:'Record agent/operator catalog grades separately from human SHA-256 release approvals, then evaluate the fail-closed quality gate.'
    }
]);

export function getProducerLane(id){
    return PRODUCER_LANES.find(l=>l.id===id)||null;
}

export function discoverLaneContext(root=repoRoot,config=null){
    const cfg=config||loadConfig();
    let constructionCatalog=null;
    const constructionPath=join(root,'recipes/construction.json');
    if(existsSync(constructionPath)){
        try{constructionCatalog=validateConstructionCatalog(JSON.parse(readFileSync(constructionPath,'utf8')));}catch{}
    }
    const bbSources=new Set();
    const bbSourcesDir=join(root,'producers/blockbench/sources');
    if(existsSync(bbSourcesDir)){
        for(const f of readdirSync(bbSourcesDir)){
            if(f.endsWith('.bbmodel'))bbSources.add(f.slice(0,-8));
        }
    }
    const bbFamilies=new Map();
    const bbItemsDir=join(root,'producers/blockbench/items');
    if(existsSync(bbItemsDir)){
        for(const d of readdirSync(bbItemsDir,{withFileTypes:true})){
            if(!d.isDirectory())continue;
            const fp=join(bbItemsDir,d.name,'family.json');
            if(!existsSync(fp))continue;
            try{
                const fam=JSON.parse(readFileSync(fp,'utf8'));
                for(const m of fam.members||[]){
                    if(m.id)bbFamilies.set(m.id.split(':').at(-1),d.name);
                }
            }catch{}
        }
    }
    const retainedArtwork=new Set();
    const artRoot=join(root,'producers/raster/artwork');
    if(existsSync(artRoot)){
        for(const batch of readdirSync(artRoot,{withFileTypes:true})){
            if(!batch.isDirectory())continue;
            const origDir=join(artRoot,batch.name,'originals');
            if(!existsSync(origDir))continue;
            for(const f of readdirSync(origDir)){
                if(f.endsWith('.png'))retainedArtwork.add(f.slice(0,-4));
            }
        }
    }
    let packs=[];
    try{packs=discoverContentPacks({...cfg,repoRoot:root});}catch{}
    return {root,config:cfg,constructionCatalog,bbSources,bbFamilies,retainedArtwork,packs};
}

export function routeTargetToLane(rawTarget,{detail=null,context=null,root=repoRoot}={}){
    const ctx=context||discoverLaneContext(root);
    const clean=String(rawTarget||'').trim().replace(/^forge:asset\/[^/]+\//,'');
    const parts=clean.split('/');
    const rootKind=parts[0]; // 'assets' or 'data'
    const namespace=parts[1]||'minecraft';
    const domain=parts[2]||'';
    const subPath=parts.slice(3).join('/');
    const baseName=(parts.at(-1)||'').replace(/\.(?:json|png|nbt|ogg|mcmeta)$/,'').replace(/_(?:n|s)$/,'');

    // 1. Datapack / worldgen / non-core mod namespaces
    const modPack=ctx.packs.find(p=>p.kind==='mod'&&(p.id===namespace||p.namespaces?.includes(namespace)));
    if(rootKind==='data'||modPack){
        const packId=modPack?.id||(namespace==='minecraft'?'core':namespace);
        let generator=null;
        if(modPack?.raw?.generators){
            for(const [prefix,tool] of Object.entries(modPack.raw.generators)){
                if(clean.includes(`/${prefix}`))generator=`packs/${modPack.dirName||modPack.id.replaceAll('_','-')}/${tool}`;
            }
        }
        const isEntity=clean.endsWith('.geo.json')||clean.endsWith('.animation.json')||clean.includes('/textures/entity/');
        const lane=getProducerLane(isEntity?'blockbench-characters':'mod-pack-worldgen');
        return {
            target:clean,
            pack:packId,
            lane:lane.id,
            title:lane.title,
            skill:lane.skill,
            automationMode:lane.automationMode,
            generator:generator||lane.entrypoint,
            retainedSource:modPack?.sources||null,
            verification:lane.verification,
            reason:isEntity?`Mod entity rig/animation owned by ${packId}`:`Datapack or mod resource owned by ${packId}`
        };
    }

    // 2. Core entity / GeckoLib / animation targets
    if(clean.endsWith('.geo.json')||clean.endsWith('.animation.json')||domain==='animations'||domain==='geo'||subPath.startsWith('entity/')){
        const lane=getProducerLane('blockbench-characters');
        return {
            target:clean,
            pack:'core',
            lane:lane.id,
            title:lane.title,
            skill:lane.skill,
            automationMode:lane.automationMode,
            generator:lane.entrypoint,
            retainedSource:'producers/blockbench/entities/',
            verification:lane.verification,
            reason:'Entity geometry, rig, texture, or animation clip'
        };
    }

    // 3. Canonical construction templates & tracked 9-family construction blocks
    if(clean.startsWith('assets/content_forge/models/block/construction/')){
        const lane=getProducerLane('construction-compiler');
        return {
            target:clean,
            pack:'core',
            lane:lane.id,
            title:lane.title,
            skill:lane.skill,
            automationMode:lane.automationMode,
            generator:lane.entrypoint,
            retainedSource:'recipes/construction.json',
            verification:lane.verification,
            reason:'Canonical construction geometry template'
        };
    }
    if(ctx.constructionCatalog){
        const cid=constructionIdentity(clean,ctx.constructionCatalog);
        if(cid){
            const lane=getProducerLane('construction-compiler');
            return {
                target:clean,
                pack:'core',
                lane:lane.id,
                title:lane.title,
                skill:lane.skill,
                automationMode:lane.automationMode,
                generator:lane.entrypoint,
                retainedSource:'recipes/construction.json',
                designKey:`block:${cid.id}`,
                verification:lane.verification,
                reason:`Tracked construction family '${cid.family}' (${cid.wood})`
            };
        }
    }

    // 4. Models & blockstates
    if(domain==='models'||domain==='blockstates'){
        const isItemModel=subPath.startsWith('item/');
        const isBlockModel=subPath.startsWith('block/');
        if(isItemModel&&(SPECIAL_ITEM_ROOTS.has(baseName)||SPECIAL_DERIVED_PATTERN.test(baseName))){
            const lane=getProducerLane('model-special-items');
            return {
                target:clean,
                pack:'core',
                lane:lane.id,
                title:lane.title,
                skill:lane.skill,
                automationMode:lane.automationMode,
                generator:lane.entrypoint,
                retainedSource:'producers/model/special-items.mjs',
                designKey:`item:minecraft:${baseName}`,
                verification:lane.verification,
                reason:'Stateful predicate, multi-layer tint, or 3D equipment item contract'
            };
        }
        if(
            (isItemModel&&(/^(?:dead_)?(?:brain|bubble|fire|horn|tube)_coral_fan$/.test(baseName)||baseName==='map'))||
            (isBlockModel&&/^template_torch(?:_wall)?$/.test(baseName))
        ){
            const lane=getProducerLane('model-static-remainder');
            return {
                target:clean,
                pack:'core',
                lane:lane.id,
                title:lane.title,
                skill:lane.skill,
                automationMode:lane.automationMode,
                generator:lane.entrypoint,
                retainedSource:'producers/model/static-remainder.mjs',
                verification:lane.verification,
                reason:'Explicit cutout inventory or compiled host torch template'
            };
        }
        if((isBlockModel&&ctx.bbSources.has(baseName))||(isItemModel&&ctx.bbFamilies.has(baseName))){
            const lane=getProducerLane('blockbench-families');
            const fam=ctx.bbFamilies.get(baseName);
            return {
                target:clean,
                pack:'core',
                lane:lane.id,
                title:lane.title,
                skill:lane.skill,
                automationMode:lane.automationMode,
                generator:lane.entrypoint,
                retainedSource:fam?`producers/blockbench/items/${fam}/family.json`:`producers/blockbench/sources/${baseName}.bbmodel`,
                designKey:`${isItemModel?'item':'block'}:minecraft:${baseName}`,
                verification:lane.verification,
                reason:'Backed by retained Blockbench .bbmodel source or editable item family'
            };
        }
        const lane=getProducerLane('model-taxonomy');
        return {
            target:clean,
            pack:'core',
            lane:lane.id,
            title:lane.title,
            skill:lane.skill,
            automationMode:lane.automationMode,
            generator:lane.entrypoint,
            retainedSource:'work/queue.json',
            designKey:domain==='blockstates'?`block:minecraft:${baseName}`:`${isItemModel?'item':'block'}:minecraft:${baseName}`,
            verification:lane.verification,
            reason:detail?`Model/blockstate taxonomy pattern '${detail}'`:'Standard flattened model/blockstate taxonomy lane'
        };
    }

    // 5. Textures
    if(domain==='textures'){
        if(subPath.startsWith('item/')&&SPECIAL_DERIVED_PATTERN.test(baseName)){
            const lane=getProducerLane('model-special-items');
            return {
                target:clean,
                pack:'core',
                lane:lane.id,
                title:lane.title,
                skill:lane.skill,
                automationMode:lane.automationMode,
                generator:lane.entrypoint,
                retainedSource:'producers/model/special-items.mjs',
                verification:lane.verification,
                reason:'Companion stateful/tint/equipment sprite owned by special-items producer'
            };
        }
        if(ctx.retainedArtwork.has(baseName)){
            const lane=getProducerLane('raster-artwork');
            return {
                target:clean,
                pack:'core',
                lane:lane.id,
                title:lane.title,
                skill:lane.skill,
                automationMode:lane.automationMode,
                generator:lane.entrypoint,
                retainedSource:`producers/raster/artwork/20261209/originals/${baseName}.png`,
                designKey:subPath.startsWith('block/')||subPath.startsWith('item/')?`texture:minecraft:${subPath.replace(/\.png$/,'')}`:null,
                verification:lane.verification,
                reason:'Backed by retained high-resolution artwork original'
            };
        }
        const lane=getProducerLane('raster-procedural');
        return {
            target:clean,
            pack:'core',
            lane:lane.id,
            title:lane.title,
            skill:lane.skill,
            automationMode:lane.automationMode,
            generator:clean==='assets/minecraft/textures/misc/shadow.png'?'producers/raster/shadow-mask.mjs':lane.entrypoint,
            retainedSource:'producers/lib/texture-core.mjs',
            upgradeLane:'raster-artwork',
            designKey:subPath.startsWith('block/')||subPath.startsWith('item/')?`texture:minecraft:${subPath.replace(/\.png$/,'')}`:null,
            verification:lane.verification,
            reason:clean==='assets/minecraft/textures/misc/shadow.png'
                ?'Dedicated 64×64 entity shadow alpha decal'
                :(detail?`Procedural 16×16 raster family '${detail}'`:'Deterministic 16×16 procedural raster lane')
        };
    }

    const fallback=getProducerLane('model-taxonomy');
    return {
        target:clean,
        pack:'core',
        lane:fallback.id,
        title:fallback.title,
        skill:fallback.skill,
        automationMode:fallback.automationMode,
        generator:fallback.entrypoint,
        retainedSource:null,
        verification:fallback.verification,
        reason:'Fallback core asset classification'
    };
}
