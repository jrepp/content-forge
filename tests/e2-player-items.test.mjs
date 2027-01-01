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
boots=definitions['tconstruct:slime_boots@1']
helmet=definitions['mekanismtools:osmiumhelmet']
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
        for row in [tool,food,boots,helmet]:
            jar.writestr('assets/'+row['source'].split(':')[0]+'/textures/items/'+row['sprite']+'.png',data)
    for row in [tool,food,boots,helmet]:
        row.update(archive=archive.name,archiveSha256='0'*64,iconSha256=hashlib.sha256(data).hexdigest())
    p['stage'].__globals__['definitions']=lambda:{r['source']:r for r in [tool,food,boots,helmet]}
    assert p['available'](root)=={}
    rejected(lambda:p['stage'](root,root))
    assert not (root/'player-icons').exists()
    for row in [tool,food,boots,helmet]:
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
    worn=n.parse_nbt('{id:"mekanismtools:osmiumhelmet",Slot:103b,Count:1b,Damage:51s,tag:{energy:42}}')
    assert migrate(worn,counts) and worn['Slot']==103 and worn['tag']==n.parse_nbt('{Damage:51,energy:42}')
    slime=n.parse_nbt('{id:"tconstruct:slime_boots",Slot:101b,Count:1b,Damage:1s}')
    assert not migrate(slime,Counter()) and slime['Damage']==1
    slime['Slot']=n.Byte(100)
    assert migrate(slime,counts) and slime['Slot']==100 and 'tag' not in slime
    assert counts['equippedStacks']==2 and slime['id']=='forge_unification:'+boots['id']
    with Image.open(io.BytesIO(p['sprite'](root,boots))) as icon:
        assert icon.getpixel((0,0))==(116,197,0,255)
    specs=c['stored_items'](counts)
    assert specs[tool['id']]['single'] and not specs[food['id']]['single']
    (world/'recovered-items.json').write_text(json.dumps(specs))
    assets=home/'assets'
    for path in ['models/item','textures/block']:(assets/path).mkdir(parents=True)
    labels={}
    assert g(home,None,assets,lambda target,obj:target.write_text(json.dumps(obj)),labels)==[]
    assert labels['item.forge_unification.'+food['id']]=='Rice'
    assert (assets/'textures/block'/('source_'+tool['iconSha256']+'.png')).read_bytes()==data
    assert len(list((assets/'textures/block').glob('*.png')))==2
    model=json.loads((assets/'models/item'/(tool['id']+'.json')).read_text())
    assert model['parent']=='minecraft:item/handheld'
    next((root/'player-icons').glob('*.png')).write_bytes(b'corrupt')
    rejected(lambda:p['available'](root))
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('equipment models use verified private geometry and a padded source atlas',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import hashlib, io, json, runpy, tempfile, zipfile
from pathlib import Path
from unittest.mock import patch
from PIL import Image
p=runpy.run_path('scripts/e2-player-items.py')
source='mekanism:freerunners@0'
item=p['definitions']()[source]
assert item['equipment']=='feet'
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp).resolve()
    jar=root/'fixture.jar'
    buf=io.BytesIO()
    Image.new('RGB',(64,32),'blue').save(buf,'PNG')
    with zipfile.ZipFile(jar,'w') as z:
        z.writestr('assets/mekanism/render/freerunners.png',buf.getvalue())
    item.update(archive=jar.name,archiveSha256=hashlib.sha256(jar.read_bytes()).hexdigest(),
                iconSha256=hashlib.sha256(buf.getvalue()).hexdigest())
    p['stage'].__globals__['definitions']=lambda:{source:item}
    part='''iconst_0
iconst_0
ModelRenderer."<init>":
iconst_0
iconst_1
iconst_2
iconst_1
iconst_2
iconst_3
ModelRenderer.func_78789_a:
iconst_0
iconst_0
iconst_0
ModelRenderer.func_78793_a:
iconst_0
iconst_0
iconst_0
Method setRotation:
'''
    with patch('subprocess.run') as process:
        process.return_value.stdout=part*5
        try: p['geometry'](jar,source)
        except ValueError: pass
        else: raise AssertionError('partial renderer accepted')
        process.return_value.stdout=part*6
        item['modelSha256']=hashlib.sha256(p['geometry'](jar,source)).hexdigest()
        p['stage'](root,root)
    ready=p['available'](root)[source]
    model=p['model'](root,ready)
    assert len(model['elements'])==6
    assert model['elements'][0]['faces']['north']['uv']==[.75,.75,1,1.25]
    with Image.open(io.BytesIO(p['sprite'](root,ready))) as atlas:
        assert atlas.size==(64,64)
        assert atlas.getpixel((0,31))==(0,0,255,255) and atlas.getpixel((0,32))==(0,0,0,0)
    next((root/'player-icons').glob('*.json')).write_text('{}')
    try: p['available'](root)
    except ValueError: pass
    else: raise AssertionError('modified renderer accepted')
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('opt-in archive carriers preserve exact inactive NBT and honor equipment slots',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
from collections import Counter
from copy import deepcopy
import hashlib, io, json, runpy, tempfile, zipfile
from pathlib import Path
from PIL import Image
import nbtlib as n
p=runpy.run_path('scripts/e2-player-items.py')
c=runpy.run_path('scripts/e2-convert.py')
defs=p['definitions']()
pants=defs['conarm:leggings']
bits=defs['chiselsandbits:block_bit@0']
barrel=defs['rustic:barrel@0']
guide=defs['patchouli:guide_book@0']
assert pants['label'].startswith('Recovered') and pants['equipment']=='legs'
assert bits['label'].startswith('Archived')
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp).resolve()
    jar=root/'test.jar'
    with zipfile.ZipFile(jar,'w') as z:
        for row in (pants,guide):
            for i,(ref,_) in enumerate(row['layers']):
                buf=io.BytesIO()
                Image.new('RGBA',(16,16),(0,0,i,255)).save(buf,'PNG')
                z.writestr('assets/'+ref+'.png',buf.getvalue())
                row['layers'][i]=(ref,hashlib.sha256(buf.getvalue()).hexdigest())
    for row in (pants,bits,barrel,guide):
        row.update(archive=jar.name,archiveSha256=hashlib.sha256(jar.read_bytes()).hexdigest())
    p['stage'].__globals__['definitions']=lambda:{r['source']:r for r in [pants,bits,barrel,guide]}
    default=root/'default'
    default.mkdir(mode=0o700)
    p['stage'](default,root)
    assert p['available'](default)=={}
    p['stage'](root,root,archives=True)
    icons=p['available'](root)
    registered={c['legacy_id']('rustic:barrel',0)}
    def recover(item, counts):
        return c['player_stack'](item,counts,registered,icons)
    old=n.parse_nbt('{id:"conarm:leggings",Damage:17s,Slot:101b,Count:1b,tag:{TinkerData:{},Stats:{Defense:10f,Toughness:2f,Durability:25},display:{Name:"Old"},ench:[{id:3s,lvl:1s}]},ForgeCaps:{test:7L}}')
    bad=deepcopy(old)
    bad['Slot']=n.Byte(102)
    assert not recover(bad,Counter()) and bad['id']=='conarm:leggings'
    counts=Counter()
    new=deepcopy(old)
    assert recover(new,counts) and new['Slot']==101 and new['Damage']==0
    assert set(new['tag'])=={'ContentForgeArchive','ContentForgeWear'} and new['tag']['ContentForgeWear']==17
    new['tag']['ContentForgeWear']=n.Int(24)
    assert c['unpack_carrier'](new,icons)==old
    stored=c['stored_items'](counts)
    assert counts['activeTinkerStacks']==counts['equippedStacks']==1 and not counts['archiveCarrierStacks']
    assert not counts['playerIconStacks']
    with Image.open(io.BytesIO(p['sprite'](root,stored[pants['id']]))) as image:
        assert image.getpixel((0,0))==image.getpixel((11,9))==(0,0,2,255)
    broken=deepcopy(old)
    broken['tag']['Stats']['Broken']=n.Byte(1)
    assert recover(broken,counts) and broken['tag']['ContentForgeWear']==25
    assert counts['brokenTinkerStacks']==counts['activeTinkerStacks']==1
    for bad in [n.Float(float('nan')),n.Float(-2),n.Float(5000),n.String('10')]:
        invalid=deepcopy(old)
        invalid['tag']['Stats']['Defense']=bad
        assert not recover(invalid,Counter())
    tool=n.parse_nbt('{id:"tconstruct:hammer",Damage:2s,tag:{TinkerData:{},Stats:{Attack:4f,AttackSpeedMultiplier:2f,MiningSpeed:9f,HarvestLevel:2,Durability:50}}}')
    assert c['tinker_wear'](tool)==2
    tool['tag']['Stats']['HarvestLevel']=n.Int(10)
    assert c['tinker_wear'](tool) is None
    pieces=n.parse_nbt('{id:"chiselsandbits:block_bit",Slot:4b,Count:3b,Damage:0s,tag:{id:42}}')
    assert recover(pieces,counts)
    pieces['Count']=n.Byte(2)
    restored=c['unpack_carrier'](pieces,icons)
    assert restored['Count']==2 and restored['tag']['id']==42
    pieces['Count']=n.Byte(4)
    try: c['unpack_carrier'](pieces,icons)
    except ValueError: pass
    else: raise AssertionError('quantity inflation')
    assert not recover(n.parse_nbt('{id:"patchouli:guide_book",Slot:0b,Count:1b}'),Counter())
    assert not recover(n.parse_nbt('{id:"unknown:tool",Slot:0b,Count:1b}'),Counter())
    block=n.parse_nbt('{id:"rustic:barrel",Damage:0s,Count:4b,Slot:2b}')
    assert recover(block,counts) and block['id'] in registered and 'tag' not in block
    assert counts['plainMaterialStacks']==1 and counts['archiveCarrierStacks']==1
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('Glow Panels carry dye on the existing block item and select matching source-colored models',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import io, runpy, tempfile
from collections import Counter
from pathlib import Path
import nbtlib as n
from PIL import Image
c=runpy.run_path('scripts/e2-convert.py')
p=runpy.run_path('scripts/e2-player-items.py')
f=runpy.run_path('scripts/e2-field-models.py')
key='mekanism:glowpanel'
registered=c['legacy_id'](key,0)
icons=p['definitions']()
old=n.parse_nbt('{id:"mekanism:glowpanel",Slot:3b,Count:4b,Damage:2s}')
counts=Counter()
assert not c['player_stack'](old,Counter(),{'other'},icons)
assert c['player_stack'](old,counts,{registered},icons)
assert old['id']==registered and old['Slot']==3 and old['Count']==4 and old['Damage']==0
assert old['tag']==n.parse_nbt('{CustomModelData:3}')
assert counts==Counter(glowPanelStacks=1) and not c['stored_items'](counts)
tagged=n.parse_nbt('{id:"mekanism:glowpanel",Slot:3b,Count:4b,Damage:2s,tag:{data:1}}')
assert not c['player_stack'](tagged,Counter(),{registered},icons) and tagged['tag']['data']==1
with tempfile.TemporaryDirectory() as temp:
    root=Path(temp)
    (root/'textures/block').mkdir(parents=True)
    atlas=io.BytesIO()
    Image.new('RGBA',(32,32),(150,150,150,255)).save(atlas,'PNG')
    out={}
    name=registered.split(':')[1]
    spec={}
    f['fixtures'](registered,dict(legacy=key),spec,root,lambda path,obj:out.update({path.relative_to(root).as_posix():obj}),atlas.getvalue())
    assert spec['light']==15 and spec['surface']=='glow_panel'
    assert len(out['blockstates/'+name+'.json']['variants'])==96
    item=out['models/item/'+name+'.json']
    assert item['parent']=='forge_unification:block/'+name and len(item['overrides'])==16
    for dye,override in enumerate(item['overrides']):
        assert override['predicate']=={'custom_model_data':dye+1}
        sub=out['models/'+override['model'].split(':')[1]+'.json']
        path=root/'textures'/(sub['textures']['layer0'].split(':')[1]+'.png')
        with Image.open(path) as icon,Image.open(root/'textures/block'/('glow_face_'+str(dye)+'.png')) as face:
            assert icon.getpixel((0,0))==(150,150,150,255)
            assert icon.getpixel((8,8))[:3]==face.getpixel((8,8))
            if dye==2: assert face.getpixel((8,8))==(0,170,0)
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
