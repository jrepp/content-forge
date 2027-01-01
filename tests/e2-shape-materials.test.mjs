// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('saved shape bases separate coincident material classes, retain rotation and reject incomplete rows',()=>{
    const r=spawnSync(uvCommand,[...uvPython,'-c',`
import json,runpy,tempfile
from pathlib import Path
import nbtlib as n
bind=runpy.run_path('scripts/e2-shape-materials.py')['bind']
with tempfile.TemporaryDirectory() as root:
    d=Path(root)
    for folder in ('recovery','models/block','blockstates'):(d/folder).mkdir(parents=True)
    def save(p,v):p.write_text(json.dumps(v))
    key='architecturecraft:shape_0_wood_1_0'
    tiles=[n.Compound(dict(id=n.String('architecturecraft:shape'),Shape=n.Byte(0),turn=n.Byte(1),x=n.Int(x),y=n.Int(20),z=n.Int(0),
            BaseName=n.String('minecraft:planks'),BaseData=n.Byte(i))) for x,i in [(-1,2),(0,4)]]
    n.File({'BlockEntities':n.List[n.Compound](tiles)}).save(d/'recovery/test.nbt')
    states=d/'blockstates/test.json'
    save(states,{'variants':{'':dict(model='forge_unification:block/test',y=270)}})
    save(d/'models/block/test.json',dict(parent='minecraft:block/stairs',textures=dict(side='a',bottom='b',top='c')))
    identity='forge_unification:test'
    row=dict(legacy=key,evidence='saved-shape',placements={key:3})
    traits={identity:{}}
    assert not bind(d,{identity:row},traits,d,save,None)
    assert not traits[identity]
    row['placements'][key]=2
    links=bind(d,{identity:row},traits,d,save,None)
    assert len(links)==2 and links[d/'furnishings/-1.0.json']==[[-1,20,0,0,'shape_base']]
    assert traits[identity]['surface']=='shape_base'
    variants=json.loads(states.read_text())['variants']
    assert len(variants)==4 and all(v['y']==270 for v in variants.values())
    assert json.loads((d/'models/block/test_base_1.json').read_text())['textures']['top']=='minecraft:block/acacia_planks'
`],{encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
});
