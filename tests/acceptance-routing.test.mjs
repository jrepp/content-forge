// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {routing} from '../scripts/acceptance/routing.mjs';

test('routing probe uses bounded RCON batches and checks delivery, exact counts, and redstone pause/resume',async()=>{
    const batches=[];
    const replies=await routing(async commands=>{
        batches.push([...commands]);
        assert.ok(commands.length<=16);
        return commands.map(command=>({command,response:command==='list'?'There are 0 of a max of 20 players online':'Test passed'}));
    });
    assert.ok(replies.length>0);
    assert.equal(batches.flat().filter(c=>c.startsWith('item replace block 51 90 8')&&c.endsWith('minecraft:stone 64')).length,26);
    assert.ok(batches.flat().includes('forceload add 48 0'));
    assert.ok(batches.flat().includes('setblock 50 91 8 forge_logistics:me_controller'));
    assert.ok(batches.flat().includes('fill 51 91 8 53 91 8 forge_logistics:fluix_glass_cable'));
    assert.ok(batches.flat().includes('setblock 49 91 8 minecraft:redstone_block'));
    assert.ok(batches.flat().includes('setblock 49 91 8 minecraft:air'));
    assert.ok(batches.flat().indexOf('item replace block 51 90 8 container.0 with minecraft:iron_ingot 62')<
        batches.flat().indexOf('setblock 50 91 8 forge_logistics:me_controller'));
    assert.ok(replies.some(({command})=>command.includes('Count:64b')));
    assert.ok(replies.some(({command})=>command.includes('Count:3b')));
    for(const {command} of replies){
        if(!command.startsWith('fill '))continue;
        const coords=command.split(' ').slice(1,7).map(Number);
        for(const i of [0,3]){
            assert.ok(coords[i]>=48&&coords[i]<=63);
            assert.ok(coords[i+1]>=89&&coords[i+1]<=100);
            assert.ok(coords[i+2]>=0&&coords[i+2]<=15);
        }
    }
});

test('routing probe refuses to modify a world with players online',async()=>{
    const sent=[];
    await assert.rejects(routing(async commands=>{
        sent.push(...commands);
        return commands.map(command=>({command,response:'There are 1 of a max of 20 players online'}));
    }),/without players/);
    assert.deepEqual(sent,['list']);
});
