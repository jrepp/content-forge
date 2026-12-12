// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Isolated software-rendered studio QA; never a substitute for native/Bliss approval.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {sha256} from './asset-files.mjs';
const checkerSha256=sha256(readFileSync(new URL(import.meta.url)));
const base='http://127.0.0.1:8770',port=Number(process.env.CONSTRUCTION_CDP_PORT||9342);
const pages=await fetch(`http://127.0.0.1:${port}/json/list`).then(r=>r.json()),page=pages.find(p=>p.type==='page');if(!page)throw new Error('No isolated studio QA page');
const ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});let seq=0;const pending=new Map();
ws.onmessage=e=>{const r=JSON.parse(e.data);if(pending.has(r.id)){const p=pending.get(r.id);pending.delete(r.id);clearTimeout(p.timer);r.error?p.reject(new Error(r.error.message)):p.resolve(r.result);}};
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(new Error(method+' timed out'));},30000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});
const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value;};
try {
    await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:1400,height:1100,deviceScaleFactor:1,mobile:false});
    await send('Page.navigate',{url:base+'/'});
    for(let i=0;i<100;i++){if(await evaluate('document.querySelector("#identity")!==null'))break;await new Promise(r=>setTimeout(r,50));}
    const identity=await evaluate("fetch('/api/identity').then(r=>r.json())");
    if(!identity.person){
        const token=readFileSync('/tmp/content-forge-workspace-8770.log','utf8').match(/author token \(15 minutes\): ([A-Za-z0-9_-]+)/)?.[1];if(!token)throw new Error('No local invitation for isolated QA');
        const login=await evaluate(`fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:${JSON.stringify(token)}})}).then(async r=>({ok:r.ok,error:(await r.json()).error}))`);if(!login.ok)throw new Error('Isolated QA login failed: '+login.error);
    }
    const dashboard=await evaluate("fetch('/api/construction').then(r=>r.json())");assert.equal(dashboard.production.produced,93);assert.equal(dashboard.coverage.methods.implemented,9);assert.equal(dashboard.coverage.missingMaterialRoles,0);
    const current=dashboard.reviews.filter(r=>r.currentInputs),checks=[],errors=[];let stateButtons=0;
    for(const review of current){
        await send('Page.navigate',{url:base+review.url});
        let ready=false;for(let i=0;i<300;i++){if(await evaluate(`document.body?.dataset.ready==="true"&&location.pathname===${JSON.stringify(review.url)}&&JSON.parse(document.querySelector('#cohort-data')?.textContent||'{}').id===${JSON.stringify(review.id.slice(0,-9))}`)){ready=true;break;}await new Promise(r=>setTimeout(r,50));}if(!ready)throw new Error('Studio readiness timed out: '+review.id+' '+await evaluate('JSON.stringify({url:location.href,text:document.body?.innerText.slice(0,300)})'));
        const check=await evaluate(`(()=>{const errors=[];const capture=e=>errors.push(e.message);window.addEventListener('error',capture);const buttons=[...document.querySelectorAll('.card button[data-index]')];buttons.forEach(b=>b.click());window.removeEventListener('error',capture);const cards=[...document.querySelectorAll('.card')];return {cards:cards.length,ids:cards.map(c=>c.dataset.id),rendered:cards.filter(c=>c.dataset.rendered==='true').length,kind:${JSON.stringify(review.kind)},stateButtons:buttons.length,errors:[...errors,...[...document.querySelectorAll('.error')].map(e=>e.textContent)],glErrors:[...document.querySelectorAll('.card canvas')].map(c=>{const g=c.getContext('webgl2')||c.getContext('webgl');return g?g.getError():null;}).filter(v=>v!==null&&v!==0)};})()`);
        assert.equal(check.errors.length,0,review.id+': '+JSON.stringify(check.errors));assert.equal(check.glErrors.length,0,review.id+' WebGL errors');if(review.kind!=='materials'){assert.equal(check.rendered,check.cards,review.id);assert.deepEqual([...check.ids].sort(),[...review.members].sort(),review.id+' member identities');}
        stateButtons+=check.stateButtons;checks.push({id:review.id,family:review.family,members:review.members,...check});
        if(checks.length%10===0)console.log(JSON.stringify({checked:checks.length,total:current.length,stateButtons}));
    }
    const report={schema:1,checkerSha256,qualification:'Isolated software-rendered studio browser QA; not live Minosoft/Bliss rendering or human art approval',pageReports:checks.length,stateButtons,assets:[...new Set(checks.flatMap(c=>c.members))].length,errors,checks,galleryHash:sha256(readFileSync('work/construction/gallery.json'))};writeFileSync('work/construction/browser-verification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({reports:checks.length,assets:report.assets,stateButtons,errors:errors.length}));
} finally {ws.close();}
