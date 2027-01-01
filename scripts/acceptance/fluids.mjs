// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {setTimeout as sleep} from 'node:timers/promises';

const NS='forge_machinery:';
const tank=(gas,kind='',amount=0)=>NS+(gas?'gas_tank':'liquid_tank')+
    (amount?`{Medium:"${kind}",Volume:${amount}}`:'');

/** Exercise real block-entity transfer in the disposable flat-world acceptance area. */
export async function fluids(run){
    const evidence=[];
    const send=async commands=>{
        if(commands.length>16)throw new Error(`fluid probe batch has ${commands.length} commands (limit 16)`);
        const rows=await run(commands);
        if(!Array.isArray(rows)||rows.length!==commands.length)
            throw new Error('fluid probe runner returned an unexpected response count');
        evidence.push(...rows);
        return rows;
    };
    const check=async command=>{
        const [row]=await send([command]);
        if(!/^Test passed/.test(String(row?.response??'')))
            throw new Error(`fluid acceptance failed: ${command} => ${row?.response??'no response'}`);
    };
    const poll=async command=>{
        for(let attempt=0;attempt<12;attempt++){
            const [row]=await send([command]);
            if(/^Test passed/.test(String(row?.response??'')))return;
            await sleep(100);
        }
        throw new Error(`fluid transfer did not occur within 1.2 seconds: ${command}`);
    };

    // Pre-fill the receiving gas tank so the source retains 200 mB even after additional ticks.
    await send(['forceload add 32 0 47 15']);
    // Water moves through a two-block mechanical-pipe path only while its source
    // tank is powered. Leave the destination filled as a visible working result.
    await send([
        'fill 33 90 3 37 91 6 minecraft:polished_deepslate',
        `setblock 34 92 3 ${tank(false,'water',1000)}`,
        `setblock 35 92 3 ${NS}mechanical_pipe`,
        `setblock 36 92 3 ${NS}mechanical_pipe`,
        `setblock 37 92 3 ${tank(false)}`,
        'setblock 34 93 3 redstone_block',
        `setblock 34 92 6 ${tank(true,'hydrogen',1200)}`,
        `setblock 35 92 6 ${NS}pressurized_tube`,
        `setblock 36 92 6 ${NS}pressurized_tube`,
        `setblock 37 92 6 ${tank(true,'hydrogen',15000)}`,
        'setblock 34 93 6 redstone_block',
        'setblock 33 92 3 oak_sign[rotation=0]{front_text:{messages:["\\\"FLUID TRANSFER\\\"","\\\"powered liquid pipe\\\"","\\\"source → receiver\\\"","\\\"acceptance probe\\\""]}}',
        'setblock 33 92 6 oak_sign[rotation=0]{front_text:{messages:["\\\"GAS TRANSFER\\\"","\\\"powered pressure tube\\\"","\\\"H₂ source → tank\\\"","\\\"acceptance probe\\\""]}}'
    ]);
    await poll(`execute if block 37 92 3 ${tank(false,'water',1000)}`);
    await poll(`execute if block 37 92 6 ${tank(true,'hydrogen',16000)}`);
    await check(`execute if block 34 92 3 forge_machinery:liquid_tank{Volume:0}`);
    await check(`execute if block 34 92 6 ${tank(true,'hydrogen',200)}`);
    await check(`execute if block 37 92 3 ${tank(false,'water',1000)}`);
    await check(`execute if block 37 92 6 ${tank(true,'hydrogen',16000)}`);
    // Turn the sources off after successful transfer; tanks and conduit remain as
    // an inspectable demonstration without continued tick-driven state changes.
    await send(['setblock 34 93 3 air','setblock 34 93 6 air']);
    return evidence;
}
