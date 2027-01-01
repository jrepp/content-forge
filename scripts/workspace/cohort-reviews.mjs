// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {readdirSync,readFileSync,realpathSync,statSync,existsSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,relative,isAbsolute} from 'node:path';
import {sha256,containedPath} from '../asset-files.mjs';
import {discoverContentPacks,selectContentPack} from '../content-packs.mjs';
import {loadConfig} from '../config.mjs';
import {buildSheet} from '../review-sheet.mjs';
import {findEngineCaptures} from '../review/engine-evidence.mjs';
import {readDesign,saveDesign,designKey,designFields} from '../review/design-properties.mjs';

const idPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const metaCache=new Map();

export function cohortGroup(id){
    if(id.startsWith('corner-')||id.startsWith('asset-corners'))return 'asset-corners';
    if(id.startsWith('artwork-models'))return 'artwork-models';
    if(id.startsWith('authored'))return 'authored-blocks';
    if(id.startsWith('bespoke'))return 'bespoke-raster';
    if(id.startsWith('core-'))return 'core-expansion';
    if(id.startsWith('e2-'))return 'enigmatica2-packs';
    if(id.startsWith('visual-feedback'))return 'visual-feedback';
    if(id.startsWith('construction'))return 'construction';
    if(id.startsWith('items'))return 'items';
    if(id.startsWith('survival'))return 'survival';
    if(id.startsWith('camera'))return 'camera';
    if(id.startsWith('dynamic'))return 'dynamic';
    return 'other';
}

export function invalidateCohortCache(repoRoot,id=null){
    if(!id){metaCache.clear();return;}
    metaCache.delete(`${repoRoot}:${id}`);
}

export function enhanceCohortHtml(htmlBuffer){
    const text=Buffer.isBuffer(htmlBuffer)?htmlBuffer.toString('utf8'):String(htmlBuffer);
    if(!text.includes('id="cohort-data"'))return htmlBuffer;
    const headTags='<link rel="stylesheet" href="/design-system.css"><link rel="stylesheet" href="/cohort-live.css">';
    const bodyTags='<script src="/platform.js"></script><script src="/palette-dock.js"></script><script src="/interaction-bar.js"></script><script src="/cohort-live.js"></script>';
    const withHead=text.includes('</head>')?text.replace('</head>',`${headTags}</head>`):`${headTags}${text}`;
    const withBody=withHead.includes('</body>')?withHead.replace('</body>',`${bodyTags}</body>`):`${withHead}${bodyTags}`;
    return Buffer.from(withBody,'utf8');
}

function hasDigestSuffix(id){
    return typeof id==='string'&&id.length>9&&/^-[0-9a-f]{8}$/.test(id.slice(-9));
}

function resolveCohortFileId(repoRoot,base,id){
    if(existsSync(join(base,`${id}.html`)))return id;
    const galleryPath=join(repoRoot,'work/construction/gallery.json');
    if(existsSync(galleryPath)){
        try{
            const gallery=JSON.parse(readFileSync(galleryPath,'utf8'));
            const reports=Array.isArray(gallery?.reports)?gallery.reports:[];
            for(let i=reports.length-1;i>=0;i--){
                const rid=reports[i]?.id;
                if(hasDigestSuffix(rid)&&rid.slice(0,-9)===id&&existsSync(join(base,`${rid}.html`)))return rid;
            }
        }catch{}
    }
    try{
        const prefix=`${id}-`;
        const matches=readdirSync(base)
            .filter(n=>n.startsWith(prefix)&&n.endsWith('.html')&&/^[0-9a-f]{8}\.html$/.test(n.slice(prefix.length)))
            .map(n=>n.slice(0,-5))
            .sort((a,b)=>statSync(join(base,`${b}.html`)).mtimeMs-statSync(join(base,`${a}.html`)).mtimeMs);
        if(matches.length)return matches[0];
    }catch{}
    return id;
}

