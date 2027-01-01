// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';
import {displayIdentity} from '../scripts/e2-rehearsal.mjs';

test('private OpenBlocks adaptation bakes dye and keeps one model per XP level',()=>{
    const check=spawnSync(uvCommand,[...uvPython,'-c',`
import io,json,runpy,tempfile,zipfile
from pathlib import Path
from PIL import Image
adapter=runpy.run_path('scripts/e2-openblocks.py')
saved=adapter['saved_volume']
assert saved({})==0
assert saved({"tank":{"Empty":"Empty"}})==0
assert saved({'tank':dict(FluidName='xpjuice',Amount=16000)})==16000
for bad in (dict(FluidName='xpjuice',Amount=16001),dict(FluidName='xpjuice',Amount=-1),
            dict(FluidName='xpjuice',Amount=1,Tag={'extra':1}),dict(FluidName='water',Amount=10)):
    assert saved({'tank':bad}) is None
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    texture=root/'textures/block'
    texture.mkdir(parents=True)
    def write(file,data):
        file.parent.mkdir(exist_ok=True,parents=True)
        file.write_text(json.dumps(data))
    png=io.BytesIO()
    Image.new('RGBA',(16,16),(255,255,255,180)).save(png,'PNG')
    jar=root/'test.jar'
    with zipfile.ZipFile(jar,'w') as source:
        for name in ('elevator','tank'):
            source.writestr('assets/openblocks/blockstates/'+name+'.json','{}')
        for name in ('elevator','tank','xp_juice_still'):
            source.writestr('assets/openblocks/textures/blocks/'+name+'.png',png.getvalue())
        source.writestr('assets/openblocks/models/block/tank_frame.json',json.dumps({
            'textures':{'frame':'openblocks:blocks/tank'},'elements':[]}))
        for i in range(1,17):
            source.writestr('assets/openblocks/models/block/tank_fluid_'+str(i)+'.json',json.dumps({
                'elements':[{'faces':{'up':{'texture':'#fluid','tintindex':0}},'to':[16,i,16]}]}))
    rows={'test:lift':dict(legacy='openblocks:elevator',variant=15),'test:tank':dict(legacy='openblocks:tank',variant=0)}
    traits={}
    adapter['adapt'](jar,rows,traits,root,write,{'sha256':'test'})
    assert traits['test:lift']['dye']==15
    model=json.loads((root/'models/block/lift.json').read_text())
    image=texture/(model['textures']['side'].split('/')[-1]+'.png')
    assert Image.open(image).getpixel((0,0))==(30,27,27,180)
    states=json.loads((root/'blockstates/tank.json').read_text())['variants']
    assert len(states)==17 and states['level=0']['model']=='forge_unification:block/tank'
    for i in range(1,17):
        name=states['level='+str(i)]['model'].split(':')[1]
        part=json.loads((root/'models'/(name+'.json')).read_text())['elements'][0]
        assert part['to'][1]==i and part['faces']['up']==dict(texture='#fluid')
`],{encoding:'utf8'});
    assert.equal(check.status,0,check.stderr);
    assert.deepEqual(displayIdentity({placements:{'openblocks:xp_shower@3':1},openblocks:'xp_shower'}),
        {id:'openblocks:xp_shower',name:'XP Shower'});
});
