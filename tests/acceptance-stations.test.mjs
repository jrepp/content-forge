// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {destination,runStations,stations,visitStation} from '../scripts/acceptance/stations.mjs';
import {crusher} from '../scripts/acceptance/crusher.mjs';

const ready=async list=>list.map(command=>({command,response:command.startsWith('fill ')?'Successfully filled 10 block(s)':'Test passed'}));
test('station visits are restricted to the active selection',()=>{
    const ids=stations(['forge_machinery','forge_machinery']).map(s=>s.id);
    assert.deepEqual(ids,['fluids','crusher']);
    assert.deepEqual(stations(['ic2','chisel']),[]);
    assert.ok(destination(ids,'crusher').startsWith('tp @p 88.5 90 '));
    assert.throws(()=>destination(ids,'routing'));
    assert.throws(()=>destination(ids,'crusher\nstop'));
    assert.ok(destination([],'samples').startsWith('tp @p '));
});
test('independent checks continue after a failure and preserve the evidence',async()=>{
    const phases=[];
    const results=await runStations({
        mods:['forge_utilities','forge_machinery'],cargo:{id:'other:marble',source:'block:marble@1'},
        run:ready,cancelled:()=>false,progress:rows=>phases.push(rows.map(r=>r.state)),
        probes:{
            conveyor:async(run,item)=>assert.equal(item,'other:marble'),
            fluids:async()=>{throw Error('pressure loss');},
            crusher:async()=>{}
        }
    });
    assert.deepEqual(phases[0],['running','waiting','waiting']);
    assert.deepEqual(phases.at(-1),['passed','failed','passed']);
    assert.equal(results[0].cargo,'block:marble@1');
    assert.equal(results[1].error,'pressure loss');
});
test('crusher confirms isolation before connecting and verifies power and output together',async()=>{
    const calls=[];
    await crusher(async commands=>{calls.push(commands);return ready(commands);});
    assert.ok(calls[1].every(c=>c.startsWith('execute if block ')));
    assert.ok(calls[2][0].includes('copper_flux_cable'));
    assert.ok(calls[3][0].includes('Charge:20'));
    assert.ok(calls[3][2].includes('crushed_copper_dust",Count:2b'));
});
test('station travel issues bounded movements and verifies the final location',async()=>{
    const calls=[];
    const run=async ([cmd])=>{
        calls.push(cmd);
        const response=cmd.startsWith('data')?'Player has the following entity data: [6.5d, 90.0d, 14.5d]':
            cmd.startsWith('tp')?'Teleported player':'Test passed';
        return [{response}];
    };
    await visitStation(run,['conveyor'],'conveyor');
    assert.equal(calls[0],'data get entity @p Pos');
    assert.ok(calls.filter(c=>c.startsWith('tp')).length>=3);
    assert.ok(calls.at(-1).startsWith('execute positioned 20.5 90 12.5 if entity'));
    await assert.rejects(visitStation(async()=>[{response:'No players'}],[],'samples'),/position unavailable/);
});
