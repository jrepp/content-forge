// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Read retained sheets through an ephemeral reviewer account. No workspace decisions.
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {repoRoot} from '../config.mjs';
import {WorkspaceStore} from './store.mjs';
import {WorkspaceSessions} from './sessions.mjs';
import {createWorkspaceServer} from './server.mjs';
import {launchChrome,until} from './chrome.mjs';

const profile=mkdtempSync(join(tmpdir(),'forge-journey-'));
const store=new WorkspaceStore({repoRoot,path:':memory:'});
const server=createWorkspaceServer(store,{authenticated:true});
const sessions=new WorkspaceSessions(store,null);
const {token}=sessions.invite({name:'Review test',role:'reviewer'});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+'/journey';
let chrome,page;
try{
    chrome=await launchChrome(profile,url);
    page=await chrome.page(target=>target.url.startsWith(url));
    const {evaluate:e}=page;
    const wait=s=>until(()=>e('!!document.querySelector('+JSON.stringify(s)+')'),s,60);
    await wait('form');
    await e('request("/api/login",{token:'+JSON.stringify(token)+'}).then(()=>true)');
    const inventory=await e("request('/api/clips')");
    const packs=process.argv.slice(2);
    if(!packs.length)packs.push('lantern_road','seven_kettles');
    const results=[];
    const audit=async actor=>{
        const out=[];
        const data=await request('/api/clips?'+new URLSearchParams(actor));
        if(data.issues.length)throw Error(data.issues.join(', '));
        for(const clip of data.clips){
            if(clip.name==='@turn')continue;
            if(!clip.paired||clip.keyViews?.length!==2)throw Error('Incomplete key coverage for '+clip.name);
            const views=[];
            for(const v of [...clip.views,...clip.keyViews]){
                const img=await loadImage(imageURL(actor,v));
                const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
                const frames=[];
                for(let i=0;i<v.times.length;i++){
                    crop(canvas,img,v.backend,i);
                    const pixels=canvas.getContext('2d').getImageData(0,0,256,256).data;
                    frames.push(new Uint32Array(pixels.buffer));
                }
                const delta=frames.map((f,i)=>{
                    const prev=frames[(i+frames.length-1)%frames.length];let n=0;
                    for(let p=0;p<f.length;p++)if(f[p]!==prev[p])n++;
                    return n;
                });
                const {backend,sheet,sha256,times}=v;
                views.push({backend,sheet,sha256,times,delta});
            }
            const cues=[...(clip.cues??[])];
            for(const v of views.slice(0,2))if(!v.delta.some(Boolean))cues.push(v.backend+' static');
            if(clip.playback==='loop')for(const v of views.slice(2))if(v.delta[0])cues.push(v.backend+' loop endpoints differ');
            out.push({name:clip.name,source:clip.source,loop:clip.playback,cues,views:views.slice(0,2),keys:views.slice(2)});
        }
        return out;
    };
    for(const pack of packs){
        const actors=inventory.items.filter(a=>a.pack===pack);
        assert.ok(actors.length,'Empty pack '+pack);
        for(const {id} of actors){
            const clips=await e('('+audit+')('+JSON.stringify({pack,id})+')');
            assert.ok(clips.length,'No clips for '+id);
            results.push({id,pack,clips});
        }
    }
    const clips=results.flatMap(a=>a.clips);
    const issues=inventory.issues.filter(issue=>packs.some(pack=>issue.startsWith(pack)));
    const summary={actors:results.length,clips:clips.length,oneShots:clips.filter(c=>c.loop==='once').length,
        keyTimes:clips.reduce((n,c)=>n+c.keys[0].times.length,0),flagged:clips.filter(c=>c.cues.length).length};
    console.log(JSON.stringify({summary,issues,results},null,2));
    if(issues.length)process.exitCode=1;
}finally{await chrome?.close();server.close();await server.shutdown();store.close();rmSync(profile,{recursive:true,force:true});}
