// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync,lstatSync,readFileSync,readdirSync} from 'node:fs';
import {join,relative} from 'node:path';
import {containedPath} from '../asset-files.mjs';
import {coreKindCounts} from './asset-catalog.mjs';
import {discoverContentPacks,scanModAssets,contentRequests} from '../content-packs.mjs';
import {registryPlan} from '../registry-plan.mjs';
import {loadStackTargets} from '../stack-targets.mjs';
import {resource} from '../worldgen.mjs';

function readJSON(path){
    return JSON.parse(readFileSync(path,'utf8'));
}

function inspectPackWorldgen(pack){
    if(pack.kind!=='mod')return [];
    const setDir=join(pack.resources,'data');
    if(!existsSync(setDir))return [];
    const rules=[];
    for(const ns of readdirSync(setDir,{withFileTypes:true})){
        if(!ns.isDirectory())continue;
        const dir=join(setDir,ns.name,'worldgen/structure_set');
        if(!existsSync(dir))continue;
        for(const entry of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
            if(!entry.isFile()||!entry.name.endsWith('.json'))continue;
            const target=`data/${ns.name}/worldgen/structure_set/${entry.name}`;
            const id=`${ns.name}:${entry.name.replace(/\.json$/,'')}`;
            try{
                const set=readJSON(containedPath(pack.resources,target));
                const placement=set.placement||{};
                const structureId=set.structures?.[0]?.structure||null;
                let biomes=[],poolId=null,templates=[],heightLabel='custom';
                if(structureId){
                    const sPath=containedPath(pack.resources,resource(structureId,'worldgen/structure'));
                    if(existsSync(sPath)){
                        const s=readJSON(sPath);
                        biomes=[s.biomes].flat().filter(Boolean);
                        poolId=s.start_pool||null;
                        const h=s.start_height;
                        heightLabel=h?.type==='minecraft:uniform'?`${h.min_inclusive?.absolute}..${h.max_inclusive?.absolute}`:
                            Number.isInteger(h?.absolute)?String(h.absolute):'custom';
                        if(poolId){
                            const pPath=containedPath(pack.resources,resource(poolId,'worldgen/template_pool'));
                            if(existsSync(pPath)){
                                const pool=readJSON(pPath);
                                templates=(pool.elements||[]).map(el=>({
                                    id:el.element?.location||null,
                                    weight:el.weight??0,
                                    actors:pack.reviewActors?.[el.element?.location]||[]
                                })).filter(t=>t.id);
                            }
                        }
                    }
                }
                rules.push({
                    id,pack:pack.id,packName:pack.name,target,
                    type:placement.type||'unknown',
                    spacing:placement.spacing??null,
                    separation:placement.separation??null,
                    salt:placement.salt??null,
                    exclusion:placement.exclusion_zone?.other_set||null,
                    structure:structureId,pool:poolId,biomes,height:heightLabel,
                    templateCount:templates.length,
                    activeTemplates:templates.filter(t=>t.weight>0).length,
                    actors:[...new Set(templates.flatMap(t=>t.actors))]
                });
            }catch(error){
                rules.push({id,pack:pack.id,packName:pack.name,target,error:error.message,biomes:[],actors:[],templateCount:0,activeTemplates:0});
            }
        }
    }
    return rules;
}

function coreVisualFeedbackSummary(repoRoot){
    const file=join(repoRoot,'db/visual-feedback.json');
    if(!existsSync(file))return {open:0,candidate:0,verified:0};
    try{
        const doc=readJSON(file);
        const items=Array.isArray(doc.items)?doc.items:Array.isArray(doc.feedback)?doc.feedback:Object.values(doc.records||{});
        let open=0,candidate=0,verified=0;
        for(const item of items){
            if(item?.status==='open')open++;
            else if(item?.status==='candidate')candidate++;
            else if(item?.status==='verified')verified++;
        }
        return {open,candidate,verified};
    }catch{return {open:0,candidate:0,verified:0};}
}

