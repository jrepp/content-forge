// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('staged carried items require verified sprites and preserve storage and wear',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import hashlib, io, json, runpy, tempfile, zipfile
from collections import Counter
from copy import deepcopy
from pathlib import Path
import nbtlib as n
from PIL import Image
p=runpy.run_path('scripts/e2-player-items.py')
c=runpy.run_path('scripts/e2-convert.py')
g=runpy.run_path('scripts/e2-field-models.py')['goods']
definitions=p['definitions']()
tool=definitions['ic2:diamond_drill']
food=definitions['actuallyadditions:item_food@16']
assert tool['single'] and not food['single'] and food['label']=='Rice'
def rejected(operation):
    try: operation()
    except ValueError: return
    raise AssertionError('unsafe input accepted')
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp).resolve()
    home=root/'e2-1204-restored'
    world=home/'server/e2-lab'
    world.mkdir(parents=True)
    image=io.BytesIO()
    Image.new('RGBA',(16,16),'yellow').save(image,'PNG')
    data=image.getvalue()
    archive=root/'fixture.jar'
    with zipfile.ZipFile(archive,'w') as jar:
        for row in [tool,food]:
            jar.writestr('assets/'+row['source'].split(':')[0]+'/textures/items/'+row['sprite']+'.png',data)
    for row in [tool,food]:
        row.update(archive=archive.name,archiveSha256='0'*64,iconSha256=hashlib.sha256(data).hexdigest())
    p['stage'].__globals__['definitions']=lambda:{r['source']:r for r in [tool,food]}
    assert p['available'](root)=={}
    rejected(lambda:p['stage'](root,root))
    assert not (root/'player-icons').exists()
    for row in [tool,food]:
        row['archiveSha256']=hashlib.sha256(archive.read_bytes()).hexdigest()
    assert p['stage'](root,root)==dict(sprites=1,missingArchives=[])
    icons=p['available'](root)
    stack=n.parse_nbt('{id:"ic2:diamond_drill",Slot:5b,Count:1b,Damage:45s,tag:{charge:22},ForgeCaps:{storage:{energy:20}},ForgeData:{a:1}}')
    def migrate(item, counts, ready=icons):
        return c['player_stack'](item,counts,{'registered'},ready)
    assert not migrate(deepcopy(stack),Counter(),{})
    for field,value in [('Count',2),('Slot',102),('Damage',-1),('extra',1)]:
        test=deepcopy(stack)
        test[field]=n.Int(value)
        before=deepcopy(test)
        assert not migrate(test,Counter()) and test==before
    counts=Counter()
    assert migrate(stack,counts)
    assert stack['id']=='forge_unification:'+tool['id'] and stack['Damage']==0 and stack['Slot']==5
    assert stack['tag']==n.parse_nbt('{charge:22,Damage:45,ForgeCaps:{storage:{energy:20}},ForgeData:{a:1}}')
    rice=n.parse_nbt('{id:"actuallyadditions:item_food",Slot:1b,Count:12b,Damage:12s}')
    assert not migrate(deepcopy(rice),Counter())
    rice['Damage']=n.Short(16)
    assert migrate(rice,counts) and rice['Count']==12 and rice['Damage']==0 and 'tag' not in rice
    specs=c['stored_items'](counts)
    assert specs[tool['id']]['single'] and not specs[food['id']]['single']
    (world/'recovered-items.json').write_text(json.dumps(specs))
    assets=home/'assets'
    for path in ['models/item','textures/block']:(assets/path).mkdir(parents=True)
    labels={}
    assert g(home,None,assets,lambda target,obj:target.write_text(json.dumps(obj)),labels)==[]
    assert labels['item.forge_unification.'+food['id']]=='Rice'
    assert next((assets/'textures/block').glob('*.png')).read_bytes()==data
    model=json.loads((assets/'models/item'/(tool['id']+'.json')).read_text())
    assert model['parent']=='minecraft:item/handheld'
    next((root/'player-icons').glob('*.png')).write_bytes(b'corrupt')
    rejected(lambda:p['available'](root))
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