export function readCohortReview(repoRoot,id){
    if(!idPattern.test(String(id||'')))throw new Error('Invalid review ID');
    const root=join(repoRoot,'work/reviews');
    if(!existsSync(root))throw new Error('Review directory unavailable');
    const base=realpathSync(root);
    const fileId=resolveCohortFileId(repoRoot,base,id);
    const readExt=ext=>{
        const full=realpathSync(join(base,`${fileId}.${ext}`));
        const rel=relative(base,full);
        if(!rel||rel.startsWith('..')||isAbsolute(rel))throw new Error('Review file outside review directory');
        return readFileSync(full);
    };
    const html=readExt('html');
    const metadata=readExt('json');
    const evidence=JSON.parse(metadata.toString('utf8'));
    const actualSha=sha256(html);
    const digestSuffix=hasDigestSuffix(fileId)?fileId.slice(-8):null;
    const idMatches=evidence.id===fileId||(digestSuffix!==null&&evidence.id===fileId.slice(0,-9)&&digestSuffix===actualSha.slice(0,8));
    if(
        evidence.schema!==1||
        !idMatches||
        !Array.isArray(evidence.entries)||
        evidence.sheetSha256!==actualSha||
        !/^[a-f0-9]{64}$/.test(evidence.snapshot)
    ){
        throw new Error('Sheet and evidence do not match');
    }
    return {id:fileId,html,metadata,evidence};
}

function scanAllCohorts(repoRoot){
    const root=join(repoRoot,'work/reviews');
    if(!existsSync(root))return [];
    let names;
    try{names=readdirSync(root);}
    catch(err){if(err.code==='ENOENT')return [];throw err;}
    const htmlIds=names
        .filter(n=>n.endsWith('.html')&&idPattern.test(n.slice(0,-5)))
        .map(n=>n.slice(0,-5))
        .sort();

    const rows=[];
    for(const id of htmlIds){
        const htmlPath=join(root,`${id}.html`);
        const jsonPath=join(root,`${id}.json`);
        const cacheKey=`${repoRoot}:${id}`;
        let stamp='';
        try{
            const hs=statSync(htmlPath),js=statSync(jsonPath);
            stamp=`${hs.mtimeMs}:${hs.size}:${js.mtimeMs}:${js.size}`;
        }catch{stamp='';}

        const cached=metaCache.get(cacheKey);
        if(stamp&&cached&&cached.stamp===stamp){
            rows.push(cached.row);
            continue;
        }
        try{
            const {evidence:e}=readCohortReview(repoRoot,id);
            const row={
                id,
                group:cohortGroup(id),
                title:e.title||id,
                description:e.description||'',
                snapshot:e.snapshot,
                entries:e.entries.length,
                issues:e.entries.reduce((n,item)=>n+(item.issues?.length||0),0),
                kinds:[...new Set(e.entries.map(item=>item.kind).filter(Boolean))],
                memberIds:e.entries.map(item=>item.id).filter(Boolean),
                url:`/reviews/${encodeURIComponent(id)}.html`
            };
            if(stamp)metaCache.set(cacheKey,{stamp,row});
            rows.push(row);
        }catch(error){
            rows.push({
                id,
                group:cohortGroup(id),
                error:error.code==='ENOENT'?'Evidence file missing':error.message
            });
        }
    }
    return rows;
}