export function verificationCommandsFor(directive){
    const commands=[];
    if(directive.pack==='core'){
        commands.push('npm run db -- index','npm run audit','npm test');
        if(directive.scope==='asset')commands.push(`node scripts/catalog.mjs list --q "${directive.target}" --limit 20`);
    }else{
        commands.push(
            `npm run packs -- inspect --pack ${directive.pack}`,
            `node scripts/catalog.mjs list --pack ${directive.pack} --q "${directive.target}" --limit 20`
        );
        if(directive.scope==='worldgen')commands.push(`node scripts/catalog.mjs list --pack ${directive.pack} --kind worldgen`);
    }
    if(directive.agentRole==='testing'||directive.finding==='minosoft-test-needed'){
        commands.push('npm run registry -- scan','npm run mod-audit -- scan --label "Agent verification"');
    }
    return commands;
}

export function buildDirectiveBrief(store,config,filters={}){
    const result=store.queryDirectives(filters,true);
    const packs=new Map(discoverContentPacks(config,()=>{}).map(p=>[p.id,p]));
    return {
        schema:1,
        generatedAt:new Date().toISOString(),
        authority:'Agent directives organize generation and testing work only. They do not grant catalog grades, Minosoft consumer evidence, or release approval.',
        total:result.total,
        counts:result.counts,
        tasks:result.directives.map(d=>{
            const pack=packs.get(d.pack);
            return {
                ...d,
                packMeta:pack?{
                    kind:pack.kind,
                    name:pack.name,
                    namespaces:pack.namespaces,
                    resources:relative(config.repoRoot,pack.resources)||'.',
                    sources:relative(config.repoRoot,pack.sources)||'.'
                }:null,
                verificationCommands:verificationCommandsFor(d)
            };
        })
    };
}

