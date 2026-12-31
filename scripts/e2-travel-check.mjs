// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {foundryCheck} from './e2-foundry-check.mjs';
import {vesselCheck} from './e2-fluid-check.mjs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';

// This optional protocol fixture runs only in the disposable verify-machines world.
export async function travelCheck(port,run,previousFuel){
    const {createClient}=createRequire(new URL('../work/e2-1204-tech/travel-check/package.json',import.meta.url))('minecraft-protocol');
    const name='ForgeTravelTest';
    const client=createClient({host:'127.0.0.1',port,username:name,version:'1.20.4',auth:'offline'});
    let id,sequence=0,error,lift=0,cooldown=0,position;
    client.on('error',e=>{error=e;});
    client.on('kick_disconnect',p=>{error=Error(String(p.reason));});
    // The fixture uses server-side inventory assertions and needs no local item renderer.
    const direct='fabric:registry/sync/direct';
    client.on('custom_payload',({channel,data})=>{
        if(channel==='minecraft:register'&&data.toString().includes('fabric:registry/sync/complete'))
            client.write('custom_payload',{channel,data:Buffer.from(direct)});
        if(channel===direct&&!data.length)
            client.write('custom_payload',{channel:'fabric:registry/sync/complete',data:Buffer.alloc(0)});
    });
    client.on('login',p=>{id=p.entityId;});
    client.on('position',p=>{
        position=p;
        client.write('teleport_confirm',{teleportId:p.teleportId});
    });
    client.on('entity_velocity',p=>{if(p.entityId===id&&p.velocity.y>0)lift++;});
    client.on('set_cooldown',p=>{cooldown=p.cooldownTicks;});
    async function until(test,label){
        for(let i=0;i<100;i++){
            if(error)throw error;
            if(test())return;
            await sleep(100);
        }
        throw Error('Travel timeout: '+label);
    }
    const use=()=>client.write('use_item',{hand:0,sequence:++sequence});
    const sneak=down=>client.write('entity_action',{entityId:id,actionId:down?'start_sneaking':'stop_sneaking',jumpBoost:0});
    const inv=items=>'execute if entity @a[name='+name+',nbt={Inventory:['+items+']}]';
    const pack='{Slot:102b,id:"forge_utilities:jetpack"';
    const fuel=async()=>{
        const [data]=await run('data get entity '+name+' Inventory[{Slot:102b}].tag.ThrustTicks');
        return Number(data.response.match(/: (\d+)$/)?.[1]);
    };
    const click=async(x,z,y=261)=>{
        client.write('block_place',{hand:0,location:{x,y,z},direction:1,cursorX:0.5,cursorY:1,
            cursorZ:0.5,insideBlock:false,sequence:++sequence});
        await sleep(300);
    };
    try{
        await until(()=>position,'join');
        await sleep(400);
        if(previousFuel===undefined){
            await run('fill 3 260 3 6 260 15 stone','tp '+name+' 4.5 261 4.5 0 0','gamemode survival '+name);
            await sleep(350);
            await foundryCheck(run,name,click,true);
            await vesselCheck(run,name,click,sneak);
            await run('item replace entity '+name+' hotbar.0 with forge_utilities:jetpack',
                'item replace entity '+name+' weapon.offhand with charcoal 2');
            await sleep(350);
            use();
            await sleep(400);
            await run(inv(pack+'}'));
            sneak(true);
            await until(()=>lift>=3,'server lift');
            sneak(false);
            await sleep(250);
            await run(inv('{Slot:-106b,id:"minecraft:charcoal",Count:1b}'));
            const left=await fuel();
            assert.ok(left>0&&left<200,'fuel burn');
            await sleep(300);
            assert.equal(await fuel(),left,'sneak release');
            return left;
        }
        await foundryCheck(run,name,click,false);
        assert.equal(await fuel(),previousFuel,'fuel after server restart');
        await run('item replace entity '+name+' weapon.offhand with air',
            'item replace entity '+name+' armor.chest with forge_utilities:jetpack{ThrustTicks:2}');
        lift=0;
        sneak(true);
        await sleep(650);
        assert.equal(await fuel(),0);
        assert.equal(lift,2,'no lift after depletion');
        sneak(false);
        // Keep reporting a stationary airborne position past the vanilla floating timeout.
        await run('item replace entity '+name+' armor.chest with forge_utilities:jetpack{ThrustTicks:200,HoverMode:1b}',
            'tp '+name+' 4.5 263 4.5');
        await sleep(350);
        for(let tick=0;tick<105;tick++){
            if(error)throw error;
            client.write('position',{x:4.5,y:263,z:4.5,onGround:false});
            await sleep(50);
        }
        const hovering=await fuel();
        assert.ok(hovering>0&&hovering<200,'hover burns fuel, remaining '+hovering);
        await run('tp '+name+' 4.5 261 4.5');
        await sleep(350);
        const grounded=await fuel();
        await sleep(300);
        assert.equal(await fuel(),grounded,'no hover burn on the ground');
        await run('item replace entity '+name+' armor.chest with air',
            'item replace entity '+name+' weapon.offhand with coal 2');
        await sleep(300);
        await run(inv('{Slot:-106b,id:"minecraft:coal",Count:2b}'),
            'item replace entity '+name+' weapon.offhand with air',
            'item replace entity '+name+' hotbar.0 with forge_utilities:jetpack{ThrustTicks:20}',
            'setblock 3 261 4 forge_machinery:gas_tank{Medium:"hydrogen",Volume:2000}');
        await click(3,4);
        await click(3,4);
        await run(inv('{Slot:0b,id:"forge_utilities:jetpack",tag:{ThrustTicks:200}}'),
            'execute if block 3 261 4 forge_machinery:gas_tank{Medium:"hydrogen",Volume:200}');
        use();
        await sleep(350);
        lift=0;
        sneak(true);
        await until(()=>lift>=3,'hydrogen thrust');
        sneak(false);
        await sleep(200);
        const rest=await fuel();
        assert.ok(rest>0&&rest<200,'hydrogen fuel burn');
        await run('item replace entity '+name+' armor.chest with air',
            'item replace entity '+name+' hotbar.0 with forge_utilities:teleportation_wand',
            'item replace entity '+name+' hotbar.1 with ender_pearl 2',
            'tp '+name+' 4.5 261 4.5 0 11.45','setblock 4 262 12 stone');
        await sleep(350);
        const pearls=n=>inv('{Slot:1b,id:"minecraft:ender_pearl",Count:'+n+'b}');
        use();
        await sleep(350);
        await run(pearls(2),'execute positioned 4.5 261 4.5 if entity @a[name='+name+',distance=..0.2]',
            'setblock 4 262 12 air');
        assert.equal(cooldown,0);
        await run('item replace entity '+name+' hotbar.1 with air');
        use();
        await sleep(300);
        await run('execute positioned 4.5 261 4.5 if entity @a[name='+name+',distance=..0.2]',
            'item replace entity '+name+' hotbar.1 with ender_pearl 2');
        assert.equal(cooldown,0,'missing pearl must not trigger cooldown');
        use();
        await until(()=>cooldown===40&&position.z===12.5,'wand landing');
        client.write('look',{yaw:180,pitch:11.45,onGround:true});
        use();
        await sleep(250);
        await run(pearls(1),'execute positioned 4.5 261 12.5 if entity @a[name='+name+',distance=..0.2]');
    }finally{
        client.end();
        await sleep(350);
    }
}
