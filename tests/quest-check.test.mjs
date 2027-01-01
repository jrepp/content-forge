// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {checkBook,itemResolver,plain} from '../scripts/quest-check.mjs';

const stack=(id,damage=0,tag)=>({'id:8':id,'Count:3':1,'Damage:2':damage,...(tag&&{'tag:10':tag})});
const numbered=values=>Object.fromEntries(values.map((v,i)=>[i+':10',v]));

function quest(id,{needs=[],asks,gives=[],logic='AND',tasks}={}){
    const parts=tasks??(asks?[asks]:[]);
    return {
        'questID:3':id,'preRequisites:11':needs,
        'properties:10':{'betterquesting:10':{'name:8':'Quest '+id,'questlogic:8':logic,'tasklogic:8':'AND'}},
        'tasks:9':numbered(parts.map(items=>({'taskID:8':'bq_standard:retrieval','requiredItems:9':numbered(items)}))),
        'rewards:9':numbered([{'rewardID:8':'bq_standard:item','rewards:9':numbered(gives)}]),
    };
}

function book(...quests){
    return {
        'questDatabase:9':numbered(quests),
        'questLines:9':numbered([{'order:3':0,'properties:10':{'betterquesting:10':{'name:8':'First'}},
            'quests:9':numbered(quests.map(q=>({'id:3':q['questID:3']})))}]),
    };
}

const registry={items:{'new:gear':1,'new:rod':2,'new:crate':3}};
const mappings={items:[{from:'old:part',damage:1,to:'new:gear'},{from:'old:rod',to:'new:rod'},{from:'old:gone',to:'new:nowhere'}]};
const row=(report,id)=>report.quests.find(q=>q.id===id);

test('saved keys lose their type and lists keep their order',()=>{
    const many=Object.fromEntries(Array.from({length:12},(_,i)=>[i+':3',i]).reverse());
    assert.deepEqual(plain({'a:9':many,'b:10':{'c:8':'x:y'}}),{a:[0,1,2,3,4,5,6,7,8,9,10,11],b:{c:'x:y'}});
});

test('items resolve by number, then by name',()=>{
    const resolve=itemResolver(mappings,registry);
    for(const [name,item,kind,id] of [
        ['number',{id:'old:part',Damage:1},'item','new:gear'],
        ['other number',{id:'old:part',Damage:2},'missing'],
        ['any number',{id:'old:part',Damage:32767},'item','new:gear'],
        ['worn',{id:'OLD:Rod',Damage:77},'item','new:rod'],
        ['mapped to nothing',{id:'old:gone'},'missing'],
        ['unchanged name',{id:'new:crate'},'item','new:crate'],
        ['vanilla',{id:'dye',Damage:4},'vanilla','minecraft:dye'],
        ['loot chest',{id:'bq_standard:loot_chest',Damage:101},'quest','bq_standard:loot_chest'],
        ['placeholder',{id:'betterquesting:placeholder',tag:{orig_id:'old:part',orig_meta:1}},'item','new:gear'],
        ['empty placeholder',{id:'betterquesting:placeholder'},'missing'],
    ]){
        const found=resolve(item);
        assert.equal(found.kind,kind,name);
        if(id)assert.equal(found.id,id,name);
    }
});

test('a reward of an earlier quest can be handed in',()=>{
    const report=checkBook(book(
        quest(1,{asks:[stack('minecraft:dirt')],gives:[stack('old:part',1)]}),
        quest(2,{needs:[1],asks:[stack('old:part',1)]}),
        quest(3,{asks:[stack('old:rod')]}),
        quest(4,{needs:[3]}),
    ),{registry,mappings});
    assert.deepEqual(report.quests.map(q=>q.canFinish),[true,true,false,false]);
    assert.match(row(report,3).problems[0],/no known recipe or reward/);
    assert.deepEqual(row(report,4).waitsFor,[3]);
    assert.deepEqual(report.mods,[{mod:'old',missing:0,unobtainable:1,unlocks:2}]);
});

test('a quest cannot be finished with its own reward',()=>{
    const report=checkBook(book(quest(1,{asks:[stack('old:rod')],gives:[stack('old:rod')]})),{registry,mappings});
    assert.equal(report.summary.canFinish,0);
});

