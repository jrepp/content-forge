// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {setTimeout as sleep} from 'node:timers/promises';

// Station IDs, module triggers and positions are controlled by the harness.
// The browser can request a known destination, never coordinates or commands.
const definitions=[
    {id:'conveyor',mod:'forge_utilities',title:'Cyclic conveyor',x:16,goal:'Carry an item around a bend and up a ramp.'},
    {id:'fluids',mod:'forge_machinery',title:'Fluids and gases',x:32,goal:'Move water and hydrogen through separate pipes. Stop at tank capacity.'},
    {id:'routing',mod:'forge_logistics',title:'Item routing',x:48,goal:'Fill the nearest barrel, route overflow, then pause and resume with redstone.'},
    {id:'smeltery',mod:'forge_smeltery',title:'Smeltery',x:64,goal:'Check the kiln structure and read back lava and molten iron. Pouring needs player review.'},
    {id:'crusher',mod:'forge_machinery',title:'Powered crusher',x:80,goal:'Connect the cable and produce two copper dust for 80 charge.'}
];

export function stations(mods){
    return definitions.filter(d=>mods.includes(d.mod)).map(({x,...d})=>({...d}));
}

export function destination(ids,id){
    if(id==='samples')return 'tp @p 6.5 90 14.5 180 12';
    const station=definitions.find(s=>s.id===id);
    if(!station||!ids.includes(id))throw Error('Unknown station for this run.');
    if(id==='smeltery')return 'tp @p 69.5 90 1.5 0 5';
    const center={conveyor:4.5,fluids:3.5,routing:4.5,crusher:8.5};
    return 'tp @p '+(station.x+center[id])+' 90 12.5 180 '+(id==='fluids'?-7:6);
}

export async function runStations({mods,run,cargo,progress,probes,cancelled}){
    const results=stations(mods).map(s=>({...s,state:'waiting'}));
    if(!results.length)return results;
    const end=Math.max(...definitions.filter(d=>mods.includes(d.mod)).map(d=>d.x))+15;
    await run(['forceload add 0 0 '+end+' 15']);
    // Wait for the most distant end of the walkway before building.
    for(let i=0;i<50;i++){
        if(cancelled())return results;
        const checks=await run(Array.from({length:(end+1)/16},(_,i)=>'execute if loaded '+i*16+' 89 0'));
        if(checks.every(r=>r.response.startsWith('Test passed')))break;
        await sleep(100);
    }
    const prepare=await run(['fill 15 89 0 '+end+' 89 15 minecraft:smooth_stone']);
    if(!prepare[0].response.startsWith('Successfully filled'))throw Error('Station platform could not be placed.');
    for(const result of results){
        if(cancelled())break;
        result.state='running';
        progress(results);
        try{
            const probe=probes[result.id];
            if(result.id==='conveyor')result.cargo=cargo?.source||'minecraft:stick';
            await probe(run,cargo?.id);
            result.state='passed';
        }catch(error){
            if(cancelled())break;
            result.state='failed';
            result.error=error.message.includes('/')?'Station setup failed.':error.message;
        }
        progress(results);
    }
    return results;
}

// A long single jump causes stale client movement packets to desync the camera.
// Keep intermediate positions above the exhibits and confirm the final landing.
export async function visitStation(run,ids,id){
    const command=destination(ids,id);
    const target=command.split(' ').slice(2,5).map(Number);
    const [position]=await run(['data get entity @p Pos']);
    const raw=position.response.match(/\[([^\]]+)\]$/)?.[1];
    const from=raw?.split(',').map(v=>Number(v.trim().replace(/d$/,'')));
    if(from?.length!==3||!from.every(Number.isFinite))throw Error('Player position unavailable.');
    const distance=Math.hypot(...target.map((v,i)=>v-from[i]));
    const steps=Math.min(24,Math.ceil(distance/6));
    for(let i=1;i<steps;i++){
        const point=target.map((v,k)=>from[k]+(v-from[k])*i/steps);
        if(from[1]===90)point[1]=95;
        await run(['tp @p '+point.map(n=>n.toFixed(3)).join(' ')]);
        await sleep(150);
    }
    const [reply]=await run([command]);
    await sleep(150);
    const [arrival]=await run(['execute positioned '+target.join(' ')+' if entity @p[distance=..2]']);
    if(!reply.response.startsWith('Teleported')||!arrival.response.startsWith('Test passed'))
        throw Error('Cannot reach the requested station.');
}
