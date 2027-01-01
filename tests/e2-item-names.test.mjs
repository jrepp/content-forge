// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import test from 'node:test';

test('recreated items are registered by their pack',()=>{
    const {names,shells}=JSON.parse(readFileSync('scripts/e2-item-names.json','utf8'));
    for(const targets of [...Object.values(names).map(Object.values),shells]){
        for(const target of targets){
            const [pack,name]=target.split(':'),file='packs/'+pack.replace('_','-')+'/src/main/resources/'+pack+'-registry.json';
            assert(existsSync(file),target);
            const spec=JSON.parse(readFileSync(file,'utf8'));
            assert([...spec.items,...spec.blocks].some(e=>(e.id??e)===name),target);
        }
    }
});

test('saved items get the name that carried stacks get, and look-alikes only on request',()=>{
    execFileSync('uv',['run','--locked','python','-c',`
import runpy
m=runpy.run_path('scripts/e2-item-names.py')
look=m['CONVERT']['legacy_id']('mod:machine',2)
plain=m['CONVERT']['legacy_id']('quark:thatch',0)
have={'forge_machinery:osmium_ingot','forge_machinery:flux_cell','forge_unification:produce_rice',
      'forge_machinery:enrichment_chamber','forge_agrarian:carpenter_bench',look,plain}
items=[('mekanism:ingot',1),('mekanism:ingot',3),('mekanism:energycube',0),('harvestcraft:riceitem',0),
       ('quark:thatch',0),('mod:machine',2),('minecraft:dirt',0),('bq_standard:loot_chest',101),('mekanism:energycube',32767),
       ('mekanism:machineblock',0),('forestry:carpenter',0)]
book={'tasks:9':{f'{i}:10':{'id:8':k,'Count:3':1,'Damage:2':d} for i,(k,d) in enumerate(items)}}
def run(look):
    result,counts=m['mapping']([book],have,look)
    return {(e['from'],e.get('damage')):e['to'] for e in result['items']},counts
found,counts=run(False)
assert found=={('mekanism:ingot',1):'forge_machinery:osmium_ingot',('mekanism:energycube',0):'forge_machinery:flux_cell',
    ('mekanism:energycube',None):'forge_machinery:flux_cell',('harvestcraft:riceitem',0):'forge_unification:produce_rice',
    ('quark:thatch',0):plain},found
assert counts=={'recreated':1,'carried':4,'look':3,'missing':1},counts
assert run(True)[0]=={**found,('mod:machine',2):look,
    ('mekanism:machineblock',0):'forge_machinery:enrichment_chamber',('forestry:carpenter',0):'forge_agrarian:carpenter_bench'}
# Nothing is mapped to an item that this server lacks.
assert m['mapping']([book],set())[0]['items']==[]
`],{stdio:['ignore','pipe','inherit']});
});
