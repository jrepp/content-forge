// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {registryPlan} from '../scripts/registry-plan.mjs';
import {Registry} from '../scripts/workspace/registry.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {WorkspaceSessions} from '../scripts/workspace/sessions.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';

function setup(t){
    const repoRoot=mkdtempSync(join(tmpdir(),'forge-registry-'));
    const manifest={schema:1,minecraft:'1.20.4',loader:'0.15.11',java:'21',
        packs:[{id:'z',sources:['core']},{id:'a',java:'17',sources:['core']}]};
    const save=()=>writeFileSync(join(repoRoot,'modpacks.json'),JSON.stringify(manifest));
    save();
    const dir=join(repoRoot,'out/assets/minecraft/models/block');
    mkdirSync(dir,{recursive:true});
    const file=join(dir,'oak.json');
    writeFileSync(file,'{}');
    t.after(()=>rmSync(repoRoot,{recursive:true,force:true}));
    return {repoRoot,manifest,save,file};
}

test('registry shares inventories, preserves old snapshots and scopes content queries',async t=>{
    const fixture=setup(t),db=new Registry(fixture);
    t.after(()=>db.close());
    const scan=await db.scan('tester');
    const before=db.query({pack:'z',mod:'core',q:'OAK'});
    assert.equal(before.total,1);
    assert.equal(before.packs.find(p=>p.id==='z').java,'21');
    assert.equal(db.db.prepare('SELECT count(*) n FROM files').get().n,1);
    writeFileSync(fixture.file,'{"changed":true}');
    await db.scan('tester');
    assert.equal(db.query({scan,q:before.rows[0].sha256}).total,2);
    assert.equal(db.query({q:before.rows[0].sha256}).total,0);
    assert.equal(db.query({limit:1}).rows.length,1);
    fixture.manifest.packs[0].sources=['missing'];fixture.save();
    assert.throws(()=>registryPlan(fixture),/Unknown source/);
    await assert.rejects(db.scan('tester'),/Unknown source/);
    assert.equal(db.query().scans.length,2);
});

test('registry requires login and restricts scans to authors',async t=>{
    const {repoRoot}=setup(t),store=new WorkspaceStore({repoRoot});
    const server=createWorkspaceServer(store,{authenticated:true,assetOutDir:join(repoRoot,'out')});
    t.after(()=>{server.close();store.close();});
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port,url=origin+'/api/registry';
    assert.equal((await fetch(url)).status,401);
    const sessions=new WorkspaceSessions(store);
    for(const role of ['reviewer','author']){
        const {secret}=sessions.login(sessions.invite({role,name:role}).token);
        const headers={origin,cookie:'forge_login='+secret,'content-type':'application/json'};
        const result=await fetch(url+'/scan',{method:'POST',headers,body:'{}'});
        assert.equal(result.status,role==='author'?201:400);
        if(role==='author')assert.equal((await fetch(url+'.json?pack=z',{headers}).then(r=>r.json())).total,1);
    }
});
