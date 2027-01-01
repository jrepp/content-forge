// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('furniture art selects source-authored empty and default model states',()=>{
    const check=spawnSync(uvCommand,[...uvPython,'-c',`
import hashlib, io, json, pathlib, runpy, tempfile, zipfile
from PIL import Image

adapter=runpy.run_path('scripts/e2-furniture-art.py')['adapt']
def obj(rows):
    lines=[]; index=0
    for group,material in rows:
        lines += [f'o {group}',f'usemtl {material}']
        if index==0:
            lines += ['v 0 0 0','v 0 1 0','v 0 1 1','v 0 0 1','vt 0 0','vt 1 0','vt 1 1','vt 0 1']
        lines += [f'f 1/1 2/2 3/3 4/4']; index += 1
    return '\\n'.join(lines)+'\\n'
def mtl(rows):
    return '\\n'.join(f'newmtl {name}\\nmap_Kd {ref}' for name,ref in rows.items())+'\\n'
def png(color):
    data=io.BytesIO(); Image.new('RGBA',(16,16),color).save(data,format='PNG'); return data.getvalue()
textures={
 'assets/bibliocraft/textures/paintings/canvas.png':png((80,40,20,255)),
 'assets/bibliocraft/textures/models/typewriter11.png':png((20,20,20,255)),
 'assets/bibliocraft/textures/models/typewriter14.png':png((40,40,40,255)),
 'assets/bibliocraft/textures/models/typewriter_paper_1.png':png((80,80,80,255)),
 'assets/bibliocraft/textures/models/typewriter_paper_2.png':png((90,90,90,255)),
 'assets/bibliocraft/textures/models/typewriter_paper_blank.png':png((255,255,255,255)),
 'assets/bibliocraft/textures/models/paneler.png':png((100,70,40,255)),
 'assets/bibliocraft/textures/models/typesettingtable.png':png((150,30,50,255)),
}
models={
 'clock':([(g,'wood') for g in ['largeClock','smallClock','face','itemhardware','hour']],{'wood':'minecraft:blocks/planks_oak'}),
 'sign':([(g,'wood') for g in ['front','sign','feetTop','feetBottom']],{'wood':'minecraft:blocks/planks_oak'}),
 'printpress':([(g,'wood') for g in ['press','bed','bed_item','arm_item','book1']],{'wood':'minecraft:blocks/planks_oak'}),
 'paintpress':([(g,'wood') for g in ['base','lid','lid_item','painting']],{'wood':'minecraft:blocks/planks_oak'}),
 'paintingframe':([('canvas','canvas'),('back','wood'),('flatTop','wood'),('fancyTop','wood')],
   {'wood':'minecraft:blocks/planks_oak','canvas':'bibliocraft:paintings/canvas'}),
 'desk':([(g,'wood' if g not in ('bookOpen','carpet') else 'stuff') for g in
   ['candle','pen','deskTopRight','deskTopLeft','legLeft','legRight','shelfSingle','bookOpen','carpet']],
   {'wood':'minecraft:blocks/planks_oak','stuff':'bibliocraft:models/desk_books'}),
 'paneler':([(g,'Base' if g=='wood' else ('tools' if g=='paneler' else 'panels')) for g in
   ['wood','paneler','panel1','panel2','panel3','panel4','panel5','panel6','panel7','panel8']],
   {'Base':'minecraft:blocks/planks_oak','tools':'bibliocraft:models/paneler','panels':'minecraft:models/typewriter_paper_blank'}),
 'typewriter':([(g,'Default' if g in ('base','slide') else ('paper1' if g=='paperLine1' else 'paper2')) for g in
   ['base','slide','paperLine1','paperLine2']],
   {'Default':'bibliocraft:models/typewriter0','paper1':'bibliocraft:models/typewriter_paper_1','paper2':'bibliocraft:models/typewriter_paper_2'}),
 'typesettingtable':([('base','Default'),('bookRed','Default')],
   {'Default':'bibliocraft:models/typesettingtable'}),
 'cookiejar':([('jar','glass'),('lid','lid'),('cookie001','cookies'),('cookie002','cookies')],
   {'glass':'minecraft:blocks/glass','lid':'minecraft:blocks/iron_block','cookies':'minecraft:items/cookie'}),
}
archive_bytes=io.BytesIO()
with zipfile.ZipFile(archive_bytes,'w') as archive:
    for stem,(groups,materials) in models.items():
        archive.writestr(f'assets/bibliocraft/models/block/{stem}.obj',obj(groups))
        archive.writestr(f'assets/bibliocraft/models/block/{stem}.mtl',mtl(materials))
    for name,data in textures.items(): archive.writestr(name,data)
forestry_bytes=io.BytesIO()
with zipfile.ZipFile(forestry_bytes,'w') as archive:
    model={'textures':{'particle':'forestry:blocks/cocoons/cocoon_early','0':'forestry:blocks/cocoons/cocoon_early'},
           'elements':[{'from':[6,5,6],'to':[10,12,10],'faces':{'north':{'texture':'#0','uv':[0,0,4,7]}}}]}
    archive.writestr('assets/forestry/models/block/cocoon_early.json',json.dumps(model))
    archive.writestr('assets/forestry/textures/blocks/cocoons/cocoon_early.png',png((220,210,190,255)))
with tempfile.TemporaryDirectory() as temp:
    root=pathlib.Path(temp); assets=root/'assets'; (assets/'textures/block').mkdir(parents=True)
    biblio_path=root/'biblio.jar'; biblio_path.write_bytes(archive_bytes.getvalue())
    forestry_path=root/'forestry.jar'; forestry_path.write_bytes(forestry_bytes.getvalue())
    rows={
      'forge_unification:flat':{'legacy':'bibliocraft:paintingframeflat','variant':1,'placements':{'bibliocraft:paintingframeflat@1':2}},
      'forge_unification:fancy':{'legacy':'bibliocraft:paintingframefancy','variant':3,'placements':{'bibliocraft:paintingframefancy@3':1}},
      'forge_unification:desk':{'legacy':'bibliocraft:desk','variant':3,'placements':{'bibliocraft:desk@3':2}},
      'forge_unification:paneler':{'legacy':'bibliocraft:furniturepaneler','variant':0,'placements':{'bibliocraft:furniturepaneler@0':1}},
      'forge_unification:typewriter11':{'legacy':'bibliocraft:typewriter','variant':11,'placements':{'bibliocraft:typewriter@11':1}},
      'forge_unification:typewriter14':{'legacy':'bibliocraft:typewriter','variant':14,'placements':{'bibliocraft:typewriter@14':1}},
      'forge_unification:typesetting':{'legacy':'bibliocraft:typesettingtable','variant':0,'placements':{'bibliocraft:typesettingtable@0':1}},
      'forge_unification:cookiejar':{'legacy':'bibliocraft:cookiejar','variant':0,'placements':{'bibliocraft:cookiejar@0':1}},
      'forge_unification:printingpress':{'legacy':'bibliocraft:printingpress','variant':0},
      'forge_unification:paintingpress':{'legacy':'bibliocraft:paintingpress','variant':0},
      'forge_unification:clock':{'legacy':'bibliocraft:clock','variant':2,'placements':{'bibliocraft:clock@2':1}},
      'forge_unification:sign':{'legacy':'bibliocraft:fancysign','variant':0,'placements':{'bibliocraft:fancysign@0':1}},
      'forge_unification:unsupported':{'legacy':'bibliocraft:paintingframeborderless','variant':6,'placements':{'bibliocraft:paintingframeborderless@6':1}},
      'forge_unification:cocoon':{'legacy':'forestry:cocoon','variant':0,'placements':{'forestry:cocoon@0':28}},
    }
    traits={key:{} for key in rows}
    def write(path,value):
        path.parent.mkdir(parents=True,exist_ok=True); path.write_text(json.dumps(value))
    biblio_spec={'namespace':'bibliocraft','sha256':'a'*64}
    forestry_spec={'namespace':'forestry','sha256':'b'*64}
    adapter(biblio_path,{k:v for k,v in rows.items() if v['legacy'].startswith('bibliocraft:')},traits,assets,write,biblio_spec)
    adapter(forestry_path,{k:v for k,v in rows.items() if v['legacy'].startswith('forestry:')},traits,assets,write,forestry_spec)
    for key in ['flat','fancy','desk','paneler','typewriter11','typewriter14','typesetting','cookiejar','cocoon']:
        assert rows['forge_unification:'+key].get('furniture_art'), key
    assert not rows['forge_unification:unsupported'].get('furniture_art')
    for key,groups in {'clock':['face','itemhardware','smallClock'],'sign':['front','sign'],
                       'printingpress':['arm_item','bed_item','press'],'paintingpress':['base','lid_item']}.items():
        original=rows['forge_unification:'+key]['original']
        assert original['groups']==groups and original['pose']=='idle'
        states=json.loads((assets/'blockstates'/(key+'.json')).read_text())['variants']
        assert sorted(v['y'] for v in states.values())==[0,90,180,270]
    for key,prefix,wood in [('flat','flat','minecraft:block/spruce_planks'),('fancy','fancy','minecraft:block/jungle_planks')]:
        entry=rows['forge_unification:'+key]; target=key
        assert entry['original']['archiveSha256']==biblio_spec['sha256']
        assert any(group.startswith(prefix) for group in entry['original']['groups'])
        body=json.loads((assets/'models/block'/(target+'.json')).read_text())
        assert body['textures']['wood']==wood
        states=json.loads((assets/'blockstates'/(target+'.json')).read_text())['variants']
        assert set(states)=={f'turn={turn}' for turn in range(4)}
        assert [states[f'turn={turn}']['y'] for turn in range(4)]==[0,90,180,270]
    desk_entry=rows['forge_unification:desk']['original']
    desk=desk_entry['groups']
    assert set(desk)=={'candle','pen','deskTopRight','deskTopLeft','legLeft','legRight','shelfSingle'}
    assert desk_entry['wood']=='minecraft:block/jungle_planks'
    paneler=rows['forge_unification:paneler']['original']['groups']
    assert set(paneler)=={'wood','paneler'}
    for key,color in [('typewriter11',11),('typewriter14',14)]:
        entry=rows['forge_unification:'+key]; target=key
        assert set(entry['original']['groups'])=={'base','slide','paperLine1'}
        assert entry['original']['paperWriteCount']==0 and entry['original']['colorVariant']==color
        assert entry['original']['textures']==[f'bibliocraft:models/typewriter{color}',
                                                'bibliocraft:models/typewriter_paper_blank']
        body=json.loads((assets/'models/block'/(target+'.json')).read_text())
        expected='source_'+hashlib.sha256(textures[f'assets/bibliocraft/textures/models/typewriter{color}.png']).hexdigest()
        assert body['textures']['Default']=='forge_unification:block/'+expected
        blank='source_'+hashlib.sha256(textures['assets/bibliocraft/textures/models/typewriter_paper_blank.png']).hexdigest()
        assert body['textures']['paper1']=='forge_unification:block/'+blank
    typesetting=json.loads((assets/'models/block/typesetting.json').read_text())
    assert typesetting['textures']['Default'].startswith('forge_unification:block/source_')
    assert typesetting['textures']['Default']!='minecraft:block/oak_planks'
    assert set(rows['forge_unification:cookiejar']['original']['groups'])=={'jar','lid'}
    cocoon=rows['forge_unification:cocoon']
    assert cocoon['original']['archiveSha256']==forestry_spec['sha256']
    assert (assets/'models/block/cocoon.json').is_file()
`],{cwd:process.cwd(),env:process.env,encoding:'utf8'});
    assert.equal(check.status,0,check.stderr||check.stdout);
});
