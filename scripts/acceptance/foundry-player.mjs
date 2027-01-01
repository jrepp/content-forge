// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';

const require=createRequire(new URL('../../work/e2-1204-tech/travel-check/package.json',import.meta.url));
export function hasFoundryPlayer(){
    try{require.resolve('minecraft-protocol');return true;}
    catch{return false;}
}
const NAME='ForgeSmeltProbe';
const CONTROLLER='69 90 4';
const TANK_WEST='68 90 4';
const TANK_EAST='70 90 4';
const FAUCET='68 91 3';
const NS='forge_smeltery:';

/** Exercise the real player-only fuel, smelt and casting interactions. */
export async function foundryPlayer({port,run}){
    assert.ok(Number.isInteger(port)&&port>0&&port<=65535,'A valid game server port is required');
    assert.equal(typeof run,'function','run must be the RCON array runner');
    const {createClient}=require('minecraft-protocol');
    const client=createClient({host:'127.0.0.1',port,username:NAME,version:'1.20.4',auth:'offline',connectTimeout:5000});
    let entityId,position,error,sequence=0;
    client.on('error',cause=>{error=cause;});
    client.on('kick_disconnect',packet=>{error=Error(String(packet.reason));});
    const direct='fabric:registry/sync/direct';
    client.on('custom_payload',({channel,data})=>{
        if(channel==='minecraft:register'&&data.toString().includes('fabric:registry/sync/complete'))
            client.write('custom_payload',{channel,data:Buffer.from(direct)});
        if(channel===direct&&!data.length)
            client.write('custom_payload',{channel:'fabric:registry/sync/complete',data:Buffer.alloc(0)});
    });
    client.on('login',packet=>{entityId=packet.entityId;});
    client.on('position',packet=>{
        position=packet;
        client.write('teleport_confirm',{teleportId:packet.teleportId});
    });

    const commands=async(...items)=>{
        if(items.length>16)throw Error(`Foundry probe sent ${items.length} RCON commands; limit is 16`);
        const rows=await run(items);
        if(!Array.isArray(rows)||rows.length!==items.length)
            throw Error('Foundry probe received an incomplete RCON response batch.');
        for(let i=0;i<rows.length;i++){
            const response=String(rows[i]?.response??'');
            if(/Unknown (?:block|item|command)|Error:|commands? failed/i.test(response))
                throw Error(`Foundry RCON command failed: ${items[i]} — ${response}`);
        }
        return rows;
    };
    const expect=async(...items)=>{
        const rows=await commands(...items);
        for(let i=0;i<rows.length;i++)if(!String(rows[i].response).includes('Test passed'))
            throw Error(`Foundry gameplay check failed: ${items[i]} — ${rows[i].response}`);
    };
    const waitForPosition=async()=>{
        const deadline=Date.now()+10000;
        while(Date.now()<deadline){
            if(error)throw error;
            if(position)return;
            await sleep(50);
        }
        throw Error('Temporary foundry player did not finish joining in 10 seconds.');
    };
    const click=async(x,y,z)=>{
        if(error)throw error;
        client.write('block_place',{hand:0,location:{x,y,z},direction:1,cursorX:0.5,cursorY:1,cursorZ:0.5,
            insideBlock:false,sequence:++sequence});
        await sleep(250);
        if(error)throw error;
    };
    const held=(id,count)=>`execute if entity @a[name=${NAME},nbt={Inventory:[{id:"${id}",Count:${count}b}]}]`;
    const tank=n=>`execute if block ${TANK_EAST} ${NS}seared_fuel_tank{Lava:${n}}`;
    const kiln=(metal,molten)=>`execute if block ${CONTROLLER} ${NS}smeltery_controller{Metal:"${metal}",Molten:${molten}}`;
    try{
        await waitForPosition();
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
    }finally{
        client.end();
        await sleep(250);
    }
}
