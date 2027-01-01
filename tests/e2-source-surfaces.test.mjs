// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('source surfaces preserve axes, plant ages, machine faces and missing variants',()=>{
    const check=spawnSync(uvCommand,[...uvPython,'-c',`
import runpy
resolve=runpy.run_path('scripts/e2-source-surfaces.py')['resolve']
describe=runpy.run_path('scripts/e2-surfaces.py')['describe']
def source(name,**options):
    return name
def model(name):
    if name in ('inputhatch','outputhatch','fluidinputhatch','fluidoutputhatch','powerbattery','structuremachine'):
        return dict(parent='block/cube_all', textures=dict(all='libvulpes:blocks/'+name.upper()))
    if name=='base_block':
        return dict(textures=dict(north='industrialforegoing:blocks/base/side', up='industrialforegoing:blocks/base/top'))
    if name=='tree_fluid_extractor':
        return dict(parent='industrialforegoing:block/base_block', textures=dict(south='industrialforegoing:blocks/tree_fluid_extractor_back'))
    if name=='light':
        return dict(elements=[])
def material(name,meta):
    state={}
    return resolve(name,meta,source,model,state),state
for i,axis in enumerate([dict(x=90,y=90),{},dict(x=90)]):
    body,state=material('thaumcraft:log_greatwood',i)
    assert state==axis and body['textures']['end'].endswith('_top')
for age in range(8):
    plant,_=material('extrautils2:enderlilly',age)
    assert plant['textures']['cross'].endswith('_'+str(age))
assert material('extrautils2:enderlilly',8)[0] is None
assert material('enderio:block_electric_light',3)[0]['textures']['face'].endswith('_off')
assert not material('enderio:block_electric_light',11)[0]['textures']['face'].endswith('_off')
for i,turn in enumerate((0,180,270,90)):
    for offset,kind in ((3,'dry'),(7,'wet')):
        log,state=material('ic2:rubber_wood',i+offset)
        assert state==dict(y=turn) and log['textures']['front'].endswith(kind+'_front')
    key='industrialforegoing:tree_fluid_extractor'
    body,state=material(key,i+2)
    assert describe(key,i+2)['family']=='panel'
    assert state==dict(y=turn) and body['textures']['up']=='blocks/base/top'
    assert body['textures']['south']=='blocks/tree_fluid_extractor_back'
assert material('forestry:resources',0)[0]['textures']['all']=='blocks/ores/apatite'
assert material('nuclearcraft:ore',7)[0]['textures']['all']=='blocks/ore_magnesium'
assert material('immersiveengineering:ore',5)[0]['textures']['all']=='blocks/ore_uranium'
assert material('tconstruct:ore',1)[0]['textures']['all']=='blocks/ore_ardite'
for i,name in enumerate(('inputhatch','outputhatch','fluidinputhatch','fluidoutputhatch')):
    for bit in (0,8):
        assert material('libvulpes:hatch',i+bit)[0]['textures']['all']=='blocks/'+name
for meta in (-1,4,7,12,15,16):
    assert material('libvulpes:hatch',meta)[0] is None
assert material('libvulpes:placeholder',0)[0] is None
assert material('libvulpes:structuremachine',0)[0]['textures']['all']=='blocks/structuremachine'
assert material('libvulpes:forgepowerinput',8)[0]['textures']['all']=='blocks/powerbattery'
assert material('libvulpes:ore0',1)[0] is None
assert material('libvulpes:ore0',8)[0]['textures']['all']=='blocks/orerutile'
assert material('advancedrocketry:moonturf',-1)[0] is None
for level in range(8):
    oil,_=material('immersivepetroleum:fluid_crude_oil',level)
    assert oil['elements'][0]['to'][1]==16-level*2
    assert oil['textures']['side']=='blocks/fluid/oil_flow'
assert material('immersivepetroleum:fluid_crude_oil',8)[0] is None
for path,y in [('2/1',270),('-2/1',90),('1/2',0),('0/-2',180)]:
    river,state=material('streams:river/tile.water/'+path,0)
    assert state['y']==y and river['textures']['top']=='minecraft:block/water_flow'
assert material('streams:river/tile.water/0/0',0)[0] is None
assert material('ic2:te',0)[0] is None
assert material('industrialforegoing:unknown',2)[0] is None
`],{encoding:'utf8'});
    assert.equal(check.status,0,check.stderr);
});

