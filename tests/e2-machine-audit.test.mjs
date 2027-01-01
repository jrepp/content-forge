// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('Cyclic inventory audit separates archive, registry and pending vanilla upgrades',()=>{
    const fixture=spawnSync(uvCommand,[...uvPython,'-c',`
import json, pathlib, runpy, tempfile
import nbtlib as n
audit=runpy.run_path('scripts/e2-machine-audit.py')['audit']
def stack(i,key):
    return n.Compound(Slot=n.Byte(i),id=n.String(key),Count=n.Byte(3))
with tempfile.TemporaryDirectory() as tmp:
    home=pathlib.Path(tmp)
    world=home/'server/e2-lab/dimensions/artemis/void'
    (world/'replacements').mkdir(parents=True)
    (world/'recovery').mkdir()
    (home/'registry.json').write_text(json.dumps(dict(items={'forge_unification:produce_mango':0})))
    (home/'conversion.json').write_text(json.dumps(dict(restoredMachines=1)))
    original=[stack(i,key) for i,key in enumerate(['minecraft:log','old:tool','old:mango','old:milk'])]
    tile=n.Compound(x=n.Int(-1),y=n.Int(63),z=n.Int(513),Inventory=n.List(original))
    n.File({'BlockEntities':n.List([tile])}).save(world/'recovery/r.-1.1.nbt',gzipped=True)
    planned=[stack(3,'forge_unification:produce_milk'),stack(2,'forge_unification:produce_mango'),original[0]]
    def check():
        data=n.Compound(Items=n.List(planned)).snbt()
        (world/'replacements/-1.32.json').write_text(json.dumps([[-1,63,513,'forge_utilities:harvester',dict(data=data)]]))
        return audit(home)
    report=check()
    assert report['totals']==dict(source=4,machines=1,archiveOnly=1,unregistered=1,registered=1,vanillaPendingUpgrade=1)
    assert report['byId']['unregistered']=={'old:milk':1}
    assert report['byId']['archiveOnly']=={'old:tool':1}
    for bad in [stack(3,'old:duplicate'),stack(9,'old:extra')]:
        planned.append(bad)
        try:
            check()
            raise AssertionError('unexpected slot accepted')
        except ValueError:
            pass
        planned.pop()
    planned[0]['Count']=n.Byte(1)
    try:
        check()
        raise AssertionError('changed count accepted')
    except ValueError as error:
        assert 'count changed' in str(error)
`],{encoding:'utf8'});
    assert.equal(fixture.status,0,fixture.stderr);
});
