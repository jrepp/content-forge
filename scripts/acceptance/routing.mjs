// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {setTimeout as sleep} from 'node:timers/promises';

const source='50 92 8';
const controller='50 91 8';
const near='51 90 8';
const far='53 90 8';
const cable='forge_logistics:fluix_glass_cable';

/** Exercise item routing in the caller's fresh, disposable flat world. */
export async function routing(run){
    const transcript=[];
    async function send(commands){
        if(commands.length>16)throw Error('Routing probe exceeded the RCON batch limit');
        const replies=await run(commands);
        transcript.push(...replies);
        return replies;
    }
    async function check(command){
        const [reply]=await send([command]);
        if(!reply?.response?.startsWith('Test passed'))
            throw Error(`Routing assertion failed: ${command} (${reply?.response??'no response'})`);
    }
    async function waitFor(command){
        for(let attempt=0;attempt<80;attempt++){
            const [reply]=await send([command]);
            if(reply?.response?.startsWith('Test passed'))return;
            await sleep(200);
        }
        throw Error(`Routing timed out: ${command}`);
    }

    const [players]=await send(['list']);
    if(!players.response.startsWith('There are 0 '))throw Error('Routing probe requires a fresh disposable world without players');
    await send(['forceload add 48 0']);
    await waitFor('execute if loaded 48 89 0');
    // Prime all other slots so the third ingot must overflow to the far barrel.
    const occupied=Array.from({length:26},(_,i)=>'item replace block '+near+' container.'+(i+1)+' with minecraft:stone 64');
    await send([
        `fill 48 89 0 63 100 15 minecraft:air`,
        `fill 48 89 0 63 89 15 minecraft:polished_deepslate`,
        `setblock ${source} minecraft:barrel[facing=south]`,
        `setblock ${near} minecraft:barrel[facing=south]`,
        `setblock ${far} minecraft:barrel[facing=south]`
    ]);
    for(let i=0;i<occupied.length;i+=10){
        await send(occupied.slice(i,i+10));
    }
    await send([
        `item replace block ${near} container.0 with minecraft:iron_ingot 62`,
        `item replace block ${source} container.0 with minecraft:iron_ingot 3`,
        `fill 51 91 8 53 91 8 ${cable}`,
        `setblock ${controller} forge_logistics:me_controller`
    ]);

    const nearFull='execute if block '+near+' minecraft:barrel{Items:[{Slot:0b,id:"minecraft:iron_ingot",Count:64b}]}';
    const farOne='execute if block '+far+' minecraft:barrel{Items:[{Slot:0b,id:"minecraft:iron_ingot",Count:1b}]}';
    const sourceEmpty='execute if block '+source+' minecraft:barrel{Items:[]}';
    await waitFor(sourceEmpty);
    await check(nearFull);
    await check(farOne);

    // A redstone signal pauses extraction; removing it resumes the same route.
    await send(['setblock 49 91 8 minecraft:redstone_block',
        'item replace block '+source+' container.0 with minecraft:iron_ingot 2']);
    await sleep(700);
    await check('execute if block '+source+' minecraft:barrel{Items:[{Slot:0b,id:"minecraft:iron_ingot",Count:2b}]}');
    await send(['setblock 49 91 8 minecraft:air']);
    await waitFor('execute if block '+source+' minecraft:barrel{Items:[]}');
    await check('execute if block '+far+' minecraft:barrel{Items:[{Slot:0b,id:"minecraft:iron_ingot",Count:3b}]}');
    await check(nearFull);
    return transcript;
}