export function listCohortReviews(repoRoot,{q='',group='',onlyIssues=false,limit=120,offset=0,store=null}={}){
    const all=scanAllCohorts(repoRoot);
    const validAll=all.filter(r=>!r.error);
    const invalidAll=all.filter(r=>Boolean(r.error));
    const decisionMap=store?store.cohortDecisionSummary():{};

    const groupCounts={};
    for(const r of all)groupCounts[r.group]=(groupCounts[r.group]||0)+1;

    const term=String(q||'').trim().toLowerCase();
    const grp=String(group||'').trim();
    const filtered=all.filter(r=>{
        if(grp&&r.group!==grp)return false;
        if(onlyIssues&&!(r.error||(r.issues||0)>0||(decisionMap[r.id]?.needsWork||0)>0))return false;
        if(term){
            const hay=[r.id,r.title||'',r.description||'',...(r.kinds||[]),...(r.memberIds||[])].join(' ').toLowerCase();
            if(!hay.includes(term))return false;
        }
        return true;
    });

    const lim=Math.min(500,Math.max(1,Number(limit)||120));
    const off=Math.max(0,Number(offset)||0);
    const totalReviewedSets=Object.values(decisionMap).filter(d=>d.reviewed>0).length;

    return {
        schema:1,
        total:filtered.length,
        limit:lim,
        offset:off,
        stats:{
            totalSets:all.length,
            validSets:validAll.length,
            invalidSets:invalidAll.length,
            reviewedSets:totalReviewedSets,
            totalAssets:validAll.reduce((s,r)=>s+r.entries,0),
            totalIssues:validAll.reduce((s,r)=>s+r.issues,0)
        },
        groups:Object.entries(groupCounts)
            .sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))
            .map(([id,count])=>({id,count})),
        reviews:filtered.slice(off,off+lim).map(({memberIds,...pub})=>({
            ...pub,
            progress:decisionMap[pub.id]||{reviewed:0,looksGood:0,needsWork:0,inGameCheck:0,updatedAt:null}
        }))
    };
}

export function getCohortDesign(repoRoot,id){
    const {evidence}=readCohortReview(repoRoot,id);
    const db=readDesign(join(repoRoot,'db/design-properties.json'));
    return {
        entries:Object.fromEntries(evidence.entries.map(e=>[designKey(e),db.assets[designKey(e)]||null]))
    };
}

export function updateCohortDesign(repoRoot,id,body){
    const {evidence}=readCohortReview(repoRoot,id);
    const entry=evidence.entries.find(e=>designKey(e)===body?.key);
    if(!entry)throw new Error('Asset is not in this review set');
    return saveDesign(join(repoRoot,'db/design-properties.json'),entry,body);
}

export function getCohortCaptures(repoRoot,id){
    const {evidence}=readCohortReview(repoRoot,id);
    const validation=join(repoRoot,'.forge-workspace/validation');
    const entries=Object.fromEntries(evidence.entries.map(entry=>[entry.id,findEngineCaptures(entry,validation)]));
    return {snapshot:evidence.snapshot,entries};
}

function candidateRoots(repoRoot,outDir){
    const roots=[];
    for(const candidate of [
        outDir||join(repoRoot,'out'),
        join(dirname(outDir||join(repoRoot,'out')),'out-survival'),
        join(repoRoot,'out-survival')
    ]){
        if(candidate&&existsSync(candidate)&&!roots.includes(candidate))roots.push(candidate);
    }
    try{
        for(const p of discoverContentPacks({repoRoot,outDir:outDir||join(repoRoot,'out')})){
            if(p.kind==='mod'&&p.resources&&existsSync(p.resources)&&!roots.includes(p.resources))roots.push(p.resources);
        }
    }catch{}
    return roots;
}

function ownerPackForTarget(repoRoot,outDir,target){
    const parts=String(target||'').split('/');
    const ns=parts[0]==='assets'?parts[1]:'minecraft';
    if(ns==='minecraft')return 'core';
    try{
        const packs=discoverContentPacks({repoRoot,outDir:outDir||join(repoRoot,'out')});
        const match=packs.find(p=>p.id===ns||p.namespace===ns);
        if(match)return match.id;
    }catch{}
    return 'core';
}

function checkLiveBytes(roots,target){
    for(let i=roots.length-1;i>=0;i--){
        try{
            const p=containedPath(roots[i],target);
            if(!existsSync(p))continue;
            return sha256(readFileSync(p));
        }catch{}
    }
    return null;
}

