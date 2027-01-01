// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fluids} from '../scripts/acceptance/fluids.mjs';

test('fluid acceptance builds powered liquid and gas transfer demonstrations',async()=>{
    const calls=[];
    const rows=await fluids(async commands=>{
        assert.ok(commands.length<=16);
        calls.push(...commands);
        return commands.map(command=>({command,response:command.startsWith('execute if block')?'Test passed':'Set/marked'}));
    });
    assert.deepEqual(rows.map(row=>row.command),calls);
    assert.ok(calls.includes('forceload add 32 0 47 15'));
    assert.ok(calls.includes('setblock 35 92 3 forge_machinery:mechanical_pipe'));
    assert.ok(calls.includes('setblock 35 92 6 forge_machinery:pressurized_tube'));
    assert.ok(calls.some(command=>command.includes('37 92 3 forge_machinery:liquid_tank{Medium:"water",Volume:1000}')));
    assert.ok(calls.some(command=>command.includes('37 92 6 forge_machinery:gas_tank{Medium:"hydrogen",Volume:16000}')));
    for(const command of calls){
        for(const match of command.matchAll(/(?:setblock|if block) (-?\d+) (-?\d+) (-?\d+)/g)){
            const [x,y,z]=match.slice(1).map(Number);
            assert.ok(x>=32&&x<=47,command);
            assert.ok(y>=89&&y<=100,command);
            assert.ok(z>=0&&z<=15,command);
        }
    }
});

test('fluid acceptance fails when an expected tank transfer never arrives',async()=>{
    let observations=0;
    await assert.rejects(fluids(async commands=>{
        observations+=commands.filter(command=>command.startsWith('execute if block')).length;
        return commands.map(command=>({command,response:command.startsWith('execute if block')?'Test failed':'Set'}));
    }),/did not occur within 1\.2 seconds/);
    assert.equal(observations,12);
});
