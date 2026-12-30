// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
// Optional live acceptance against a dedicated headless Chrome CDP endpoint.
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const port=Number(process.env.REVIEW_CDP_PORT || 9334),base=process.env.REVIEW_BASE_URL || 'http://127.0.0.1:8771';
const page=(await fetch(`http://127.0.0.1:${port}/json/list`).then(r=>r.json())).find(t=>t.type==='page'&&t.url.startsWith(base));
if(!page)throw new Error('No review page in the dedicated browser');
const ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
let sequence=0;const pending=new Map();
ws.onmessage=event=>{const response=JSON.parse(event.data);if(response.id&&pending.has(response.id)){const {resolve,reject,timer}=pending.get(response.id);clearTimeout(timer);pending.delete(response.id);response.error?reject(new Error(JSON.stringify(response.error))):resolve(response.result);}};
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(new Error(method+' timed out'));},15000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});
const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);return r.result.value;};
try {
    await send('Emulation.setDeviceMetricsOverride',{width:1400,height:1200,deviceScaleFactor:1,mobile:false});
    for(const name of ['survival-stone','survival-plants','items-ingots','camera-breadth']) {
        await send('Page.navigate',{url:`${base}/reviews/${name}.html`});
        let ready=false;for(let i=0;i<100;i++){ready=await evaluate('document.body?.dataset.ready === "true"');if(ready)break;await new Promise(r=>setTimeout(r,100));}assert.ok(ready,name+' ready');
        const counts=await evaluate('({cards:document.querySelectorAll(".card").length,rendered:document.querySelectorAll(".card[data-rendered=true]").length,errors:[...document.querySelectorAll(".error")].map(e=>e.textContent)})');
        assert.equal(counts.cards,name==='items-ingots'?2:name==='camera-breadth'?12:6);assert.equal(counts.rendered,counts.cards,JSON.stringify(counts.errors));
        const savedView=await evaluate(`(()=>{let image;const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){image={href:this.href,name:this.download};};try{document.querySelector('.save-image').click();return image;}finally{HTMLAnchorElement.prototype.click=click;}})()`);
        assert.ok(savedView.href.startsWith('data:image/png;base64,') && savedView.name.endsWith('.png'),'save view exports a PNG');
        if(name==='camera-breadth') {
            const exports=await evaluate(`(()=>{const images=[],click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){images.push({href:this.href,name:this.download});};try{document.querySelectorAll('.save-image').forEach(button=>button.click());return images.map(image=>({name:image.name,png:image.href.startsWith('data:image/png;base64,'),bytes:image.href.length}));}finally{HTMLAnchorElement.prototype.click=click;}})()`);
            assert.equal(exports.length,12);assert.ok(exports.every(image=>image.png && image.bytes>1000 && image.name.endsWith('.png')),'all diagnostic models export nonempty PNGs');
            for(const value of ['front','back','side','top','iso'])await evaluate(`document.querySelector('#view button[data-value="${value}"]').click()`);
            for(const value of ['gui','firstperson_righthand','thirdperson_righthand','studio'])await evaluate(`document.querySelector('#display button[data-value="${value}"]').click()`);
            assert.equal(await evaluate('document.querySelectorAll(".card[data-rendered=failed]").length'),0,'all views and transforms render');
        }
        const before=await evaluate('document.querySelector("canvas").toDataURL()');
        await evaluate(`document.querySelector('#view button[data-value="back"]').click();`);
        assert.notEqual(await evaluate('document.querySelector("canvas").toDataURL()'),before,'camera changes rendered pixels');
        await evaluate(`document.querySelector('#view button[data-value="iso"]').click();`);
        assert.ok(await evaluate('document.querySelector(".swatch-tile") !== null'),"texture tiling is visible");
        await evaluate(`document.querySelector('.decision button[data-value="needs-work"]').click();`);
        assert.equal(await evaluate('document.querySelector(".card").dataset.decision'),'needs-work');
        await evaluate(`document.querySelectorAll('.select-asset')[0].click();document.querySelectorAll('.select-asset')[1].click();document.querySelector('#compare').click();document.querySelector('#bulk-status button[data-value="in-game-check"]').click();document.querySelector('.ratings input[value="4"]').click();`);
        assert.equal(await evaluate('document.querySelectorAll(".card:not([hidden])").length'),2,'comparison shows selected assets');
        assert.equal(await evaluate('document.querySelectorAll(".card[data-decision=in-game-check]").length'),2,'bulk decision applies to selection');
        await evaluate(`document.querySelector('#compare').click();document.querySelector('.decision button[data-value="needs-work"]').click();`);
        const notes=await evaluate(`(async()=>{let blob;const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;URL.createObjectURL=b=>{blob=b;return create(b);};HTMLAnchorElement.prototype.click=()=>{};try{document.querySelector('#export').click();return JSON.parse(await blob.text());}finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}})()`);
        assert.equal(notes.entries[0].status,'needs-work');assert.equal(notes.entries[0].rating,4);assert.equal(notes.entries[1].status,'in-game-check');assert.ok(notes.renderer.bundleSha256);assert.ok(notes.entries.every(e=>e.snapshot && e.dependencies.length));
        if(name==='items-ingots')assert.equal(await evaluate('document.querySelectorAll(".source-validation a[download]").length'),2,'editable source download for both items');
        const stateChanged=await evaluate(`(()=>{const group=[...document.querySelectorAll('.state')].find(s=>s.querySelectorAll('button').length>1);if(!group)return null;const canvas=group.closest('.card').querySelector('canvas'),before=canvas.toDataURL();group.querySelectorAll('button')[1].click();const changed=before!==canvas.toDataURL();group.querySelector('button').click();return changed;})()`);
        if(name!=='items-ingots')assert.equal(stateChanged,true,'block state changes rendered pixels');
        await evaluate(`document.querySelector('.decision button[data-value="unreviewed"]').click();`);
        mkdirSync('work/reviews',{recursive:true});const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});writeFileSync(join('work/reviews',name+'.png'),Buffer.from(shot.data,'base64'));
        console.log(`${name}: ${counts.cards} models rendered, camera / states / texture inspector / review export pass`);
    }
} finally {ws.close();}