export function getCohortWorkflow(repoRoot,id,{store=null,scopedAssets=null,outDir=null}={}){
    const {id:resolvedId,evidence}=readCohortReview(repoRoot,id);
    const allValid=scanAllCohorts(repoRoot).filter(r=>!r.error);
    const grp=cohortGroup(resolvedId);
    const siblings=allValid.filter(r=>r.group===grp);
    const idx=siblings.findIndex(r=>r.id===resolvedId);
    const nav={
        group:grp,
        groupIndex:idx>=0?idx:0,
        groupTotal:siblings.length,
        prev:idx>0?{id:siblings[idx-1].id,title:siblings[idx-1].title,url:siblings[idx-1].url}:null,
        next:idx>=0&&idx<siblings.length-1?{id:siblings[idx+1].id,title:siblings[idx+1].title,url:siblings[idx+1].url}:null,
        siblings:siblings.slice(Math.max(0,(idx>=0?idx:0)-20),Math.min(siblings.length,(idx>=0?idx:0)+21)).map(s=>({
            id:s.id,
            title:s.title,
            entries:s.entries,
            url:s.url
        }))
    };

    const decisions=store?store.getCohortDecisions(resolvedId):{};
    const allDirectives=store?store.queryDirectives({},true).directives:[];
    const cohortDirectives=allDirectives.filter(d=>d.target===`cohort:${resolvedId}`||d.target===`cohort:${evidence.id}`);
    const roots=candidateRoots(repoRoot,outDir);

    let driftedEntries=0;
    const entries={};
    for(const entry of evidence.entries){
        const deps=Array.isArray(entry.dependencies)?entry.dependencies:[];
        const driftedTargets=[],missingTargets=[];
        for(const dep of deps){
            const liveSha=checkLiveBytes(roots,dep.target);
            if(!liveSha)missingTargets.push(dep.target);
            else if(liveSha!==dep.sha256)driftedTargets.push(dep.target);
        }
        const liveStatus=driftedTargets.length?'drifted':missingTargets.length?'missing':'current';
        if(liveStatus==='drifted')driftedEntries++;

        const primaryTarget=deps[0]?.target||null;
        const pack=primaryTarget?ownerPackForTarget(repoRoot,outDir,primaryTarget):'core';
        const catalogTargets=[];
        if(scopedAssets){
            try{
                const catalog=scopedAssets(pack);
                catalog.refresh();
                const getRow=catalog.db.prepare('SELECT a.record, g.record AS grading FROM catalog_assets a LEFT JOIN catalog_grades g USING(target) WHERE a.target = ?');
                for(const dep of deps.slice(0,8)){
                    const row=getRow.get(dep.target);
                    if(!row)continue;
                    const grade=row.grading?JSON.parse(row.grading):null;
                    catalogTargets.push({
                        target:dep.target,
                        pack,
                        grade:grade?.grade||'ungraded',
                        version:grade?.version||0,
                        note:grade?.note||''
                    });
                }
            }catch{}
        }

        const depSet=new Set(deps.map(d=>d.target));
        const matchingDirectives=allDirectives.filter(d=>
            d.target===entry.id||
            d.target===`${entry.kind}:${entry.id}`||
            depSet.has(d.target)
        ).slice(0,8);

        entries[entry.id]={
            id:entry.id,
            kind:entry.kind,
            pack,
            primaryTarget,
            liveStatus,
            driftedTargets,
            missingTargets,
            decision:decisions[entry.id]||null,
            catalogTargets,
            directives:matchingDirectives
        };
    }

    return {
        schema:1,
        id:resolvedId,
        title:evidence.title||resolvedId,
        snapshot:evidence.snapshot,
        sheetSha256:evidence.sheetSha256,
        nav,
        summary:{
            totalEntries:evidence.entries.length,
            driftedEntries,
            reviewedEntries:Object.values(decisions).filter(d=>d.status&&d.status!=='unreviewed').length
        },
        cohortDirectives,
        entries
    };
}

