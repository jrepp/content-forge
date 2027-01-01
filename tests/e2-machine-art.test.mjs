// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

function check(source){
    const result=spawnSync(uvCommand,[...uvPython,'-c',source],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    return result.stdout;
}

test('Embers state families retain source model, texture and facing variants',()=>{
    const coverage=JSON.parse(check(`
import hashlib, io, json, runpy, tempfile, zipfile
from pathlib import Path
from PIL import Image
adapt=runpy.run_path('scripts/e2-machine-art.py')['adapt']
spec_sources=[('caminite_lever',4,3),('caminite_lever',5,3),('caminite_lever',14,2),
 ('bin',0,1),('caminite_lever',0,1),('caminite_lever',1,1),('caminite_lever',11,1),
 ('caminite_lever',3,1),('caminite_lever',9,1),('ember_activator',0,1),('ember_activator',1,1),
 ('ember_bore',0,1),('item_pump',0,1),('mech_core',0,1)]+[('mech_edge',i,1) for i in range(8)]
with tempfile.TemporaryDirectory() as tmp:
 root=Path(tmp); jar=root/'embers.jar'; assets=root/'assets'; assets.mkdir()
 states={}; models=set(); rows={}; traits={}; placements=0
 for name,meta,count in spec_sources:
  models.add(name); variants=states.setdefault(name,{})
  if name=='mech_edge': state='state='+str(meta); model='mech_edge'
  elif name=='caminite_lever':
   facing=('down_z','east','west','south','north','up_z','up_x','down_x')[meta&7]
   state='facing='+facing+',powered='+str(bool(meta&8)).lower(); model='caminite_lever'+('_off' if not meta&8 else '')
  elif name=='ember_activator': state='top='+str(bool(meta)).lower(); model='activator_'+str(meta)
  else: state='normal'; model=name
  variants[state]={'model':'embers:'+model}
  key='forge_unification:'+name+'_'+str(meta)
  rows[key]={'legacy':'embers:'+name,'variant':meta,'placements':{'fixture':count}}
  traits[key]={}; placements+=count
 # Merge state variants and supply the exact image/model dependency closure.
 with zipfile.ZipFile(jar,'w') as z:
  for name,variants in states.items(): z.writestr('assets/embers/blockstates/'+name+'.json',json.dumps({'variants':variants}))
  all_models={v['model'].split(':')[1] for variants in states.values() for v in variants.values()}
  for model in all_models:
   stem='assets/embers/textures/blocks/'+model+'.png'
   image=Image.new('RGBA',(16,16),(143,91,37,255)); buf=io.BytesIO(); image.save(buf,format='PNG')
   z.writestr(stem,buf.getvalue())
   z.writestr('assets/embers/models/block/'+model+'.json',json.dumps({'parent':'minecraft:block/cube_all','textures':{'all':'embers:blocks/'+model}}))
 def write(path,obj): path.parent.mkdir(parents=True,exist_ok=True); path.write_text(json.dumps(obj))
 spec={'namespace':'embers','sha256':hashlib.sha256(jar.read_bytes()).hexdigest()}
 adapt(jar,rows,traits,assets,write,spec)
 done=[r for r in rows.values() if r.get('machine_art')]
 assert len(done)==22 and sum(sum(r['placements'].values()) for r in done)==27
 assert all(r['original']['archiveSha256']==spec['sha256'] for r in done)
 print(json.dumps({'ids':len(done),'placements':placements}))
`));
    assert.equal(coverage.ids,22);
    assert.equal(coverage.placements,27);
});

test('Extra Utilities 2 drum renderer emits source oriented side and top quads',()=>{
    const coverage=JSON.parse(check(`
import hashlib, io, json, runpy, tempfile, zipfile
from pathlib import Path
from PIL import Image
adapt=runpy.run_path('scripts/e2-machine-art.py')['adapt']
with tempfile.TemporaryDirectory() as tmp:
 root=Path(tmp); jar=root/'extrautils2.jar'; assets=root/'assets'; assets.mkdir()
 with zipfile.ZipFile(jar,'w') as z:
  for stem,color in [('drum_center_colored',(255,255,255,100)),
    ('drum_center_stripe_highcapacity',(48,219,211,255)),('drum_top_highcapacity',(120,80,30,255)),
    ('drum_center_stripe_insane',(77,21,154,255)),('drum_top_insane',(90,45,20,255))]:
   image=Image.new('RGBA',(16,16),color); buf=io.BytesIO(); image.save(buf,format='PNG')
   z.writestr('assets/extrautils2/textures/'+stem+'.png',buf.getvalue())
 rows={};
 for meta,placements in ((2,2),(3,7),):
  key='forge_unification:drum_'+str(meta)
  rows[key]={'legacy':'extrautils2:drum','variant':meta,'placements':{'fixture':placements}}
 def write(path,obj): path.parent.mkdir(parents=True,exist_ok=True); path.write_text(json.dumps(obj))
 spec={'namespace':'extrautils2','sha256':hashlib.sha256(jar.read_bytes()).hexdigest()}
 adapt(jar,rows,{},assets,write,spec)
 done=[row for row in rows.values() if row.get('machine_art')]
 models=[json.loads(path.read_text()) for path in sorted((assets/'models/block').glob('*.json'))]
 assert len(done)==2 and sum(sum(r['placements'].values()) for r in done)==9
 assert all(len(model['minosoft:quads'])==22 for model in models)
 assert all('elements' not in model for model in models)
 # The first side faces are the actual radial polygon normals, not an inward
 # north face. The six cap faces come from the renderer's three vertex arrays.
 assert [q['direction'] for q in models[0]['minosoft:quads'][:4]]==['east','east','south','south']
 assert [models[0]['minosoft:quads'][i]['direction'] for i in (16,17,18,19,20,21)]==['up','down']*3
 closing=[v[3] for v in models[0]['minosoft:quads'][6]['vertices']]
 assert min(closing)==0.75 and max(closing)==1
 assert all(len(q['vertices'])==4 and len(q['vertices'][0])==8 for model in models for q in model['minosoft:quads'])
 assert all(row['original']['archiveSha256']==spec['sha256'] for row in done)
 print(json.dumps({'ids':len(done),'placements':9,'quads':len(models[0]['minosoft:quads'])}))
`));
    assert.equal(coverage.ids,2);
    assert.equal(coverage.placements,9);
    assert.equal(coverage.quads,22);
});
