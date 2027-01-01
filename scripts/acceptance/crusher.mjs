// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {setTimeout as sleep} from 'node:timers/promises';

// A disconnected crusher must hold its input. Joining the cable must pay for
// exactly one operation and deliver both dust items to the hopper below it.
export async function crusher(run){
    const cell='89 91 7 forge_machinery:flux_cell';
    const machine='87 91 7 forge_machinery:crusher';
    const output='87 90 7 minecraft:hopper';
    const input='{Progress:0,Items:[{Slot:0b,id:"minecraft:raw_copper",Count:1b}]}';
    const matches=async (...blocks)=>{
        const replies=await run(blocks.map(block=>'execute if block '+block));
        return replies.length===blocks.length&&replies.every(r=>r.response.startsWith('Test passed'));
    };
    await run(['setblock '+cell+'{Charge:100}','setblock '+output,'setblock '+machine+input]);
    await sleep(600);
    if(!await matches(cell+'{Charge:100}',machine+input,output+'{Items:[]}'))
        throw Error('Disconnected crusher did not retain the input and charge.');
    await run(['setblock 88 91 7 forge_machinery:copper_flux_cable']);
    const deadline=Date.now()+10000;
    do{
        await sleep(250);
        if(await matches(cell+'{Charge:20}',machine+'{Progress:0,Items:[]}',
            output+'{Items:[{id:"forge_machinery:crushed_copper_dust",Count:2b}]}'))return;
    }while(Date.now()<deadline);
    throw Error('Crusher failed to deliver two copper dust for 80 charge.');
}