export function syncCohortCatalogGrades(repoRoot,id,{entryIds=null,store,scopedAssets,person,outDir=null}){
    if(!store||!scopedAssets)throw new Error('Catalog grading store unavailable');
    const {id:resolvedId,evidence}=readCohortReview(repoRoot,id);
    const decisions=store.getCohortDecisions(resolvedId);
    const filterSet=Array.isArray(entryIds)&&entryIds.length?new Set(entryIds):null;
    const roots=candidateRoots(repoRoot,outDir);

    const graded=[],skipped=[];
    for(const entry of evidence.entries){
        if(filterSet&&!filterSet.has(entry.id))continue;
        const dec=decisions[entry.id];
        const mappedGrade=dec?.status==='looks-good'?'pass':dec?.status==='needs-work'?'needs-work':null;
        if(!mappedGrade){
            skipped.push({id:entry.id,reason:'Decision must be looks-good or needs-work to record a catalog grade'});
            continue;
        }
        const deps=Array.isArray(entry.dependencies)?entry.dependencies:[];
        const drifted=deps.some(d=>{const s=checkLiveBytes(roots,d.target);return !s||s!==d.sha256;});
        if(drifted){
            skipped.push({id:entry.id,reason:'Live asset bytes changed since snapshot; rebuild cohort sheet first'});
            continue;
        }
        const primaryTarget=deps[0]?.target;
        if(!primaryTarget){
            skipped.push({id:entry.id,reason:'No dependency target available'});
            continue;
        }
        const pack=ownerPackForTarget(repoRoot,outDir,primaryTarget);
        try{
            const catalog=scopedAssets(pack);
            catalog.refresh();
            // Grade the primary model/texture target if indexed in catalog_assets, else first indexed dependency
            let targetToGrade=null;
            const checkIndexed=catalog.db.prepare('SELECT g.record AS grading FROM catalog_assets a LEFT JOIN catalog_grades g USING(target) WHERE a.target = ?');
            let existingGrade=null;
            for(const dep of deps){
                const found=checkIndexed.get(dep.target);
                if(found){
                    targetToGrade=dep.target;
                    existingGrade=found.grading?JSON.parse(found.grading):null;
                    break;
                }
            }
            if(!targetToGrade){
                skipped.push({id:entry.id,reason:'No indexed catalog target found for entry'});
                continue;
            }
            const ev=catalog.evidence(targetToGrade);
            const safeCohortTag=`cohort:${resolvedId}`.slice(0,80);
            const reviewOut=catalog.grade({
                target:targetToGrade,
                fingerprint:ev.fingerprint,
                version:existingGrade?.version||0,
                grade:mappedGrade,
                classification:`cohort-${cohortGroup(resolvedId)}`,
                tags:[safeCohortTag],
                note:dec.note||`Recorded from 3D cohort ${resolvedId} (${evidence.snapshot.slice(0,12)})`
            },person);
            const savedGrading=reviewOut?.grading;
            graded.push({
                id:entry.id,
                pack,
                target:targetToGrade,
                grade:savedGrading?.grade||mappedGrade,
                version:savedGrading?.version||1
            });
        }catch(err){
            skipped.push({id:entry.id,reason:err.message});
        }
    }
    return {schema:1,id:resolvedId,graded,skipped};
}

function entrySpecFromTarget(target){
    const clean=String(target||'').trim();
    const parts=clean.split('/');
    if(parts.length>=4&&parts[0]==='assets'){
        const ns=parts[1],cat=parts[2];
        if(cat==='blockstates'&&clean.endsWith('.json')){
            const name=parts.slice(3).join('/').replace(/\.json$/,'');
            return {id:`${ns}:${name}`,kind:'block'};
        }
        if(cat==='models'&&clean.endsWith('.json')){
            const sub=parts[3];
            const name=parts.slice(4).join('/').replace(/\.json$/,'');
            const modelPath=parts.slice(3).join('/').replace(/\.json$/,'');
            if(sub==='block'||sub==='item'){
                return {id:`${ns}:${name}`,kind:'item',model:`${ns}:${modelPath}`};
            }
        }
        if(cat==='textures'&&clean.endsWith('.png')){
            const texPath=parts.slice(3).join('/').replace(/\.png$/,'');
            return {id:`${ns}:${texPath}`,kind:'texture'};
        }
    }
    return null;
}

