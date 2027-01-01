// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {createHash,randomUUID} from 'node:crypto';
import {chmodSync,existsSync,mkdirSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {dirname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const REPO=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const RECORD='acceptance-coverage.json';
const hash=value=>createHash('sha256').update(value).digest('hex');

function canonical(value){
    if(value instanceof Map)return [...value.entries()].map(([k,v])=>[canonical(k),canonical(v)])
        .sort((a,b)=>JSON.stringify(a[0]).localeCompare(JSON.stringify(b[0])));
    if(value instanceof Set)return [...value].map(canonical).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
    if(Array.isArray(value))return value.map(canonical);
    if(value&&typeof value==='object'){
        const out={};
        for(const key of Object.keys(value).sort()){
            if(/^(?:path|paths|filepath|filepaths|filename|filenames|directory|directories)$/i.test(key))continue;
            const item=value[key];
            if(item!==undefined&&typeof item!=='function')out[key]=canonical(item);
        }
        return out;
    }
    if(typeof value==='bigint')return value.toString();
    return value;
}

export function fingerprint(groups,registry,materials){
    return hash(JSON.stringify([canonical(groups),canonical(registry),canonical(materials)]));
}

function validId(id){return typeof id==='string'&&id.length>0&&id.length<=512&&!/[\x00-\x1f\x7f]/.test(id)&&!/(?:^|[\\/])(?:\.\.?)(?:[\\/]|$)/.test(id);}
function validSource(source){return typeof source==='string'&&source.length>0&&source.length<=512&&/^[A-Za-z0-9_.:@/-]+$/.test(source);}
const keyOf=(id,source)=>JSON.stringify([id,source]);

export class Coverage{
    constructor(root,digest,groups){
        if(typeof root!=='string'||!root)throw new TypeError('private coverage root is required');
        if(!/^[a-f0-9]{64}$/.test(digest))throw new TypeError('coverage digest must be a SHA-256 hex digest');
        const target=resolve(root);
        if(target===REPO||target.startsWith(REPO+sep))throw new Error('coverage store must be outside the repository');
        this.root=target;this.digest=digest;this.inventory=new Map();this.results=new Map();this.mods=new Map();
        for(const [mod,rows] of groups){
            if(!mod||!Array.isArray(rows))throw new Error('Invalid coverage group');
            for(let index=0;index<rows.length;index++){
                const row=rows[index];
                if(!row||!validId(row.id)||!validSource(row.source))throw new Error(`invalid coverage inventory identity in ${mod}`);
                const key=keyOf(row.id,row.source);
                if(this.inventory.has(key))throw new Error(`coverage identity collision: ${row.id} / ${row.source}`);
                const meta={id:row.id,source:row.source,mod,page:Math.floor(index/12)};
                this.inventory.set(key,meta);
                if(!this.mods.has(mod))this.mods.set(mod,[]);
                this.mods.get(mod).push(meta);
            }
        }
        this.file=resolve(this.root,RECORD);
        if(existsSync(this.file)){
            let record;
            try{record=JSON.parse(readFileSync(this.file,'utf8'));}
            catch(error){throw new Error(`corrupt acceptance coverage record: ${error.message}`);}
            if(!record||record.schema!==1||!/^[a-f0-9]{64}$/.test(record.digest)||!Array.isArray(record.results))
                throw new Error('corrupt acceptance coverage record: invalid schema');
            // A changed inventory invalidates results. Validate the stored form even
            // when stale so a damaged file is never treated as a clean first run.
            for(const item of record.results)
                if(!item||!validId(item.id)||!validSource(item.source)||typeof item.passed!=='boolean')
                    throw new Error('corrupt acceptance coverage record: invalid entry');
            if(record.digest===digest){
                for(const item of record.results){
                    const key=keyOf(item.id,item.source);
                    if(!this.inventory.has(key))throw new Error(`coverage record has unknown identity: ${item.id} / ${item.source}`);
                    if(this.results.has(key))throw new Error(`corrupt acceptance coverage record: duplicate identity ${item.id}`);
                    this.results.set(key,item.passed);
                }
            }
        }
    }

    state(row){
        if(!row||!validId(row.id)||!validSource(row.source))throw new Error('coverage state needs both id and source');
        const key=keyOf(row.id,row.source);
        if(!this.inventory.has(key))throw new Error(`unknown coverage identity: ${row.id} / ${row.source}`);
        return this.results.has(key)?(this.results.get(key)?'passed':'failed'):'untested';
    }

    record(samples,passed){
        if(!Array.isArray(samples)||!Array.isArray(passed)||samples.length!==passed.length)
            throw new TypeError('coverage samples and passed results must be parallel arrays');
        const batch=new Map();
        for(let i=0;i<samples.length;i++){
            const sample=samples[i],id=sample?.id,source=sample?.source,key=keyOf(id,source);
            if(!this.inventory.has(key))throw new Error(`unknown coverage identity: ${String(id)} / ${String(source)}`);
            if(batch.has(key))throw new Error(`coverage identity collision in result batch: ${id} / ${source}`);
            if(typeof passed[i]!=='boolean')throw new TypeError(`coverage result for ${id} / ${source} must be boolean`);
            batch.set(key,passed[i]);
        }
        for(const [id,state] of batch)this.results.set(id,state);
        this.persist();
        return this.summary();
    }

    persist(){
        mkdirSync(this.root,{recursive:true,mode:0o700});
        const results=[...this.results].sort(([a],[b])=>a.localeCompare(b)).map(([key,passed])=>{
            const [id,source]=JSON.parse(key);return {id,source,passed};
        });
        const body=JSON.stringify({schema:1,digest:this.digest,results})+'\n';
        const temp=resolve(this.root,`.${RECORD}.${process.pid}.${randomUUID()}.tmp`);
        try{writeFileSync(temp,body,{encoding:'utf8',mode:0o600,flag:'wx'});chmodSync(temp,0o600);renameSync(temp,this.file);chmodSync(this.file,0o600);}
        finally{try{if(existsSync(temp))unlinkSync(temp);}catch{}}
    }

    csv(){
        const rows=[['Namespace','Single-mod page','Source','Runtime ID','Placement']];
        for(const item of this.inventory.values())
            rows.push([item.mod,item.page+1,item.source,item.id,this.state(item)]);
        return rows.map(row=>row.map(value=>{
            const text=String(value).replace(/^[=+@-]/,"'$&");
            return '"'+text.replaceAll('"','""')+'"';
        }).join(',')).join('\r\n')+'\r\n';
    }

    summary(){
        let passed=0,failed=0,untested=0;
        const mods=[...this.mods.keys()].sort().map(id=>{
            const rows=this.mods.get(id);let ok=0,bad=0,open=0,firstFailedPage=null,firstUntestedPage=null;
            for(const row of rows){
                const state=this.state(row);
                if(state==='passed')ok++;
                else if(state==='failed'){bad++;firstFailedPage??=row.page;}
                else{open++;firstUntestedPage??=row.page;}
            }
            passed+=ok;failed+=bad;untested+=open;
            return {id,total:rows.length,passed:ok,failed:bad,untested:open,firstFailedPage,firstUntestedPage};
        });
        return {total:passed+failed+untested,passed,failed,untested,mods};
    }
}
