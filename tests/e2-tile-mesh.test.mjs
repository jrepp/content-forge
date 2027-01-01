// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('tile adapters preserve source UVs, reject unsupported states and separate tank windows',()=>{
    const check=spawnSync(uvCommand,[...uvPython,'-c',`
import io, json, math, pathlib, runpy, tempfile, zipfile
from PIL import Image
adapter=runpy.run_path('scripts/e2-tile-mesh.py')
with tempfile.TemporaryDirectory() as folder:
    root=pathlib.Path(folder)
    (root/'textures/block').mkdir(parents=True)
    jar=root/'example.jar'
    with zipfile.ZipFile(jar,'w') as z:
        for ns,stems in {
            'forestry':['squeezer_base','squeezer_tank_product_empty','squeezer_tank_resource_empty','apiaristchest','escritoire'],
            'betterquesting':['submit_station_top','submit_station_side'],
            'architecturecraft':['sawbench-wood','sawbench-metal']
        }.items():
            for index,stem in enumerate(stems):
                data=io.BytesIO()
                Image.new('RGBA',(64,64 if stem=='apiaristchest' else 32),(10,index,30,255)).save(data,'PNG')
                z.writestr('assets/'+ns+'/textures/blocks/'+stem+'.png',data.getvalue())
        face=dict(texture=1,vertices=[[-.5,0,0,0,0,1,0,0],[.5,0,0,0,0,1,1,0],[0,.5,0,0,0,1,0,1]],triangles=[[0,1,2]])
        z.writestr('assets/architecturecraft/models/block/sawbench.objson',json.dumps(dict(faces=[face])))
    def run(ns,kind,meta):
        result={}
        entry=dict(legacy=ns+':'+kind,variant=meta)
        adapter['adapt'](jar,{'forge_unification:test':entry},{},root,result.__setitem__,dict(namespace=ns,sha256='a'*64))
        if not result:
            assert 'original' not in entry
            return None
        assert entry['original']['pose']=='idle'
        return result[root/'models/block/test.json'],result[root/'blockstates/test.json']['variants']['']['y']
    assert run('forestry','squeezer',0) is None
    assert run('forestry','unreviewed',2) is None
    for kind,meta,count in [('bee_chest',2,18),('escritoire',4,60),('squeezer',5,22)]:
        model,yaw=run('forestry',kind,meta)
        assert yaw=={2:0,4:90,5:90}[meta]
        assert len(model['minosoft:quads'])==count
        for q in model['minosoft:quads']:
            assert q['texture'][1:] in model['textures']
            for v in q['vertices']:
                assert 0<=v[3]<=1 and 0<=v[4]<=1 and abs(math.hypot(*v[5:])-1)<.001
                if q['texture'] in ('#product','#resource'):
                    assert 0<v[2]<1
    saw,yaw=run('architecturecraft','sawbench',3)
    assert yaw==270 and saw['minosoft:quads'][0]['texture']=='#metal'
    station,_=run('betterquesting','submit_station',0)
    assert station['textures']['end']!=station['textures']['side']
`],{encoding:'utf8'});
    assert.equal(check.status,0,check.stderr||check.stdout);
});