export async function rebuildCohortSheet(repoRoot,id,{outDir=null,config=null}={}){
    if(!idPattern.test(String(id||'')))throw new Error('Invalid review ID');
    const root=join(repoRoot,'work/reviews');
    const resolvedId=existsSync(root)?resolveCohortFileId(repoRoot,realpathSync(root),id):id;
    const galleryPath=join(repoRoot,'work/construction/gallery.json');
    if(existsSync(galleryPath)){
        try{
            const gallery=JSON.parse(readFileSync(galleryPath,'utf8'));
            if(Array.isArray(gallery?.reports)&&gallery.reports.some(r=>r.id===resolvedId)){
                throw new Error('Pinned construction gallery sheet is immutable; build a dynamic cohort sheet to preview changes');
            }
        }catch(err){
            if(err.message.includes('immutable'))throw err;
        }
    }
    const cfg={...(config||loadConfig()),repoRoot,outDir:outDir||loadConfig().outDir};
    const staticCohortPath=join(repoRoot,'review/cohorts',`${resolvedId}.json`);
    const existingSidecarPath=join(repoRoot,'work/reviews',`${resolvedId}.json`);
    const output=join(repoRoot,'work/reviews',`${resolvedId}.html`);

    const roots=candidateRoots(repoRoot,cfg.outDir);
    if(!roots.length)throw new Error('No live pack output roots available to build cohort sheet');

    if(existsSync(staticCohortPath)){
        const built=await buildSheet({cohortPath:staticCohortPath,roots,output,config:cfg});
        invalidateCohortCache(repoRoot,id);
        return {...built,id,url:`/reviews/${encodeURIComponent(id)}.html`};
    }
    if(!existsSync(existingSidecarPath)){
        throw new Error(`No cohort manifest or sidecar found for ${id}`);
    }
    const sidecar=JSON.parse(readFileSync(existingSidecarPath,'utf8'));
    const manifest={
        schema:1,
        id,
        title:sidecar.title||id,
        description:sidecar.description||'',
        entries:(sidecar.entries||[]).map(e=>{
            const spec={id:e.id,kind:e.kind||'item',...(e.name?{name:e.name}:{})};
            if(e.focus)spec.focus=e.focus;
            if(spec.kind==='item'){
                const firstModel=e.views?.[0]?.models?.[0]?.model;
                if(firstModel)spec.model=firstModel;
            }else if(spec.kind==='corner'){
                const savedCornerPath=join(repoRoot,'review/corners',`${e.id}.json`);
                if(existsSync(savedCornerPath)){
                    const saved=JSON.parse(readFileSync(savedCornerPath,'utf8'));
                    if(Array.isArray(saved.placements))spec.placements=saved.placements;
                }
            }
            return spec;
        })
    };
    const tmpDir=mkdtempSync(join(tmpdir(),'forge-cohort-rebuild-'));
    try{
        const cohortPath=join(tmpDir,`${id}.json`);
        writeFileSync(cohortPath,JSON.stringify(manifest,null,2));
        const built=await buildSheet({cohortPath,roots,output,config:cfg});
        invalidateCohortCache(repoRoot,id);
        return {...built,id,url:`/reviews/${encodeURIComponent(id)}.html`};
    }finally{
        rmSync(tmpDir,{recursive:true,force:true});
    }
}

