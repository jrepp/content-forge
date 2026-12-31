// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {fluidCheck} from './e2-fluid-check.mjs';
import {travelCheck} from './e2-travel-check.mjs';
import {createServer} from 'node:net';
import {randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {sendRconCommands} from './workspace/runtimes.mjs';

// Used only inside the disposable server started by verifyPorts.
async function freePort(){
    const listener=createServer();
    await new Promise((resolve,reject)=>listener.once('error',reject).listen(0,'127.0.0.1',resolve));
    const port=listener.address().port;
    await new Promise(resolve=>listener.close(resolve));
    return port;
}

export async function machineCheck(travel=false){
    const port=await freePort();
    let gamePort=0,remaining;
    if(travel)do {gamePort=await freePort();} while(gamePort===port);
    const password=randomBytes(24).toString('hex');
    const crusher='0 260 0',cell='2 260 0',wire='1 260 0',hopper='0 259 0';
    const machine='forge_machinery:crusher',battery='forge_machinery:flux_cell';
    const cable='forge_machinery:copper_flux_cable';
    const expect=(pos,id,nbt)=>'execute if block '+pos+' '+id+nbt;
    const checkCell=nbt=>expect(cell,battery,nbt);
    const checkCrusher=nbt=>expect(crusher,machine,nbt);
    async function run(...commands){
        const replies=await sendRconCommands({port,password,commands});
        for(const {command,response} of replies){
            if(command.startsWith('execute ')&&!response.startsWith('Test passed'))
                throw Error('Lab assertion failed: '+command+' ('+response+')');
        }
        return replies;
    }
    async function waitFor(command){
        for(let i=0;i<150;i++){
            const [r]=await sendRconCommands({port,password,commands:[command]});
            if(r.response.startsWith('Test passed'))return;
            await sleep(200);
        }
        throw Error('Machine timed out: '+command);
    }
    // Loop with one near crusher and a farther branch. No power source for this crusher.
    const feed='6 262 6',receiver='8 260 6',overflow='10 260 6';
    const cableId='forge_logistics:fluix_glass_cable';
    const feedBlocked=expect(feed,'minecraft:barrel','{Items:[{Slot:0b,id:"minecraft:stone",Count:1b},{Slot:1b,id:"minecraft:raw_copper",Count:2b}]}');
    const full=expect(receiver,machine,'{Items:[{Slot:0b,id:"minecraft:raw_copper",Count:64b}]}');
    async function startRoute(){
        await run('setblock '+receiver+' '+machine+'{Items:[{Slot:0b,id:"minecraft:raw_copper",Count:63b}]}',
            'setblock '+feed+' minecraft:barrel{Items:[{Slot:0b,id:"minecraft:stone",Count:1b},{Slot:1b,id:"minecraft:raw_copper",Count:3b}]}',
            'fill 7 261 6 10 261 6 '+cableId,'fill 7 261 7 8 261 7 '+cableId,
            'setblock 6 261 6 forge_logistics:me_controller');
        await waitFor(full);
        await sleep(950);
        await run(feedBlocked,full);
    }
    async function resumeRoute(){
        await run(feedBlocked,full,'setblock 5 261 6 minecraft:redstone_block','setblock '+overflow+' minecraft:barrel');
        await sleep(950);
        await run(feedBlocked,expect(overflow,'minecraft:barrel','{Items:[]}'),'setblock 5 261 6 air');
        await waitFor(expect(feed,'minecraft:barrel','{Items:[]}'));
        await run(full,'execute unless data block '+receiver+' Items[1]',
            'execute unless data block '+overflow+' Items[2]',expect(overflow,'minecraft:barrel','{Items:[{id:"minecraft:stone",Count:1b},{id:"minecraft:raw_copper",Count:2b}]}'));
    }
    const partial='{Progress:20,Items:[{Slot:0b,id:"minecraft:raw_iron",Count:2b}]}';
    const blocked='{Progress:0,Items:[{Slot:0b,id:"minecraft:raw_copper",Count:1b},{Slot:1b,id:"forge_machinery:crushed_iron_dust",Count:4b}]}';
    return {
        gamePort,
        properties:['enable-rcon=true','rcon.port='+port,'rcon.password='+password],
        async exercise(boot){
            await run('forceload add 0 0');
            await waitFor('execute if loaded 0 260 0');
            await fluidCheck(boot,run,waitFor);
            if(travel)remaining=await travelCheck(gamePort,run,remaining);
            if(boot===0){
                await startRoute();
                await run('setblock '+cell+' '+battery+'{Charge:20}',
                    'setblock '+crusher+' '+machine+'{Items:[{Slot:0b,id:"minecraft:raw_iron",Count:2b}]}');
                await sleep(500);
                await run(checkCell('{Charge:20}'),checkCrusher('{Progress:0}'),'setblock '+wire+' '+cable);
                await waitFor(checkCrusher(partial));
                await run(checkCell('{Charge:0}'),'setblock '+wire+' air',
                    'data merge block '+cell+' {Charge:100}',
                    'item replace block '+cell+' container.0 with minecraft:coal 2','save-all flush');
                await run(checkCell('{Charge:100,Items:[{Slot:0b,id:"minecraft:coal",Count:2b}]}'),checkCrusher(partial));
                return;
            }
            await resumeRoute();
            await run(checkCrusher(partial),checkCell('{Charge:100,Items:[{Slot:0b,id:"minecraft:coal",Count:2b}]}'),
                'setblock '+wire+' '+cable);
            await waitFor(checkCrusher('{Progress:0,Items:[{Slot:1b,id:"forge_machinery:crushed_iron_dust",Count:4b}]}'));
            await run(checkCell('{Charge:280,Items:[{Slot:0b,id:"minecraft:coal",Count:1b}]}'),
                'setblock 0 261 0 minecraft:hopper[facing=down]{Items:[{Slot:0b,id:"minecraft:raw_copper",Count:1b},{Slot:1b,id:"minecraft:stone",Count:1b}]}');
            await waitFor(checkCrusher(blocked));
            await sleep(500);
            await run(checkCrusher(blocked),checkCell('{Charge:280}'),'setblock '+hopper+' minecraft:hopper');
            await waitFor(expect(hopper,'minecraft:hopper','{Items:[{id:"forge_machinery:crushed_iron_dust",Count:4b},{id:"forge_machinery:crushed_copper_dust",Count:2b}]}'));
            await run(expect('0 261 0','minecraft:hopper','{Items:[{id:"minecraft:stone",Count:1b}]}'),
                checkCrusher('{Progress:0,Items:[]}'),checkCell('{Charge:200,Items:[{Slot:0b,id:"minecraft:coal",Count:1b}]}'));
        }
    };
}
// This bench is deliberately separate from the display gallery and any imported world.
export async function machineBench(commands,build){
    const added=[];
    try{
        for(const pos of ['46 69','48 69']){
            const [current]=await commands(['forceload query '+pos]);
            if(current.response.includes('is marked for force loading'))continue;
            const [result]=await commands(['forceload add '+pos]);
            if(result.response.startsWith('Marked'))added.push(pos);
            else throw Error(result.response);
        }
        await sleep(500);
        if(build)await buildMachineBench(commands);
        await checkBench(commands);
    }finally{
        for(const pos of added)await commands(['forceload remove '+pos]);
        await commands(['save-all flush']);
    }
}

async function buildMachineBench(commands){
    const [players,space]=await commands(['list','execute if blocks 43 259 67 51 264 75 43 306 67 all']);
    if(!players.response.startsWith('There are 0 ')||!space.response.startsWith('Test passed'))
        throw Error('Bench requires an empty tech lab and clear sky at the test site');
    const placement=await commands([
        'fill 43 259 67 51 259 75 minecraft:polished_deepslate keep',
        'setblock 46 260 70 minecraft:chest[facing=south] keep',
        'setblock 46 260 69 minecraft:hopper[facing=south] keep',
        'setblock 47 260 69 minecraft:sea_lantern keep',
        'setblock 48 260 69 minecraft:polished_deepslate keep',
        'setblock 48 261 69 forge_machinery:flux_cell[facing=south] keep',
        'setblock 47 261 69 forge_machinery:copper_flux_cable keep',
        'setblock 46 261 69 forge_machinery:crusher[facing=south] keep',
        'setblock 46 262 69 minecraft:hopper[facing=down] keep',
        'setblock 46 263 69 minecraft:chest[facing=south] keep',
        'setblock 44 260 68 minecraft:sea_lantern keep',
        'setblock 50 260 68 minecraft:sea_lantern keep',
        'setblock 44 260 74 minecraft:sea_lantern keep',
        'setblock 50 260 74 minecraft:sea_lantern keep'
    ]);
    if(placement.some(r=>!/^Changed|^Successfully/.test(r.response)))throw Error('Bench placement incomplete');
    await commands(['item replace block 48 261 69 container.0 with minecraft:charcoal 2',
        'item replace block 46 263 69 container.0 with minecraft:raw_iron 2',
        'item replace block 46 263 69 container.1 with minecraft:raw_copper']);
}

async function checkBench(commands){
    for(let i=0;i<100;i++){
        await sleep(500);
        const [result,power]=await commands([
            'execute if block 46 260 70 minecraft:chest{Items:[{id:"forge_machinery:crushed_iron_dust",Count:4b},{id:"forge_machinery:crushed_copper_dust",Count:2b}]}',
            'execute if block 48 261 69 forge_machinery:flux_cell{Charge:80,Items:[{id:"minecraft:charcoal",Count:1b}]}'
        ]);
        if([result,power].every(r=>r.response.startsWith('Test passed'))){
            console.log(JSON.stringify({ironDust:4,copperDust:2,charge:80,remainingCharcoal:1,view:[47.5,260,73.5,180,0]}));
            return;
        }
    }
    throw Error('Check machine power, chunk ticking and hopper contents');
}