test('rewards open recipes',t=>{
    const resources=mkdtempSync(join(tmpdir(),'quest-check-'));
    t.after(()=>rmSync(resources,{recursive:true}));
    mkdirSync(join(resources,'data/new/recipes'),{recursive:true});
    writeFileSync(join(resources,'data/new/recipes/crate.json'),JSON.stringify({
        ingredients:[{item:'new:gear'},{item:'minecraft:stick'}],result:{item:'new:crate'},
    }));
    const quests=[quest(1,{gives:[stack('old:part',1)]}),quest(2,{asks:[stack('new:crate')]})];
    assert.equal(checkBook(book(...quests),{registry,mappings,mods:[{id:'new',resources}]}).summary.canFinish,2);
    assert.equal(checkBook(book(quests[1]),{registry,mappings,mods:[{id:'new',resources}]}).summary.canFinish,0);
});

test('machines make items once the machine can be had',t=>{
    const resources=mkdtempSync(join(tmpdir(),'quest-check-'));
    t.after(()=>rmSync(resources,{recursive:true}));
    writeFileSync(join(resources,'new-machines.json'),JSON.stringify({
        recipes:[{machine:'crate',input:'minecraft:dirt',infusion:'new:gear',result:'new:rod',count:1}],
    }));
    const asks=quest(9,{asks:[stack('old:rod')]}),gear=quest(1,{gives:[stack('old:part',1)]}),crate=quest(2,{gives:[stack('new:crate')]});
    const finished=(...quests)=>checkBook(book(...quests,asks),{registry,mappings,mods:[{id:'new',resources}]}).quests.at(-1).canFinish;
    assert.deepEqual([finished(gear,crate),finished(gear),finished(crate)],[true,false,false]);
});

test('loot chests give what the loot file holds',()=>{
    const quests=book(quest(1,{gives:[stack('bq_standard:loot_chest',101)]}),quest(2,{asks:[stack('old:rod')]}));
    const loot={'groups:9':numbered([{'name:8':'Common','rewards:9':numbered([{'weight:3':1,'items:9':numbered([stack('old:rod'),stack('old:lost')])}])}])};
    const report=checkBook(quests,{registry,mappings,loot});
    assert.equal(report.summary.canFinish,2);
    assert.deepEqual([report.summary.lootItems,report.summary.lootMissing],[2,1]);
});

test('missing rewards are told apart from unfinishable quests',()=>{
    const report=checkBook(book(quest(1,{gives:[stack('old:lost')]})),{registry,mappings});
    assert.deepEqual([row(report,1).canFinish,row(report,1).canClaim],[true,false]);
    assert.deepEqual(report.errors,[]);
});

test('quest logic decides how many requirements are needed',()=>{
    const blocked=quest(1,{asks:[stack('old:lost')]}),open=quest(2);
    for(const [logic,expected] of [['AND',false],['OR',true],['XOR',true],['NOR',false],['NAND',true]]){
        assert.equal(row(checkBook(book(blocked,open,quest(3,{needs:[1,2],logic})),{registry}),3).canFinish,expected,logic);
    }
});

test('circles, missing quests and double IDs are errors',()=>{
    const report=checkBook(book(quest(1,{needs:[2]}),quest(2,{needs:[3]}),quest(3,{needs:[1]}),quest(4,{needs:[4]}),
        quest(5,{needs:[1,9]}),quest(6,{needs:[5]})),{registry});
    assert.deepEqual(report.errors,['Quests require each other: 1, 2, 3','Quests require each other: 4','Quest 5 requires quest 9, which does not exist']);
    assert.deepEqual(report.quests.map(q=>q.inCircle),[true,true,true,true,false,false]);
    assert.match(checkBook(book(quest(1),quest(1)),{registry}).errors[0],/same ID/);
});

test('icon gaps preserve metadata and repeats without affecting task or reward availability',()=>{
    const quests=[1,2,3,4,5].map(id=>quest(id,{asks:[stack('minecraft:stone')]}));
    const before=checkBook(book(...quests),{registry,mappings});
    for(const [i,damage] of [1,2,3,2].entries()){
        quests[i]['properties:10']['betterquesting:10']['icon:10']=stack('old:part',damage);
    }
    quests[3]['properties:10']['betterquesting:10']['icon:10']['tag:10']={'type:8':'private-variant'};
    const report=checkBook(book(...quests),{registry,mappings});
    assert.equal(JSON.stringify(report).includes('private-variant'),false);
    assert.deepEqual([report.summary.iconReferences,report.summary.iconMissing],[4,3]);
    assert.deepEqual(report.iconGaps,[{mod:'old',references:3,items:[
        {source:'old:part@2',count:2,tagVariants:2},{source:'old:part@3',count:1,tagVariants:1}
    ]}]);
    assert.equal(row(report,1).icon.id,'new:gear');
    assert.equal(row(report,5).icon,null);
    assert.deepEqual(report.mods,before.mods);
    assert.deepEqual(report.quests.map(({icon,...q})=>q),before.quests.map(({icon,...q})=>q));
});
