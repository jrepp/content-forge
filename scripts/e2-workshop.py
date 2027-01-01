# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Resolve verified Thaumcraft, Forestry and Extra Utilities 2 block appearances."""
import hashlib
import io
import json
import zipfile

from PIL import Image


FACES = ('down','up','north','south','west','east')
NORMAL = frozenset(('amber_block paving_stone_travel effect_glimmer jar_normal jar_brain alembic '
    'arcane_workbench wand_workbench candle_white crucible infusion_matrix recharge_pedestal '
    'loot_crate_common loot_crate_uncommon loot_crate_rare loot_urn_common loot_urn_uncommon loot_urn_rare '
    'placeholder_anvil placeholder_bars placeholder_brick placeholder_cauldron placeholder_obsidian '
    'placeholder_table spa stabilizer table_wood table_stone').split())
VANILLA = {'blocks/nether_brick':'nether_bricks','blocks/obsidian':'obsidian',
           'blocks/furnace_top':'furnace_top','blocks/lava_still':'lava_still','blocks/fire_layer_0':'fire_0'}


def selector(ns,name,meta):
    if not 0 <= meta < 16:
        raise ValueError('Invalid workshop block metadata')
    if ns=='forestry':
        if name in ('pods.dates','pods.papaya') and meta < 12:
            facing=('south','west','north','east')[meta & 3]
            return name.replace('.','/'),f'age={meta>>2},facing={facing}'
        if name in ('bee_house','habitat_former') and meta in range(2,6):
            return name,'facing='+FACES[meta]
        if name=='candle' and meta in range(1,6):
            # BlockTorch orientation. Lit state is held separately by TileCandle.
            facing=('east','west','south','north','up')[meta-1]
            return name,f'facing={facing},state=on'
    if ns=='thaumcraft':
        enabled=str(not (meta & 8)).lower()
        if name in NORMAL:
            return name,'normal'
        if name=='pedestal_arcane':
            return name,'charge'
        if name=='dioptra':
            return name,'enabled='+enabled
        if name=='lamp_arcane':
            return name,'enabled'
        if name in ('research_table','infernal_furnace'):
            return name,'facing='+FACES[meta&7]
        if name in ('bellows','smelter_basic'):
            return name,f'enabled={enabled},facing={FACES[meta&7]}'
        if name=='stairs_greatwood':
            facing=('east','west','south','north')[meta&3]
            half='top' if meta&4 else 'bottom'
            return name,f'facing={facing},half={half},shape=straight'
    return None


def box(start,end,texture,**overrides):
    faces={face:dict(texture='#'+overrides.get(face,texture)) for face in FACES if overrides.get(face,texture)}
    return {'from':start,'to':end,'faces':faces}


def pod(age):
    # Forestry inherits BlockCocoa. The core pack's fallback cocoa is a full cube,
    # so use the 1.12 age-specific pod and crossed stem UVs directly.
    width,height=4+2*age,5+2*age
    left,right=8-width//2,8+width//2
    fruit=box([left,12-height,15-width],[right,12,15],'cocoa')
    for side,face in fruit['faces'].items():
        face['uv']=[0,0,width,width] if side in ('up','down') else [16-width,4,16,4+height]
    stem=box([8,12,12],[8,16,16],None,east='cocoa',west='cocoa')
    for face in stem['faces'].values():
        face['uv']=[12,0,16,4]
    return [fruit,stem]


