// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ClipReviews} from '../scripts/workspace/clip-reviews.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {sha256} from '../scripts/asset-files.mjs';

function setup(t){
    const store=new WorkspaceStore({path:':memory:',repoRoot:process.cwd()});
    t.after(()=>store.close());
    const actor={sourceSha256:sha256('v1')};
    const times=Array.from({length:8},(_,i)=>i/8);
    const state={sheets:['blockbench','minosoft'].map(backend=>({
        backend,sourceSha256:actor.sourceSha256,turnaround:{yaws:times},
        clips:[{name:'walk',times,length:1,sheet:'walk.png',sha256:sha256(backend)}]
    }))};
    const service=new ClipReviews(store,{lookup:()=>({actor}),list:()=>state,image:v=>Buffer.from(v.backend)});
    const current=()=>service.actor('demo','test').clips[0];
    const input=()=>({pack:'demo',id:'test',name:'walk',index:3,note:'',decision:'Pass clip',
        head:current().head,fingerprint:current().fingerprint});
    const record=values=>service.record(values,{name:'Tester',role:'reviewer',id:'test'});
    return {service,state,current,input,record,actor};
}
test('a finding survives deferral and requires changed content and explicit confirmation',t=>{
    const {service,state,current,input,record,actor}=setup(t);
    const old=input();
    assert.throws(()=>record({...old,decision:'Needs work'}),/Describe/);
    const note=record({...old,decision:'Needs work',note:'staff intersects robe'});
    assert.equal(note.views[0].times[note.index],0.375);
    assert.throws(()=>record(old),/changed/);
    assert.throws(()=>record(input()),/requires/);
    record({...input(),decision:'Defer'});
    assert.equal(current().open,note.event);
    const stale=input();
    actor.sourceSha256=sha256('v2');
    state.sheets.forEach(s=>s.sourceSha256=actor.sourceSha256);
    assert.throws(()=>record(stale),/changed/);
    assert.equal(current().status,'Recheck');
    assert.throws(()=>record(input()),/Confirm/);
    record({...input(),resolve:note.event});
    assert.equal(current().status,'Pass clip');
    assert.equal(service.history('demo','test').length,3);
    assert.equal(service.proof(note.views[0].sha256).toString(),'blockbench');
});
test('only paired motion can pass and failed verification rolls back',t=>{
    const {service,state,current,input,record}=setup(t);
    assert.throws(()=>record({...input(),index:8}),/pose/);
    state.job={state:'running'};
    assert.throws(()=>record(input()),/requires/);
    state.job=null;
    const native=state.sheets.pop();
    assert.throws(()=>record(input()),/requires/);
    state.sheets.push(native);
    native.clips[0].times=native.clips[0].times.map(t=>t*8/7);
    assert.equal(current().paired,false);
    assert.throws(()=>record(input()),/requires/);
    native.clips[0].times=state.sheets[0].clips[0].times.map(t=>t+0.0000001);
    assert.equal(current().paired,true);
    service.characters.image=v=>{if(v.backend==='minosoft')throw Error('Invalid sheet');return Buffer.from(v.backend);};
    assert.throws(()=>record(input()),/Invalid sheet/);
    assert.equal(service.history('demo','test').length,0);
    assert.throws(()=>service.proof(sha256('blockbench')),/Unknown/);
});

import {readFileSync} from 'node:fs';
import {sampleTimes} from '../scripts/workspace/character-sheets.mjs';
import {CharacterDrafts} from '../scripts/workspace/character-drafts.mjs';
import {WorkspaceSessions} from '../scripts/workspace/sessions.mjs';

test('paired one-shot samples agree with the client without dropping standalone endpoints',()=>{
    const action={loop:'once',length:1.6};
    assert.deepEqual(sampleTimes(action,true),Array.from({length:8},(_,i)=>1.6*i/8));
    assert.equal(sampleTimes(action,false).at(-1),1.6);
    assert.deepEqual(sampleTimes({...action,loop:'loop'},false),sampleTimes(action,true));
});
test('drafts validate before saving and keep exact revision bytes separate from the pack',t=>{
    const {service}=setup(t),drafts=new CharacterDrafts(service.store);
    const author={name:'A',role:'author'},source=readFileSync('packs/lantern-road/source/entities/wizard/model.bbmodel');
    const input={encoded:source.toString('base64'),id:'study',front:180};
    assert.throws(()=>drafts.importSource(input,{role:'reviewer'}),/Author/);
    assert.throws(()=>drafts.importSource({...input,id:'../bad'},author),/ID/);
    const preview=drafts.importSource(input,author);
    assert.equal(preview.hash,sha256(source));
    assert.deepEqual(drafts.ids(),[]);
    const commit={...input,expected:0,commit:preview.hash};
    const saved=drafts.importSource(commit,author);
    assert.throws(()=>drafts.importSource(commit,author),/updated/);
    const edited=Buffer.concat([source,Buffer.from(' ')]);
    drafts.importSource({...input,expected:saved.revision,encoded:edited.toString('base64'),commit:sha256(edited)},author);
    assert.deepEqual(drafts.read('study',saved.revision).source,source);
    assert.deepEqual(drafts.read('study').source,edited);
    assert.equal(drafts.history('study').length,2);
});
test('assignments stay bound across renewal and stale edits cannot clear them',t=>{
    const {service,input,current}=setup(t);
    const sessions=new WorkspaceSessions(service.store,null);
    const author=sessions.invite({role:'author',name:'A'});
    const member=sessions.invite({role:'reviewer',name:'R'});
    const ticket={...input(),assignee:member.id,previous:null,question:'Clip through robe?'};
    assert.throws(()=>service.assign(ticket,member),/Author/);
    service.assign(ticket,author);
    assert.throws(()=>service.assign({...ticket,assignee:null},author),/changed/);
    const renewed=sessions.renew(member.id);
    assert.throws(()=>sessions.login(member.token),/expired/);
    const {person}=sessions.login(renewed.token);
    assert.equal(current().assignment.assignee,person.id);
    assert.throws(()=>service.record(input(),person),/Assignment changed/);
    service.record({...input(),assignment:current().assignment.event,decision:'Defer'},person);
    const receipt=service.record({...input(),assignment:current().assignment.event},person);
    assert.equal(receipt.assignment.question,ticket.question);
    assert.equal(current().assignment,null);
    sessions.revokePerson(person.id);
    assert.throws(()=>sessions.renew(person.id),/revoked/);
});

test('key pose decisions archive the exact sheet and enforce its own frame count',t=>{
    const {state,input,record,service}=setup(t);
    for(const sheet of state.sheets){
        sheet.clips[0].keys={sheet:'keys.png',times:[0,.42,1],sha256:sha256(sheet.backend)};
    }
    const entry={...input(),index:2,track:'keys'};
    assert.throws(()=>record({...entry,index:3}),/Invalid pose/);
    const proof=record(entry);
    assert.equal(proof.track,'keys');
    assert.equal(proof.views[0].sheet,'keys.png');
    assert.equal(proof.views[0].times[proof.index],1);
    assert.equal(service.proof(proof.views[1].sha256).toString(),'minosoft');
});
