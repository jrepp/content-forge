// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdirSync,writeFileSync,readFileSync,statSync,realpathSync} from 'node:fs';
import {join,relative,isAbsolute} from 'node:path';
import {randomUUID} from 'node:crypto';
import {containedPath,sha256} from '../asset-files.mjs';
import {readPngSize} from '../../producers/raster/png.mjs';

export function bounded(root,file,limit=8*1024*1024) {
    const path=realpathSync(containedPath(root,file)),rel=relative(realpathSync(root),path);
    const stat=statSync(path);
    if(!rel||rel==='..'||rel.startsWith('../')||isAbsolute(rel)||!stat.isFile()||stat.size>limit)throw Error('Invalid character file '+file);
    return readFileSync(path);
}
export function character(pack,id) {
    if(pack.id==='core'&&id==='wizard'){
        const source=bounded(pack.sources,'blockbench/entities/wizard/source.bbmodel');
        return {pack:pack.id,id,source,sourceSha256:sha256(source),front:180};
    }
    if(typeof id!=='string'||!pack.sourceIndex||!/^[a-z][a-z0-9_]{0,63}$/.test(id))throw Error('Expected a character ID');
    const index=JSON.parse(bounded(pack.sources,relative(pack.sources,pack.sourceIndex),262144));
    if(index.pack!==pack.id||!Object.hasOwn(index.entities,id))throw Error('No retained character for this asset');
    const source=bounded(pack.sources,index.entities[id].blockbench);
    return {pack:pack.id,id,source,sourceSha256:sha256(source),front:index.entities[id].nativeFront??0};
}
export function inputs(pack,actor) {
    const {id,source}=actor,root='assets/'+pack.id+'/';
    const bytes={'source.bbmodel':source,'fixture.geo.json':bounded(pack.resources,root+'geo/'+id+'.geo.json'),
        'fixture.animation.json':bounded(pack.resources,root+'animations/'+id+'.animation.json'),
        'textures/texture-01.png':bounded(pack.resources,root+'textures/entity/'+id+'.png')};
    const files=Object.fromEntries(Object.entries(bytes).map(([name,data])=>[name,sha256(data)]));
    const {width,height}=readPngSize(bytes['textures/texture-01.png']);
    return {bytes,manifest:{schema:1,textures:[{path:'textures/texture-01.png',name:id,width,height}],files}};
}

// Only the workspace process chooses the spool directory. Serve receives opaque job IDs.
export class NativeRender {
    constructor(consumer,spool){this.consumer=consumer;this.spool=spool;}
    connect(){
        if(this.child)return;
        mkdirSync(this.spool,{recursive:true,mode:0o700});
        const child=this.child=spawn(join(this.consumer,'play.sh'),['serve',this.spool],{cwd:this.consumer,stdio:['pipe','pipe','pipe']});
        let log='';
        child.stderr.on('data',data=>{log=(log+data).slice(-2000);});
        const fail=err=>{
            if(this.child!==child)return;
            this.child=null;this.pending?.reject(err);child.kill();
        };
        child.on('error',fail);child.stdin.on('error',fail);
        child.on('close',()=>fail(Error('Minosoft Serve closed. '+log)));
        createInterface({input:child.stdout}).on('line',line=>{
            if(this.child!==child)return;
            try{
                const answer=JSON.parse(line);
                if(answer.schema!==1||!this.pending||answer.job!==this.pending.job)throw Error('Unexpected Minosoft response');
                if(answer.ok)this.pending.resolve(answer);
                else this.pending.reject(Error(answer.error||'Render failed'));
            }catch(error){fail(error);}
        });
    }
    async request(message){
        if(this.pending)throw Error('Renderer busy');
        this.connect();
        let timer;
        try{
            return await new Promise((resolve,reject)=>{
                this.pending={job:message.job,resolve,reject};
                timer=setTimeout(()=>{this.close();reject(Error('Minosoft timeout'));},660000);
                this.child.stdin.write(JSON.stringify(message)+'\n');
            });
        }finally{clearTimeout(timer);this.pending=null;}
    }
    async render(actor,bundle){
        const job=randomUUID().replaceAll('-',''),dir=join(this.spool,job),candidate=join(dir,'candidate');
        mkdirSync(join(candidate,'textures'),{recursive:true,mode:0o700});
        for(const [name,data] of Object.entries(bundle.bytes))writeFileSync(containedPath(candidate,name),data);
        writeFileSync(join(candidate,'manifest.json'),JSON.stringify(bundle.manifest));
        try{await this.request({op:'render',job,front:actor.front,keys:true});}
        catch(error){throw Error(error.message+' ('+job+')');}
        return {job,candidate,native:join(dir,'native')};
    }
    close(){this.child?.stdin.end();}
}
