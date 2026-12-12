// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {constructionReport,constructionDashboard} from '../scripts/workspace/construction.mjs';
import {sha256} from '../scripts/asset-files.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';
test('construction dashboard distinguishes retained snapshots and refuses altered or arbitrary reports',t=>{
    const root=mkdtempSync(join(tmpdir(),'forge-dashboard-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
    assert.equal(constructionDashboard(root).available,false);
    mkdirSync(join(root,'work/reviews'),{recursive:true});
    const html=join(root,'work/reviews/construction-slabs.html'),bytes=Buffer.from('<h1>Retained studio snapshot</h1>');writeFileSync(html,bytes);
    writeFileSync(html.replace('.html','.json'),JSON.stringify({title:'Slabs',snapshot:'test',sheetSha256:sha256(bytes)}));
    assert.deepEqual(constructionReport(root,'construction-slabs').bytes,bytes);
    assert.throws(()=>constructionReport(root,'../../README'),/Unknown/);
    writeFileSync(html,'altered');assert.throws(()=>constructionReport(root,'construction-slabs'),/changed/);
});
test('construction routes require authentication on an authenticated workspace',async t=>{
    const root=mkdtempSync(join(tmpdir(),'forge-dashboard-auth-')),store=new WorkspaceStore({repoRoot:root});
    t.after(()=>{store.close();rmSync(root,{recursive:true,force:true});});
    const server=createWorkspaceServer(store,{authenticated:true});
    await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
    const url=`http://127.0.0.1:${server.address().port}`;
    for(const path of ['/api/construction','/api/construction/reviews/construction-slabs'])assert.equal((await fetch(url+path)).status,401);
});

test('authenticated gallery serves hash-pinned generated IDs with digits and rejects changed bytes',async t=>{
 const {WorkspaceSessions}=await import('../scripts/workspace/sessions.mjs');
 const root=mkdtempSync(join(tmpdir(),'forge-gallery-http-')),store=new WorkspaceStore({repoRoot:root});t.after(()=>{store.close();rmSync(root,{recursive:true,force:true});});
 const id='construction-door-4af3-items-c008ee21',bytes=Buffer.from('<html><body>Fixture review</body></html>');mkdirSync(join(root,'work/reviews'),{recursive:true});mkdirSync(join(root,'work/construction'),{recursive:true});
 writeFileSync(join(root,'work/reviews',id+'.html'),bytes);writeFileSync(join(root,'work/reviews',id+'.json'),JSON.stringify({sheetSha256:sha256(bytes)}));writeFileSync(join(root,'work/construction/gallery.json'),JSON.stringify({schema:1,reports:[{id,sha256:sha256(bytes)}]}));
 const sessions=new WorkspaceSessions(store,null),login=sessions.login(sessions.invite({name:'Fixture reviewer',role:'reviewer'}).token),server=createWorkspaceServer(store,{authenticated:true});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const url=`http://127.0.0.1:${server.address().port}/api/construction/reviews/${id}`;
 assert.equal((await fetch(url)).status,401);const response=await fetch(url,{headers:{cookie:`forge_login=${login.secret}`}});assert.equal(response.status,200);assert.equal(await response.text(),bytes.toString());
 writeFileSync(join(root,'work/reviews',id+'.html'),'modified');assert.equal((await fetch(url,{headers:{cookie:`forge_login=${login.secret}`}})).status,400);
});
