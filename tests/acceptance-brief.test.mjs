// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {agentBrief} from '../scripts/acceptance/brief.mjs';

const groups=new Map([
    ['forge_machinery',Array.from({length:25},(_,i)=>({id:`forge_machinery:block_${i}`,count:i+1,art:i===0?'Source':'Review'}))],
    ['forge_utilities',[{id:'forge_utilities:conveyor',count:7,art:'Server match'}]],
    ['forge_logistics',[{id:'forge_logistics:duct',count:3,art:'Module'}]],
    ['forge_smeltery',[{id:'forge_smeltery:brick',count:2,art:'Adapter'}]]
]);
const lab={groups,coverage:{digest:'fixture',summary:()=>({mods:[...groups.keys()].map(id=>({
    id,passed:1,failed:id==='forge_machinery'?1:0,untested:0,firstFailedPage:id==='forge_machinery'?2:null
}))})}};

test('brief shards are deterministic, disjoint, and carry workload and placement counts',()=>{
    const briefs=[1,2].map(part=>agentBrief(lab,{parts:2,part}));
    assert.deepEqual(briefs[0],agentBrief(lab,{parts:2,part:1}));
    for(const brief of briefs)assert.deepEqual(brief.visualGameplayFollowup.mods,brief.shard.namespaces);
    const a=briefs[0].shard.namespaces,b=briefs[1].shard.namespaces;
    assert.equal(new Set([...a,...b]).size,groups.size);
    assert.ok(a.every(m=>!b.includes(m)));
    assert.equal(briefs.reduce((n,x)=>n+x.shard.counts.placements,0),337);
    assert.equal(briefs.reduce((n,x)=>n+x.shard.counts.blocks,0),28);
    assert.ok(Math.abs(briefs[0].shard.workloadPages-briefs[1].shard.workloadPages)<=1);
});

test('brief reports focused test commands, provenance, stations, followup, and evidence limits',()=>{
    const brief=agentBrief(lab,{mods:['forge_machinery','forge_utilities'],parts:1});
    assert.deepEqual(brief.visualGameplayFollowup.mods,['forge_machinery','forge_utilities']);
    assert.equal(brief.commands[0].next,'node scripts/mod-lab.mjs test forge_machinery 2');
    assert.equal(brief.commands[1].next,'node scripts/mod-lab.mjs preview forge_utilities 0');
    assert.ok(brief.sourceArt.byBlock.Source>0);
    assert.ok(brief.functionalStations.available.some(x=>x.id==='conveyor'));
    assert.ok(brief.functionalStations.available.some(x=>x.id==='crusher'));
    assert.ok(brief.evidenceCaveats.some(x=>x.includes('release approval')));
    assert.doesNotMatch(JSON.stringify(brief),/\/Users\/|E2_PRIVATE|acceptance-coverage\.json/);
});

test('brief validates part bounds and selected namespaces',()=>{
    assert.throws(()=>agentBrief(lab,{parts:0}),/part must be/);
    assert.throws(()=>agentBrief(lab,{parts:2,part:3}),/part must be/);
    assert.throws(()=>agentBrief(lab,{mods:['missing']}),/Unknown mod/);
});
