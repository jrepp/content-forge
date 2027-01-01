// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

function check(source){
    const result=spawnSync(uvCommand,[...uvPython,'-c',source],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
}

test('Workshop selectors distinguish pod age, torch placement, horizontal facings and disabled metadata',()=>{
    check(`
import runpy
s=runpy.run_path('scripts/e2-workshop.py')['selector']
assert s('forestry','pods.dates',11)==('pods/dates','age=2,facing=east')
assert s('forestry','pods.papaya',4)==('pods/papaya','age=1,facing=south')
assert s('forestry','pods.papaya',12) is None
assert s('forestry','candle',1)[1]=='facing=east,state=on'
assert s('forestry','candle',5)[1]=='facing=up,state=on'
assert s('forestry','bee_house',5)[1]=='facing=east'
assert s('thaumcraft','stairs_greatwood',2)[1]=='facing=south,half=bottom,shape=straight'
assert s('thaumcraft','smelter_basic',11)[1]=='enabled=false,facing=south'
assert s('thaumcraft','bellows',4)[1]=='enabled=true,facing=west'
assert s('thaumcraft','research_table',5)[1]=='facing=east'
assert s('thaumcraft','pillar_arcane',0) is None
assert s('forestry','cocoon',0) is None
`);
});

test('Workshop adapter resolves inherited models, source colors and invisible glimmer light',()=>{
    check(`
import hashlib,io,json,runpy,tempfile,zipfile
from pathlib import Path
from PIL import Image
adapt=runpy.run_path('scripts/e2-workshop.py')['adapt']
with tempfile.TemporaryDirectory() as folder:
    assets=Path(folder)
    for name in ('models/block','blockstates','textures/block'):
        (assets/name).mkdir(parents=True)
    def write(path,payload):
        path.write_text(json.dumps(payload))
    def png(color):
        out=io.BytesIO()
        Image.new('RGBA',(16,16),color).save(out,format='PNG')
        return out.getvalue()
    jar=assets/'sample.jar'
    with zipfile.ZipFile(jar,'w') as z:
        def add(path,data):
            z.writestr('assets/'+path,data if isinstance(data,bytes) else json.dumps(data))
        for ns in ('forestry','thaumcraft'):
            add(ns+'/textures/blocks/blue.png',png('blue'))
        add('forestry/blockstates/candle.json',dict(variants={'facing=east,state=on':dict(model='forestry:lit',y=90)}))
        add('forestry/models/block/lit.json',dict(parent='forestry:block/candle',textures=dict(candle_stump='forestry:blocks/blue')))
        element={'from':[7,0,7],'to':[9,10,9],'faces':{'north':dict(texture='candle_stump',tintindex=0)}}
        add('forestry/models/block/candle.json',dict(elements=[element],textures=dict(particle='#candle_stump')))
        add('forestry/blockstates/pods/dates.json',dict(variants={'age=2,facing=east':dict(model='forestry:pods/dates_2',y=270)}))
        add('forestry/models/block/pods/dates_2.json',dict(parent='block/cocoa_age2_s',textures=dict(cocoa='forestry:blocks/blue')))
        add('thaumcraft/blockstates/infernal_furnace.json',dict(variants={'facing=east':dict(model='thaumcraft:solid')}))
        add('thaumcraft/models/block/solid.json',dict(elements=[{'from':[0]*3,'to':[16]*3,'faces':{'up':dict(texture='#all')}}],textures=dict(all='thaumcraft:blocks/blue')))
        add('thaumcraft/blockstates/effect_glimmer.json',dict(defaults=dict(model='thaumcraft:empty'),variants=dict(normal=[{}])))
        add('thaumcraft/models/block/empty.json',dict(elements=[{'from':[0]*3,'to':[0]*3,'faces':{'up':dict(texture='missingtexture')}}]))
        add('thaumcraft/blockstates/loot_crate_rare.json',dict(defaults=dict(model='thaumcraft:rare'),variants=dict(normal=[{}])))
        add('thaumcraft/models/block/rare.json',dict(parent='thaumcraft:block/base',textures=dict(all='thaumcraft:blocks/blue')))
        add('thaumcraft/models/block/base.json',dict(parent='block/cube_all',textures=dict(all='thaumcraft:blocks/unused')))
    rows={'test:'+name:dict(legacy=key,variant=meta) for name,key,meta in [
          ('pod','forestry:pods.dates',11),('candle','forestry:candle',1),
          ('crate','thaumcraft:loot_crate_rare',0),('light','thaumcraft:effect_glimmer',0)]}
    rows['test:furnace']=dict(legacy='thaumcraft:infernal_furnace',variant=5,family='plant')
    traits={key:{} for key in rows}
    sha=hashlib.sha256(jar.read_bytes()).hexdigest()
    for ns in ('forestry','thaumcraft'):
        adapt(jar,rows,traits,assets,write,dict(namespace=ns,sha256=sha))
    assert all(row['workshop'] and row['original']['archiveSha256']==sha for row in rows.values())
    def model(name):
        return json.loads((assets/'models/block'/(name+'.json')).read_text())
    assert model('crate')['textures']['all']=='forge_unification:block/source_'+hashlib.sha256(png('blue')).hexdigest()
    assert rows['test:furnace']['family']==traits['test:furnace']['surface']=='joinery'
    assert model('light')==dict(parent='minecraft:block/block',textures={})
    assert traits['test:light']['light']==rows['test:light']['light']==15
    assert traits['test:light']['surface']=='plant'
    assert rows['test:light']['family']=='plant'
    assert rows['test:candle']['family']==traits['test:candle']['surface']=='plant'
    assert rows['test:candle']['light']==14
    assert model('candle')['elements'][0]['faces']['north']==dict(texture='#candle_stump')
    assert json.loads((assets/'blockstates/pod.json').read_text())['variants']['']['y']==270
    assert model('pod')['elements'][0]['from']==[4,3,7]
`);
});

test('Extra Utilities decorative metadata, animated fan faces and fluid trash can use verified slots',()=>{
    check(`
import runpy
e=runpy.run_path('scripts/e2-workshop.py')['extra']
assert e('decorativesolid',2)['textures']==dict(all='connected/stoneslab')
assert e('decorativesolid',3)['textures']==dict(all='connected/stoneburnt')
assert e('decorativesolidwood',1)['textures']==dict(all='connected/magical_wood')
assert e('passivegenerator',0)['elements'][0]['to']==[16,4,16]
fire=e('passivegenerator',5)
assert len(fire['elements'])==5 and set(fire['elements'][-1]['faces'])=={'up','down'}
assert 'fan_spinning' in fire['textures']
assert 'fan_spinning_small' in e('passivegenerator',3)['textures']
assert 'trashcan_top_fluid' in e('trashcanfluid',2)['textures']
assert e('machine',11) is None
`);
});
