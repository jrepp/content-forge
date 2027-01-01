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
    const dig=async(x,y,z,{face=3,waitMs=120,timeoutMs=5000}={})=>{
        if(error)throw error;
        if(![x,y,z].every(Number.isInteger)||!Number.isInteger(face)||face<0||face>5)
            throw Error('Player dig needs an integer block position and face.');
        if(!Number.isFinite(waitMs)||waitMs<0||waitMs>2000||!Number.isFinite(timeoutMs)||timeoutMs<100||timeoutMs>15000)
            throw Error('Player dig timing is outside the supported range.');
        const deadline=Date.now()+timeoutMs;
        let aimed=false;
        while(Date.now()<deadline){
            if(error)throw error;
            const current=position;
            if(current&&Number.isFinite(current.yaw)&&Number.isFinite(current.pitch)){
                const target=[x+0.5-current.x,y+0.5-(current.y+1.62),z+0.5-current.z];
                const distance=Math.hypot(...target);
                if(distance<1e-6)throw Error('Player dig position overlaps the block center.');
                if(distance>4.5)throw Error('Player dig is outside block reach.');
                const wanted=target.map(n=>n/distance);
                const yaw=current.yaw*Math.PI/180,pitch=current.pitch*Math.PI/180;
                const look=[-Math.sin(yaw)*Math.cos(pitch),-Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)];
                const dot=look.reduce((sum,n,i)=>sum+n*wanted[i],0);
                if(dot>=Math.cos(12*Math.PI/180)){aimed=true;break;}
            }
            await sleep(50);
        }
        if(!aimed)throw Error('Player is not facing the block within reach.');
        const packet={location:{x,y,z},face,sequence:++sequence};
        client.write('block_dig',{...packet,status:0});
        await sleep(waitMs);
        client.write('block_dig',{...packet,sequence:++sequence,status:2});
        await sleep(150);
        if(error)throw error;
    };
    const move=async(x,y,z,yaw,pitch)=>{
        const previous=position;
        await commands(`tp @p ${x} ${y} ${z} ${yaw} ${pitch}`);
        for(let retry=0;retry<100;retry++){
            if(error)throw error;
            if(position!==previous&&Math.hypot(position.x-x,position.y-y,position.z-z)<0.01)return;
            await sleep(50);
        }
        throw Error('Player did not reach the test platform.');
    };
    try{
        await waitForPosition();
        return await exercise({commands,expect,click,dig,move});
    }finally{
        client.end();
        await sleep(250);
    }
}
