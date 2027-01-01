// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';

const require=createRequire(new URL('../../work/e2-1204-tech/travel-check/package.json',import.meta.url));
export function hasPlayer(){
    try{require.resolve('minecraft-protocol');return true;}
    catch{return false;}
}
export async function withPlayer({port,run},NAME,exercise){
    assert.ok(Number.isInteger(port)&&port>0&&port<=65535,'A valid game server port is required');
    assert.equal(typeof run,'function','run must be the RCON array runner');
    const {createClient}=require('minecraft-protocol');
    const client=createClient({host:'127.0.0.1',port,username:NAME,version:'1.20.4',auth:'offline',connectTimeout:5000});
    let position,error,sequence=0;
    client.on('error',cause=>{error=cause;});
    client.on('kick_disconnect',packet=>{error=Error(String(packet.reason));});
    const direct='fabric:registry/sync/direct';
    client.on('custom_payload',({channel,data})=>{
        if(channel==='minecraft:register'&&data.toString().includes('fabric:registry/sync/complete'))
            client.write('custom_payload',{channel,data:Buffer.from(direct)});
        if(channel===direct&&!data.length)
            client.write('custom_payload',{channel:'fabric:registry/sync/complete',data:Buffer.alloc(0)});
    });
    client.on('position',packet=>{
        position=packet;
        client.write('teleport_confirm',{teleportId:packet.teleportId});
    });

    const commands=async(...items)=>{
        if(items.length>16)throw Error(`Player probe sent ${items.length} RCON commands; limit is 16`);
        const rows=await run(items);
        if(!Array.isArray(rows)||rows.length!==items.length)
            throw Error('Player probe received an incomplete RCON response batch.');
        for(let i=0;i<rows.length;i++){
            const response=String(rows[i]?.response??'');
            if(/Unknown (?:block|item|command)|Error:|commands? failed/i.test(response))
                throw Error(`Player RCON command failed: ${items[i]} — ${response}`);
        }
        return rows;
    };
    const expect=async(...items)=>{
        const rows=await commands(...items);
        for(let i=0;i<rows.length;i++)if(!String(rows[i].response).includes('Test passed'))
            throw Error(`Player gameplay check failed: ${items[i]} — ${rows[i].response}`);
    };
    const waitForPosition=async()=>{
        const deadline=Date.now()+10000;
        while(Date.now()<deadline){
            if(error)throw error;
            if(position)return;
            await sleep(50);
        }
        throw Error('Temporary player did not finish joining in 10 seconds.');
    };
    const click=async(x,y,z)=>{
        if(error)throw error;
        client.write('block_place',{hand:0,location:{x,y,z},direction:1,cursorX:0.5,cursorY:1,cursorZ:0.5,
            insideBlock:false,sequence:++sequence});
        await sleep(250);
        if(error)throw error;
    };
    try{
        await waitForPosition();
        return await exercise({commands,expect,click});
    }finally{
        client.end();
        await sleep(250);
    }
}
