// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {smeltery} from '../scripts/acceptance/smeltery.mjs';

test('smeltery acceptance stages and checks the live foundry and block entity state',async()=>{
    const calls=[];
    const run=async commands=>{
        assert.ok(Array.isArray(commands));
        assert.ok(commands.length>0&&commands.length<=16);
        calls.push(...commands);
        return commands.map(command=>({command,response:'Test passed'}));
    };
    await smeltery(run);
    assert.ok(calls.includes('forceload add 64 0'));
    assert.ok(calls.includes('place template forge_smeltery:foundry_kiln 64 89 0'));
    assert.ok(calls.includes('execute if block 69 90 4 forge_smeltery:smeltery_controller[facing=north]'));
    assert.ok(calls.includes('data merge block 68 90 4 {Lava:1000}'));
    assert.ok(calls.includes('data merge block 69 90 4 {Metal:"iron",Molten:288}'));
    assert.ok(calls.includes('execute if block 68 90 4 forge_smeltery:seared_fuel_tank{Lava:1000}'));
    assert.ok(calls.includes('execute if block 69 90 4 forge_smeltery:smeltery_controller{Metal:"iron",Molten:288}'));
    assert.ok(calls.every(command=>!/(?:^|\s)(?:64|79|0|15)\s+(?:101|102)\b/.test(command)));
});

test('smeltery acceptance fails when the formed structure check fails',async()=>{
    let first=true;
    const run=async commands=>commands.map(command=>({command,response:
        command.startsWith('execute if block')&&first?'Test failed':'Test passed'}));
    await assert.rejects(smeltery(run),/Staged foundry failed a bounded multiblock block check/);
});