test('saved vegetation and processor models flatten local parents and preserve metadata',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import runpy
api=runpy.run_path('scripts/e2-source-surfaces.py')
def model(name):
    if name=='extractor_idle':
        return dict(parent='nuclearcraft:block/processor',textures=dict(front='nuclearcraft:blocks/output'))
    if name=='processor':
        return dict(parent='block/cube',textures=dict(north='#front',front='#front'))
    if name in ('menril_log_filled_bark','menril_log_filled','menril_log'):
        return dict(parent='block/cube_column',textures=dict(side='integrateddynamics:blocks/'+name))
    if name.startswith('candelilla/'):
        return dict(parent='block/crop',textures=dict(crop='gardenstuff:blocks/'+name))
def resolve(key,meta):
    state={}
    return api['resolve'](key,meta,str,model,state),state
machine,state=resolve('nuclearcraft:extractor_idle',5)
assert machine['textures']['north']=='blocks/output' and state=={'y':90}
assert resolve('integrateddynamics:menril_log_filled',14)[0]['textures']['side'].endswith('_bark')
assert resolve('integrateddynamics:menril_log_filled',7)[1]=={'y':270}
assert resolve('mysticalworld:charred_log',4)[1]=={'x':90,'y':90}
assert resolve('mysticalworld:charred_log',3)[0] is None
for age,stage in enumerate([0,1,2,3,3,4,4,5]):
    assert resolve('gardenstuff:candelilla',age)[0]['textures']['crop'].endswith('stage'+str(stage))
for bad in [dict(parent='test:block/root'),dict(parent='block/cube',textures=dict(a='#b',b='#a'))]:
    try:
        api['local_model']('test','root',str,lambda _:bad)
    except ValueError:
        continue
    raise AssertionError('cycle accepted')
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('pressure walls follow saved enum order and graphite uses the original storage model',()=>{
    const check=spawnSync(uvCommand,[...uvPython,'-c',`
import runpy
api=runpy.run_path('scripts/e2-source-surfaces.py')
wall=api['chamber_wall']
variants={}
for name in ('none','center','xedge','yedge','zedge','xmin_ymin_zmin','xmin_ymin_zmax','xmin_ymax_zmax','xmin_ymax_zmin'):
    ref='pneumaticcraft:blocks/'+name
    variants[name]=(dict(model='cube_all',textures=dict(all=ref)) if name in ('none','center')
                    else dict(textures={d:ref+'_'+d for d in 'up down north south east west'.split()}))
doc=dict(defaults=dict(model='cube',textures=dict(particle='pneumaticcraft:blocks/particle')),
         variants=dict(wall_state=variants))
for i,name in enumerate(('none','center','xedge','zedge','yedge','xmin_ymin_zmin','xmin_ymin_zmax','xmin_ymax_zmin','xmin_ymax_zmax')):
    model=wall(i,doc,str)
    assert model['textures']['particle']=='blocks/particle'
    if i<2: assert model['textures']['all']=='blocks/'+name
    else: assert model['textures']['east']=='blocks/'+name+'_east'
assert wall(-1,doc,str) is None and wall(9,doc,str) is None
del variants['zedge']['textures']['east']
try: wall(3,doc,str)
except ValueError: pass
else: raise AssertionError('Missing chamber face')
def resolve(meta):
    return api['resolve']('nuclearcraft:ingot_block',meta,str,lambda name:dict(parent='block/cube_all',textures=dict(all='nuclearcraft:blocks/'+name)),{})
assert resolve(8)['textures']['all']=='blocks/ingot_block_graphite'
assert resolve(7) is None
`],{encoding:'utf8'});
    assert.equal(check.status,0,check.stderr);
});

test('source selectors preserve saved crop age, egg count, grinder facing and core slots',()=>{
    const check=spawnSync(uvCommand,[...uvPython,'-c',`
import runpy
resolve=runpy.run_path('scripts/e2-source-surfaces.py')['saved_visual']
def model(name):
    return dict(textures=dict(wood='blocks/log_big_oak', fruit='mysticalworld:blocks/gall_apple'),elements=[name])
doc=dict(variants={'age=2,facing=west':dict(model='mysticalworld:gall_apple_stage_3',y=90),
                   'count=1':[dict(model='mysticalworld:slime_egg_two')]})
state={}
crop=resolve('mysticalworld:gall_apple_crop',9,str,model,state,doc)
assert state==dict(y=90) and crop['elements']==['gall_apple_stage_3']
assert crop['textures']==dict(wood='minecraft:block/dark_oak_log',fruit='blocks/gall_apple')
assert resolve('mysticalworld:slime_eggs',1,str,model,{},doc)['elements']==['slime_egg_two']
assert resolve('mysticalworld:slime_eggs',4,str,model,{},doc) is None
machine=dict(defaults=dict(textures=dict(up='draconicevolution:blocks/top')),variants=dict(facing=dict(east=dict(y=90))))
assert resolve('draconicevolution:grinder',5,str,None,state,machine)['textures']['up']=='blocks/top'
assert state['y']==90 and resolve('draconicevolution:grinder',1,str,None,state,machine) is None
machine['defaults']['model']='draconicevolution:fusion_crafting_core'
core=resolve(machine['defaults']['model'],0,str,lambda _:dict(elements=[dict(faces=dict(up=dict(texture='up')))]),{},machine)
assert core['elements'][0]['faces']['up']['texture']=='#up'
`],{encoding:'utf8'});
    assert.equal(check.status,0,check.stderr);
});
