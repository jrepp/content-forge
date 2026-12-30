// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {repoRoot} from '../scripts/config.mjs';
import {loadStackTargets} from '../scripts/stack-targets.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {WorkspaceSessions} from '../scripts/workspace/sessions.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';
import {multiModOverview,buildDirectiveBrief} from '../scripts/workspace/multi-mod.mjs';
import {sendRconCommands,discoverMinecraftInstances} from '../scripts/workspace/runtimes.mjs';

test('stack-targets manifest loads E2 1.79 parity graph, merges local overrides, and rejects cycles',t=>{
    const loaded=loadStackTargets({repoRoot});
    const e2=loaded.stacks.find(s=>s.id==='enigmatica_2_179');
    assert.ok(e2);
    assert.ok(e2.counts.total>=8);
    const coreSlot=e2.entries.find(e=>e.id==='core_vanilla_replacement');
    assert.ok(coreSlot.packages.includes('core'));
    assert.ok(coreSlot.dependents.includes('worldgen_surface_encounters'));

    const root=mkdtempSync(join(tmpdir(),'forge-stack-targets-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    mkdirSync(join(root,'.forge-workspace'),{recursive:true});
    writeFileSync(join(root,'stack-targets.json'),JSON.stringify({
        schema:1,
        stacks:[{
            id:'custom_stack',name:'Custom Stack',baseline:'Base',consumer:'Minosoft',bundle:'forge',
            entries:[
                {id:'slot_a',legacyMod:'Mod A',domain:'core',status:'planned',packages:['core'],dependsOn:[]},
                {id:'slot_b',legacyMod:'Mod B',domain:'tech',status:'unmapped',packages:[],dependsOn:['slot_a']}
            ]
        }]
    }));
    writeFileSync(join(root,'.forge-workspace/stack-targets.local.json'),JSON.stringify({
        schema:1,
        stacks:[{
            id:'custom_stack',name:'Custom Stack',baseline:'Base',consumer:'Minosoft',
            entries:[
                {id:'slot_b',legacyMod:'Mod B Replaced',domain:'tech',status:'in-progress',packages:['veilstone'],dependsOn:['slot_a']}
            ]
        }]
    }));
    const merged=loadStackTargets({repoRoot:root});
    assert.equal(merged.stacks[0].entries.find(e=>e.id==='slot_b').status,'in-progress');
    assert.deepEqual(merged.stacks[0].entries.find(e=>e.id==='slot_a').dependents,['slot_b']);

    writeFileSync(join(root,'.forge-workspace/stack-targets.local.json'),JSON.stringify({
        schema:1,
        stacks:[{
            id:'custom_stack',name:'Cycle',baseline:'Base',consumer:'Minosoft',
            entries:[
                {id:'slot_a',legacyMod:'Mod A',domain:'core',status:'planned',packages:[],dependsOn:['slot_b']},
                {id:'slot_b',legacyMod:'Mod B',domain:'tech',status:'planned',packages:[],dependsOn:['slot_a']}
            ]
        }]
    }));
    assert.throws(()=>loadStackTargets({repoRoot:root}),/Circular stack target dependency/);
});

test('agent directives enforce optimistic versions, immutable event history, and task-only authority',t=>{
    const store=new WorkspaceStore({repoRoot,path:':memory:'});
    t.after(()=>store.close());

    assert.throws(()=>store.createDirective({
        pack:'core',scope:'asset',target:'../secret.png',agentRole:'generation',priority:'high',finding:'visual-defect',note:'bad'
    },'Author'),/Invalid directive target/);

    assert.throws(()=>store.createDirective({
        pack:'core',scope:'asset',target:'assets/minecraft/textures/block/stone.png',
        agentRole:'generation',priority:'high',finding:'visual-defect',note:'bad url',returnUrl:'https://evil.example/'
    },'Author'),/Invalid workspace returnUrl/);

    const created=store.createDirective({
        pack:'seven_kettles',
        scope:'asset',
        target:'assets/seven_kettles/textures/entity/glass_widow.png',
        agentRole:'generation',
        priority:'high',
        finding:'visual-defect',
        note:'Sharpen veil hem contrast for dark swamp lighting.',
        returnUrl:'/assets#pack=seven_kettles&kind=textures'
    },'Multi-mod author');
    assert.equal(created.version,1);
    assert.equal(created.status,'open');
    assert.equal(created.authority,'task-orchestration-only');

    const claimed=store.updateDirective({id:created.id,version:1,status:'claimed'},'gen-agent-1');
    assert.equal(claimed.version,2);
    assert.equal(claimed.assignee,'gen-agent-1');

    assert.throws(()=>store.updateDirective({id:created.id,version:1,status:'dismissed'},'gen-agent-1'),/version mismatch/);
    assert.throws(()=>store.updateDirective({id:created.id,version:2,status:'candidate-ready'},'gen-agent-1'),/Provide a resolutionNote/);

    const ready=store.updateDirective({
        id:created.id,version:2,status:'candidate-ready',
        resolutionNote:'Updated texture recipe and verified UV hem alpha.'
    },'gen-agent-1');
    assert.equal(ready.version,3);
    assert.equal(ready.status,'candidate-ready');

    const history=store.directiveHistory(created.id);
    assert.equal(history.length,3);
    assert.throws(()=>store.db.prepare("DELETE FROM agent_directive_events WHERE directive_id = ?").run(created.id),/immutable/);

    const brief=buildDirectiveBrief(store,{repoRoot},{pack:'seven_kettles'});
    assert.equal(brief.total,1);
    assert.equal(brief.tasks[0].packMeta.name,'Seven Kettles');
    assert.ok(brief.tasks[0].verificationCommands.some(c=>c.includes('--pack seven_kettles')));
});

test('multi-mod overview and HTTP routes expose packages, worldgen rules, and authenticated directives',async t=>{
    const store=new WorkspaceStore({repoRoot,path:':memory:'});
    const overview=multiModOverview({repoRoot},{store});
    assert.ok(overview.packages.some(p=>p.id==='core'&&p.origin==='authored'));
    assert.ok(overview.packages.some(p=>p.id==='seven_kettles'&&p.openRequests>=24));
    assert.ok(overview.packages.some(p=>p.id==='geckolib'&&p.origin==='external'));
    const byId=new Map(overview.packages.map(p=>[p.id,p]));
    for(const pkg of overview.packages){
        for(const id of pkg.upstream){
            if(byId.has(id))assert.ok(byId.get(id).downstream.includes(pkg.id));
        }
        assert.equal(new Set(pkg.downstream).size,pkg.downstream.length);
    }
    assert.ok(overview.worldgen.rules.length>=2);

    const server=createWorkspaceServer(store,{authenticated:true});
    const sessions=new WorkspaceSessions(store,null);
    const {secret}=sessions.login(sessions.invite({name:'Stack Lead',role:'author'}).token);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(async()=>{server.close();await server.shutdown();store.close();});

    const origin=`http://127.0.0.1:${server.address().port}`;
    const headers={cookie:`forge_login=${secret}`};
    assert.equal((await fetch(origin+'/api/multi-mod')).status,401);
    assert.equal((await fetch(origin+'/stack-studio.js')).status,200);
    assert.equal((await fetch(origin+'/stack-studio.css')).status,200);

    const mmRes=await fetch(origin+'/api/multi-mod',{headers});
    assert.equal(mmRes.status,200);
    const mm=await mmRes.json();
    assert.equal(mm.stacks[0].id,'enigmatica_2_179');

    const postRes=await fetch(origin+'/api/directives',{
        method:'POST',
        headers:{...headers,origin,'content-type':'application/json'},
        body:JSON.stringify({
            pack:'lantern_road',scope:'worldgen',
            target:'data/lantern_road/worldgen/structure_set/lantern_road.json',
            agentRole:'worldgen',priority:'high',finding:'worldgen-balance',
            note:'Check spacing against Seven Kettles swamp huts in shared biomes.'
        })
    });
    assert.equal(postRes.status,201);
    const directive=await postRes.json();

    const briefRes=await fetch(origin+'/api/directives.json?role=worldgen',{headers});
    assert.equal(briefRes.status,200);
    const brief=await briefRes.json();
    assert.equal(brief.total,1);
    assert.equal(brief.tasks[0].id,directive.id);

    const updRes=await fetch(origin+'/api/directives/update',{
        method:'POST',
        headers:{...headers,origin,'content-type':'application/json'},
        body:JSON.stringify({id:directive.id,version:1,status:'claimed'})
    });
    assert.equal(updRes.status,200);
    assert.equal((await updRes.json()).status,'claimed');

    assert.equal((await fetch(origin+'/api/runtimes')).status,401);
    const rtRes=await fetch(origin+'/api/runtimes',{headers});
    assert.equal(rtRes.status,200);
    const rt=await rtRes.json();
    assert.equal(rt.schema,1);
    assert.equal(rt.support.workspace.running,true);
    assert.ok(!JSON.stringify(rt).includes('rcon.password'));

    const reviewerLogin=sessions.login(sessions.invite({name:'Reviewer Only',role:'reviewer'}).token);
    const reviewerHeaders={cookie:`forge_login=${reviewerLogin.secret}`,origin,'content-type':'application/json'};
    const forbiddenCtrl=await fetch(origin+'/api/runtimes/control',{
        method:'POST',headers:reviewerHeaders,body:JSON.stringify({kind:'review-server',action:'stop'})
    });
    assert.equal(forbiddenCtrl.status,403);
    const forbiddenRcon=await fetch(origin+'/api/runtimes/rcon',{
        method:'POST',headers:reviewerHeaders,body:JSON.stringify({id:'work:test',command:'list'})
    });
    assert.equal(forbiddenRcon.status,403);
});

test('loopback RCON client authenticates, executes sequential commands, and rejects bad passwords',async t=>{
    const received=[];
    const writeFrame=(socket,id,kind,body)=>{
        const b=Buffer.from(body,'utf8');
        const len=4+4+b.length+2;
        const pkt=Buffer.alloc(4+len);
        pkt.writeInt32LE(len,0);
        pkt.writeInt32LE(id,4);
        pkt.writeInt32LE(kind,8);
        b.copy(pkt,12);
        socket.write(pkt);
    };
    const mockRcon=net.createServer(socket=>{
        let buf=Buffer.alloc(0);
        socket.on('data',chunk=>{
            buf=Buffer.concat([buf,chunk]);
            while(buf.length>=4){
                const size=buf.readInt32LE(0);
                if(buf.length<4+size)break;
                const frame=buf.subarray(4,4+size);
                buf=buf.subarray(4+size);
                const id=frame.readInt32LE(0);
                const kind=frame.readInt32LE(4);
                const body=frame.subarray(8,size-2).toString('utf8');
                if(kind===3){
                    writeFrame(socket,body==='secret-pass'?id:-1,2,'');
                }else if(kind===2){
                    received.push(body);
                    writeFrame(socket,id,0,`ok:${body}`);
                }
            }
        });
    });
    await new Promise(resolve=>mockRcon.listen(0,'127.0.0.1',resolve));
    t.after(()=>new Promise(resolve=>mockRcon.close(resolve)));
    const port=mockRcon.address().port;

    await assert.rejects(
        sendRconCommands({port,password:'wrong',commands:['list']}),
        /RCON authentication failed/
    );
    const replies=await sendRconCommands({port,password:'secret-pass',commands:['save-all flush','stop']});
    assert.deepEqual(received,['save-all flush','stop']);
    assert.deepEqual(replies,[
        {command:'save-all flush',response:'ok:save-all flush'},
        {command:'stop',response:'ok:stop'}
    ]);

    const tempRoot=mkdtempSync(join(tmpdir(),'forge-rt-discover-'));
    t.after(()=>rmSync(tempRoot,{recursive:true,force:true}));
    mkdirSync(join(tempRoot,'work/test-dojo/server'),{recursive:true});
    writeFileSync(join(tempRoot,'work/test-dojo/server/server.properties'),
        'server-port=25999\nenable-rcon=true\nrcon.port=25998\nrcon.password=topsecret\nlevel-name=dojo\n');
    writeFileSync(join(tempRoot,'work/test-dojo/server/fabric-server.jar'),'stub');
    const found=discoverMinecraftInstances({repoRoot:tempRoot});
    const inst=found.find(x=>x.id==='work:test-dojo');
    assert.ok(inst);
    assert.equal(inst.serverPort,25999);
    assert.equal(inst.rconPort,25998);
    assert.equal(inst.canStartServer,true);
});
