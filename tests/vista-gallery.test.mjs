// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {vistaFile,vistaIndex,streamVista} from '../scripts/workspace/vistas.mjs';

test('vista gallery includes installed frames and only serves capture assets',async t=>{
    const repo=mkdtempSync(join(tmpdir(),'forge-vistas-'));
    t.after(()=>rmSync(repo,{recursive:true,force:true}));
    assert.deepEqual(vistaIndex(repo).scenes,[]);
    const dir=join(repo,'work/vista-stage8');
    mkdirSync(join(dir,'detail'),{recursive:true});
    writeFileSync(join(dir,'details.json'),JSON.stringify([6000,18000].map(tick=>({
        tick,name:'cherry',path:'detail/cherry-'+tick+'.png',count:20
    }))));
    writeFileSync(join(dir,'detail/cherry-6000.png'),'image');
    writeFileSync(join(dir,'acceptance.json'),JSON.stringify({scenes:{cherry:'A'}}));
    const {scenes}=vistaIndex(repo);
    assert.equal(scenes.length,1);
    assert.equal(scenes[0].grade,'A');
    assert.equal(scenes[0].frames.length,1);
    assert.equal(scenes[0].frames[0].close,true);
    for(const name of ['details.json','acceptance.json','detail/../acceptance.json','../vista-stage8/detail/cherry-6000.png']){
        assert.equal(vistaFile(repo,'/api/vistas/8/'+name),null);
    }
    const server=createServer((req,res)=>streamVista(req,res,vistaFile(repo,req.url)));
    t.after(()=>server.close());
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const url='http://127.0.0.1:'+server.address().port+scenes[0].frames[0].src;
    const first=await fetch(url);
    assert.equal(first.headers.get('content-type'),'image/png');
    assert.equal(await first.text(),'image');
    assert.equal((await fetch(url,{headers:{'if-none-match':first.headers.get('etag')}})).status,304);
});
