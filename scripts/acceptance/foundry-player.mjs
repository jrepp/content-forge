// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {setTimeout as sleep} from 'node:timers/promises';
import {withPlayer} from './player.mjs';
export {hasPlayer as hasFoundryPlayer} from './player.mjs';

const NAME='ForgeSmeltProbe';
const CONTROLLER='69 90 4';
const TANK_WEST='68 90 4';
const TANK_EAST='70 90 4';
const FAUCET='68 91 3';
const NS='forge_smeltery:';

/** Exercise the real player-only fuel, smelt and casting interactions. */
export async function foundryPlayer({port,run}){
    const held=(id,count)=>`execute if entity @a[name=${NAME},nbt={Inventory:[{id:"${id}",Count:${count}b}]}]`;
    const tank=n=>`execute if block ${TANK_EAST} ${NS}seared_fuel_tank{Lava:${n}}`;
    const kiln=(metal,molten)=>`execute if block ${CONTROLLER} ${NS}smeltery_controller{Metal:"${metal}",Molten:${molten}}`;
    return withPlayer({port,run},NAME,async({commands,expect,click})=>{
        // The static probe seeds sentinel NBT values. Clear them before this
        // live run, then let the player interactions create the state under test.
        await commands(
            `gamemode survival ${NAME}`,
            `tp ${NAME} 69.5 90 2.5 0 0`,
            `data merge block ${TANK_WEST} {Lava:0}`,
            `data merge block ${TANK_EAST} {Lava:0}`,
            `data merge block ${CONTROLLER} {Metal:"",Molten:0}`,
            `item replace entity ${NAME} hotbar.0 with minecraft:lava_bucket`,
        );
        await sleep(250);
        await click(69,90,4);
        await expect(tank(1000),held('minecraft:bucket',1));

        await commands(`item replace entity ${NAME} hotbar.0 with minecraft:raw_iron`);
        await click(69,90,4);
        await expect(kiln('iron',288),tank(900));

        await commands(`item replace entity ${NAME} hotbar.0 with ${NS}gold_ingot_cast`);
        await click(68,91,3);
        await expect(kiln('iron',144),held('minecraft:iron_ingot',1),held(`${NS}gold_ingot_cast`,1));
        await click(68,91,3);
        await expect(kiln('',0),held('minecraft:iron_ingot',2),held(`${NS}gold_ingot_cast`,1));
    });
}
