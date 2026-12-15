// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {uvCommand,uvPython} from '../python.mjs';
import {execFileSync} from 'node:child_process';
import {resource} from '../worldgen.mjs';
import {sha256} from '../asset-files.mjs';

const check=(ok,message)=>{if(!ok)throw Error(message);};
const integer=(n,min,max,label)=>check(Number.isInteger(n)&&n>=min&&n<=max,label+' must be an integer between '+min+' and '+max);
const stable=value=>JSON.stringify(value);
const digest=value=>sha256(Buffer.from(stable(value)));
const validId=/^[a-z0-9_.-]+:[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*$/;

function inspect(catalog,target) {
    const ev=catalog.evidence(target);
    check(ev.asset.kind==='worldgen'&&ev.asset.category==='structure_set','Select a structure set');
    check(!ev.issues.length,'Incomplete worldgen inputs: '+ev.issues.join(', '));
    function read(path) {
        const bytes=ev.files.get(path);
        check(bytes,'Missing pack-owned reference '+path);
        return JSON.parse(bytes);
    }
    const set=read(target);
    check(set.placement?.type==='minecraft:random_spread' && set.structures?.length===1,'Editor supports single-structure random spread sets');
    const structurePath=resource(set.structures[0].structure,'worldgen/structure');
    const structure=read(structurePath);
    check(structure.type==='minecraft:jigsaw' && structure.size===1,'Single-piece structures need jigsaw size 1 for placement');
    const poolPath=resource(structure.start_pool,'worldgen/template_pool');
    const pool=read(poolPath);
    check(pool.elements.length>0 && pool.elements.length<=128,'Expected 1–128 pool members');
    const templates=pool.elements.map(({element,weight})=>{
        check(element.element_type==='minecraft:single_pool_element' && element.projection==='rigid' &&
            element.processors==='minecraft:empty','Only unprocessed rigid templates can use the shared site driver');
        const id=element.location, path=resource(id,'structures','nbt');
        check(ev.files.has(path),'Missing template '+id);
        const {asset,fingerprint,issues}=catalog.evidence(path,false);
        check(!asset.metrics?.palette?.['minecraft:jigsaw'],'Template contains branching jigsaw connectors');
        const record=catalog.db.prepare('SELECT record FROM catalog_grades WHERE target=?').get(path);
        const grade=record?JSON.parse(record.record):null;
        return {id,path,weight,reviewActors:catalog.contentPack.reviewActors?.[id]??[],metrics:asset.metrics,fingerprint,issues,grade:grade?.grade||'ungraded',
            stale:!!grade && grade.fingerprint!==fingerprint,version:grade?.version||0};
    });
    check(new Set(templates.map(t=>t.id)).size===templates.length,'Duplicate template references');
    const {spacing,separation,salt}=set.placement;
    const h=structure.start_height;
    const uniform=h?.type==='minecraft:uniform';
    const min=uniform?h.min_inclusive?.absolute:h?.absolute,max=uniform?h.max_inclusive?.absolute:h?.absolute;
    check(Number.isInteger(min)&&Number.isInteger(max),'Unsupported start height');
    const defaults={spacing,separation,salt,min,max,biomes:[structure.biomes].flat(),
        weights:templates.map(t=>t.weight),passedOnly:false};
    const rows=catalog.db.prepare('SELECT record FROM worldgen_drafts WHERE target=? ORDER BY revision DESC LIMIT 20').all(target).map(r=>JSON.parse(r.record));
    const current=rows[0];
    const fingerprint=digest([ev.fingerprint,templates.map(t=>t.fingerprint)]);
    const snapshot={target,linear:(set.placement.spread_type??'linear')==='linear',exclusion:set.placement.exclusion_zone||null,structurePath,poolPath,templates,defaults,fingerprint,relative:structure.project_start_to_heightmap||null,
        revision:current?.revision||0,stale:!!current&&current.fingerprint!==fingerprint,history:rows,
        values:current?.fingerprint===fingerprint?current.values:defaults};
    return {snapshot,set,structure,pool,ev};
}

export function worldgenPanel(catalog,target) {
    check(catalog.contentPack?.kind==='mod','Select a mod pack');
    const sets=catalog.query({kind:'worldgen',category:'structure_set',limit:1000}).assets.map(r=>r.target);
    if(!sets.length)return {sets};
    return {sets,...inspect(catalog,target||sets[0]).snapshot};
}

function validate(values,snapshot) {
    check(values && Object.keys(values).sort().join()===Object.keys(snapshot.defaults).sort().join(),'Invalid settings');
    integer(values.spacing,1,4096,'Spacing');
    integer(values.separation,0,values.spacing-1,'Separation');
    integer(values.salt,0,2147483647,'Salt');
    integer(values.min,-64,319,'Minimum height');
    integer(values.max,values.min,319,'Maximum height');
    check(Array.isArray(values.biomes)&&values.biomes.length>0&&values.biomes.length<=64 &&
        values.biomes.every(b=>typeof b==='string' && b.length<=200 && validId.test(b.replace(/^#/,'')) &&
            (!b.startsWith('#')||values.biomes.length===1)&&!b.includes('..')),'Use biome IDs or one #biome:tag');
    check(new Set(values.biomes).size===values.biomes.length,'Duplicate biome rule');
    check(typeof values.passedOnly==='boolean'&&Array.isArray(values.weights)&&values.weights.length===snapshot.templates.length,'Invalid template selection');
    for(const w of values.weights)integer(w,0,150,'Template weight');
    check(values.weights.some(Boolean),'Enable at least one template');
}

export function saveWorldgen(catalog,input,person) {
    check(person.role==='author','Author access is required');
    const {target,values,revision,fingerprint}=input;
    const {snapshot}=inspect(catalog,target);
    check(snapshot.fingerprint===fingerprint && revision===snapshot.revision,'Stale worldgen settings. Reload the panel.');
    validate(values,snapshot);
    const record={revision:revision+1,fingerprint,by:person.name,at:new Date().toISOString(),values};
    catalog.db.prepare('INSERT INTO worldgen_drafts VALUES (?,?,?)').run(target,record.revision,stable(record));
    return worldgenPanel(catalog,target);
}

function compile(catalog,target,revision,expected) {
    const {snapshot:s,set,structure,pool,ev}=inspect(catalog,target);
    check(!s.stale && s.revision===revision && s.fingerprint===expected,'Stale worldgen export. Reload and save the current settings.');
    const v=s.values;
    validate(v,s);
    const files={};
    const json=(path,obj)=>{files[path]=Buffer.from(JSON.stringify(obj,null,2)+'\n').toString('base64');};
    const grades=[];
    pool.elements=pool.elements.flatMap((row,i)=>{
        const t=s.templates[i], weight=v.weights[i];
        if(!weight || (v.passedOnly && (t.stale || t.grade!=='pass')))return [];
        check(!t.issues.length,'Incomplete template evidence');
        grades.push({id:t.id,weight,fingerprint:t.fingerprint,grade:t.grade,stale:t.stale,version:t.version});
        files[t.path]=ev.files.get(t.path).toString('base64');
        return [{...row,weight}];
    });
    check(pool.elements.length,'No eligible templates. Review grades and weights.');
    Object.assign(set.placement,{spacing:v.spacing,separation:v.separation,salt:v.salt});
    structure.biomes=v.biomes.length===1?v.biomes[0]:v.biomes;
    structure.start_height=v.min===v.max?{absolute:v.min}:{type:'minecraft:uniform',min_inclusive:{absolute:v.min},max_inclusive:{absolute:v.max}};
    json('pack.mcmeta',{pack:{pack_format:26,description:'Content Forge · '+catalog.contentPack.name+' · revision '+revision}});
    json(target,set);json(s.structurePath,structure);json(s.poolPath,pool);
    json('forge-worldgen.json',{schema:1,pack:catalog.contentPack.id,target,revision,fingerprint:s.fingerprint,settings:v,templates:grades});
    return files;
}

export function exportWorldgen(...args) {
    return archive(compile(...args));
}

function archive(files) {
    check(Object.values(files).reduce((a,b)=>a+b.length,0)<32*1024*1024,'Datapack exceeds export limit');
    return execFileSync(uvCommand,[...uvPython,'-c',`import sys,json,io,zipfile,base64
out=io.BytesIO()
with zipfile.ZipFile(out,"w") as archive:
 for path,value in sorted(json.load(sys.stdin).items()):
  archive.writestr(zipfile.ZipInfo(path),base64.b64decode(value),compress_type=zipfile.ZIP_DEFLATED)
sys.stdout.buffer.write(out.getvalue())`],{input:stable(files),maxBuffer:32*1024*1024});
}

// The worldgen editor owns per-pack drafts. A composition pins the selected
// revisions and grade decisions, and only alters the exported overlay.
function placementSummary(catalog,s) {
    const {target,revision,fingerprint,relative,values,stale,exclusion,templates}=s;
    const id=target.replace(/^data\/([^/]+)\/worldgen\/structure_set\//,'$1:').replace(/\.json$/,'');
    const grades=digest(templates.map(t=>[t.version,t.stale,t.grade]));
    const sizes=templates.filter((t,i)=>values.weights[i] && (!values.passedOnly || (t.grade==='pass'&&!t.stale))).map(t=>t.metrics.size);
    return {id,linear:s.linear,pack:catalog.contentPack.id,target,revision,fingerprint,grades,relative,values,stale,exclusion,
        span:Math.max(0,...sizes.map(([x,,z])=>Math.max(x,z))),eligible:sizes.length};
}

export function placements(catalogs) {
    const rows=[],errors=[];
    for(const catalog of catalogs) {
        const assets=catalog.query({kind:'worldgen',category:'structure_set',limit:1000}).assets;
        for(const {target} of assets)try {
            rows.push(placementSummary(catalog,inspect(catalog,target).snapshot));
        } catch(error){errors.push({target,error:error.message});}
    }
    return {rows,errors};
}

export function exportPlacements(scoped,selection) {
    check(Array.isArray(selection)&&selection.length>=1&&selection.length<=64,'Choose 1–64 sites');
    const files={},sites=[],zones=new Map(),salts=new Set();
    const json=value=>Buffer.from(JSON.stringify(value,null,2)+'\n').toString('base64');
    const ids=new Set(selection.map(x=>x.target.replace(/^data\/([^/]+)\/worldgen\/structure_set\//,'$1:').replace(/\.json$/,'')));
    for(const item of selection) {
        const {pack,target,revision,fingerprint,grades,avoid,radius}=item;
        const catalog=scoped(pack);
        check(catalog.contentPack?.kind==='mod','Expected a mod');
        const row=placementSummary(catalog,inspect(catalog,target).snapshot);
        check(row.grades===grades,'Grades changed. Refresh placement rules.');
        check(!zones.has(row.id),'Repeated structure set '+row.id);
        check(!salts.has(row.values.salt),'Repeated placement salt at '+row.id+'. Give independent sites distinct salts.');
        salts.add(row.values.salt);
        const part=compile(catalog,target,revision,fingerprint);
        const set=JSON.parse(Buffer.from(part[target],'base64'));
        if(avoid) {
            check(ids.has(avoid) && validId.test(avoid),'Select the excluded site for '+row.id);
            integer(radius,1,16,'Exclusion radius');
            set.placement.exclusion_zone={other_set:avoid,chunk_count:radius};
            part[target]=json(set);
        }
        zones.set(row.id,set.placement.exclusion_zone?.other_set);
        const receipt=JSON.parse(Buffer.from(part['forge-worldgen.json'],'base64'));
        sites.push({...receipt,id:row.id,exclusion:set.placement.exclusion_zone||null});
        for(const [path,data] of Object.entries(part))if(path.startsWith('data/')) {
            check(!files[path]||files[path]===data,'Conflicting placement resource '+path);
            files[path]=data;
        }
    }
    for(const [id,other] of zones) {
        check(!other || other.startsWith('minecraft:') || zones.has(other),'Select the excluded site for '+id);
        const seen=new Set();
        for(let key=id;key;key=zones.get(key)) {
            check(!seen.has(key),'Circular exclusion involving '+key);
            seen.add(key);
        }
    }
    files['pack.mcmeta']=json({pack:{pack_format:26,description:'Content Forge · '+sites.length+' placement rules'}});
    files['forge-worldgen.json']=json({schema:2,sites});
    return archive(files);
}