def extra(name,meta):
    # Extra Utilities creates models in Java via BoxModel and ConnectedTexture.
    decor={('decorativesolid',2):'stoneslab',('decorativesolid',3):'stoneburnt',('decorativesolidwood',1):'magical_wood'}
    if (name,meta) in decor:
        return dict(parent='minecraft:block/cube_all',textures=dict(all='connected/'+decor[name,meta]))
    if name in ('trashcan','trashcanfluid'):
        suffix='_fluid' if name=='trashcanfluid' else ''
        elements=[box(a,b,'trashcan'+suffix,up='trashcan_top'+suffix,down='trashcan_bottom'+suffix)
                  for a,b in [([2,0,2],[14,10,14]),([1,10,1],[15,14,15]),([5,14,7],[11,15,9])]]
    elif name=='resonator':
        elements=[box([0,0,0],[16,15,16],'resonator_side',up='resonator_top',down='resonator_bottom')]
    elif name=='passivegenerator' and meta==0:
        elements=[box([0,0,0],[16,4,16],'panel_side',up='panel_solar',down='panel_bottom')]
    elif name=='passivegenerator' and meta==3:
        overlay=box([-.01,0,-.01],[16.01,16,16.01],'fan_spinning_small',up=None,down=None)
        for face in overlay['faces'].values():
            face['uv']=[0,0,16,16]
        elements=[box([0,0,0],[16,16,16],'panel_base',up='panel_water'),overlay]
    elif name=='passivegenerator' and meta==5:
        elements=[box([0,0,0],[16,16,1],'panel_base',north='panel_fire'),
                  box([0,0,15],[16,16,16],'panel_base',south='panel_fire'),
                  box([0,0,1],[1,16,15],'panel_base',west='panel_fire'),
                  box([15,0,1],[16,16,15],'panel_base',east='panel_fire'),
                  box([1,8,1],[15,8,15],None,up='fan_spinning',down='fan_spinning')]
    elif name=='passivegenerator' and meta==7:
        elements=[box([0,0,0],[16,6,16],'panel_stone_side',up='panel_stone_base',down='panel_stone_base'),
                  box([6,6,6],[10,10,10],'redstone_gear'),box([2,7,7],[14,9,9],'redstone_gear'),
                  box([7,7,2],[9,9,14],'redstone_gear')]
    elif name=='passivegenerator' and meta==8:
        elements=[box([0,0,0],[16,16,16],'panel_egg_side',up='panel_egg',down='panel_egg')]
    else:
        return None
    slots={face['texture'][1:]:face['texture'][1:] for e in elements for face in e['faces'].values()}
    slots['particle']=next(iter(slots))
    return dict(elements=elements,textures=slots)


