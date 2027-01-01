// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {runRecoveryUse} from '../scripts/acceptance/recovery-use.mjs';

const entries=[
    {id:'forge_unification:recovered_alpha',source:'enderio:block_gauge@0'},
    {id:'forge_unification:recovered_beta',source:'ic2:scaffold@0',properties:{axis:'y'}}
];
function session(log,{failIdentity}={}){
    return async(_options,name,exercise)=>{
        log.name=name;
        return exercise({
            commands:async(...items)=>{
                log.commands.push(items);
                return items.map(command=>({response:command.startsWith('setblock')?'Block placed':'OK'}));
            },
            expect:async(...items)=>{
                log.expected.push(items);
                if(failIdentity&&items.some(command=>command.includes(failIdentity)))throw Error('Player gameplay check failed.');
            },
            move:async(...args)=>log.move=args,
            click:async(...pos)=>log.clicks.push(pos),
            dig:async(...args)=>log.digs.push(args)
        });
    };
}

test('selected recovery blocks are placed through the player and checked before removal',async()=>{
    const log={commands:[],expected:[],clicks:[],digs:[],reports:[]};
    const result=await runRecoveryUse(entries,{port:25565,run:async()=>[],report:r=>log.reports.push(r),
        withPlayerSession:session(log)});
    assert.deepEqual([result.passed,result.failed,result.total],[2,0,2]);
    assert.equal(log.name,'RecoveryUse');
    assert.deepEqual(log.move,[6.5,90,8.8,180,26]);
    assert.deepEqual(log.clicks,[[6,89,6],[6,89,6]]);
    assert.match(log.expected[0][0],/execute if block 6 90 6 forge_unification:recovered_alpha$/);
    assert.match(log.expected[2][0],/execute if block 6 90 6 forge_unification:recovered_beta\[axis=y\]/);
    assert.ok(log.commands.flat().some(command=>command==='item replace entity @p weapon.mainhand with forge_unification:recovered_alpha 1'));
    assert.deepEqual(log.digs,[[6,90,6,{face:3}],[6,90,6,{face:3}]]);
    assert.ok(log.commands.flat().some(command=>command==='gamemode creative @p'));
    assert.equal(log.reports.length,2);
    assert.ok(log.reports.every(row=>row.placed&&row.broken&&row.breakMethod==='player-dig'));
});

test('a failed placement identity is reported without stopping later selected blocks',async()=>{
    const log={commands:[],expected:[],clicks:[],digs:[],reports:[]};
    const result=await runRecoveryUse(entries,{port:25565,run:async()=>[],report:r=>log.reports.push(r),
        withPlayerSession:session(log,{failIdentity:'recovered_alpha'})});
    assert.deepEqual([result.passed,result.failed,result.total],[1,1,2]);
    assert.equal(result.results[0].placed,false);
    assert.equal(result.results[1].state,'passed');
});

test('invalid selected identity fails before joining the player',async()=>{
    let joined=false;
    await assert.rejects(runRecoveryUse([{id:'bad id',source:'test:x@0'}],{port:25565,run:async()=>[],
        withPlayerSession:async()=>{joined=true;}}),/Invalid recovery block identity/);
    assert.equal(joined,false);
    await assert.rejects(runRecoveryUse([],{port:25565,run:async()=>[]}),/No recovery-use entries/);
});
