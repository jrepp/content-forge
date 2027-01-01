// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {uvCommand,uvPython} from '../python.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync,readFileSync,existsSync,lstatSync,mkdirSync,realpathSync} from 'node:fs';
import {join,relative,isAbsolute,extname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
import {sha256,containedPath} from '../asset-files.mjs';
import {packCatalogOptions,discoverContentPacks,contentRequests} from '../content-packs.mjs';
import {CharacterReview} from './character-review.mjs';
import {AssetCatalog} from './asset-catalog.mjs';

const check=(value,message)=>{if(!value)throw Error(message);};
const json=JSON.stringify;
const hash=object=>sha256(Buffer.from(json(object)));
const label=/^[a-zA-Z0-9][a-zA-Z0-9 ._/-]{0,79}$/;
const statuses=['unassigned','queued','in-progress','ready-for-review','blocked','done'];
const fabricManifest='fabric.mod.json';
const embeddedPath=/^META-INF\/jars\/[a-zA-Z0-9][a-zA-Z0-9_.+-]*\.jar$/;
function local(root,name) {
    const path=containedPath(root,name);
    const rel=relative(realpathSync(root),realpathSync(path));
    check(!isAbsolute(rel)&&!rel.startsWith('..')&&!lstatSync(path).isSymbolicLink(),'Outside pack or symlink: '+name);
    return path;
}

// Inspect selected resource bytes only. Never load classes, extract files or run a pack's tools.
function inspectJar(path,readFabric) {
    check(lstatSync(path).size<=256*1024*1024,'JAR exceeds 256 MiB');
    return JSON.parse(execFileSync(uvCommand,[...uvPython,'-c',`import sys,zipfile,hashlib,json,io
files={}
embedded={}
fabric=None
with zipfile.ZipFile(sys.argv[1]) as z:
 if len(z.infolist())>100000: raise ValueError('Too many entries')
 total=0
 for entry in z.infolist():
  path=entry.filename
  if entry.is_dir(): continue
  nested=path.startswith('META-INF/jars/') and path.endswith('.jar')
  if not (nested or path.startswith(('data/','assets/')) or ('/' not in path and path.endswith(('.json','.mcmeta')))): continue
  total+=entry.file_size
  if total>256*1024*1024 or entry.file_size>8388608 or path in files or path in embedded: raise ValueError('Invalid or oversized JAR resource '+path)
  data=z.read(entry)
  if nested:
   try:
    with zipfile.ZipFile(io.BytesIO(data)) as child:
     manifests=[i for i in child.infolist() if i.filename=='fabric.mod.json']
     if len(child.infolist())>100000 or len(manifests)!=1 or manifests[0].file_size>262144: raise ValueError('expected one bounded fabric.mod.json')
     meta=json.loads(child.read(manifests[0]))
     embedded[path]={'id':meta.get('id'),'version':meta.get('version')}
   except (ValueError,zipfile.BadZipFile,AttributeError,RuntimeError) as error:
    embedded[path]={'error':str(error)}
  else:
   files[path]=hashlib.sha256(data).hexdigest()
   if path=='fabric.mod.json' and sys.argv[2]=='true':
    if entry.file_size>262144: raise ValueError('Fabric manifest exceeds 256 KiB')
    fabric=json.loads(data)
print(json.dumps({'files':files,'embedded':embedded,'fabric':fabric}))`,path,readFabric?'true':'false'],{maxBuffer:32*1024*1024,timeout:20000,stdio:['ignore','pipe','pipe']}));
}

function embeddedMods(manifest) {
    const mods=Object.hasOwn(manifest,'embeddedMods')?manifest.embeddedMods:{};
    check(mods && typeof mods==='object' && !Array.isArray(mods),'Invalid embeddedMods declaration');
    const entries=Object.entries(mods);
    check(entries.length<=64 && entries.every(([path,id])=>
        embeddedPath.test(path) && typeof id==='string' && /^[a-z][a-z0-9_-]{1,63}$/.test(id)),
    'Invalid embeddedMods path or mod id');
    check(new Set(Object.values(mods)).size===entries.length,'Duplicate embedded mod id');
    return mods;
}

function auditFabric(source, artifact, declaration, embedded) {
    const issues=[];
    check(source && typeof source==='object' && !Array.isArray(source),'Invalid source Fabric manifest');
    const {jars,...fields}=artifact||{};
    const {jars:sourceJars,...sourceFields}=source;
    if(!isDeepStrictEqual(fields,sourceFields))issues.push('JAR Fabric manifest fields differ from source');
    const expected=Object.keys(declaration).sort();
    function paths(records) {
        if(!Array.isArray(records) || !records.every(row=>
            row && typeof row==='object' && Object.keys(row).length===1 && typeof row.file==='string'))return null;
        return records.map(row=>row.file).sort();
    }
    if(!isDeepStrictEqual(paths(jars),expected))issues.push('JAR Fabric jars do not match embeddedMods');
    if(sourceJars!==undefined && !isDeepStrictEqual(paths(sourceJars),expected))
        issues.push('Source Fabric jars do not match embeddedMods');
    for(const [path,id] of Object.entries(declaration)) {
        const payload=embedded[path];
        if(!payload){issues.push('Missing embedded mod '+path);continue;}
        if(payload.error){issues.push('Invalid embedded mod '+path+': '+payload.error);continue;}
        if(payload.id!==id)issues.push('Embedded mod id differs for '+path+' (expected '+id+')');
        const pin=source.depends?.[id];
        if(typeof payload.version!=='string' || (pin!==payload.version && pin!=='='+payload.version))
            issues.push('Embedded mod '+id+' version does not match its exact Fabric depends pin');
    }
    return issues;
}

function inventory(config,pack) {
    const rows=[], byTarget=new Map();
    const add=(scope,target,kind,extra={})=>{
        const entry={pack:pack.id,scope,target,kind,issues:[],...extra};
        rows.push(entry);return entry;
    };
    const fail=(target,error)=>add('audit',target,'error',{issues:[error.message]});
    const manifest=JSON.parse(readFileSync(join(pack.root,'content-pack.json')));
    const declaration=embeddedMods(manifest);
    const hasEmbedded=Object.keys(declaration).length>0;
    if(pack.provenance&&existsSync(pack.provenance))check(lstatSync(pack.provenance).size<=8388608,'Oversized provenance document');
    const published=pack.provenance&&existsSync(pack.provenance)?JSON.parse(readFileSync(pack.provenance)).files||{}:{};
    const catalog=new AssetCatalog(packCatalogOptions(config,pack));
    const characters=new CharacterReview(config),sheetCache=new Map();
    try {
        catalog.refresh({pinned:true});
        const getPreview=catalog.db.prepare('SELECT view,sha FROM studio_images WHERE fingerprint=? ORDER BY view');
        for(const {record,grading} of catalog.db.prepare('SELECT a.record,g.record grading FROM catalog_assets a LEFT JOIN catalog_grades g USING(target) ORDER BY a.target').iterate()) {
            const a=JSON.parse(record),grade=grading&&JSON.parse(grading);
            const r=add('resource',a.target,a.kind,{family:a.family,category:a.category,producer:a.producer,source:a.authoring?.path,
                generator:a.generator?.file,grade:grade?.grade||'ungraded',gradeVersion:grade?.version||0,budget:a.budget?.status});
            byTarget.set(a.target,r);
            const evidence=catalog.evidence(a.target,false);
            r.fingerprint=evidence.fingerprint;
            r.dependencies=evidence.dependencies.map(d=>d.target).filter(k=>k!==a.target);
            r.issues.push(...evidence.issues);
            if(a.character) {
                if(!sheetCache.has(a.family)){
                    const previews=characters.list({pack:pack.id,id:a.family});
                    const inventory=[];
                    for(const s of previews.sheets){
                        const frames=[s.turnaround,...s.clips];
                        for(const f of frames)try{
                            characters.image({pack:pack.id,id:a.family,backend:s.backend,sheet:f.sheet,sha256:f.sha256});
                        }catch(error){previews.issues.push(s.backend+' '+f.sheet+' · '+error.message);}
                        inventory.push({backend:s.backend,sourceSha256:s.sourceSha256,clips:s.clips.length,
                            images:frames.map(({sheet,sha256})=>({sheet,sha256}))});
                    }
                    sheetCache.set(a.family,{inventory,issues:previews.issues});
                }
                const entry=sheetCache.get(a.family);
                r.characterSheets=entry.inventory;r.issues.push(...entry.issues);
            }
            if(a.views?.length)r.previews=getPreview.all(r.fingerprint);
            if(a.kind==='structures' && r.previews.length<2)r.issues.push('Incomplete studio previews');
            if(grade && grade.fingerprint!==r.fingerprint){r.stale=true;r.issues.push('Stale grade');}
            if(a.budget?.status==='over-budget')r.issues.push('Over model budget');
            if(a.metrics?.issue)r.issues.push(a.metrics.issue);
            if(a.authoring?.status==='changed-since-export')r.issues.push('Source changed since export');
            if(a.generator && !a.generator.sha256)r.issues.push('Missing generator');
        }
    } catch(error) {fail('catalog',error);}
    finally {catalog.close();}
    let jar=null;
    if(manifest.artifact) {
        try {
            const file=local(pack.root,manifest.artifact);
            jar=inspectJar(file,hasEmbedded);
            const issues=Object.keys(jar.embedded).filter(path=>!Object.hasOwn(declaration,path))
                .map(path=>'Undeclared embedded mod '+path);
            if(hasEmbedded && !Object.hasOwn(jar.files,fabricManifest))
                issues.push('Missing JAR Fabric manifest for embeddedMods');
            add('build',manifest.artifact,'jar',{bytes:lstatSync(file).size,sha256:sha256(readFileSync(file)),
                issues});
        }catch(error){fail('artifact',error);}
    }
    const paths=new Set();
    function track(scope,root,target,kind) {
        const row=scope==='resource'&&byTarget.get(target)||add(scope,target,kind);
        try {
            const path=local(root,target);
            row.bytes=lstatSync(path).size;
            check(row.bytes<=8*1024*1024,'File exceeds audit size limit');
            const bytes=readFileSync(path);
            row.sha256=sha256(bytes);
            if(target.endsWith('.json')||target.endsWith('.bbmodel')||target.endsWith('.mcmeta'))JSON.parse(bytes);
            if(scope==='resource'){
                paths.add(target);
                if(published[target] && published[target]!==row.sha256)row.issues.push('Provenance hash mismatch');
                if(jar) {
                    row.artifact=jar.files[target]===row.sha256?'matched':jar.files[target]?'different':'missing';
                    if(hasEmbedded && target===fabricManifest && row.artifact!=='missing') {
                        const issues=auditFabric(JSON.parse(bytes),jar.fabric,declaration,jar.embedded);
                        row.issues.push(...issues);
                        row.artifact=issues.length?'different':'matched';
                    }
                    if(row.artifact!=='matched')row.issues.push('JAR resource '+row.artifact);
                }
            }
        }catch(error){row.issues.push(error.message);}
        return row;
    }
    let visited=0;
    const walk=(root,scope,dir=root)=>{
        if(!existsSync(dir))return;
        for(const entry of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
            check(++visited<=100000,'Too many pack files');
            const path=join(dir,entry.name),target=relative(root,path).split('\\').join('/');
            if(entry.isSymbolicLink()){fail(scope+'/'+target,Error('Symlink skipped'));continue;}
            if(entry.isDirectory()){walk(root,scope,path);continue;}
            if(!entry.isFile())continue;
            const kind=target.endsWith('.bbmodel')?'blockbench':target.endsWith('.png')?'image':extname(target).slice(1)||'file';
            const r=track(scope,root,target,kind);
            // Notices of imported art and code ship inside the JAR.
            const notice=/^META-INF\/LICENSE[^/]*$/.test(target);
            if(scope==='resource'&&!byTarget.has(target)&&target.includes('/')&&!notice)r.issues.push('Unindexed resource');
        }
    };
    walk(pack.resources,'resource');walk(pack.sources,'source');
    track('manifest',pack.root,'content-pack.json','pack');
    for(const file of new Set([...pack.generators.map(g=>g.file),...manifest.authoringTools||[]]))track('generator',pack.root,file,'generator');
    for(const file of manifest.previewFiles||[])track('source',pack.root,file,'image');
    for(const target of new Set([...Object.keys(published),...Object.keys(jar?.files||{})]))if(!paths.has(target))
        add('resource',target,'missing',{issues:[jar?.files[target]?'JAR only, missing from resource tree':'Missing provenance target']});
    const linked=new Set(rows.map(r=>r.source).filter(Boolean));
    for(const r of rows)if(r.kind==='blockbench'&&!linked.has(r.target))r.issues.push('Unlinked editable model');
    if(pack.sourceIndex&&!existsSync(pack.sourceIndex))fail('sourceIndex',Error('Missing source inventory'));
    if(pack.provenance&&!existsSync(pack.provenance))fail('provenance',Error('Missing provenance document'));
    if(pack.javaSourceIndex) {
        if(!existsSync(pack.javaSourceIndex))fail('javaSourceIndex',Error('Missing Java source inventory'));
        else {
            check(lstatSync(pack.javaSourceIndex).size<=8388608,'Source inventory exceeds 8 MiB');
            const doc=JSON.parse(readFileSync(pack.javaSourceIndex));
            const prefix=relative(pack.sources,join(pack.javaSourceIndex,'..'));
            for(const name of doc.projects?.map(p=>p.name)||Object.keys(doc.models||{})){
                const path=join(prefix,name+'.bbmodel');
                if(!linked.has(path))fail('project/'+name,Error('Missing or unlinked Java project '+path));
            }
        }
    }
    try {
        for(const request of contentRequests(pack))add('request',request.id,request.kind||'request',
            {sha256:hash(request),requestStatus:request.status,classification:request.classification});
    }catch(error){fail('requests',error);}
    return rows;
}

export function auditInventory(config, {packIds = null} = {}) {
    const allowed=packIds?new Set((Array.isArray(packIds)?packIds:[packIds]).filter(Boolean)):null;
    const rows=[],targets=new Map(),duplicates=new Map();
    const packs=discoverContentPacks(config,(directory,error)=>{
        if(!allowed||allowed.has(directory))rows.push({pack:'invalid/'+directory,scope:'audit',target:'content-pack.json',kind:'error',issues:[error.message]});
    });
    for(const pack of packs.filter(p=>p.kind==='mod'&&(!allowed||allowed.has(p.id)))) {
        try {rows.push(...inventory(config,pack));}
        catch(error){rows.push({pack:pack.id,scope:'audit',target:'pack',kind:'error',issues:[error.message]});}
    }
    for(const row of rows) {
        if(row.scope!=='resource'||!row.sha256)continue;
        if(row.target.startsWith('assets/')||row.target.startsWith('data/')) {
            const other=targets.get(row.target);
            if(other){row.issues.push('Target also supplied by '+other.pack);other.issues.push('Target also supplied by '+row.pack);}
            else targets.set(row.target,row);
        }
        if(!duplicates.has(row.sha256))duplicates.set(row.sha256,[]);
        duplicates.get(row.sha256).push(row);
    }
    for(const group of duplicates.values())if(group.length>1)for(const r of group)r.sameBytes=group.length;
    return rows.sort((a,b)=>a.pack.localeCompare(b.pack)||a.scope.localeCompare(b.scope)||a.target.localeCompare(b.target));
}

export class ModAudit {
    constructor(config) {
        this.config=config;
        const dir=join(config.repoRoot,'.forge-workspace');
        mkdirSync(dir,{recursive:true});
        this.db=new DatabaseSync(join(dir,'mod-audit.sqlite'));
        this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
            CREATE TABLE IF NOT EXISTS scans(id INTEGER PRIMARY KEY, at TEXT, by_name TEXT, label TEXT, digest TEXT);
            CREATE TABLE IF NOT EXISTS inventory(scan INTEGER, key TEXT, pack TEXT, scope TEXT, kind TEXT, digest TEXT,
              record TEXT, PRIMARY KEY(scan,key));
            CREATE INDEX IF NOT EXISTS by_pack ON inventory(scan,pack,scope,kind);
            CREATE TABLE IF NOT EXISTS organization(key TEXT PRIMARY KEY, version INTEGER, record TEXT);
            CREATE TABLE IF NOT EXISTS edits(id INTEGER PRIMARY KEY, key TEXT, version INTEGER, record TEXT);
        `);
    }
    close(){this.db.close();}
    transaction(fn){
        this.db.exec('BEGIN IMMEDIATE');
        try{const result=fn();this.db.exec('COMMIT');return result;}
        catch(error){this.db.exec('ROLLBACK');throw error;}
    }
    snapshots(){return this.db.prepare('SELECT id,at,by_name AS author,label,digest FROM scans ORDER BY id DESC').all();}
    scan(by,name='') {
        check(typeof name==='string'&&name.length<=120,'Invalid snapshot label');
        const rows=auditInventory(this.config);
        return this.transaction(()=>{
            const id=this.db.prepare('INSERT INTO scans(at,by_name,label,digest) VALUES(?,?,?,?)')
                .run(new Date().toISOString(),by,name,hash(rows)).lastInsertRowid;
            const insert=this.db.prepare('INSERT INTO inventory VALUES(?,?,?,?,?,?,?)');
            for(const r of rows)insert.run(id,json([r.pack,r.scope,r.target]),r.pack,r.scope,r.kind,hash(r),json(r));
            return id;
        });
    }
    query(input={},all=false) {
        const snapshots=this.snapshots();
        if(!snapshots.length)return {snapshots,total:0,rows:[],facets:{},summary:{}};
        const scan=Number(input.scan||snapshots[0].id),base=Number(input.base||0);
        check(snapshots.some(s=>s.id===scan)&&(!base||snapshots.some(s=>s.id===base&&s.id<scan)),'Invalid audit snapshot or comparison');
        const limit=Number(input.limit||80),offset=Number(input.offset||0);
        check(Number.isInteger(limit)&&limit>0&&limit<=500&&Number.isInteger(offset)&&offset>=0,'Invalid page');
        const where=[],params=[scan,base];
        for(const k of ['pack','scope','kind','change','owner','status','grade','producer'])if(input[k]){
            where.push('r.'+k+'=?');params.push(input[k]);
        }
        if(input.collection){where.push("EXISTS(SELECT 1 FROM json_each(r.org,'$.collections') WHERE value=?)");params.push(input.collection);}
        if(input.tag){where.push("EXISTS(SELECT 1 FROM json_each(r.org,'$.tags') WHERE value=?)");params.push(input.tag);}
        for(const term of String(input.q||'').toLowerCase().trim().split(/\s+/).filter(Boolean)){
            where.push("instr(lower(r.record||r.org),?)>0");params.push(term);
        }
        const checks={issues:'issueCount>0',duplicates:"json_extract(record,'$.sameBytes')>1",stale:"json_extract(record,'$.stale')=1",
            changed:"change IN ('added','removed','changed')",open:"json_extract(record,'$.requestStatus')='requested'",
            unassigned:"owner=''",generated:"producer='generated'",ungraded:"grade='ungraded' AND scope='resource'"};
        if(input.flag){check(Object.hasOwn(checks,input.flag),'Unknown audit flag');where.push(checks[input.flag]);}
        const sql=`WITH cur AS (SELECT * FROM inventory WHERE scan=?), old AS (SELECT * FROM inventory WHERE scan=?),
            r AS (SELECT key,COALESCE(c.pack,b.pack) pack,COALESCE(c.scope,b.scope) scope,COALESCE(c.kind,b.kind) kind,
             COALESCE(c.record,b.record) record,COALESCE(o.record,'{}') org,COALESCE(o.version,0) version,
             CASE WHEN c.key IS NULL THEN 'removed' WHEN ${base} = 0 THEN 'current' WHEN b.key IS NULL THEN 'added'
                WHEN c.digest<>b.digest AND json_remove(c.record,'$.sameBytes')<>json_remove(b.record,'$.sameBytes') THEN 'changed' ELSE 'unchanged' END AS change,
             json_array_length(COALESCE(c.record,b.record),'$.issues') issueCount,
             COALESCE(json_extract(o.record,'$.owner'),'') owner,COALESCE(json_extract(o.record,'$.status'),'unassigned') status,
             COALESCE(json_extract(COALESCE(c.record,b.record),'$.grade'),'ungraded') grade,
             json_extract(COALESCE(c.record,b.record),'$.producer') producer,
             json_extract(b.record,'$.sha256') previousSha256
             FROM cur c FULL OUTER JOIN old b USING(key) LEFT JOIN organization o USING(key))`;
        const from=' FROM r '+(where.length?'WHERE '+where.join(' AND '):'');
        const summary=this.db.prepare(sql+' SELECT COUNT(*) total,COUNT(DISTINCT pack) packs,COUNT(*) FILTER(WHERE issueCount>0) flagged,COUNT(*) FILTER(WHERE scope=\'resource\') resources,COUNT(*) FILTER(WHERE change IN (\'added\',\'changed\',\'removed\')) changes'+from).get(...params);
        const facets={};
        if(!all){
            for(const col of ['pack','kind','scope'])facets[col]=this.db.prepare('SELECT DISTINCT '+col+' AS v FROM inventory WHERE scan IN (?,?) ORDER BY v').all(scan,base).map(r=>r.v);
            for(const col of ['collections','tags'])facets[col]=this.db.prepare("SELECT DISTINCT j.value AS v FROM organization o,json_each(o.record,'$."+col+"') j ORDER BY v").all().map(r=>r.v);
            facets.owners=this.db.prepare("SELECT DISTINCT json_extract(record,'$.owner') v FROM organization ORDER BY v").all().map(r=>r.v).filter(Boolean);
            facets.status=statuses;
        }
        const rows=this.db.prepare(sql+' SELECT key,record,version,change,previousSha256,org'+from+' ORDER BY key'+(all?'':' LIMIT ? OFFSET ?'))
            .all(...params,...(all?[]:[limit,offset])).map(r=>({...JSON.parse(r.record),key:r.key,version:r.version,change:r.change,
                previousSha256:r.previousSha256,organization:JSON.parse(r.org)}));
        return {snapshots,scan,base,total:summary.total,summary,facets,rows};
    }
    dependents(scan,key) {
        const row=this.db.prepare('SELECT pack,scope,record FROM inventory WHERE scan=? AND key=?').get(scan,key);
        check(row,'Unknown inventory record');
        const target=JSON.parse(row.record).target;
        const predicate=row.scope==='resource'?"EXISTS(SELECT 1 FROM json_each(i.record,'$.dependencies') j WHERE j.value=?)":
            row.scope==='generator'?"json_extract(i.record,'$.generator')=?":"json_extract(i.record,'$.source')=?";
        return this.db.prepare("SELECT json_extract(i.record,'$.target') target FROM inventory i WHERE scan=? AND pack=? AND "+predicate+" ORDER BY target")
            .all(scan,row.pack,target).map(r=>r.target);
    }
    history(key) {
        return this.db.prepare('SELECT version,record FROM edits WHERE key=? ORDER BY id DESC LIMIT 100').all(key)
            .map(row=>({version:row.version,...JSON.parse(row.record)}));
    }
    organize({scan,selection,patch},person) {
        check(person.role==='author','Author access is required');
        check(Array.isArray(selection)&&selection.length>0&&selection.length<=5000,'Select 1–5000 records');
        check(patch&&Object.keys(patch).length&&Object.keys(patch).every(k=>['add','remove','tag','untag','owner','status','note'].includes(k)),'Invalid batch edit');
        for(const [k,v] of Object.entries(patch)) {
            check(typeof v==='string' && (k==='status'?statuses.includes(v):k==='note'?v.length<=2000:k==='owner'&&!v||label.test(v)),'Invalid '+k);
        }
        return this.transaction(()=>{
            check(scan===this.snapshots()[0]?.id,'Organize the latest snapshot only');
            const find=this.db.prepare('SELECT o.version,o.record FROM inventory i LEFT JOIN organization o USING(key) WHERE i.scan=? AND key=?');
            const save=this.db.prepare('INSERT OR REPLACE INTO organization VALUES(?,?,?)');
            const history=this.db.prepare('INSERT INTO edits(key,version,record) VALUES(?,?,?)');
            for(const {key,version} of selection) {
                const old=find.get(scan,key);
                check(old && (old.version||0)===version,'Unknown or stale selection. Refresh the audit.');
                const next={...JSON.parse(old.record||'{}'),by:person.name,at:new Date().toISOString(),scan};
                for(const [field,add,remove] of [['collections','add','remove'],['tags','tag','untag']]){
                    const set=new Set(next[field]||[]);
                    if(patch[add])set.add(patch[add]);
                    if(patch[remove])set.delete(patch[remove]);
                    check(set.size<=100,'Too many labels');
                    next[field]=[...set].sort();
                }
                for(const field of ['status','owner','note'])if(Object.hasOwn(patch,field))next[field]=patch[field];
                const record=json(next);
                save.run(key,version+1,record);history.run(key,version+1,record);
            }
            return {updated:selection.length};
        });
    }
}

export function csv(rows) {
    const keys=['pack','scope','target','kind','family','producer','bytes','sha256','previousSha256','fingerprint','grade','stale','budget','change','artifact','generator','source','sameBytes','requestStatus','issues','collections','tags','owner','status','note'];
    const quote=value=>{
        const s=Array.isArray(value)?value.join(' | '):String(value??'');
        return '"'+(/^[\s]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
    };
    return [keys.join(','),...rows.map(r=>keys.map(k=>quote(r[k]??r.organization[k])).join(','))].join('\r\n')+'\r\n';
}
