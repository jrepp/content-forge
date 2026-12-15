// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync,mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {join,relative} from 'node:path';
import {randomUUID} from 'node:crypto';
import {sha256} from '../asset-files.mjs';
import {loadConfig} from '../config.mjs';
import {selectContentPack} from '../content-packs.mjs';
import {renderCharacterSheets} from './sheet-renderer.mjs';
import {keyPlan} from '../review/animation-keys.mjs';
import {composeNative} from '../review/minosoft-sheets.mjs';
import {NativeRender,character,inputs,bounded} from './native-render.mjs';
import {DRAFT_PACK} from './character-drafts.mjs';

const backends=['blockbench','minosoft'];
function check(ok,message){if(!ok)throw Error(message);}
function nativeInputs(pack,actor){
    check(pack.kind==='mod','The original wizard has no GeckoLib export');
    const bundle=inputs(pack,actor);
    const receipt=pack.provenance&&JSON.parse(bounded(pack.resources,relative(pack.resources,pack.provenance))).rigs?.[actor.id];
    check(receipt?.sourceSha256===actor.sourceSha256,'Re-export this character before requesting Minosoft previews');
    const files=bundle.manifest.files,id=actor.id;
    for(const [name,path] of [['fixture.geo.json','geo/'+id+'.geo.json'],['fixture.animation.json','animations/'+id+'.animation.json'],['textures/texture-01.png','textures/entity/'+id+'.png']]){
        const hash=receipt.exports?.[path]??receipt.exports?.['assets/'+pack.id+'/'+path];
        check(hash===files[name],'Export receipt differs for '+path);
    }
    return bundle;
}
function sheetFiles(data){
    return [data.turnaround,...data.clips,...data.clips.flatMap(c=>c.keys?[c.keys]:[]),
        ...data.clips.filter(c=>c.playback).map(c=>({sheet:c.playback.file,sha256:c.playback.sha256}))];
}
function verify(data,actor,backend,pack){
    check(data.schema===1&&data.pack===actor.pack&&data.id===actor.id&&data.backend===backend,'Wrong sheet identity');
    check(data.sourceSha256===actor.sourceSha256,'Source changed. Render again.');
    check(Array.isArray(data.clips)&&data.clips.length>0&&data.clips.length<=32,'Invalid clip list');
    if(data.clips.some(c=>c.keys)){
        const plan=keyPlan(JSON.parse(actor.source).animations);
        for(const c of data.clips){
            const expected=plan.get(c.name);
            check(expected&&Array.isArray(c.keys?.times)&&expected.length===c.keys.times.length&&
                expected.every((t,i)=>Number.isFinite(c.keys.times[i])&&Math.abs(t-c.keys.times[i])<1e-5),'Key times differ from source');
        }
    }
    for(const entry of sheetFiles(data)){
        check(/^[a-zA-Z0-9_-]+\.png$/.test(entry?.sheet)&&/^[0-9a-f]{64}$/.test(entry.sha256),'Invalid sheet metadata');
    }
    if(backend==='blockbench')check(data.frontZ===(actor.front===180?1:-1),'Camera changed. Render again.');
    if(backend==='minosoft'){
        const files=nativeInputs(pack,actor).manifest.files;
        check(Object.keys(files).every(k=>data.inputs?.[k]===files[k])&&data.front===actor.front,'Export or camera changed. Render again.');
    }
    return data;
}

