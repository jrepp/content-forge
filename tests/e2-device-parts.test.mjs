// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

function check(source){
    const result=spawnSync(uvCommand,[...uvPython,'-c',source],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
}

import {displayIdentity} from '../scripts/e2-rehearsal.mjs';

test('saved devices preserve wheel offsets, cloche yaw, post arms and closed pipe faces',()=>{
    check(`
import runpy
device=runpy.run_path('scripts/e2-device-parts.py')
def saved(name,**kw):
    return device['saved'](dict(id='immersiveengineering:'+name,**kw))
wheel=device['WHEEL']
assert len(set(wheel))==21 and wheel[0]==(0,0)
for i,offset in enumerate(wheel):
    assert saved('watermill',offset=offset,facing=2)==(i,'watermill')
for i,facing in enumerate((2,5,3,4)):
    for n in range(3):
        assert saved('belljar',dummy=n,facing=facing)==(3*i+n,'belljar')
assert saved('woodenpost',dummy=7)==(6,'woodenpost')
assert saved('fluidpipe',connections=63,sideConfig=[0,-1,0,0,0,0])==(61,'fluidpipe')
assert device['saved'](dict(id='other:woodenpost')) is None
for name,kw in [('belljar',dict(dummy=3,facing=2)),('woodenpost',dict(dummy=4)),
                ('watermill',dict(offset=[2,2],facing=2)),('fluidpipe',dict(connections=64,sideConfig=[0]*6))]:
    try: saved(name,**kw)
    except ValueError: continue
    raise AssertionError('invalid part accepted')
`);
});

test('IE slice boundaries interpolate UVs and never double a coplanar face',()=>{
    check(`
import runpy
api=runpy.run_path('scripts/e2-device-parts.py')
split=api['slice_cell']
poly=[(0,0,0,0,0),(2,0,0,1,0),(2,1,0,1,1),(0,1,0,0,1)]
a,b=split(poly,0,0,2),split(poly,0,1,2)
assert set(a)&set(b)=={(1,0,0,.5,0),(1,1,0,.5,1)}
assert not split(poly,2,-1,2) and split(poly,2,0,2)==poly
q=list(api['quads']('wheel',a))
assert len(q)==1 and q[0]['direction']=='south'
assert all(v[5:]==[0,0,1] for v in q[0]['vertices'])
# Native terrain faces use clockwise corners as viewed from outside.
x,y,z,_=q[0]['vertices']
assert (y[0]-x[0])*(z[1]-x[1])-(y[1]-x[1])*(z[0]-x[0]) < 0
`);
});

test('source names use metadata without changing the original block identity',()=>{
    const view=key=>displayIdentity({placements:{[key]:1}});
    assert.deepEqual(view('immersiveengineering:metal_device1@13'),{id:'immersiveengineering:metal_device1',name:'Garden Cloche'});
    assert.equal(view('immersiveengineering:wooden_device1@0').name,'Water Wheel');
    assert.equal(view('mekanismgenerators:generator@6').name,'Wind Generator');
    assert.equal(view('quark:custom_chest@4').name,'Wooden Chest');
});

test('Embers arms use pipe, machine and lever links and leave disconnected sides closed',()=>{
    check(`
import runpy
saved=runpy.run_path('scripts/e2-device-parts.py')['saved']
model=runpy.run_path('scripts/e2-source-surfaces.py')['item_pipe']
directions=['down','up','north','south','west','east']
tag=dict(id='embers:tile_entity_item_pipe',**dict(zip(directions,range(6))))
assert saved(tag)==(14,'itempipe')
def box(lo,hi,sides):
    return {'from':lo,'to':hi,'faces':{s:dict(texture='#0') for s in sides}}
textures={'0':'pipe'}
hub=dict(textures=textures,elements=[box([6]*3,[10]*3,directions)])
arm=dict(textures=textures,elements=[box([6,10,6],[10,16,10],directions[1:])])
for mask in range(64):
    pieces=model(mask,hub,arm)['elements']
    assert len(pieces)==mask.bit_count()+1
    assert set(pieces[0]['faces'])=={d for i,d in enumerate(directions) if not mask&(1<<i)}
    assert all(len(p['faces'])==5 for p in pieces[1:])
assert len(hub['elements'][0]['faces'])==6
`);
});
