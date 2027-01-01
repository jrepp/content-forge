// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync,readFileSync,readdirSync,realpathSync,statSync} from 'node:fs';
import {isAbsolute,join,relative,sep} from 'node:path';
import {stations,destination} from '../acceptance/stations.mjs';
import {createHash} from 'node:crypto';
import {Coverage,fingerprint} from '../acceptance/coverage.mjs';
import {fork} from 'node:child_process';

export const read=file=>JSON.parse(readFileSync(file,'utf8'));
export function labRoot(config){
    const dir=process.env.E2_PRIVATE;
    if(!dir||!isAbsolute(dir))throw Error('Set E2_PRIVATE to a private, staged Fabric lab.');
    const root=realpathSync(dir);
    if(!relative(realpathSync(config.repoRoot),root).startsWith('..'+sep)||statSync(root).mode&0o077)
        throw Error('Use an owner-only lab outside the repository.');
    return root;
}
const identifier=/^[a-z0-9_-]+:[a-z0-9_./-]+$/;
export function inventory(registry,materials,serverHashes=[]){
    const hashes=new Set(serverHashes),groups=new Map();
    function add(id,source,count,material){
        const name=source.split('@')[0],mod=name.split(':')[0];
        if(!identifier.test(name)||!identifier.test(id)||id.includes('..'))throw Error('Invalid block identity');
        if(!groups.has(mod))groups.set(mod,[]);
        const states=registry.blocks[id]?.states?.length||0;
        const hash=material?.original?.archiveSha256||material?.archiveSha256;
        const art=!material?'Module':hash&&hashes.has(hash)?'Server match':material.original?'Source':material.port?'Adapter':'Review';
        groups.get(mod).push({id,source,count,states,art});
    }
    for(const [id,b] of Object.entries(materials.blocks))
        for(const [source,n] of Object.entries(b.placements||{}))add(id,source,n,b);
    for(const id of Object.keys(registry.blocks))
        if(!id.startsWith('minecraft:')&&!materials.blocks[id])add(id,id,0);
    for(const rows of groups.values())rows.sort((a,b)=>b.count-a.count||a.source.localeCompare(b.source));
    return groups;
}
export function plan(groups,mods,page=0){
    if(!Array.isArray(mods)||!mods.length||mods.length>6||new Set(mods).size!==mods.length||mods.some(m=>!groups.has(m)))
        throw Error('Choose one to six distinct mods with block fixtures.');
    const size=Math.floor(12/mods.length);
    const pages=Math.max(...mods.map(m=>Math.ceil(groups.get(m).length/size)));
    if(!Number.isInteger(page)||page<0||page>=pages)throw Error('Invalid fixture page');
    const samples=[],checks=[];
    for(const mod of mods){
        const rows=groups.get(mod);
        const start=page*size<rows.length?page*size:0;
        const subset=rows.slice(start,start+size);
        checks.push({mod,blocks:rows.length,states:rows.reduce((n,b)=>n+b.states,0),missing:rows.filter(b=>!b.states).length});
        for(const row of subset){
            const i=samples.length;
            samples.push({...row,x:2+i%4*3,y:90,z:9-Math.floor(i/4)*3});
        }
    }
    return {mods,page,pages,samples,checks,stations:stations(mods)};
}
export function sweepPlan(groups,action,state){
    return [...groups.keys()].flatMap(mod=>{
        const first=plan(groups,[mod]);
        if(action==='sweep')return [first];
        return Array.from({length:first.pages},(_,i)=>i?plan(groups,[mod],i):first).map(page=>{
            if(action==='resume')page.samples=page.samples.filter(row=>state(row)!=='passed');
            return page;
        }).filter(page=>page.samples.length);
    });
}
export function loadLab(root){
    const home=join(root,'e2-1204-restored'),file=join(root,'server-art.json');
    const hashes=existsSync(file)?Object.values(read(file)).map(([hash])=>hash):[];
    const registry=read(join(home,'registry.json')),materials=read(join(home,'material-pack/materials.json'));
    const groups=inventory(registry,materials,hashes);
    const mods=join(home,'server/mods');
    const jars=readdirSync(mods).filter(f=>f.endsWith('.jar')).map(f=>
        createHash('sha256').update(readFileSync(join(mods,f))).digest('hex')).sort();
    const digest=fingerprint(groups,{registry,jars,placementVersion:1},materials);
    return {groups,registry,coverage:new Coverage(root,digest,groups)};
}
export function texture(root,id){
    if(!identifier.test(id)||id.includes('..'))throw Error('Invalid block');
    const [ns,key]=id.split(':');
    const asset=(type,path)=>join(root,'merged/assets',ns,type,path);
    const model=asset('models/block',key+'.json');
    const state=asset('blockstates',key+'.json');
    let refs={};
    if(existsSync(model))refs=read(model).textures||{};
    else if(existsSync(state)){
        const {variants,multipart}=read(state);
        const first=Object.values(variants||{})[0]||multipart?.[0]?.apply;
        const ref=(Array.isArray(first)?first[0]:first)?.model;
        if(ref&&identifier.test(ref)&&!ref.includes('..')){
            const [domain,path]=ref.split(':');
            const file=join(root,'merged/assets',domain,'models',path+'.json');
            if(existsSync(file))refs=read(file).textures||{};
        }
    }
    for(const name of [refs.front,refs.all,refs.top,refs.side,...Object.values(refs),ns+':block/'+key]){
        if(typeof name!=='string'||!identifier.test(name)||name.includes('..'))continue;
        const [domain,path]=name.split(':');
        const file=join(root,'merged/assets',domain,'textures',path+'.png');
        if(existsSync(file)&&realpathSync(file)===file)return file;
    }
}

