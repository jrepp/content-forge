// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {setTimeout as sleep} from 'node:timers/promises';

// Reuse one loaded chunk. Each page has its own floor, five blocks of
// clearance and one RCON connection per phase. Settle all pages together.
export const lanes=12;
export async function verifyPages(run,pages,settle=sleep){
    if(!pages.length||pages.length>lanes)throw Error('Invalid page batch');
    const floors=pages.map((_,i)=>89+i*6);
    if(pages.length>1)await run(floors.map(y=>'fill 0 '+y+' 0 14 '+y+' 15 minecraft:smooth_stone'));
    await run(floors.map(y=>'fill 0 '+(y+1)+' 0 14 '+(y+5)+' 15 minecraft:air'));
    const cells=pages.map(({samples},i)=>samples.map(r=>[r.x,floors[i]+1,r.z,r.id].join(' ')));
    // Vanilla's RCON console shares its response buffer across connections.
    // Serialize commands, while batching the physics settling period.
    async function batch(prefix){
        const results=[];
        for(const page of cells)results.push(await run(page.map(c=>prefix+c)));
        return results;
    }
    const placed=await batch('setblock ');
    await settle(500);
    const checks=await batch('execute if block ');
    return cells.map((page,i)=>page.map((_,j)=>
        placed[i][j]?.response.startsWith('Changed the block at ')&&checks[i][j]?.response.startsWith('Test passed')));
}
