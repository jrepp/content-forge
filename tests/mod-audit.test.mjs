// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync,writeFileSync,rmSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';
import {ModAudit,csv} from '../scripts/workspace/mod-audit.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';
import {WorkspaceSessions} from '../scripts/workspace/sessions.mjs';

function setup(t){
    const repoRoot=mkdtempSync(join(tmpdir(),'forge-audit-'));
    const audit=new ModAudit({repoRoot});
    t.after(()=>{audit.close();rmSync(repoRoot,{recursive:true,force:true});});
    function save(name,obj) {
        const p=join(repoRoot,'packs',name);
        mkdirSync(join(p,'..'),{recursive:true});writeFileSync(p,JSON.stringify(obj));
    }
    for(const id of ['first','second']) {
        save(id+'/content-pack.json',{id,schema:1,kind:'mod',name:id,namespaces:[id],resources:'res',sources:'source',requests:'requests'});
        save(id+'/res/data/'+id+'/recipes/board.json',{result:{item:'minecraft:stick'}});
        save(id+'/res/assets/'+id+'/models/block/board.json',{textures:{top:id+':block/missing'}});
    }
    return {repoRoot,audit,save};
}
test('audit comparison retains removed rows, distinguishes dependencies, and filters identical bytes',t=>{
    const {audit,save,repoRoot}=setup(t);
    assert.equal(audit.query().total,0);
    const base=audit.scan('tester');
    assert.equal(audit.query({flag:'duplicates'}).total,2);
    assert.equal(audit.query({flag:'issues'}).total,2);
    unlinkSync(join(repoRoot,'packs/first/res/data/first/recipes/board.json'));
    save('first/res/data/first/recipes/other.json',{});
    save('second/res/assets/second/models/block/board.json',{});
    const scan=audit.scan('tester');
    assert.equal(audit.query({base,scan,flag:'changed'}).total,3);
    for(const change of ['removed','added','changed'])assert.equal(audit.query({base,scan,change}).total,1);
    assert.equal(audit.query({scan:base,flag:'issues'}).total,2);
    assert.throws(()=>audit.query({scan:base,base:scan}),/Invalid audit/);
});
test('bulk organization is transactional, versioned, separate from grades and stable across rescans',t=>{
    const {audit}=setup(t);
    const scan=audit.scan('tester');
    const selection=audit.query({kind:'recipes'}).rows.map(({key,version})=>({key,version}));
    const person={name:'editor',role:'author'},input={scan,selection,patch:{add:'Cabin',tag:'timber',owner:'Art team',note:'=unsafe',status:'queued'}};
    assert.throws(()=>audit.organize(input,{role:'reviewer'}),/Author/);
    assert.throws(()=>audit.organize({...input,selection:[selection[0],selection[0]]},person),/stale/);
    assert.equal(audit.query({collection:'Cabin'}).total,0);
    assert.equal(audit.organize(input,person).updated,2);
    assert.throws(()=>audit.organize(input,person),/stale/);
    audit.scan('tester');
    const data=audit.query({collection:'Cabin',tag:'timber',status:'queued',owner:'Art team',grade:'ungraded',limit:1});
    assert.equal(data.total,2);assert.equal(data.rows.length,1);
    assert.equal(audit.history(selection[0].key)[0].by,'editor');
    assert.match(csv(data.rows),/"'=unsafe"/);
    assert.throws(()=>audit.organize(input,person),/latest snapshot/);
});
test('audit endpoints require authentication and protect writes from reviewers',async t=>{
    const {repoRoot,audit}=setup(t),store=new WorkspaceStore({repoRoot});
    const server=createWorkspaceServer(store,{authenticated:true});
    t.after(()=>{server.close();store.close();});
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port,base=origin+'/api/mod-audit';
    assert.equal((await fetch(base)).status,401);
    const sessions=new WorkspaceSessions(store);
    for(const role of ['author','reviewer']){
        const {secret}=sessions.login(sessions.invite({role,name:role}).token);
        const headers={origin,cookie:'forge_login='+secret,'content-type':'application/json'};
        assert.equal((await fetch(base+'/scan',{headers,method:'POST',body:'{}'})).status,role==='author'?201:400);
        const report=await fetch(base+'?limit=1',{headers}).then(r=>r.json());
        assert.equal(report.rows.length,1);
        const full=await fetch(base+'.json?limit=1',{headers}).then(r=>r.json());
        assert.equal(full.rows.length,audit.query().total);
        assert.match(await fetch(base+'.csv',{headers}).then(r=>r.text()),/first\/recipes/);
    }
});
test('one broken manifest is reported without hiding unrelated packs',t=>{
    const {audit,save}=setup(t);
    save('damaged/content-pack.json',{id:'bad'});
    audit.scan('tester');
    assert.equal(audit.query({kind:'recipes'}).total,2);
    assert.equal(audit.query({pack:'invalid/damaged',flag:'issues'}).total,1);
});