export class ModLab {
    constructor(config){this.config=config;this.status={phase:'idle'};}
    catalog(){
        const root=labRoot(this.config);
        const {groups,coverage}=loadLab(root);
        this.groups=groups;
        this.coverage=coverage;
        return [...groups].map(([id,rows])=>({id,count:rows.length})).sort((a,b)=>a.id.localeCompare(b.id));
    }
    preview(mods,page){
        if(!this.groups)this.catalog();
        const result=plan(this.groups,mods,page);
        const root=labRoot(this.config);
        for(const row of result.samples){
            row.preview=Boolean(texture(root,row.id));
            row.result=this.coverage.state(row);
        }
        return result;
    }
    async close(){
        if(!this.child)return;
        this.child.kill('SIGTERM');
        await this.finished;
    }
    async control({action,mods,page,station}){
        if(action==='visit'){
            if(!this.child?.connected||this.status.phase!=='connected')throw Error('Launch the lab before visiting a station.');
            destination((this.status.stations||[]).map(s=>s.id),station);
            this.child.send({visit:station});
            return this.status;
        }
        if(action==='stop'){await this.close();return this.status;}
        if(!['test','launch','sweep','full','resume'].includes(action)||this.child)throw Error('Stop the current run before starting a new one.');
        this.catalog();
        if(['sweep','full','resume'].includes(action)){mods=[];page=0;}
        else this.preview(mods,page);
        const child=fork(new URL('../mod-lab.mjs',import.meta.url),[action,mods.join(','),String(page??0)],{
            cwd:this.config.repoRoot,stdio:['ignore','ignore','ignore','ipc'],execArgv:[]});
        this.child=child;
        this.status={phase:'starting',mods,page,action,busy:true};
        child.on('message',msg=>{this.status={...this.status,...msg};});
        child.on('error',()=>{this.status.phase='failed';});
        this.finished=new Promise(resolve=>child.once('close',code=>{
            this.child=null;
            this.status.busy=false;
            if(code!==0)this.status.phase='failed';
            resolve();
        }));
        return this.status;
    }
}