export async function buildDynamicCohortSheet(repoRoot,input,{outDir=null,config=null,materialRoot=null}={}){
    const cfg={...(config||loadConfig()),repoRoot,outDir:outDir||loadConfig().outDir};
    const rawId=String(input?.id||'').trim().toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/^-+|-+$/g,'');
    const id=rawId&&idPattern.test(rawId)?rawId:`dynamic-${Date.now().toString(36)}`;
    if(!idPattern.test(id)||id.length>80)throw new Error('Cohort ID must be lowercase alphanumeric with hyphens (max 80 chars)');

    const title=String(input?.title||`Dynamic 3D review · ${id}`).trim().slice(0,160);
    const description=String(input?.description||'Dynamic workspace 3D cohort generated from live pack assets. Studio previews do not grant consumer or release approval.').trim().slice(0,600);
    const packId=String(input?.pack||'core').trim();

    const rawItems=Array.isArray(input?.entries)?input.entries:Array.isArray(input?.targets)?input.targets:[];
    const entries=[];
    const seen=new Set();
    for(const item of rawItems){
        let spec=null;
        if(typeof item==='string'){
            spec=entrySpecFromTarget(item);
            if(!spec&&/^(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+$/.test(item)){
                spec={id:item.includes(':')?item:`minecraft:${item}`,kind:'block'};
            }
        }else if(item&&typeof item==='object'){
            if(item.target)spec=entrySpecFromTarget(item.target);
            else if(item.id)spec={
                id:String(item.id),
                kind:item.kind||'item',
                ...(item.name?{name:String(item.name)}:{}),
                ...(item.model?{model:String(item.model)}:{}),
                ...(item.focus?{focus:String(item.focus)}:{}),
                ...(Array.isArray(item.placements)?{placements:item.placements}:{})
            };
        }
        if(!spec||seen.has(spec.id))continue;
        seen.add(spec.id);
        entries.push(spec);
        if(entries.length>=12)break;
    }
    if(!entries.length)throw new Error('Select 1–12 valid blockstate, model, or texture targets for a 3D cohort sheet');

    const roots=candidateRoots(repoRoot,cfg.outDir);
    if(packId&&packId!=='core'){
        try{
            const pack=selectContentPack(cfg,packId);
            if(pack.resources&&existsSync(pack.resources)){
                const idx=roots.indexOf(pack.resources);
                if(idx>=0)roots.splice(idx,1);
                roots.push(pack.resources);
            }
        }catch{}
    }
    const output=join(repoRoot,'work/reviews',`${id}.html`);
    if(materialRoot)roots.push(materialRoot);
    const tmpDir=mkdtempSync(join(tmpdir(),'forge-cohort-dynamic-'));
    try{
        const cohortPath=join(tmpDir,`${id}.json`);
        writeFileSync(cohortPath,JSON.stringify({schema:1,id,title,description,entries},null,2));
        const built=await buildSheet({cohortPath,roots,output,config:cfg});
        invalidateCohortCache(repoRoot,id);
        return {...built,id,title,url:`/reviews/${encodeURIComponent(id)}.html`};
    }finally{
        rmSync(tmpDir,{recursive:true,force:true});
    }
}

export function targetToDesignEntry(target){
    const parts=String(target||'').split('/');
    if(parts.length<4||parts[0]!=='assets')return null;
    const ns=parts[1],cat=parts[2];
    if(cat==='blockstates'&&target.endsWith('.json')){
        return {kind:'block',id:`${ns}:${parts.slice(3).join('/').replace(/\.json$/,'')}`};
    }
    if((cat==='models'||cat==='textures')&&(parts[3]==='block'||parts[3]==='item')){
        const name=parts.slice(4).join('/').replace(/\.(json|png)$/,'');
        if(!name)return null;
        return {kind:parts[3],id:`${ns}:${name}`};
    }
    return null;
}

export function inspectAssetCohortContext(repoRoot,target,dependencies=[]){
    const entry=targetToDesignEntry(target);
    if(!entry)return {supported:false,designKey:null,designFields,design:null,captures:[],cohorts:[]};
    const key=designKey(entry);
    const db=readDesign(join(repoRoot,'db/design-properties.json'));
    const validation=join(repoRoot,'.forge-workspace/validation');
    const captures=dependencies.length?findEngineCaptures({id:entry.id,dependencies},validation):[];
    const cohorts=scanAllCohorts(repoRoot)
        .filter(r=>!r.error&&r.memberIds?.includes(entry.id))
        .slice(0,12)
        .map(r=>({id:r.id,title:r.title,group:r.group,entries:r.entries,issues:r.issues,url:r.url}));
    return {
        supported:true,
        entry,
        designKey:key,
        designFields,
        design:db.assets[key]||null,
        captures,
        cohorts
    };
}

export function updateAssetDesign(repoRoot,target,body){
    const entry=targetToDesignEntry(target);
    if(!entry)throw new Error('Target does not support block/item design properties');
    return saveDesign(join(repoRoot,'db/design-properties.json'),entry,body);
}