export function multiModOverview(config,{store=null,registrySnapshot=null,auditReport=null}={}){
    const issues=[];
    const contentPacks=discoverContentPacks(config,(name,e)=>issues.push(name+' · '+e.message));
    const directiveState=store?store.queryDirectives({limit:60}):{total:0,counts:{byStatus:{},byRole:{},activeByPack:{}},directives:[]};
    const coreFeedback=coreVisualFeedbackSummary(config.repoRoot);

    let plan={packs:[]},rawManifest={sources:{}};
    try{
        plan=registryPlan(config);
        const manifestFile=join(config.repoRoot,'modpacks.json');
        if(existsSync(manifestFile))rawManifest=readJSON(manifestFile);
    }catch(e){issues.push('Modpack plan · '+e.message);}

    let stackData={stacks:[]};
    try{stackData=loadStackTargets(config);}
    catch(e){issues.push('Stack targets · '+e.message);}

    const bundles=plan.packs.map(b=>({
        id:b.id,minecraft:b.minecraft,loader:b.loader,java:b.java,
        members:b.sources.map(s=>s.id)
    }));

    const auditByPack=new Map();
    if(auditReport?.rows){
        for(const row of auditReport.rows){
            const cur=auditByPack.get(row.pack)||{flagged:0,stale:0,ungraded:0,overBudget:0,changedSource:0};
            if(row.issues?.length)cur.flagged++;
            if(row.stale)cur.stale++;
            if(row.scope==='resource'&&row.grade==='ungraded')cur.ungraded++;
            if(row.budget==='over-budget')cur.overBudget++;
            if(row.issues?.includes('Source changed since export'))cur.changedSource++;
            auditByPack.set(row.pack,cur);
        }
    }

    const registryDeps=new Map(),registryUsers=new Map(),registryFindings=[];
    let sharedTags=[],nestedConflicts=[];
    if(registrySnapshot?.packs?.length){
        const tagSet=new Set(),nestedMap=new Map();
        for(const p of registrySnapshot.packs){
            for(const issue of p.issues||[])registryFindings.push({bundle:p.id,issue});
            for(const tag of p.overlaps||[])tagSet.add(tag);
            for(const n of p.nestedCandidates||[])nestedMap.set(n.id,n.sources);
            for(const m of p.mods||[]){
                if(!registryDeps.has(m.id))registryDeps.set(m.id,new Map());
                for(const dep of m.dependencies||[]){
                    registryDeps.get(m.id).set(dep.id,{id:dep.id,kind:dep.kind,range:dep.range,status:dep.status});
                    if(!registryUsers.has(dep.id))registryUsers.set(dep.id,new Set());
                    registryUsers.get(dep.id).add(m.id);
                }
            }
        }
        sharedTags=[...tagSet].sort();
        nestedConflicts=[...nestedMap.entries()].map(([id,sources])=>({id,sources}));
    }

    const packages=[];
    const worldgenRules=[];
    const knownIds=new Set();

    for(const pack of contentPacks){
        knownIds.add(pack.id);
        let kinds={};
        try{
            if(pack.kind==='core')kinds=coreKindCounts(config);
            else for(const {kind} of scanModAssets(pack,{measure:false}).rows)kinds[kind]=(kinds[kind]??0)+1;
        }catch(e){issues.push(pack.name+' · '+e.message);}
        const totalAssets=Object.values(kinds).reduce((a,b)=>a+b,0);
        const requests=pack.kind==='mod'?contentRequests(pack):[];
        const openRequests=requests.filter(r=>r.status!=='verified').length;

        let artifact=null,embeddedMods=[],generatorCount=0,assetDepCount=0;
        if(pack.kind==='mod'){
            const manifest=readJSON(join(pack.root,'content-pack.json'));
            embeddedMods=Object.values(manifest.embeddedMods||{});
            generatorCount=Object.keys(manifest.generators||{}).length;
            assetDepCount=Object.keys(manifest.assetDependencies||{}).length;
            if(manifest.artifact){
                const artPath=containedPath(pack.root,manifest.artifact);
                const built=existsSync(artPath)&&lstatSync(artPath).isFile();
                artifact={
                    declared:manifest.artifact,
                    built,
                    bytes:built?lstatSync(artPath).size:0
                };
            }
            worldgenRules.push(...inspectPackWorldgen(pack));
        }else{
            const exists=existsSync(pack.resources);
            artifact={declared:relative(config.repoRoot,pack.resources)||'out',built:exists&&totalAssets>0,bytes:0};
        }

        const memberBundles=bundles.filter(b=>b.members.includes(pack.id)).map(b=>b.id);
        const stackSlots=[];
        for(const stack of stackData.stacks){
            for(const entry of stack.entries){
                if(entry.packages.includes(pack.id))stackSlots.push({stack:stack.id,entry:entry.id,legacyMod:entry.legacyMod,status:entry.status,domain:entry.domain});
            }
        }
        const upstream=new Set(embeddedMods);
        if(pack.kind==='mod'&&(pack.overrides?.some(t=>t.includes('/minecraft/'))||kinds.structures||kinds.models))upstream.add('core');
        for(const dep of registryDeps.get(pack.id)?.values()||[])upstream.add(dep.id);
        const downstream=new Set(registryUsers.get(pack.id)||[]);

        const auditStats=auditByPack.get(pack.id)||null;
        const activeDirectives=directiveState.counts.activeByPack[pack.id]||0;
        const readinessIssues=[];
        if(artifact&&!artifact.built)readinessIssues.push('Missing built artifact');
        if(openRequests)readinessIssues.push(`${openRequests} open requests`);
        if(pack.kind==='core'&&(coreFeedback.open+coreFeedback.candidate)>0)
            readinessIssues.push(`${coreFeedback.open+coreFeedback.candidate} active visual feedback`);
        if(auditStats?.flagged)readinessIssues.push(`${auditStats.flagged} audit findings`);

        packages.push({
            id:pack.id,name:pack.name,kind:pack.kind,origin:'authored',
            namespaces:pack.namespaces,overrides:pack.overrides||[],
            kinds,totalAssets,artifact,openRequests,embeddedMods,generatorCount,assetDepCount,
            bundles:memberBundles,stackSlots,
            upstream:[...upstream].filter(x=>x!==pack.id).sort(),
            downstream:[...downstream].filter(x=>x!==pack.id).sort(),
            audit:auditStats,
            coreFeedback:pack.kind==='core'?coreFeedback:null,
            activeDirectives,
            status:readinessIssues.length?'attention':'ready',
            readinessIssues
        });
    }

    for(const [id,src] of Object.entries(rawManifest.sources||{})){
        if(knownIds.has(id))continue;
        knownIds.add(id);
        const resolved=plan.packs.flatMap(p=>p.sources).find(s=>s.id===id);
        const present=resolved?existsSync(resolved.path):false;
        const memberBundles=bundles.filter(b=>b.members.includes(id)).map(b=>b.id);
        const stackSlots=[];
        for(const stack of stackData.stacks){
            for(const entry of stack.entries){
                if(entry.packages.includes(id))stackSlots.push({stack:stack.id,entry:entry.id,legacyMod:entry.legacyMod,status:entry.status,domain:entry.domain});
            }
        }
        const upstream=[...(registryDeps.get(id)?.keys()||[])].filter(x=>x!==id).sort();
        const downstream=[...(registryUsers.get(id)||[])].filter(x=>x!==id).sort();
        packages.push({
            id,name:id.replaceAll('_',' '),kind:src.kind,origin:'external',
            namespaces:[],overrides:[],kinds:{},totalAssets:0,
            artifact:{declared:src.path,built:present,bytes:0},
            openRequests:0,embeddedMods:[],generatorCount:0,assetDepCount:0,
            bundles:memberBundles,stackSlots,upstream,downstream,
            audit:null,coreFeedback:null,
            activeDirectives:directiveState.counts.activeByPack[id]||0,
            status:present?'ready':'attention',
            readinessIssues:present?[]:['Configured external path not found locally']
        });
    }

    // Registry users alone omit authored edges such as mod → core.
    const byPackage=new Map(packages.map(p=>[p.id,p]));
    for(const pkg of packages){
        for(const id of pkg.upstream){
            const dep=byPackage.get(id);
            if(dep&&!dep.downstream.includes(pkg.id))dep.downstream.push(pkg.id);
        }
    }
    for(const pkg of packages)pkg.downstream.sort();

    // Detect cross-pack worldgen salt and biome overlaps
    const saltOwners=new Map(),biomeOwners=new Map();
    for(const rule of worldgenRules){
        if(Number.isInteger(rule.salt)){
            if(!saltOwners.has(rule.salt))saltOwners.set(rule.salt,[]);
            saltOwners.get(rule.salt).push(rule.id);
        }
        for(const b of rule.biomes){
            if(!biomeOwners.has(b))biomeOwners.set(b,[]);
            biomeOwners.get(b).push(rule.id);
        }
    }
    const worldgenConflicts=[];
    for(const [salt,owners] of saltOwners){
        if(owners.length>1)worldgenConflicts.push({kind:'duplicate-salt',salt,sites:owners});
    }
    for(const rule of worldgenRules){
        rule.duplicateSalt=Number.isInteger(rule.salt)&&(saltOwners.get(rule.salt)?.length||0)>1;
        rule.sharedBiomes=rule.biomes.filter(b=>(biomeOwners.get(b)?.length||0)>1);
    }

    return {
        schema:1,
        packages,
        bundles,
        stacks:stackData.stacks,
        worldgen:{rules:worldgenRules,conflicts:worldgenConflicts},
        snapshots:{
            registryScan:registrySnapshot?.scan||null,
            registryFindings,
            sharedTags,
            nestedConflicts,
            auditScan:auditReport?.scan||null
        },
        directives:directiveState,
        issues:[...new Set(issues)]
    };
}
