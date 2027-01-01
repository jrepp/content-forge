# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Bind ArchitectureCraft's saved base block to each recovered shape instance."""
from collections import defaultdict
import json
from pathlib import Path
import runpy

import nbtlib as n

PLANKS = ('oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak')
VANILLA = {'minecraft:stonebrick@0': 'stone_bricks', 'minecraft:stone@0': 'stone',
           'minecraft:glass@0': 'glass', 'minecraft:cobblestone@0': 'cobblestone',
           **{'minecraft:planks@'+str(i):name+'_planks' for i,name in enumerate(PLANKS)}}


def bind(world, palette, traits, assets, write, adapter):
    shapes = {v['legacy']:k for k,v in palette.items() if v.get('evidence') == 'saved-shape'}
    if not shapes:
        return {}
    shape_key = runpy.run_path(str(Path(__file__).with_name('e2-convert.py')))['architectural_key']
    groups = defaultdict(list)
    for file in sorted(world.glob('**/recovery/*.nbt')):
        for tag in n.load(file)['BlockEntities']:
            if tag.get('id') != 'architecturecraft:shape':
                continue
            full = shapes.get(shape_key(tag))
            if not full:
                continue
            x,y,z = (int(tag[k]) for k in 'xyz')
            if not 0 <= y < 256:
                continue
            base = str(tag['BaseName'])+'@'+str(int(tag.get('BaseData',0)))
            groups[full].append((file.parent.parent,x,y,z,base))

    sources = {s:k for k,v in palette.items() if v.get('original') for s in v['placements']}
    models = assets/'models/block'
    materials = {k:'minecraft:block/'+v for k,v in VANILLA.items()}
    # A cut used only inside a shape has no placed block of its own.
    # Resolve these with the same pinned adapter, without registering a new block.
    missing = {}
    for group in groups.values():
        for *_,base in group:
            if base not in sources and base not in materials and base.startswith(('chisel:', 'unlimitedchiselworks:')):
                if base not in missing:
                    key = 'forge_unification:shape_sample_'+str(len(missing))
                    missing[base] = key
    if missing:
        rows = {key:dict(legacy=base.split('@')[0],variant=int(base.split('@')[1]),placements={base:1},shape='cube')
                for base,key in missing.items()}
        adapter(world.parent.parent, rows, {k:{} for k in rows}, assets, write)
        sources.update({base:key for base,key in missing.items() if rows[key].get('original')})
    for base in {row[-1] for rows in groups.values() for row in rows}:
        if base in sources:
            path = models/(sources[base].split(':')[1]+'.json')
            slots = json.loads(path.read_text())['textures']
            ref = slots.get('all') or slots.get('side')
            if ref and ref.startswith('forge_unification:block/source_'):
                materials[base] = ref
    for key in missing.values():
        (models/(key.split(':')[1]+'.json')).unlink(missing_ok=True)
    links = defaultdict(list)
    for full,group in groups.items():
        choices = sorted({row[-1] for row in group})
        entry = palette[full]
        if len(group)!=sum(entry['placements'].values()) or len(choices)>4 or not all(k in materials for k in choices):
            continue
        name = full.split(':')[1]
        states = assets/'blockstates'/(name+'.json')
        original = json.loads(states.read_text())['variants']['']
        body = json.loads((models/(name+'.json')).read_text())
        variants = {}
        count = 1 if len(choices)==1 else 4
        for i in range(count):
            choice = choices[i] if i<len(choices) else choices[0]
            suffix = '_base_'+str(i) if i else ''
            result = dict(body, textures={slot:materials[choice] for slot in body['textures']})
            write(models/(name+suffix+'.json'), result)
            variants['base='+str(i) if count>1 else ''] = dict(original, model=original['model']+suffix)
        write(states, dict(variants=variants))
        entry.update(shapeBases=choices, port=dict(kind='saved_base',source=entry['legacy'],schema=1))
        if count>1:
            traits[full]['surface']='shape_base'
            for folder,x,y,z,base in group:
                links[folder/'furnishings'/f'{x//16}.{z//16}.json'].append([x,y,z,choices.index(base),'shape_base'])
    return links