export class CharacterReview {
    constructor(config=loadConfig(),drafts=null){
        this.drafts=drafts;
        this.config=config;
        const root=join(config.repoRoot,'.forge-workspace');
        this.cache=join(root,'character-sheets');
        this.client=new NativeRender(config.consumerRoot??loadConfig().consumerRoot,join(root,'native-spool'));
        this.jobs=new Map();
    }
    lookup(pack,id){
        if(pack===DRAFT_PACK&&this.drafts){
            const actor=this.drafts.read(id);
            return {owner:{id:pack,kind:'draft'},actor,root:join(this.cache,pack,id)};
        }
        const owner=selectContentPack(this.config,pack),actor=character(owner,id);
        return {owner,actor,root:join(this.cache,owner.id,id)};
    }
    current(ctx,backend){
        const {root,actor,owner}=ctx;
        check(backends.includes(backend),'Invalid backend');
        const pointer=backend+'.current';
        let version=backend;
        if(existsSync(join(root,pointer))){
            version=bounded(root,pointer,128).toString();
            check(new RegExp('^'+backend+'-[0-9a-f-]{36}$').test(version),'Invalid version');
        }
        const local=join(root,version);
        const published=join(this.config.repoRoot,'published-studies',actor.pack,actor.id,backend);
        const producer=join(this.config.repoRoot,'producers/blockbench/entities',actor.id,'previews',backend==='minosoft'?'minosoft':'');
        // Releases supersede legacy seeded caches. A render made on this host
        // takes precedence until its source or export becomes stale.
        const paths=owner.kind==='draft'?[local]:existsSync(join(local,'workspace-render'))?
            [local,published]:[published,local];
        if(owner.kind==='mod')paths.push(producer);
        let error;
        for(const path of paths){
            if(!existsSync(join(path,'manifest.json')))continue;
            try{return {path,data:this.verifyStudy(ctx,backend,path)};}
            catch(e){error??=e;}
        }
        if(error)throw error;
        return null;
    }
    files(data){return sheetFiles(data);}
    verifyStudy({actor,owner},backend,path){
        return verify(JSON.parse(bounded(path,'manifest.json',524288)),actor,backend,owner);
    }
    list({pack,id}){
        const ctx=this.lookup(pack,id),sheets=[],issues=[];
        for(const backend of backends)try{
            const result=this.current(ctx,backend);
            if(result)sheets.push(result.data);
        }catch(e){issues.push(backend+' · '+e.message);}
        return {sheets,issues,job:this.jobs.get(ctx.root)??null};
    }
    image({pack,id,backend,sheet,sha256:expected}){
        const current=this.current(this.lookup(pack,id),backend);
        check(current,'No current preview');
        return this.readImage(current,sheet,expected);
    }
    readImage({data,path},sheet,expected){
        check(sheetFiles(data).some(s=>s.sheet===sheet&&s.sha256===expected),'Unknown or outdated sheet');
        const bytes=bounded(path,sheet,16777216);
        check(bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&sha256(bytes)===expected,'Invalid sheet bytes');
        return bytes;
    }
    start({pack,id,backend},person){
        check(person.role==='author','Author access required');
        check(backends.includes(backend),'Invalid backend');
        const ctx=this.lookup(pack,id);
        check(backend==='blockbench'||ctx.owner.kind==='mod','Client previews require a published mod export');
        check(!this.active,'Another character is rendering');
        const job={state:'running',backend};
        this.jobs.set(ctx.root,job);
        this.active=this.render(ctx,backend).then(()=>{job.state='ready';},error=>{
            job.state='failed';job.error=error.message;
        }).finally(()=>{this.active=null;});
        return job;
    }
    async render(ctx,backend,capture){
        const {owner,root,actor}=ctx;
        const version=backend+'-'+randomUUID(),output=join(root,version);
        mkdirSync(root,{recursive:true});
        if(backend==='blockbench')await renderCharacterSheets(actor.pack,actor.id,output,owner.kind==='draft'?actor:undefined);
        else{
            const paths=capture??await this.client.render(actor,nativeInputs(owner,actor));
            const data=composeNative({pack:actor.pack,id:actor.id,...paths,output});
            if(!capture)check(data.clips.every(c=>c.keys),'Minosoft did not provide key poses. Update Serve and retry.');
            check(data.turnaround.yaws[0]===actor.front && data.clips.every(c=>c.samples.every(f=>f.yawDegrees===actor.front)),'Wrong render orientation');
            data.front=actor.front;data.job=paths.job;
            writeFileSync(join(output,'manifest.json'),JSON.stringify(data,null,2)+'\n');
        }
        const result=JSON.parse(bounded(output,'manifest.json',524288));
        verify(result,this.lookup(actor.pack,actor.id).actor,backend,owner);
        for(const f of sheetFiles(result))check(sha256(bounded(output,f.sheet,16777216))===f.sha256,'Sheet hash mismatch');
        this.activate(ctx,backend,version);
    }
    activate({root},backend,version){
        writeFileSync(join(root,version,'workspace-render'),'');
        const temp=join(root,version+'.tmp');
        writeFileSync(temp,version);renameSync(temp,join(root,backend+'.current'));
    }
    close(){this.client.close();}
}
