// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync} from 'node:fs';

export async function conveyor(run,cargo='minecraft:stick'){
    if(!/^[a-z0-9_-]+:[a-z0-9_./-]+$/.test(cargo))throw Error('Invalid conveyor cargo');
    const corner=JSON.parse(readFileSync(new URL('../../packs/forge-utilities/src/gametest/resources/corners/conveyor.json',import.meta.url)));
    const offset=([x,y,z])=>[x+16,y+89,z];
    const commands=corner.placements.map(({pos,id,properties})=>{
        const props=Object.entries(properties||{}).map(([k,v])=>k+'='+v);
        return 'setblock '+offset(pos).join(' ')+' '+id+(props.length?'['+props.join(',')+']':'');
    });
    await run(['forceload add 16 0','fill 14 89 6 17 89 7 minecraft:smooth_stone']);
    for(let i=0;i<commands.length;i+=16)await run(commands.slice(i,i+16));
    const start=offset(corner.motion.start),[x,y,z]=offset(corner.motion.finish);
    await run(['summon minecraft:item '+start.join(' ')+' {Tags:["lab_probe"],PickupDelay:32767s,Item:{id:"'+cargo+'",Count:1b}}']);
    const target='execute if entity @e[type=item,tag=lab_probe,x='+x+',y='+y+',z='+z+',dx=0,dy=0,dz=0]';
    const deadline=Date.now()+8000;
    while(Date.now()<deadline){
        if((await run([target]))[0].response.includes('Test passed'))return;
        await new Promise(resolve=>setTimeout(resolve,50));
    }
    throw Error('Cyclic item did not reach the raised belt.');
}
