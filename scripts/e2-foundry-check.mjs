// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {setTimeout as sleep} from 'node:timers/promises';

// Only touches the short-lived verification world and its dedicated protocol player.
export async function foundryCheck(run,name,click,firstBoot){
    const ns='forge_smeltery:';
    const kiln='5 281 4',tank='6 281 4';
    const lava=n=>'execute if block '+tank+' '+ns+'seared_fuel_tank{Lava:'+n+'}';
    const iron=n=>'execute if block '+kiln+' '+ns+'smeltery_controller{Metal:"'+(n?'iron':'')+'",Molten:'+n+'}';
    const hand=item=>'item replace entity '+name+' hotbar.0 with '+item;
    const holds=(item,count=1)=>'execute if entity @a[name='+name+',nbt={Inventory:[{id:"'+item+'",Count:'+count+'b}]}]';
    if(firstBoot)await run('place template forge_smeltery:foundry_kiln 0 280 0');
    await run('gamemode survival '+name,'tp '+name+' 5.5 281 2.5 0 0','execute if block '+kiln+' '+ns+'smeltery_controller[facing=north]');
    await sleep(350);
    if(firstBoot){
        await run(hand('raw_iron 5'));
        await click(5,4,281);
        await run(holds('minecraft:raw_iron',5),iron(0),hand('lava_bucket'));
        await click(5,4,281);
        await run(lava(1000),holds('minecraft:bucket'),hand('raw_iron 5'),'setblock 3 283 8 air');
        await click(5,4,281);
        await run(iron(0),lava(1000),holds('minecraft:raw_iron',5),'setblock 3 283 8 '+ns+'seared_bricks');
        for(let i=0;i<5;i++)await click(5,4,281);
        await run(iron(1440),lava(500),hand('raw_copper'));
        await click(5,4,281);
        await run(iron(1440),lava(500),holds('minecraft:raw_copper'),hand('air'));
    }else{
        await run(iron(1440),lava(500),hand('air'));
        await click(4,3,282);
        await run(iron(1440),hand(ns+'gold_ingot_cast'));
        await click(4,3,282);
        await run(iron(1296),holds('minecraft:iron_ingot'),holds(ns+'gold_ingot_cast'),hand('air'));
        await click(6,3,282);
        await run(iron(0),lava(500),holds('minecraft:iron_block'));
        await click(6,3,282);
        await run(iron(0),holds('minecraft:iron_block'));
    }
    await run('tp '+name+' 4.5 261 4.5 0 0');
    await sleep(300);
}
