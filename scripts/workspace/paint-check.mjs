// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {decodePNG} from '../../producers/raster/png.mjs';
import {repoRoot} from '../config.mjs';
import {WorkspaceStore} from './store.mjs';
import {createWorkspaceServer} from './server.mjs';
import {launchChrome,until,delay} from './chrome.mjs';

const profile=mkdtempSync(join(tmpdir(),'forge-paint-'));
const store=new WorkspaceStore({repoRoot,path:':memory:'});
const server=createWorkspaceServer(store);
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+'/paint';
let chrome;
try{
    chrome=await launchChrome(profile,url);
    const {evaluate:e,send}=await chrome.page(target=>target.url.startsWith(url));
    const click=id=>e('document.getElementById('+JSON.stringify(id)+').click()');
    const ready=()=>until(()=>e('document.querySelectorAll("#frames button").length>0'),'frame strip',60);
    const size=async width=>{
        await send('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:false});
        await delay(150);
        assert.equal(await e('document.documentElement.scrollWidth'),width);
    };
    await ready();
    await size(1366);
    await click('play');
    await until(()=>e('!position.textContent.startsWith("Frame 1 ")'),'playback',20);
    await click('play');
    await click('fresh');await e('document.querySelector("button[value=create]").click()');
    await until(()=>e('document.querySelectorAll("#frames button").length===1'),'blank canvas');
    const pixels=id=>e('Array.from(document.getElementById("'+id+'").getContext("2d").getImageData(2,2,1,1).data)');
    const {x,y,step}=await e('(()=>{const r=paper.getBoundingClientRect();return {x:r.x,y:r.y,step:r.width/paper.width}})()');
    for(const [type,n] of [['mousePressed',1],['mouseMoved',6],['mouseReleased',6]])
        await send('Input.dispatchMouseEvent',{type,button:'left',buttons:type==='mouseReleased'?0:1,x:x+step*(n+.5),y:y+step*2.5,clickCount:1});
    assert.deepEqual(await pixels('paper'),[85,230,187,255]);
    await click('add');
    assert.ok((await pixels('paper'))[3]>0);
    assert.equal((await pixels('preview'))[3],0);
    await click('prev');
    assert.equal((await pixels('paper'))[3],0);
    await click('undo');await click('undo');
    assert.equal((await pixels('paper'))[3],0);
    await click('redo');await click('redo');
    assert.equal(await e('document.querySelectorAll("#frames button").length'),2);
    await click('prev');
    await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:profile});
    for(const [id,file] of [['png','sprite.png'],['sheet','sprite-sheet.png'],['save','sprite.paint.json']]){
        await click(id);
        await until(()=>existsSync(join(profile,file)),file);
        const bytes=readFileSync(join(profile,file));
        if(id==='save')assert.equal(JSON.parse(bytes).frames.length,2);
        else {
            const {width,data}=decodePNG(bytes);
            assert.equal(width,id==='sheet'?64:32);
            const alpha=x=>data[(2*width+x)*4+3];
            assert.equal(alpha(2),id==='sheet'?255:0);
            if(id==='sheet')assert.equal(alpha(34),0);
        }
    }
    await e('document.querySelector("[aria-controls=paint-left]").click()');
    await send('Page.reload');
    await until(()=>e('document.querySelector("#status")?.textContent==="Local draft restored"'),'reload');
    assert.ok(await e('document.getElementById("paint-left").hidden'));
    await e('document.querySelector("[aria-controls=paint-left]").click()');
    for(const width of [320,375,768,1024])await size(width);
    const {root}=await send('DOM.getDocument');
    const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#file'});
    for(const [file,width,count] of [['sprite-sheet.png',64,1],['sprite.paint.json',32,2]]){
        await send('DOM.setFileInputFiles',{nodeId,files:[join(profile,file)]});
        await until(()=>e('paper.width==='+width+'&&document.querySelectorAll("#frames button").length==='+count),file+' import');
    }
    await send('Page.navigate',{url:url+'?pack=core&target=assets/minecraft/textures/block/oak_planks.png'});
    await until(()=>e('document.querySelector("#status")?.textContent==="Editing a local copy"'),'catalog texture',80);
    assert.ok(await e('paper.width>0&&document.querySelectorAll("#frames button").length===1'));
    const paintSnap=await e('window.ForgePaint.inspect({includeAscii:true})');
    assert.equal(paintSnap.width,16);
    assert.equal(paintSnap.asciiMap.rows.length,16);
    await click('agent');
    await until(()=>e('document.getElementById("agentDialog").open'),'agent dialog');
    await e('document.getElementById("agentOps").value=JSON.stringify([{op:"rect",x0:1,y0:1,x1:14,y1:14,color:"#e9bb79",filled:false}])');
    await click('runAgentOps');
    await until(()=>e('document.getElementById("agentError").textContent.includes("Applied 1")'),'agent ops applied');
    await e('document.getElementById("agentDialog").close()');
    console.log('Paint passed · strokes, playback, onion skin, history, downloads, draft, layout, agent automation');
}finally{
    await chrome?.close();server.close();await server.shutdown();store.close();rmSync(profile,{recursive:true,force:true});
}
