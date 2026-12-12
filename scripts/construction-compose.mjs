// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Validate a candidate at the consumer's loose-content boundary without relaunching it.
import {readFileSync,readdirSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {sha256,containedPath} from './asset-files.mjs';
import {auditPack} from './audit.mjs';
import {inspectConstruction,validateConstructionCatalog,constructionIdentity} from '../producers/model/construction-plan.mjs';
export function constructionSources(provenance,candidate,{after='loose-content'}={}) {
    if(!Array.isArray(provenance.sources)||provenance.sources.length>64)throw new Error('Invalid consumer source inventory');
    const sources=[],allowed=new Set(['directory','archive','notice']),boundary=provenance.sources.findLastIndex(s=>s.label===after);
    if(after!=='loose-content'&&provenance.sources.filter(s=>s.label===after).length!==1)throw new Error('Candidate boundary must be unique');
    for(const [index,source] of provenance.sources.entries()) {
        if(!allowed.has(source.type)||typeof source.path!=='string')throw new Error('Unsupported consumer source type');
        sources.push(source);
        if(index===boundary)sources.push({type:'directory',path:resolve(candidate),label:'construction-candidate'});
    }
    if(boundary<0)throw new Error('Consumer provenance has no '+after+' boundary');
    return sources;
}
function assetHashes(root) {
    const result=new Map();
    const walk=(dir,prefix)=>{
        if(!existsSync(dir))return;
        for(const e of readdirSync(dir,{withFileTypes:true})) {
            if(e.isSymbolicLink())throw new Error('Composed assets contain a symbolic link');
            const target=prefix+'/'+e.name;
            if(e.isDirectory())walk(join(dir,e.name),target);
            else {if(result.size>=100000)throw new Error('Composed asset inventory exceeds 100000 files');result.set(target,sha256(readFileSync(join(dir,e.name))));}
        }
    };walk(join(root,'assets'),'assets');return result;
}
export function compareConstructionComposition(baseline,composed,targets) {
    const before=assetHashes(baseline),after=assetHashes(composed),allowed=new Map(targets.filter(t=>t.target.startsWith('assets/')).map(t=>[t.target,t.sha256]));
    const unrelated=[];let changed=0;
    for(const t of new Set([...before.keys(),...after.keys()]))if(before.get(t)!==after.get(t)) {
        changed++;if(!allowed.has(t)||after.get(t)!==allowed.get(t))unrelated.push(t);
    }
    if(unrelated.length)throw new Error(`Composition changed assets outside the candidate: ${unrelated.slice(0,8).join(', ')}`);
    return {baselineAssets:before.size,composedAssets:after.size,changedAssets:changed,unrelatedChanges:0,
        targets:[...allowed].map(([target,h])=>({target,candidateHash:h,composedHash:after.get(target)||null,candidateWins:after.get(target)===h}))};
}
// Explicit geometry-only repair layer: no texture or item precedence changes.
export function constructionGeometryRepair({candidate,members,after,sources,outputRoot}) {
    const p=JSON.parse(readFileSync(join(candidate,'provenance.json')));
    if(!Array.isArray(members)||!members.length||members.length>6||new Set(members).size!==members.length||members.some(id=>!p.members.includes(id)))throw new Error('Repair requires distinct candidate members');
    const boundaries=sources.map((s,i)=>s.label===after?i:-1).filter(i=>i>=0);
    const candidateIndex=sources.findIndex(s=>s.label==='construction-candidate');
    if(candidateIndex<0||boundaries.length!==1||boundaries[0]<=candidateIndex)throw new Error('Repair boundary must uniquely follow the candidate');
    const names=members.map(id=>id.split(':')[1]);
    const targets=p.targets.filter(t=>names.some(name=>t.target===`assets/minecraft/blockstates/${name}.json`||t.target===`assets/minecraft/models/block/${name}.json`));
    for(const name of names)if(!targets.some(t=>t.target===`assets/minecraft/blockstates/${name}.json`)||!targets.some(t=>t.target===`assets/minecraft/models/block/${name}.json`))throw new Error('Repair requires a complete member state/model pair');
    const record={schema:1,qualification:'Explicit offline geometry repair; no textures or art approval',candidateProvenanceHash:sha256(readFileSync(join(candidate,'provenance.json'))),members,after,targets};
    const files=new Map(targets.map(t=>{const bytes=readFileSync(containedPath(candidate,t.target));if(sha256(bytes)!==t.sha256)throw new Error('Repair source bytes changed');return [t.target,bytes];}));
    files.set('provenance.json',Buffer.from(JSON.stringify(record,null,2)+'\n'));
    const fingerprint=sha256(JSON.stringify([...files].map(([name,b])=>[name,sha256(b)]))),root=join(outputRoot,'geometry-repairs',fingerprint);
    if(existsSync(root)) {
        const found=[];const walk=(dir,prefix='')=>{for(const e of readdirSync(dir,{withFileTypes:true})){if(e.isSymbolicLink())throw new Error('Repair contains a symlink');const name=prefix+e.name;if(e.isDirectory())walk(join(dir,e.name),name+'/');else found.push(name);}};walk(root);
        if(found.length!==files.size)throw new Error('Repair inventory changed');
        for(const [name,bytes] of files)if(sha256(readFileSync(containedPath(root,name)))!==sha256(bytes))throw new Error('Repair bytes changed');
    } else for(const [name,bytes] of files){const path=containedPath(root,name);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,bytes);}
    const result=[...sources];result.splice(boundaries[0]+1,0,{type:'directory',label:'construction-geometry-repair',path:root});
    return {sources:result,record:{...record,path:root,fingerprint}};
}
export function composeConstruction({consumerRoot,baseline,candidate,catalog,outputRoot,geometryRepair=null,candidateAfter='loose-content'}) {
    const provenance=JSON.parse(readFileSync(join(baseline,'provenance.json'))),p=JSON.parse(readFileSync(join(candidate,'provenance.json')));
    validateConstructionCatalog(catalog);
    if(p.catalogHash!==sha256(JSON.stringify(catalog)))throw new Error('Candidate construction properties changed; rebuild first');
    const audit=auditPack(candidate);if(audit.issues.length)throw new Error('Candidate reference/provenance audit failed');
    let sources=constructionSources(provenance,candidate,{after:candidateAfter}),repair=null;
    if(geometryRepair){const result=constructionGeometryRepair({candidate,...geometryRepair,sources,outputRoot});sources=result.sources;repair=result.record;}
    const args=['content','compose','--no-manifest','--name','construction-validation'];
    for(const source of sources)args.push('--source',`${source.type}=${source.path}`);args.push('--json');
    const result=spawnSync(join(consumerRoot,'play.sh'),args,{cwd:consumerRoot,env:process.env,encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024});
    if(result.error||result.status!==0)throw new Error(result.error?.message||result.stderr||result.stdout);
    const lines=result.stdout.trim().split('\n').filter(l=>l.startsWith('{'));const composed=JSON.parse(lines.at(-1));
    const comparison=compareConstructionComposition(baseline,composed.path,p.targets);
    const inspections=p.members.map(id=>{
        const identity=constructionIdentity(`assets/minecraft/blockstates/${id.split(':')[1]}.json`,catalog);
        if(!identity)throw new Error('Unknown composed construction member');
        return {id,...inspectConstruction(composed.path,identity,catalog.families[identity.family])};
    });
    const report={schema:1,qualification:'Offline composition and property checks; not live rendering or approval',baseline,baselineFingerprint:provenance.fingerprint,
        candidate,candidateProvenanceHash:sha256(readFileSync(join(candidate,'provenance.json'))),sources,candidateAfter,repair,composed,comparison,inspections};
    mkdirSync(outputRoot,{recursive:true});writeFileSync(join(outputRoot,'composition.json'),JSON.stringify(report,null,2)+'\n');
    if(inspections.some(i=>i.status!=='structural-candidate'))throw new Error('Composed candidate failed property checks: '+JSON.stringify(inspections.filter(i=>i.status!=='structural-candidate').map(({id,status,issues})=>({id,status,issues}))));
    return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
    const args=process.argv.slice(2),opt=(key,fallback)=>{const i=args.indexOf(key);return i<0?fallback:args[i+1];};
    const consumer=opt('--consumer',null),baseline=opt('--baseline',null);if(!consumer||!baseline)throw new Error('Pass the exact --consumer checkout and --baseline composed pack');
    const latest=JSON.parse(readFileSync(resolve(opt('--candidate-pointer','work/construction/latest.json'))));
    const report=composeConstruction({consumerRoot:resolve(consumer),baseline:resolve(baseline),candidate:latest.output,catalog:JSON.parse(readFileSync('recipes/construction.json')),outputRoot:resolve(opt('--output','work/construction')),candidateAfter:opt('--candidate-after','loose-content'),geometryRepair:opt('--geometry-repair-after',null)?{after:opt('--geometry-repair-after',null),members:(opt('--geometry-repair-members','')).split(',')}:null});
    console.log(JSON.stringify({path:report.composed.path,fingerprint:report.composed.fingerprint,changedAssets:report.comparison.changedAssets,
        candidateWins:report.comparison.targets.filter(t=>t.candidateWins).length,targets:report.comparison.targets.length,propertyChecks:report.inspections.map(i=>({id:i.id,states:i.statesChecked,status:i.status}))},null,2));
}
