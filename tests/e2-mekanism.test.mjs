// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('Mekanism static models preserve saved metadata, machine faces, glass and invisible bounds',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import hashlib, io, json, runpy, tempfile, zipfile
from pathlib import Path
from PIL import Image
driver=runpy.run_path('scripts/e2-adapters.py')
adapt=driver['adapt']
spec=next(s for s in driver['definitions']() if s['namespace']=='mekanism')
adapt.__globals__['definitions']=lambda:[spec]
with tempfile.TemporaryDirectory() as temp:
    root=Path(temp)
    (root/'textures/block').mkdir(parents=True)
    (root/'jars').mkdir()
    jar=root/'jars'/spec['archive']
    refs={}
    mek=runpy.run_path('scripts/e2-mekanism.py')
    with zipfile.ZipFile(jar,'w') as archive:
        def doc(name,body):
            archive.writestr('assets/mekanism/'+name+'.json',json.dumps(body))
        for i,stem in enumerate(('OsmiumOre','CopperOre','TinOre','steel','front','glass','casing')):
            buf=io.BytesIO()
            Image.new('RGB',(16,16),(10,i,120)).save(buf,format='PNG')
            archive.writestr('assets/mekanism/textures/blocks/'+stem.lower()+'.png',buf.getvalue())
            refs[stem]='forge_unification:block/source_'+hashlib.sha256(buf.getvalue()).hexdigest()
        doc('models/block/basic_cube',dict(parent='block/cube_all'))
        doc('blockstates/oreblock',dict(defaults=dict(model='mekanism:basic_cube'),
            variants=dict(type={name:dict(textures=dict(all='mekanism:blocks/'+name.title()+'Ore'))
                                for name in ('osmium','copper','tin')})))
        def state(name,model,**textures):
            doc('blockstates/'+name,dict(defaults=dict(model='mekanism:'+model,
                textures={key:'mekanism:blocks/'+path for key,path in textures.items()})))
        state('structural_glass','basic_cube',all='glass')
        state('boiler_casing','basic_cube',all='casing')
        state('boundingblock','nothing')
        doc('models/block/nothing',dict(textures=dict(particle='mekanism:blocks/steel')))
        for tier,stem in zip(mek['TIERS'],['steel','front','glass','casing']):
            state('bin_'+tier,'basic_cube',all=stem)
        for recipe in mek['RECIPES']:
            state('basic_factory_'+recipe,'basic_cube',all='front' if recipe=='infusing' else 'steel')
        state('logistical_sorter','logistical_sorter',all='steel',front='front')
        faces=dict(east=dict(texture='#side',uv=[1,2,3,4]),north=dict(texture='#front'))
        doc('models/block/logistical_sorter',dict(textures=dict(side='#all'),
            elements=[{'from':[0,0,0],'to':[16,10,16],'faces':faces}]))
    spec['sha256']=hashlib.sha256(jar.read_bytes()).hexdigest()
    rows={}
    for key,meta in [('oreblock',0),('oreblock',1),('oreblock',2),('basicblock',10),('basicblock2',7),
                     ('machineblock',15),('boundingblock',0),('glowpanel',0),('machineblock',5),('basicblock',6)]:
        rows['forge_unification:'+key+str(meta)]=dict(legacy='mekanism:'+key,variant=meta,
            shape='cube',placements={'mekanism:'+key+'@'+str(meta):1})
    traits={key:{} for key in rows}
    out={}
    palettes={}
    def write(path,body):
        (palettes if path.parent.name=='blockstates' else out)[path.stem]=body
    report=adapt(root/'lab',rows,traits,root,write)
    assert report['adapters'][0]['unhandledIds']==1
    assert len(out)==7+64*2
    for i,stem in enumerate(['OsmiumOre','CopperOre','TinOre']):
        assert out['oreblock'+str(i)]['textures']['all']==refs[stem]
    assert out['basicblock10']['textures']['all']==refs['glass']
    assert out['basicblock27']['textures']['all']==refs['casing']
    assert traits['forge_unification:basicblock10']['surface']=='glass'
    assert out['boundingblock0']['parent']=='minecraft:block/block'
    assert out['machineblock15']['elements'][0]['faces']==faces
    assert out['machineblock15']['textures']['side']==refs['steel']
    assert out['machineblock15']['textures']['front']==refs['front']
    assert 'glowpanel0' not in out
    assert out['basicblock6_part_13']['textures']['all']==refs['casing']
    assert out['machineblock5_part_28']['textures']['all']==refs['front']
    assert palettes['basicblock6']['variants']['part=13']==dict(model='forge_unification:block/basicblock6_part_13',y=90)
    for row in rows.values():
        if row['legacy']!='mekanism:glowpanel':
            assert row['mekanism'] and row['original']['archiveSha256']==spec['sha256']
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('Mekanism tile selector isolates dimensions and reconstructs transmitter ends across chunk borders',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
from pathlib import Path
import runpy,json
mek=runpy.run_path('scripts/e2-mekanism.py')
visual=mek['saved_visual']
assert visual(dict(id='mekanism:bin',tier=3,facing=5))==13
assert visual(dict(id='mekanism:induction_cell',tier=1,facing=1))==4
assert visual(dict(id='mekanism:ultimate_smelting_factory',recipeType=7,facing=3))==30
assert visual(dict(id='mekanism:resistive_heater',isActive=True,facing=4))==7
for broken in [dict(id='mekanism:induction_provider',tier=4),dict(id='mekanism:smelting_factory',recipeType=9,facing=3)]:
    try: visual(broken)
    except ValueError: continue
    raise AssertionError('invalid selector accepted')
collector=mek['SavedVisuals']()
world=Path('primary')
def add(name,x,dimension=world,**extra):
    collector.add(dimension,dict(id='mekanism:'+name,x=x,y=14,z=-1,ownerUUID='private',**extra))
add('thermodynamic_conductor',15,tier=2,connection4=3)
add('resistive_heater',14,facing=3)
add('thermal_evaporation_valve',16)
add('thermodynamic_conductor',15,Path('other'),tier=0)
add('restrictive_transporter',-1,connection0=2,connection5=3)
add('logistical_transporter',0)
add('glow_panel',3)
rows=list(collector.rows())
assert len(rows)==4
assert (world/'furnishings',[15,14,-1,160,'mekanism']) in rows
assert (Path('other/furnishings'),[15,14,-1,0,'mekanism']) in rows
assert (world/'furnishings',[-1,14,-1,1,'mekanism']) in rows
assert 'private' not in str(rows)
def read(file):
    assert file=='blockstates/thermodynamic_conductor_elite.json'
    return json.dumps(dict(defaults=dict(model='mekanism:transmitter_small.obj.mek',textures={'#center':'center','#side':'side'})))
for mask in range(64):
    body=mek['transmitter'](read,lambda ref:ref,'thermodynamic_conductor',128+mask)
    assert len(body['elements'])==1+mask.bit_count()
    for side,axis in enumerate([1,1,2,2,0,0]):
        found=any(e['to' if side%2 else 'from'][axis]==(16 if side%2 else 0) for e in body['elements'])
        assert found==bool(mask&(1<<side))
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
