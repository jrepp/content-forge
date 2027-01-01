// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('quest sprites require pinned static flat art and unambiguous zero metadata',()=>{
    const check=spawnSync(uvCommand,[...uvPython,'-c',`
import hashlib, io, json, pathlib, runpy, tempfile, zipfile
from PIL import Image
stage=runpy.run_path('scripts/e2-quest-icons.py')['stage']
with tempfile.TemporaryDirectory() as folder:
    root=pathlib.Path(folder)
    jar=root/'demo.jar'
    data=io.BytesIO()
    Image.new('RGBA',(16,16),'red').save(data,'PNG')
    keys=['part','multi','animated','blocked','damage','tagged']
    with zipfile.ZipFile(jar,'w') as z:
        for key in keys:
            model=dict(parent='demo:item/standard_item',textures=dict(layer0='demo:items/'+key.upper()))
            if key=='multi': model['textures']['layer1']='demo:items/part'
            if key=='blocked': model['overrides']=[]
            z.writestr('assets/demo/models/item/'+key+'.json',json.dumps(model))
            z.writestr('assets/demo/textures/items/'+key+'.png',data.getvalue())
        z.writestr('assets/demo/models/item/standard_item.json','{"parent":"item/generated"}')
        z.writestr('assets/demo/textures/items/animated.png.mcmeta','{}')
    report=dict(iconGaps=[dict(items=[dict(source='demo:'+key+('@1' if key=='damage' else '@0'),
                                           tagVariants=2 if key=='tagged' else 1) for key in keys])])
    mod=dict(id='demo',jarFile=jar.name,sha256='0'*64)
    try:
        stage(root,report,dict(mods=[mod]),root)
        raise AssertionError('wrong hash accepted')
    except ValueError as error:
        assert 'Changed archive' in str(error)
    assert not (root/'quest-icons').exists()
    mod['sha256']=hashlib.sha256(jar.read_bytes()).hexdigest()
    assert stage(root,report,dict(mods=[mod]),root)['icons']==1
    assert (root/'quest-icons/icons.txt').read_text().splitlines()==['demo:part']
    assert (root/'quest-icons/assets/betterquesting/textures/quest_icons/demo/part.png').read_bytes()==data.getvalue()
`],{encoding:'utf8'});
    assert.equal(check.status,0,check.stderr||check.stdout);
});