test('audit validates Loom Fabric manifest rewrites and the embedded mod payload',t=>{
    const {audit,save,repoRoot}=setup(t);
    const path='META-INF/jars/kit-platform-0.1.0.jar';
    const extra='META-INF/jars/unknown.jar';
    const source={schemaVersion:1,id:'first',version:'1.0.0',depends:{forge_kit:'0.1.0',minecraft:'1.20.4'}};
    const packaged={depends:{minecraft:'1.20.4',forge_kit:'0.1.0'},id:'first',version:'1.0.0',
        schemaVersion:1,jars:[{file:path}]};
    const child={id:'forge_kit',version:'0.1.0'};
    save('first/content-pack.json',{id:'first',schema:1,kind:'mod',name:'first',namespaces:['first'],
        resources:'res',sources:'source',requests:'requests',artifact:'first.jar',embeddedMods:{[path]:'forge_kit'}});
    save('first/res/fabric.mod.json',source);

    function scan(outer, embedded) {
        execFileSync(uvCommand,[...uvPython,'-c',`import sys, zipfile, io, json
with zipfile.ZipFile(sys.argv[1], 'w') as output:
    output.writestr('fabric.mod.json', sys.argv[2])
    for path, metadata in json.loads(sys.argv[3]).items():
        child=io.BytesIO()
        with zipfile.ZipFile(child, 'w') as nested:
            nested.writestr('fabric.mod.json', json.dumps(metadata))
        output.writestr(path, child.getvalue())
`,join(repoRoot,'packs/first/first.jar'),JSON.stringify(outer),JSON.stringify(embedded)]);
        audit.scan('tester');
        return audit.query({pack:'first'}).rows;
    }
    const fabric=rows=>rows.find(row=>row.target==='fabric.mod.json');
    const matched=scan(packaged,{[path]:child});
    assert.equal(fabric(matched).artifact,'matched');
    assert.deepEqual(fabric(matched).issues,[]);
    assert.deepEqual(matched.find(row=>row.target==='first.jar').issues,[]);
    const problems=[
        [scan({...packaged,version:'2.0.0'},{[path]:child}),/manifest fields differ/],
        [scan(packaged,{[path]:{...child,id:'other',version:'0.2.0'}}),/mod id differs.*version does not match/],
        [scan(packaged,{}),/Missing embedded mod/],
        [scan({...packaged,jars:[]},{[path]:child}),/jars do not match embeddedMods/],
    ];
    for(const [rows,issue] of problems){
        assert.equal(fabric(rows).artifact,'different');
        assert.match(fabric(rows).issues.join(' '),issue);
    }
    const undeclared=scan(packaged,{[path]:child,[extra]:child});
    assert.deepEqual(undeclared.find(row=>row.target==='first.jar').issues,['Undeclared embedded mod '+extra]);
});