def adapt(path,rows,traits,assets,write,spec):
    ns=spec['namespace']
    root='assets/'+ns+'/'
    with zipfile.ZipFile(path) as jar:
        def read(file):
            info=jar.getinfo(root+file)
            if info.file_size>2<<20:
                raise ValueError('Oversized workshop resource')
            return jar.read(info)

        def texture(ref):
            if ref in VANILLA:
                return 'minecraft:block/'+VANILLA[ref]
            src='textures/'+ref.removeprefix(ns+':')+'.png'
            data=read(src)
            with Image.open(io.BytesIO(data)) as im:
                if im.format!='PNG' or im.width>512 or im.height>4096:
                    raise ValueError('Invalid workshop texture')
                if ns=='extrautils2' and ref.startswith('connected/') and im.height==im.width*5:
                    # Disconnected sides select quadrant sheet zero.
                    out=io.BytesIO()
                    im.crop((0,0,im.width,im.width)).save(out,format='PNG')
                    data=out.getvalue()
                else:
                    im.verify()
            token='source_'+hashlib.sha256(data).hexdigest()
            dest=assets/'textures/block'/(token+'.png')
            dest.write_bytes(data)
            if root+src+'.mcmeta' in jar.NameToInfo:
                metadata=json.loads(read(src+'.mcmeta'))
                if 'animation' in metadata:
                    write(dest.with_suffix('.png.mcmeta'),dict(animation=metadata['animation']))
            return 'forge_unification:block/'+token

        def load(ref,depth=0):
            if depth>6:
                raise ValueError('Circular workshop model')
            if not ref.startswith(ns+':'):
                return dict(parent='minecraft:block/'+ref.removeprefix('block/'))
            model=ref.split(':')[1].removeprefix('block/')
            body=json.loads(read('models/block/'+model+'.json'))
            if body.get('parent','').startswith(ns+':'):
                inherited=load(body['parent'],depth+1)
                slots={**inherited.get('textures',{}),**body.get('textures',{})}
                body={**inherited,**body,'textures':slots}
            return body

        for key,row in rows.items():
            if not row.get('legacy','').startswith(ns+':') or row.get('original'):
                continue
            name=row['legacy'].split(':')[1]
            meta=row['variant']
            original=dict(archiveSha256=spec['sha256'])
            rotation={}
            if ns=='extrautils2':
                result=extra(name,meta)
                if not result:
                    continue
                original.update(variant=name,metadata=meta)
            else:
                identity=selector(ns,name,meta)
                if not identity:
                    continue
                group,choice=identity
                source='blockstates/'+group+'.json'
                doc=json.loads(read(source))
                defaults=doc.get('defaults',{})
                selected=doc['variants'][choice]
                if choice=='charge':
                    selected=selected[str(meta)]
                if choice=='enabled':
                    selected=selected[str(not (meta&8)).lower()]
                if isinstance(selected,list):
                    selected=selected[0]
                rotation={k:v for k,v in selected.items() if k in ('x','y','uvlock')}
                body=load(selected.get('model',defaults.get('model')))
                slots={**body.get('textures',{}),**defaults.get('textures',{}),**selected.get('textures',{})}
                original.update(blockstate=root+source,selector=choice)
                if name=='effect_glimmer':
                    # An invisible light source. Do not export the legacy missingtexture zero-area face.
                    result=dict(parent='minecraft:block/block',textures={})
                elif name.startswith('pods.'):
                    result=dict(elements=pod(meta>>2),textures=slots)
                elif body.get('elements'):
                    result=dict(elements=body['elements'],textures=slots)
                    if 'ambientocclusion' in body:
                        result['ambientocclusion']=body['ambientocclusion']
                    if name=='lamp_arcane':
                        support=doc['variants']['facing'][FACES[meta&7]]
                        rotation={k:v for k,v in support.items() if k in ('x','y')}
                        stand=load(support['submodel'])
                        slots['stand']=support['textures']['side']
                        for element in stand['elements']:
                            for face in element['faces'].values():
                                face['texture']='#stand'
                            result['elements'].append(element)
                else:
                    result=dict(parent='minecraft:'+body['parent'].removeprefix('minecraft:'),textures=slots)
            slots=result['textures']
            for slot,ref in slots.items():
                if ref.startswith('#'):
                    slots[slot]=slots[ref[1:]]
            original['textures']=sorted(set(slots.values()))
            result['textures']={k:texture(v) for k,v in slots.items()}
            if 'elements' in result:
                for e in result['elements']:
                    for face in e['faces'].values():
                        if name=='candle' and face['texture']=='candle_stump':
                            face['texture']='#candle_stump'
                        if not face['texture'].startswith('#') or face['texture'][1:] not in slots:
                            raise ValueError('Unresolved face in '+name)
                        if name in ('candle','candle_white'):
                            face.pop('tintindex',None)
                row['family']=traits[key]['surface']='joinery'
            if name in ('effect_glimmer','candle_white','candle','lamp_arcane') or name.startswith('pods.'):
                row['family']=traits[key]['surface']='plant'
            if name in ('effect_glimmer','candle_white','candle','lamp_arcane','smelter_basic'):
                light=14 if name.startswith('candle') else 13 if name=='smelter_basic' else 15
                row['light']=traits[key]['light']=0 if meta&8 else light
            target=key.split(':')[1]
            write(assets/'models/block'/(target+'.json'),result)
            write(assets/'blockstates'/(target+'.json'),dict(variants={'':dict(model='forge_unification:block/'+target,**rotation)}))
            row.update(workshop=True,original=original)
